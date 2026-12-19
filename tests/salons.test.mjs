import test from 'node:test';
import assert from 'node:assert/strict';
import { actionSalons, selection, salonPourAge, salonAutorise, compatibles, samediPropose, dimanchePropose, parisVersUTC, gratuitParDefaut, dateLimite, SEUIL, MIXTE } from '../lib/salons.mjs';

test('âge → salon : 20-39, puis 40 et plus', () => {
  assert.equal(salonPourAge(19), null); assert.equal(salonPourAge(20), '20-39'); assert.equal(salonPourAge(39), '20-39'); assert.equal(salonPourAge(40), '40+');
});
test('chacun peut choisir l’un ou l’autre salon à partir de 20 ans', () => {
  assert.equal(salonAutorise(30, '40+'), true); assert.equal(salonAutorise(30, '20-39'), true);
  assert.equal(salonAutorise(45, '40+'), true); assert.equal(salonAutorise(45, '20-39'), true);
  assert.equal(salonAutorise(19, '40+'), false);
});
test('heure de Paris et samedi proposé à 21 h', () => {
  assert.equal(parisVersUTC('2026-11-14T21:00').toISOString(), '2026-11-14T20:00:00.000Z');
  assert.equal(parisVersUTC('2026-07-04T21:00').toISOString(), '2026-07-04T19:00:00.000Z');
  assert.equal(samediPropose(new Date('2026-11-02T12:00:00Z')).toISOString(), '2026-11-07T20:00:00.000Z');
  assert.equal(samediPropose(new Date('2026-11-03T12:00:00Z')).toISOString(), '2026-11-14T20:00:00.000Z');
});
const gens = (nf, nh, sect = ['europe']) => [...Array(nf)].map((_, i) => ({ id: `f${i}`, user_id: `f${i}`, email: `f${i}@x.fr`, prenom: `F${i}`, genre: 'femme', salon: '20-39', secteurs: sect, statut: 'attente', created_at: `2026-11-01T00:${String(i).padStart(2, '0')}:00Z` })).concat([...Array(nh)].map((_, i) => ({ id: `h${i}`, user_id: `h${i}`, email: `h${i}@x.fr`, prenom: `H${i}`, genre: 'homme', salon: '20-39', secteurs: sect, statut: 'attente', created_at: `2026-11-01T00:${String(i).padStart(2, '0')}:00Z` })));
test('parité : autant de femmes que d’hommes, seuil 6 + 6, 10 + 10 au maximum', () => {
  assert.equal(selection(gens(5, 20), 'europe').pret, false);
  const s = selection(gens(6, 25), 'europe');
  assert.equal(s.pret, true); assert.equal(s.retenus.length, 12); assert.equal(s.n, SEUIL);
  assert.equal(s.retenus.filter((x) => x.genre === 'homme').length, s.retenus.filter((x) => x.genre === 'femme').length);
  assert.equal(selection(gens(30, 30), 'europe').retenus.length, 20);
  assert.equal(selection(gens(6, 6, ['canada_usa']), 'europe').pret, false);
});
test('autre tranche d’âge : seulement si les deux acceptent', () => {
  const j = { tranche: '20-39', accepte_autre: true }, jn = { tranche: '20-39', accepte_autre: false }, v = { tranche: '40+', accepte_autre: true }, vn = { tranche: '40+', accepte_autre: false };
  assert.equal(compatibles(j, v), true); assert.equal(compatibles(j, vn), false); assert.equal(compatibles(jn, v), false);
  assert.equal(compatibles(jn, { tranche: '20-39' }), true); assert.equal(compatibles({}, vn), true);
  // Un homme de 30 ans dans le salon 40+ ne compte pas si aucune femme ne l'accepte.
  const f = [...Array(6)].map((_, i) => ({ id: `f${i}`, genre: 'femme', statut: 'attente', secteurs: ['europe'], tranche: '40+', accepte_autre: false, created_at: `2026-11-01T00:0${i}:00Z` }));
  const h = [...Array(5)].map((_, i) => ({ id: `h${i}`, genre: 'homme', statut: 'attente', secteurs: ['europe'], tranche: '40+', accepte_autre: false, created_at: `2026-11-01T00:0${i}:00Z` }));
  const jeune = { id: 'j', genre: 'homme', statut: 'attente', secteurs: ['europe'], tranche: '20-39', accepte_autre: true, created_at: '2026-11-01T00:09:00Z' };
  assert.equal(selection([...f, ...h, jeune], 'europe').pret, false);
  f[0].accepte_autre = true;
  assert.equal(selection([...f, ...h, jeune], 'europe').pret, true);
});
test('seule la prochaine soirée est gratuite, y compris plusieurs salons le même soir', () => {
  const d = '2026-11-14T20:00:00.000Z';
  assert.equal(gratuitParDefaut([], d), true);
  assert.equal(gratuitParDefaut([{ gratuit: true, starts_at: d }], d), true);
  assert.equal(gratuitParDefaut([{ gratuit: true, starts_at: d }], '2026-11-21T20:00:00.000Z'), false);
});
test('date limite : 48 h, et jamais moins de 24 h avant la soirée', () => {
  const t = new Date('2026-11-02T12:00:00Z');
  assert.equal(dateLimite(t, '2026-11-14T20:00:00Z').toISOString(), '2026-11-04T12:00:00.000Z');
  assert.equal(dateLimite(t, '2026-11-04T20:00:00Z').toISOString(), '2026-11-03T20:00:00.000Z');
});

