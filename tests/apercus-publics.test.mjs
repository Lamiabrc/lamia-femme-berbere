import test from 'node:test';
import assert from 'node:assert/strict';
import { apercuPublic, lireApercusPublics, profilExamine } from '../lib/apercus-publics.mjs';
import { carteApercu, selectionApercus, compteApercus, REASSURANCE_INTERET } from '../src/apercus-profils.mjs';

const date = new Date('2026-12-23T12:00:00Z');
const examine = { examen_profil: { par: 'lamia', at: '2026-12-22T12:00:00Z' } };
const ligne = (overrides = {}) => ({ ref: 42, genre: 'femme', birth_date: '1994-01-02', pays: 'Algerie', status: 'publiee', visible_anonyme: true, anonyme_ok: true, test: false, en_match: false, photos_moderation: examine, ...overrides });

test('aperçu public : liste blanche sans nom, ville, coordonnées, fichier ni texte libre', () => {
  const perso = { prenom: 'Prénom Privé', nom: 'Nom Privé', ville: 'Ville Privée', email: 'adresse@example.test', phone: '+33123456789', profil: 'Je suis Prénom Privé, adresse@example.test, du village Privé', recherche: 'Joignez-moi au +33123456789', medias: [{ url: '/photo-privee.jpg' }], matching: { profession: 'Métier précis', villageOrigine: 'Village Privé' } };
  const p = apercuPublic(ligne(perso), date);
  assert.deepEqual(Object.keys(p).sort(), ['age', 'examine', 'genre', 'identite_verifiee', 'pays', 'presentation', 'projet', 'ref']);
  assert.equal(p.pays, 'Algérie'); assert.equal(p.age, 32); assert.equal(p.identite_verifiee, false);
  const json = JSON.stringify(p), html = carteApercu({ ...p, ...perso });
  for (const secret of ['Privé', 'example.test', '+33123456789', '/photo-privee', 'Métier précis']) { assert.ok(!json.includes(secret)); assert.ok(!html.includes(secret)); }
  assert.match(html, /Avatar illustré/); assert.match(html, /Intéressé\(e\)/); assert.match(html, /Passer/);
  assert.ok(!html.includes('Identité vérifiée'));
});

test('un ancien profil publié ou une note libre ne prouvent pas un examen humain', () => {
  assert.equal(profilExamine(ligne({ photos_moderation: { etat: 'valide' }, note_lamia: 'Validé à la main.' })), false);
  assert.equal(apercuPublic(ligne({ photos_moderation: { etat: 'valide' }, published_at: date.toISOString() }), date), null);
  assert.equal(apercuPublic(ligne({ photos_moderation: { examen_profil: { par: 'automatique', at: date.toISOString() } } }), date), null);
  const historique = apercuPublic(ligne({ photos_moderation: null, identite_verifiee_at: '2026-10-12T12:00:00Z' }), date);
  assert.equal(historique.identite_verifiee, true); assert.match(carteApercu(historique), /Identité vérifiée/);
});

test('absence de consentement, discrétion, pause, blocage ou photos suspendues retirent tout l’aperçu', () => {
  for (const v of [{ anonyme_ok: false }, { visible_anonyme: false }, { test: true }, { status: 'a_verifier' }, { en_match: true }, { pause_at: date.toISOString() }, { bloque_at: date.toISOString() }, { discret_at: date.toISOString() }, { photos_refusees_at: date.toISOString() }, { photos_moderation: { ...examine, etat: 'averti' } }, { photos_moderation: { ...examine, etat: 'suspendu' } }]) assert.equal(apercuPublic(ligne(v), date), null);
});

test('âge public : anniversaire, majorité et pays contrôlé, sans reprise de valeurs libres', () => {
  assert.equal(apercuPublic(ligne({ birth_date: '2008-12-24' }), date), null);
  assert.equal(apercuPublic(ligne({ birth_date: '2008-12-23' }), date).age, 18);
  assert.equal(apercuPublic(ligne({ birth_date: 'invalide' }), date), null);
  assert.equal(apercuPublic(ligne({ pays: 'adresse@example.test' }), date).pays, 'Pays non précisé');
});

test('lecture dédiée : pas de texte privé demandé, nombres réels et aucun remplissage fictif', async () => {
  let url;
  const r = await lireApercusPublics({ now: () => date, read: async (u) => { url = u; return [ligne(), ligne({ ref: 43, genre: 'homme' }), ligne({ ref: 44, photos_moderation: null })]; } });
  const select = new URL(url, 'https://local.test').searchParams.get('select').split(',');
  for (const interdit of ['prenom', 'nom', 'ville', 'email', 'phone', 'profil', 'recherche', 'medias', 'matching']) assert.ok(!select.includes(interdit));
  assert.deepEqual(r.totaux, { femme: 1, homme: 1 }); assert.equal(r.annonces.length, 2);
  assert.match(compteApercus(r.annonces, 'homme'), /1 annonce publique/);
  assert.match(compteApercus([], 'femme'), /0 annonce publique/);
  assert.match(compteApercus(r.annonces, 'femme'), /sans profil fictif/);
});

test('choix initial obligatoire puis six cartes du sexe choisi, sans préselection femme', () => {
  const cartes = Array.from({ length: 14 }, (_, i) => apercuPublic(ligne({ ref: i + 1, genre: i % 2 ? 'femme' : 'homme' }), date));
  assert.deepEqual(selectionApercus(cartes, null), []);
  for (const genre of ['femme', 'homme']) { const six = selectionApercus(cartes, genre); assert.equal(six.length, 6); assert.ok(six.every((p) => p.genre === genre)); }
  const passes = new Set([1, 3]); const hommes = selectionApercus(cartes, 'homme', passes);
  assert.equal(hommes.length, 5); assert.ok(hommes.every((p) => !passes.has(p.ref)));
  assert.equal(selectionApercus(cartes.slice(0, 1), 'homme').length, 1);
  assert.match(REASSURANCE_INTERET, /Aucun intérêt n’est envoyé/);
});
