import test from 'node:test';
import assert from 'node:assert/strict';
import { actionAbonnement, traiterEvenementAbonnement, etatAbonnement, consommerUnite, rendreUnite, reinvitationPayanteActive, coeurAnimePayantActive } from '../lib/abonnements.mjs';
import { unite, formule } from '../content/abonnements.mjs';

const U = '10000000-0000-4000-8000-000000000001';
const V = '10000000-0000-4000-8000-000000000002';
const A = '20000000-0000-4000-8000-000000000001';
const B = '20000000-0000-4000-8000-000000000002';
const I = '30000000-0000-4000-8000-000000000001';
const email = 'membre@example.test';
const env = { CHECKOUT_ENABLED: 'true', REINVITATION_PAYANTE_ACTIVE: 'true', COEUR_ANIME_PAYANT_ACTIVE: 'true', STRIPE_SECRET_KEY: 'sk_test_fixture', SUPABASE_SERVICE_ROLE_KEY: 'fixture' };
const req = (auth = true) => new Request('https://tayri.app/api/preorder', { method: 'POST', headers: auth ? { Authorization: 'Bearer fixture' } : {} });
const body = { action: 'abonnement_payer', unite: 'reinvitation', ref: 31, cgv_accepted: true };
const morceaux = (s) => { let n = 0, m = ''; const out = []; for (const c of s) { if (c === '(') n++; if (c === ')') n--; if (c === ',' && !n) { out.push(m); m = ''; } else m += c; } if (m) out.push(m); return out; };
function convient(row, s) {
  if (s.startsWith('or(')) return morceaux(s.slice(3, -1)).some((x) => convient(row, x));
  if (s.startsWith('and(')) return morceaux(s.slice(4, -1)).every((x) => convient(row, x));
  const m = s.match(/^([a-z_]+)\.(not\.is|is|eq|ilike|in)\.(.*)$/);
  if (!m) return true;
  const [, k, op, v] = m;
  if (op === 'is') return row[k] == null;
  if (op === 'not.is') return row[k] != null;
  if (op === 'in') return v.slice(1, -1).split(',').includes(String(row[k]));
  if (op === 'ilike') return String(row[k] || '').toLowerCase() === v.toLowerCase();
  return String(row[k]) === v;
}
function monde() {
  const db = {
    annonces: [{ id: A, ref: 21, user_id: U, status: 'publiee', test: false }, { id: B, ref: 31, user_id: V, status: 'publiee', test: false }],
    annonce_interets: [{ id: I, demandeur_id: A, cible_ref: 31, statut: 'pas_compatible', reponse: 'non', reciproque: false, relances: 0 }],
    profils_outil: [], blocages: [], discussions: [], abonnements: [], formules_offertes: [], achats_unite: [],
  };
  const appels = [], ecritures = [], lectures = [];
  let panne = null;
  const fetcher = async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname === '/auth/v1/user') return Response.json({ id: U, email, app_metadata: {} });
    const table = url.pathname.split('/').pop();
    if (panne && table === panne) return Response.json({ error: 'indisponible' }, { status: 503 });
    let rows = db[table] || [];
    for (const [k, v] of url.searchParams) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(k)) continue;
      rows = rows.filter((r) => convient(r, k === 'or' ? `or${v}` : k === 'and' ? `and${v}` : `${k}.${v}`));
    }
    if (init.method) {
      const b = init.body ? JSON.parse(init.body) : null;
      ecritures.push([table, init.method, b, input]);
      if (init.method === 'POST' && table === 'achats_unite') {
        if (db.achats_unite.some((r) => r.stripe_session_id === b.stripe_session_id)) return Response.json([]);
        const row = { id: `achat-${db.achats_unite.length}`, utilisees: 0, ...b };
        db.achats_unite.push(row);
        return Response.json([row]);
      }
      if (init.method === 'PATCH') { for (const r of rows) Object.assign(r, b); return Response.json(rows); }
      return Response.json([]);
    }
    lectures.push(input);
    const limit = Number(url.searchParams.get('limit')) || rows.length;
    const offset = Number(url.searchParams.get('offset')) || 0;
    return Response.json(rows.slice(offset, offset + limit));
  };
  const stripe = { checkout: { sessions: { create: async (p) => { appels.push(p); return { url: 'https://checkout.stripe.com/fixture' }; } } } };
  const payer = (extra = {}, options = {}) => actionAbonnement({ ...body, ...extra }, req(options.auth !== false), { env: options.env || env, fetcher, stripe });
  return { db, appels, ecritures, lectures, fetcher, stripe, payer, panne: (table) => { panne = table; } };
}