// Une petite base en mémoire qui comprend les filtres utilisés par les salons.
function base(inscrits, t0) {
  const db = { annonces: [], profils_outil: [], member_profiles: [], salon_inscriptions: inscrits.map((x) => ({ inclus: false, ...x })), salon_editions: [], speed_dating_events: [], event_registrations: [], platform_settings: [{ key: 'salons_cron', value: { jeton: 'x'.repeat(40) } }] };
  let n = 0;
  const filtre = (rows, q) => rows.filter((r) => [...q.entries()].every(([k, v]) => {
    if (['select', 'order', 'limit', 'on_conflict'].includes(k)) return true;
    if (v.startsWith('eq.')) return String(r[k]) === v.slice(3);
    if (v.startsWith('in.(')) return v.slice(4, -1).split(',').includes(String(r[k]));
    if (v === 'is.null') return r[k] == null;
    if (v.startsWith('lt.')) return r[k] && new Date(r[k]) < new Date(v.slice(3));
    if (v.startsWith('gte.')) return r[k] && new Date(r[k]) >= new Date(v.slice(3));
    return true;
  }));
  const parse = (p) => { const u = new URL(`http://x${p}`); return [u.pathname.split('/').pop(), u.searchParams]; };
  const read = async (p) => { const [t, q] = parse(p); return filtre(db[t] || [], q); };
  const insert = async (t, row) => { const r = { id: `${t}-${n += 1}`, ...row }; db[t].push(r); return r; };
  const patch = async (t, f, row) => { const [, q] = parse(`/${t}?${f}`); for (const r of filtre(db[t], q)) Object.assign(r, row); return { ok: true }; };
  const call = async (p, init = {}) => {
    const [t, q] = parse(p), body = init.body ? JSON.parse(init.body) : null;
    if (init.method === 'PATCH') { const rows = filtre(db[t], q); rows.forEach((r) => Object.assign(r, body)); return { ok: true, json: async () => rows }; }
    if (init.method === 'POST') { const ex = db[t].find((r) => r.event_id === body.event_id && r.user_id === body.user_id); if (ex) Object.assign(ex, body); else db[t].push(body); return { ok: true }; }
    return { ok: true, json: async () => filtre(db[t], q) };
  };
  const notifs = [], alertes = [];
  let t = t0;
  const ctx = (extra = {}) => ({ env: {}, call, read, insert, patch, admin: false, user: null, ipHash: 'ip', now: () => t, alerter: async (m) => { alertes.push(m.titre); }, cron: false, prevenirMembre: async (m, msg) => { notifs.push([m.user_id, msg.titre, msg.texte]); }, etat: async () => ({}), ...extra });
  return { db, ctx, notifs, alertes, aller: (d) => { t = new Date(d); } };
}
const rep = async (r) => [r.status, await r.json()];

