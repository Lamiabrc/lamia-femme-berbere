import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { handleDebat, debatPublic, resultats } from '../lib/debat.mjs';
import { THEMES, tirerThemes } from '../content/debats.mjs';
import { apercuPublic } from '../lib/apercus-publics.mjs';
import { zoneDuPays, dansZone, carteVitrine } from '../src/apercus-profils.mjs';
import { O, lib } from '../content/matching-options.mjs';
import { FORMULES_AGENCE, DOSSIER_DIASPORA, formuleAgence, texteContrat } from '../content/agence.mjs';
import { etatContrat } from '../lib/agence.mjs';

const ID = '11111111-1111-4111-8111-111111111111', A = '22222222-2222-4222-8222-222222222222', T = new Date('2027-01-01T19:00:00Z');
function monde({ actif = true, profil = null } = {}) {
  const db = { reglage: { actif, id: ID, question: 'Peut-on se marier sans être amoureux ?', code: 402, debut: '2027-01-01T18:00:00Z' }, votes: [], avis: [] };
  const ctx = { ipHash: 'ip', now: () => T,
    read: async (p) => {
      if (p.includes('platform_settings')) return [{ value: db.reglage }];
      if (p.includes('/annonces?')) return profil ? [profil] : [];
      if (p.includes('debat_avis')) return db.avis;
      const v = /votant=eq\.([^&]+)/.exec(p)?.[1], n = /votant=neq\.([^&]+)/.exec(p)?.[1];
      return db.votes.filter((x) => (!v || x.votant === v) && (!n || x.votant !== n));
    },
    call: async (p, o) => {
      if (o.method === 'DELETE') { const v = /votant=eq\.([^&]+)/.exec(p)[1]; db.votes = db.votes.filter((x) => x.votant !== v); return { ok: true }; }
      const row = JSON.parse(o.body);
      if (p.includes('platform_settings')) db.reglage = row.value; else { db.votes = db.votes.filter((x) => x.votant !== row.votant); db.votes.push(row); }
      return { ok: true };
    },
    insert: async (_t, row) => { db.avis.push(row); return row; } };
  return { db, go: async (action, b = {}, plus = {}) => { const r = await handleDebat(action, { debat: ID, appareil: A, ...b }, { ...ctx, ...plus }); return { status: r.status, ...(await r.json()) }; } };
}

