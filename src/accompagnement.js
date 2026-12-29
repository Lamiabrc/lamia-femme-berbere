// Le choix d'être accompagné par Lamia reste une préférence du compte, confirmée par le serveur.
import { api, esc, PUBLIC_KEY } from './confidences-commun.js';
import { createClient } from '/vendor/supabase.mjs';
import { creerLecteurSessionSwipe } from '/swipe-parcours.mjs';

const RETOUR = '/profils-par-lamia/';
const CONNEXION = `/mon-espace/?retour=${encodeURIComponent(RETOUR)}`;
const CONVERSATION = '/confidences/#conversation';
const FORMULES = '/abonnement/?parcours=lamia#formules';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DECISIONS = ['en_attente', 'accepte', 'refuse'];
const CHAMPS_QUESTIONNAIRE = [
  ['besoins', 'Quels sont tes besoins et tes attentes ?', 'Ce que tu aimerais trouver et ce que tu attends de cet accompagnement.'],
  ['criteres', 'Quels critères comptent pour toi ?', 'Les critères importants pour toi, et ceux sur lesquels tu restes souple.'],
  ['pourquoi_lamia', 'Pourquoi préfères-tu l’aide de Lamia ?', 'Ce qui te donne envie d’être accompagné·e plutôt que de découvrir les profils seul·e.'],
  ['contexte', 'Qu’est-ce qui t’amène à chercher en ligne ?', 'Si tu le souhaites, évoque ce qui t’a semblé difficile dans tes rencontres jusqu’ici. Tu peux laisser cette réponse vide.'],
];
const SUIVI = {
  a_voir: ['Demande reçue', 'Ta demande est enregistrée. Lamia pourra consulter ta recherche pendant ses lives ou selon ses disponibilités.'],
  en_cours: ['Recherche prise en compte', 'Ton questionnaire est enregistré. Lamia pourra consulter ta recherche pendant ses lives ou selon ses disponibilités.'],
  propose: ['Des profils t’ont été proposés', 'Retrouve les propositions dans Mon espace pour les accepter ou les refuser.'],
  traite: ['Demande traitée', 'Lamia a terminé le traitement de cette demande. Retrouve ton suivi dans Mon espace.'],
};

const dateValide = valeur => valeur === null || (typeof valeur === 'string' && Number.isFinite(Date.parse(valeur)));

export function preparerQuestionnaire(reponses, version) {
  if (!reponses || typeof reponses !== 'object' || Array.isArray(reponses) || typeof version !== 'string' || !version) {
    throw Object.assign(new Error('questionnaire_invalide'), { code: 'questionnaire_invalide' });
  }
  const questionnaire = { version };
  for (const [champ] of CHAMPS_QUESTIONNAIRE) {
    const valeur = reponses[champ] ?? '';
    if (typeof valeur !== 'string' || valeur.trim().length > 2000) {
      throw Object.assign(new Error('questionnaire_invalide'), { code: 'questionnaire_invalide', champ });
    }
    questionnaire[champ] = valeur.trim();
  }
  for (const champ of ['besoins', 'criteres', 'pourquoi_lamia']) if (!questionnaire[champ]) throw Object.assign(new Error('questionnaire_requis'), { code: 'questionnaire_requis', champ });
  return questionnaire;
}

