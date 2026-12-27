import test from 'node:test';
import assert from 'node:assert/strict';
import { backend } from './fake-confidences.mjs';
import { handleConfidences } from '../lib/confidences.mjs';
import { ENGAGEMENT_VERSION, QUESTIONNAIRE_VERSION } from '../lib/accompagnement-lamia.mjs';

const A = '10000000-0000-4000-8000-000000000001';
const B = '10000000-0000-4000-8000-000000000002';
const DATE = '2026-12-19T12:00:00.000Z';
const MARQUEUR = 'REPONSE_PRIVEE_DU_COMPTE_A';
const EMAIL = 'adresse-reutilisee@example.test';
const dossier = (proprietaire, ref, date = DATE, prive = true) => ({
  id: `20000000-0000-4000-8000-${String(ref).padStart(12, '0')}`,
  ref, user_id: proprietaire, email: EMAIL, prenom: 'Profil de recette', genre: 'femme', birth_date: '1994-01-01',
  status: 'a_verifier', submitted_at: date, matching: { zoneGeo: 'France', ...(prive ? { accompagnement_lamia: {
    actif: true, demande_at: DATE, statut: 'a_voir', engagement_version: ENGAGEMENT_VERSION, engagement_at: DATE,
    questionnaire: { version: QUESTIONNAIRE_VERSION, besoins: MARQUEUR, criteres: '', pourquoi_lamia: '', contexte: '' },
  } } : {}) },
});

function monde(annonces, confirme = true) {
  const user = { id: B, email: EMAIL, email_confirmed_at: confirme ? DATE : null, app_metadata: {} };
  const admin = { id: '10000000-0000-4000-8000-000000000005', email: 'admin@example.test', email_confirmed_at: DATE, app_metadata: { role: 'admin' } };
  const be = backend({ users: { S: user, L: admin } });
  be.db.annonces.push(...structuredClone(annonces));
  Object.assign(be.db, { propositions: [], annonce_interets: [] });
  let fetcher = be.fetcher;
  const agir = async (action = 'annonce_mon_profil', token = 'S') => {
    const r = await handleConfidences(new Request('https://fixture.test/api/confidences', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(typeof action === 'string' ? { action, discret: true } : action),
    }), {
      env: { SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture' }, fetcher,
      now: () => new Date('2026-12-23T12:00:00.000Z'), etat: async () => ({ abonnement: null, unites: {} }),
    });
    return { status: r.status, data: await r.json() };
  };
  return { ...be, user, agir, modifierFetch: f => { fetcher = f; } };
}

test('HTTP : un email réutilisé ne donne pas le profil ni le questionnaire déjà liés à un autre compte', async () => {
  const m = monde([dossier(A, 21)]);
  const { status, data } = await m.agir();
  assert.ok([200, 404].includes(status));
  assert.notEqual(data.profil?.ref, 21);
  assert.doesNotMatch(JSON.stringify(data), new RegExp(MARQUEUR));
  assert.equal(m.db.annonces[0].user_id, A);
});

test('HTTP : le profil lié au compte prime sur un profil plus récent portant le même email', async () => {
  const m = monde([dossier(B, 22, '2026-12-01T12:00:00.000Z', false), dossier(A, 21, '2026-12-22T12:00:00.000Z')]);
  const { status, data } = await m.agir();
  assert.equal(status, 200); assert.equal(data.profil?.ref, 22);
  assert.doesNotMatch(JSON.stringify(data), new RegExp(MARQUEUR));
});

test('HTTP : même pour le propriétaire, le questionnaire reste hors du matching générique et accessible par sa route dédiée', async () => {
  const m = monde([dossier(B, 22)]);
  const generique = await m.agir();
  assert.equal(generique.status, 200); assert.equal(generique.data.profil?.ref, 22);
  assert.equal(Object.hasOwn(generique.data.profil.matching, 'accompagnement_lamia'), false);
  assert.doesNotMatch(JSON.stringify(generique.data), new RegExp(MARQUEUR));
  const dedie = await m.agir('annonce_accompagnement_etat');
  assert.equal(dedie.status, 200); assert.equal(dedie.data.questionnaire?.besoins, MARQUEUR);
});

