import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { basePhotos, MEMBRE } from './helpers/moderation-photos-base.mjs';
import { photosOk } from '../lib/discussions.mjs';

const jpeg = { type: 'image/jpeg', size: 2000 };
async function recette(t) { const b = await basePhotos(); t.after(() => b.db.close()); return b; }
const photos = (b) => b.read(`/rest/v1/annonce_files?annonce_id=eq.${b.id}&kind=eq.photo`);
const preparer = (b, id = b.p1, fichier = jpeg) => b.action('annonce_remplacer_photo', { photo_id: id, ...fichier });
const finir = (b, r, user = MEMBRE) => b.action('annonce_remplacer_photo_finir', { remplacement: r.remplacement }, user);
async function remplacer(b, id) { const r = await preparer(b, id); assert.equal(r.status, 200); b.objets.add(r.upload.path); const f = await finir(b, r); assert.equal(f.status, 200); return r; }

test('ajout membre progressif : 0 puis 1 puis 2 photos, deux restent nécessaires pour les rencontres', async (t) => {
  const b = await recette(t);
  for (const p of await photos(b)) { b.objets.delete(p.storage_path); await b.db.query('delete from annonce_files where id=$1', [p.id]); }
  assert.equal(await photosOk(b.read, MEMBRE.id), false);
  for (let n = 1; n <= 2; n++) {
    const r = await b.action('annonce_ajouter_medias', { medias: [jpeg] });
    assert.equal(r.status, 200); assert.equal(r.uploads.length, 1); b.objets.add(r.uploads[0].path);
    const v = await b.action('annonce_medias_verifier'); assert.equal(v.photos, n); assert.equal(v.medias_ok, n === 2);
    assert.equal(await photosOk(b.read, MEMBRE.id), n === 2);
  }
  const plein = await b.action('annonce_ajouter_medias', { medias: [jpeg] }); assert.equal(plein.deja, true); assert.equal((await photos(b)).length, 2);
  assert.equal((await b.db.query('select id from annonce_files where id=$1', [b.identite])).rows.length, 1);
});

test('remplacement JPEG : ancienne photo conservée si envoi absent, remplacement exact et reprise idempotente', async (t) => {
  const b = await recette(t), avant = await photos(b), ancienne = avant.find(p => p.id === b.p1);
  const r = await preparer(b); assert.equal(r.status, 200); assert.equal((await photos(b)).length, 2); assert.ok(b.objets.has(ancienne.storage_path));
  assert.equal((await finir(b, r)).status, 502); assert.deepEqual(await photos(b), avant);
  b.objets.add(r.upload.path); const f = await finir(b, r); assert.equal(f.status, 200); assert.equal(f.remplacee, true);
  const apres = await photos(b), nouvelle = apres.find(p => p.storage_path === r.upload.path);
  assert.equal(apres.length, 2); assert.ok(nouvelle); assert.notEqual(nouvelle.id, ancienne.id); assert.equal(nouvelle.position, ancienne.position);
  assert.ok(new Date(nouvelle.created_at) > new Date(ancienne.created_at)); assert.ok(apres.some(p => p.id === b.p2)); assert.equal(b.objets.has(ancienne.storage_path), false);
  assert.equal((await finir(b, r)).status, 200); assert.equal((await photos(b)).length, 2);
});

