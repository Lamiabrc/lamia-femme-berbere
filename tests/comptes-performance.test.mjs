import test from 'node:test';
import assert from 'node:assert/strict';
import { handleComptes } from '../lib/comptes.mjs';
import { handleAdmin } from '../lib/admin.mjs';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const env = { SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture' };
const ok = (data) => ({ ok: true, status: 200, json: async () => data });
const post = () => new Request('https://x/api/admin', { method: 'POST', headers: { authorization: 'Bearer fixture', 'content-type': 'application/json' }, body: JSON.stringify({ action: 'comptes_liste' }) });
const immediate = () => new Promise((resolve) => setImmediate(resolve));

test('comptes : toutes les tables démarrent pendant la pagination Auth, qui reste séquentielle', async () => {
  const appelsAuth = [], tables = [], authEnAttente = [], tablesEnAttente = [];
  const chargement = handleComptes('comptes_liste', {}, {
    call: (path) => { appelsAuth.push(path); return new Promise((resolve) => authEnAttente.push(resolve)); },
    read: (path) => { tables.push(path); return new Promise((resolve) => tablesEnAttente.push(resolve)); },
    json: (data) => data,
  });
  assert.equal(appelsAuth.length, 1, 'la page suivante attend la première page Auth');
  assert.equal(tables.length, 11, 'toutes les tables démarrent sans attendre Auth');
  assert.ok(tables.some((path) => path.startsWith('/rest/v1/annonce_files?')));
  assert.ok(tables.some((path) => path.startsWith('/rest/v1/abonnements?')));
  assert.ok(tables.some((path) => path.startsWith('/rest/v1/formules_offertes?')));
  authEnAttente.shift()(ok({ users: Array.from({ length: 500 }, (_, n) => ({ id: `membre-${n}` })) }));
  await immediate();
  assert.equal(appelsAuth.length, 2);
  assert.match(appelsAuth[1], /page=2&per_page=500$/);
  assert.equal(tables.length, 11, 'aucune table n’est relue lors de la page Auth suivante');
  authEnAttente.shift()(ok({ users: [] }));
  for (const resolve of tablesEnAttente) resolve([]);
  assert.equal((await chargement).comptes.length, 500);
});

test('comptes : une erreur Auth en deuxième page ne renvoie jamais une liste partielle', async () => {
  await assert.rejects(handleComptes('comptes_liste', {}, {
    call: async (path) => path.includes('page=1&')
      ? ok({ users: Array.from({ length: 500 }, (_, n) => ({ id: `membre-${n}` })) })
      : { ok: false, status: 503 },
    read: async () => [], json: (data) => data,
  }), /comptes_auth_indisponible/);
});

test('comptes : une réponse Auth invalide ne se transforme pas en zéro compte', async () => {
  for (const data of [{}, { users: null }, { users: {} }]) await assert.rejects(handleComptes('comptes_liste', {}, {
    call: async () => ok(data), read: async () => [], json: (value) => value,
  }), /comptes_auth_invalide/);
  await assert.rejects(handleComptes('comptes_liste', {}, {
    call: async () => ({ ok: true, json: async () => { throw new SyntaxError('JSON invalide'); } }),
    read: async () => [], json: (value) => value,
  }), SyntaxError);
});

function transport({ photos = [], photoStatus = 200, invalidTable = null } = {}) {
  const users = [U1, U2].map((id, n) => ({ id, email: `membre-${n}@example.invalid`, email_confirmed_at: '2026-01-01' }));
  const annonces = users.map((u, n) => ({ id: `annonce-${n}`, ref: n + 1, user_id: u.id, email: u.email, status: 'publiee', test: false,
    photos_moderation: { reception_photos: { ids: photos.filter?.((p) => p.annonce_id === `annonce-${n}`).map((p) => p.id) || [], verifie_at: '2026-12-19T12:00:00Z' } } }));
  return async (url) => {
    const path = new URL(url).pathname;
    if (path === '/auth/v1/user') return ok({ id: 'admin-fixture', app_metadata: { role: 'admin' } });
    if (path === '/auth/v1/admin/users') return ok({ users });
    if (path === invalidTable) return ok({ erreur: 'forme invalide' });
    if (path === '/rest/v1/annonces') return ok(annonces);
    if (path === '/rest/v1/profils_outil') return ok(users.map((u, n) => ({ user_id: u.id, ref: 5001 + n, confirme_at: '2026-01-01' })));
    if (path === '/rest/v1/annonce_files') return photoStatus === 200 ? ok(photos) : { ok: false, status: photoStatus };
    return ok([]);
  };
}

test('comptes HTTP : photos et états restent attribués à leur propre profil après parallélisation', async () => {
  const photo = (n, ann) => ({ id: `photo-${n}`, annonce_id: `annonce-${ann}`, kind: 'photo', storage_path: `annonce-${ann}/${n}.jpg`, created_at: '2026-11-01' });
  const r = await handleAdmin(post(), { env, fetcher: transport({ photos: [photo(1, 0), photo(2, 0), photo(3, 1)] }) });
  assert.equal(r.status, 200);
  const { comptes } = await r.json();
  const premier = comptes.find((c) => c.id === U1), second = comptes.find((c) => c.id === U2);
  assert.equal(premier.etat, 'valide');
  assert.equal(premier.fiches[0].photos.nombre, 2);
  assert.equal(second.etat, 'att_photos');
  assert.equal(second.fiches[0].photos.nombre, 1);
});

test('comptes HTTP : une panne 503 ou une réponse photo invalide affiche indisponible, jamais zéro photo', async () => {
  for (const options of [{ photoStatus: 503 }, { photos: {} }]) {
    const r = await handleAdmin(post(), { env, fetcher: transport(options) });
    assert.equal(r.status, 200);
    const { comptes } = await r.json();
    for (const compte of comptes) {
      assert.equal(compte.etat, 'photos_indisponibles');
      assert.equal(compte.fiches[0].photos.nombre, null);
      assert.equal(compte.fiches[0].photos.etat, 'indisponibles');
      assert.equal(compte.fiches[0].profil_valide, false);
    }
  }
});

test('comptes HTTP : une table obligatoire de forme invalide fait échouer le chargement', async () => {
  await assert.rejects(handleAdmin(post(), { env, fetcher: transport({ invalidTable: '/rest/v1/member_profiles' }) }), /comptes_lecture_invalide/);
});

test('comptes : chaque carte dit si la personne est en match et si elle a demandé les propositions de Lamia', async () => {
  const u = (id, n) => ({ id, email: `m${n}@example.invalid`, email_confirmed_at: '2026-01-01', created_at: '2026-01-01' });
  const r = await handleComptes('comptes_liste', {}, {
    call: async () => ok({ users: [u(U1, 1), u(U2, 2)] }),
    read: async (path) => {
      if (path.startsWith('/rest/v1/annonces?')) { assert.match(path, /lamia:matching->accompagnement_lamia->actif/); return [{ id: 'a1', ref: 10, user_id: U1, email: 'm1@example.invalid', status: 'publiee', lamia: true }, { id: 'a2', ref: 20, user_id: U2, email: 'm2@example.invalid', status: 'publiee', lamia: null }]; }
      if (path.startsWith('/rest/v1/annonce_interets?')) return [{ id: 'i1', cible_ref: 20, annonces: { ref: 10 } }, { id: 'i2', cible_ref: 30, annonces: { ref: 10 } }];
      if (path.startsWith('/rest/v1/discussions?')) return [{ interet_id: 'i2' }];
      return [];
    },
    json: (data) => data, now: () => new Date('2026-12-27T12:00:00Z'),
  });
  const de = (id) => r.comptes.find((c) => c.id === id);
  assert.equal(de(U1).matchs_en_cours, 1); assert.equal(de(U2).matchs_en_cours, 1);
  assert.equal(de(U1).propositions_lamia, true); assert.equal(de(U2).propositions_lamia, false);
});
