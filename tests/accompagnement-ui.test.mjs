import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { creerLecteurSessionSwipe } from '../public/swipe-parcours.mjs';

// Exécute le vrai module de page avec ses seules dépendances navigateur remplacées.
const source = (await readFile(new URL('../src/accompagnement.js', import.meta.url), 'utf8'))
  .replace(/^import[^\n]*\n/gm, '').replace(/^export /gm, '');
const outils = await readFile(new URL('../src/confidences-commun.js', import.meta.url), 'utf8');
const echappement = outils.split(/\r?\n/).find((s) => s.startsWith('export const esc =')).replace(/^export /, '');
const contexte = vm.createContext({ creerLecteurSessionSwipe, api: () => { throw new Error('appel non injecté'); } });
vm.runInContext(echappement + '\n' + source, contexte);
const { creerSuiviAccompagnement, htmlAccompagnement, monterAccompagnement } = contexte;
const membre = (id = 'compte-a', jeton = 'jeton-a', expires_at = Math.floor(Date.now() / 1000) + 3600) => ({ user: { id }, access_token: jeton, expires_at });
const DATE = '2026-12-19T13:00:00.000Z';
const etat = (actif = false, statut = actif ? 'a_voir' : null, decision = actif && statut !== 'a_voir' ? 'accepte' : 'en_attente', origine = decision === 'accepte' ? 'lamia' : null) => ({
  actif, demande_at: statut ? DATE : null, statut, decision, decision_origine: origine,
  demande_version: statut ? 1 : 0, decision_at: decision === 'en_attente' ? null : DATE, motif_refus: null,
});
const VERSION = '2026-12-19-serieux-v1';
const VERSION_QUESTIONNAIRE = '2026-12-23-questionnaire-v1';
const TEXTE = 'Je m’engage à une démarche sérieuse, à répondre à Lamia et à échanger respectueusement avec les personnes dont j’accepte la proposition.';
const conversation = { id: '30000000-0000-4000-8000-000000000001', url: '/confidences/#conversation' };
const REPONSES = { besoins: 'Une relation sérieuse', criteres: 'Le respect et un projet commun', pourquoi_lamia: 'Je souhaite un échange humain.', contexte: '' };
// Les tests de session et de concurrence partent d’un questionnaire déjà validé.
// Les tests du premier passage demandent explicitement l’état non validé.
const reponse = (a = etat(), ref = 21, { questionnaireValide = true, engagementConfirme = questionnaireValide || Boolean(a.demande_at), offreAuto = false, choix = a.actif ? 'attente' : null } = {}) => ({ ok: true, ref, accompagnement_lamia: a,
  engagement: { version_attendue: VERSION, texte: TEXTE, version: engagementConfirme ? VERSION : null, accepte_at: engagementConfirme ? DATE : null, a_confirmer: !engagementConfirme },
  questionnaire: { version_attendue: VERSION_QUESTIONNAIRE, version: questionnaireValide ? VERSION_QUESTIONNAIRE : null, valide: questionnaireValide, valide_at: questionnaireValide ? DATE : null, ...(questionnaireValide ? REPONSES : { besoins: '', criteres: '', pourquoi_lamia: '', contexte: '' }) },
  offre: { accompagnement_auto: offreAuto }, choix,
  conversation: a.actif ? conversation : null });
const premiereReponse = () => reponse(etat(), 21, { questionnaireValide: false });
const erreur = (code) => Object.assign(new Error(code), { code });
const attendre = () => new Promise(setImmediate);
const differer = () => { let resolve, reject; const promise = new Promise((ok, non) => { resolve = ok; reject = non; }); return { promise, resolve, reject }; };

function monde() {
  let session = membre(), rappel, desabonnements = 0, lecture = async () => reponse(), ecriture = async (b) => reponse(etat(b.actif));
  const appels = [], vues = [], ouvertures = [];
  const auth = {
    getSession: async () => ({ data: { session }, error: null }),
    refreshSession: async () => { session = membre('compte-a', 'jeton-renouvele'); return { data: { session }, error: null }; },
    onAuthStateChange: (fn) => { rappel = fn; return { data: { subscription: { unsubscribe: () => { desabonnements++; } } } }; },
  };
  const appeler = async (body, jeton) => {
    appels.push([structuredClone(body), jeton]);
    return body.action === 'annonce_accompagnement_etat' ? lecture(body) : ecriture(body);
  };
  const suivi = creerSuiviAccompagnement({ auth, appeler, afficher: (v) => vues.push(structuredClone(v)), ouvrirConversation: (url) => ouvertures.push(url) });
  return {
    auth, appeler, suivi, appels, vues, ouvertures, vue: () => vues.at(-1), html: () => htmlAccompagnement(vues.at(-1)),
    session: (s, notifier = false) => { session = s; if (notifier) rappel?.('SESSION_MODIFIEE', s); },
    lecture: (fn) => { lecture = fn; }, ecriture: (fn) => { ecriture = fn; }, desabonnements: () => desabonnements,
  };
}

test('sans connexion ou sans profil : liens adaptés, aucune demande écrite', async () => {
  const invite = monde(); invite.session(null); await invite.suivi.charger();
  assert.equal(invite.vue().phase, 'connexion'); assert.equal(invite.appels.length, 0);
  assert.match(invite.html(), /\/mon-espace\/\?retour=%2Fprofils-par-lamia%2F/);
  await invite.suivi.choisir(true, true); assert.equal(invite.appels.length, 0);
  const sansProfil = monde(); sansProfil.lecture(async () => { throw erreur('pas_de_profil'); });
  await sansProfil.suivi.charger(); assert.equal(sansProfil.vue().phase, 'sans_profil');
  assert.match(sansProfil.html(), /href="\/rencontres\/#confier"/);
  assert.doesNotMatch(sansProfil.html(), /data-accompagnement-choisir/);
});

