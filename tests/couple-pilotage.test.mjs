import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { chargerCouplesPilotage } from '../lib/couple-pilotage.mjs';
import { handleConfidences } from '../lib/confidences.mjs';
import { backend } from './fake-confidences.mjs';

const MAINTENANT = new Date('2026-12-17T12:00:00Z');
const env = { SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_pilotage_fixture' };
const admin = { id: randomUUID(), email: 'pilotage@example.com', app_metadata: { role: 'admin' } };
const membre = { id: randomUUID(), email: 'membre@example.com', app_metadata: {} };
const requete = (body, token) => new Request('https://x/api/confidences/', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
const api = async (be, token, body = {}) => {
  const r = await handleConfidences(requete({ action: 'lamia_couples', ...body }, token), { env, fetcher: be.fetcher, now: () => MAINTENANT });
  return { status: r.status, body: await r.json() };
};

function monde() {
  const brut = backend({ users: { ADMIN_PILOTAGE: admin, MEMBRE_PILOTAGE: membre } });
  // La fausse base générale ne gère pas les relations PostgREST. Cette relation
  // applique !inner avant offset/limit, comme le fait la base du site.
  const be = { ...brut, fetcher: async (u, init) => {
    const url = new URL(u);
    if (url.pathname !== '/rest/v1/couples' || !url.searchParams.get('select')?.includes('couple_membres!inner')) return brut.fetcher(u, init);
    const offset = Number(url.searchParams.get('offset')) || 0;
    const taille = Number(url.searchParams.get('limit')) || 1000;
    url.searchParams.delete('offset'); url.searchParams.delete('limit');
    const r = await brut.fetcher(url.href, init);
    const rows = (await r.json()).filter((c) => brut.db.couple_membres.some((m) => m.couple_id === c.id))
      .map((c) => ({ ...c, couple_membres: brut.db.couple_membres.filter((m) => m.couple_id === c.id).map((m) => ({ user_id: m.user_id })) })).slice(offset, offset + taille);
    return { ...r, json: async () => rows, text: async () => JSON.stringify(rows) };
  } };
  Object.assign(be.db, { couples: [], couple_membres: [], couple_activites: [] });
  const couple = (n = 2) => {
    const c = { id: randomUUID(), created_at: '2026-11-16T12:00:00Z' };
    const gens = Array.from({ length: n }, (_, i) => ({ couple_id: c.id, user_id: randomUUID(), prenom: ['Sara', 'Amine'][i], joined_at: '2026-11-17T12:00:00Z' }));
    be.db.couples.push(c); be.db.couple_membres.push(...gens);
    return { c, gens };
  };
  const acte = (c, data) => {
    const a = { id: randomUUID(), couple_id: c.id, auteur: randomUUID(), created_at: '2026-12-16T12:00:00Z', fait_at: null, visibilite: 'nous', ...data };
    be.db.couple_activites.push(a); return a;
  };
  return { be, couple, acte };
}

test('pilotage : uniquement la session administratrice, aucune ancienne clé ni rôle fourni dans le corps', async () => {
  const { be, couple } = monde(); couple();
  assert.equal((await api(be)).status, 401);
  assert.equal((await api(be, 'MEMBRE_PILOTAGE', { admin: true, cle: 'ancienne-cle-outil' })).status, 403);
  assert.equal((await api(be, undefined, { admin: true, cle: 'ancienne-cle-outil' })).status, 401);
  assert.equal((await api(be, 'ADMIN_PILOTAGE')).status, 200);
});

test('pilotage : un couple sans annonce de rencontre est inclus et les références disponibles restent ouvrables', async () => {
  const { be, couple } = monde(); const { c, gens } = couple();
  be.db.annonces.push({ user_id: gens[0].user_id, ref: 36, test: false });
  be.db.profils_outil.push({ user_id: gens[0].user_id, ref: 61994 });
  const r = await api(be, 'ADMIN_PILOTAGE');
  assert.equal(r.status, 200); assert.equal(r.body.version, 1);
  assert.equal(r.body.couples[0].id, c.id);
  assert.deepEqual(r.body.couples[0].membres[0].refs, [36, 61994]);
  assert.equal(r.body.couples[0].membres[1].sans_profil_rencontre, true);
  assert.equal(r.body.couples[0].statut, 'en_couple');
});

test('pilotage : compteurs partagés sans météo, réponse, mot doux, adresse, email ni identifiant de compte', async () => {
  const { be, couple, acte } = monde(); const { c, gens } = couple();
  acte(c, { type: 'humeur', titre: 'METEO_NOTE_SECRETE' });
  acte(c, { type: 'question', titre: 'REPONSE_INTIME_SECRETE' });
  acte(c, { type: 'mot', titre: 'MOT_SECRET', visibilite: 'moi' });
  acte(c, { type: 'demande', titre: '{"m":"DEMANDE_PRIVEE","s":"oui"}', fait_at: '2026-12-16T12:00:00Z' });
  acte(c, { type: 'jalon', titre: 'mariage', quand: '2027-06-12T00:00:00Z' });
  acte(c, { type: 'prepa', titre: 'salle' });
  acte(c, { type: 'prepa', titre: 'PAS_UN_PREPARATIF_VALIDE' });
  const { body } = await api(be, 'ADMIN_PILOTAGE');
  const out = JSON.stringify(body);
  for (const secret of ['METEO_NOTE_SECRETE', 'REPONSE_INTIME_SECRETE', 'MOT_SECRET', 'DEMANDE_PRIVEE', 'PAS_UN_PREPARATIF_VALIDE', gens[0].user_id, gens[1].user_id]) assert.ok(!out.includes(secret), secret);
  assert.ok(!out.includes('auteur')); assert.ok(!out.includes('email')); assert.ok(!out.includes('titre'));
  assert.equal(body.couples[0].activites_7j, 6);
  assert.equal(body.couples[0].preparation_faites, 1);
  assert.equal(body.couples[0].statut, 'fiances');
  assert.deepEqual(body.couples[0].jalons, { mariage: '2027-06-12' });
});

test('pilotage : une date de mariage passée ou future ne constitue pas un mariage confirmé', async () => {
  const { be, couple, acte } = monde(); const { c } = couple();
  acte(c, { type: 'jalon', titre: 'mariage', quand: '2026-12-01T00:00:00Z' });
  assert.equal((await api(be, 'ADMIN_PILOTAGE')).body.couples[0].statut, 'en_couple');
});

test('pilotage : un ancien moment coché hier compte parmi les moments réalisés cette semaine', async () => {
  const { be, couple, acte } = monde(); const { c } = couple();
  acte(c, { type: 'repas', titre: 'Dîner prévu depuis longtemps', created_at: '2026-10-01T12:00:00Z', fait_at: '2026-12-16T18:00:00Z' });
  acte(c, { type: 'repas', titre: 'Pour moi', created_at: '2026-10-01T12:00:00Z', fait_at: '2026-12-16T18:00:00Z', visibilite: 'moi' });
  const { body } = await api(be, 'ADMIN_PILOTAGE');
  assert.equal(body.couples[0].planning.faites_7j, 1);
  assert.equal(body.couples[0].activites_7j, 0);
});

test('pilotage : pagination des couples et des lectures au-delà de 500 activités', async () => {
  const { be, couple, acte } = monde(); const a = couple(), b = couple();
  for (let i = 0; i < 503; i += 1) acte(a.c, { type: 'humeur', titre: 'non lu' });
  const chemins = [];
  const read = async (chemin) => {
    chemins.push(chemin);
    const url = new URL(chemin, 'https://x');
    const offset = Number(url.searchParams.get('offset')) || 0;
    const taille = Number(url.searchParams.get('limit')) || 1000;
    url.searchParams.delete('offset'); url.searchParams.delete('limit');
    const r = await be.fetcher(url.href);
    return (await r.json()).slice(offset, offset + taille);
  };
  const r0 = await chargerCouplesPilotage({ read, now: () => MAINTENANT }, { page: 0, taille: 1 });
  const r1 = await chargerCouplesPilotage({ read, now: () => MAINTENANT }, { page: 1, taille: 1 });
  assert.equal(r0.suite, true); assert.equal(r1.suite, false);
  assert.notEqual(r0.couples[0].id, r1.couples[0].id);
  const complet = [...r0.couples, ...r1.couples].find((c) => c.id === a.c.id);
  assert.equal(complet.activites_7j, 503);
  assert.equal([...r0.couples, ...r1.couples].find((c) => c.id === b.c.id).statut, 'en_couple');
  assert.ok(chemins.some((p) => p.includes('offset=500')));
});

test('pilotage : les anciens espaces vidés par une fusion sont exclus avant la pagination', async () => {
  const { be, couple } = monde();
  be.db.couples.push({ id: randomUUID(), created_at: '2026-12-17T11:00:00Z' });
  couple(); couple();
  const r0 = await api(be, 'ADMIN_PILOTAGE', { taille: 1, page: 0 });
  const r1 = await api(be, 'ADMIN_PILOTAGE', { taille: 1, page: 1 });
  assert.equal(r0.body.couples.length, 1);
  assert.equal(r0.body.suite, true);
  assert.equal(r1.body.couples.length, 1);
  assert.equal(r1.body.suite, false);
  assert.ok(r0.body.couples[0].membres.length > 0);
  assert.ok(r1.body.couples[0].membres.length > 0);
});

test('pilotage : seulement deux comptes distincts, sans supprimer les espaces seuls ou anormaux', async () => {
  const { be, couple } = monde();
  couple(0); couple(1); couple(3);
  const doublon = couple(2); doublon.gens[1].user_id = doublon.gens[0].user_id;
  const vrai = couple(2); be.db.couple_membres.push({ ...vrai.gens[0] });
  const avant = JSON.stringify(be.db);
  const { body } = await api(be, 'ADMIN_PILOTAGE');
  assert.deepEqual(body.couples.map((c) => c.id), [vrai.c.id]);
  assert.equal(body.couples[0].membres.length, 2);
  assert.equal(JSON.stringify(be.db), avant);
  assert.ok(!JSON.stringify(body).includes(vrai.gens[0].user_id));
});

test('pilotage : les espaces seuls entre les duos ne créent ni pages vides ni couples manquants', async () => {
  const { be, couple } = monde();
  const attendus = [];
  for (let i = 0; i < 1205; i += 1) {
    if ([24, 510, 1200].includes(i)) attendus.push(couple().c.id);
    couple(1);
  }
  const pages = [];
  for (let page = 0; page < 3; page += 1) {
    const r = await api(be, 'ADMIN_PILOTAGE', { taille: 1, page });
    assert.equal(r.status, 200);
    assert.equal(r.body.couples.length, 1);
    assert.equal(r.body.suite, page < 2);
    pages.push(r.body.couples[0].id);
  }
  assert.deepEqual(pages, attendus);
});

test('pilotage : un partenaire parti entre la sélection et la lecture ne produit pas un faux couple', async () => {
  const { be, couple } = monde(); const duo = couple();
  const fetcher = async (u, init) => {
    const r = await be.fetcher(u, init);
    if (new URL(u).pathname === '/rest/v1/couples') be.db.couple_membres = be.db.couple_membres.filter((m) => m.user_id !== duo.gens[1].user_id);
    return r;
  };
  const { body } = await api({ fetcher }, 'ADMIN_PILOTAGE');
  assert.deepEqual(body.couples, []);
});

test('pilotage : un scan limité ne prétend jamais avoir trouvé tous les couples', async () => {
  let lectures = 0;
  const read = async () => {
    lectures += 1;
    return Array.from({ length: 500 }, () => ({ id: randomUUID(), created_at: MAINTENANT.toISOString(), couple_membres: [{ user_id: randomUUID() }] }));
  };
  await assert.rejects(chargerCouplesPilotage({ read, now: () => MAINTENANT }), { code: 'couples_limite' });
  assert.ok(lectures <= 40);
});

test('pilotage : une lecture échouée n’est jamais présentée comme une liste vide', async () => {
  const { be } = monde();
  const fetcher = async (u, init) => new URL(u).pathname === '/rest/v1/couples' ? { ok: false, status: 400, json: async () => ({ error: 'lecture impossible' }), text: async () => 'lecture impossible' } : be.fetcher(u, init);
  const r = await api({ fetcher }, 'ADMIN_PILOTAGE');
  assert.equal(r.status, 503); assert.equal(r.body.error, 'couples_indisponibles');
  assert.ok(!Object.hasOwn(r.body, 'couples'));
});

test('pilotage : paramètres de pagination bornés et contrôlés', async () => {
  const { be } = monde();
  for (const b of [{ page: -1 }, { taille: 10000 }, { page: '0' }, { taille: 0 }]) assert.equal((await api(be, 'ADMIN_PILOTAGE', b)).status, 400);
});

test('interface couples : noms échappés, absence de faux statut mariés et comptes sans rencontre visibles', async () => {
  const source = await readFile(new URL('../public/couples-admin.js', import.meta.url), 'utf8');
  const { rendreCouples } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  const html = rendreCouples([{ membres: [{ prenom: '<script>privé</script>', refs: [], test: false }, { prenom: 'Amine', refs: [], test: false }], statut: 'en_couple', cree_le: MAINTENANT.toISOString(), derniere_activite_le: null, activites_7j: 0, planning: { a_venir: 0, faites_7j: 0 }, preparation_faites: 0, jalons: { mariage: '2026-12-01' }, alertes: [] }]);
  assert.ok(!html.includes('<script>'));
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /sans profil de rencontre/);
  assert.match(html, /Date de mariage renseignée/);
  assert.ok(!html.includes('Mariés'));
});
