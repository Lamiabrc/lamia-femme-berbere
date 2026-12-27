import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAnnonces } from '../lib/annonces.mjs';
import { DATABASE_URL } from '../lib/event-tickets.mjs';

const ADMIN = { id: 'admin-fixture', app_metadata: { role: 'admin' } };
const DATE = '2026-12-27T12:00:00.000Z';
const profil = (ref, extra = {}) => ({ id: `profil-${ref}`, ref, prenom: `Démo ${ref}`, genre: ref % 2 ? 'femme' : 'homme', ville: 'Ville de démonstration', test: false, status: 'a_verifier', bloque_at: null, photos_moderation: null, ...extra });
const photo = (ref, position, extra = {}) => ({ id: `photo-${ref}-${position}`, annonce_id: `profil-${ref}`, kind: 'photo', storage_path: `profil-${ref}/${position}.jpg`, position, created_at: `2026-12-${String(28 - ref).padStart(2, '0')}T10:00:00.000Z`, mime: 'image/jpeg', ...extra });
const urlPhoto = (path) => `${DATABASE_URL}/storage/v1/object/sign/annonces/${path}?token=fixture`;

function serveur({ annonces = [], fichiers = [], echec = null, signature = null } = {}) {
  const appels = [];
  const inValues = (value) => value.slice(4, -1).split(',');
  const read = async (path) => {
    appels.push({ path, method: 'GET' });
    const u = new URL(path, 'https://fixture.invalid');
    const etape = u.pathname.endsWith('/annonces') ? 'annonces' : u.searchParams.has('created_at') ? 'recentes' : 'fichiers';
    if (echec?.etape === etape) { if (echec.invalide) return echec.valeur ?? {}; throw new Error('panne simulée'); }
    let rows = u.pathname.endsWith('/annonces') ? annonces : fichiers;
    for (const [k, v] of u.searchParams) {
      if (['select', 'order', 'limit'].includes(k)) continue;
      if (v.startsWith('in.(')) rows = rows.filter((x) => inValues(v).includes(String(x[k])));
      else if (v.startsWith('eq.')) rows = rows.filter((x) => String(x[k]) === v.slice(3));
      else if (v === 'is.null') rows = rows.filter((x) => x[k] == null);
      else if (v.startsWith('gt.')) rows = rows.filter((x) => String(x[k]) > v.slice(3));
    }
    if (u.searchParams.get('order') === 'position.asc') rows = [...rows].sort((a, b) => a.position - b.position);
    return structuredClone(rows.slice(0, Number(u.searchParams.get('limit')) || undefined));
  };
  const call = async (path, init = {}) => {
    const body = JSON.parse(init.body);
    appels.push({ path, method: init.method || 'GET', body });
    assert.equal(path, '/storage/v1/object/sign/annonces', 'seule la signature est une requête POST ; aucune validation ni écriture de profil');
    if (signature) return signature(body);
    return Response.json(body.paths.map((path) => ({ path, signedURL: `/object/sign/annonces/${path}?token=fixture` })));
  };
  const action = async (nom, body = {}, { admin = true, user = ADMIN } = {}) => {
    const response = await handleAnnonces(nom, body, { env: {}, read, call, admin, user, now: () => new Date(DATE) });
    return { status: response.status, ...(await response.json()) };
  };
  return { action, appels };
}

test('six profils : quatre appels, signature unique et photos attribuées au bon profil', async () => {
  const annonces = Array.from({ length: 6 }, (_, i) => profil(i + 1));
  const fichiers = annonces.flatMap((a) => [photo(a.ref, 2), photo(a.ref, 1)]).reverse();
  const s = serveur({ annonces, fichiers });
  const d = await s.action('annonce_photos_a_valider');
  assert.equal(d.status, 200); assert.equal(d.total, 6);
  assert.deepEqual(d.profils, [...annonces].reverse().map((a) => ({
    ref: a.ref, prenom: a.prenom, ville: a.ville, genre: a.genre, depuis: photo(a.ref, 1).created_at,
    photos: [1, 2].map((position) => ({ id: `photo-${a.ref}-${position}`, position, mime: 'image/jpeg', url: urlPhoto(`profil-${a.ref}/${position}.jpg`) })),
  })));
  assert.equal(s.appels.length, 4);
  const signes = s.appels.filter((x) => x.method === 'POST');
  assert.equal(signes.length, 1); assert.equal(signes[0].body.expiresIn, 3600);
  assert.equal(new Set(signes[0].body.paths).size, 12);
  assert.deepEqual(annonces.map((a) => [a.status, a.photos_moderation]), annonces.map(() => ['a_verifier', null]));
});

