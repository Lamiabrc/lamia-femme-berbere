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
const etat = (actif = false, statut = actif ? 'a_voir' : null) => ({ actif, demande_at: statut ? '2026-12-19T13:00:00.000Z' : null, statut });
const VERSION = '2026-12-19-serieux-v1';
const TEXTE = 'Je m’engage à une démarche sérieuse, à répondre à Lamia et à échanger respectueusement avec les personnes dont j’accepte la proposition.';
const conversation = { id: '30000000-0000-4000-8000-000000000001', url: '/confidences/#conversation' };
const reponse = (a = etat(), ref = 21) => ({ ok: true, ref, accompagnement_lamia: a,
  engagement: { version_attendue: VERSION, texte: TEXTE, version: a.demande_at ? VERSION : null, accepte_at: a.demande_at, a_confirmer: !a.demande_at }, conversation: a.actif ? conversation : null });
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

test('les quatre suivis actifs affichent les propositions, le retrait et un choix sans abonnement activé', async () => {
  for (const [statut, titre] of [['a_voir', 'Demande reçue'], ['en_cours', 'Lamia consulte ta recherche'], ['propose', 'Des profils t’ont été proposés'], ['traite', 'Demande traitée']]) {
    const m = monde(); m.lecture(async () => reponse(etat(true, statut))); await m.suivi.charger();
    assert.match(m.html(), new RegExp(titre)); assert.match(m.html(), /Voir mes propositions/);
    assert.match(m.html(), /href="\/mon-espace\/#propositions"/); assert.match(m.html(), /Revenir au choix libre/);
    assert.match(m.html(), /Ce choix est gratuit et n’active aucun abonnement/);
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
  assert.deepEqual(m.appels[1][0], { action: 'annonce_accompagnement', actif: true, engagement: true, engagement_version: VERSION });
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
  assert.match(m.html(), /Je veux que Lamia me propose des profils/);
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
  assert.match(zone.innerHTML, /Je veux que Lamia me propose des profils/);
  const attente = differer(); m.ecriture(() => attente.promise);
  const bouton = { disabled: false, dataset: { accompagnementChoisir: 'oui' }, hasAttribute: () => false };
  ecouteurs.get('click')({ target: { closest: () => bouton } }); await attendre();
  assert.equal(attributs.get('aria-busy'), 'true'); assert.doesNotMatch(zone.innerHTML, /Ta demande est enregistrée/);
  attente.resolve(reponse(etat(true))); await attendre();
  assert.equal(attributs.get('aria-busy'), 'false'); assert.match(zone.innerHTML, /Ta demande est enregistrée/);
  suivi.detruire();
});

test('sans engagement explicite : aucune activation ni discussion, et une ancienne demande doit confirmer', async () => {
  const m = monde(); await m.suivi.charger(); await m.suivi.choisir(true);
  assert.equal(m.appels.length, 1); assert.equal(m.ouvertures.length, 0);
  assert.match(m.html(), /Coche ton engagement/);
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

test('un engagement confirmé permet de reprendre seulement l’ouverture de discussion après une panne', async () => {
  const m = monde(); m.lecture(async () => ({ ...reponse(etat(true)), conversation: null }));
  await m.suivi.charger(); assert.match(m.html(), /Ouvrir ma discussion avec Lamia/);
  await m.suivi.choisir(true);
  assert.deepEqual(m.ouvertures, ['/confidences/#conversation']);
});

test('la case débloque le bouton seulement pendant une confirmation explicite, hors requête en cours', async () => {
  const m = monde(), ecouteurs = new Map(), attributs = new Map(), bouton = { disabled: true };
  const zone = { innerHTML: '', contains: () => true, setAttribute: (k, v) => attributs.set(k, v), getAttribute: (k) => attributs.get(k), addEventListener: (e, f) => ecouteurs.set(e, f), querySelector: () => bouton };
  const suivi = monterAccompagnement({ zone, auth: m.auth, appeler: m.appeler, ouvrirConversation: () => {} });
  await attendre();
  const caseEngagement = { checked: true, matches: () => true };
  ecouteurs.get('change')({ target: caseEngagement }); assert.equal(bouton.disabled, false);
  caseEngagement.checked = false; ecouteurs.get('change')({ target: caseEngagement }); assert.equal(bouton.disabled, true);
  caseEngagement.checked = true; attributs.set('aria-busy', 'true'); ecouteurs.get('change')({ target: caseEngagement }); assert.equal(bouton.disabled, true);
  suivi.detruire();
});