function reponseConfirmee(r) {
  const a = r?.accompagnement_lamia;
  if (r?.ok !== true || !Number.isSafeInteger(Number(r.ref)) || Number(r.ref) <= 0 || !a || typeof a.actif !== 'boolean'
    || (a.statut !== null && !Object.hasOwn(SUIVI, a.statut))
    || !dateValide(a.demande_at) || !DECISIONS.includes(a.decision)
    || ![null, 'lamia', 'abonnement'].includes(a.decision_origine)
    || !Number.isSafeInteger(a.demande_version) || a.demande_version < 0 || !dateValide(a.decision_at)
    || (a.motif_refus !== null && (typeof a.motif_refus !== 'string' || a.motif_refus.length > 2000))) {
    throw Object.assign(new Error('reponse_non_confirmee'), { code: 'reponse_non_confirmee' });
  }
  const e = r.engagement, c = r.conversation, q = r.questionnaire;
  if (!e || typeof e.version_attendue !== 'string' || !e.version_attendue || typeof e.texte !== 'string' || !e.texte.trim()
    || typeof e.a_confirmer !== 'boolean' || (e.version !== null && typeof e.version !== 'string')
    || (e.accepte_at !== null && (typeof e.accepte_at !== 'string' || !Number.isFinite(Date.parse(e.accepte_at))))
    || (!e.a_confirmer && (e.version !== e.version_attendue || !e.accepte_at))
    || (c !== null && (!c || !UUID.test(c.id || '') || c.url !== CONVERSATION))
    || !q || typeof q.version_attendue !== 'string' || !q.version_attendue
    || (q.version !== null && typeof q.version !== 'string')
    || typeof q.valide !== 'boolean' || !dateValide(q.valide_at)
    || (q.valide && (!q.valide_at || ['besoins', 'criteres', 'pourquoi_lamia'].some(k => typeof q[k] !== 'string' || !q[k].trim())))
    || !r.offre || typeof r.offre.accompagnement_auto !== 'boolean' || ![null, 'attente', 'formule'].includes(r.choix)
    || CHAMPS_QUESTIONNAIRE.some(([champ]) => typeof q[champ] !== 'string' || q[champ].length > 2000)) {
    throw Object.assign(new Error('reponse_non_confirmee'), { code: 'reponse_non_confirmee' });
  }
  return { ref: Number(r.ref), accompagnement: { actif: a.actif, demande_at: a.demande_at, statut: a.statut,
    decision: a.decision, decision_origine: a.decision_origine, demande_version: a.demande_version, decision_at: a.decision_at, motif_refus: a.motif_refus },
    engagement: { version_attendue: e.version_attendue, texte: e.texte, version: e.version, accepte_at: e.accepte_at, a_confirmer: e.a_confirmer },
    questionnaire: { version_attendue: q.version_attendue, version: q.version, valide: q.valide, valide_at: q.valide_at, ...Object.fromEntries(CHAMPS_QUESTIONNAIRE.map(([champ]) => [champ, q[champ]])) },
    offre: { accompagnement_auto: r.offre.accompagnement_auto }, choix: r.choix,
    conversation: c ? { id: c.id, url: CONVERSATION } : null };
}