test('parcours complet : confirmation gratuite, validation, relève, rappels sans doublon', async () => {
  const b = base(gens(6, 8), new Date('2026-11-02T12:00:00Z'));
  const [, ed] = [0, await b.ctx().insert('salon_editions', { salon: '20-39', secteur: 'europe', statut: 'a_valider', date_proposee: '2026-11-14T20:00:00Z' })];
  // Une personne non admin ne peut pas confirmer.
  assert.equal((await actionSalons('salon_confirmer', { id: '00000000-0000-4000-8000-000000000000', date: '2026-11-14T21:00' }, b.ctx())).status, 403);
  ed.id = '11111111-1111-4111-8111-111111111111';
  const [s0] = await rep(await actionSalons('salon_confirmer', { id: ed.id, date: '2026-11-03T21:00' }, b.ctx({ admin: true })));
  assert.equal(s0, 400); // moins de 3 jours
  const [s1, r1] = await rep(await actionSalons('salon_confirmer', { id: ed.id, date: '2026-11-14T21:00' }, b.ctx({ admin: true })));
  assert.equal(s1, 200); assert.equal(r1.convoques, 12); assert.equal(r1.gratuit, true);
  assert.equal(b.db.speed_dating_events[0].ticket_price_cents, 0);
  assert.equal(b.db.speed_dating_events[0].sur_invitation, true);
  assert.equal(b.db.event_registrations.length, 12);
  assert.ok(b.notifs.every((n) => n[1] === '{A}, ton salon est confirmé !' && /gratuite/.test(n[2])));
  // Ceux qui ne sont pas retenus restent en attente, dans l'ordre.
  assert.deepEqual(b.db.salon_inscriptions.filter((x) => x.statut === 'attente').map((x) => x.id), ['h6', 'h7']);

  // Valider une place gratuite.
  await actionSalons('salon_valider', {}, b.ctx({ user: { id: 'f0' } }));
  assert.equal(b.db.salon_inscriptions.find((x) => x.id === 'f0').statut, 'place');
  assert.equal(b.db.event_registrations.find((x) => x.user_id === 'f0').payment_status, 'waived');
  const [, mes] = await rep(await actionSalons('salon_mes', {}, b.ctx({ user: { id: 'h0' } })));
  assert.equal(mes.inscription.gratuit, true); assert.equal(mes.inscription.statut, 'convoque');

  // La tâche demande sa clé.
  assert.equal((await actionSalons('salon_cron', { jeton: 'faux' }, b.ctx())).status, 403);
  const jeton = 'x'.repeat(40);

  // 48 h sans validation : la place se libère et l'homme suivant la reprend.
  for (const x of b.db.salon_inscriptions.filter((y) => y.statut === 'convoque' && y.id !== 'h0')) { x.statut = 'place'; x.payer_avant = null; }
  b.aller('2026-11-04T13:00:00Z');
  const [, c1] = await rep(await actionSalons('salon_cron', { jeton }, b.ctx()));
  assert.equal(c1.liberees, 1);
  assert.equal(b.db.salon_inscriptions.find((x) => x.id === 'h0').statut, 'libere');
  assert.equal(b.db.event_registrations.find((x) => x.user_id === 'h0').attendance_status, 'cancelled');
  assert.equal(b.db.salon_inscriptions.find((x) => x.id === 'h6').statut, 'convoque');
  b.db.salon_inscriptions.find((x) => x.id === 'h6').statut = 'place';

  // Les rappels : le jour même à 9 h, une heure avant, au démarrage ; jamais deux fois.
  b.notifs.length = 0;
  const titres = async (d) => { b.aller(d); await actionSalons('salon_cron', { jeton }, b.ctx()); const u = [...new Set(b.notifs.map((n) => n[1]))]; const nb = b.notifs.length; b.notifs.length = 0; return [u, nb]; };
  assert.deepEqual(await titres('2026-11-14T07:00:00Z'), [[], 0]); // 8 h à Paris : trop tôt
  assert.deepEqual(await titres('2026-11-14T08:05:00Z'), [['{A}, c’est ce soir !'], 12]);
  assert.deepEqual(await titres('2026-11-14T08:10:00Z'), [[], 0]);
  assert.deepEqual(await titres('2026-11-14T19:02:00Z'), [['{A}, ta soirée commence dans une heure'], 12]);
  assert.deepEqual(await titres('2026-11-14T19:07:00Z'), [[], 0]);
  assert.deepEqual(await titres('2026-11-14T20:01:00Z'), [['{A}, ta soirée commence !'], 12]);
  assert.deepEqual(await titres('2026-11-14T20:06:00Z'), [[], 0]);
  await titres('2026-11-15T03:00:00Z');
  assert.equal(b.db.salon_editions[0].statut, 'terminee');
  assert.equal(b.db.speed_dating_events[0].status, 'completed');
  assert.equal(b.db.salon_inscriptions.find((x) => x.id === 'f0').statut, 'terminee');
});