test('réinvitation : offre de 3 €, un seul crédit ; le mot est facultatif et gratuit', async () => {
  assert.equal(unite('reinvitation').nom, 'Une réinvitation');
  assert.equal(unite('reinvitation').prix, 300);
  assert.equal(unite('reinvitation').lot, 1);
  assert.match(unite('reinvitation').texte, /gratuitement/);
  const m = monde();
  for (const message of [undefined, '', 'Une nouvelle invitation, avec plaisir.']) {
    assert.equal((await m.payer({ message, prix: 1, quantite: 5 })).status, 200);
    const p = m.appels.at(-1);
    assert.equal(p.mode, 'payment');
    assert.equal(p.ui_mode, 'hosted');
    assert.match(p.integration_identifier, /^tayri_reinvitation_[a-z]{8}$/);
    assert.equal(p.line_items[0].quantity, 1);
    assert.equal(p.line_items[0].price_data.unit_amount, 300);
    assert.equal(p.metadata.quantite, '1');
    assert.equal(p.metadata.user_id, U);
    assert.equal(p.metadata.email, email);
    assert.equal(p.metadata.interet_id, I);
    assert.equal(p.metadata.message, undefined);
    assert.equal(p.success_url, 'https://tayri.app/mon-espace/?reinvitation=1&paiement=ok&session_id={CHECKOUT_SESSION_ID}#coeurs-envoyes');
    assert.equal(p.cancel_url, 'https://tayri.app/mon-espace/?reinvitation=1&paiement=annule#coeurs-envoyes');
  }
});

test('offre payante fermée par défaut, même en appel direct, sans ouvrir de Checkout', async () => {
  for (const value of [undefined, 'false', true, 'TRUE']) {
    const m = monde();
    assert.equal(reinvitationPayanteActive({ REINVITATION_PAYANTE_ACTIVE: value }), false);
    const r = await m.payer({}, { env: { ...env, REINVITATION_PAYANTE_ACTIVE: value } });
    assert.equal(r.status, 503);
    assert.equal((await r.json()).error, 'reinvitation_indisponible');
    assert.equal(m.appels.length, 0);
  }
});

test('compte connecté, CGV et référence valides sont obligatoires avant de faire payer', async () => {
  const m = monde();
  assert.equal((await m.payer({}, { auth: false })).status, 401);
  assert.equal((await m.payer({ cgv_accepted: false })).status, 400);
  for (const ref of [0, -1, '31abc', 1.5, undefined]) assert.equal((await m.payer({ ref })).status, 400);
  assert.equal(m.appels.length, 0);
});

test('seul le propriétaire d’un cœur réellement refusé peut acheter une réinvitation', async () => {
  for (const changement of [{ demandeur_id: B }, { statut: 'a_traiter', reponse: null }, { reponse: 'oui' }, { reciproque: true }, { annule_motif: 'demandeur' }, { annule_motif: 'Annulé par Lamia' }]) {
    const m = monde();
    Object.assign(m.db.annonce_interets[0], changement);
    assert.equal((await m.payer()).status, 409);
    assert.equal(m.appels.length, 0);
  }
});

test('profil indisponible, suspendu, en pause ou d’un autre environnement : aucun achat', async () => {
  for (const cible of [{ status: 'refusee' }, { pause_at: '2026-12-11' }, { bloque_at: '2026-12-11' }, { photos_moderation: { etat: 'suspendu' } }, { test: true }, { user_id: null }]) {
    const m = monde();
    Object.assign(m.db.annonces[1], cible);
    assert.equal((await m.payer()).status, 409);
    assert.equal(m.appels.length, 0);
  }
});

test('blocage dans les deux sens, y compris les références du live : aucune vente', async () => {
  for (const inverse of [false, true]) {
    const m = monde();
    m.db.profils_outil.push({ ref: 5031, user_id: V });
    m.db.blocages.push(inverse ? { auteur_ref: 5031, cible_ref: 21 } : { auteur_ref: 21, cible_ref: 5031 });
    assert.equal((await m.payer()).status, 409);
    assert.equal(m.appels.length, 0);
  }
  const m = monde();
  m.db.discussions.push({ a_ref: 21, b_ref: 31, dematch_at: '2026-12-10', close_raison: 'dematch' });
  assert.equal((await m.payer()).status, 409);
});

