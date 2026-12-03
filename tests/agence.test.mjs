import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMULES_AGENCE, echeances, echeanceDue, texteContrat } from '../content/agence.mjs';
import { actionAgence, etatContrat, traiterPaiementAgence } from '../lib/agence.mjs';

const ID = '11111111-1111-4111-8111-111111111111', JETON = '22222222-2222-4222-8222-222222222222';
const JOUR = 86400e3;

function monde(contrat, { adresse = '12 rue de la Paix, 35000 Rennes', t = new Date('2026-12-03T10:00:00Z') } = {}) {
  const db = { c: contrat ? { id: ID, jeton: JETON, prenom: 'Sonia', email: 'sonia@ex.fr', formule: 'engagement', paiement: '1x', prix_centimes: 129000, echeances_payees: 0, relance_echeance: 0, presentations: 0, ...contrat } : null, patches: [], emails: [], inserts: [], sessions: [] };
  const ctx = {
    now: () => t, admin: false, user: null, ipHash: 'h',
    read: async (p) => (db.c && p.includes(`id=eq.${ID}`) && (!p.includes('jeton=') || p.includes(`jeton=eq.${JETON}`)) ? [db.c] : []),
    insert: async (table, row) => { db.inserts.push(row); return row; },
    patch: async (_t, _f, row) => { db.patches.push(row); Object.assign(db.c, row); return { ok: true }; },
    call: async (_p, init) => { const row = JSON.parse(init.body); db.patches.push(row); Object.assign(db.c, row); return { ok: true, json: async () => [db.c] }; },
    setting: async () => adresse, saveSetting: async () => {},
    email: async (to, sujet) => { db.emails.push({ to, sujet }); return true; },
    alerter: async () => {},
    env: { CHECKOUT_ENABLED: 'true' },
    stripe: { checkout: { sessions: { create: async (s) => { db.sessions.push(s); return { url: 'https://checkout.stripe.com/x' }; } } } },
  };
  return { db, ctx, run: async (action, b = {}) => { const r = await actionAgence(action, { c: ID, t: JETON, ...b }, ctx); return { status: r.status, body: await r.json() }; } };
}

test('grille : 790 €, 1 290 €, 2 490 €, jamais plus d’un an', () => {
  assert.deepEqual(FORMULES_AGENCE.map((f) => f.prix), [79000, 129000, 249000]);
  assert.ok(FORMULES_AGENCE.every((f) => f.mois <= 12));
});

test('3 fois sans frais : le total exact', () => {
  const e = echeances(129000, '3x');
  assert.equal(e.length, 3);
  assert.equal(e.reduce((a, b) => a + b, 0), 129000);
});

test('le contrat contient les mentions obligatoires', () => {
  const txt = JSON.stringify(texteContrat({ formule: 'essentiel', prix_centimes: 79000, paiement: '1x', prenom: 'A', nom: 'A B', email: 'a@b.fr', recherche: 'Un homme sérieux', signe_at: '2026-12-03T10:00:00Z' }, { adresse: '12 rue X, Rennes' }));
  for (const m of ['12 rue X, Rennes', '790 €', 'Un homme sérieux', 'renouvelle jamais automatiquement', 'rétract', '6 mois']) assert.ok(txt.includes(m), m);
});

test('aucun paiement pendant les 14 jours de rétractation', () => {
  const signe = '2026-12-03T10:00:00Z';
  const c = { statut: 'signe', signe_at: signe, paiement: '1x', prix_centimes: 79000, echeances_payees: 0 };
  assert.equal(etatContrat(c, new Date(Date.parse(signe) + 14 * JOUR)).paiement.ouvert, false);
  assert.equal(etatContrat(c, new Date(Date.parse(signe) + 15 * JOUR)).paiement.ouvert, true);
  assert.equal(etatContrat(c, new Date(Date.parse(signe) + 13 * JOUR)).peut_retracter, true);
  assert.equal(etatContrat(c, new Date(Date.parse(signe) + 15 * JOUR)).peut_retracter, false);
  assert.equal(echeanceDue(signe, 1).getTime() - echeanceDue(signe, 0).getTime(), 30 * JOUR);
});