test('soirée suivante : payante, et place incluse pour une formule qui la comprend', async () => {
  const b = base(gens(6, 6), new Date('2026-11-16T12:00:00Z'));
  b.db.salon_editions.push({ id: 'ancienne', salon: '20-39', secteur: 'algerie', statut: 'terminee', gratuit: true, starts_at: '2026-11-14T20:00:00.000Z' });
  const ed = await b.ctx().insert('salon_editions', { salon: '20-39', secteur: 'europe', statut: 'a_valider' });
  ed.id = '22222222-2222-4222-8222-222222222222';
  const ctx = b.ctx({ admin: true, etat: async (mail) => (mail === 'f0@x.fr' ? { abonnement: { formule: 'passion' } } : {}) });
  const [, r] = await rep(await actionSalons('salon_confirmer', { id: ed.id, date: '2026-11-28T21:00' }, ctx));
  assert.equal(r.gratuit, false);
  assert.equal(b.db.speed_dating_events[0].ticket_price_cents, 1200);
  assert.equal(b.db.salon_inscriptions.find((x) => x.id === 'f0').statut, 'place');
  assert.equal(b.db.event_registrations.find((x) => x.user_id === 'f0').payment_status, 'waived');
  assert.equal(b.db.salon_inscriptions.find((x) => x.id === 'f1').statut, 'convoque');
  assert.equal((await actionSalons('salon_valider', {}, b.ctx({ user: { id: 'f1' } }))).status, 409);
});

test('s’inscrire à une soirée exige un compte et un profil', async () => {
  const b = base([], new Date('2026-11-02T12:00:00Z'));
  const ok = { salon: '40+', secteurs: ['europe'], rules_accepted: true, prefere_jour: 'weekend' };
  assert.equal((await actionSalons('salon_inscrire', ok, b.ctx())).status, 401);
  const u = { id: 'u1', email: 'R@x.fr', user_metadata: { first_name: 'Rachid' } };
  // Sans profil, ou profil pas terminé : refusé.
  let [s, r] = await rep(await actionSalons('salon_inscrire', ok, b.ctx({ user: u })));
  assert.equal(s, 409); assert.equal(r.error, 'profil_requis');
  b.db.annonces.push({ user_id: 'u1', ref: 1, status: 'brouillon', prenom: 'Rachid', genre: 'homme', birth_date: '1995-01-01' });
  [s] = await rep(await actionSalons('salon_inscrire', ok, b.ctx({ user: u })));
  assert.equal(s, 409);
  const [, m0] = await rep(await actionSalons('salon_mon_profil', {}, b.ctx({ user: u })));
  assert.equal(m0.profil, false); assert.equal(m0.brouillon, true);
  // Un moins de 40 ans peut choisir le salon 40 ans et plus ; l'âge et le genre viennent du profil.
  // Profil en attente de vérification : pas encore.
  b.db.annonces[0].status = 'a_verifier';
  [s] = await rep(await actionSalons('salon_inscrire', ok, b.ctx({ user: u })));
  assert.equal(s, 409);
  b.db.annonces[0].status = 'publiee';
  [s] = await rep(await actionSalons('salon_inscrire', { ...ok, genre: 'femme', birth_date: '1960-01-01' }, b.ctx({ user: u })));
  assert.equal(s, 200);
  const i = b.db.salon_inscriptions[0];
  assert.equal(i.salon, '40+'); assert.equal(i.genre, 'homme'); assert.equal(i.email, 'r@x.fr');
  // Choisir l'autre salon active l'option ; dans son salon, c'est un choix.
  assert.equal(i.tranche, '20-39'); assert.equal(i.accepte_autre, true);
  b.db.annonces.push({ user_id: 'u2', ref: 2, status: 'publiee', prenom: 'Werda', genre: 'femme', birth_date: '1980-01-01' });
  const [s2] = await rep(await actionSalons('salon_inscrire', { ...ok, accepte_autre: false }, b.ctx({ user: { id: 'u2', email: 'w@x.fr' } })));
  assert.equal(s2, 200);
  const w = b.db.salon_inscriptions.find((x) => x.user_id === 'u2');
  assert.equal(w.tranche, '40+'); assert.equal(w.accepte_autre, false);
  // Une fiche de l'outil reliée au compte compte comme un profil.
  b.db.profils_outil.push({ user_id: 'u3', ref: 5001, genre: 'femme', age: 31, ville: 'Rennes', visible: true });
  const [s3] = await rep(await actionSalons('salon_inscrire', { ...ok, salon: '20-39' }, b.ctx({ user: { id: 'u3', email: 'f@x.fr', user_metadata: { first_name: 'Sara' } } })));
  assert.equal(s3, 200);
});

