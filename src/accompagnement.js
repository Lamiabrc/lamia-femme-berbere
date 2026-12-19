// Le choix d'être accompagné par Lamia reste une préférence du compte, confirmée par le serveur.
import { api, esc, PUBLIC_KEY } from './confidences-commun.js';
import { createClient } from '/vendor/supabase.mjs';
import { creerLecteurSessionSwipe } from '/swipe-parcours.mjs';

const RETOUR = '/profils-par-lamia/';
const CONNEXION = `/mon-espace/?retour=${encodeURIComponent(RETOUR)}`;
const CONVERSATION = '/confidences/#conversation';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SUIVI = {
  a_voir: ['Demande reçue', 'Lamia doit encore consulter ton profil et tes critères.'],
  en_cours: ['Lamia consulte ta recherche', 'Ton profil et tes critères sont en cours de consultation.'],
  propose: ['Des profils t’ont été proposés', 'Retrouve les propositions dans Mon espace pour les accepter ou les refuser.'],
  traite: ['Demande traitée', 'Lamia a terminé le traitement de cette demande. Retrouve ton suivi dans Mon espace.'],
};

function reponseConfirmee(r) {
  const a = r?.accompagnement_lamia;
  if (r?.ok !== true || !Number.isSafeInteger(Number(r.ref)) || Number(r.ref) <= 0 || !a || typeof a.actif !== 'boolean'
    || (a.statut !== null && !Object.hasOwn(SUIVI, a.statut))
    || (a.demande_at !== null && (typeof a.demande_at !== 'string' || !Number.isFinite(Date.parse(a.demande_at))))) {
    throw Object.assign(new Error('reponse_non_confirmee'), { code: 'reponse_non_confirmee' });
  }
  const e = r.engagement, c = r.conversation;
  if (!e || typeof e.version_attendue !== 'string' || !e.version_attendue || typeof e.texte !== 'string' || !e.texte.trim()
    || typeof e.a_confirmer !== 'boolean' || (e.version !== null && typeof e.version !== 'string')
    || (e.accepte_at !== null && (typeof e.accepte_at !== 'string' || !Number.isFinite(Date.parse(e.accepte_at))))
    || (!e.a_confirmer && (e.version !== e.version_attendue || !e.accepte_at))
    || (c !== null && (!c || !UUID.test(c.id || '') || c.url !== CONVERSATION))) {
    throw Object.assign(new Error('reponse_non_confirmee'), { code: 'reponse_non_confirmee' });
  }
  return { ref: Number(r.ref), accompagnement: { actif: a.actif, demande_at: a.demande_at, statut: a.statut },
    engagement: { version_attendue: e.version_attendue, texte: e.texte, version: e.version, accepte_at: e.accepte_at, a_confirmer: e.a_confirmer },
    conversation: c ? { id: c.id, url: CONVERSATION } : null };
}