test('les suivis confirmés affichent la décision, les propositions et le retrait sans attendre l’acceptation pour discuter', async () => {
  for (const [statut, titre] of [['a_voir', 'Sur la liste d’attente gratuite'], ['en_cours', 'Recherche prise en compte'], ['propose', 'Des profils t’ont été proposés'], ['traite', 'Demande traitée']]) {
    const m = monde(); m.lecture(async () => reponse(etat(true, statut))); await m.suivi.charger();
    assert.match(m.html(), new RegExp(titre)); assert.match(m.html(), /Voir mes propositions/);
    assert.match(m.html(), /href="\/mon-espace\/#propositions"/); assert.match(m.html(), /Revenir au choix libre/);
    assert.match(m.html(), /Le matching automatique continue, même en gratuit/);
    assert.match(m.html(), /Tu acceptes ou refuses chaque proposition avant une discussion avec cette personne/);
    assert.match(m.html(), /Échanger avec Lamia/);
  }
});

test('activer attend la confirmation serveur, bloque le double clic et utilise le jeton frais', async () => {
  const m = monde(); await m.suivi.charger();
  m.session(membre('compte-a', 'jeton-nouveau'));
  const attente = differer(); m.ecriture(() => attente.promise);
  const action = m.suivi.choisir(true, true); await attendre();
  await m.suivi.choisir(true, true); await m.suivi.choisir(false); await m.suivi.charger();
  assert.equal(m.appels.length, 2); assert.equal(m.appels[1][1], 'jeton-nouveau');
  assert.deepEqual(m.appels[1][0], { action: 'annonce_accompagnement', actif: true, voie: 'attente', engagement: true, engagement_version: VERSION });
  assert.equal(m.vue().occupe, true); assert.equal(m.vue().accompagnement.actif, false);
  assert.doesNotMatch(m.html(), /Ta demande est enregistrée/);
  attente.resolve(reponse(etat(true))); await action;
  assert.equal(m.vue().occupe, false); assert.equal(m.vue().accompagnement.actif, true);
  assert.match(m.html(), /Ta demande est enregistrée/);
  assert.deepEqual(m.ouvertures, ['/confidences/#conversation']);
});

test('revenir au choix libre est confirmé puis reste réversible, sans afficher l’ancien statut conservé', async () => {
  const m = monde(); m.lecture(async () => reponse(etat(true, 'propose'))); await m.suivi.charger();
  m.ecriture(async (b) => reponse(etat(b.actif, b.actif ? 'a_voir' : 'propose')));
  await m.suivi.choisir(false);
  assert.equal(m.vue().accompagnement.actif, false); assert.match(m.html(), /Tu as repris le choix libre/);
  assert.match(m.html(), /href="\/rencontres\/swipe\/"/);
  assert.doesNotMatch(m.html(), /Des profils t’ont été proposés|Demande du|Voir mes propositions/);
  assert.match(m.html(), /Choisir ma formule/);
  await m.suivi.choisir(true, true);
  assert.equal(m.vue().accompagnement.actif, true); assert.equal(m.vue().accompagnement.statut, 'a_voir');
});

test('refus, panne, mauvais compte de profil et réponse incomplète ne confirment jamais le choix', async () => {
  for (const fn of [
    async () => { throw erreur('temporary_failure'); },
    async () => { throw erreur('preference_concurrente'); },
    async () => ({ ok: false }),
    async () => reponse(etat(false)),
    async () => reponse(etat(true), 99),
    async () => ({ ok: true, ref: 21, accompagnement_lamia: { actif: true } }),
  ]) {
    const m = monde(); await m.suivi.charger(); m.ecriture(fn); await m.suivi.choisir(true, true);
    assert.equal(m.vue().accompagnement.actif, false); assert.equal(m.vue().erreur, true); assert.equal(m.vue().occupe, false);
    assert.doesNotMatch(m.html(), /Ta demande est enregistrée/); assert.match(m.html(), /role="alert"/);
  }
});

test('les erreurs métier sont lisibles et un échec d’actualisation garde le dernier suivi confirmé', async () => {
  for (const [code, texte] of [['mineur', /personnes majeures/], ['profil_indisponible', /Consulte ton profil/], ['preference_concurrente', /Ton choix a changé ailleurs/]]) {
    const m = monde(); await m.suivi.charger(); m.ecriture(async () => { throw erreur(code); }); await m.suivi.choisir(true, true);
    assert.match(m.html(), texte); assert.equal(m.vue().accompagnement.actif, false);
  }
  const m = monde(); m.lecture(async () => reponse(etat(true, 'en_cours'))); await m.suivi.charger();
  m.lecture(async () => { throw erreur('temporary_failure'); }); await m.suivi.charger();
  assert.equal(m.vue().accompagnement.statut, 'en_cours'); assert.match(m.html(), /Voir mes propositions/);
  assert.match(m.html(), /Actualiser mon suivi/); assert.equal(m.vue().erreur, true);
});