test('Algérie : Lamia offre la place, et elle seule', async () => {
  const b = base(gens(1, 0), new Date('2026-11-16T12:00:00Z'));
  const id = '33333333-3333-4333-8333-333333333333';
  b.db.salon_editions.push({ id: 'ed', salon: '20-39', secteur: 'europe', statut: 'confirme', gratuit: false, event_id: 'ev', starts_at: '2026-11-28T20:00:00Z' });
  Object.assign(b.db.salon_inscriptions[0], { id, statut: 'convoque', edition_id: 'ed', pays: 'Algerie', payer_avant: '2026-11-18T12:00:00Z' });
  b.db.event_registrations.push({ event_id: 'ev', user_id: 'f0', payment_status: 'pending', attendance_status: 'registered' });
  const [, mes] = await rep(await actionSalons('salon_mes', {}, b.ctx({ user: { id: 'f0' } })));
  assert.equal(mes.inscription.algerie, true);
  const [, adm] = await rep(await actionSalons('salon_admin', {}, b.ctx({ admin: true })));
  assert.deepEqual(adm.confirmes[0].a_offrir, [{ id, prenom: 'F0' }]);
  assert.equal((await actionSalons('salon_offrir', { id }, b.ctx({ user: { id: 'f0' } }))).status, 403);
  assert.equal((await actionSalons('salon_offrir', { id }, b.ctx({ admin: true }))).status, 200);
  assert.equal(b.db.salon_inscriptions[0].statut, 'place');
  assert.equal(b.db.event_registrations[0].payment_status, 'waived');
  assert.equal(b.notifs[0][1], '{A}, Lamia t’offre ta place !');
});

