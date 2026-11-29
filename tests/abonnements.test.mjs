import test from 'node:test';
import assert from 'node:assert/strict';
import { actionAbonnement, traiterEvenementAbonnement, etatAbonnement } from '../lib/abonnements.mjs';
import { FORMULES, prixAnnuel, prixMensuel, unite } from '../content/abonnements.mjs';

const env = { CHECKOUT_ENABLED: 'true', STRIPE_SECRET_KEY: 'sk_test_x', SUPABASE_SERVICE_ROLE_KEY: 'srv' };
const req = new Request('https://lamia-femme-berbere.com/api/preorder', { method: 'POST' });
const base = { action: 'abonnement_payer', cgv_accepted: true, email: 'nina@example.com', nom: 'Nina' };
const fauxStripe = () => { const appels = []; return { appels, checkout: { sessions: { create: async (p) => { appels.push(p); return { url: 'https://checkout.stripe.com/x' }; } } } }; };
const vide = async () => ({ ok: true, json: async () => [] });

test('les prix suivent la formule choisie par Lamia', () => {
  assert.deepEqual(FORMULES.map((f) => [f.id, f.mois]), [['decouverte', 0], ['passion', 900], ['prestige', 2900]]);
  assert.equal(prixMensuel(FORMULES[2], 0), 2200); assert.equal(prixMensuel(FORMULES[2], 19), 2200); assert.equal(prixMensuel(FORMULES[2], 20), 2900);
  assert.equal(prixAnnuel(FORMULES[2], 0), 22000); assert.equal(prixAnnuel(FORMULES[2]), 29000); assert.equal(prixMensuel(FORMULES[1], 0), 900);
});
test('abonnement mensuel et annuel : prix relus côté serveur', async () => {
  for (const [periode, montant, intervalle] of [['mois', 900, 'month'], ['an', 9000, 'year']]) {
    const s = fauxStripe();
    const r = await actionAbonnement({ ...base, formule: 'passion', periode, prix: 1 }, req, { env, fetcher: vide, stripe: s });
    assert.equal(r.status, 200);
    const p = s.appels[0];
    assert.equal(p.mode, 'subscription');
    assert.equal(p.line_items[0].price_data.unit_amount, montant);
    assert.equal(p.line_items[0].price_data.recurring.interval, intervalle);
    assert.equal(p.metadata.kind, 'abonnement');
    assert.equal(p.subscription_data.metadata.formule, 'passion');
  }
});
test('Prestige : 22 € pour les 20 premiers, puis 29 € (Lamia, 15 nov. 2026), et le prix vient toujours du serveur', async () => {
  const avec = (nb) => async (u) => ({ ok: true, json: async () => (String(u).includes('formule=eq.prestige') ? Array.from({ length: nb }, (_, i) => ({ id: i })) : []) });
  for (const [nb, periode, montant] of [[0, 'mois', 2200], [19, 'mois', 2200], [20, 'mois', 2900], [21, 'mois', 2900], [19, 'an', 22000], [20, 'an', 29000]]) {
    const s = fauxStripe();
    const r = await actionAbonnement({ ...base, formule: 'prestige', periode, prix: 1 }, req, { env, fetcher: avec(nb), stripe: s });
    assert.equal(r.status, 200);
    assert.equal(s.appels[0].line_items[0].price_data.unit_amount, montant);
    assert.equal(s.appels[0].metadata.prix_centimes, String(montant));
  }
  let d = await (await actionAbonnement({ action: 'abonnement_places' }, req, { env, fetcher: avec(17) })).json();
  assert.equal(d.restantes, 3); assert.equal(d.prix, 2200);
  d = await (await actionAbonnement({ action: 'abonnement_places' }, req, { env, fetcher: avec(21) })).json();
  assert.equal(d.restantes, 0); assert.equal(d.prix, 2900); assert.equal(d.prix_an, 29000);
  // Nombre de places illisible : pas de paiement, pour ne pas se tromper de prix.
  const s = fauxStripe();
  const r = await actionAbonnement({ ...base, formule: 'prestige' }, req, { env, fetcher: async (u) => (String(u).includes('formule=eq.prestige') ? { ok: false } : { ok: true, json: async () => [] }), stripe: s });
  assert.equal(r.status, 503); assert.equal(s.appels.length, 0);
});
test('formule gratuite, CGV absentes ou paiement fermé : aucun paiement', async () => {
  const s = fauxStripe();
  assert.equal((await actionAbonnement({ ...base, formule: 'decouverte' }, req, { env, fetcher: vide, stripe: s })).status, 400);
  assert.equal((await actionAbonnement({ ...base, cgv_accepted: false, formule: 'passion' }, req, { env, fetcher: vide, stripe: s })).status, 400);
  assert.equal((await actionAbonnement({ ...base, formule: 'passion' }, req, { env: { ...env, CHECKOUT_ENABLED: 'false' }, fetcher: vide, stripe: s })).status, 503);
  assert.equal(s.appels.length, 0);
});
test('déjà abonné : pas de second abonnement', async () => {
  const fetcher = async (u) => ({ ok: true, json: async () => (u.includes('abonnements?') ? [{ formule: 'passion', statut: 'actif' }] : []) });
  const r = await actionAbonnement({ ...base, formule: 'passion' }, req, { env, fetcher, stripe: fauxStripe() });
  assert.equal(r.status, 409);
});
test('achat à l’unité limité à 5', async () => {
  const s = fauxStripe();
  await actionAbonnement({ ...base, unite: 'speed_dating', quantite: 40 }, req, { env, fetcher: vide, stripe: s });
  assert.equal(s.appels[0].mode, 'payment');
  assert.equal(s.appels[0].line_items[0].quantity, 5);
  assert.equal(s.appels[0].line_items[0].price_data.unit_amount, 1200);
});
test('notification Stripe : abonnement enregistré une seule fois, puis mis à jour', async () => {
  const ecrits = [];
  const fetcher = async (u, o = {}) => { ecrits.push([u, o.method, o.body && JSON.parse(o.body)]); return { ok: true, json: async () => (u.includes('on_conflict') ? [{}] : []) }; };
  const session = { id: 'cs_1', subscription: 'sub_1', customer: 'cus_1', customer_details: { email: 'Nina@Example.com' }, metadata: { kind: 'abonnement', formule: 'prestige', periode: 'an', nom: 'Nina' } };
  const r = await traiterEvenementAbonnement({ type: 'checkout.session.completed', data: { object: session } }, { env, fetcher });
  assert.equal(r.status, 'created');
  const [url, , ligne] = ecrits.find(([u]) => u.includes('abonnements?on_conflict'));
  assert.match(url, /stripe_subscription_id/);
  assert.equal(ligne.email, 'nina@example.com'); assert.equal(ligne.formule, 'prestige'); assert.equal(ligne.periode, 'an');
  const r2 = await traiterEvenementAbonnement({ type: 'customer.subscription.updated', data: { object: { id: 'sub_1', status: 'active', cancel_at_period_end: true, items: { data: [{ current_period_end: 1800000000 }] }, metadata: { kind: 'abonnement' } } } }, { env, fetcher });
  assert.equal(r2.status, 'actif');
  const maj = ecrits.at(-1); assert.equal(maj[1], 'PATCH'); assert.equal(maj[2].resiliation_prevue, true);
});
test('état : crédits à l’unité restants', async () => {
  const fetcher = async (u) => ({ ok: true, json: async () => (u.includes('achats_unite') ? [{ type: 'mise_en_relation', quantite: 3, utilisees: 1 }, { type: 'speed_dating', quantite: 1, utilisees: 1 }] : []) });
  const e = await etatAbonnement('a@b.fr', { env, fetcher });
  assert.deepEqual(e.unites, { match_lamia_offertes: 0, mise_en_relation: 2, speed_dating: 0, coaching: 0, coaching_30: 0, sauver_couple: 0, live_priorite: 0, coeur_message: 0 });
  assert.equal(e.abonnement, null);
});
test('retour de paiement : la session est relue chez Stripe puis enregistrée', async () => {
  const ecrits = [];
  const fetcher = async (u, o = {}) => { ecrits.push([u, o.method]); return { ok: true, json: async () => (u.includes('on_conflict') ? [{}] : []) }; };
  const stripe = { checkout: { sessions: { retrieve: async () => ({ id: 'cs_test_1', status: 'complete', payment_status: 'paid', livemode: false, subscription: 'sub_9', customer: 'cus_9', customer_email: 'a@b.fr', metadata: { kind: 'abonnement', formule: 'passion', periode: 'mois' } }) } }, subscriptions: { retrieve: async () => ({ id: 'sub_9', status: 'active', items: { data: [{ current_period_end: 1800000000 }] }, metadata: { kind: 'abonnement' } }) } };
  const r = await actionAbonnement({ action: 'abonnement_confirmer', session_id: 'cs_test_1' }, req, { env, fetcher, stripe });
  const d = await r.json();
  assert.equal(d.statut, 'paye'); assert.equal(d.nom, 'Passion');
  assert(ecrits.some(([u]) => u.includes('abonnements?on_conflict')));
  assert(ecrits.some(([u, m]) => u.includes('stripe_subscription_id=eq.sub_9') && m === 'PATCH'));
  const faux = await actionAbonnement({ action: 'abonnement_confirmer', session_id: 'pas_une_session' }, req, { env, fetcher, stripe });
  assert.equal(faux.status, 400);
});