test('session renouvelée avant l’écriture et expiration refusée explicitement', async () => {
  const m = monde(); await m.suivi.charger(); m.session(membre('compte-a', 'jeton-expire', 1));
  await m.suivi.choisir(true, true); assert.equal(m.appels[1][1], 'jeton-renouvele');
  m.ecriture(async () => { throw erreur('login_required'); }); await m.suivi.choisir(false);
  assert.equal(m.vue().phase, 'session_expiree'); assert.equal(m.vue().accompagnement, null);
  assert.match(m.html(), /Ta connexion a expiré/); assert.doesNotMatch(m.html(), /Tu as repris le choix libre/);
});

test('un autre compte avant l’action empêche toute écriture sur la demande affichée', async () => {
  const m = monde(); await m.suivi.charger(); m.session(membre('compte-b', 'jeton-b'));
  await m.suivi.choisir(true, true);
  assert.equal(m.appels.length, 1); assert.equal(m.vue().phase, 'compte_change'); assert.equal(m.vue().accompagnement, null);
  assert.match(m.html(), /Recharger mon suivi/);
});

test('déconnexion ou autre compte pendant une requête écarte la réponse privée et le faux succès', async () => {
  for (const suivant of [null, membre('compte-b', 'jeton-b')]) {
    const m = monde(); await m.suivi.charger(); const attente = differer(); m.ecriture(() => attente.promise);
    const action = m.suivi.choisir(true, true); await attendre();
    m.session(suivant, true); const phase = m.vue().phase;
    attente.resolve(reponse(etat(true, 'propose'))); await action;
    assert.equal(m.vue().phase, phase); assert.equal(m.vue().accompagnement, null);
    assert.doesNotMatch(m.html(), /Ta demande est enregistrée|Des profils t’ont été proposés|Voir mes propositions/);
  }
  const m = monde(), attente = differer(); m.lecture(() => attente.promise);
  const lecture = m.suivi.charger(); await attendre(); m.session(membre('compte-b', 'jeton-b'));
  attente.resolve(reponse(etat(true, 'propose'))); await lecture;
  assert.equal(m.vue().phase, 'compte_change'); assert.equal(m.vue().accompagnement, null);
});

test('une page détruite n’affiche plus une lecture tardive et retire son rappel de session', async () => {
  const m = monde(), attente = differer(); m.lecture(() => attente.promise);
  const lecture = m.suivi.charger(); await attendre(); const nombre = m.vues.length;
  m.suivi.detruire(); attente.resolve(reponse(etat(true))); await lecture;
  assert.equal(m.vues.length, nombre); assert.equal(m.desabonnements(), 1);
});

test('le vrai branchement des boutons charge le suivi puis attend le serveur avant le succès', async () => {
  const m = monde(), ecouteurs = new Map(), attributs = new Map();
  const zone = { innerHTML: '', contains: () => true, setAttribute: (k, v) => attributs.set(k, v), getAttribute: (k) => attributs.get(k), addEventListener: (e, f) => ecouteurs.set(e, f), querySelector: () => ({ checked: true }) };
  const suivi = monterAccompagnement({ zone, auth: m.auth, appeler: m.appeler }); await attendre();
  assert.match(zone.innerHTML, /Rejoindre la liste d’attente gratuite/);
  const attente = differer(); m.ecriture(() => attente.promise);
  const bouton = { disabled: false, dataset: { accompagnementVoie: 'attente' }, hasAttribute: () => false };
  ecouteurs.get('click')({ target: { closest: () => bouton } }); await attendre();
  assert.equal(attributs.get('aria-busy'), 'true'); assert.doesNotMatch(zone.innerHTML, /Ta demande est enregistrée/);
  attente.resolve(reponse(etat(true))); await attendre();
  assert.equal(attributs.get('aria-busy'), 'false'); assert.match(zone.innerHTML, /Ta demande est enregistrée/);
  suivi.detruire();
});

test('sans engagement explicite : aucune validation ni discussion, et une ancienne demande doit confirmer', async () => {
  const m = monde(); m.lecture(async () => premiereReponse()); await m.suivi.charger(); await m.suivi.validerQuestionnaire(false, REPONSES);
  assert.equal(m.appels.length, 1); assert.equal(m.ouvertures.length, 0);
  assert.match(m.html(), /Confirme ton engagement|Coche ton engagement/);
  assert.match(m.html(), /data-accompagnement-engagement/);
  assert.match(m.html(), /Tu restes libre de refuser un profil/);
  const ancien = monde();
  ancien.lecture(async () => ({ ...reponse(etat(true)), engagement: { version_attendue: VERSION, texte: TEXTE, version: null, accepte_at: null, a_confirmer: true }, conversation: null }));
  await ancien.suivi.charger(); assert.match(ancien.html(), /Confirme ton engagement avec Lamia/);
  await ancien.suivi.choisir(true); assert.equal(ancien.appels.length, 1);
  await ancien.suivi.choisir(true, true);
  assert.deepEqual(ancien.ouvertures, ['/confidences/#conversation']);
});

test('une lecture ne redirige jamais et une discussion non confirmée ne déclenche pas de navigation', async () => {
  const deja = monde(); deja.lecture(async () => reponse(etat(true))); await deja.suivi.charger();
  assert.equal(deja.ouvertures.length, 0);
  for (const c of [null, { ...conversation, url: 'https://exemple.invalid/' }, { ...conversation, id: 'mauvais-id' }]) {
    const m = monde(); await m.suivi.charger();
    m.ecriture(async () => ({ ...reponse(etat(true)), conversation: c }));
    await m.suivi.choisir(true, true);
    assert.equal(m.ouvertures.length, 0); assert.equal(m.vue().erreur, true);
    assert.equal(m.vue().accompagnement.actif, false);
  }
});