test('un autre cœur actif entre les mêmes comptes empêche un achat via une ancienne référence refusée', async () => {
  const m = monde();
  m.db.profils_outil.push({ ref: 5031, user_id: V });
  m.db.annonce_interets.push({ id: 'autre', demandeur_id: A, cible_ref: 5031, statut: 'a_traiter', reponse: null, reciproque: false });
  const r = await m.payer();
  assert.equal(r.status, 409);
  assert.equal((await r.json()).error, 'interet_deja_actif');
  assert.equal(m.appels.length, 0);
});

test('les réinvitations encore incluses dans Passion et Prestige ne sont jamais facturées', async () => {
  for (const [formule, relances] of [['passion', 1], ['prestige', 3]]) {
    const m = monde();
    m.db.abonnements.push({ formule, statut: 'actif', email });
    m.db.annonce_interets[0].relances = relances;
    const r = await m.payer();
    assert.equal(r.status, 409);
    assert.equal((await r.json()).error, 'deja_inclus');
    assert.equal(m.appels.length, 0);
  }
});

test('un crédit neuf reste visible et consommable après 50 anciens achats ; pas de deuxième achat', async () => {
  const m = monde();
  m.db.achats_unite.push(...Array.from({ length: 50 }, (_, n) => ({ id: `ancien-${n}`, email, type: 'coeur_message', quantite: 1, utilisees: 1 })));
  m.db.achats_unite.push({ id: 'neuf', email, type: 'reinvitation', quantite: 1, utilisees: 0 });
  assert.equal((await etatAbonnement(email, { env, fetcher: m.fetcher })).unites.reinvitation, 1);
  assert.equal((await (await m.payer()).json()).error, 'reinvitation_disponible');
  assert.equal(m.appels.length, 0);
  assert.equal(await consommerUnite(email, 'reinvitation', { env, fetcher: m.fetcher }), 'neuf');
  assert.equal(await consommerUnite(email, 'reinvitation', { env, fetcher: m.fetcher }), null);
  assert.match(m.ecritures.at(-1)[3], /email=ilike.membre%40example.test&type=eq.reinvitation&utilisees=eq.0/);
});

test('une panne de lecture du stock ou des blocages ne vaut jamais permission de vendre', async () => {
  for (const table of ['achats_unite', 'blocages']) {
    const m = monde();
    m.panne(table);
    assert.equal((await m.payer()).status, 503);
    assert.equal(m.appels.length, 0);
  }
});

const evenement = (extra = {}) => ({ type: 'checkout.session.completed', data: { object: { id: 'cs_test_reinvitation', payment_status: 'paid', amount_total: 300, currency: 'eur', customer_email: 'autre@example.test', metadata: { kind: 'achat_unite', type: 'reinvitation', quantite: '1', user_id: U, email }, ...extra } } });
test('webhook payé : un seul crédit au compte acheteur, jamais de message envoyé, même rejoué ou vente refermée', async () => {
  const m = monde();
  const ctx = { env: { ...env, REINVITATION_PAYANTE_ACTIVE: 'false' }, fetcher: m.fetcher };
  await traiterEvenementAbonnement(evenement(), ctx);
  await traiterEvenementAbonnement(evenement(), ctx);
  assert.equal(m.db.achats_unite.length, 1);
  assert.deepEqual([m.db.achats_unite[0].email, m.db.achats_unite[0].quantite, m.db.achats_unite[0].utilisees], [email, 1, 0]);
  assert.equal(m.ecritures.filter(([t]) => t === 'annonce_interets').length, 0);
  const m2 = monde();
  await traiterEvenementAbonnement({ ...evenement(), type: 'checkout.session.async_payment_succeeded' }, { env, fetcher: m2.fetcher });
  assert.equal(m2.db.achats_unite.length, 1);
});

test('paiement impayé ou incohérent : aucun crédit n’est accordé', async () => {
  const m = monde();
  assert.equal((await traiterEvenementAbonnement(evenement({ payment_status: 'unpaid' }), { env, fetcher: m.fetcher })).status, 'unpaid');
  for (const extra of [{ amount_total: 1 }, { currency: 'usd' }, { metadata: { ...evenement().data.object.metadata, quantite: '5' } }]) {
    await assert.rejects(traiterEvenementAbonnement(evenement(extra), { env, fetcher: m.fetcher }), /achat_incoherent/);
  }
  assert.equal(m.db.achats_unite.length, 0);
});