test('remplacement privé : identité, vidéo, photo étrangère, formats, poids, jeton modifié ou expiré refusés', async (t) => {
  const b = await recette(t), foreign = randomUUID(), autreAnnonce = randomUUID();
  const autre = { id: randomUUID(), email: 'autre@fictif.invalid' };
  await b.db.query('insert into annonces(id,ref,user_id,status,email,prenom,genre) values($1,43,$2,\'publiee\',$3,\'Autre compte\',\'homme\')', [autreAnnonce, autre.id, autre.email]);
  await b.db.query('insert into annonce_files(id,annonce_id,kind,storage_path,position) values($1,$2,\'photo\',\'autrui/photo.jpg\',1)', [foreign, autreAnnonce]);
  assert.equal((await b.action('annonce_remplacer_photo', { photo_id: b.p1, ...jpeg }, null)).status, 401);
  for (const id of [b.identite, b.video, foreign, 'incorrect']) assert.equal((await preparer(b, id)).status, 403);
  for (const fichier of [{ type: 'video/mp4', size: 20 }, { type: 'application/pdf', size: 20 }, { type: 'image/jpeg', size: 13 * 1048576 }]) assert.equal((await preparer(b, b.p1, fichier)).status, 400);
  const r = await preparer(b); b.objets.add(r.upload.path);
  assert.equal((await finir(b, { remplacement: r.remplacement + 'x' })).status, 403);
  const avantRefus = await photos(b);
  const sansProfil = await finir(b, r, { id: randomUUID(), email: 'sans-profil@fictif.invalid' });
  assert.equal(sansProfil.status, 404); assert.equal(sansProfil.error, 'pas_de_profil');
  const jetonEtranger = await finir(b, r, autre);
  assert.equal(jetonEtranger.status, 403); assert.equal(jetonEtranger.error, 'photo_invalide');
  assert.deepEqual(await photos(b), avantRefus);
  b.avancer(31 * 60); assert.equal((await finir(b, r)).status, 403); assert.ok((await photos(b)).some(p => p.id === b.p1));
  await b.db.exec("update annonces set bloque_at='2026-11-20'"); assert.equal((await preparer(b)).status, 409);
});

test('deux remplacements concurrents : un seul gagne, et une panne de nettoyage préserve le succès', async (t) => {
  const b = await recette(t), r1 = await preparer(b), r2 = await preparer(b);
  b.objets.add(r1.upload.path); b.objets.add(r2.upload.path); b.panneStorage(true);
  assert.equal((await finir(b, r1)).status, 200); assert.equal((await finir(b, r2)).status, 409);
  const p = await photos(b); assert.equal(p.length, 2); assert.ok(p.some(f => f.storage_path === r1.upload.path)); assert.ok(!p.some(f => f.storage_path === r2.upload.path));
});

test('correction moderne : remplacement reçu, pause conservée et republication réservée à Lamia', async (t) => {
  const b = await recette(t); await b.envoyer(b.commande()); const a = await b.a();
  await b.envoyer(b.commande({ operation: 'suspendre', revision: a.photos_moderation.revision, photos: [] }));
  await b.db.exec("update annonces set pause_at='2026-11-20T09:00:00Z'");
  const r = await preparer(b); assert.equal((await finir(b, r)).status, 502); assert.ok((await b.a()).photos_refusees_at);
  b.objets.add(r.upload.path); assert.equal((await finir(b, r)).status, 200);
  const apres = await b.a(); assert.equal(apres.photos_refusees_at, null); assert.equal(apres.photos_moderation.etat, 'corrige'); assert.equal(apres.status, 'a_verifier'); assert.ok(apres.pause_at);
});

test('ancien refus : remplacer une seule photo ne suffit pas, la seconde lève le refus', async (t) => {
  const b = await recette(t); await b.db.exec("update annonces set photos_refusees_at='2026-11-20T10:00:00Z'");
  await remplacer(b, b.p1); assert.ok((await b.a()).photos_refusees_at); assert.equal(await photosOk(b.read, MEMBRE.id), false);
  await remplacer(b, b.p2); assert.equal((await b.a()).photos_refusees_at, null); assert.equal(await photosOk(b.read, MEMBRE.id), true);
});

test('plus de 100 objets abandonnés ne masquent ni ne suppriment les deux photos actives', async (t) => {
  const b = await recette(t), avant = await photos(b);
  for (let n = 0; n < 150; n++) b.objets.add(`${b.id}/000-abandon-${n}.jpg`);
  const v = await b.action('annonce_medias_verifier'); assert.equal(v.status, 200); assert.equal(v.photos, 2); assert.equal(v.medias_ok, true); assert.deepEqual(await photos(b), avant);
});

test('accusé de réception perdu après échange : répéter termine le remplacement sans perdre de photo', async (t) => {
  const b = await recette(t), r = await preparer(b); b.objets.add(r.upload.path); b.perdreAck();
  await assert.rejects(finir(b, r)); assert.equal((await finir(b, r)).status, 200);
  const p = await photos(b); assert.equal(p.length, 2); assert.ok(p.some(f => f.storage_path === r.upload.path)); assert.ok(p.some(f => f.id === b.p2));
});