test('prix à l’unité et matchs en cours choisis par Lamia', () => {
  assert.deepEqual(FORMULES.map((f) => f.matchs), [1, 3, 6]);
  assert.equal(unite('mise_en_relation').prix, 500);
  assert.equal(unite('speed_dating').prix, 1200);
  assert.equal(unite('photo_match').prix, 300);
});
test('la photo du match : jamais sans compte, ni sans accord du match', async () => {
  const s = fauxStripe();
  const r1 = await actionAbonnement({ action: 'abonnement_payer', cgv_accepted: true, unite: 'photo_match', ref: 12 }, req, { env, fetcher: vide, stripe: s });
  assert.equal(r1.status, 401);
  const auth = new Request('https://lamia-femme-berbere.com/api/preorder', { method: 'POST', headers: { Authorization: 'Bearer t' } });
  const monde = (cible, interet = [{ id: 'i' }]) => async (u) => {
    const url = String(u);
    if (url.includes('/auth/v1/user')) return { ok: true, status: 200, json: async () => ({ id: '00000000-0000-0000-0000-000000000001', email: 'nina@example.com' }) };
    if (url.includes('annonces?ref=eq.12')) return { ok: true, json: async () => cible };
    if (url.includes('annonces?user_id')) return { ok: true, json: async () => [{ id: 'a1', ref: 5 }] };
    if (url.includes('profils_outil')) return { ok: true, json: async () => [] };
    if (url.includes('annonce_interets')) return { ok: true, json: async () => interet };
    if (url.includes('annonce_files')) return { ok: true, json: async () => [{ id: 'f' }] };
    return { ok: true, json: async () => [] };
  };
  const payer = (fetcher) => actionAbonnement({ action: 'abonnement_payer', cgv_accepted: true, unite: 'photo_match', ref: 12 }, auth, { env, fetcher, stripe: s });
  assert.equal((await payer(monde([{ id: 'c', ref: 12, photo_partage: false }]))).status, 409);
  assert.equal((await payer(monde([{ id: 'c', ref: 12, photo_partage: true }], []))).status, 409);
  assert.equal(s.appels.length, 0);
  assert.equal((await payer(monde([{ id: 'c', ref: 12, photo_partage: true }]))).status, 200);
  assert.equal(s.appels[0].line_items[0].price_data.unit_amount, 300);
  assert.equal(s.appels[0].metadata.photo_ref, '12');
  // Sans passer par Mon espace, le bouton public ne peut pas vendre la photo.
  assert.equal((await actionAbonnement({ ...base, unite: 'photo_match' }, req, { env, fetcher: vide, stripe: s })).status, 401);
});
test('l’heure de photo commence au paiement', async () => {
  const lignes = [];
  const fetcher = async (u, init) => { if (init?.method === 'POST') lignes.push(JSON.parse(init.body)); return { ok: true, json: async () => [{}] }; };
  const t = new Date('2026-11-03T10:00:00Z');
  await traiterEvenementAbonnement({ type: 'checkout.session.completed', data: { object: { id: 'cs_1', payment_status: 'paid', customer_email: 'x@y.fr', metadata: { kind: 'achat_unite', type: 'photo_match', quantite: '1', photo_ref: '12', email: 'nina@example.com' } } } }, { env, fetcher, now: () => t });
  assert.equal(lignes[0].photo_ref, 12);
  assert.equal(lignes[0].email, 'nina@example.com');
  assert.equal(lignes[0].photo_jusqu_a, '2026-11-03T11:00:00.000Z');
});

