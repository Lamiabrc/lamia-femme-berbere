import test from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { handleAnnonces } from '../lib/annonces.mjs';
import { ACTIONS_ACCOMPAGNEMENT, CLE_ACCOMPAGNEMENT, etatAccompagnement, decisionAccompagnement, ENGAGEMENT_VERSION, QUESTIONNAIRE_VERSION } from '../lib/accompagnement-lamia.mjs';

const uid = '10000000-0000-4000-8000-000000000001';
const aid = '20000000-0000-4000-8000-000000000001';
const date = '2026-12-18T12:00:00.000Z';
const MEMBRE = { id: uid, email: 'membre@example.test', email_confirmed_at: date, app_metadata: {} };
const ADMIN = { id: '10000000-0000-4000-8000-000000000002', email: 'lamia@example.test', app_metadata: { role: 'admin' } };
const questionnaire = { version: QUESTIONNAIRE_VERSION, besoins: 'Une recherche sérieuse.', criteres: 'Des valeurs communes.', pourquoi_lamia: 'Un avis humain.', contexte: '' };
const questionnaireValide = () => ({ questionnaire: { ...questionnaire }, questionnaire_valide_at: date });
const demande = (extra = {}) => ({ actif: true, demande_at: date, statut: 'a_voir', ...extra });
const acceptee = (extra = {}) => demande({ decision: 'accepte', decision_origine: 'lamia', decision_at: date, demande_version: 1, decision_demande_version: 1, engagement_version: ENGAGEMENT_VERSION, engagement_at: date, ...extra });
const suiviSimple = v => etatAccompagnement({ [CLE_ACCOMPAGNEMENT]: v });
const annonce = (extra = {}) => ({ id: aid, ref: 21, user_id: uid, email: MEMBRE.email, prenom: 'Nina', genre: 'femme', birth_date: '1994-01-01', ville: 'Rennes', pays: 'France', status: 'publiee', submitted_at: date, pause_at: null, bloque_at: null, test: false, matching: { origineTags: ['Kabyle (Algerie)'], religion: 'islam', niveauEtudeCategorie: 'bac', situation: 'celibataire', zoneGeo: 'France', [CLE_ACCOMPAGNEMENT]: questionnaireValide() }, profil: 'Un profil sérieux.', recherche: 'Une belle rencontre.', age_min: 25, age_max: 40, ...extra });