test('HTTP : une adresse non confirmée ne permet pas de récupérer ni de rattacher un ancien profil sans compte', async () => {
  const m = monde([dossier(null, 21)], false);
  const { status, data } = await m.agir();
  assert.ok([200, 403, 404].includes(status));
  assert.notEqual(data.profil?.ref, 21);
  assert.doesNotMatch(JSON.stringify(data), new RegExp(MARQUEUR));
  assert.equal(m.db.annonces[0].user_id, null);
});

test('HTTP : un ancien profil sans propriétaire reste récupérable après confirmation de l’adresse', async () => {
  const m = monde([dossier(null, 23, DATE, false)]);
  const { status, data } = await m.agir();
  assert.equal(status, 200); assert.equal(data.profil?.ref, 23);
  assert.equal(m.db.annonces[0].user_id, B);
});

const REPONSES = { version: QUESTIONNAIRE_VERSION, besoins: '  Une recherche sérieuse  ', criteres: 'Des valeurs communes.', pourquoi_lamia: 'Un accompagnement humain.', contexte: '' };
const nouveau = () => monde([dossier(B, 22, DATE, false)]);
const valider = (m, questionnaire = REPONSES) => m.agir({ action: 'annonce_lamia_questionnaire', engagement: true, engagement_version: ENGAGEMENT_VERSION, questionnaire });
const choisir = (m, voie = 'attente') => m.agir({ action: 'annonce_accompagnement', actif: true, voie });
const abonner = m => m.db.abonnements.push({ email: EMAIL, formule: 'passion', statut: 'actif', fin_periode: '2027-01-23T12:00:00Z' });

test('HTTP parcours : validation privée seule, trois réponses obligatoires, aucune file ni discussion avant le choix', async () => {
  const m = nouveau(), r = await valider(m);
  assert.equal(r.status, 200); assert.equal(r.data.questionnaire.valide, true); assert.ok(r.data.questionnaire.valide_at);
  assert.equal(r.data.questionnaire.besoins, REPONSES.besoins.trim()); assert.equal(r.data.questionnaire.contexte, '');
  assert.equal(r.data.accompagnement_lamia.actif, false); assert.equal(r.data.choix, null); assert.equal(r.data.conversation, null);
  assert.equal(r.data.offre.accompagnement_auto, false); assert.equal(m.db.annonces[0].status, 'a_verifier');
  assert.equal(m.db.confidence_questionnaires.length, 1); assert.equal(m.db.confidence_questionnaires[0].owner_user_id, B);
  assert.equal(Object.hasOwn(m.db.annonces[0].matching.accompagnement_lamia, 'questionnaire'), false);
  assert.equal(m.db.confidence_threads.length, 0); assert.equal(m.db.confidence_messages.length, 0);
  assert.equal((await m.agir({ action: 'annonce_accompagnement_admin' }, 'L')).data.demandes.length, 0);
});

test('HTTP parcours : champs vides, signature absente, mineur, email non confirmé et autre propriétaire ne valident rien', async () => {
  for (const champ of ['besoins', 'criteres', 'pourquoi_lamia']) {
    const m = nouveau(), r = await valider(m, { ...REPONSES, [champ]: ' \n ' });
    assert.equal(r.status, 400); assert.equal(r.data.champ, champ); assert.equal(m.db.confidence_questionnaires.length, 0);
  }
  for (const modification of ['engagement', 'email', 'mineur', 'proprietaire']) {
    const m = modification === 'email' ? monde([dossier(B, 22, DATE, false)], false) : modification === 'proprietaire' ? monde([dossier(A, 21)]) : nouveau();
    if (modification === 'mineur') m.db.annonces[0].birth_date = '2015-01-01';
    const r = modification === 'engagement' ? await m.agir({ action: 'annonce_lamia_questionnaire', questionnaire: REPONSES }) : await valider(m);
    assert.ok([403, 404, 409].includes(r.status));
    assert.equal(m.db.confidence_questionnaires.length, 0); assert.equal(m.db.confidence_threads.length, 0);
  }
});

