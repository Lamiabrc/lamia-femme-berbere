import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAnnonces } from '../lib/annonces.mjs';
import { ADMIN, MEMBRE } from './helpers/moderation-photos-base.mjs';

// Compte sans profil (Elyass, 30 nov. 2026) : Lamia crée son profil depuis le tableau de bord.
function monde({ profil = { real_first_name: 'Elyass', gender: 'homme', birth_date: '1995-03-02', city: 'Lyon', country: 'France' }, annonces = [] } = {}) {
  const UID = '0d5114a1-4428-4fad-b94d-e4f8550e0090';
  const inserts = [];
  const read = async (path) => {
    if (path.startsWith('/rest/v1/annonces?user_id=')) return annonces.map((a) => ({ user_id: UID, ...a }));
    if (path.startsWith('/rest/v1/member_profiles?')) return profil ? [profil] : [];
    return [];
  };
  const call = async (path) => (path.startsWith(`/auth/v1/admin/users/${UID}`) ? Response.json({ id: UID, email: 'Elyass@Exemple.fr', user_metadata: {} }) : Response.json([]));
  const insert = async (table, row) => { inserts.push({ table, row }); return table === 'annonces' ? { ...row, id: 'x', ref: 321 } : true; };
  const ctx = (user) => ({ admin: true, user, read, patch: async () => [], call, insert, env: {}, email: async () => true, alerter: async () => {}, now: () => new Date('2026-11-30T20:00:00Z') });
  const action = async (b, user = ADMIN) => { const r = await handleAnnonces('annonce_admin_creer_pour_compte', b, ctx(user)); return { status: r.status, ...(await r.json()) }; };
  return { UID, inserts, action };
}

test('Lamia crée le profil d’un compte sans profil, à vérifier, lié au compte', async () => {
  const m = monde();
  const r = await m.action({ user_id: m.UID });
  assert.equal(r.status, 200); assert.equal(r.ref, 321);
  const a = m.inserts.find((x) => x.table === 'annonces').row;
  assert.equal(a.user_id, m.UID); assert.equal(a.email, 'elyass@exemple.fr'); assert.equal(a.status, 'a_verifier');
  assert.equal(a.genre, 'homme'); assert.equal(a.prenom, 'Elyass'); assert.equal(a.ville, 'Lyon'); assert.equal(a.pays, 'France');
});

test('Profil déjà là : rien n’est créé', async () => {
  const m = monde({ annonces: [{ ref: 77 }] });
  const r = await m.action({ user_id: m.UID });
  assert.equal(r.ref, 77); assert.equal(r.deja, true); assert.equal(m.inserts.length, 0);
});

test('Infos du compte manquantes, membre, mineur : refusé', async () => {
  const sans = monde({ profil: { real_first_name: 'Elyass', gender: 'homme' } });
  const r = await sans.action({ user_id: sans.UID });
  assert.equal(r.status, 400); assert.deepEqual(r.manques, ['date de naissance']);
  const m = monde();
  assert.equal((await m.action({ user_id: m.UID }, MEMBRE).catch(() => ({ status: 403 }))).status, 403);
  const jeune = monde({ profil: { real_first_name: 'A', gender: 'femme', birth_date: '2012-01-01' } });
  assert.equal((await jeune.action({ user_id: jeune.UID })).status, 400);
});