function monde(rows = [annonce(), annonce({ id: '20000000-0000-4000-8000-000000000022', ref: 22, user_id: ADMIN.id })]) {
  const db = { annonces: structuredClone(rows), profils_outil: [], propositions: [], annonce_interets: [], achats_unite: [], confidence_threads: [], confidence_messages: [], confidence_questionnaires: [] };
  const lectures = [], ecritures = [], notifications = [];
  let echec = null, avantEcriture = null, panneLecture = false, temps = date;
  const valeur = (r, cle) => cle.split(/->>?/).reduce((v, k) => v?.[k], r);
  const filtrer = (p) => {
    const u = new URL(p, 'https://fictif.invalid'), table = u.pathname.split('/').pop();
    let rows = [...(db[table] || [])];
    for (const [k, filtre] of u.searchParams) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(k)) continue;
      if (k === 'or') { rows = rows.filter((r) => filtre.slice(1, -1).split(',').some((x) => { const [c, op, ...v] = x.split('.'); return op === 'eq' ? String(r[c]) === v.join('.') : op === 'in' && v.join('.').slice(1, -1).split(',').includes(String(r[c])); })); continue; }
      rows = rows.filter((r) => {
        const v = valeur(r, k);
        if (filtre === 'is.null') return v == null;
        if (filtre === 'not.is.null') return v != null;
        if (filtre.startsWith('in.(')) return filtre.slice(4, -1).split(',').includes(String(v));
        if (filtre.startsWith('lte.')) return String(v) <= filtre.slice(4);
        if (filtre.startsWith('gte.')) return String(v) >= filtre.slice(4);
        if (filtre.startsWith('eq.')) return k === 'matching' ? isDeepStrictEqual(v, JSON.parse(filtre.slice(3))) : String(v) === filtre.slice(3);
        if (filtre.startsWith('ilike.')) return String(v).toLowerCase() === filtre.slice(6).toLowerCase();
        return true;
      });
    }
    const ordre = (u.searchParams.get('order') || '').split(',').filter(Boolean);
    rows.sort((a, b) => { for (const c of ordre) { const i = c.lastIndexOf('.'), cle = c.slice(0, i), sens = c.slice(i + 1); const n = String(valeur(a, cle) ?? '').localeCompare(String(valeur(b, cle) ?? '')); if (n) return sens === 'desc' ? -n : n; } return 0; });
    const offset = Number(u.searchParams.get('offset')) || 0, limite = Number(u.searchParams.get('limit')) || rows.length;
    return { table, rows: rows.slice(offset, offset + limite) };
  };
  const read = async (p) => { lectures.push(p); if (panneLecture === true || typeof panneLecture === 'function' && panneLecture(p)) throw new Error('lecture'); return structuredClone(filtrer(p).rows); };
  const call = async (p, o = {}) => {
    if (!o.method || o.method === 'GET') {
      if (p.startsWith('/auth/v1/admin/users/')) return Response.json(p.endsWith(uid) ? MEMBRE : ADMIN);
      return Response.json(await read(p));
    }
    ecritures.push([p, o]);
    if (avantEcriture) { const f = avantEcriture; avantEcriture = null; f(); }
    if (echec === 'reseau') throw new Error('réseau');
    if (echec === 'http') return Response.json({}, { status: 503 });
    if (echec === 'vide' && p.startsWith('/rest/v1/annonces?') && o.method === 'PATCH') return Response.json([]);
    if (o.method === 'PATCH') { const { rows } = filtrer(p); for (const r of rows) Object.assign(r, JSON.parse(o.body)); return Response.json(rows); }
    if (o.method === 'POST' && p.includes('/propositions?')) { const row = { id: 'proposition-test', reponse: null, live: false, ...JSON.parse(o.body) }; if (db.propositions.some((r) => r.pour_ref === row.pour_ref && r.cible_ref === row.cible_ref)) return Response.json([]); db.propositions.push(row); return Response.json([row]); }
    if (o.method === 'POST' && /\/confidence_(threads|messages|questionnaires)\?/.test(p)) { const table = p.includes('/confidence_threads?') ? 'confidence_threads' : p.includes('/confidence_questionnaires?') ? 'confidence_questionnaires' : 'confidence_messages', row = JSON.parse(o.body); if (db[table].some((r) => r.id === row.id)) return Response.json([]); db[table].push(row); return Response.json([row]); }
    return Response.json({});
  };
  const ctx = (user = MEMBRE, admin = false) => ({
    env: { SUPABASE_SERVICE_ROLE_KEY: 'test' }, user, admin, read, call,
    patch: async (table, q, row) => call(`/rest/v1/${table}?${q}`, { method: 'PATCH', body: JSON.stringify(row) }),
    insert: async (_table, row) => { notifications.push(row); return { id: aid, ...row }; },
    now: () => new Date(temps), email: async () => { notifications.push('email'); return true; }, alerter: async () => {},
    formuleDe: async () => 'decouverte', abonnementDe: async () => ({ unites: {}, abonnement: null }),
  });
  const agir = async (action, b = {}, user = MEMBRE, admin = false) => { if (action === 'annonce_accompagnement' && b.actif === true) b = { voie: 'attente', engagement: true, engagement_version: ENGAGEMENT_VERSION, ...b }; if (['annonce_accompagnement_suivi', 'annonce_accompagnement_decider'].includes(action) || b.demande_id) b = { demande_at: date, demande_version: decisionAccompagnement(db.annonces.find(a => a.id === (b.id || b.demande_id))?.matching).demande_version, ...b }; const r = await handleAnnonces(action, b, ctx(user, admin)); return { status: r.status, ...await r.json() }; };
  return { db, ctx, agir, lectures, ecritures, notifications, temps: (t) => { temps = t; }, avant: (f) => { avantEcriture = f; }, echec: (v) => { echec = v; }, panne: (v = true) => { panneLecture = v; } };
}