test('choisir une formule sauvegarde l’intention avant toute navigation, sans ouvrir de fil ni prétendre à une acceptation', async () => {
  const m = monde(); await m.suivi.charger();
  const attente = differer(); m.ecriture(() => attente.promise);
  const action = m.suivi.choisir(true, false, null, 'formule'); await attendre();
  assert.equal(m.appels[1][0].voie, 'formule'); assert.equal(m.ouvertures.length, 0);
  assert.equal(m.vue().accompagnement.actif, false);
  attente.resolve(reponse(etat(), 21, { choix: 'formule' })); await action;
  assert.equal(m.vue().choix, 'formule'); assert.equal(m.vue().accompagnement.actif, false);
  assert.equal(m.vue().accompagnement.decision, 'en_attente');
  assert.deepEqual(m.ouvertures, ['/abonnement/?parcours=lamia#formules']);
  assert.doesNotMatch(m.html(), /Accompagnement accepté|Ta demande est enregistrée/);
  const relu = monde(); relu.lecture(async () => reponse(etat(), 21, { choix: 'formule' })); await relu.suivi.charger();
  assert.equal(relu.ouvertures.length, 0);
});

test('une intention formule non confirmée ou une panne ne dirige jamais vers le paiement', async () => {
  for (const modifier of [
    r => { r.choix = null; },
    r => { r.ref = 99; },
    r => { r.questionnaire.valide = false; r.questionnaire.valide_at = null; },
    r => { r.engagement.a_confirmer = true; },
    r => { delete r.offre; },
  ]) {
    const m = monde(); await m.suivi.charger();
    m.ecriture(async () => { const r = reponse(etat(), 21, { choix: 'formule' }); modifier(r); return r; });
    await m.suivi.choisir(true, false, null, 'formule');
    assert.equal(m.ouvertures.length, 0); assert.equal(m.vue().erreur, true);
    assert.equal(m.vue().choix, null); assert.equal(m.vue().accompagnement.actif, false);
  }
  const m = monde(); await m.suivi.charger(); m.ecriture(async () => { throw erreur('temporary_failure'); });
  await m.suivi.choisir(true, false, null, 'formule');
  assert.equal(m.ouvertures.length, 0); assert.equal(m.vue().erreur, true);
});