test('restitution : propriétaire, type et CAS sont vérifiés ; une seconde restitution échoue', async () => {
  const m = monde();
  m.db.achats_unite.push({ id: 'credit', email, type: 'reinvitation', quantite: 1, utilisees: 1 });
  assert.equal(await rendreUnite('credit', { env, fetcher: m.fetcher, email: 'autre@example.test', type: 'reinvitation' }), false);
  assert.equal(await rendreUnite('credit', { env, fetcher: m.fetcher, email, type: 'coeur_message' }), false);
  assert.equal(await rendreUnite('credit', { env, fetcher: m.fetcher, email, type: 'reinvitation' }), true);
  assert.equal(await rendreUnite('credit', { env, fetcher: m.fetcher, email, type: 'reinvitation' }), false);
});

test('le retour Checkout vérifie le propriétaire de la session avant de créditer', async () => {
  const m = monde();
  m.stripe.checkout.sessions.retrieve = async () => ({ ...evenement().data.object, status: 'complete', livemode: false });
  const b = { action: 'abonnement_confirmer', session_id: 'cs_test_reinvitation' };
  assert.equal((await actionAbonnement(b, req(false), { env, fetcher: m.fetcher, stripe: m.stripe })).status, 403);
  assert.equal(m.db.achats_unite.length, 0);
  assert.equal((await actionAbonnement(b, req(), { env, fetcher: m.fetcher, stripe: m.stripe })).status, 200);
  assert.equal(m.db.achats_unite.length, 1);
});

test('Découverte : aucun nouveau cœur mensuel offert ; les inclus Passion et Prestige sont conservés', () => {
  assert.equal(formule('decouverte').coeursMois, 0);
  assert.ok(!formule('decouverte').avantages.some((s) => /cœur.*offert chaque mois/.test(s)));
  assert.deepEqual(['passion', 'prestige'].map((f) => [formule(f).coeursMois, formule(f).relancesRefus]), [[3, 2], [10, 4]]);
});

test('un cœur animé vaut 2 € avec ou sans mot ; retour au profil choisi et un seul crédit', async () => {
  assert.equal(unite('coeur_anime').nom, 'Un cœur animé');
  assert.equal(unite('coeur_anime').prix, 200);
  const m = monde();
  m.db.annonce_interets.length = 0;
  for (const message of [undefined, '', 'Bonjour !']) {
    assert.equal((await m.payer({ unite: 'coeur_anime', message, prix: 1, quantite: 5 })).status, 200);
    const p = m.appels.at(-1);
    assert.equal(p.line_items[0].price_data.unit_amount, 200);
    assert.equal(p.line_items[0].quantity, 1);
    assert.equal(p.metadata.type, 'coeur_anime');
    assert.equal(p.ui_mode, 'hosted');
    assert.match(p.integration_identifier, /^tayri_coeur_anime_[a-z]{8}$/);
    assert.equal(p.metadata.quantite, '1');
    assert.equal(p.metadata.message, undefined);
    assert.equal(p.success_url, 'https://tayri.app/rencontres/swipe/?coeuranime=1&paiement=ok&session_id={CHECKOUT_SESSION_ID}&profil=31');
    assert.equal(p.cancel_url, 'https://tayri.app/rencontres/swipe/?coeuranime=1&paiement=annule&profil=31');
  }
});

test('le paiement des cœurs animés reste fermé par défaut, indépendamment de celui des réinvitations', async () => {
  for (const value of [undefined, 'false', true]) {
    const m = monde();
    assert.equal(coeurAnimePayantActive({ COEUR_ANIME_PAYANT_ACTIVE: value }), false);
    const r = await m.payer({ unite: 'coeur_anime' }, { env: { ...env, COEUR_ANIME_PAYANT_ACTIVE: value } });
    assert.equal(r.status, 503);
    assert.equal((await r.json()).error, 'coeur_anime_indisponible');
    assert.equal(m.appels.length, 0);
  }
});