test('préférence : routes compatibles avec la limite HTTP et authentification avant lecture', async () => {
  for (const action of ACTIONS_ACCOMPAGNEMENT) assert.ok(action.length <= 30, action);
  const m = monde();
  for (const user of [null, { id: uid }, { email: MEMBRE.email }]) assert.equal((await m.agir('annonce_accompagnement', { actif: true }, user)).status, 401);
  for (const action of ['annonce_accompagnement_admin', 'annonce_accompagnement_suivi']) {
    assert.equal((await m.agir(action, { id: aid, statut: 'traite' }, MEMBRE, true)).status, 403);
    assert.equal((await m.agir(action, {}, ADMIN, false)).status, 403);
  }
  assert.equal(m.lectures.length, 0); assert.equal(m.ecritures.length, 0);
});

test('préférence : seul le profil du compte est lu et les données de suivi du client sont ignorées', async () => {
  const m = monde();
  const r = await m.agir('annonce_accompagnement', { actif: true, id: 'autre', user_id: 'autre', demande_at: '1900-01-01', statut: 'traite', matching: { [CLE_ACCOMPAGNEMENT]: demande({ statut: 'traite' }) } });
  assert.equal(r.status, 200); assert.equal(r.ref, 21); assert.deepEqual(suiviSimple(r.accompagnement_lamia), demande());
  assert.ok(m.lectures[0].includes(`user_id=eq.${uid}`));
  assert.equal(m.db.annonces[0].matching.zoneGeo, 'France');
  assert.equal(m.notifications.length, 0);
  const autre = monde([annonce({ user_id: ADMIN.id })]);
  assert.equal((await autre.agir('annonce_accompagnement', { actif: true })).error, 'pas_de_profil');
  assert.equal(autre.ecritures.length, 0);
});

test('préférence : strict booléen, majorité réelle, sans restriction supplémentaire de genre', async () => {
  for (const actif of ['true', 1, null, undefined]) { const m = monde(); assert.equal((await m.agir('annonce_accompagnement', { actif })).status, 400); assert.equal(m.ecritures.length, 0); }
  for (const birth_date of ['2009-01-01', null, 'invalide']) { const m = monde([annonce({ birth_date })]); assert.equal((await m.agir('annonce_accompagnement', { actif: true })).error, 'mineur'); assert.equal(m.ecritures.length, 0); }
  for (const genre of ['femme', 'homme', null]) { const m = monde([annonce({ genre, birth_date: '2008-12-18' })]); assert.equal((await m.agir('annonce_accompagnement', { actif: true })).status, 200); }
  const bloque = monde([annonce({ bloque_at: date })]); assert.equal((await bloque.agir('annonce_accompagnement', { actif: true })).error, 'profil_indisponible');
});

test('préférence : idempotence, suivi admin indépendant, retrait et réactivation datés par le serveur', async () => {
  const m = monde();
  assert.deepEqual(suiviSimple((await m.agir('annonce_accompagnement_etat')).accompagnement_lamia), { actif: false, demande_at: null, statut: null });
  await m.agir('annonce_accompagnement', { actif: true });
  m.temps('2026-12-19T12:00:00.000Z');
  await m.agir('annonce_accompagnement', { actif: true }); assert.equal(m.ecritures.filter(([p]) => p.startsWith('/rest/v1/annonces?')).length, 1);
  assert.equal(m.db.confidence_threads.length, 1); assert.equal(m.db.confidence_messages.length, 2);
  assert.equal(m.db.confidence_messages.filter(x => x.author === 'lamia' && x.body?.startsWith('Accueil automatique')).length, 1);
  assert.equal(m.db.confidence_messages.filter(x => x.author === 'visiteur' && x.body?.startsWith('Mes réponses pour préparer')).length, 1);
  assert.equal((await m.agir('annonce_accompagnement_decider', { id: aid, decision: 'accepte' }, ADMIN, true)).accompagnement_lamia.statut, 'en_cours');
  assert.equal((await m.agir('annonce_accompagnement', { actif: true })).accompagnement_lamia.statut, 'en_cours');
  const retrait = await m.agir('annonce_accompagnement', { actif: false });
  assert.deepEqual(suiviSimple(retrait.accompagnement_lamia), demande({ actif: false, statut: 'en_cours' }));
  assert.equal((await m.agir('annonce_accompagnement_suivi', { id: aid, statut: 'traite' }, ADMIN, true)).error, 'demande_retiree');
  assert.deepEqual(suiviSimple((await m.agir('annonce_accompagnement', { actif: true })).accompagnement_lamia), demande({ demande_at: '2026-12-19T12:00:00.000Z' }));
  assert.equal((await m.agir('annonce_accompagnement_decider', { id: aid, decision: 'accepte', demande_at: '2026-12-19T12:00:00.000Z' }, ADMIN, true)).status, 200);
  for (const statut of ['propose', 'traite', 'a_voir']) assert.equal((await m.agir('annonce_accompagnement_suivi', { id: aid, statut, demande_at: '2026-12-19T12:00:00.000Z' }, ADMIN, true)).accompagnement_lamia.statut, statut);
});