const authReq = new Request('https://lamia-femme-berbere.com/api/preorder', { method: 'POST', headers: { Authorization: 'Bearer t' } });
const NINA_U = { id: '00000000-0000-0000-0000-000000000001', email: 'nina@example.com' };
const mondeService = (tables = {}) => async (u) => {
  const url = String(u);
  if (url.includes('/auth/v1/user')) return { ok: true, status: 200, json: async () => NINA_U };
  for (const [k, v] of Object.entries(tables)) if (url.includes(`/rest/v1/${k}?`)) return { ok: true, json: async () => v };
  return { ok: true, json: async () => [] };
};
const payerService = (unite_, tables, extra = {}, s = fauxStripe()) => actionAbonnement({ action: 'abonnement_payer', cgv_accepted: true, unite: unite_, ...extra }, authReq, { env, fetcher: mondeService(tables), stripe: s });
test('prix des services à l’unité choisis par Lamia', () => {
  assert.deepEqual(['coaching', 'live_priorite', 'prolonger_discussion', 'profil_avant', 'qui_choisi'].map((x) => unite(x).prix), [1500, 500, 300, 500, 200]);
});
test('le coaching de 30 minutes s’achète à l’unité ; la visio de 15 minutes n’est plus vendue (28 nov. 2026)', async () => {
  const s = fauxStripe();
  await actionAbonnement({ ...base, unite: 'coaching_30' }, req, { env, fetcher: vide, stripe: s });
  assert.equal(s.appels[0].line_items[0].price_data.unit_amount, 3900);
  assert.equal((await actionAbonnement({ ...base, unite: 'coaching' }, req, { env, fetcher: vide, stripe: fauxStripe() })).status, 400);
});
test('services liés au compte : jamais sans compte, et vérifiés avant de payer', async () => {
  for (const x of ['profil_avant', 'qui_choisi', 'coeur_message']) assert.equal((await actionAbonnement({ ...base, unite: x }, req, { env, fetcher: vide, stripe: fauxStripe() })).status, 401);
  // Prolonger une discussion ne se vend plus (28 nov. 2026).
  assert.equal((await actionAbonnement({ ...base, unite: 'prolonger_discussion' }, req, { env, fetcher: vide, stripe: fauxStripe() })).status, 400);
  // Les cœurs avec message se vendent par 3, pour 5 €.
  const sc = fauxStripe();
  assert.equal((await payerService('coeur_message', { annonces: [{ id: 'a', ref: 12 }] }, {}, sc)).status, 200);
  assert.equal(sc.appels[0].line_items[0].price_data.unit_amount, 500); assert.equal(sc.appels[0].metadata.quantite, '3');
  assert.equal((await (await payerService('profil_avant', {})).json()).error, 'profil_requis');
  assert.equal((await payerService('profil_avant', { annonces: [{ id: 'a' }] })).status, 200);
  assert.equal((await (await payerService('qui_choisi', { abonnements: [{ formule: 'passion', statut: 'actif' }] })).json()).error, 'deja_inclus');
  assert.equal((await payerService('qui_choisi', {})).status, 200);
});
const fauxDb = (donnees = {}) => { const ecrits = []; let reclame = false; return { ecrits, fetcher: async (u, o = {}) => {
  const url = String(u); const corps = o.body ? JSON.parse(o.body) : null;
  if (o.method) ecrits.push([url.replace(/^.*\/rest\/v1\//, ''), o.method, corps]);
  if (o.method === 'PATCH' && corps.applique_at) { const r = reclame ? [] : [{}]; reclame = true; return { ok: true, json: async () => r }; }
  if (o.method === 'POST') return { ok: true, json: async () => [{}] };
  for (const [k, v] of Object.entries(donnees)) if (url.includes(`/rest/v1/${k}?`)) return { ok: true, json: async () => v };
  return { ok: true, json: async () => [] };
} }; };
const payeService = (type, extra) => ({ type: 'checkout.session.completed', data: { object: { id: 'cs_9', payment_status: 'paid', amount_total: 300, customer_email: 'nina@example.com', metadata: { kind: 'achat_unite', type, quantite: '1', email: 'nina@example.com', user_id: 'u1', ...extra } } } });
test('discussion prolongée de 7 jours à partir de sa fin, une seule fois', async () => {
  const d = fauxDb({ discussions: [{ id: 'd1', ferme_at: '2026-11-05T10:00:00Z', close_raison: null }] });
  const t = new Date('2026-11-04T10:00:00Z');
  await traiterEvenementAbonnement(payeService('prolonger_discussion', { cible: 'd1' }), { env, fetcher: d.fetcher, now: () => t });
  await traiterEvenementAbonnement(payeService('prolonger_discussion', { cible: 'd1' }), { env, fetcher: d.fetcher, now: () => t });
  const maj = d.ecrits.filter(([u]) => u.startsWith('discussions'));
  assert.equal(maj.length, 1);
  assert.equal(maj[0][2].ferme_at, '2026-11-12T10:00:00.000Z');
  assert.equal(d.ecrits.find(([u]) => u.startsWith('achats_unite?on_conflict'))[2].montant_centimes, 300);
});
test('discussion déjà terminée : 7 jours à partir d’aujourd’hui', async () => {
  const d = fauxDb({ discussions: [{ id: 'd1', ferme_at: '2026-10-01T10:00:00Z', close_raison: null }] });
  await traiterEvenementAbonnement(payeService('prolonger_discussion', { cible: 'd1' }), { env, fetcher: d.fetcher, now: () => new Date('2026-11-04T10:00:00Z') });
  assert.equal(d.ecrits.find(([u]) => u.startsWith('discussions'))[2].ferme_at, '2026-11-11T10:00:00.000Z');
});
test('profil mis en avant : 7 jours sur son annonce et sa fiche, cumulables', async () => {
  const d = fauxDb({ annonces: [{ avant_jusqu_a: '2026-11-06T10:00:00Z' }], profils_outil: [] });
  await traiterEvenementAbonnement(payeService('profil_avant', {}), { env, fetcher: d.fetcher, now: () => new Date('2026-11-04T10:00:00Z') });
  for (const t of ['annonces', 'profils_outil']) assert.equal(d.ecrits.find(([u]) => u.startsWith(`${t}?user_id=eq.u1`))[2].avant_jusqu_a, '2026-11-13T10:00:00.000Z');
});
test('qui m’a choisi·e : 24 heures à partir du paiement', async () => {
  const d = fauxDb();
  await traiterEvenementAbonnement(payeService('qui_choisi', {}), { env, fetcher: d.fetcher, now: () => new Date('2026-11-04T10:00:00Z') });
  assert.equal(d.ecrits[0][2].acces_jusqu_a, '2026-11-05T10:00:00.000Z');
});
test('échéance payée : encaissement noté, une ligne par facture', async () => {
  const d = fauxDb();
  await traiterEvenementAbonnement({ type: 'invoice.paid', data: { object: { id: 'in_1', subscription: 'sub_1', amount_paid: 2200, customer_email: 'N@x.fr', status_transitions: { paid_at: 1793713586 } } } }, { env, fetcher: d.fetcher });
  const e = d.ecrits.find(([u]) => u.startsWith('encaissements'))[2];
  assert.equal(e.montant_centimes, 2200); assert.equal(e.stripe_invoice_id, 'in_1'); assert.equal(e.email, 'n@x.fr');
});

test('coaching de 30 minutes et Sauver mon couple : les prix de Lamia', () => {
  assert.equal(unite('coaching_30').prix, 3900);
  assert.equal(unite('sauver_couple').prix, 8900);
  assert.ok(!unite('sauver_couple').depuisEspace);
});

test('Prestige : -20 % sur le love coaching ; le passage en priorité en live ne se vend plus', async () => {
  const { prixCoaching, unite, formule } = await import('../content/abonnements.mjs');
  assert.equal(prixCoaching(unite('coaching'), formule('prestige')), 1200);
  assert.equal(prixCoaching(unite('coaching_30'), formule('prestige')), 3120);
  assert.equal(prixCoaching(unite('sauver_couple'), formule('prestige')), 7120);
  assert.equal(prixCoaching(unite('sauver_couple'), formule('passion')), 8900);
  assert.equal(prixCoaching(unite('speed_dating'), formule('prestige')), 1200);
  assert.equal(unite('live_priorite').horsVente, true);
});

test('Passion → abonnement Couple : seulement avec l’accord, prix Couple à la prochaine échéance, pas pour l’annuel', async () => {
  const appels = [];
  const stripe = {
    subscriptions: { retrieve: async (id) => ({ id, metadata: { formule: 'passion' }, items: { data: [{ id: 'si_1' }] } }), update: async (id, p) => { appels.push(p); return { id }; } },
    products: { create: async () => ({ id: 'prod_couple' }) },
    coupons: { create: async (c) => { appels.push({ coupon: c }); return { id: 'coupon_1' }; } },
  };
  const ecrits = [];
  const monde = (abo) => async (u, init = {}) => {
    const url = String(u);
    if (url.includes('/auth/v1/user')) return { ok: true, status: 200, json: async () => NINA_U };
    if (init.method === 'PATCH' || init.method === 'POST') { ecrits.push([url, init.body]); return { ok: true, json: async () => [] }; }
    if (url.includes('/rest/v1/abonnements?')) return { ok: true, json: async () => abo };
    return { ok: true, json: async () => [] };
  };
  const ABO = { id: 'a1', formule: 'passion', periode: 'mois', prix_centimes: 900, stripe_subscription_id: 'sub_1' };
  assert.equal((await actionAbonnement({ action: 'abonnement_vers_couple' }, authReq, { env, fetcher: monde([ABO]), stripe })).status, 400);
  assert.equal((await actionAbonnement({ action: 'abonnement_vers_couple', accord: true }, authReq, { env, fetcher: monde([{ ...ABO, periode: 'an' }]), stripe })).status, 409);
  const r = await actionAbonnement({ action: 'abonnement_vers_couple', accord: true }, authReq, { env, fetcher: monde([ABO]), stripe });
  assert.equal(r.status, 200);
  // Le premier mois reste à 9 € : remise unique de 9 €, puis 18 €.
  assert.deepEqual([appels[0].coupon.amount_off, appels[0].coupon.duration], [900, 'once']);
  assert.equal(appels[1].items[0].price_data.unit_amount, 1800);
  assert.equal(appels[1].proration_behavior, 'none');
  assert.deepEqual(appels[1].discounts, [{ coupon: 'coupon_1' }]);
  assert.equal(appels[1].metadata.formule, 'couple');
  // Prestige → Couple Prestige (38 €).
  const r2 = await actionAbonnement({ action: 'abonnement_vers_couple', accord: true }, authReq, { env, fetcher: monde([{ ...ABO, formule: 'prestige', prix_centimes: 2200 }]), stripe });
  assert.equal(r2.status, 200);
  assert.equal(appels.at(-1).items[0].price_data.unit_amount, 3800);
  assert.equal(appels.at(-2).coupon.amount_off, 1600);
  assert.ok(ecrits.some(([u, body]) => u.includes('abonnements?id=eq.a1') && body.includes('"formule":"couple"')));
});
test('demander à Lamia une mise en relation : 8 €, payé par celui qui demande, profil en ligne des deux côtés', async () => {
  assert.equal(unite('match_lamia').prix, 800);
  const s = fauxStripe();
  const auth = new Request('https://lamia-femme-berbere.com/api/preorder', { method: 'POST', headers: { Authorization: 'Bearer t' } });
  const monde = ({ moi = [{ ref: 5 }], cible = [{ ref: 12 }] } = {}) => async (u) => {
    const url = String(u);
    if (url.includes('/auth/v1/user')) return { ok: true, status: 200, json: async () => ({ id: '00000000-0000-0000-0000-000000000001', email: 'nina@example.com' }) };
    if (url.includes('annonces?user_id')) return { ok: true, json: async () => moi };
    if (url.includes('annonces?ref=eq.12')) return { ok: true, json: async () => cible };
    return { ok: true, json: async () => [] };
  };
  const payer = (fetcher, ref = 12) => actionAbonnement({ action: 'abonnement_payer', cgv_accepted: true, unite: 'match_lamia', ref }, auth, { env, fetcher, stripe: s });
  assert.equal((await payer(monde({ moi: [] }))).status, 409); // pas de profil en ligne
  assert.equal((await payer(monde({ cible: [] }))).status, 409); // profil choisi indisponible
  assert.equal((await payer(monde(), 5)).status, 400); // soi-même
  assert.equal(s.appels.length, 0);
  assert.equal((await payer(monde())).status, 200);
  assert.equal(s.appels[0].line_items[0].price_data.unit_amount, 800);
  assert.equal(s.appels[0].metadata.cible, '12');
  assert.equal(s.appels[0].metadata.demandeur_ref, '5');
});

test('Lamia vous met en relation : offerte d’abord (Passion 1, Prestige 3 par mois), puis 6 € pour les abonnés, 8 € sinon (29 nov. 2026)', async () => {
  const mois = new Date().toISOString().slice(0, 7);
  const membre = { id: 'u-1', email: 'a@b.fr' };
  const monde = ({ formule, credit }) => {
    const ecrits = [];
    const fetcher = async (u, o = {}) => {
      if (u.includes('/auth/v1/user')) return { ok: true, json: async () => membre };
      if (o.method === 'POST' || o.method === 'PATCH') { ecrits.push([u.split('/rest/v1/')[1], o.method, o.body ? JSON.parse(o.body) : null]); return { ok: true, json: async () => [{}] }; }
      if (u.includes('abonnements?')) return { ok: true, json: async () => (formule ? [{ formule, statut: 'actif' }] : []) };
      if (u.includes('achats_unite?')) return { ok: true, json: async () => (credit ? [{ id: 'c1', type: 'match_lamia', quantite: credit, utilisees: 0, cible: null, stripe_session_id: `offert-lamia-${mois}-u-1` }] : []) };
      if (u.includes('annonces?user_id')) return { ok: true, json: async () => [{ ref: 360 }] };
      if (u.includes('annonces?ref=eq.262')) return { ok: true, json: async () => [{ ref: 262 }] };
      return { ok: true, json: async () => [] };
    };
    return { fetcher, ecrits };
  };
  const demande = { action: 'abonnement_payer', unite: 'match_lamia', ref: 262, cgv_accepted: true };
  const requete = new Request('https://x/api/preorder', { method: 'POST', headers: { Authorization: 'Bearer t' } });
  // Prestige avec un crédit du mois : pas de paiement, la demande arrive chez Lamia.
  let m = monde({ formule: 'prestige', credit: 3 }), s = fauxStripe();
  let r = await (await actionAbonnement(demande, requete, { env, fetcher: m.fetcher, stripe: s })).json();
  assert.equal(r.offerte, true); assert.equal(s.appels.length, 0);
  const cree = m.ecrits.find(([t, meth]) => t === 'achats_unite' && meth === 'POST')[2];
  assert.equal(cree.cible, '262'); assert.equal(cree.demandeur_ref, '360'); assert.equal(cree.montant_centimes, 0);
  // Passion sans crédit : 6 €.
  m = monde({ formule: 'passion', credit: 0 }); s = fauxStripe();
  r = await (await actionAbonnement(demande, requete, { env, fetcher: m.fetcher, stripe: s })).json();
  assert.equal(s.appels[0].line_items[0].price_data.unit_amount, 600);
  // Découverte : 8 €.
  m = monde({ formule: null, credit: 0 }); s = fauxStripe();
  r = await (await actionAbonnement(demande, requete, { env, fetcher: m.fetcher, stripe: s })).json();
  assert.equal(s.appels[0].line_items[0].price_data.unit_amount, 800);
});