// Les dépendances sont injectées pour tester les confirmations et les courses de connexion sans réseau.
export function creerSuiviAccompagnement({ auth, appeler = api, afficher, ouvrirConversation = () => {} }) {
  let compte = null, occupe = false, sequence = 0, termine = false;
  let vue = { phase: 'chargement', ref: null, accompagnement: null, texte: '', erreur: false };
  const session = creerLecteurSessionSwipe(auth, { compte: () => compte });
  const publier = () => { if (!termine) afficher({ ...vue, accompagnement: vue.accompagnement ? { ...vue.accompagnement } : null, occupe }); };
  const saisieCourante = () => Object.fromEntries(['questionnaireBrouillon', 'engagementCoche', 'questionnaireOuvert', 'explicationOuverte', 'editionQuestionnaire'].filter(champ => Object.hasOwn(vue, champ)).map(champ => [champ, vue[champ]]));
  const memoriserSaisie = ({ reponses, engagementCoche, questionnaireOuvert, explicationOuverte } = {}) => {
    if (termine || occupe || vue.phase !== 'pret') return;
    const saisie = {};
    if (reponses && typeof reponses === 'object') saisie.questionnaireBrouillon = Object.fromEntries(CHAMPS_QUESTIONNAIRE.map(([champ]) => [champ, typeof reponses[champ] === 'string' ? reponses[champ] : '']));
    for (const [champ, valeur] of Object.entries({ engagementCoche, questionnaireOuvert, explicationOuverte })) if (typeof valeur === 'boolean') saisie[champ] = valeur;
    vue = { ...vue, ...saisie };
  };
  const invalider = (phase) => {
    sequence += 1; occupe = false;
    vue = { phase, ref: null, accompagnement: null, texte: '', erreur: false }; publier();
  };
  const traiterErreur = (err) => {
    if (err.code === 'login_required') { invalider(compte ? 'session_expiree' : 'connexion'); return; }
    if (err.code === 'session_changee') { invalider('compte_change'); return; }
    if (err.code === 'pas_de_profil') { invalider('sans_profil'); return; }
    const textes = {
      preference_concurrente: 'Ton choix a changé ailleurs. Actualise ton suivi avant de réessayer.',
      profil_indisponible: 'Ton profil ne peut pas recevoir cette demande pour le moment. Consulte ton profil dans Mon espace.',
      mineur: 'Cette demande est réservée aux personnes majeures. Vérifie ta date de naissance dans Mon espace.',
      engagement_requis: 'Confirme ton engagement de sérieux avant de continuer avec Lamia.',
      email_non_confirme: 'Confirme ton adresse email pour ouvrir ta discussion privée avec Lamia.',
      questionnaire_invalide: 'Le questionnaire n’a pas pu être enregistré. Vérifie tes réponses : 2 000 caractères maximum chacune.',
      questionnaire_requis: 'Complète tes besoins, tes critères et la raison de demander l’aide de Lamia, puis valide ton questionnaire avant de choisir.',
      profil_a_completer: `Lamia te propose des matchs une fois ton profil complété. Il manque : ${((err.manques || err.data?.manques || []).join(', ')) || 'quelques informations'}. Touche « Compléter mon profil » dans Mon espace.`,
      voie_requise: 'Choisis une formule ou la liste d’attente gratuite pour continuer.',
      abonnement_indisponible: 'La vérification de ton abonnement est momentanément indisponible. Ta demande n’est pas encore confirmée. Réessaie dans un instant.',
    };
    vue = { ...vue, phase: vue.accompagnement ? 'pret' : 'erreur', erreur: true,
      champErreur: CHAMPS_QUESTIONNAIRE.some(([champ]) => champ === (err.champ || err.data?.champ)) ? err.champ || err.data.champ : null,
      texte: textes[err.code] || 'La confirmation du serveur n’a pas pu être obtenue. Actualise ton suivi ou réessaie dans un instant.' };
  };
  const demander = async (body, numero) => {
    const s = await session();
    if (numero !== sequence || termine) return null;
    compte ||= s.user.id;
    const r = await appeler(body, s.access_token);
    // Une déconnexion ou un changement de compte pendant la requête invalide son résultat.
    await session();
    return numero === sequence && !termine ? r : null;
  };
  const charger = async () => {
    if (occupe || termine) return;
    const saisie = saisieCourante(), engagementVersion = vue.engagement?.version_attendue;
    const numero = ++sequence; occupe = true;
    vue = { ...vue, texte: 'Ton suivi arrive…', erreur: false }; publier();
    try {
      const r = await demander({ action: 'annonce_accompagnement_etat' }, numero);
      if (numero !== sequence || termine) return;
      const confirme = reponseConfirmee(r);
      if (engagementVersion && engagementVersion !== confirme.engagement.version_attendue) saisie.engagementCoche = false;
      vue = { phase: 'pret', ...confirme, ...saisie, texte: '', erreur: false };
    } catch (err) { if (numero === sequence && !termine) traiterErreur(err); }
    finally { if (numero === sequence && !termine) { occupe = false; publier(); } }
  };
  const validerQuestionnaire = async (engagementAccepte, reponses) => {
    if (occupe || termine || vue.phase !== 'pret') return;
    vue = { ...vue, questionnaireBrouillon: reponses, engagementCoche: engagementAccepte === true };
    if (!engagementAccepte) { traiterErreur({ code:'engagement_requis' }); publier(); return; }
    let questionnaire;
    try { questionnaire = preparerQuestionnaire(reponses, vue.questionnaire?.version_attendue); }
    catch (err) { traiterErreur(err); publier(); return; }
    const numero = ++sequence; occupe = true;
    vue = { ...vue, texte:'Validation de ton questionnaire…', erreur:false, champErreur:null }; publier();
    try {
      const r = await demander({ action:'annonce_lamia_questionnaire', questionnaire, engagement:true, engagement_version:vue.engagement.version_attendue }, numero);
      if (numero !== sequence || termine) return;
      const confirme = reponseConfirmee(r);
      if (confirme.ref !== vue.ref || !confirme.questionnaire.valide || confirme.engagement.a_confirmer || Object.entries(vue.accompagnement).some(([champ, valeur]) => confirme.accompagnement[champ] !== valeur)) throw new Error('questionnaire_non_confirme');
      vue = { phase:'pret', ...confirme, texte:confirme.accompagnement.actif ? 'Ton questionnaire est validé. Ta demande et son suivi sont conservés.' : 'Ton questionnaire est validé. Choisis maintenant comment continuer.', erreur:false };
    } catch (err) { if (numero === sequence && !termine) traiterErreur(err); }
    finally { if (numero === sequence && !termine) { occupe=false; publier(); } }
  };
  const modifierQuestionnaire = () => { if (!occupe && vue.phase === 'pret') { vue={...vue,editionQuestionnaire:true,questionnaireBrouillon:vue.questionnaire,engagementCoche:!vue.engagement?.a_confirmer};publier(); } };
  const choisir = async (actif, engagementAccepte = false, reponses = null, voie = 'attente') => {
    if (occupe || termine || vue.phase !== 'pret' || typeof actif !== 'boolean') return;
    if (actif) vue = { ...vue, engagementCoche: engagementAccepte === true };
    if (actif && reponses && typeof reponses === 'object') {
      vue = { ...vue, questionnaireBrouillon: Object.fromEntries(CHAMPS_QUESTIONNAIRE.map(([champ]) => [champ, typeof reponses[champ] === 'string' ? reponses[champ] : ''])) };
    }
    if (actif === vue.accompagnement?.actif && (!actif || (!vue.engagement?.a_confirmer && vue.conversation))) return;
    if (actif && !vue.accompagnement?.actif && !vue.questionnaire?.valide) { traiterErreur({code:'questionnaire_requis'});publier();return; }
    if (actif && (!vue.engagement || (vue.engagement.a_confirmer && engagementAccepte !== true))) {
      vue = { ...vue, erreur: true, texte: 'Coche ton engagement de sérieux pour continuer avec Lamia.' }; publier(); return;
    }
    let questionnaire = null;
    try { if (actif && reponses != null) questionnaire = preparerQuestionnaire(reponses, vue.questionnaire?.version_attendue); }
    catch (err) { traiterErreur(err); publier(); return; }
    const numero = ++sequence; occupe = true;
    const version = vue.engagement?.version_attendue;
    let destination = null;
    vue = { ...vue, questionnaireBrouillon: questionnaire, engagementCoche: engagementAccepte === true, champErreur: null, texte: 'Enregistrement de ton choix…', erreur: false }; publier();
    try {
      const r = await demander({ action: 'annonce_accompagnement', actif, ...(actif ? { voie, engagement: true, engagement_version: version, ...(questionnaire ? { questionnaire } : {}) } : {}) }, numero);
      if (numero !== sequence || termine) return;
      const confirme = reponseConfirmee(r);
      const versFormules = actif && voie === 'formule' && !confirme.accompagnement.actif && confirme.choix === 'formule' && confirme.questionnaire.valide && !confirme.engagement.a_confirmer;
      if (confirme.ref !== vue.ref || (!versFormules && (confirme.accompagnement.actif !== actif || (actif && (!confirme.conversation || confirme.engagement.a_confirmer))))) throw new Error('choix_non_confirme');
      vue = { phase: 'pret', ...confirme, erreur: false, texte: versFormules ? 'Ton questionnaire est sauvegardé. Choisis ta formule pour continuer.' : actif ? 'Ta demande est enregistrée. Ta discussion privée avec Lamia est ouverte.' : 'Tu as repris le choix libre. Ton profil reste dans le matching automatique s’il est publié et disponible.' };
      if (actif) destination = versFormules ? FORMULES : confirme.conversation.url;
    } catch (err) { if (numero === sequence && !termine) traiterErreur(err); }
    finally { if (numero === sequence && !termine) { occupe = false; publier(); } }
    if (destination && numero === sequence && !termine) { try { ouvrirConversation(destination); } catch { /* Le lien de la discussion reste disponible. */ } }
  };
  const abonnement = auth.onAuthStateChange?.((_event, s) => {
    if (termine || !compte || s?.user?.id === compte) return;
    // Aucun appel asynchrone dans ce rappel : le verrou interne d'authentification reste libre.
    invalider(s?.user?.id ? 'compte_change' : 'session_expiree');
  });
  return { charger, choisir, validerQuestionnaire, modifierQuestionnaire, memoriserSaisie, detruire: () => { termine = true; sequence += 1; abonnement?.data?.subscription?.unsubscribe?.(); } };
}