test('questionnaire préalable : une ancienne valeur matching null se sauvegarde sans faux conflit', async () => {
  const m = monde([annonce({ matching: null })]);
  const valide = await m.agir('annonce_lamia_questionnaire', { questionnaire, engagement: true, engagement_version: ENGAGEMENT_VERSION });
  assert.equal(valide.status, 200); assert.equal(valide.questionnaire.valide, true);
  assert.ok(m.ecritures.some(([p]) => p.startsWith('/rest/v1/annonces?') && p.includes('matching=is.null')));
  assert.equal(etatAccompagnement(m.db.annonces[0].matching).actif, false);
  assert.equal(m.db.confidence_threads.length, 0); assert.equal(m.db.confidence_messages.length, 0);
});

test('préférence : lecture ou écriture en panne, suppression concurrente et réponse vide ne sont jamais confirmées', async () => {
  const lecture = monde(); lecture.panne(); assert.equal((await lecture.agir('annonce_accompagnement', { actif: true })).status, 503);
  for (const e of ['http', 'reseau', 'vide']) { const m = monde(); m.echec(e); assert.equal((await m.agir('annonce_accompagnement', { actif: true })).status, e === 'vide' ? 409 : 503); assert.equal(etatAccompagnement(m.db.annonces[0].matching).actif, false); }
  const m = monde(); m.avant(() => { m.db.annonces[0].matching.zoneGeo = 'Canada'; });
  assert.equal((await m.agir('annonce_accompagnement', { actif: true })).error, 'preference_concurrente');
  assert.equal(m.db.annonces[0].matching.zoneGeo, 'Canada'); assert.equal(etatAccompagnement(m.db.annonces[0].matching).actif, false);
});