test('demande de rendez-vous : majeur et contact obligatoires, Lamia prévenue', async () => {
  const { db, ctx } = monde(null);
  const r1 = await actionAgence('agence_decouverte', { prenom: 'Sonia', email: 'sonia@ex.fr', formule: 'engagement' }, ctx);
  assert.equal(r1.status, 400);
  const r2 = await actionAgence('agence_decouverte', { prenom: 'Sonia', email: 'sonia@ex.fr', formule: 'engagement', majeur: true }, ctx);
  assert.equal(r2.status, 200);
  assert.equal(db.inserts[0].formule, 'engagement');
});

test('signature : exemplaire par email, puis rétractation possible sans rien payer', async () => {
  const { db, run } = monde({ statut: 'contrat_envoye' });
  const s = await run('agence_signer', { nom: 'Sonia Amrani', recherche: 'Un homme kabyle sérieux, 30 à 40 ans', lu: true });
  assert.equal(s.status, 200);
  assert.equal(db.c.statut, 'signe');
  assert.ok(db.c.contrat_texte.length > 5);
  assert.equal(db.emails.length, 1);
  assert.equal(s.body.contrat.paiement.ouvert, false);
  const p = await run('agence_payer');
  assert.equal(p.body.error, 'pas_encore');
  const r = await run('agence_retracter');
  assert.equal(r.status, 200);
  assert.equal(db.c.statut, 'retracte');
});

test('pas de signature sans adresse de Lamia sur le contrat', async () => {
  const { run } = monde({ statut: 'contrat_envoye' }, { adresse: '' });
  const s = await run('agence_signer', { nom: 'Sonia Amrani', recherche: 'Un homme kabyle sérieux', lu: true });
  assert.equal(s.body.error, 'contrat_indisponible');
});

test('le 15e jour, le paiement s’ouvre et le soir un email part une seule fois', async () => {
  const signe = new Date('2026-11-01T10:00:00Z');
  const { db, run, ctx } = monde({ statut: 'signe', signe_at: signe.toISOString(), fin_at: '2027-11-01T10:00:00Z' }, { t: new Date(signe.getTime() + 16 * JOUR) });
  const p = await run('agence_payer');
  assert.equal(p.body.url, 'https://checkout.stripe.com/x');
  assert.equal(db.sessions[0].line_items[0].price_data.unit_amount, 129000);
  assert.equal(db.sessions[0].metadata.echeance, '1');
  ctx.read = async () => [db.c];
  await actionAgence('agence_cron', {}, ctx);
  await actionAgence('agence_cron', {}, ctx);
  assert.equal(db.emails.length, 1);
});

test('Lamia ne peut pas envoyer de contrat sans son adresse', async () => {
  const { ctx } = monde({ statut: 'decouverte' }, { adresse: '' });
  ctx.admin = true;
  const r = await actionAgence('agence_admin_envoyer', { id: ID, formule: 'essentiel', paiement: '3x' }, ctx);
  assert.equal(r.status, 409);
});

test('Lamia envoie le contrat : prix de la grille, lien personnel', async () => {
  const { db, ctx } = monde({ statut: 'decouverte', prix_centimes: null });
  ctx.admin = true;
  const r = await actionAgence('agence_admin_envoyer', { id: ID, formule: 'sur_mesure', paiement: '3x' }, ctx);
  const d = await r.json();
  assert.equal(db.c.prix_centimes, 249000);
  assert.equal(db.c.statut, 'contrat_envoye');
  assert.match(d.lien, /\/agence-matrimoniale\/contrat\/\?c=/);
});

test('les actions de Lamia sont fermées aux autres', async () => {
  const { ctx } = monde({ statut: 'decouverte' });
  const r = await actionAgence('agence_admin_liste', {}, ctx);
  assert.equal(r.status, 403);
});

test('webhook : l’échéance payée passe par la fonction de la base', async () => {
  let appel;
  const fetcher = async (url, init) => { appel = { url, body: JSON.parse(init.body) }; return { ok: true, json: async () => true }; };
  const r = await traiterPaiementAgence({ payment_status: 'paid', amount_total: 43000, metadata: { kind: 'agence_matrimoniale', contrat_id: ID, echeance: '1' } }, { env: { SUPABASE_SERVICE_ROLE_KEY: 'k' }, fetcher });
  assert.equal(r.enregistre, true);
  assert.match(appel.url, /rpc\/agence_paiement$/);
  assert.deepEqual(appel.body, { p_id: ID, p_echeance: 1, p_montant: 43000 });
});