export function htmlAccompagnement(vue) {
  const lienConnexion = `<a class="po-btn" href="${CONNEXION}">Me connecter</a>`;
  const creerProfil = '<a class="po-btn-verre" href="/rencontres/#confier">Créer mon profil gratuit</a>';
  const actualiser = `<button type="button" class="po-btn-verre" data-accompagnement-actualiser${vue.occupe ? ' disabled' : ''}>Actualiser mon suivi</button>`;
  const discussion = () => vue.conversation ? `<a class="po-btn" href="${CONVERSATION}">Échanger avec Lamia</a>` : `<button type="button" class="po-btn" data-accompagnement-choisir="oui" data-accompagnement-ouvrir${vue.occupe ? ' disabled' : ''}>Ouvrir ma discussion avec Lamia</button>`;
  const retrait = `<button type="button" class="po-btn-verre" data-accompagnement-choisir="non"${vue.occupe ? ' disabled' : ''}>Revenir au choix libre</button>`;
  const modifier = `<button type="button" class="po-btn-verre" data-accompagnement-modifier${vue.occupe ? ' disabled' : ''}>Modifier mes réponses</button>`;
  const options = () => `<div class="accompagnement-choix">
    <article><h3>${vue.offre?.accompagnement_auto ? 'Ta formule est déjà active' : 'Passion ou Prestige'}</h3><p>${vue.offre?.accompagnement_auto ? 'Tu bénéficies déjà de l’acceptation directe de ton accompagnement par Lamia.' : 'Acceptation directe de l’accompagnement avec une formule active et confirmée par TAYRI. Tarifs et prestations avant paiement.'}</p><button type="button" class="po-btn" data-accompagnement-voie="formule"${vue.occupe ? ' disabled' : ''}>${vue.offre?.accompagnement_auto ? 'Activer l’accompagnement avec ma formule' : 'Choisir ma formule'}</button></article>
    ${vue.offre?.accompagnement_auto ? '' : `<article><h3>Gratuit · liste d’attente</h3><p>Lamia étudiera ta demande selon ses disponibilités et pourra accepter ou refuser l’accompagnement.</p><button type="button" class="po-btn-verre" data-accompagnement-voie="attente"${vue.occupe ? ' disabled' : ''}>Rejoindre la liste d’attente gratuite</button></article>`}
  </div>`;
  const questionnaire = () => {
    const reponses = vue.questionnaireBrouillon || vue.questionnaire || {};
    return `<details class="accompagnement-questionnaire" open><summary>Ton questionnaire</summary>
      <p class="accompagnement-note">Trois réponses sont nécessaires : tes attentes, tes critères et la raison de demander l’aide de Lamia. Le contexte personnel reste facultatif.</p>
      <p class="accompagnement-note">Partage seulement ce qui te semble utile, sans détailler ta santé, ta vie intime ni transmettre de pièce d’identité.</p>
      ${CHAMPS_QUESTIONNAIRE.map(([champ, libelle, aide]) => `<p><label for="accompagnement-${champ}">${libelle} <span class="accompagnement-note">${champ === 'contexte' ? '(facultatif)' : '(nécessaire)'}</span></label><textarea id="accompagnement-${champ}" name="${champ}" data-accompagnement-reponse="${champ}" rows="3" maxlength="2000"${champ !== 'contexte' ? ' required' : ''} aria-describedby="accompagnement-${champ}-aide${vue.champErreur === champ ? ' accompagnement-erreur' : ''}"${vue.champErreur === champ ? ' aria-invalid="true"' : ''}${vue.occupe ? ' disabled' : ''}>${esc(reponses[champ] || '')}</textarea><span class="accompagnement-note" id="accompagnement-${champ}-aide">${aide} 2 000 caractères maximum.</span></p>`).join('')}
    </details>`;
  };
  const confirmerEngagement = (libelle, valider = false) => !vue.engagement ? actualiser : `<div class="accompagnement-accord">
    ${valider ? questionnaire() : ''}
    <label class="accompagnement-engagement"><input type="checkbox" data-accompagnement-engagement${vue.engagementCoche ? ' checked' : ''}${vue.occupe ? ' disabled' : ''}><span>${esc(vue.engagement.texte)}</span></label>
    <p class="accompagnement-note">Tu restes libre de refuser un profil. Réponds simplement à Lamia pour qu’elle puisse mieux comprendre ta recherche.</p>
    <p class="po-actions accompagnement-actions"><button type="button" class="po-btn" ${valider ? 'data-accompagnement-valider' : 'data-accompagnement-choisir="oui"'}${vue.occupe || !vue.engagementCoche ? ' disabled' : ''}>${libelle}</button></p></div>`;
  let contenu;
  if (vue.phase === 'chargement') contenu = '<p role="status">Ton suivi arrive…</p>';
  else if (vue.phase === 'connexion') contenu = `<h2>Connecte-toi pour faire ton choix</h2><p>Utilise ton compte TAYRI pour retrouver ton profil, valider ton questionnaire et suivre ta demande.</p><div class="po-actions">${lienConnexion}</div>`;
  else if (vue.phase === 'session_expiree') contenu = `<h2>Ta connexion a expiré</h2><p>Reconnecte-toi puis actualise ton suivi pour continuer.</p><div class="po-actions">${lienConnexion}${actualiser}</div>`;
  else if (vue.phase === 'compte_change') contenu = `<h2>Ton compte a changé</h2><p>Recharge cette page pour consulter le choix du compte actuellement connecté.</p><p><a class="po-btn" href="${RETOUR}">Recharger mon suivi</a></p>`;
  else if (vue.phase === 'sans_profil') contenu = `<h2>Crée d’abord ton profil</h2><p>Lamia a besoin de ton profil et de tes critères pour savoir ce que tu recherches.</p><div class="po-actions">${creerProfil}<a class="po-btn-verre" href="/mon-espace/">Mon espace</a></div>`;
  else if (vue.phase === 'erreur') contenu = `<h2>Ton suivi est indisponible</h2>${actualiser}`;
  else if (vue.accompagnement?.actif && (vue.editionQuestionnaire || vue.champErreur || (!vue.questionnaire?.valide && vue.accompagnement.decision !== 'refuse' && vue.accompagnement.statut !== 'traite'))) {
    contenu = `<h2>Précise ta recherche</h2><p>Ta demande est conservée. Complète tes réponses pour préciser ta recherche.</p>
      ${confirmerEngagement('Valider mon questionnaire', true)}<p class="accompagnement-note">Cette mise à jour conserve ta demande et son suivi. Elle ne déclenche aucun achat.</p>
      <div class="po-actions accompagnement-actions">${discussion()}${retrait}</div>${actualiser}`;
  }
  else if (vue.accompagnement?.actif && vue.engagement?.a_confirmer) {
    contenu = `<h2>Confirme ton engagement avec Lamia</h2><p>Ton choix est déjà enregistré. Confirme ta démarche pour ouvrir ta discussion privée avec Lamia.</p>
      ${confirmerEngagement('Confirmer et échanger avec Lamia')}<p>${retrait}${modifier}</p>${actualiser}`;
  }
  else if (vue.accompagnement?.actif) {
    const a = vue.accompagnement;
    const decision = a.decision === 'accepte'
      ? ['Accompagnement accepté', a.decision_origine === 'abonnement' ? 'Ta demande a été acceptée grâce à ton abonnement.' : 'Lamia a accepté ta demande d’accompagnement.']
      : a.decision === 'refuse'
        ? ['Demande d’accompagnement refusée', 'Lamia n’a pas accepté cet accompagnement. Ta discussion reste accessible pour échanger avec elle, et tu peux découvrir les profils toi-même.']
        : ['Sur la liste d’attente gratuite', 'Ta demande est enregistrée. Lamia pourra accepter ou refuser l’accompagnement après lecture de ton questionnaire et vos échanges, selon ses disponibilités.'];
    const suivi = a.decision === 'accepte' && a.statut !== 'a_voir' ? SUIVI[a.statut] : null;
    const date = a.demande_at ? new Date(a.demande_at).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', year: 'numeric' }) : '';
    contenu = `<div class="accompagnement-etat is-actif"><h2>${decision[0]}</h2><p>${decision[1]}</p>${a.decision === 'refuse' && a.motif_refus ? `<p>${esc(a.motif_refus)}</p>` : ''}${suivi ? `<h3>${suivi[0]}</h3><p>${suivi[1]}</p>` : ''}${date ? `<p class="accompagnement-date">Demande du ${esc(date)}</p>` : ''}</div>
      <div class="po-actions accompagnement-actions">${discussion()}<a class="po-btn-verre" href="/mon-espace/#propositions">Voir mes propositions</a>${retrait}${modifier}</div>
      ${a.decision !== 'accepte' ? `<p><a class="po-btn-verre" href="${FORMULES}">Choisir Passion ou Prestige pour l’acceptation directe</a></p>` : ''}
      <p>Tu peux retirer ce choix et demander à nouveau l’accompagnement quand tu le souhaites. Tu restes libre de refuser chaque profil proposé.</p>${actualiser}`;
  } else if (vue.questionnaire?.valide && !vue.editionQuestionnaire && !vue.champErreur) contenu = `<h2>2. Choisis comment continuer</h2><p>Ton questionnaire est validé. ${vue.choix === 'formule' ? 'Ta demande attend l’activation d’une formule ; elle n’a pas été ajoutée à la liste d’attente gratuite.' : 'Choisis une formule ou la liste d’attente gratuite.'}</p>${options()}<p><button type="button" class="po-btn-verre" data-accompagnement-modifier${vue.occupe ? ' disabled' : ''}>Modifier mes réponses</button></p>${actualiser}`;
  else contenu = `<h2>1. Précise ta recherche</h2><p>Valide d’abord ton questionnaire. Tu pourras ensuite choisir une formule avec acceptation directe de l’accompagnement ou rejoindre gratuitement la liste d’attente.</p>${confirmerEngagement('Valider mon questionnaire', true)}${actualiser}`;
  return `<section class="accompagnement-suivi">
    <div class="accompagnement-contenu">${contenu.replace('<h2>', '<h2 tabindex="-1">')}</div>
    ${vue.texte ? `<p id="accompagnement-erreur" class="form-status${vue.erreur ? ' is-error' : ''}" role="${vue.erreur ? 'alert' : 'status'}">${esc(vue.texte)}</p>` : ''}
    <p class="accompagnement-matching"><strong>Le matching automatique continue, même en gratuit.</strong> Ton profil reste pris en compte s’il est publié et disponible, selon tes critères et ceux des autres membres. Tu peux aussi <a href="/rencontres/swipe/">découvrir les profils toi-même</a>.</p>
    <p class="accompagnement-note">Lamia répond et propose des profils pendant ses lives ou selon ses disponibilités et les profils disponibles, sans rendez-vous individuel. Aucun délai ni nombre de propositions n’est promis. Aucune rencontre ni aucun résultat amoureux n’est garanti.</p>
    <details class="accompagnement-explication"${vue.explicationOuverte ? ' open' : ''}><summary>Comment ça marche</summary><ol class="accompagnement-etapes"><li><strong>Ton questionnaire</strong><p>Tu valides tes attentes et tes critères avant de choisir.</p></li><li><strong>Ta formule ou la liste d’attente</strong><p>Une formule Passion ou Prestige active donne l’acceptation directe de l’accompagnement. En gratuit, Lamia décide selon ton questionnaire et vos échanges.</p></li><li><strong>Tu gardes le choix</strong><p>Tu acceptes ou refuses chaque proposition avant une discussion avec cette personne.</p></li></ol></details>
  </section>`;
}

