import test from 'node:test';
import assert from 'node:assert/strict';
import { backend } from './fake-confidences.mjs';
import { handleConfidences } from '../lib/confidences.mjs';
import { ENGAGEMENT_VERSION, QUESTIONNAIRE_VERSION, decisionAccompagnement } from '../lib/accompagnement-lamia.mjs';
import { viderEtatAbonnement } from '../lib/abonnements.mjs';

const uid = '10000000-0000-4000-8000-000000000001', aid = '20000000-0000-4000-8000-000000000001';
const date = '2026-12-23T12:00:00.000Z';
const user = { id: uid, email: 'membre@example.test', email_confirmed_at: date, app_metadata: {} };
const admin = { id: '10000000-0000-4000-8000-000000000002', email: 'lamia@example.test', email_confirmed_at: date, app_metadata: { role: 'admin' } };
const cible = { id: '10000000-0000-4000-8000-000000000003', email: 'cible@example.test', email_confirmed_at: date, app_metadata: {} };
const recycle = { ...user, id: '10000000-0000-4000-8000-000000000004' };
const adhesion = { action: 'annonce_accompagnement', actif: true, voie: 'attente', engagement: true, engagement_version: ENGAGEMENT_VERSION };
const q = { version: QUESTIONNAIRE_VERSION, besoins: '  Me sentir accompagnée  ', criteres: 'Un projet de mariage', pourquoi_lamia: 'Un avis humain.', contexte: '' };
const validation = { action: 'annonce_lamia_questionnaire', engagement: true, engagement_version: ENGAGEMENT_VERSION, questionnaire: q };
function monde({ prevalide = true } = {}) {
  const be = backend({ users: { S: user, L: admin, C: cible, R: recycle } });
  be.db.annonces.push({ id: aid, ref: 21, user_id: uid, email: user.email, prenom: 'Membre', birth_date: '1994-01-01', status: 'publiee', submitted_at: date, test: false, matching: { zoneGeo: 'France', ...(prevalide ? { accompagnement_lamia: { questionnaire: { ...q }, questionnaire_valide_at: date } } : {}) } }, { id: '20000000-0000-4000-8000-000000000003', ref: 22, user_id: cible.id, email: cible.email, birth_date: '1992-01-01', status: 'publiee', test: false, matching: {} });
  Object.assign(be.db, { propositions: [], annonce_interets: [], blocages: [], discussions: [], matches_outil: [], scores_outil: [], annonce_passes: [] });
  const env = { SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture', CONFIDENCES_OUVERTES: 'false' };
  let fetcher = be.fetcher;
  const agir = async (b, token = 'S') => {
    const r = await handleConfidences(new Request('https://fixture.test/api/confidences', { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(b) }), { env, fetcher, now: () => new Date(date) });
    return { status: r.status, ...await r.json() };
  };
  const garde = () => ({ id: aid, demande_at: be.db.annonces[0].matching.accompagnement_lamia.demande_at, demande_version: decisionAccompagnement(be.db.annonces[0].matching).demande_version });
  const abonnement = (formule = 'passion', statut = 'actif', extra = {}) => be.db.abonnements.push({ email: user.email, formule, statut, fin_periode: '2027-01-23T12:00:00Z', ...extra });
  return { ...be, agir, garde, abonnement, modifierFetch: f => { fetcher = f; } };
}

test('sans questionnaire validé : refus sans effet, puis validation privée seule et choix d’attente sans publication ni match', async () => {
  const m = monde({ prevalide: false }); m.db.annonces[0].status = 'a_verifier';
  const avant = structuredClone(m.db.annonces[0].matching);
  const incomplet = await m.agir({ ...adhesion, decision: 'accepte', formule: 'prestige' });
  assert.equal(incomplet.status, 409); assert.equal(incomplet.error, 'questionnaire_requis');
  assert.deepEqual(m.db.annonces[0].matching, avant); assert.equal(m.db.confidence_threads.length, 0); assert.equal(m.db.confidence_messages.length, 0);
  const valide = await m.agir(validation);
  assert.equal(valide.status, 200); assert.equal(valide.questionnaire.valide, true); assert.equal(valide.accompagnement_lamia.actif, false); assert.equal(valide.conversation, null);
  assert.equal(m.db.confidence_threads.length, 0); assert.equal(m.db.confidence_messages.length, 0);
  const r = await m.agir({ ...adhesion, decision: 'accepte', formule: 'prestige' });
  assert.equal(r.status, 200); assert.equal(r.accompagnement_lamia.decision, 'en_attente'); assert.equal(r.accompagnement_lamia.demande_version, 1);
  assert.ok(r.conversation?.id); assert.equal(r.questionnaire.version, QUESTIONNAIRE_VERSION); assert.equal(r.questionnaire.valide, true);
  assert.equal(m.db.annonces[0].status, 'a_verifier'); assert.equal(m.db.propositions.length, 0); assert.equal(m.db.annonce_interets.length, 0);
  assert.equal((await m.agir({ action: 'ecrire', thread_id: r.conversation.id, body: 'Je voudrais préciser ma recherche.' })).status, 200);
  const autre = await m.agir({ action: 'annonce_accompagnement_etat' }, 'C'); assert.equal(autre.questionnaire.version, null); assert.equal(autre.conversation, null);
});

test('seuls les abonnements serveur ACTIFS Passion et Prestige autoacceptent ; pas les cadeaux, impayés ou expirés', async () => {
  for (const [formule, statut, extra, attendu] of [['passion', 'actif', {}, 'accepte'], ['prestige', 'actif', {}, 'accepte'], ['passion', 'impaye', {}, 'en_attente'], ['prestige', 'resilie', {}, 'en_attente'], ['prestige', 'actif', { fin_periode: '2026-12-01T00:00:00Z' }, 'en_attente'], ['amour', 'actif', {}, 'en_attente']]) {
    const m = monde(); m.abonnement(formule, statut, extra);
    const r = await m.agir(adhesion); assert.equal(r.status, 200); assert.equal(r.accompagnement_lamia.decision, attendu, `${formule}/${statut}`);
    assert.equal(r.accompagnement_lamia.decision_origine, attendu === 'accepte' ? 'abonnement' : null);
    assert.equal(m.db.propositions.length, 0); assert.equal(m.db.annonce_interets.length, 0);
  }
  const m = monde(); m.db.formules_offertes = [{ email: user.email, formule: 'prestige' }];
  assert.equal((await m.agir(adhesion)).accompagnement_lamia.decision, 'en_attente');
});

test('achat après demande : GET frais autoaccepte, sans rétrorefus ni duplication du fil à la fin de l’abonnement', async () => {
  const m = monde(), avant = await m.agir(adhesion); m.abonnement();
  const r = await m.agir({ action: 'annonce_accompagnement_etat' }); assert.equal(r.status, 200); assert.equal(r.accompagnement_lamia.decision, 'accepte'); assert.equal(r.accompagnement_lamia.demande_version, 2);
  m.db.abonnements.length = 0;
  const fin = await m.agir({ action: 'annonce_accompagnement_etat' }); assert.deepEqual(fin.accompagnement_lamia, r.accompagnement_lamia); assert.equal(fin.conversation.id, avant.conversation.id);
  assert.equal(m.db.confidence_threads.length, 1); assert.equal(m.db.confidence_messages.length, 2);
  assert.equal(m.db.confidence_messages.filter(x => x.author === 'lamia').length, 1); assert.equal(m.db.confidence_messages.filter(x => x.author === 'visiteur').length, 1);
});

test('panne ou réponse d’abonnement invalide : aucune acceptation, demande gratuite ou conversation inventée', async () => {
  for (const reponse of [() => Response.json({}, { status: 400 }), () => Response.json({ faux: true }), () => { throw new Error('reseau'); }]) {
    const m = monde(), avant = structuredClone(m.db.annonces[0].matching); m.modifierFetch((u, o) => String(u).includes('/abonnements?') ? reponse() : m.fetcher(u, o));
    const r = await m.agir(adhesion); assert.equal(r.status, 503); assert.equal(r.error, 'abonnement_indisponible'); assert.deepEqual(m.db.annonces[0].matching, avant); assert.equal(m.db.confidence_threads.length, 0);
  }
  const m = monde(); await m.agir(adhesion); const avant = structuredClone(m.db.annonces[0].matching);
  m.modifierFetch((u, o) => String(u).includes('/abonnements?') ? Response.json({}, { status: 400 }) : m.fetcher(u, o));
  assert.equal((await m.agir({ action: 'annonce_accompagnement_etat' })).error, 'abonnement_indisponible'); assert.deepEqual(m.db.annonces[0].matching, avant);
});

test('questionnaire validé : privé, normalisé et publié une seule fois dans le fil, même après décision', async () => {
  const m = monde({ prevalide: false }), valide = await m.agir(validation);
  assert.equal(valide.status, 200); assert.equal(valide.questionnaire.valide, true);
  assert.equal(m.db.confidence_threads.length, 0); assert.equal(m.db.confidence_messages.length, 0);
  const r = await m.agir({ ...adhesion, questionnaire: q });
  assert.equal(r.status, 200); assert.equal(r.questionnaire.besoins, q.besoins.trim());
  await m.agir({ ...adhesion, questionnaire: q });
  assert.equal(m.db.confidence_messages.length, 2); const msg = m.db.confidence_messages.find(x => x.author === 'visiteur');
  assert.equal(msg.thread_id, r.conversation.id); assert.equal(msg.ready, true); assert.match(msg.body, /Mes besoins et mes attentes/);
  const d = await m.agir({ action: 'annonce_accompagnement_decider', ...m.garde(), decision: 'accepte' }, 'L'); assert.equal(d.status, 200);
  await m.agir({ action: 'annonce_accompagnement', actif: true }); assert.equal(m.db.confidence_messages.length, 2);
  const liste = await m.agir({ action: 'annonce_accompagnement_admin' }, 'L'); assert.equal(liste.demandes[0].questionnaire.besoins, q.besoins.trim()); assert.equal(liste.demandes[0].conversation.url, `/confidences-lamia/#${r.conversation.id}`);
  assert.equal(JSON.stringify(await m.agir({ action: 'annonces_publiques' }, '')).includes(q.besoins.trim()), false);
});

test('validation préalable stricte : trois réponses obligatoires, contexte facultatif et aucune réécriture lors de l’activation', async () => {
  for (const questionnaire of [[], null, { version: 'ancienne' }, { ...q, besoins: 42 }, { ...q, criteres: 'a'.repeat(2001) }, { ...q, inconnu: 'x' }, { ...q, besoins: ' ' }, { ...q, criteres: '' }, { ...q, pourquoi_lamia: '\n' }]) {
    const m = monde({ prevalide: false }), avant = structuredClone(m.db.annonces[0].matching);
    assert.equal((await m.agir({ ...validation, questionnaire })).error, 'questionnaire_invalide');
    assert.deepEqual(m.db.annonces[0].matching, avant); assert.equal(m.db.confidence_questionnaires.length, 0); assert.equal(m.db.confidence_threads.length, 0); assert.equal(m.db.confidence_messages.length, 0);
  }
  const vide = monde({ prevalide: false }); assert.equal((await vide.agir({ ...validation, questionnaire: { version: QUESTIONNAIRE_VERSION } })).status, 400); assert.equal(vide.db.confidence_messages.length, 0);
  const m = monde({ prevalide: false }); const valide = await m.agir(validation);
  assert.equal(valide.status, 200); assert.equal(valide.questionnaire.contexte, ''); assert.equal(valide.questionnaire.valide, true);
  assert.equal(valide.conversation, null); assert.equal(m.db.confidence_threads.length, 0);
  await m.agir(adhesion);
  assert.equal((await m.agir({ ...adhesion, questionnaire: { ...q, besoins: 'Une autre réponse' } })).error, 'questionnaire_deja_enregistre'); assert.equal(m.db.confidence_messages.length, 2);
});

test('décision humaine gratuite : rôle, garde fraîche, motif de refus et discussion maintenue', async () => {
  const m = monde(), premier = await m.agir(adhesion), garde = m.garde();
  const b = { action: 'annonce_accompagnement_decider', ...garde, decision: 'refuse', motif: '  Précisons les attentes ensemble.  ' };
  assert.equal((await m.agir(b)).status, 403);
  assert.equal((await m.agir({ ...b, demande_version: undefined }, 'L')).status, 400);
  const refuse = await m.agir(b, 'L'); assert.equal(refuse.status, 200); assert.equal(refuse.accompagnement_lamia.statut, 'traite'); assert.equal(refuse.accompagnement_lamia.motif_refus, b.motif.trim()); assert.equal(refuse.accompagnement_lamia.demande_version, 2);
  assert.equal((await m.agir({ ...b, decision: 'accepte' }, 'L')).error, 'preference_concurrente');
  const etat = await m.agir({ action: 'annonce_accompagnement_etat' }); assert.equal(etat.conversation.id, premier.conversation.id); assert.equal(etat.accompagnement_lamia.decision, 'refuse');
  assert.equal((await m.agir({ action: 'ecrire', thread_id: premier.conversation.id, body: 'Je souhaite expliquer mes difficultés.' })).status, 200);
});

test('paid actif : un refus admin autoaccepte la demande, sans match et sans autoriser une ancienne carte', async () => {
  const m = monde(); await m.agir(adhesion); const garde = m.garde(); m.abonnement('prestige');
  const r = await m.agir({ action: 'annonce_accompagnement_decider', ...garde, decision: 'refuse' }, 'L'); assert.equal(r.status, 409); assert.equal(r.error, 'acceptation_abonnement');
  assert.equal(m.db.annonces[0].matching.accompagnement_lamia.decision, 'accepte'); assert.equal(m.db.propositions.length, 0);
  assert.equal((await m.agir({ action: 'annonce_accompagnement_suivi', ...garde, statut: 'propose' }, 'L')).error, 'preference_concurrente');
});

test('proposition de la file : demande acceptée et version courante obligatoires ; envoi sans changement de version', async () => {
  const m = monde(); await m.agir(adhesion);
  const proposition = () => ({ action: 'annonce_proposer', demande_id: aid, demande_at: m.garde().demande_at, demande_version: m.garde().demande_version, pour: 21, cible: 22 });
  assert.equal((await m.agir(proposition(), 'L')).error, 'accompagnement_non_accepte');
  const d = await m.agir({ action: 'annonce_accompagnement_decider', ...m.garde(), decision: 'accepte' }, 'L'); assert.equal(d.status, 200);
  const garde = m.garde(); const r = await m.agir(proposition(), 'L'); assert.equal(r.status, 200); assert.equal(m.garde().demande_version, garde.demande_version); assert.equal(m.db.propositions.length, 1); assert.equal(m.db.propositions[0].live, undefined);
  const suivi = await m.agir({ action: 'annonce_accompagnement_suivi', ...garde, statut: 'propose' }, 'L'); assert.equal(suivi.status, 200); assert.equal(suivi.accompagnement_lamia.demande_version, garde.demande_version + 1);
});

test('nouvelle demande au même instant : version différente, une ancienne décision ne peut pas la traiter', async () => {
  const m = monde(); await m.agir(adhesion); const garde = m.garde();
  await m.agir({ action: 'annonce_accompagnement', actif: false }); const nouveau = await m.agir(adhesion);
  assert.equal(nouveau.accompagnement_lamia.demande_at, garde.demande_at); assert.ok(nouveau.accompagnement_lamia.demande_version > garde.demande_version);
  assert.equal((await m.agir({ action: 'annonce_accompagnement_decider', ...garde, decision: 'accepte' }, 'L')).error, 'preference_concurrente');
});

test('dossiers historiques suivis : acceptation préservée sans fabriquer engagement ni date humaine', async () => {
  const m = monde(); m.db.annonces[0].matching.accompagnement_lamia = { actif: true, demande_at: date, statut: 'en_cours' };
  const r = await m.agir({ action: 'annonce_accompagnement_etat' }); assert.equal(r.accompagnement_lamia.decision, 'accepte'); assert.equal(r.accompagnement_lamia.decision_at, null); assert.equal(r.engagement.a_confirmer, true); assert.equal(r.conversation, null);
});

test('la file à faire inclut les demandes payantes en cours et masque les refus traités avant pagination', async () => {
  const m = monde(); m.abonnement(); await m.agir(adhesion);
  const faire = await m.agir({ action: 'annonce_accompagnement_admin', statut: 'a_faire', taille: 1 }, 'L'); assert.equal(faire.status, 200); assert.equal(faire.demandes.length, 1); assert.equal(faire.demandes[0].accompagnement_lamia.decision, 'accepte');
  const gratuit = monde(); await gratuit.agir(adhesion); await gratuit.agir({ action: 'annonce_accompagnement_decider', ...gratuit.garde(), decision: 'refuse' }, 'L');
  assert.equal((await gratuit.agir({ action: 'annonce_accompagnement_admin', statut: 'a_faire' }, 'L')).demandes.length, 0);
});

test('concurrence activation/questionnaire : un seul fil et un seul message de réponses, jamais deux succès divergents', async () => {
  const m = monde(); const r = await Promise.all([m.agir({ ...adhesion, questionnaire: q }), m.agir({ ...adhesion, questionnaire: q })]);
  assert.ok(r.some(x => x.status === 200)); assert.ok(r.every(x => x.status === 200 || x.error === 'preference_concurrente'));
  assert.equal(m.db.confidence_threads.length, 1); assert.equal(m.db.confidence_messages.filter(x => x.author === 'visiteur').length, 1);
});

test('questionnaire : insertion incertaine reprise idempotente et aucun fil annoncé prêt avant confirmation', async () => {
  const m = monde(); let coupe = false;
  m.modifierFetch(async (u, o) => { if (!coupe && String(u).includes('/confidence_messages?') && o?.method === 'POST' && JSON.parse(o.body).author === 'visiteur') { coupe = true; await m.fetcher(u, o); throw new Error('timeout après insertion'); } return m.fetcher(u, o); });
  const r = await m.agir({ ...adhesion, questionnaire: q }); assert.equal(r.status, 503); assert.equal(r.conversation, undefined);
  const retry = await m.agir({ action: 'annonce_accompagnement', actif: true }); assert.equal(retry.status, 200); assert.ok(retry.conversation); assert.equal(m.db.confidence_messages.length, 2);
});

test('une décision concurrente ou un profil bloqué ne produit ni fausse décision ni match', async () => {
  const m = monde(); await m.agir(adhesion); const avant = m.garde(); let coupe = false;
  m.modifierFetch(async (u, o) => { if (!coupe && String(u).includes('/annonces?') && o?.method === 'PATCH') { coupe = true; m.db.annonces[0].matching.critere_concurrent = 'préservé'; } return m.fetcher(u, o); });
  const r = await m.agir({ action: 'annonce_accompagnement_decider', ...avant, decision: 'accepte' }, 'L'); assert.equal(r.error, 'preference_concurrente'); assert.equal(m.db.annonces[0].matching.critere_concurrent, 'préservé'); assert.equal(m.db.annonces[0].matching.accompagnement_lamia.decision, 'en_attente');
  m.db.annonces[0].bloque_at = date; m.abonnement();
  assert.equal((await m.agir({ action: 'annonce_accompagnement', actif: true })).error, 'profil_indisponible');
  assert.equal((await m.agir({ action: 'annonce_accompagnement_decider', ...m.garde(), decision: 'accepte' }, 'L')).error, 'demande_retiree'); assert.equal(m.db.propositions.length, 0);
});

test('quatre réponses de 2000 caractères : aucune troncature, chaque message respecte la limite SQL, reprise sans doublon', async () => {
  const m = monde({ prevalide: false }), questionnaire = { version: QUESTIONNAIRE_VERSION, besoins: 'أ'.repeat(2000), criteres: 'é'.repeat(2000), pourquoi_lamia: 'c'.repeat(2000), contexte: 'd'.repeat(2000) };
  let maxUrl = 0;
  m.modifierFetch((u, o) => { if (o?.method === 'PATCH' && String(u).includes('/annonces?')) maxUrl = Math.max(maxUrl, Buffer.byteLength(new URL(u).pathname + new URL(u).search)); return m.fetcher(u, o); });
  const valide = await m.agir({ ...validation, questionnaire }); assert.equal(valide.status, 200); assert.equal(valide.questionnaire.valide, true);
  assert.equal(m.db.confidence_messages.length, 0); assert.equal(m.db.confidence_threads.length, 0);
  const r = await m.agir(adhesion); assert.equal(r.status, 200);
  assert.equal(Object.hasOwn(m.db.annonces[0].matching.accompagnement_lamia, 'questionnaire'), false);
  assert.match(m.db.annonces[0].matching.accompagnement_lamia.questionnaire_id, /^[0-9a-f-]{36}$/);
  assert.equal(m.db.confidence_questionnaires.length, 1); assert.deepEqual(m.db.confidence_questionnaires[0].reponses, questionnaire);
  const reponses = m.db.confidence_messages.filter(x => x.author === 'visiteur'); assert.equal(reponses.length, 2);
  assert.ok(reponses.every(x => x.body.length <= 7800));
  for (const k of ['besoins', 'criteres', 'pourquoi_lamia', 'contexte']) assert.ok(reponses.some(x => x.body.includes(questionnaire[k])));
  await m.agir({ action: 'annonce_accompagnement', actif: true }); assert.equal(m.db.confidence_messages.length, 3);
  assert.equal((await m.agir({ action: 'annonce_accompagnement_decider', ...m.garde(), decision: 'accepte' }, 'L')).status, 200);
  assert.ok(maxUrl < 4000, `URL CAS trop longue : ${maxUrl} octets`);
});

test('adresse réutilisée : nouveau compte exclu des lectures, compteurs, écritures et suppression d’un fil lié à un autre compte', async () => {
  const m = monde(), premier = await m.agir({ ...adhesion, questionnaire: q }), thread = m.db.confidence_threads[0];
  assert.equal(thread.owner_user_id, user.id); thread.unread_visitor = 7;
  const lu = await m.agir({ action: 'mes_conversations' }, 'R'); assert.equal(lu.status, 200); assert.deepEqual(lu.threads, []); assert.equal(thread.unread_visitor, 7);
  assert.equal((await m.agir({ action: 'mes_non_lus' }, 'R')).non_lus, 0);
  assert.notEqual((await m.agir({ action: 'ecrire', thread_id: premier.conversation.id, body: 'Intrusion' }, 'R')).status, 200);
  assert.equal((await m.agir({ action: 'supprimer_ma_conversation', thread_id: premier.conversation.id }, 'R')).status, 404);
  assert.equal(m.db.confidence_threads.length, 1); assert.equal(m.db.confidence_messages.length, 2);
  const propres = await m.agir({ action: 'mes_conversations' }); assert.equal(propres.threads.length, 1); assert.equal(Object.hasOwn(propres.threads[0], 'owner_user_id'), false);
});

test('nouveau demandeur au même email : ses réponses vont dans son propre fil, aucun ancien fil non lié n’est récupéré par email', async () => {
  const m = monde(); const a = await m.agir({ ...adhesion, questionnaire: q });
  m.db.confidence_threads.push({ id: '30000000-0000-4000-8000-000000000009', email: user.email, name: 'Ancien', channel: 'conversation', last_message_at: date });
  m.db.annonces.push({ id: '20000000-0000-4000-8000-000000000004', ref: 24, user_id: recycle.id, email: recycle.email, birth_date: '1990-01-01', status: 'publiee', matching: {}, submitted_at: date });
  const questionnaireR = { ...q, besoins: 'Ma nouvelle demande' };
  const valideR = await m.agir({ ...validation, questionnaire: questionnaireR }, 'R');
  assert.equal(valideR.status, 200); assert.equal(valideR.questionnaire.valide, true); assert.equal(valideR.conversation, null);
  const b = await m.agir(adhesion, 'R');
  assert.equal(b.status, 200); assert.notEqual(b.conversation.id, a.conversation.id);
  assert.equal(m.db.confidence_threads.find(x => x.id === b.conversation.id).owner_user_id, recycle.id);
  assert.equal(m.db.confidence_messages.filter(x => x.thread_id === b.conversation.id).some(x => x.body.includes(q.besoins.trim())), false);
});

test('ancien fil préféré : liaison conditionnelle seulement depuis le profil possédé, conflit de propriétaire jamais repris', async () => {
  const m = monde(), id = '30000000-0000-4000-8000-000000000001';
  m.db.annonces[0].matching.accompagnement_lamia = { actif: true, demande_at: date, statut: 'a_voir', conversation_id: id };
  m.db.confidence_threads.push({ id, email: user.email, name: 'Historique', channel: 'conversation', last_message_at: date });
  const lie = await m.agir(adhesion); assert.equal(lie.status, 200); assert.equal(lie.conversation.id, id); assert.equal(m.db.confidence_threads[0].owner_user_id, user.id);
  const n = monde(); n.db.annonces[0].matching.accompagnement_lamia = { actif: true, demande_at: date, statut: 'a_voir', conversation_id: id };
  n.db.confidence_threads.push({ id, owner_user_id: recycle.id, email: user.email, name: 'Autre compte', channel: 'conversation', last_message_at: date });
  const refuse = await n.agir(adhesion); assert.equal(refuse.status, 503); assert.equal(refuse.conversation, undefined); assert.equal(n.db.confidence_messages.length, 0); assert.equal(n.db.confidence_threads[0].owner_user_id, recycle.id);
});

test('référence privée de questionnaire : propriétaire vérifié et une panne de stockage ne confirme pas une demande', async () => {
  const m = monde(); await m.agir({ ...adhesion, questionnaire: q }); m.db.confidence_questionnaires[0].owner_user_id = recycle.id;
  const lecture = await m.agir({ action: 'annonce_accompagnement_etat' }); assert.equal(lecture.status, 503); assert.equal(lecture.questionnaire, undefined);
  const n = monde(), avant = structuredClone(n.db.annonces[0].matching); n.modifierFetch((u, o) => String(u).includes('/confidence_questionnaires?') ? Response.json({}, { status: 400 }) : n.fetcher(u, o));
  const panne = await n.agir(validation); assert.equal(panne.status, 503); assert.equal(panne.conversation, undefined); assert.deepEqual(n.db.annonces[0].matching, avant);
});

test('revendication d’un fil pendant sa lecture : le nouveau questionnaire n’est jamais restitué à l’autre compte', async () => {
  const m = monde(), id = '30000000-0000-4000-8000-000000000001';
  m.db.confidence_threads.push({ id, email: user.email, name: 'Historique', channel: 'conversation', last_message_at: date });
  m.modifierFetch((u, o) => { if (!o?.method && String(u).includes('/confidence_messages?thread_id=')) {
    m.db.confidence_threads[0].owner_user_id = user.id;
    if (!m.db.confidence_messages.length) m.db.confidence_messages.push({ id: 'secret', thread_id: id, author: 'visiteur', body: 'Réponses privées après liaison', ready: true, created_at: date });
  } return m.fetcher(u, o); });
  const r = await m.agir({ action: 'mes_conversations' }, 'R'); assert.equal(r.status, 200); assert.deepEqual(r.threads, []);
});

test('nouvelles propositions et matchs manuels : un compte Auth absent interdit toute écriture et toute notification', async () => {
  for (const action of [{ action: 'annonce_proposer', pour: 21, cible: 22 }, { action: 'match_direct_proposer', pour: 21, cible: 22 }, { action: 'annonce_pilote', op: 'matcher', a: 21, b: 22 }]) {
    const m = monde(); const ecritures = [];
    m.modifierFetch((u, o) => { if (String(u).endsWith(`/auth/v1/admin/users/${cible.id}`)) return Response.json({}, { status: 404 }); if (o?.method && o.method !== 'GET') ecritures.push(String(u)); return m.fetcher(u, o); });
    const r = await m.agir(action, 'L'); assert.equal(r.status, 409); assert.equal(r.error, 'pas_de_compte'); assert.deepEqual(ecritures, []); assert.equal(m.db.propositions.length, 0); assert.equal(m.db.annonce_interets.length, 0);
  }
});

test('panne Auth : 503 et aucune demande créée ; un vrai compte et son profil en attente restent admissibles', async () => {
  for (const reponse of [() => Response.json({}, { status: 500 }), () => Response.json({ id: recycle.id }), () => { throw Error('réseau'); }]) {
    const m = monde(); m.modifierFetch((u, o) => String(u).includes('/auth/v1/admin/users/') ? reponse() : m.fetcher(u, o));
    const r = await m.agir({ action: 'annonce_proposer', pour: 21, cible: 22 }, 'L'); assert.equal(r.status, 503); assert.equal(m.db.propositions.length, 0); assert.equal(m.db.annonce_interets.length, 0);
  }
  const m = monde(); m.db.annonces[1].status = 'a_verifier';
  const r = await m.agir({ action: 'annonce_proposer', pour: 21, cible: 22 }, 'L'); assert.equal(r.status, 200); assert.equal(m.db.propositions.length, 1); assert.equal(m.db.annonces[1].status, 'a_verifier'); assert.equal(m.db.discussions.length, 0);
});

test('fiche sans user_id direct mais liée à une annonce possédée : proposition autorisée, numéro client seul insuffisant', async () => {
  const m = monde(); m.db.profils_outil.push({ ref: 5010, outil_id: 'fiche-reelle', user_id: null, visible: true }); m.db.annonces[1].fiche_ref = 5010;
  assert.equal((await m.agir({ action: 'annonce_proposer', pour: 21, cible: 5010 }, 'L')).status, 200);
  const n = monde(); n.db.profils_outil.push({ ref: 5010, outil_id: 'fiche-orpheline', user_id: null, visible: true });
  assert.equal((await n.agir({ action: 'annonce_proposer', pour: 21, cible: 5010, user_id: cible.id }, 'L')).error, 'pas_de_compte'); assert.equal(n.db.propositions.length, 0);
});

test('supprimer mon compte efface mes questionnaires et mes fils, sans toucher un autre propriétaire au même email', async () => {
  const m = monde(); const propre = await m.agir({ ...adhesion, questionnaire: q });
  m.db.annonces.push({ id: 'autre-annonce', ref: 24, user_id: recycle.id, email: user.email, status: 'publiee', matching: {} });
  const autreFil = '30000000-0000-4000-8000-000000000004';
  m.db.confidence_threads.push({ id: autreFil, owner_user_id: recycle.id, email: user.email, name: 'Autre compte', channel: 'conversation', last_message_at: date });
  m.db.confidence_questionnaires.push({ id: 'autre-q', owner_user_id: recycle.id, reponses: q });
  const original = globalThis.fetch; globalThis.fetch = m.fetcher; viderEtatAbonnement();
  try {
    const r = await m.agir({ action: 'annonce_supprimer_compte', confirmation: 'SUPPRIMER' }); assert.equal(r.status, 200);
    assert.equal(m.db.confidence_questionnaires.some(x => x.owner_user_id === user.id), false); assert.equal(m.db.confidence_questionnaires.some(x => x.owner_user_id === recycle.id), true);
    assert.equal(m.db.confidence_threads.some(x => x.id === propre.conversation.id), false); assert.equal(m.db.confidence_threads.some(x => x.id === autreFil), true);
    assert.equal(m.db.annonces.find(x => x.id === 'autre-annonce').status, 'publiee');
  } finally { globalThis.fetch = original; viderEtatAbonnement(); }
});

test('abonnement pris après la demande : l’ouverture de « Profils par Lamia » l’accepte sans attendre le retour du membre (27 déc. 2026)', async () => {
  const m = monde();
  const r = await m.agir(adhesion); assert.equal(r.accompagnement_lamia.decision, 'en_attente');
  m.abonnement('passion');
  const liste = await m.agir({ action: 'annonce_accompagnement_admin' }, 'L');
  assert.equal(liste.status, 200);
  assert.equal(liste.demandes[0].accompagnement_lamia.decision, 'accepte');
  assert.equal(liste.demandes[0].accompagnement_lamia.decision_origine, 'abonnement');
  assert.equal(liste.demandes[0].accompagnement_lamia.statut, 'en_cours');
  assert.equal(liste.demandes[0].engagement_a_confirmer, false);
  assert.equal(m.db.propositions.length, 0); assert.equal(m.db.annonce_interets.length, 0);
});

test('sans abonnement actif, l’ouverture de la liste ne décide rien à la place de Lamia', async () => {
  const m = monde(); await m.agir(adhesion);
  const liste = await m.agir({ action: 'annonce_accompagnement_admin' }, 'L');
  assert.equal(liste.demandes[0].accompagnement_lamia.decision, 'en_attente');
});

test('29 déc. : cocher en live ajoute à Profils par Lamia ; la liste dit qui a payé, qui est coché en live et qui est gratuit', async () => {
  const m = monde({ prevalide: false });
  const ajout = await m.agir({ action: 'annonce_accompagnement_live', ref: 21 }, 'L');
  assert.equal(ajout.status, 200);
  const v = m.db.annonces[0].matching.accompagnement_lamia;
  assert.equal(v.actif, true); assert.equal(v.source, 'live'); assert.equal(v.statut, 'en_cours'); assert.equal(decisionAccompagnement(m.db.annonces[0].matching).decision, 'accepte');
  assert.equal(m.db.annonces[0].matching.zoneGeo, 'France');
  let liste = await m.agir({ action: 'annonce_accompagnement_admin', taille: 100 }, 'L');
  assert.equal(liste.status, 200); assert.equal(liste.demandes[0].source, 'live'); assert.equal(liste.demandes[0].propositions, 0); assert.equal(liste.demandes[0].en_match, false);
  m.abonnement('passion');
  liste = await m.agir({ action: 'annonce_accompagnement_admin', taille: 100 }, 'L');
  assert.equal(liste.demandes[0].source, 'payant');
  assert.equal((await m.agir({ action: 'annonce_accompagnement_live', ref: 21 }, 'S')).status, 403);
});