// Les dépendances sont injectées pour tester les confirmations et les courses de connexion sans réseau.
export function creerSuiviAccompagnement({ auth, appeler = api, afficher, ouvrirConversation = () => {} }) {
  let compte = null, occupe = false, sequence = 0, termine = false;
  let vue = { phase: 'chargement', ref: null, accompagnement: null, texte: '', erreur: false };
  const session = creerLecteurSessionSwipe(auth, { compte: () => compte });
  const publier = () => { if (!termine) afficher({ ...vue, accompagnement: vue.accompagnement ? { ...vue.accompagnement } : null, occupe }); };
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
    };
    vue = { ...vue, phase: vue.accompagnement ? 'pret' : 'erreur', erreur: true,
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
    const numero = ++sequence; occupe = true;
    vue = { ...vue, texte: 'Ton suivi arrive…', erreur: false }; publier();
    try {
      const r = await demander({ action: 'annonce_accompagnement_etat' }, numero);
      if (numero !== sequence || termine) return;
      vue = { phase: 'pret', ...reponseConfirmee(r), texte: '', erreur: false };
    } catch (err) { if (numero === sequence && !termine) traiterErreur(err); }
    finally { if (numero === sequence && !termine) { occupe = false; publier(); } }
  };
  const choisir = async (actif, engagementAccepte = false) => {
    if (occupe || termine || vue.phase !== 'pret' || typeof actif !== 'boolean') return;
    if (actif === vue.accompagnement?.actif && (!actif || (!vue.engagement?.a_confirmer && vue.conversation))) return;
    if (actif && (!vue.engagement || ((!vue.accompagnement?.actif || vue.engagement.a_confirmer) && engagementAccepte !== true))) {
      vue = { ...vue, erreur: true, texte: 'Coche ton engagement de sérieux pour continuer avec Lamia.' }; publier(); return;
    }
    const numero = ++sequence; occupe = true;
    const version = vue.engagement?.version_attendue;
    let destination = null;
    vue = { ...vue, engagementCoche: engagementAccepte === true, texte: actif ? 'Ouverture de ta discussion avec Lamia…' : 'Enregistrement de ton choix…', erreur: false }; publier();
    try {
      const r = await demander({ action: 'annonce_accompagnement', actif, ...(actif ? { engagement: true, engagement_version: version } : {}) }, numero);
      if (numero !== sequence || termine) return;
      const confirme = reponseConfirmee(r);
      if (confirme.ref !== vue.ref || confirme.accompagnement.actif !== actif || (actif && (!confirme.conversation || confirme.engagement.a_confirmer))) throw new Error('choix_non_confirme');
      vue = { phase: 'pret', ...confirme, erreur: false, texte: actif ? 'Ta demande est enregistrée. Ta discussion privée avec Lamia est ouverte.' : 'Tu as repris le choix libre. Tu peux demander à nouveau l’accompagnement de Lamia quand tu le souhaites.' };
      if (actif) destination = confirme.conversation.url;
    } catch (err) { if (numero === sequence && !termine) traiterErreur(err); }
    finally { if (numero === sequence && !termine) { occupe = false; publier(); } }
    if (destination && numero === sequence && !termine) { try { ouvrirConversation(destination); } catch { /* Le lien de la discussion reste disponible. */ } }
  };
  const abonnement = auth.onAuthStateChange?.((_event, s) => {
    if (termine || !compte || s?.user?.id === compte) return;
    // Aucun appel asynchrone dans ce rappel : le verrou interne d'authentification reste libre.
    invalider(s?.user?.id ? 'compte_change' : 'session_expiree');
  });
  return { charger, choisir, detruire: () => { termine = true; sequence += 1; abonnement?.data?.subscription?.unsubscribe?.(); } };
}