export function monterAccompagnement({ zone, auth, appeler = api, ouvrirConversation = (url) => window.location.assign(url) }) {
  const suivi = creerSuiviAccompagnement({ auth, appeler, ouvrirConversation, afficher: (vue) => {
    zone.setAttribute('aria-busy', String(vue.occupe)); zone.innerHTML = htmlAccompagnement(vue);
  } });
  const pointerEtape = () => {
    const cible = zone.querySelector('[aria-invalid="true"]') || zone.querySelector('.accompagnement-contenu h2');
    cible?.focus?.({ preventScroll:true });
    cible?.scrollIntoView?.({ block:'start', behavior:'auto' });
  };
  zone.addEventListener('click', (e) => {
    const bouton = e.target.closest('[data-accompagnement-choisir], [data-accompagnement-actualiser], [data-accompagnement-valider], [data-accompagnement-voie], [data-accompagnement-modifier]');
    if (!bouton || !zone.contains(bouton) || bouton.disabled) return;
    const premierChamp = zone.querySelector('[data-accompagnement-reponse="besoins"]');
    suivi.memoriserSaisie({
      ...(premierChamp ? { reponses: Object.fromEntries(CHAMPS_QUESTIONNAIRE.map(([champ]) => [champ, zone.querySelector(`[data-accompagnement-reponse="${champ}"]`)?.value ?? ''])) } : {}),
      engagementCoche: zone.querySelector('[data-accompagnement-engagement]')?.checked,
      questionnaireOuvert: zone.querySelector('.accompagnement-questionnaire')?.open,
      explicationOuverte: zone.querySelector('.accompagnement-explication')?.open,
    });
    const reponses = premierChamp ? Object.fromEntries(CHAMPS_QUESTIONNAIRE.map(([champ]) => [champ, zone.querySelector(`[data-accompagnement-reponse="${champ}"]`)?.value ?? ''])) : null;
    if (bouton.hasAttribute('data-accompagnement-actualiser')) suivi.charger();
    else if (bouton.hasAttribute('data-accompagnement-modifier')) { suivi.modifierQuestionnaire(); pointerEtape(); }
    else if (bouton.hasAttribute('data-accompagnement-valider')) suivi.validerQuestionnaire(zone.querySelector('[data-accompagnement-engagement]')?.checked === true, reponses).then(pointerEtape);
    else if (bouton.dataset.accompagnementVoie) suivi.choisir(true, false, null, bouton.dataset.accompagnementVoie);
    else {
      const actif = bouton.dataset.accompagnementChoisir === 'oui';
      suivi.choisir(actif, zone.querySelector('[data-accompagnement-engagement]')?.checked === true, bouton.hasAttribute('data-accompagnement-ouvrir') ? null : reponses)
        .then(() => zone.querySelector('[aria-invalid="true"]')?.focus?.());
    }
  });
  zone.addEventListener('change', (e) => {
    if (!e.target.matches('[data-accompagnement-engagement]')) return;
    const bouton = zone.querySelector('[data-accompagnement-valider], [data-accompagnement-choisir="oui"]');
    if (bouton) bouton.disabled = !e.target.checked || zone.getAttribute('aria-busy') === 'true';
  });
  suivi.charger();
  return suivi;
}

const zone = typeof document !== 'undefined' && document.querySelector('[data-accompagnement-lamia]');
if (zone) {
  const supabase = createClient('https://tybwvxinigahhntfeeur.supabase.co', PUBLIC_KEY);
  monterAccompagnement({ zone, auth: supabase.auth });
}