test('file admin : filtrage des demandes actives avant pagination et filtre de suivi', async () => {
  const rows = Array.from({ length: 85 }, (_, i) => annonce({ id: `20000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, ref: 100 + i, matching: i % 9 === 0 ? { [CLE_ACCOMPAGNEMENT]: demande({ demande_at: new Date(Date.UTC(2026, 11, 1 + i)).toISOString(), statut: i % 18 === 0 ? 'a_voir' : 'en_cours' }) } : {} }));
  rows.push(annonce({ id: 'mineur', birth_date: '2010-01-01', matching: { [CLE_ACCOMPAGNEMENT]: demande() } }));
  rows.push(annonce({ id: 'test', test: true, matching: { [CLE_ACCOMPAGNEMENT]: demande() } }));
  rows.push(annonce({ id: 'bloque', bloque_at: date, matching: { [CLE_ACCOMPAGNEMENT]: demande() } }));
  const m = monde(rows), refs = [];
  for (let page = 0; page < 4; page++) { const r = await m.agir('annonce_accompagnement_admin', { page, taille: 3 }, ADMIN, true); assert.equal(r.status, 200); refs.push(...r.demandes.map((d) => d.ref)); if (!r.suivante) break; }
  assert.deepEqual(refs, [100, 109, 118, 127, 136, 145, 154, 163, 172, 181]);
  const enCours = await m.agir('annonce_accompagnement_admin', { statut: 'en_cours' }, ADMIN, true);
  assert.equal(enCours.demandes.length, 5); assert.ok(enCours.demandes.every((d) => d.accompagnement_lamia.statut === 'en_cours'));
  assert.ok(m.lectures[0].includes('matching->accompagnement_lamia->>actif=eq.true'));
  for (const b of [{ page: -1 }, { taille: 101 }, { statut: 'invente' }]) assert.equal((await m.agir('annonce_accompagnement_admin', b, ADMIN, true)).status, 400);
});

test('édition de profil : une copie de matching côté client ne peut pas forger ni écraser le suivi', async () => {
  const etat = demande({ statut: 'en_cours' }), m = monde([annonce({ fiche_ref: 100021, matching: { [CLE_ACCOMPAGNEMENT]: etat, champ_ancien: 'gardé' } })]);
  const r = await m.agir('annonce_modifier', { matching: { [CLE_ACCOMPAGNEMENT]: demande({ actif: false, statut: 'traite' }), religion: 'islam' } });
  assert.equal(r.status, 200); assert.deepEqual(m.db.annonces[0].matching[CLE_ACCOMPAGNEMENT], etat); assert.equal(m.db.annonces[0].matching.champ_ancien, 'gardé');
  const course = monde([annonce({ fiche_ref: 100021 })]);
  course.avant(() => { course.db.annonces[0].matching[CLE_ACCOMPAGNEMENT] = demande(); });
  assert.equal((await course.agir('annonce_modifier', { matching: { religion: 'islam' } })).error, 'preference_concurrente');
  assert.deepEqual(course.db.annonces[0].matching[CLE_ACCOMPAGNEMENT], demande());
});

test('le choix apparaît dans le profil personnel et ne fuit pas dans les profils publics', async () => {
  const m = monde([annonce({ matching: { [CLE_ACCOMPAGNEMENT]: demande(), zoneGeo: 'France' } })]);
  const personnel = await m.agir('annonce_mon_profil', { discret: true });
  assert.deepEqual(personnel.profil.accompagnement_lamia, demande());
  const publiques = await m.agir('annonces_publiques', {}, null);
  assert.equal(publiques.status, 200); assert.doesNotMatch(JSON.stringify(publiques), /accompagnement_lamia|demande_at/);
});

test('la proposition reste non-live et un refus d’écriture ne provoque aucune notification ni faux succès', async () => {
  const m = monde(); m.echec('http');
  assert.equal((await m.agir('annonce_proposer', { pour: 21, cible: 22 }, ADMIN, true)).status, 503);
  assert.equal(m.notifications.length, 0);
  const succes = monde();
  assert.equal((await succes.agir('annonce_proposer', { pour: 21, cible: 22 }, ADMIN, true)).status, 200);
  assert.equal(succes.db.propositions.length, 1); assert.equal(succes.db.propositions[0].live, false);
});

test('la file ancienne ne peut plus envoyer de proposition après retrait, pause ou changement de propriétaire', async () => {
  const cible = annonce({ id: '20000000-0000-4000-8000-000000000022', ref: 22, user_id: ADMIN.id });
  for (const extra of [{ matching: {} }, { pause_at: date }, { status: 'a_verifier' }, { birth_date: '2010-01-01' }]) {
    const m = monde([annonce({ matching: { [CLE_ACCOMPAGNEMENT]: acceptee() }, ...extra }), cible]);
    const r = await m.agir('annonce_proposer', { pour: 21, cible: 22, demande_id: aid }, ADMIN, true);
    assert.equal(r.error, 'demande_retiree'); assert.equal(m.db.propositions.length, 0); assert.equal(m.notifications.length, 0);
  }
  const m = monde([annonce({ matching: { [CLE_ACCOMPAGNEMENT]: acceptee() } }), cible]);
  assert.equal((await m.agir('annonce_proposer', { pour: 21, cible: 22, demande_id: cible.id }, ADMIN, true)).error, 'demande_retiree');
  assert.equal((await m.agir('annonce_proposer', { pour: 21, cible: 22, demande_id: aid }, ADMIN, true)).status, 200);
});

test('la proposition issue de cette file refuse une cible absente, mineure, de test ou retirée', async () => {
  for (const cible of [null, annonce({ ref: 22, birth_date: '2010-01-01' }), annonce({ ref: 22, test: true }), annonce({ ref: 22, status: 'retiree' })]) {
    const m = monde([annonce({ matching: { [CLE_ACCOMPAGNEMENT]: acceptee() } }), ...(cible ? [cible] : [])]);
    assert.equal((await m.agir('annonce_proposer', { pour: 21, cible: 22, demande_id: aid }, ADMIN, true)).error, !cible || cible.status === 'retiree' ? 'pas_de_compte' : 'profil_indisponible');
    assert.equal(m.db.propositions.length, 0); assert.equal(m.notifications.length, 0);
  }
});

test('une nouvelle demande ne peut pas être traitée ou notifiée depuis une ancienne carte admin', async () => {
  const m = monde([annonce({ matching: { [CLE_ACCOMPAGNEMENT]: demande({ demande_at: '2026-12-19T12:00:00.000Z' }) } }), annonce({ id: '20000000-0000-4000-8000-000000000022', ref: 22, user_id: ADMIN.id })]);
  assert.equal((await m.agir('annonce_accompagnement_suivi', { id: aid, statut: 'traite' }, ADMIN, true)).error, 'preference_concurrente');
  assert.equal((await m.agir('annonce_proposer', { pour: 21, cible: 22, demande_id: aid }, ADMIN, true)).error, 'preference_concurrente');
  assert.equal(m.ecritures.length, 0); assert.equal(m.notifications.length, 0);
});

test('une proposition déjà répondue ne devient pas un faux envoi ; une attente existante reste idempotente', async () => {
  for (const reponse of ['oui', 'non', 'temps', null]) {
    const m = monde(); m.db.propositions.push({ id: 'existante', pour_ref: 21, cible_ref: 22, reponse, live: false });
    const r = await m.agir('annonce_proposer', { pour: 21, cible: 22 }, ADMIN, true);
    assert.equal(r.status, reponse ? 409 : 200);
    if (reponse) assert.equal(r.error, 'deja_repondu'); else assert.equal(r.deja, true);
    assert.equal(m.db.propositions.length, 1); assert.equal(m.notifications.length, 0);
  }
});

test('une cible bloquée, dématchée ou une exclusion illisible n’entraîne aucun envoi depuis la file', async () => {
  const rows = [annonce({ matching: { [CLE_ACCOMPAGNEMENT]: acceptee() } }), annonce({ id: 'cible', user_id: ADMIN.id, ref: 22 })];
  for (const origine of ['blocage', 'dematch', 'panne']) {
    const m = monde(rows);
    if (origine === 'blocage') m.db.blocages = [{ auteur_ref: 21, cible_ref: 22 }];
    if (origine === 'dematch') m.db.discussions = [{ a_ref: 21, b_ref: 22, dematch_at: date }];
    if (origine === 'panne') m.panne((p) => p.includes('/blocages?'));
    const r = await m.agir('annonce_proposer', { pour: 21, cible: 22, demande_id: aid }, ADMIN, true);
    assert.equal(r.error, origine === 'panne' ? 'temporary_failure' : 'profil_indisponible', origine);
    assert.equal(m.db.propositions.length, 0); assert.equal(m.notifications.length, 0);
  }
});

test('la correction admin du profil ne réécrit pas une préférence plus récente', async () => {
  const m = monde([annonce({ fiche_ref: 100021 })]);
  m.avant(() => { m.db.annonces[0].matching[CLE_ACCOMPAGNEMENT] = demande(); });
  assert.equal((await m.agir('annonce_admin_completer', { ref: 21, matching: { religion: 'islam' } }, ADMIN, true)).error, 'preference_concurrente');
  assert.deepEqual(m.db.annonces[0].matching[CLE_ACCOMPAGNEMENT], demande());
});