test('débat : un visiteur vote une fois, sans voir les résultats', async () => {
  const { db, go } = monde();
  assert.equal((await go('debat_vote', { choix: 'oui' })).resultats, null);
  await go('debat_vote', { choix: 'non' });
  assert.equal(db.votes.length, 1); assert.equal(db.votes[0].choix, 'non');
  assert.equal((await go('debat_etat')).resultats, null);
  assert.equal((await go('debat_vote', { choix: 'x' })).status, 400);
});
test('débat : le vote du visiteur suit son compte, sans double voix', async () => {
  const { db, go } = monde(), user = { id: 'u1' };
  await go('debat_vote', { choix: 'oui' });
  const e = await go('debat_etat', {}, { user });
  assert.equal(e.mon_vote, 'oui'); assert.equal(e.resultats.total, 1);
  await go('debat_vote', { choix: 'nuance' }, { user });
  assert.equal(db.votes.length, 1); assert.ok(!JSON.stringify(db.votes).includes('u1'));
});
test('débat : avis réservé aux membres, administration réservée à Lamia, oubli fermé seul', async () => {
  const { go } = monde();
  assert.equal((await go('debat_avis', { texte: 'Mon avis complet' })).status, 401);
  assert.equal((await go('debat_avis', { texte: 'Mon avis complet' }, { user: { id: 'u' } })).status, 200);
  for (const a of ['debat_admin_lire', 'debat_admin_publier', 'debat_admin_fermer']) assert.equal((await go(a)).status, 403);
  assert.equal(debatPublic({ actif: true, id: ID, question: 'Question ?', debut: '2026-12-30T10:00:00Z' }, T), null);
});
test('débat : le profil du soir doit avoir accepté l’affichage ; changer de profil garde les votes', async () => {
  const q = 'Peut-on se marier sans être amoureux ?', ok = { anonyme_ok: true, visible_anonyme: true };
  for (const p of [null, { ...ok, bloque_at: 'x' }, { ...ok, anonyme_ok: false }, { ...ok, test: true }]) assert.equal((await monde({ profil: p }).go('debat_admin_publier', { question: q, code: '12' }, { admin: true })).status, 409);
  const m = monde({ profil: ok });
  const r = await m.go('debat_admin_publier', { question: q, code: '#TAYRI-12' }, { admin: true });
  assert.equal(r.debat.id, ID); assert.equal(r.debat.code, 12);
  assert.notEqual((await m.go('debat_admin_publier', { question: 'Une autre question ce soir ?', code: '' }, { admin: true })).debat.id, ID);
});
test('thèmes : assez courts pour l’écran, tirés sans répétition', () => {
  for (const l of Object.values(THEMES)) { assert.ok(l.every((q) => q.length <= 120)); assert.equal(new Set([0, 3, 6, 9].flatMap((d) => l === THEMES.tous ? tirerThemes('tous', d) : tirerThemes('diaspora', d))).size, 12); }
  assert.equal(resultats([]).total, 0);
});
test('zones : chaque pays de la diaspora tombe dans le bon onglet, valeur ou libellé', () => {
  for (const [p, z] of [['France', 'europe'], ['Suisse', 'europe'], ['Canada', 'canada'], ['USA', 'usa'], ['Emirats arabes unis', 'golfe'], ['Koweit', 'golfe'], ['Algerie', 'algerie'], ['Maroc', '']]) { assert.ok(O.pays.includes(p), p); assert.equal(zoneDuPays(p), z); assert.equal(zoneDuPays(lib(p)), z); }
  assert.ok(dansZone('Maroc', 'tous')); assert.ok(!dansZone('Maroc', 'europe'));
});
test('aperçu : le projet s’affiche, jamais la ville ni le métier', () => {
  const a = apercuPublic({ ref: 4, genre: 'femme', birth_date: '1995-01-01', pays: 'Canada', status: 'publiee', visible_anonyme: true, anonyme_ok: true, test: false, en_match: false, identite_verifiee_at: '2026-12-01', zone: 'Canada', ville: 'Montréal', profession: 'Pharmacienne' }, T);
  assert.equal(a.projet, 'Cherche au Canada');
  assert.match(carteVitrine(a), /Cherche au Canada/); assert.doesNotMatch(JSON.stringify(a), /Montréal|Pharma/);
});
test('Dossier Diaspora : 149 €, contrat écrit, sans garantie, jamais payable avant le 15e jour', () => {
  assert.equal(formuleAgence('diaspora').prix, 14900); assert.ok(!FORMULES_AGENCE.includes(DOSSIER_DIASPORA));
  const c = { formule: 'diaspora', prix_centimes: 14900, paiement: '1x', prenom: 'A', nom: 'A B', email: 'a@b.fr', signe_at: '2027-01-01T10:00:00Z', statut: 'signe', echeances_payees: 0 };
  const txt = JSON.stringify(texteContrat(c, { adresse: 'x' }));
  assert.match(txt, /149 €/); assert.match(txt, /rétract/); assert.doesNotMatch(txt, /garantie Matching VIP/);
  assert.equal(etatContrat(c, new Date('2027-01-14T10:00:00Z')).paiement.ouvert, false);
  assert.equal(etatContrat(c, new Date('2027-01-16T11:00:00Z')).paiement.ouvert, true);
  assert.match(JSON.stringify(texteContrat({ ...c, formule: 'engagement' }, { adresse: 'x' })), /garantie Matching VIP/);
});
test('migration : rejouable, et accepte le Dossier Diaspora', async () => {
  const db = new PGlite(), lire = (f) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8');
  await db.exec('create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key);');
  await db.exec(lire('20261203090000_agence_contrats.sql'));
  const m = lire('20270101130000_debat_et_dossier_diaspora.sql'); await db.exec(m); await db.exec(m);
  await db.query("insert into agence_contrats(prenom,email,formule) values('A','a@b.fr','diaspora')");
  await assert.rejects(db.query("insert into agence_contrats(prenom,email,formule) values('A','a@b.fr','autre')"));
  await assert.rejects(db.query(`insert into debat_votes values('${ID}','v','r','peut-etre')`));
});