export function htmlAccompagnement(vue) {
  const lienConnexion = `<a class="po-btn" href="${CONNEXION}">Me connecter</a>`;
  const creerProfil = '<a class="po-btn-verre" href="/rencontres/#confier">Créer mon profil gratuit</a>';
  const actualiser = `<button type="button" class="po-btn-verre" data-accompagnement-actualiser${vue.occupe ? ' disabled' : ''}>Actualiser mon suivi</button>`;
  const confirmerEngagement = (libelle) => !vue.engagement ? actualiser : `<div class="accompagnement-accord">
    <label class="accompagnement-engagement"><input type="checkbox" data-accompagnement-engagement${vue.engagementCoche ? ' checked' : ''}${vue.occupe ? ' disabled' : ''}><span>${esc(vue.engagement.texte)}</span></label>
    <p class="accompagnement-note">Tu restes libre de refuser un profil. Réponds simplement à Lamia pour qu’elle puisse adapter sa recherche.</p>
    <p class="po-actions accompagnement-actions"><button type="button" class="po-btn" data-accompagnement-choisir="oui"${vue.occupe || !vue.engagementCoche ? ' disabled' : ''}>${libelle}</button></p></div>`;
  let contenu;
  if (vue.phase === 'chargement') contenu = '<p role="status">Ton suivi arrive…</p>';
  else if (vue.phase === 'connexion') contenu = `<h2>Connecte-toi pour faire ton choix</h2><p>Retrouve ta demande et tes propositions dans ton compte.</p><div class="po-actions">${lienConnexion}${creerProfil}</div>`;
  else if (vue.phase === 'session_expiree') contenu = `<h2>Ta connexion a expiré</h2><p>Reconnecte-toi puis actualise ton suivi pour continuer.</p><div class="po-actions">${lienConnexion}${actualiser}</div>`;
  else if (vue.phase === 'compte_change') contenu = `<h2>Ton compte a changé</h2><p>Recharge cette page pour consulter le choix du compte actuellement connecté.</p><p><a class="po-btn" href="${RETOUR}">Recharger mon suivi</a></p>`;
  else if (vue.phase === 'sans_profil') contenu = `<h2>Crée d’abord ton profil</h2><p>Lamia a besoin de ton profil et de tes critères pour savoir ce que tu recherches.</p><div class="po-actions">${creerProfil}<a class="po-btn-verre" href="/mon-espace/">Mon espace</a></div>`;
  else if (vue.phase === 'erreur') contenu = `<h2>Ton suivi est indisponible</h2>${actualiser}`;
  else if (vue.accompagnement?.actif && vue.engagement?.a_confirmer) {
    contenu = `<h2>Confirme ton engagement avec Lamia</h2><p>Ton choix est déjà enregistré. Confirme ta démarche pour ouvrir ta discussion privée avec Lamia.</p>
      ${confirmerEngagement('Confirmer et échanger avec Lamia')}<p><button type="button" class="po-btn-verre" data-accompagnement-choisir="non"${vue.occupe ? ' disabled' : ''}>Revenir au choix libre</button></p>${actualiser}`;
  }
  else if (vue.accompagnement?.actif) {
    const a = vue.accompagnement, suivi = SUIVI[a.statut] || ['Demande enregistrée', 'Retrouve le suivi de ta recherche ici et tes propositions dans Mon espace.'];
    const date = a.demande_at ? new Date(a.demande_at).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', year: 'numeric' }) : '';
    contenu = `<div class="accompagnement-etat is-actif"><h2>${suivi[0]}</h2><p>${suivi[1]}</p>${date ? `<p class="accompagnement-date">Demande du ${esc(date)}</p>` : ''}</div>
      <div class="po-actions accompagnement-actions">${vue.conversation ? `<a class="po-btn" href="${CONVERSATION}">Échanger avec Lamia</a>` : `<button type="button" class="po-btn" data-accompagnement-choisir="oui"${vue.occupe ? ' disabled' : ''}>Ouvrir ma discussion avec Lamia</button>`}<a class="po-btn-verre" href="/mon-espace/#propositions">Voir mes propositions</a><button type="button" class="po-btn-verre" data-accompagnement-choisir="non"${vue.occupe ? ' disabled' : ''}>Revenir au choix libre</button></div>
      <p>Tu peux retirer ce choix et demander à nouveau l’accompagnement quand tu le souhaites.</p>${actualiser}`;
  } else contenu = `<h2>Comment veux-tu découvrir les profils ?</h2><p>Tu peux demander à Lamia de consulter ta recherche, ou choisir les profils toi-même. En choisissant Lamia, ta discussion privée avec elle s’ouvre directement.</p>
    ${confirmerEngagement('Je veux que Lamia me propose des profils')}<p><a class="po-btn-verre" href="/rencontres/swipe/">Choisir mes profils moi-même</a></p>${actualiser}`;
  return `<section class="accompagnement-suivi">
    <div class="accompagnement-contenu">${contenu}</div>
    ${vue.texte ? `<p class="form-status${vue.erreur ? ' is-error' : ''}" role="${vue.erreur ? 'alert' : 'status'}">${esc(vue.texte)}</p>` : ''}
    <p class="accompagnement-note">Ce choix est gratuit et n’active aucun abonnement. Lamia étudie ta demande selon les profils disponibles.</p>
    <details class="accompagnement-explication"><summary>Comment ça marche</summary><ol class="accompagnement-etapes"><li><strong>Ton profil et tes critères</strong><p>Tu complètes ton profil et ce que tu recherches.</p></li><li><strong>Ta discussion avec Lamia</strong><p>Tu confirmes ta démarche sérieuse, puis tu échanges directement avec elle pour préparer les propositions.</p></li><li><strong>Tu gardes le choix</strong><p>Tu acceptes ou refuses chaque proposition avant une discussion avec cette personne.</p></li></ol></details>
  </section>`;
}

export function monterAccompagnement({ zone, auth, appeler = api, ouvrirConversation = (url) => window.location.assign(url) }) {
  const suivi = creerSuiviAccompagnement({ auth, appeler, ouvrirConversation, afficher: (vue) => {
    zone.setAttribute('aria-busy', String(vue.occupe)); zone.innerHTML = htmlAccompagnement(vue);
  } });
  zone.addEventListener('click', (e) => {
    const bouton = e.target.closest('[data-accompagnement-choisir], [data-accompagnement-actualiser]');
    if (!bouton || !zone.contains(bouton) || bouton.disabled) return;
    if (bouton.hasAttribute('data-accompagnement-actualiser')) suivi.charger();
    else suivi.choisir(bouton.dataset.accompagnementChoisir === 'oui', zone.querySelector('[data-accompagnement-engagement]')?.checked === true);
  });
  zone.addEventListener('change', (e) => {
    if (!e.target.matches('[data-accompagnement-engagement]')) return;
    const bouton = zone.querySelector('[data-accompagnement-choisir="oui"]');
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