test('file photos : mêmes exclusions, une ancienne photo reste visible avec une nouvelle et plafond de quarante dossiers', async () => {
  const annonces = Array.from({ length: 45 }, (_, i) => profil(i + 1, i === 1 ? { photos_moderation: { valide_at: DATE } } : i === 2 ? { photos_moderation: { etat: 'avertissement' } } : i === 3 ? { photos_moderation: { etat: 'suspendu' } } : {}));
  annonces.push(profil(70, { test: true }), profil(71, { bloque_at: DATE }), profil(72, { status: 'retiree' }));
  const fichiers = annonces.flatMap((a) => [photo(a.ref, 1, { created_at: '2026-12-26T10:00:00Z' }), photo(a.ref, 2, { created_at: '2026-11-01T10:00:00Z' })]);
  fichiers.splice(fichiers.findIndex((f) => f.id === 'photo-5-2'), 1);
  const s = serveur({ annonces, fichiers });
  const d = await s.action('annonce_photos_a_valider');
  // Le plafond est appliqué aux dossiers non avertis/suspendus, avant exclusion des photos déjà vues ou insuffisantes.
  assert.deepEqual(d.profils.map((p) => p.ref), [1, ...Array.from({ length: 37 }, (_, i) => i + 6)]);
  assert.equal(d.profils[0].photos.length, 2);
  assert.ok(d.profils[0].photos[1].url.includes('/profil-1/2.jpg'));
});

test('file réellement vide : résultat vide sans signature', async () => {
  const s = serveur();
  assert.deepEqual(await s.action('annonce_photos_a_valider'), { status: 200, ok: true, profils: [], total: 0 });
  assert.equal(s.appels.length, 1);
});

for (const etape of ['recentes', 'annonces', 'fichiers']) for (const invalide of [false, true]) {
  test(`file photos : ${etape} ${invalide ? 'JSON invalide' : 'en panne'} ne devient pas une file vide`, async () => {
    const s = serveur({ annonces: [profil(1)], fichiers: [photo(1, 1), photo(1, 2)], echec: { etape, invalide } });
    assert.deepEqual(await s.action('annonce_photos_a_valider'), { status: 503, error: 'photos_indisponibles' });
    assert.ok(s.appels.every((x) => x.method === 'GET'));
  });
}

for (const [nom, signature] of [
  ['HTTP indisponible', () => Response.json({}, { status: 503 })],
  ['JSON invalide', () => Response.json({})],
  ['signature partielle', ({ paths }) => Response.json([{ path: paths[0], signedURL: `/object/sign/annonces/${paths[0]}?token=fixture` }])],
  ['fichier en erreur', ({ paths }) => Response.json(paths.map((path) => ({ path, error: 'absent' })))],
]) test(`file et miniatures : ${nom} retourne une indisponibilité explicite`, async () => {
  for (const action of ['annonce_photos_a_valider', 'annonce_photos_miniatures']) {
    const s = serveur({ annonces: [profil(1), profil(2)], fichiers: [photo(1, 1), photo(1, 2), photo(2, 1), photo(2, 2)], signature });
    assert.deepEqual(await s.action(action, { refs: [1, 2] }), { status: 503, error: 'photos_indisponibles' });
  }
});

test('miniatures : une photo lisible par profil, sans mélange ni photo HEIC', async () => {
  const s = serveur({ annonces: [profil(1), profil(2)], fichiers: [photo(1, 1, { mime: 'image/heic' }), photo(1, 2), photo(2, 2), photo(2, 1)] });
  assert.deepEqual(await s.action('annonce_photos_miniatures', { refs: [1, 2, 1] }), { status: 200, ok: true, photos: { 1: urlPhoto('profil-1/2.jpg'), 2: urlPhoto('profil-2/1.jpg') } });
  assert.equal(s.appels.length, 3);
});

test('miniatures : une absence réelle de profil ou de photo reste un succès vide', async () => {
  for (const annonces of [[], [profil(1)]]) {
    const s = serveur({ annonces });
    assert.deepEqual(await s.action('annonce_photos_miniatures', { refs: [1] }), { status: 200, ok: true, photos: {} });
    assert.ok(s.appels.every((x) => x.method === 'GET'));
  }
});

for (const etape of ['annonces', 'fichiers']) for (const invalide of [false, true]) {
  test(`miniatures : ${etape} ${invalide ? 'JSON invalide' : 'en panne'} n’est pas une absence de photos`, async () => {
    const s = serveur({ annonces: [profil(1)], fichiers: [photo(1, 1)], echec: { etape, invalide } });
    assert.deepEqual(await s.action('annonce_photos_miniatures', { refs: [1] }), { status: 503, error: 'photos_indisponibles' });
  });
}

test('file et miniatures : droits administrateur requis avant toute lecture', async () => {
  for (const action of ['annonce_photos_a_valider', 'annonce_photos_miniatures']) for (const user of [null, { id: 'membre', user_metadata: { role: 'admin' } }]) {
    const s = serveur();
    assert.equal((await s.action(action, { refs: [1] }, { admin: false, user })).status, 403);
    assert.equal(s.appels.length, 0);
  }
});
