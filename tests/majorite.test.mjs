import test from 'node:test';
import assert from 'node:assert/strict';
import { ageDepuisNaissance, verifierNaissance, dateMajorite } from '../public/majorite.mjs';
import { handleAnnonces } from '../lib/annonces.mjs';
import { baseConfirmationPhotos, annoncePhotos } from './helpers/confirmation-photos-base.mjs';

const maintenant = new Date('2026-12-19T23:59:59Z');
test('18 ans le jour exact de l’anniversaire, jamais la veille', () => {
  assert.deepEqual(verifierNaissance('2008-12-19', maintenant), { ok: true, age: 18 });
  assert.deepEqual(verifierNaissance('2008-12-20', maintenant), { ok: false, age: 17, error: 'mineur' });
  assert.equal(ageDepuisNaissance('2008-12-18', maintenant), 18);
  assert.equal(ageDepuisNaissance('2000-02-29', new Date('2018-02-28T12:00Z')), 17);
  assert.equal(ageDepuisNaissance('2000-02-29', new Date('2018-03-01T12:00Z')), 18);
  assert.equal(dateMajorite(maintenant), '2008-12-19');
  assert.equal(dateMajorite(new Date('2024-02-29T12:00Z')), '2006-02-28');
});
test('dates futures, impossibles, non ISO et inconnues ne deviennent jamais un âge présumé', () => {
  for (const date of [null, undefined, '', 32, '32', '2008-02-30', '2007-02-29', '2000-13-01', '2000-00-01', '2000-01-00', '19/12/2000', '2008-1-01', '2027-01-01']) {
    assert.equal(ageDepuisNaissance(date, maintenant), null, String(date));
    assert.equal(verifierNaissance(date, maintenant).error, 'invalid_birth_date');
  }
});
test('API compte et dépôt : refus avant toute création même avec âge adulte, checkbox ou source forgés', async () => {
  for (const action of ['annonce_creer_compte', 'annonce_deposer']) for (const birth_date of [undefined, '2008-12-20', '2020-02-30', '2027-01-01']) {
    let effets = 0;
    const ctx = { env: {}, now: () => maintenant, user: { id: 'moi', email: 'moi@example.test' }, read: async () => { effets++; return []; }, call: async () => { effets++; return Response.json({}); }, insert: async () => { effets++; return {}; } };
    const r = await handleAnnonces(action, { birth_date, age: 35, majeur: true, publication: true, source: 'mon-espace', email: 'moi@example.test', password: 'motdepasse-fixture' }, ctx);
    assert.equal(r.status, 400); assert.equal((await r.json()).error, birth_date === '2008-12-20' ? 'mineur' : 'invalid_birth_date');
    assert.equal(effets, 0);
  }
});
test('API compte : le jour des 18 ans est accepté et la date ne sort pas dans la réponse', async () => {
  const appels = [];
  const r = await handleAnnonces('annonce_creer_compte', { birth_date: '2008-12-19', email: 'majeure@example.test', password: 'motdepasse-fixture' }, {
    env: { INSCRIPTION_EMAIL_VERIFIE: '1' }, now: () => maintenant, user: null,
    read: async () => [], insert: async () => ({}), email: async () => true,
    call: async (path, o) => { appels.push({ path, data: JSON.parse(o.body) }); return Response.json({ user: { id: 'moi' }, action_link: 'https://auth.example.test/confirmation' }); },
  });
  assert.equal(r.status, 200); assert.equal((await r.json()).birth_date, undefined);
  assert.equal(appels.find(x => x.path === '/auth/v1/admin/generate_link').data.data.birth_date, '2008-12-19');
});
test('un lien de connexion ne crée pas de compte sans date lors d’une panne de contrôle d’existence', async () => {
  for (const valeur of [null, [], false]) {
    let creation = false;
    const r = await handleAnnonces('annonce_lien_connexion', { email: 'inconnu@example.test' }, {
      env: {}, now: () => maintenant, user: null, read: async () => [],
      call: async path => { if (path.includes('/rpc/compte_existe')) return Response.json(valeur); creation = true; throw Error('création non autorisée'); },
    });
    assert.equal(r.status, valeur === false ? 200 : 503); assert.equal(creation, false);
  }
});
test('fiche historique : âge seul, compte confirmé et deux photos ne contournent pas la date exacte', async () => {
  for (const birth_date of [undefined, '2008-12-20', '2000-02-30']) {
    const f = baseConfirmationPhotos({ annonces: [annoncePhotos()] }); f.ajouterPhotos();
    const avant = structuredClone(f.db);
    const r = await f.run('annonce_confirmer_outil', { birth_date, age: 38 });
    assert.equal(r.status, 400); assert.deepEqual(f.db, avant); assert.deepEqual(f.ecritures, []);
  }
});
test('fiche : la date exacte remplace une approximation uniquement dans son annonce privée', async () => {
  const f = baseConfirmationPhotos({ annonces: [annoncePhotos()] }); f.ajouterPhotos();
  const r = await f.run('annonce_confirmer_outil', { birth_date: '1990-06-22' });
  assert.equal(r.status, 200); assert.equal(r.profil_valide, false);
  assert.equal(f.db.annonces[0].birth_date, '1990-06-22');
  assert.equal(r.fiche.birth_date, undefined); assert.equal(r.birth_date, undefined);
});