test('HTTP parcours : questionnaire et marque forgés dans la demande ne remplacent jamais la validation préalable', async () => {
  for (const voie of ['attente', 'formule']) {
    const m = nouveau();
    const r = await m.agir({ action: 'annonce_accompagnement', actif: true, voie, engagement: true, engagement_version: ENGAGEMENT_VERSION,
      questionnaire: REPONSES, questionnaire_valide_at: DATE, offre: { accompagnement_auto: true }, matching: { accompagnement_lamia: { questionnaire_valide_at: DATE } } });
    assert.equal(r.status, 409); assert.equal(r.data.error, 'questionnaire_requis');
    assert.equal(m.db.annonces[0].matching.accompagnement_lamia, undefined);
    assert.equal(m.db.confidence_questionnaires.length, 0); assert.equal(m.db.confidence_threads.length, 0);
  }
  const m = nouveau(); await valider(m);
  const r = await m.agir({ action: 'annonce_accompagnement', actif: true });
  assert.equal(r.status, 400); assert.equal(r.data.error, 'voie_requise'); assert.equal(m.db.confidence_threads.length, 0);
});

test('HTTP parcours : choix formule sans abonnement reste une intention inactive hors file admin et sans fil', async () => {
  const m = nouveau(); await valider(m);
  const r = await choisir(m, 'formule');
  assert.equal(r.status, 200); assert.equal(r.data.choix, 'formule'); assert.equal(r.data.accompagnement_lamia.actif, false);
  assert.equal(r.data.accompagnement_lamia.demande_at, null); assert.equal(r.data.conversation, null);
  assert.equal(m.db.confidence_threads.length, 0); assert.equal(m.db.confidence_messages.length, 0);
  assert.equal((await m.agir({ action: 'annonce_accompagnement_admin' }, 'L')).data.demandes.length, 0);
  const attentePaiement = await m.agir('annonce_accompagnement_etat');
  assert.equal(attentePaiement.data.accompagnement_lamia.actif, false); assert.equal(attentePaiement.data.choix, 'formule');
});

test('HTTP parcours : le vrai abonnement après intention active et accepte sur GET frais une seule discussion, aucun match', async () => {
  const m = nouveau(); await valider(m); await choisir(m, 'formule'); abonner(m);
  const r = await m.agir('annonce_accompagnement_etat');
  assert.equal(r.status, 200); assert.equal(r.data.accompagnement_lamia.actif, true);
  assert.equal(r.data.accompagnement_lamia.decision, 'accepte'); assert.equal(r.data.accompagnement_lamia.decision_origine, 'abonnement');
  assert.equal(r.data.choix, 'formule'); assert.equal(r.data.offre.accompagnement_auto, true); assert.ok(r.data.conversation.id);
  const encore = await m.agir('annonce_accompagnement_etat'); assert.equal(encore.data.conversation.id, r.data.conversation.id);
  assert.equal(m.db.confidence_threads.length, 1); assert.equal(m.db.confidence_messages.length, 2);
  assert.equal(m.db.propositions.length, 0); assert.equal(m.db.annonce_interets.length, 0); assert.equal(m.db.annonces[0].status, 'a_verifier');
});

test('HTTP parcours : choix attente gratuit et choix d’un abonné actif prennent les voies prévues', async () => {
  for (const [paid, voie] of [[false, 'attente'], [true, 'attente'], [true, 'formule']]) {
    const m = nouveau(); if (paid) abonner(m);
    const validation = await valider(m); assert.equal(validation.data.offre.accompagnement_auto, paid);
    const r = await choisir(m, voie);
    assert.equal(r.status, 200); assert.equal(r.data.accompagnement_lamia.actif, true); assert.equal(r.data.choix, voie);
    assert.equal(r.data.accompagnement_lamia.decision, paid ? 'accepte' : 'en_attente'); assert.ok(r.data.conversation.id);
  }
});