test('une formule active confirmée par le serveur ouvre le fil sans proposer un nouvel achat', async () => {
  const m = monde(); m.lecture(async () => reponse(etat(), 21, { offreAuto: true })); await m.suivi.charger();
  assert.equal(m.ouvertures.length, 0);
  m.ecriture(async () => reponse(etat(true, 'en_cours', 'accepte', 'abonnement'), 21, { offreAuto: true, choix: 'formule' }));
  await m.suivi.choisir(true, false, null, 'formule');
  assert.equal(m.vue().accompagnement.decision, 'accepte'); assert.equal(m.vue().accompagnement.decision_origine, 'abonnement');
  assert.deepEqual(m.ouvertures, ['/confidences/#conversation']);
  assert.doesNotMatch(m.html(), /href="\/abonnement\/\?parcours=lamia/);
});

test('un engagement confirmé permet de reprendre seulement l’ouverture de discussion après une panne', async () => {
  const m = monde(); m.lecture(async () => ({ ...reponse(etat(true)), conversation: null }));
  await m.suivi.charger(); assert.match(m.html(), /Ouvrir ma discussion avec Lamia/);
  await m.suivi.choisir(true);
  assert.deepEqual(m.ouvertures, ['/confidences/#conversation']);
});

test('la case débloque le bouton seulement pendant une confirmation explicite, hors requête en cours', async () => {
  const m = monde(), ecouteurs = new Map(), attributs = new Map(), bouton = { disabled: true };
  m.lecture(async () => premiereReponse());
  const zone = { innerHTML: '', contains: () => true, setAttribute: (k, v) => attributs.set(k, v), getAttribute: (k) => attributs.get(k), addEventListener: (e, f) => ecouteurs.set(e, f), querySelector: () => bouton };
  const suivi = monterAccompagnement({ zone, auth: m.auth, appeler: m.appeler, ouvrirConversation: () => {} });
  await attendre();
  const caseEngagement = { checked: true, matches: () => true };
  ecouteurs.get('change')({ target: caseEngagement }); assert.equal(bouton.disabled, false);
  caseEngagement.checked = false; ecouteurs.get('change')({ target: caseEngagement }); assert.equal(bouton.disabled, true);
  caseEngagement.checked = true; attributs.set('aria-busy', 'true'); ecouteurs.get('change')({ target: caseEngagement }); assert.equal(bouton.disabled, true);
  suivi.detruire();
});

test('les trois réponses sont nécessaires avant validation et le contexte personnel reste facultatif', async () => {
  for (const champ of ['besoins', 'criteres', 'pourquoi_lamia']) {
    const m = monde(); m.lecture(async () => premiereReponse()); await m.suivi.charger();
    await m.suivi.validerQuestionnaire(true, { ...REPONSES, [champ]: ' ' });
    assert.equal(m.appels.length, 1); assert.equal(m.ouvertures.length, 0);
    assert.equal(m.vue().questionnaire.valide, false); assert.equal(m.vue().champErreur, champ);
    assert.equal(m.vue().accompagnement.actif, false);
    assert.match(m.html(), /role="alert"/);
  }
  const m = monde(); m.lecture(async () => premiereReponse()); await m.suivi.charger();
  await m.suivi.validerQuestionnaire(true, { besoins: ' x ', criteres: ' y ', pourquoi_lamia: ' z ', contexte: '', decision: 'accepte', formule: 'prestige' });
  assert.deepEqual(m.appels[1][0], { action: 'annonce_lamia_questionnaire', engagement: true, engagement_version: VERSION,
    questionnaire: { version: VERSION_QUESTIONNAIRE, besoins: 'x', criteres: 'y', pourquoi_lamia: 'z', contexte: '' } });
  assert.equal(m.vue().questionnaire.valide, true); assert.equal(m.vue().accompagnement.actif, false);
  assert.equal(m.vue().accompagnement.decision, 'en_attente'); assert.equal(m.ouvertures.length, 0);
});

test('un ancien accompagnement actif sans questionnaire permet de valider ses réponses sans recréer la demande', async () => {
  const m = monde(), ancien = { ...etat(true, 'a_voir'), demande_version: 0 };
  m.lecture(async () => reponse(ancien, 21, { questionnaireValide: false, engagementConfirme: false }));
  await m.suivi.charger();
  assert.match(m.html(), /Ta demande est conservée\. Complète tes réponses pour préciser ta recherche/);
  assert.match(m.html(), /data-accompagnement-valider/);
  assert.match(m.html(), /data-accompagnement-reponse="besoins"/);
  assert.match(m.html(), /data-accompagnement-engagement/);
  assert.match(m.html(), /href="\/confidences\/#conversation"/);
  assert.match(m.html(), /data-accompagnement-choisir="non"/);
  assert.doesNotMatch(m.html(), /data-accompagnement-voie/);
  await m.suivi.validerQuestionnaire(false, REPONSES);
  assert.equal(m.appels.length, 1);
  m.ecriture(async body => {
    assert.deepEqual(structuredClone(body), { action: 'annonce_lamia_questionnaire', engagement: true, engagement_version: VERSION,
      questionnaire: { version: VERSION_QUESTIONNAIRE, ...REPONSES } });
    return reponse(ancien);
  });
  await m.suivi.validerQuestionnaire(true, REPONSES);
  assert.deepEqual(m.vue().accompagnement, ancien);
  assert.equal(m.vue().questionnaire.valide, true); assert.equal(m.vue().engagement.a_confirmer, false);
  assert.match(m.html(), /Sur la liste d’attente gratuite/);
  assert.match(m.html(), /Ta demande et son suivi sont conservés/);
  assert.match(m.html(), /href="\/confidences\/#conversation"/);
  assert.doesNotMatch(m.html(), /Choisis maintenant comment continuer|data-accompagnement-voie|data-accompagnement-valider/);
  assert.equal(m.appels.length, 2); assert.equal(m.ouvertures.length, 0);
});

test('modifier les réponses d’un accompagnement accepté conserve son admission, sa date et son suivi', async () => {
  const m = monde(), accepte = { ...etat(true, 'en_cours', 'accepte', 'lamia'), demande_version: 7 };
  m.lecture(async () => reponse(accepte)); await m.suivi.charger();
  assert.match(m.html(), /data-accompagnement-modifier/);
  m.suivi.modifierQuestionnaire();
  assert.equal(m.appels.length, 1); assert.equal(m.vue().editionQuestionnaire, true);
  assert.match(m.html(), /data-accompagnement-valider/);
  assert.match(m.html(), /Une relation sérieuse/);
  assert.match(m.html(), /data-accompagnement-engagement checked/);
  const nouvelles = { ...REPONSES, criteres: 'Un critère précisé dans ma recherche' };
  m.ecriture(async body => {
    assert.equal(body.action, 'annonce_lamia_questionnaire');
    assert.equal(Object.hasOwn(body, 'actif'), false); assert.equal(Object.hasOwn(body, 'voie'), false);
    assert.deepEqual(structuredClone(body.questionnaire), { version: VERSION_QUESTIONNAIRE, ...nouvelles });
    const r = reponse(accepte); Object.assign(r.questionnaire, nouvelles); return r;
  });
  await m.suivi.validerQuestionnaire(true, nouvelles);
  assert.deepEqual(m.vue().accompagnement, accepte);
  assert.equal(m.vue().questionnaire.criteres, nouvelles.criteres);
  assert.match(m.html(), /Accompagnement accepté/); assert.match(m.html(), /Recherche prise en compte/);
  assert.match(m.html(), /href="\/confidences\/#conversation"/);
  assert.doesNotMatch(m.html(), /Choisis maintenant comment continuer|data-accompagnement-voie|data-accompagnement-valider/);
  assert.equal(m.appels.length, 2); assert.equal(m.ouvertures.length, 0);
});

test('un dossier refusé ou traité sans questionnaire conserve le suivi et la discussion sans formulaire imposé', async () => {
  for (const ancien of [etat(true, 'traite'), etat(true, 'a_voir', 'refuse', 'lamia')]) {
    const m = monde(); m.lecture(async () => reponse(ancien, 21, { questionnaireValide: false })); await m.suivi.charger();
    assert.match(m.html(), /Demande traitée|Demande d’accompagnement refusée/);
    assert.match(m.html(), /href="\/confidences\/#conversation"/);
    assert.match(m.html(), /data-accompagnement-choisir="non"/);
    assert.match(m.html(), /data-accompagnement-modifier/);
    assert.doesNotMatch(m.html(), /data-accompagnement-reponse|data-accompagnement-valider/);
    assert.equal(m.appels.length, 1); assert.deepEqual(m.vue().accompagnement, ancien);
  }
});

test('une validation qui change l’état de l’ancienne demande est refusée sans faux nouveau suivi', async () => {
  for (const modifier of [
    a => { a.demande_at = '2026-12-26T13:00:00.000Z'; },
    a => { a.demande_version++; },
    a => { a.decision = 'accepte'; a.decision_origine = 'abonnement'; a.decision_at = DATE; },
  ]) {
    const m = monde(), ancien = etat(true, 'a_voir');
    m.lecture(async () => reponse(ancien, 21, { questionnaireValide: false })); await m.suivi.charger();
    m.ecriture(async () => { const r = reponse({ ...ancien }); modifier(r.accompagnement_lamia); return r; });
    await m.suivi.validerQuestionnaire(true, REPONSES);
    assert.equal(m.vue().erreur, true); assert.deepEqual(m.vue().accompagnement, ancien);
    assert.equal(m.vue().questionnaire.valide, false);
    assert.equal(m.vue().questionnaireBrouillon.besoins, REPONSES.besoins);
    assert.equal(m.ouvertures.length, 0);
    assert.doesNotMatch(m.html(), /Ton questionnaire est validé|Accompagnement accepté/);
  }
});

test('la discussion existante reste ouvrable depuis le formulaire legacy sans soumettre des réponses vides', async () => {
  const m = monde(), ancien = etat(true, 'a_voir'), ecouteurs = new Map(), attributs = new Map(), ouvertures = [];
  m.lecture(async () => ({ ...reponse(ancien, 21, { questionnaireValide: false }), conversation: null }));
  m.ecriture(async body => {
    assert.equal(body.action, 'annonce_accompagnement'); assert.equal(body.actif, true);
    assert.equal(Object.hasOwn(body, 'questionnaire'), false);
    return reponse(ancien, 21, { questionnaireValide: false });
  });
  const zone = {
    innerHTML: '', contains: () => true,
    setAttribute: (k, v) => attributs.set(k, v), getAttribute: k => attributs.get(k), addEventListener: (e, f) => ecouteurs.set(e, f),
    querySelector: selecteur => selecteur === '[data-accompagnement-engagement]' ? { checked: false }
      : selecteur.includes('data-accompagnement-reponse') ? { value: '' } : null,
  };
  const suivi = monterAccompagnement({ zone, auth: m.auth, appeler: m.appeler, ouvrirConversation: url => ouvertures.push(url) }); await attendre();
  const bouton = { disabled: false, dataset: { accompagnementChoisir: 'oui' }, hasAttribute: nom => nom === 'data-accompagnement-ouvrir' };
  ecouteurs.get('click')({ target: { closest: () => bouton } }); await attendre();
  assert.deepEqual(ouvertures, ['/confidences/#conversation']);
  assert.equal(m.appels.length, 2); assert.match(zone.innerHTML, /Ta demande est conservée/);
  suivi.detruire();
});

test('le questionnaire validé précède un choix confirmé de liste d’attente gratuite en deux écritures distinctes', async () => {
  const m = monde(); m.lecture(async () => premiereReponse()); await m.suivi.charger();
  assert.match(m.html(), /Valider mon questionnaire/);
  assert.doesNotMatch(m.html(), /data-accompagnement-choisir="oui"/);
  await m.suivi.choisir(true, true);
  assert.equal(m.appels.length, 1); assert.equal(m.ouvertures.length, 0);
  const confirmation = differer(); m.ecriture(() => confirmation.promise);
  const validation = m.suivi.validerQuestionnaire(true, REPONSES); await attendre();
  await m.suivi.validerQuestionnaire(true, REPONSES); await m.suivi.choisir(true, true);
  assert.equal(m.appels.length, 2); assert.equal(m.vue().questionnaire.valide, false);
  assert.doesNotMatch(m.html(), /Ton questionnaire est validé/);
  confirmation.resolve(reponse()); await validation;
  assert.equal(m.vue().questionnaire.valide, true); assert.equal(m.vue().accompagnement.actif, false);
  assert.equal(m.ouvertures.length, 0);
  assert.match(m.html(), /Choisir ma formule/); assert.match(m.html(), /Rejoindre la liste d’attente gratuite/);
  m.ecriture(async () => reponse(etat(true)));
  await m.suivi.choisir(true, false, null, 'attente');
  assert.equal(m.appels[2][0].action, 'annonce_accompagnement'); assert.equal(m.appels[2][0].voie, 'attente');
  assert.equal(m.appels[2][0].actif, true); assert.equal(Object.hasOwn(m.appels[2][0], 'questionnaire'), false);
  assert.equal(m.vue().accompagnement.decision, 'en_attente');
  assert.match(m.html(), /Sur la liste d’attente gratuite/);
  assert.deepEqual(m.ouvertures, ['/confidences/#conversation']);
});

test('une validation non confirmée n’affiche pas les choix et conserve les réponses pour correction', async () => {
  for (const modifier of [
    r => { r.ref = 99; },
    r => { r.questionnaire.valide = false; r.questionnaire.valide_at = null; },
    r => { r.accompagnement_lamia = etat(true); r.conversation = conversation; },
    r => { r.engagement.a_confirmer = true; },
    r => { delete r.questionnaire; },
  ]) {
    const m = monde(); m.lecture(async () => premiereReponse()); await m.suivi.charger();
    m.ecriture(async () => { const r = reponse(); modifier(r); return r; });
    await m.suivi.validerQuestionnaire(true, REPONSES);
    assert.equal(m.vue().questionnaire.valide, false); assert.equal(m.vue().accompagnement.actif, false);
    assert.equal(m.vue().erreur, true); assert.equal(m.ouvertures.length, 0);
    assert.equal(m.vue().questionnaireBrouillon.besoins, REPONSES.besoins);
    assert.doesNotMatch(m.html(), /data-accompagnement-voie/);
  }
});

test('changer de compte ou se déconnecter pendant la validation écarte les réponses privées et les choix tardifs', async () => {
  for (const suivant of [null, membre('compte-b', 'jeton-b')]) {
    const m = monde(); m.lecture(async () => premiereReponse()); await m.suivi.charger();
    const attente = differer(); m.ecriture(() => attente.promise);
    const action = m.suivi.validerQuestionnaire(true, REPONSES); await attendre();
    m.session(suivant, true); const phase = m.vue().phase;
    attente.resolve(reponse()); await action;
    assert.equal(m.vue().phase, phase); assert.equal(m.vue().questionnaire, undefined);
    assert.equal(m.vue().questionnaireBrouillon, undefined); assert.equal(m.ouvertures.length, 0);
    assert.doesNotMatch(m.html(), /Une relation sérieuse|data-accompagnement-voie/);
  }
});

test('une réponse trop longue est refusée avant écriture et reste disponible pour correction', async () => {
  const m = monde(); m.lecture(async () => premiereReponse()); await m.suivi.charger();
  await m.suivi.validerQuestionnaire(true, { ...REPONSES, criteres: 'x'.repeat(2001) });
  assert.equal(m.appels.length, 1); assert.equal(m.ouvertures.length, 0);
  assert.equal(m.vue().champErreur, 'criteres');
  assert.equal(m.vue().questionnaireBrouillon.criteres.length, 2001);
  assert.match(m.html(), /id="accompagnement-criteres"[^>]*aria-invalid="true"/);
  assert.match(m.html(), /role="alert"/);
});

test('une erreur serveur garde les réponses échappées sans afficher un succès ni une acceptation payante', async () => {
  const m = monde(); m.lecture(async () => premiereReponse()); await m.suivi.charger();
  m.ecriture(async () => { throw erreur('abonnement_indisponible'); });
  await m.suivi.validerQuestionnaire(true, { ...REPONSES, pourquoi_lamia: '</textarea><script>prive</script>' });
  assert.equal(m.vue().accompagnement.actif, false);
  assert.equal(m.ouvertures.length, 0);
  assert.match(m.html(), /vérification de ton abonnement est momentanément indisponible/);
  assert.match(m.html(), /&lt;\/textarea&gt;&lt;script&gt;prive&lt;\/script&gt;/);
  assert.doesNotMatch(m.html(), /<script>|Accompagnement accepté|Ta demande est enregistrée/);
});

test('les décisions gratuites et payantes restent celles du serveur, et le refus conserve la discussion', async () => {
  for (const [decision, origine, attendu] of [
    ['en_attente', null, /Sur la liste d’attente gratuite/],
    ['accepte', 'lamia', /Lamia a accepté ta demande/],
    ['accepte', 'abonnement', /Ta demande a été acceptée grâce à ton abonnement/],
    ['refuse', 'lamia', /Demande d’accompagnement refusée/],
  ]) {
    const m = monde();
    const a = etat(true, 'a_voir', decision, origine);
    if (decision === 'refuse') a.motif_refus = '<img src=x onerror=alert(1)>';
    m.lecture(async () => reponse(a)); await m.suivi.charger();
    assert.match(m.html(), attendu); assert.match(m.html(), /href="\/confidences\/#conversation"/);
    assert.match(m.html(), /Revenir au choix libre/);
    assert.doesNotMatch(m.html(), /<img src=x/);
    if (decision === 'refuse') assert.match(m.html(), /&lt;img src=x onerror=alert\(1\)&gt;/);
  }
});

test('les nouveaux états et le questionnaire doivent être confirmés avant toute navigation', async () => {
  for (const modifier of [
    r => { r.accompagnement_lamia.decision = 'pretendu'; },
    r => { r.accompagnement_lamia.demande_version = -1; },
    r => { delete r.questionnaire; },
    r => { r.questionnaire.besoins = 123; },
  ]) {
    const m = monde(); await m.suivi.charger();
    m.ecriture(async () => { const r = reponse(etat(true)); modifier(r); return r; });
    await m.suivi.choisir(true, true);
    assert.equal(m.vue().accompagnement.actif, false); assert.equal(m.vue().erreur, true);
    assert.equal(m.ouvertures.length, 0);
  }
});

test('les vrais champs du questionnaire transmettent seulement leurs valeurs via le bouton de validation', async () => {
  const m = monde(), ecouteurs = new Map(), attributs = new Map();
  m.lecture(async () => premiereReponse());
  const valeurs = { besoins: '  Une relation sérieuse  ', criteres: 'Le respect et un projet commun', pourquoi_lamia: 'Je souhaite un échange humain.', contexte: '' };
  const zone = {
    innerHTML: '', contains: () => true,
    setAttribute: (k, v) => attributs.set(k, v), getAttribute: k => attributs.get(k), addEventListener: (e, f) => ecouteurs.set(e, f),
    querySelector: selecteur => {
      if (selecteur === '[data-accompagnement-engagement]') return { checked: true };
      const champ = selecteur.match(/^\[data-accompagnement-reponse="([a-z_]+)"\]$/)?.[1];
      return champ ? { value: valeurs[champ] } : null;
    },
  };
  const suivi = monterAccompagnement({ zone, auth: m.auth, appeler: m.appeler, ouvrirConversation: () => {} }); await attendre();
  const bouton = { disabled: false, dataset: {}, hasAttribute: nom => nom === 'data-accompagnement-valider' };
  ecouteurs.get('click')({ target: { closest: () => bouton } }); await attendre();
  assert.equal(m.appels[1][0].action, 'annonce_lamia_questionnaire');
  assert.deepEqual(m.appels[1][0].questionnaire, { version: VERSION_QUESTIONNAIRE, besoins: 'Une relation sérieuse', criteres: 'Le respect et un projet commun', pourquoi_lamia: 'Je souhaite un échange humain.', contexte: '' });
  assert.equal(m.ouvertures.length, 0);
  assert.match(zone.innerHTML, /2\. Choisis comment continuer/);
  assert.doesNotMatch(zone.innerHTML, /Ta demande est enregistrée|Échanger avec Lamia/);
  suivi.detruire();
});

test('Actualiser conserve les vrais champs non envoyés, l’engagement coché et les panneaux ouverts', async () => {
  const m = monde(), ecouteurs = new Map(), attributs = new Map();
  m.lecture(async () => premiereReponse());
  const checkbox = { checked: false }, panneau = { open: false }, explication = { open: false };
  const champs = Object.fromEntries(['besoins', 'criteres', 'pourquoi_lamia', 'contexte'].map(champ => [champ, { value: '' }]));
  const zone = {
    innerHTML: '', contains: () => true,
    setAttribute: (k, v) => attributs.set(k, v), getAttribute: k => attributs.get(k), addEventListener: (e, f) => ecouteurs.set(e, f),
    querySelector: selecteur => {
      if (selecteur === '[data-accompagnement-engagement]') return checkbox;
      if (selecteur === '.accompagnement-questionnaire') return panneau;
      if (selecteur === '.accompagnement-explication') return explication;
      return champs[selecteur.match(/^\[data-accompagnement-reponse="([a-z_]+)"\]$/)?.[1]] || null;
    },
  };
  const suivi = monterAccompagnement({ zone, auth: m.auth, appeler: m.appeler, ouvrirConversation: () => {} }); await attendre();
  champs.besoins.value = 'Une réponse non envoyée <privée>';
  checkbox.checked = true; panneau.open = true; explication.open = true;
  const attente = differer(); m.lecture(() => attente.promise);
  const bouton = { disabled: false, hasAttribute: nom => nom === 'data-accompagnement-actualiser' };
  ecouteurs.get('click')({ target: { closest: () => bouton } }); await attendre();
  assert.match(zone.innerHTML, /Une réponse non envoyée &lt;privée&gt;/);
  assert.match(zone.innerHTML, /data-accompagnement-engagement checked disabled/);
  attente.resolve(premiereReponse()); await attendre();
  assert.match(zone.innerHTML, /Une réponse non envoyée &lt;privée&gt;/);
  assert.match(zone.innerHTML, /data-accompagnement-engagement checked>/);
  assert.match(zone.innerHTML, /class="accompagnement-questionnaire" open/);
  assert.match(zone.innerHTML, /class="accompagnement-explication" open/);
  assert.equal(m.appels.every(([body]) => body.action === 'annonce_accompagnement_etat'), true);
  suivi.detruire();
});

test('une panne de lecture conserve le brouillon en mémoire, une déconnexion ou autre compte l’efface', async () => {
  for (const suivant of [null, membre('compte-b', 'jeton-b')]) {
    const m = monde(); m.lecture(async () => premiereReponse()); await m.suivi.charger();
    m.suivi.memoriserSaisie({ reponses: { besoins: 'Réponse privée non envoyée' }, engagementCoche: true, questionnaireOuvert: false, explicationOuverte: true });
    m.lecture(async () => { throw erreur('temporary_failure'); }); await m.suivi.charger();
    assert.equal(m.vue().questionnaireBrouillon.besoins, 'Réponse privée non envoyée');
    assert.equal(m.vue().engagementCoche, true);
    assert.equal(m.vue().questionnaireOuvert, false);
    m.session(suivant, true);
    assert.equal(m.vue().questionnaireBrouillon, undefined);
    assert.equal(m.vue().engagementCoche, undefined);
    assert.doesNotMatch(m.html(), /Réponse privée non envoyée|data-accompagnement-reponse/);
  }
});

test('un nouvel engagement serveur doit être relu après actualisation, tout en gardant les réponses privées', async () => {
  const m = monde(); m.lecture(async () => premiereReponse()); await m.suivi.charger();
  m.suivi.memoriserSaisie({ reponses: { criteres: 'Un critère non envoyé' }, engagementCoche: true });
  m.lecture(async () => {
    const r = premiereReponse(); r.engagement.version_attendue = 'nouvelle-version'; return r;
  });
  await m.suivi.charger();
  assert.equal(m.vue().questionnaireBrouillon.criteres, 'Un critère non envoyé');
  assert.equal(m.vue().engagementCoche, false);
  assert.doesNotMatch(m.html(), /data-accompagnement-engagement checked/);
});