// ---------------------------------------------------------------- soirée mélangée et coche « hors de ma catégorie » (8 déc. 2026)
test('hors de sa catégorie (autre âge ou autre secteur) : seulement si les deux sont ouverts', () => {
  const a = { tranche: '20-39', secteurs: ['europe'], accepte_autre: false };
  assert.equal(compatibles(a, { tranche: '20-39', secteurs: ['europe', 'algerie'], accepte_autre: false }), true);
  assert.equal(compatibles(a, { tranche: '20-39', secteurs: ['algerie'], accepte_autre: true }), false);
  assert.equal(compatibles({ ...a, accepte_autre: true }, { tranche: '20-39', secteurs: ['algerie'], accepte_autre: true }), true);
  assert.equal(compatibles({ ...a, accepte_autre: true }, { tranche: '40+', secteurs: ['canada_usa'], accepte_autre: true }), true);
  assert.equal(compatibles(a, { tranche: '20-39' }), true);
});
test('dimanche proposé à 20 h 30, au moins 3 jours plus tard', () => {
  assert.equal(dimanchePropose(new Date('2026-12-08T09:00:00Z')), '2026-12-13T20:30');
  assert.equal(dimanchePropose(new Date('2026-12-11T09:00:00Z')), '2026-12-20T20:30');
});
test('soirée mélangée : les deux salons le même soir, tous secteurs, parité dans chaque salon', async () => {
  const jeunes = gens(3, 9, ['europe']).concat(gens(3, 9, ['algerie']).map((x) => ({ ...x, id: `a${x.id}`, user_id: `a${x.user_id}`, email: `a${x.email}` })));
  const vieux = gens(7, 8, ['algerie_france']).map((x) => ({ ...x, id: `v${x.id}`, user_id: `v${x.user_id}`, email: `v${x.email}`, salon: '40+', tranche: '40+' }));
  const b = base([...jeunes, ...vieux], new Date('2026-12-08T09:00:00Z'));
  // Aucun secteur n'atteint 6 + 6 : pas de proposition classique.
  assert.equal(selection(jeunes, 'europe').pret, false);
  assert.equal(selection(jeunes, MIXTE).n, 6);
  const [, adm] = await rep(await actionSalons('salon_admin', {}, b.ctx({ admin: true })));
  assert.deepEqual(adm.mixte.salons.map((x) => x.n), [6, 7]);
  assert.equal(adm.mixte.date, '2026-12-13T20:30'); assert.equal(adm.mixte.gratuit, true);
  assert.equal((await actionSalons('salon_soiree_mixte', { date: '2026-12-13T20:30' }, b.ctx())).status, 403);
  assert.equal((await actionSalons('salon_soiree_mixte', { date: '2026-12-09T20:30' }, b.ctx({ admin: true }))).status, 400);
  const [s1, r1] = await rep(await actionSalons('salon_soiree_mixte', { date: '2026-12-13T20:30' }, b.ctx({ admin: true })));
  assert.equal(s1, 200); assert.equal(r1.gratuit, true); assert.equal(r1.convoques, 26);
  assert.equal(b.db.salon_editions.length, 2);
  assert.ok(b.db.salon_editions.every((e) => e.secteur === MIXTE && e.statut === 'confirme' && e.gratuit));
  // Même titre, même heure : la salle du bal réunit les deux salons.
  const [e1, e2] = b.db.speed_dating_events;
  assert.equal(e1.title, e2.title); assert.equal(e1.starts_at, e2.starts_at); assert.equal(e1.starts_at, '2026-12-13T19:30:00.000Z');
  assert.match(e1.audience, /tous secteurs/);
  assert.equal(b.db.event_registrations.length, 26);
  assert.ok(b.notifs.every((n) => /gratuite/.test(n[2])));
  // Les hommes en plus restent sur la liste d'attente.
  assert.equal(b.db.salon_inscriptions.filter((x) => x.statut === 'attente' && x.genre === 'homme').length, 13);
  const [, mes] = await rep(await actionSalons('salon_mes', {}, b.ctx({ user: { id: 'f0' } })));
  assert.equal(mes.inscription.mixte, true); assert.equal(mes.inscription.secteur, 'tous secteurs');
});
test('la coche « hors de ma catégorie » se change avant la soirée et suit dans la salle du bal', async () => {
  const b = base(gens(6, 6), new Date('2026-12-08T09:00:00Z'));
  await actionSalons('salon_soiree_mixte', { date: '2026-12-13T20:30' }, b.ctx({ admin: true }));
  assert.equal((await actionSalons('salon_preference', {}, b.ctx({ user: { id: 'f1' } }))).status, 400);
  const [s, r] = await rep(await actionSalons('salon_preference', { accepte_autre: true }, b.ctx({ user: { id: 'f1' } })));
  assert.equal(s, 200); assert.equal(r.accepte_autre, true);
  assert.equal(b.db.salon_inscriptions.find((x) => x.id === 'f1').accepte_autre, true);
  assert.equal(b.db.event_registrations.find((x) => x.user_id === 'f1').accepte_autre, true);
  // Qui a choisi l'autre salon reste ouvert à l'autre tranche d'âge.
  Object.assign(b.db.salon_inscriptions.find((x) => x.id === 'h1'), { tranche: '40+', accepte_autre: true });
  const [, r2] = await rep(await actionSalons('salon_preference', { accepte_autre: false }, b.ctx({ user: { id: 'h1' } })));
  assert.equal(r2.accepte_autre, true);
});