test('HTTP parcours : retirer une intention ou une demande active annule la reprise ultérieure tout en gardant le questionnaire', async () => {
  for (const active of [false, true]) {
    const m = nouveau(); await valider(m); await choisir(m, active ? 'attente' : 'formule');
    const retrait = await m.agir({ action: 'annonce_accompagnement', actif: false });
    assert.equal(retrait.status, 200); assert.equal(retrait.data.choix, null); assert.equal(retrait.data.questionnaire.valide, true);
    abonner(m); const suite = await m.agir('annonce_accompagnement_etat');
    assert.equal(suite.data.accompagnement_lamia.actif, false); assert.equal(suite.data.conversation, null);
    assert.equal(m.db.confidence_threads.length, active ? 1 : 0);
  }
});

test('HTTP parcours : une panne de droits ne valide ni ne transforme l’intention payante en file gratuite', async () => {
  const premier = nouveau(); premier.modifierFetch((u, o) => String(u).includes('/abonnements?') ? Response.json({}, { status: 503 }) : premier.fetcher(u, o));
  assert.equal((await valider(premier)).data.error, 'abonnement_indisponible');
  assert.equal(premier.db.confidence_questionnaires.length, 0); assert.equal(premier.db.annonces[0].matching.accompagnement_lamia, undefined);
  const m = nouveau(); await valider(m); await choisir(m, 'formule'); const avant = structuredClone(m.db.annonces[0].matching);
  m.modifierFetch((u, o) => String(u).includes('/abonnements?') ? Response.json({}, { status: 503 }) : m.fetcher(u, o));
  const r = await m.agir('annonce_accompagnement_etat'); assert.equal(r.status, 503);
  assert.deepEqual(m.db.annonces[0].matching, avant); assert.equal(m.db.confidence_threads.length, 0);
});

test('HTTP parcours : un retrait concurrent gagne sur l’activation payante et un changement de profil gagne sur la validation', async () => {
  const m = nouveau(); await valider(m); await choisir(m, 'formule'); abonner(m);
  let coupe = false;
  m.modifierFetch((u, o) => {
    if (!coupe && o?.method === 'PATCH' && String(u).includes('/annonces?')) { coupe = true; Object.assign(m.db.annonces[0].matching.accompagnement_lamia, { choix: null, choix_at: null }); }
    return m.fetcher(u, o);
  });
  const r = await m.agir('annonce_accompagnement_etat');
  assert.equal(r.status, 409); assert.equal(r.data.error, 'preference_concurrente');
  assert.equal(m.db.annonces[0].matching.accompagnement_lamia.actif, false); assert.equal(m.db.confidence_threads.length, 0);
  const n = nouveau(); n.modifierFetch((u, o) => { if (o?.method === 'PATCH' && String(u).includes('/annonces?')) n.db.annonces[0].matching.critere_concurrent = 'à conserver'; return n.fetcher(u, o); });
  const validation = await valider(n); assert.equal(validation.status, 409);
  assert.equal(n.db.annonces[0].matching.critere_concurrent, 'à conserver'); assert.equal(n.db.annonces[0].matching.accompagnement_lamia, undefined);
  assert.equal(n.db.confidence_threads.length, 0);
});

test('HTTP parcours : répétition et concurrence de validation ne dupliquent pas le stockage privé ni n’ouvrent de fil', async () => {
  const m = nouveau(); const rs = await Promise.all([valider(m), valider(m)]);
  assert.ok(rs.some(r => r.status === 200)); assert.ok(rs.every(r => [200, 409].includes(r.status)));
  assert.equal((await valider(m)).status, 200); assert.equal(m.db.confidence_questionnaires.length, 1);
  assert.equal(m.db.confidence_threads.length, 0); assert.equal(m.db.confidence_messages.length, 0);
});