test('un cœur à 2 € ne contourne ni un refus ni une invitation déjà active', async () => {
  const m = monde();
  assert.equal((await (await m.payer({ unite: 'coeur_anime' })).json()).error, 'reinvitation_requise');
  Object.assign(m.db.annonce_interets[0], { statut: 'a_traiter', reponse: null });
  assert.equal((await (await m.payer({ unite: 'coeur_anime' })).json()).error, 'interet_deja_actif');
  assert.equal(m.appels.length, 0);
});

test('Passion et Prestige utilisent leur stock avant de pouvoir acheter un cœur supplémentaire', async () => {
  for (const f of ['passion', 'prestige']) {
    const m = monde();
    m.db.annonce_interets.length = 0;
    m.db.abonnements.push({ email, statut: 'actif', formule: f });
    m.db.achats_unite.push({ id: 'inclus', email, type: 'coeur_message', quantite: 1, utilisees: 0 });
    assert.equal((await (await m.payer({ unite: 'coeur_anime' })).json()).error, 'coeur_disponible');
    assert.equal(m.appels.length, 0);
    m.db.achats_unite[0].utilisees = 1;
    assert.equal((await m.payer({ unite: 'coeur_anime' })).status, 200);
    assert.equal(m.appels.length, 1);
  }
});

test('les anciens lots de cœurs et un crédit neuf après cent achats restent visibles et utilisables', async () => {
  const m = monde();
  m.db.annonce_interets.length = 0;
  m.db.achats_unite.push(...Array.from({ length: 100 }, (_, n) => ({ id: `ancien-${n}`, email, type: 'coeur_message', quantite: 3, utilisees: 3 })));
  m.db.achats_unite.push({ id: 'neuf', email, type: 'coeur_message', quantite: 1, utilisees: 0 });
  assert.equal((await etatAbonnement(email, { env, fetcher: m.fetcher })).unites.coeur_message, 1);
  assert.equal((await (await m.payer({ unite: 'coeur_anime' })).json()).error, 'coeur_disponible');
  assert.equal(m.appels.length, 0);
  assert.equal(await consommerUnite(email, 'coeur_message', { env, fetcher: m.fetcher }), 'neuf');
  assert.equal(await consommerUnite(email, 'coeur_message', { env, fetcher: m.fetcher }), null);
  m.db.achats_unite.push({ id: 'ancien-inclus', email, type: 'coeur_message', quantite: 10, utilisees: 8 });
  assert.equal((await etatAbonnement(email, { env, fetcher: m.fetcher })).unites.coeur_message, 2);
});

test('le webhook du cœur animé attribue une seule fois le crédit historique, sans envoyer de cœur', async () => {
  const m = monde();
  const e = evenement({ amount_total: 200, metadata: { ...evenement().data.object.metadata, type: 'coeur_anime' } });
  const ctx = { env: { ...env, COEUR_ANIME_PAYANT_ACTIVE: 'false' }, fetcher: m.fetcher };
  await traiterEvenementAbonnement(e, ctx);
  await traiterEvenementAbonnement(e, ctx);
  assert.equal(m.db.achats_unite.length, 1);
  assert.deepEqual([m.db.achats_unite[0].type, m.db.achats_unite[0].email, m.db.achats_unite[0].quantite, m.db.achats_unite[0].utilisees], ['coeur_message', email, 1, 0]);
  assert.equal(m.ecritures.filter(([t]) => t === 'annonce_interets').length, 0);
  await assert.rejects(traiterEvenementAbonnement(evenement({ metadata: e.data.object.metadata }), ctx), /achat_incoherent/);
});

test('le retour du cœur animé vérifie le propriétaire et conserve le type produit pour la reprise UI', async () => {
  const m = monde();
  m.stripe.checkout.sessions.retrieve = async () => ({ ...evenement({ amount_total: 200, metadata: { ...evenement().data.object.metadata, type: 'coeur_anime' } }).data.object, status: 'complete', livemode: false });
  const b = { action: 'abonnement_confirmer', session_id: 'cs_test_reinvitation' };
  assert.equal((await actionAbonnement(b, req(false), { env, fetcher: m.fetcher, stripe: m.stripe })).status, 403);
  const r = await actionAbonnement(b, req(), { env, fetcher: m.fetcher, stripe: m.stripe });
  assert.equal((await r.json()).type, 'coeur_anime');
  assert.equal(m.db.achats_unite[0].type, 'coeur_message');
});
