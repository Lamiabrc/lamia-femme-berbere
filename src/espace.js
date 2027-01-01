import { verifierNaissance, dateMajorite } from '/majorite.mjs';
// Mon espace : connexion, mot de passe, soirées réservées, liens d'administration.
import { createClient } from '/vendor/supabase.mjs';
import { creerCompte, api, retourCompte } from './confidences-commun.js';
import { boutonsSociaux, completerPrenom } from './connexion-sociale.mjs';
import { secteurLisible, origineLisible, phrasesDifference, criteresDeQuestion, lib, foiEtVie, badgesProfil, metierEtReligion } from './matching-options.mjs';
import { capaciteMatchs, libelleInteret, titreDiscussion } from './etat-matchs.mjs';
import { etatCoeurEnvoye, rendreCoeurAnime } from './coeurs-envoyes.mjs';
import { MOTS_AMOUR, lireMot } from './mots-amour.mjs';
import { rendreAvisPhotos, stylePhotos } from '/moderation-photos.js';
import { lireCouple, effacerCouple } from './couple-synchronisation.mjs';
import { creerLecturesEspace } from '/espace-lectures.mjs';
import { demanderLieux } from './lieux-obligatoires.mjs';
import { vitrinePrivileges, boutonEssai, brancherEssai } from './privileges.mjs';
import { offresPlay, offresPlayHtml, brancherPlay, restaurerAchatsPlay } from './play-billing.mjs';
const jetonEspace = async () => (await supabase.auth.getSession()).data.session?.access_token;
brancherPlay(jetonEspace);
if (window.LFB_PLAY) restaurerAchatsPlay(jetonEspace);
brancherEssai(async () => (await supabase.auth.getSession()).data.session?.access_token);

// Un petit « ? » à ouvrir au lieu d'un paragraphe d'explication (Lamia, 16 nov. 2026 : « trop de texte »).
const aideQ = (texte) => `<details class="aide-q"><summary aria-label="Comprendre"><span aria-hidden="true">?</span></summary><p>${texte}</p></details>`;

// L'en-tête « Mon espace célibataire » d'après les maquettes de Lamia (17 nov. 2026) : bleu nuit pour un homme, rose pour une femme.
function themeCelib(genre, garder = true) {
  if (!['homme', 'femme'].includes(genre)) return;
  if (garder) try { localStorage.setItem('lfb-mon-genre', genre); } catch { /* */ }
  document.body.classList.toggle('tayri-homme', genre === 'homme'); document.body.classList.toggle('tayri-femme', genre === 'femme');
  if (!document.body.classList.contains('charte-couple')) { document.body.classList.toggle('charte-homme', genre === 'homme'); document.body.classList.toggle('charte-femme', genre !== 'homme'); }
  const h = document.querySelector('[data-tayri-hero]'); if (h) h.src = `/images/celib/hero-${genre}.webp`;
  document.querySelectorAll('[data-tayri-img]').forEach((im) => { im.src = `/images/celib/onglet-${im.dataset.tayriImg}-${genre}.webp`; });
}
{ let g = null; try { g = localStorage.getItem('lfb-mon-genre'); } catch { /* */ } themeCelib(g || 'femme', false); }

const supabase = createClient('https://tybwvxinigahhntfeeur.supabase.co', 'sb_publishable_hhPNMz5NsJJQW5OVEXG19A_ApmOIAzc');
const $ = (s, r = document) => r.querySelector(s);
const titreEspace = $('[data-espace-nom]')?.closest('h1');
const modeleTitreEspace = titreEspace?.innerHTML;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
const compteurMatchs = (m) => {
  const cap = capaciteMatchs(m);
  const plein = cap && m.actifs >= cap && !m.places_en_attente;
  return `<p class="espace-match"><svg class="ico" aria-hidden="true"><use href="/icones.svg#heart"/></svg> Matchs en cours : <strong>${esc(m.actifs)}</strong></p>
    ${cap ? `<p class="espace-capacite">Ta capacité : ${esc(cap)} match${cap > 1 ? 's' : ''} en même temps.</p>` : ''}
    ${m.au_revoir_nombre ? `<p class="espace-capacite">${esc(m.au_revoir_nombre)} échange${m.au_revoir_nombre > 1 ? 's' : ''} d’au revoir, à part de tes matchs en cours.</p>` : ''}
    ${m.en_attente ? `<p class="espace-capacite">${esc(m.en_attente)} intérêt${m.en_attente > 1 ? 's' : ''} réciproque${m.en_attente > 1 ? 's' : ''} en attente de mise en relation.</p>` : ''}
    ${plein ? `<p class="espace-capacite">Tes places sont occupées.${m.formule === 'prestige' ? '' : ' <a class="text-link" href="/abonnement/">Voir les formules</a>'}</p>` : ''}`;
};
const when = (iso) => new Date(iso).toLocaleString(({ en: 'en-GB', ar: 'ar-DZ' }[document.documentElement.lang] || 'fr-FR'), { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
const say = (el, msg, err = false) => { el.textContent = msg; el.classList.toggle('is-error', err); };
let recovering = false;
let creationCompteEnCours = false, redirectionCompteEnCours = false;
let generationRenduEspace = 0;

// Mon espace en mode application : un accueil avec des lignes à toucher, puis un écran par sujet.
// L'écran affiché vient de l'ancre de l'adresse (#discussion, #interets…), donc tous les anciens liens marchent encore.
const VUES = { discussion: 'discussion', 'mon-profil': 'profil', 'a-completer': 'profil', completer: 'profil', modifier: 'profil', sincerite: 'profil', photos: 'profil', 'mes-fiches': 'profil', propositions: 'coeurs', interets: 'coeurs', 'coeurs-envoyes': 'coeurs', coaching: 'coaching', 'speed-dating': 'soirees', salons: 'soirees', demasquage: 'soirees', abonnement: 'abonnement', achats: 'achats', boutiques: 'boutiques', 'mon-compte': 'compte' };
function vueDuHash() {
  let h = '';
  try { h = decodeURIComponent(location.hash.slice(1)); } catch { /* adresse illisible : accueil */ }
  return /^dematcher-/.test(h) ? 'discussion' : (VUES[h] || '');
}
function majVue() {
  const racine = $('.espace');
  if (!racine) return;
  const v = vueDuHash(), avant = racine.dataset.vue || '';
  if (v) racine.dataset.vue = v; else delete racine.dataset.vue;
  const onglet = location.hash === '#coeurs-envoyes' ? 'envoyes' : 'recus';
  racine.dataset.coeursOnglet = onglet;
  const actif = v === 'coeurs' ? 'coeurs' : v === 'discussion' ? 'discussion' : v === 'profil' || v === 'compte' ? 'profil' : '';
  racine.querySelectorAll('[data-nav-celib]').forEach((a) => { if (a.dataset.navCelib === actif) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  racine.querySelectorAll('[data-coeurs-onglet]').forEach((a) => { if (a.dataset.coeursOnglet === onglet) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if (v) racine.querySelectorAll(`details[data-vue-de="${v}"]`).forEach((d) => { d.open = true; });
  if (v && v !== avant) { window.scrollTo(0, 0); setTimeout(() => window.scrollTo(0, 0), 60); }
}
majVue();
addEventListener('hashchange', majVue);
// Arrivée directe sur un écran (lien #interets…) : le navigateur saute parfois à l'ancre ; on reste en haut tant que la personne n'a pas touché la page.
{ const t0 = Date.now(); let touche = false;
  ['pointerdown', 'wheel', 'touchstart', 'keydown'].forEach((e) => addEventListener(e, () => { touche = true; }, { once: true, passive: true }));
  addEventListener('scroll', () => { if (!touche && Date.now() - t0 < 5000 && $('.espace')?.dataset.vue && scrollY > 0) window.scrollTo(0, 0); }, { passive: true }); }

// Pastilles de l'accueil : comptées sur ce qui est déjà affiché plus bas, sans nouvel appel au serveur.
function majPastilles() {
  const compte = (sel) => document.querySelectorAll(sel).length;
  const att = compte('#interets .interet-boutons, #propositions .interet-boutons');
  // Seulement les discussions ouvertes où le dernier message vient de l'autre personne (à lire / à répondre).
  const disc = [...document.querySelectorAll('[data-espace-discussion] .disc.is-ouverte')].filter((d) => {
    const dernier = [...d.querySelectorAll('.disc-msg')].pop();
    return dernier && !dernier.classList.contains('is-moi') && !dernier.classList.contains('is-systeme');
  }).length;
  const pose = (nom, n) => { const b = document.querySelector(`[data-app-badge="${nom}"]`); if (b) { b.textContent = String(n); b.hidden = !n; } };
  pose('coeurs', att);
  pose('discussion', disc);
  const choix = $('[data-app-choix]');
  if (choix) {
    choix.hidden = !att;
    const t = $('[data-app-choix-titre]');
    if (t) t.textContent = att === 1 ? 'Une personne t’a choisi·e' : `${att} personnes t’ont choisi·e`;
  }
}
{
  let minuterie = null;
  const lancer = () => { clearTimeout(minuterie); minuterie = setTimeout(majPastilles, 150); };
  const zone = $('[data-espace-in]');
  if (zone) new MutationObserver(lancer).observe(zone, { childList: true, subtree: true });
}

// render() repasse à chaque événement de connexion (ouverture, retour sur l'onglet, jeton renouvelé) :
// un écouteur ajouté à chaque passage enverrait tout en double ou en triple. Ici, le nouveau remplace l'ancien.
const ecouteurs = new WeakMap();
function ecouter(box, type, fn) {
  const m = ecouteurs.get(box) || {};
  if (m[type]) box.removeEventListener(type, m[type]);
  m[type] = fn;
  ecouteurs.set(box, m);
  box.addEventListener(type, fn);
}
let minuterieDiscussions = null;
// Photos des matchs (Passion, ou achetées), par numéro : affichées aussi en tête de la discussion (17 nov. 2026).
const photosMatch = new Map();

// Choix d'une photo en cours (1er janv. 2027). Sur Android, la galerie ou l'appareil photo passe l'appli en arrière-plan ;
// au retour, Supabase renvoie SIGNED_IN et render() redessinait le profil : les photos choisies disparaissaient avant l'envoi.
// Tant que la personne choisit, prépare ou envoie ses photos, on attend pour redessiner.
let choixPhotoJusqua = 0, renduDiffere = false;
const CHAMP_PHOTO = '[data-ajout-medias], [data-remplacement-fichier]';
const photoEnCours = () => {
  const box = $('[data-espace-profil]');
  if (!box?.querySelector(CHAMP_PHOTO)) return false;
  return Date.now() < choixPhotoJusqua || Boolean(box.querySelector('[data-ajout-medias]:disabled, [data-ajout-liste] li, [data-remplacement-fichier]'));
};
// Jamais la session d'un autre compte : si le compte a changé entre-temps, on s'arrête.
const sessionFraiche = async (ouverte) => { const { data } = await supabase.auth.getSession(); return data?.session?.user?.id === ouverte.user.id ? data.session : null; };
const jetonFrais = (session) => async () => { const s = await sessionFraiche(session); if (!s) throw Object.assign(new Error('login_required'), { code: 'login_required' }); return s.access_token; };
async function profilApresPhoto(session) {
  const s = await sessionFraiche(session);
  if (!s || s.user.id !== compteAffiche) return false;
  renduDiffere = false; choixPhotoJusqua = 0;
  if (synchroniserSessionEspace(s)) render();
  await monProfil(s);
  return lecturesEspace.capturer(s).courante();
}
const reprendreRendu = () => { if (renduDiffere && !photoEnCours()) { renduDiffere = false; render(); } };
document.addEventListener('click', (e) => { if (e.target.matches?.(CHAMP_PHOTO)) choixPhotoJusqua = Date.now() + 10 * 60e3; }, true);
// Après le choix, on laisse le temps de lire un éventuel refus (« format non accepté ») avant de redessiner.
document.addEventListener('change', (e) => { if (e.target.matches?.(CHAMP_PHOTO)) choixPhotoJusqua = Date.now() + 8000; }, true);
document.addEventListener('cancel', (e) => { if (e.target.matches?.(CHAMP_PHOTO)) { choixPhotoJusqua = 0; reprendreRendu(); } }, true);

// Revenir là où on allait après la connexion (ex. l'invitation dans l'espace couple), même après le lien reçu par email.
try { const r = retourCompte(new URLSearchParams(location.search).get('retour')); if (r) localStorage.setItem('lfb-retour', r); } catch { /* */ }
async function render() {
  const demande = ++generationRenduEspace;
  const { data: { session } } = await supabase.auth.getSession();
  if (demande !== generationRenduEspace) return;
  synchroniserSessionEspace(session);
  const couple = lireCouple(session?.user?.id);
  const tete = document.querySelector('.tayri-espace-tete'); if (tete) tete.hidden = Boolean(couple?.duo && session?.user?.app_metadata?.role !== 'admin');
  if (session && !recovering && !creationCompteEnCours && !redirectionCompteEnCours) { try { const r = retourCompte(localStorage.getItem('lfb-retour')); localStorage.removeItem('lfb-retour'); if (r) { redirectionCompteEnCours = true; location.replace(r); return; } } catch { /* */ } }
  $('[data-espace-newpass]').hidden = !recovering;
  $('[data-espace-out]').hidden = !!session || recovering;
  $('[data-espace-in]').hidden = !session || recovering;
  if (!session || recovering) return;
  const u = session.user;
  completerPrenom(supabase, u);
  // Le titre « Bonjour … » est remplacé par la salutation de la discussion (« Azul … ») : le prénom n'y est alors plus.
  // Sans cette précaution, le passage suivant (retour sur l'onglet, jeton renouvelé) plantait ici et plus rien ne se mettait à jour.
  const zoneEmail = $('[data-espace-email]'), zoneNom = $('[data-espace-nom]');
  if (zoneEmail) zoneEmail.textContent = u.email || '';
  if (zoneNom) zoneNom.textContent = u.user_metadata?.first_name || '';
  $('[data-espace-admin]').hidden = u.app_metadata?.role !== 'admin';
  document.body.classList.toggle('espace-est-admin', u.app_metadata?.role === 'admin');
  achats(session);
  const profilPret = monProfil(session, { forcer: false });
  choixOuverture(session);
  mesFiches(session);
  interetsRecus(session, profilPret);
  avisLamia(session);
  propositions(session);
  matchLive(session);
  discussions(session);
  monSpeedDating(session);
  monCoaching(session);
  demasquages(session);
  mesBlocages(session);

  invitationModerateur(session);
}

// Services à l'unité liés au compte (photo mise à part) : un seul chemin de paiement, depuis tous les blocs de Mon espace.
const ERR_SERVICE = { discussion_fermee: 'Cette discussion est fermée.', profil_requis: 'Il faut d’abord un profil validé.', deja_inclus: 'C’est déjà inclus dans ta formule.' };
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-service-acheter]');
  if (!b) return;
  const st = b.parentElement.querySelector('[data-service-statut]');
  const dire = (t) => { if (st) st.textContent = t; };
  if (!confirm(`${b.dataset.serviceNom} : ${b.dataset.servicePrix}.\n\nEn continuant, tu acceptes les conditions de vente (lamia-femme-berbere.com/cgv) et tu demandes que le service commence dès le paiement.`)) return;
  b.disabled = true; dire('Ouverture du paiement…');
  try {
    const { data } = await supabase.auth.getSession();
    const r = await fetch('/api/preorder', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token}` }, body: JSON.stringify({ action: 'abonnement_payer', unite: b.dataset.serviceAcheter, id: b.dataset.serviceCible || undefined, cgv_accepted: true }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.url) { location.href = d.url; return; }
    dire(ERR_SERVICE[d.error] || 'Le paiement n’a pas pu s’ouvrir. Réessaie dans un instant.');
  } catch { dire('Le paiement n’a pas pu s’ouvrir. Réessaie dans un instant.'); }
  b.disabled = false;
});
const boutonService = (unite, nom, prix, libelle, cible = '') => `<p><button class="btn btn-line" type="button" data-service-acheter="${esc(unite)}" data-service-nom="${esc(nom)}" data-service-prix="${esc(prix)}"${cible ? ` data-service-cible="${esc(cible)}"` : ''}>${esc(libelle)}</button> <small data-service-statut role="status"></small></p>`;

// Coaching : réserver sa visio (celle du mois en Prestige, ou une visio achetée), l'annuler, y entrer.
const ERR_COACHING = { service_requis: 'Ce créneau correspond à un autre service.', deja_ce_mois: 'Tu as déjà ta visio pour ce mois-là.', creneau_pris: 'Ce créneau vient d’être pris. Choisis-en un autre.', creneau_passe: 'Ce créneau est trop proche. Choisis-en un autre.', trop_tard: 'Moins de 24 heures avant la visio, elle ne peut plus être annulée. Écris à Lamia si besoin.', trop_tot: 'La visio s’ouvre 10 minutes avant l’heure. Reviens un peu plus tard.', terminee: 'Cette visio est terminée.', paiement_a_regulariser: 'Ton paiement est à régulariser avant de réserver.', video_indisponible: 'La visio ne s’ouvre pas pour le moment. Réessaie dans un instant.', video_not_configured: 'La visio ne s’ouvre pas pour le moment. Écris à Lamia.' };
async function monCoaching(session) {
  const bloc = $('[data-espace-coaching-bloc]'), box = $('[data-espace-coaching]');
  if (!bloc || !box) return;
  const jour = (d) => new Date(d).toLocaleDateString(({ en: 'en-GB', ar: 'ar-DZ' }[document.documentElement.lang] || 'fr-FR'), { weekday: 'long', day: 'numeric', month: 'long' });
  const heure = (d) => new Date(d).toLocaleTimeString(({ en: 'en-GB', ar: 'ar-DZ' }[document.documentElement.lang] || 'fr-FR'), { hour: '2-digit', minute: '2-digit' });
  const peindre = (d, note = '') => {
    // Sans visio incluse ni achetée : l'offre à l'unité, sauf là où le paiement en ligne n'existe pas.
    const offre = d.offre && !window.LFB_PLAY;
    // Sans visio incluse ni achetée, la partie reste cachée : l'offre de coaching est dans les rubriques du haut (« Coaching »).
    bloc.hidden = !d.inclus;
    const intro = bloc.querySelector('[data-coaching-intro]');
    if (intro) intro.textContent = d.prestige ? 'Ton abonnement Prestige comprend encore ta visio de 15 minutes avec Lamia ce mois-ci. Elle n’est jamais enregistrée.' : 'Du temps en visio avec Lamia, pour ton profil, tes rencontres ou ton couple. Jamais enregistré.';
    if (!d.inclus) { box.innerHTML = offre ? '<ul><li>Coaching de 30 minutes et match manuel · 39 €</li><li>Sauver mon couple, 1 heure · 89 €</li></ul><p><a class="btn btn-ink" href="/abonnement/#unites">Choisir</a> <a class="text-link" href="/abonnement/?formule=prestige">Voir Prestige</a></p>' : ''; return; }
    const parJour = new Map();
    for (const c of d.creneaux || []) { const k = jour(c.debut); if (!parJour.has(k)) parJour.set(k, []); parJour.get(k).push(c); }
    box.innerHTML = `${d.prochaine ? `<img class="espace-coaching-img" src="/images/coaching/${({ 30: 'match-manuel', 60: 'couple' })[d.prochaine.duree] || 'prestige'}.webp" alt="" width="720" height="720"><h3><svg class="ico" aria-hidden="true"><use href="/icones.svg#video"/></svg> Ta prochaine visio</h3><p><strong>${esc(jour(d.prochaine.debut))} à ${esc(heure(d.prochaine.debut))}</strong>, ${esc(d.prochaine.nom)} (${esc(d.prochaine.duree)} minutes).</p><p class="po-actions"><button class="btn btn-ink" type="button" data-coaching-entrer="${esc(d.prochaine.id)}">Entrer dans la visio</button>${d.prochaine.annulable ? `<button class="btn btn-line" type="button" data-coaching-annuler="${esc(d.prochaine.id)}">Annuler</button>` : ''}</p><p><small>La visio s’ouvre 10 minutes avant l’heure.${d.prochaine.annulable ? ' Tu peux annuler jusqu’à 24 heures avant.' : ''}</small></p>` : ''}
      ${d.prochaine?.invitation ? `<p>Vous venez à deux ? Envoie ce lien à ton conjoint ou ta conjointe : pas besoin de compte.</p><p><button class="btn btn-line" type="button" data-coaching-inviter="${esc(d.prochaine.invitation)}">Copier le lien pour mon couple</button></p>` : ''}
      ${d.impaye ? '<p>Ton paiement est à régulariser pour réserver ta visio du mois : va dans « Gérer mon abonnement ».</p>' : ''}
      ${d.credits ? `<p><svg class="ico" aria-hidden="true"><use href="/icones.svg#ticket"/></svg> À réserver : <strong>${[['15', 'visio de 15 minutes'], ['30', 'coaching de 30 minutes'], ['60', 'Sauver mon couple']].filter(([n]) => d.restant?.[n]).map(([n, nom]) => `${esc(d.restant[n])} × ${nom}`).join(', ')}</strong>.</p>${d.creneaux?.length ? '' : '<p>Lamia n’a pas de créneau ouvert pour l’instant : reviens bientôt, ou écris-lui.</p>'}` : ''}
      ${parJour.size ? `<h3>${d.prochaine ? 'Réserver une autre visio' : 'Choisir mon créneau'}</h3><p><small>Horaires à l’heure de ton téléphone.</small></p>${[...parJour].map(([k, l]) => `<p class="espace-coaching-jour"><strong>${esc(k)}</strong></p><p class="espace-coaching-heures">${l.map((c) => `<button class="btn btn-line" type="button" data-coaching-reserver="${esc(c.id)}" data-quand="${esc(`${k} à ${heure(c.debut)}, ${c.nom}`)}">${esc(heure(c.debut))}${c.duree === 15 ? '' : ` · ${c.duree === 60 ? 'Couple, 1 h' : '30 min'}`}</button>`).join('')}</p>`).join('')}` : (!d.prochaine && !d.impaye ? '<p>Lamia n’a pas encore ouvert de créneaux. Tu seras prévenu·e dès que c’est le cas.</p>' : '')}
      ${window.LFB_PLAY ? '' : '<p><small>Besoin de plus de temps ? <a class="text-link" href="/abonnement/#unites">Coaching de 30 minutes ou Sauver mon couple</a>.</small></p>'}
      <p class="form-status" role="status" data-coaching-statut>${esc(note)}</p>`;
  };
  const faire = async (corps, ok = '') => {
    const st = box.querySelector('[data-coaching-statut]');
    try { peindre(await appelProfil(corps, session), ok); }
    catch (e) { if (st) st.textContent = ERR_COACHING[e.code] || 'Ça n’a pas fonctionné. Réessaie dans un instant.'; box.querySelectorAll('button').forEach((x) => { x.disabled = false; }); }
  };
  // Une seule fois, même après une reconnexion : le gestionnaire est remplacé, avec la session du moment.
  box.onclick = async (e) => {
      const lien = e.target.closest('[data-coaching-inviter]');
      if (lien) { const st = box.querySelector('[data-coaching-statut]'); try { await navigator.clipboard.writeText(lien.dataset.coachingInviter); st.textContent = 'Lien copié : envoie-le à ton conjoint ou ta conjointe.'; } catch { window.prompt('Copie ce lien :', lien.dataset.coachingInviter); } return; }
      const r = e.target.closest('[data-coaching-reserver]'), a = e.target.closest('[data-coaching-annuler]'), v = e.target.closest('[data-coaching-entrer]');
      if (r) { if (!confirm(`Réserver ta visio du ${r.dataset.quand} ?`)) return; r.disabled = true; await faire({ action: 'annonce_coaching_reserver', id: r.dataset.coachingReserver }, 'C’est réservé. Tu reçois une confirmation par email.'); }
      if (a) { if (!confirm('Annuler ta visio ? Tu pourras choisir un autre créneau.')) return; a.disabled = true; await faire({ action: 'annonce_coaching_annuler', id: a.dataset.coachingAnnuler }, 'Ta visio est annulée.'); }
      if (v) {
        const st = box.querySelector('[data-coaching-statut]'), fen = window.open('', '_blank');
        v.disabled = true; st.textContent = 'Ouverture de la visio…';
        try { const d = await appelProfil({ action: 'annonce_coaching_rejoindre', id: v.dataset.coachingEntrer }, session); const salle = `/salle-coaching/#${encodeURIComponent(d.url)}`; if (fen) fen.location.href = salle; else location.href = salle; st.textContent = ''; }
        catch (err) { fen?.close(); st.textContent = ERR_COACHING[err.code] || 'La visio ne s’ouvre pas pour le moment. Réessaie dans un instant.'; }
        v.disabled = false;
      }
  };
  try { peindre(await appelProfil({ action: 'annonce_coaching' }, session)); } catch { bloc.hidden = true; }
}

// Démasquages : souhaits réciproques du bal, à confirmer.
const ETAT_DEMASQUE = {
  a_repondre: null,
  attente: 'Tu as dit oui. On attend la réponse de l’autre personne.',
  confirme: 'Confirmé des deux côtés : vous êtes mis en relation.',
  pas_cette_fois: 'Pas de démasquage cette fois.',
};
// Bloquer ou signaler un profil depuis Mon espace (demandes reçues, propositions, discussions).
const moderation = (ref) => (ref ? `<p class="profil-moderer"><button type="button" class="link-button" data-moderer-bloquer="${esc(ref)}"><svg class="ico" aria-hidden="true"><use href="/icones.svg#flag"/></svg> Bloquer et signaler</button></p>` : '');
document.addEventListener('click', async (e) => {
  const bouton = e.target.closest('[data-moderer-bloquer]');
  if (!bouton) return;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return;
  const ref = bouton.dataset.modererBloquer;
  const { demanderSignalement } = await import('/assets/signaler.js');
  const sig = await demanderSignalement(`Profil n° ${ref}`, 'Vous ne vous verrez plus. La modération est prévenue.');
  if (!sig) return;
  try {
    await appelProfil({ action: 'annonce_bloquer_signaler', ref, ...sig }, session);
    alert('C’est fait. La modération est prévenue.');
    render();
  } catch { alert('Ça n’a pas abouti. Réessaie dans un instant.'); }
});
// Les profils que j'ai bloqués, avec la possibilité de revenir en arrière.
// Lien d'invitation modérateur : gardé le temps de créer son accès, puis la personne confirme ou refuse.
const JETON_MOD = 'lfb-moderateur';
try { const t = new URLSearchParams(location.search).get('moderateur'); if (t) sessionStorage.setItem(JETON_MOD, t); } catch { /* */ }
const jetonModerateur = () => { try { return sessionStorage.getItem(JETON_MOD); } catch { return new URLSearchParams(location.search).get('moderateur'); } };
{ const avis = document.querySelector('[data-moderateur-avis]'); if (avis && jetonModerateur()) avis.hidden = false; }
async function invitationModerateur(session) {
  const box = document.querySelector('[data-espace-moderateur]');
  const t = jetonModerateur();
  if (!box || !t) return;
  const avis = document.querySelector('[data-moderateur-avis]'); if (avis) avis.hidden = true;
  box.hidden = false;
  try { await appelProfil({ action: 'annonce_moderateur_voir', t }, session); }
  catch { box.innerHTML = '<p>Ce lien n’est plus valable. Écris à Lamia sur TikTok.</p>'; try { sessionStorage.removeItem(JETON_MOD); } catch { /* */ } return; }
  box.innerHTML = `<h3><svg class="ico" aria-hidden="true"><use href="/icones.svg#shield"/></svg> Lamia te propose un compte modérateur</h3><p>Tu as accès aux annonces et la formule Passion incluse, sans rien payer. Confirme-le si tu es d’accord.</p>
    <p><button class="btn btn-ink" type="button" data-mod-oui>Je confirme</button> <button class="link-button" type="button" data-mod-non>Non</button></p><p class="form-status" data-mod-statut role="status"></p>`;
  const repondre = async (oui) => {
    const st = box.querySelector('[data-mod-statut]');
    try {
      await appelProfil({ action: 'annonce_moderateur_accepter', t, oui }, session);
      try { sessionStorage.removeItem(JETON_MOD); } catch { /* */ }
      box.innerHTML = oui ? '<h3><svg class="ico" aria-hidden="true"><use href="/icones.svg#shield"/></svg> C’est confirmé, merci !</h3><p>Ta formule Passion est active.</p><p><a class="btn btn-ink" href="/rencontres/">Voir les annonces</a> <a class="btn btn-line" href="/rencontres/#confier">Créer une annonce</a></p>' : '<p>C’est noté, merci d’avoir répondu.</p>';
    } catch { if (st) st.textContent = 'Ça n’a pas fonctionné. Réessaie, ou écris à Lamia.'; }
  };
  ecouter(box, 'click', (e) => { if (e.target.closest('[data-mod-oui]')) repondre(true); if (e.target.closest('[data-mod-non]')) repondre(false); });
}

// Invitation au bêta-test de l'appli Google Play : seule la personne invitée voit ce bloc.
async function invitationBeta(session) {
  const box = document.querySelector('[data-espace-beta]');
  if (!box) return;
  let d;
  try { d = await appelProfil({ action: 'annonce_beta_moi' }, session); } catch { return; }
  if (!d.beta) return;
  box.hidden = false;
  const montrer = (statut, adresse) => {
    if (statut === 'accepte') { box.innerHTML = `<h3><svg class="ico" aria-hidden="true"><use href="/icones.svg#smartphone"/></svg> Bêta-test de l’appli</h3><p>Merci ! Lamia t’enverra le lien d’installation à ${esc(adresse || 'ton adresse')}.</p>`; return; }
    if (statut === 'refuse') { box.innerHTML = '<h3><svg class="ico" aria-hidden="true"><use href="/icones.svg#smartphone"/></svg> Bêta-test de l’appli</h3><p>C’est noté, merci d’avoir répondu.</p>'; return; }
    const gmail = /@gmail\.com$/i.test(d.email || '') ? d.email : '';
    box.innerHTML = `<h3><svg class="ico" aria-hidden="true"><use href="/icones.svg#smartphone"/></svg> L’appli arrive sur Google Play</h3><p>Lamia cherche des testeurs : il faut un téléphone Android, installer l’appli depuis un lien et rester inscrit·e 14 jours. Tu gardes ton compte et tes discussions.</p>
      <form data-beta-form><label>L’adresse Gmail de ton téléphone <input name="adresse" type="email" required value="${esc(gmail)}" autocomplete="email"></label>
      <p class="aide">Elle sert uniquement à t’inscrire au test.</p>
      <button class="btn btn-ink" type="submit">Oui, je veux bien tester</button> <button class="link-button" type="button" data-beta-non>Non</button></form><p class="form-status" data-beta-statut role="status"></p>`;
  };
  montrer(d.beta.statut, d.beta.adresse_google);
  const repondre = async (oui, adresse) => {
    const st = box.querySelector('[data-beta-statut]');
    try { const r = await appelProfil({ action: 'annonce_beta_repondre', oui, adresse }, session); montrer(r.statut, adresse); }
    catch (err) { if (st) st.textContent = err.code === 'adresse_invalide' ? 'Vérifie cette adresse.' : 'Ta réponse n’est pas passée. Réessaie.'; }
  };
  ecouter(box, 'submit', (e) => { if (!e.target.matches('[data-beta-form]')) return; e.preventDefault(); repondre(true, e.target.adresse.value); });
  ecouter(box, 'click', (e) => { if (e.target.closest('[data-beta-non]')) repondre(false); });
}

async function mesBlocages(session) {
  const box = document.querySelector('[data-espace-blocages]');
  if (!box) return;
  let liste = [];
  try { ({ blocages: liste = [] } = await appelProfil({ action: 'annonce_mes_blocages' }, session)); } catch { return; }
  box.hidden = !liste.length;
  box.querySelector('[data-blocages-liste]').innerHTML = liste.map((x) => `<li>Profil n° ${esc(x.ref)} <button type="button" class="link-button" data-debloquer="${esc(x.ref)}">Débloquer</button></li>`).join('');
  ecouter(box, 'click', async (e) => {
    const b = e.target.closest('[data-debloquer]');
    if (!b) return;
    b.disabled = true;
    try { await appelProfil({ action: 'annonce_debloquer', ref: b.dataset.debloquer }, session); mesBlocages(session); } catch { b.disabled = false; }
  });
}

async function demasquages(session) {
  const box = document.querySelector('[data-espace-demasquage]');
  if (!box) return;
  const lecture = lecturesEspace.capturer(session);
  const appel = async (body) => {
    lecture.verifier();
    const r = await fetch('/api/bal', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    lecture.verifier();
    if (!r.ok) throw new Error(d.error || 'erreur');
    return d;
  };
  let couples = [];
  try { ({ couples = [] } = await appel({ action: 'mes_demasquages' })); } catch { return; }
  document.querySelector('[data-espace-demasquage-section]').hidden = !couples.length;
  box.innerHTML = couples.map((c) => `<article class="espace-soiree espace-demasque"><h3>${esc(c.autre.name)} souhaite aussi te revoir</h3>
    ${c.etat === 'a_repondre'
      ? `<p class="bal-actions"><button class="btn btn-ink" type="button" data-demasque-oui="${esc(c.session)}|${esc(c.autre.uid)}">Oui, je me démasque</button><button class="btn btn-line" type="button" data-demasque-non="${esc(c.session)}|${esc(c.autre.uid)}">Pas cette fois</button></p>`
      : `<p>${esc(ETAT_DEMASQUE[c.etat] || '')}</p>`}</article>`).join('');
  box.onclick = async (e) => {
    const b = e.target.closest('[data-demasque-oui],[data-demasque-non]'); if (!b) return;
    const [s, autre] = (b.dataset.demasqueOui || b.dataset.demasqueNon).split('|');
    b.disabled = true;
    try { await appel({ action: 'demasque_repondre', session: s, autre, oui: Boolean(b.dataset.demasqueOui) }); }
    catch { b.disabled = false; return; }
    demasquages(session);
  };
  if (location.hash === '#demasquage' && couples.length) document.getElementById('demasquage')?.scrollIntoView({ behavior: 'smooth' });
}

const money = (c, cur = 'EUR') => new Intl.NumberFormat(({ en: 'en-GB', ar: 'ar-DZ' }[document.documentElement.lang] || 'fr-FR'), { style: 'currency', currency: cur || 'EUR' }).format((c || 0) / 100);
const STATUTS = { pending: 'Paiement en attente', paid: 'Payée', fulfilled: 'Expédiée', shipped: 'Expédiée', cancelled: 'Annulée', refunded: 'Remboursée' };
// L'état de l'abonnement sert aussi au suivi du profil (quotas du mois).
let aboPret, etatAbo;
function reinitialiserAbonnement() {
  aboPret?.(null);
  etatAbo = new Promise((r) => { aboPret = r; });
}
reinitialiserAbonnement();
async function achats(session) {
  const box = $('[data-espace-achats]');
  const lecture = lecturesEspace.commencer(session, 'achats'), resoudreAbonnement = aboPret;
  if (!box || !lecture.courante()) return;
  try {
    // Serveur lent : on réessaie une fois, et on n'affiche jamais « pas d'achat » sur une erreur (ça faisait croire à une commande perdue).
    const charger = () => fetch('/api/mes-achats', { headers: { Authorization: `Bearer ${session.access_token}` } });
    const { orders = [], abonnement = null } = await lecturesEspace.charger(session, 'achats', async () => {
      let r = await charger().catch(() => null);
      if (!r?.ok) { await new Promise((ok) => setTimeout(ok, 1500)); lecturesEspace.capturer(session).verifier(); r = await charger(); }
      if (!r.ok) throw new Error('achats_indisponibles');
      return r.json();
    });
    if (!lecture.courante()) return;
    resoudreAbonnement(abonnement);
    monAbonnement(abonnement, session);
    box.innerHTML = orders.length
      ? orders.map((o) => `<article class="espace-achat">
          <div><p class="event-date">${esc(new Date(o.created_at).toLocaleDateString(({ en: 'en-GB', ar: 'ar-DZ' }[document.documentElement.lang] || 'fr-FR'), { day: 'numeric', month: 'long', year: 'numeric' }))} · n° ${esc(o.order_number)}</p>
          <h3>${(o.order_items || []).map((i) => `${esc(i.product_name)}${i.quantity > 1 ? ` × ${i.quantity}` : ''}`).join(', ') || 'Commande'}</h3>
          ${(o.order_items || []).filter((i) => i.telechargement).map((i) => `<a class="btn btn-ink btn-telecharger" href="${esc(i.telechargement)}"><svg class="ico" aria-hidden="true"><use href="/icones.svg#download"/></svg> Télécharger mon livre numérique</a>`).join('')}</div>
          <div class="espace-achat-droite"><strong>${money(o.amount_total_cents, o.currency)}</strong><span class="statut is-${esc(o.status)}">${esc(STATUTS[o.status] || o.status)}</span></div>
        </article>`).join('')
      : '<p>Pas encore d’achat. Tes commandes apparaîtront ici. <a class="text-link" href="/boutique/">Voir la Boutique</a></p>';
  } catch { if (!lecture.courante()) return; resoudreAbonnement(null); box.innerHTML = '<p>Tes achats ne s’affichent pas pour le moment. Réessaie dans un instant.</p>'; }
}

// Profil confié à Lamia : état, avantages, modification, fin d'un match en cours.
const ETAT_PROFIL = { a_verifier: 'En cours de vérification', publiee: 'Profil publié', refusee: 'Non retenu pour le moment' };
// Ouverture de l'espace : les lectures arrivent en une seule demande, puis chaque bloc prend sa réponse (une seule fois ; ensuite, vrais appels).
const LECTURES_GROUPEES = new Set(['annonce_coaching', 'annonce_beta_moi', 'annonce_mes_blocages', 'annonce_mes_fiches_outil', 'annonce_propositions', 'annonce_avis_lamia', 'annonce_interets_recus', 'annonce_discussions', 'annonce_mes_photos']);
const lecturesEspace = creerLecturesEspace({ direct: appelProfilDirect, actionsGroupees: LECTURES_GROUPEES });
function synchroniserSessionEspace(session, options) {
  if (!lecturesEspace.synchroniser(session, options)) return false;
  generationRenduEspace++;
  reinitialiserAbonnement();
  clearInterval(minuterieDiscussions); minuterieDiscussions = null;
  photosMatch.clear(); voirProfilMatch.fait = false;
  fichesVues.clear(); delete window.lfbModifierFiche;
  document.querySelectorAll('.espace-profil-fenetre, .swipe-fenetre').forEach(e => e.remove());
  document.querySelectorAll('a[data-lien-fiche-prive]').forEach(a => { a.href = '#mes-fiches'; a.removeAttribute('data-lien-fiche-prive'); });
  if (titreEspace && modeleTitreEspace !== undefined) titreEspace.innerHTML = modeleTitreEspace;
  contexteCoeurs = null; brouillonReinvitation = null; utilisateurBrouillon = null; messageCoeurs = ''; confirmationReinvitation = null;
  for (const selecteur of ['[data-espace-profil]', '[data-espace-discussion]', '[data-mes-matchs]', '[data-espace-fiches]', '[data-espace-interets]', '[data-coeurs-envoyes]', '[data-espace-achats]', '[data-espace-abonnement]']) {
    const box = $(selecteur); if (box) box.innerHTML = '';
  }
  for (const selecteur of ['[data-espace-coaching]', '[data-espace-moderateur]', '[data-espace-beta]', '[data-blocages-liste]', '[data-espace-demasquage]', '[data-espace-salon]', '[data-espace-matchlive]', '[data-espace-propositions]', '[data-incomplet-bloc]', '[data-sincerite-bloc]']) {
    const box = $(selecteur); if (box) box.innerHTML = '';
  }
  for (const selecteur of ['[data-espace-discussion-bloc]', '[data-espace-blocages]', '[data-espace-beta]', '[data-espace-moderateur]', '[data-incomplet-bloc]', '[data-sincerite-bloc]']) { const box = $(selecteur); if (box) box.hidden = true; }
  for (const selecteur of ['[data-espace-email]', '[data-espace-nom]']) { const e = $(selecteur); if (e) e.textContent = ''; }
  return true;
}
function appelProfil(body, session, options) { return lecturesEspace.lire(body, session, options); }
async function appelProfilDirect(body, session) {
  // 20 secondes au plus : si le site est saturé, on affiche « Réessaie » au lieu de rester sur « Un instant… ».
  const r = await fetch('/api/confidences/', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw Object.assign(new Error(d.error || 'erreur'), { code: d.error, data: d });
  return d;
}
// Mon salon de soirée : attente, place gratuite à valider, place à régler, place confirmée.
async function monSpeedDating(session) {
  const box = $('[data-espace-salon]');
  if (!box) return;
  let ins = null;
  try { ({ inscription: ins } = await appelProfil({ action: 'salon_mes' }, session)); } catch { /* la liste des soirées reste affichée */ }
  await mesSoirees(ins);
  if (location.hash === '#salons' || location.hash === '#speed-dating') $('#speed-dating')?.scrollIntoView({ behavior: 'smooth' });
  if (!ins) { box.innerHTML = '<article class="espace-salon"><p>Tu n’es inscrit·e à aucun salon pour le moment.</p><p><a class="btn btn-ink" href="/speed-dating/inscription/">M’inscrire à un salon</a></p></article>'; return; }
  const quitter = '<p><button type="button" class="link-button" data-salon-quitter>Me désinscrire</button></p>';
  const statut = '<p class="form-status" role="status" data-salon-statut></p>';
  let contenu;
  if (ins.statut === 'attente') contenu = `<h3>${esc(ins.salon)}</h3><p>Secteurs : ${esc(ins.secteurs.join(', '))}.</p><p>${ins.accepte_autre ? `Tu acceptes de rencontrer des personnes de ${ins.tranche === '40+' ? 'moins de 40 ans' : '40 ans et plus'}.` : `Tu rencontres seulement des personnes de ${ins.tranche === '40+' ? '40 ans et plus' : 'moins de 40 ans'}.`} <a class="text-link" href="/speed-dating/inscription/">Modifier mes choix</a></p><p>Tu seras prévenu·e dès que ton salon sera confirmé.</p>${quitter}`;
  else if (ins.statut === 'place') contenu = `<h3>Ta place est confirmée</h3><p><strong>${esc(ins.quand)}</strong><br>${esc(ins.salon)} · ${esc(ins.secteur)}</p><p>Tu recevras un rappel le jour même, une heure avant, puis au démarrage.</p><p><a class="text-link" href="/speed-dating/salle/">Tester ma caméra</a></p>${ins.gratuit || ins.inclus ? quitter : ''}`;
  else if (ins.gratuit) contenu = `<h3>Ton salon est confirmé</h3><p><strong>${esc(ins.quand)}</strong><br>${esc(ins.salon)} · ${esc(ins.secteur)}</p><p class="espace-salon-prix">Gratuit</p><p>Valide ta place avant le ${esc(ins.payer_avant)}.</p><button class="btn btn-ink" type="button" data-salon-valider>Valider ma place</button>${statut}${quitter}`;
  else if (ins.algerie) contenu = `<h3>Ton salon est confirmé</h3><p><strong>${esc(ins.quand)}</strong><br>${esc(ins.salon)} · ${esc(ins.secteur)}</p><p>Le paiement en ligne n’est pas possible en Algérie. <a class="text-link" href="/salon/">Viens au live de Lamia</a>, généralement le soir sur toutes les plateformes : elle peut t’offrir ta place. Sans validation avant le ${esc(ins.payer_avant)}, ta place passera à la personne suivante.</p>${quitter}`;
  else if (window.LFB_PLAY) contenu = `<h3>Ton salon est confirmé</h3><p><strong>${esc(ins.quand)}</strong><br>${esc(ins.salon)} · ${esc(ins.secteur)}</p><p>Le règlement de cette place ne se fait pas dans cette version de l’appli.</p>${statut}`;
  else contenu = `<h3>Ton salon est confirmé</h3><p><strong>${esc(ins.quand)}</strong><br>${esc(ins.salon)} · ${esc(ins.secteur)}</p><p class="espace-salon-prix">${esc(money(ins.prix))}</p><p>Règle ta place avant le ${esc(ins.payer_avant)}, sinon elle passera à la personne suivante.</p><label><input type="checkbox" data-salon-cgv> <span>J’accepte les <a class="text-link" href="/cgv/">conditions de vente</a>. Place non remboursable.</span></label><button class="btn btn-ink" type="button" data-salon-payer>Régler ma place</button>${statut}${quitter}`;
  box.innerHTML = `<article class="espace-salon">${contenu}</article>`;
  const dire = (t) => { const s = $('[data-salon-statut]'); if (s) { s.textContent = t; s.classList.add('is-error'); } };
  $('[data-salon-valider]', box)?.addEventListener('click', async () => { try { await appelProfil({ action: 'salon_valider' }, session); monSpeedDating(session); } catch { dire('La validation n’a pas abouti. Réessaie dans un instant.'); } });
  $('[data-salon-quitter]', box)?.addEventListener('click', async () => { if (!confirm('Te désinscrire de ce salon ?')) return; try { await appelProfil({ action: 'salon_quitter' }, session); monSpeedDating(session); } catch { dire('La désinscription n’a pas abouti. Réessaie dans un instant.'); } });
  $('[data-salon-payer]', box)?.addEventListener('click', async () => {
    if (!$('[data-salon-cgv]', box).checked) return dire('Merci d’accepter les conditions de vente.');
    try {
      const r = await fetch('/api/event-checkout', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify({ event_id: ins.event_id, cgv_accepted: true }) });
      const d = await r.json().catch(() => ({}));
      if (d.url) location.assign(d.url); else dire('Le paiement n’est pas disponible pour le moment. Écris à Lamia.');
    } catch { dire('Le paiement n’est pas disponible pour le moment. Écris à Lamia.'); }
  });
}
// Les soirées réservées et passées. Une place encore à valider ou à régler est dans le bloc du salon, pas ici.
async function mesSoirees(ins) {
  const { data } = await supabase.from('event_registrations')
    .select('attendance_status, payment_status, event_id, speed_dating_events(title, audience, starts_at)')
    .neq('attendance_status', 'cancelled');
  const rows = (data || []).filter((r) => r.speed_dating_events && r.payment_status !== 'pending' && r.event_id !== ins?.event_id);
  const limite = Date.now() - 6 * 3600e3;
  const date = (r) => new Date(r.speed_dating_events.starts_at).getTime();
  const carte = (r, plus = '') => `<article class="espace-soiree"><p class="event-date">${esc(when(r.speed_dating_events.starts_at))}</p><h3>${esc(r.speed_dating_events.title)}</h3>${r.speed_dating_events.audience ? `<p>${esc(r.speed_dating_events.audience)}</p>` : ''}${plus}</article>`;
  const avenir = rows.filter((r) => date(r) >= limite).sort((a, b) => date(a) - date(b));
  const passees = rows.filter((r) => date(r) < limite).sort((a, b) => date(b) - date(a));
  $('[data-espace-soirees-bloc]').hidden = !avenir.length;
  $('[data-espace-soirees]').innerHTML = avenir.map((r) => carte(r)).join('');
  $('[data-espace-passees-bloc]').hidden = !passees.length;
  $('[data-espace-passees]').innerHTML = passees.map((r) => carte(r, '<p><a class="text-link" href="/speed-dating/souhaits/">Mon carnet de bal</a></p>')).join('');
}
// Sans annonce : deux chemins. Chercher l'âme sœur, ou venir « sans rencontre » (boutique, live, coaching de couple, écrire à Lamia).
// Ce que Lamia garde pour chacun, même sans rencontre : écrire à Lamia, le live, le coaching de couple, la boutique.
const LIENS_LAMIA = '<p class="espace-sans-liens"><a class="btn btn-ink" href="/confidences/#conversation">Écrire à Lamia</a> <a class="btn btn-line" href="/salon/">Le live</a> <a class="btn btn-line" href="/abonnement/#unites">Coaching de couple</a> <a class="btn btn-line" href="/boutique/">Boutique</a></p>';
const SANS_RENCONTRE_HTML = `<article class="espace-achat espace-sans-rencontre" data-sans-profil><div><p class="event-date">Sans rencontre</p><h3>Tu viens pour tout le reste</h3>
  <p>Pas de profil, pas de swipe : personne ne te voit. Tu profites de la boutique, des lives, du coaching de couple, et tu peux écrire à Lamia quand tu veux.</p>
  ${LIENS_LAMIA}
  <p><button type="button" class="link-button" data-sans-rencontre="non">Finalement, je cherche quelqu’un</button></p></div></article>`;
const CHOIX_HTML = `<div class="espace-choix" data-sans-profil><p>Tu n’as pas encore d’annonce chez Lamia. Qu’est-ce qui t’amène ?</p>
  <p class="espace-sans-liens"><a class="btn btn-ink" href="/rencontres/#confier">Je cherche l’âme sœur</a> <button type="button" class="btn btn-line" data-sans-rencontre="oui">Je viens sans rencontre</button></p>
  <p class="aide">Sans rencontre : boutique, live, coaching de couple, et écrire à Lamia. Gratuit.</p><p class="form-status" data-sans-statut role="status"></p></div>`;
async function sansProfil(box, session, lecture = lecturesEspace.capturer(session)) {
  if (!lecture.courante()) return;
  let sans = false;
  try { ({ sans_rencontre: sans } = await appelProfil({ action: 'sans_rencontre' }, session)); } catch { /* on propose le choix */ }
  if (!lecture.courante()) return;
  box.innerHTML = sans ? SANS_RENCONTRE_HTML : CHOIX_HTML;
  box.querySelectorAll('[data-sans-rencontre]').forEach((b) => b.addEventListener('click', async () => {
    if (!lecture.courante()) return;
    const oui = b.dataset.sansRencontre === 'oui';
    if (!oui) { try { await appelProfil({ action: 'sans_rencontre', choisir: false }, session); } catch { /* */ } if (!lecture.courante()) return; location.href = '/rencontres/#confier'; return; }
    b.disabled = true;
    try { await appelProfil({ action: 'sans_rencontre', choisir: true }, session); if (!lecture.courante()) return; box.innerHTML = SANS_RENCONTRE_HTML; sansProfil(box, session, lecture); }
    catch { if (!lecture.courante()) return; b.disabled = false; const st = box.querySelector('[data-sans-statut]'); if (st) st.textContent = 'Ça n’a pas marché. Réessaie dans un instant.'; }
  }));
}
// Niveau 2 du profil (Lamia, 15 nov. 2026) : à la mise en relation, son match voit le profil complet,
// joliment présenté, avec un portrait rédigé à partir de ses réponses. Rien qui identifie ni ne permet de contacter.
const accorder = (texte, femme) => String(texte || '').replace(/(\p{L}+)\((e|ne|le|se|ve)\)/gu, (_, mot, fin) => {
  if (!femme) return mot;
  if (fin === 'se' && mot.endsWith('x')) return `${mot.slice(0, -1)}se`;
  if (fin === 've' && mot.endsWith('f')) return `${mot.slice(0, -1)}ve`;
  return fin === 'e' ? `${mot}e` : `${mot}${fin}`;
});
const minuscule = (t) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : '');
const majuscule = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : '');
function portraitRedige(f) {
  const fe = f.genre === 'femme', il = fe ? 'elle' : 'il', Il = fe ? 'Elle' : 'Il';
  const L = (v) => accorder(lib(v), fe);
  const phrases = [];
  const enfants = f.enfants === 'Oui' ? (f.nb_enfants > 1 ? `${fe ? 'maman' : 'papa'} de ${f.nb_enfants} enfants` : `${fe ? 'maman' : 'papa'}${f.nb_enfants === 1 ? ' d’un enfant' : ''}`) : f.enfants === 'Non' ? 'sans enfant' : '';
  const etat = [f.situation && minuscule(L(f.situation)), enfants].filter(Boolean).join(', ');
  if (etat) phrases.push(`${majuscule(etat)}${f.age_enfants && f.enfants === 'Oui' ? ` (${f.age_enfants})` : ''}.`);
  if (f.desir_enfants) phrases.push(/discuter/i.test(f.desir_enfants) ? `${Il} est ouvert${fe ? 'e' : ''} à ${f.enfants === 'Oui' ? 'd’autres enfants' : 'avoir des enfants'}, à en parler ensemble.` : /^oui/i.test(f.desir_enfants) ? `${Il} souhaite des enfants${/important/i.test(f.desir_enfants) ? ', et c’est important pour ' + (fe ? 'elle' : 'lui') : ''}.` : /^non/i.test(f.desir_enfants) ? `${Il} ne souhaite pas d’autre enfant.` : `Sur les enfants : ${minuscule(L(f.desir_enfants))}.`);
  const pro = [f.metier && `${Il} travaille comme ${minuscule(f.metier)}`, f.etudes && `${f.metier ? 'avec' : `${Il} a`} un niveau ${minuscule(L(f.etudes))}${f.etudes_pays && !/r[ée]sidence/i.test(f.etudes_pays) ? ` obtenu en ${L(f.etudes_pays)}` : ''}`].filter(Boolean).join(', ');
  if (pro) phrases.push(`${pro}.`);
  const taille = f.taille ? `${Il} mesure ${String((f.taille / 100).toFixed(2)).replace('.', ',')} m` : '';
  const langues = f.langues ? `parle ${minuscule(f.langues.replace(/\s*[.,]\s*$/, ''))}` : '';
  if (taille || langues) phrases.push(`${[taille, langues && (taille ? langues : `${Il} ${langues}`)].filter(Boolean).join(' et ')}.`);
  if (f.mobilite) phrases.push(/^oui/i.test(f.mobilite) ? `${Il} est prêt${fe ? 'e' : ''} à déménager${/international/i.test(f.mobilite) ? ', même à l’étranger' : /france/i.test(f.mobilite) ? ' en France' : ''}.` : /^non/i.test(f.mobilite) ? `${Il} préfère rester là où ${il} vit.` : `Déménager : ${minuscule(L(f.mobilite))}.`);
  return phrases.join(' ');
}
async function voirProfilMatch(ref, session) {
  const fen = document.createElement('div');
  fen.className = 'swipe-fenetre fiche-n2'; fen.setAttribute('role', 'dialog'); fen.setAttribute('aria-modal', 'true');
  fen.innerHTML = '<div class="swipe-fenetre-boite"><p class="fiche-n2-attente">Un instant…</p></div>';
  document.body.appendChild(fen);
  const fermer = () => fen.remove();
  fen.addEventListener('click', (e) => {
    if (e.target === fen || e.target.closest('[data-fermer]')) fermer();
    if (e.target.closest('[data-aller-photo]')) { fermer(); document.querySelector('[data-profil-suivi]')?.scrollIntoView({ behavior: 'smooth' }); }
  });
  const boite = fen.querySelector('.swipe-fenetre-boite');
  try {
    const { fiche: f } = await appelProfil({ action: 'annonce_fiche_match', ref }, session);
    const fe = f.genre === 'femme', Il = fe ? 'Elle' : 'Il';
    const L = (v) => accorder(lib(v), fe);
    const puces = (tab) => (tab || []).filter(Boolean).map((x) => `<span>${esc(L(x))}</span>`).join('');
    const origine = [origineLisible(f.origine), f.village && `de ${f.village}`].filter(Boolean).join(' · ');
    const badges = [f.verifie && 'Identité vérifiée', f.recommande && 'Match recommandé'].filter(Boolean);
    const portrait = portraitRedige(f);
    const foi = [f.religion && L(f.religion), f.pratique && minuscule(L(f.pratique))].filter(Boolean).join(', ');
    const c = f.cherche || {};
    const ages = f.age_min || f.age_max ? `de ${f.age_min || 18} à ${f.age_max || 99} ans` : '';
    const cherche = [
      ages && ['Âge', ages], (c.origine || []).length && ['Origine', origineLisible(c.origine)], c.kabyle && ['Important', 'Kabyle uniquement'],
      (c.religion || c.pratique) && ['Foi', [c.religion && L(c.religion), c.pratique && minuscule(L(c.pratique))].filter(Boolean).join(', ')],
      c.etudes && ['Études', `${L(c.etudes)} au minimum`], (c.accepte || []).length && ['Accepte', `${fe ? 'un homme' : 'une femme'} ${accorder(c.accepte.join(', '), !fe)}`],
      c.zone && ['Où', secteurLisible(c.zone)], c.hidjab && ['Voile', L(c.hidjab)],
    ].filter(Boolean);
    const payant = window.LFB_PLAY ? '' : `<section class="fiche-n2-plus"><h3>Pour aller plus loin</h3>
        <p><button type="button" class="btn btn-ink" data-aller-photo>Voir sa photo</button> <small>Incluse avec Passion, ou 3 € pour 1 heure, si ${fe ? 'elle' : 'il'} accepte de la transmettre.</small></p>
        <p><a class="btn btn-line" href="/abonnement/#unites">Un coaching avant votre premier rendez-vous</a></p></section>`;
    // Pas de défilement (Lamia, 15 nov.) : des bulles douces qui apparaissent l'une après l'autre, avec « La suite », jusqu'à la fin.
    const tete = `<header class="fiche-n2-tete is-${fe ? 'femme' : 'homme'}">
        <img class="fiche-n2-coeur" src="/images/marque/tayri-coeur.webp" alt="" width="40" height="40">
        <p class="fiche-n2-sur">Ton match · profil n° ${esc(f.ref)}</p>
        <h2>${fe ? 'Une femme' : 'Un homme'}${f.age ? ` de ${esc(f.age)} ans` : ''}</h2>
        <p class="fiche-n2-lieu">${esc([f.ville, f.pays && lib(f.pays)].filter(Boolean).join(' · '))}${origine ? ` · <strong>${esc(origine)}</strong>` : ''}</p>
        ${badges.length ? `<p class="fiche-n2-badges">${badges.map((x) => `<span>✓ ${esc(x)}</span>`).join('')}</p>` : ''}
      </header>`;
    const bulles = [
      portrait && `<h3>Son portrait</h3><p>${esc(portrait)}</p>`,
      f.profil && `<h3>En ses mots</h3><blockquote data-membre>${esc(f.profil)}</blockquote>`,
      (foi || f.religion_texte || (f.mode_vie || []).length || f.autres) && `<h3>Foi et mode de vie</h3>${foi ? `<p>${esc(majuscule(foi))}</p>` : ''}${f.religion_texte ? `<p data-membre><em>« ${esc(f.religion_texte)} »</em></p>` : ''}${(f.mode_vie || []).length ? `<p class="fiche-n2-puces">${puces(f.mode_vie)}</p>` : ''}${f.autres ? `<p data-membre>${esc(f.autres)}</p>` : ''}`,
      ((f.caracteristiques || []).length || f.vision) && `${(f.caracteristiques || []).length ? `<h3>Son caractère</h3><p class="fiche-n2-puces">${puces(f.caracteristiques)}</p>` : ''}${f.vision ? `<h3>Travail et foyer</h3><p>${esc(L(f.vision))}</p>` : ''}`,
      f.recherche && `<h3>Ce qu’${fe ? 'elle' : 'il'} cherche</h3><blockquote data-membre>${esc(f.recherche)}</blockquote>`,
      (cherche.length || (c.caracteristiques || []).length) && `<h3>${f.recherche ? 'En détail' : `Ce qu’${fe ? 'elle' : 'il'} cherche`}</h3>${cherche.length ? `<dl>${cherche.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}${(c.caracteristiques || []).length ? `<p class="fiche-n2-puces">${(c.caracteristiques || []).map((x) => `<span>${esc(accorder(lib(x), !fe))}</span>`).join('')}</p>` : ''}`,
      payant && payant.replace(/^<section class="fiche-n2-plus">|<\/section>$/g, ''),
    ].filter(Boolean);
    let i = 0;
    const montrer = () => {
      const fin = i === bulles.length - 1;
      boite.innerHTML = `${tete}
        <div class="fiche-n2-scene"><div class="fiche-n2-bulle${payant && fin ? ' is-plus' : ''}" data-membre-zone>${bulles[i]}</div></div>
        <p class="fiche-n2-points" aria-label="Bulle ${i + 1} sur ${bulles.length}">${bulles.map((_, k) => `<span class="${k === i ? 'is-ici' : k < i ? 'is-vu' : ''}"></span>`).join('')}</p>
        ${fin ? `<p class="fiche-n2-discret">Pas de prénom, de photo ni de contact ici : c’est vous deux qui choisissez quand les partager. ${Il} voit ton profil de la même façon.</p>` : ''}
        <p class="fiche-n2-nav">${i ? '<button type="button" class="link-button" data-precedent>Retour</button>' : '<span></span>'}${fin ? '<button type="button" class="po-btn" data-fermer>Fin</button>' : '<button type="button" class="po-btn" data-suite>La suite</button>'}</p>`;
      boite.querySelector('[data-suite]')?.addEventListener('click', () => { i += 1; montrer(); });
      boite.querySelector('[data-precedent]')?.addEventListener('click', () => { i -= 1; montrer(); });
    };
    montrer();
  } catch { boite.innerHTML = '<p>Son profil ne s’affiche pas pour le moment. Réessaie dans un instant.</p><p class="po-actions"><button type="button" class="po-btn" data-fermer>Fermer</button></p>'; }
}
// « Où en es-tu ? » (Lamia, 27 déc. 2026) : à l'inscription, puis seulement après plus d'une semaine d'absence.
// Un compte ancien qui ouvre l'appli sur un nouvel appareil ne la revoit pas.
const SEMAINE_ABSENCE = 7 * 24 * 3600 * 1000;
function doitDemanderParcours(session, maintenant = Date.now(), stockage = localStorage) {
  let derniere = 0, choix = null;
  try { derniere = Number(stockage.getItem('lfb-derniere-visite')) || 0; choix = stockage.getItem('lfb-espace-choix'); stockage.setItem('lfb-derniere-visite', String(maintenant)); } catch { return false; }
  if (derniere) return maintenant - derniere > SEMAINE_ABSENCE;
  const cree = Date.parse(session?.user?.created_at || '');
  const nouveau = Number.isFinite(cree) && maintenant - cree < 2 * 24 * 3600 * 1000;
  return nouveau && !choix;
}
function choixOuverture(session) {
  if (document.querySelector('.swipe-fenetre')) return;
  if (!doitDemanderParcours(session)) return;
  const d = document.createElement('div'); d.className = 'swipe-fenetre choix-ouverture'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'choix-ouverture-titre');
  d.innerHTML = `<div class="swipe-fenetre-boite"><img class="choix-coeur" src="/images/marque/tayri-coeur.webp" width="96" height="96" alt=""><h2 id="choix-ouverture-titre">Où en es-tu ?</h2>
    <p class="choix-boutons"><button type="button" class="po-btn" data-choix="celibataire">Je suis célibataire</button><button type="button" class="po-btn choix-couple" data-choix="couple">Je suis en couple</button></p></div>`;
  document.body.appendChild(d);
  d.addEventListener('click', (e) => {
    const b = e.target.closest('[data-choix]');
    if (!b && e.target !== d) return;
    try { localStorage.setItem('lfb-espace-choix', b?.dataset.choix || 'plus-tard'); } catch { /* */ }
    d.remove();
    // On montre l'espace couple ; il se crée seulement si la personne appuie sur « Créer notre espace » (28 nov. 2026).
    if (b?.dataset.choix === 'couple') location.href = '/notre-couple/';
  });
}

async function monProfil(session, { forcer = true } = {}) {
  const box = document.querySelector('[data-espace-profil]');
  if (!box) return;
  const lecture = lecturesEspace.commencer(session, 'profil');
  if (!lecture.courante()) return;
  let profilLu = false;
  try {
    const { profil: p } = await appelProfil({ action: 'annonce_mon_profil' }, session, { forcer });
    if (!lecture.courante()) return;
    profilLu = true;
    coeursEnvoyes(p, session);
    if (p?.mon_genre) themeCelib(p.mon_genre);
    if (!p) { await sansProfil(box, session, lecture); return; }
    // Ville, région et région d'origine obligatoires (29 déc. 2026).
    if (p.lieux && !p.test) demanderLieux(p.lieux, (v) => appelProfil({ action: 'annonce_lieux', ...v }, session, { forcer: true }));
    const photosManquantes = p.photos_disponibles !== false && (Number.isFinite(p.photos) ? p.photos < 2 : p.medias_ok === false);
    box.innerHTML = `<div class="espace-avatar" data-mon-avatar hidden></div>${p.test ? '<p class="espace-test"><svg class="ico" aria-hidden="true"><use href="/icones.svg#flask-conical"/></svg> <strong>Compte de test.</strong> Il sert uniquement à essayer l’application : il ne voit que les profils de test et ne contacte aucun vrai membre.</p><p class="espace-test-mode"><span>Voir l’espace :</span> <a class="btn btn-ink" href="/mon-espace/" aria-current="page">Célibataire</a> <a class="btn btn-line" href="/notre-couple/?test=1">En couple</a></p>' : ''}<article class="espace-achat"><div><p class="event-date">Profil n° ${esc(p.ref)}</p><h3>${esc(ETAT_PROFIL[p.status] || p.status)}${p.status === 'publiee' && p.piece_identite === true ? ' · Identité vérifiée' : ''}</h3>
      ${p.live ? `<p><svg class="ico" aria-hidden="true"><use href="/icones.svg#video"/></svg> Profil créé en live${p.live_retrouve ? '' : ' (ta fiche est en vérification)'}.</p>` : ''}
      ${p.nb_compatibles !== null && p.nb_compatibles !== undefined ? `<p>D’après notre algorithme, tu pourrais correspondre à ${esc(p.nb_compatibles)} personne(s).</p>` : ''}
      ${p.matchs?.places_en_attente && p.matchs.choix_multiples !== 'non' ? `<div class="espace-multiples" id="multiples" data-multiples>
        ${p.matchs.au_revoir ? `<p><strong>Au revoir en cours.</strong> Le match est terminé. Tes derniers messages restent disponibles dans la discussion.</p><p>Souhaites-tu autoriser un nouveau match maintenant ?</p>
        <p class="espace-sans-liens"><button type="button" class="btn btn-line" data-multiples-choix="non">Attendre la fin de l’au revoir</button> <button type="button" class="btn btn-ink" data-multiples-choix="oui">Autoriser un nouveau match</button></p>` : `<p><strong>Ta formule permet d’autres matchs.</strong> Tu es en ce moment en discussion avec ton match : s’il s’ouvre d’autres matchs, ton match le verra.</p>
        ${p.matchs.choix_multiples === '24h' ? '<p class="aide">C’est noté : d’autres matchs pourront s’ouvrir 24 h après le début de ta discussion.</p>' : ''}
        <p class="espace-sans-liens"><button type="button" class="btn btn-line" data-multiples-choix="non">Je reste avec mon match</button> <button type="button" class="btn btn-line" data-multiples-choix="24h">Pas pendant notre premier échange (24 h)</button> <button type="button" class="btn btn-ink" data-multiples-choix="oui">Ouvrir d’autres matchs</button></p>`}
      </div>` : ''}
      <p class="form-status" role="status" data-matchs-preference-statut></p>
      ${p.matchs ? compteurMatchs(p.matchs) : ''}</div>
      <div class="espace-achat-droite">${!window.LFB_PLAY && p.matchs && p.matchs.formule !== 'prestige' ? (p.algerie ? '<a class="btn btn-line" href="/salon/">Plus de matchs au live</a> ' : `<a class="btn btn-ink espace-abo-btn" href="${p.matchs.formule === 'passion' ? '/abonnement/?formule=prestige">Passer à Prestige' : '/abonnement/">S’abonner'}</a> `) : ''}${p.fiche_live ? '<a class="btn btn-ink" href="#mes-fiches">Modifier mon profil</a>' : '<button class="btn btn-ink" type="button" data-profil-modifier>Modifier mon profil</button>'}</div></article>
      ${(p.matchs_lies || []).length ? `<ul class="espace-matchs-liste">${p.matchs_lies.map((m) => `<li>${m.url ? `<img class="espace-match-avatar" src="${esc(m.url)}" alt="Photo de ton match" loading="lazy" draggable="false">` : ''}<span><svg class="ico" aria-hidden="true"><use href="/icones.svg#heart"/></svg> Match avec le profil n° ${esc(m.ref)}</span><button class="btn btn-ink" type="button" data-voir-match="${esc(m.ref)}">Voir son profil complet</button> <button class="btn btn-line" type="button" data-profil-dematcher="${esc(m.ref)}">Mettre fin à ce match</button></li>`).join('')}</ul>` : ''}
      ${rendreAvisPhotos(p.photos_moderation)}
      ${photosManquantes ? `<section class="espace-photos" ${p.photos_moderation ? '' : 'id="photos"'}><h3><svg class="ico" aria-hidden="true"><use href="/icones.svg#camera"/></svg> ${p.photos_moderation ? 'Envoyer les photos de remplacement' : p.medias_ok ? 'Compléter mes photos' : 'Il manque tes photos'}</h3><p>${p.photos === 1 ? 'Ta première photo est reçue. Ajoute la seconde.' : 'Ajoute une ou deux photos de toi, visage visible. Tu peux les envoyer une à une.'} Elles restent privées.</p><div data-profil-medias></div></section>` : ''}
      ${p.demander_affichage ? `<section class="espace-photos" id="affichage" data-affichage><h3><svg class="ico" aria-hidden="true"><use href="/icones.svg#mail"/></svg> Veux-tu que ton annonce soit visible ?</h3><p>Ton annonce n° ${esc(p.ref)} est validée. Si tu es d’accord, elle apparaît sur le site de façon anonyme : sans prénom, photo, ville ni contact.</p><p><button class="btn btn-ink" type="button" data-affichage-oui>Oui, je veux qu’elle soit visible</button> <button class="link-button" type="button" data-affichage-non>Non</button></p></section>` : ''}
      ${(p.incomplet || []).length ? `<section class="espace-photos" id="completer"><h3><svg class="ico" aria-hidden="true"><use href="/icones.svg#pencil"/></svg> Complète ton profil pour envoyer des cœurs</h3><p>Il te manque : <strong>${esc(p.incomplet.join(', '))}</strong>. Tant que ton profil n’est pas complet, tu peux swiper mais pas envoyer de cœur ni dire oui : les autres ont besoin de te connaître un peu.</p><p>${p.fiche_live ? '<a class="btn btn-ink" href="#mes-fiches">Compléter mon profil</a>' : '<button class="btn btn-ink" type="button" data-profil-modifier>Compléter mon profil</button>'}</p></section>` : ''}
      ${p.matchs?.formule === 'prestige' && !p.en_pause ? `<div class="espace-pause espace-discret"><label class="cl-case"><input type="checkbox" data-profil-discret${p.discret ? ' checked' : ''}> <strong>Mode discret</strong> : mon profil n’est visible que par les personnes que je choisis</label><p class="aide">Personne d’autre ne te voit dans le swipe. Tu swipes et tu envoies tes cœurs comme d’habitude.</p></div>` : ''}
      ${p.en_pause
        ? `<section class="espace-photos espace-pause"><h3><svg class="ico" aria-hidden="true"><use href="/icones.svg#pause"/></svg> Tu as mis les rencontres en pause</h3><p>Personne ne voit ton profil et tu ne reçois plus de nouveau match. Rien n’est effacé, et tes discussions en cours continuent.</p>
          <p><strong>Lamia reste dans ta poche :</strong></p>${LIENS_LAMIA}
          <p><button class="btn btn-ink" type="button" data-annonce-pause="non"><svg class="ico" aria-hidden="true"><use href="/icones.svg#play"/></svg> Reprendre les rencontres</button></p></section>`
        : `<div class="espace-pause" data-pause-zone><div class="avec-aide"><button class="btn btn-line" type="button" data-pause-ouvrir><svg class="ico" aria-hidden="true"><use href="/icones.svg#pause"/></svg> Faire une pause dans les rencontres</button>${aideQ('Ton profil devient invisible, sans rien effacer. Tu gardes Lamia en poche : le live, le coaching de couple, la boutique, et tu peux lui écrire.')}</div>
          <div class="espace-pause-choix" data-pause-choix hidden><p><strong>Qu’est-ce qui se passe pour toi ?</strong></p><p class="espace-sans-liens"><button class="btn btn-ink" type="button" data-annonce-pause="oui" data-raison="pause">J’ai besoin de souffler</button> <button class="btn btn-ink" type="button" data-annonce-pause="oui" data-raison="couple">J’ai trouvé quelqu’un</button> <button class="link-button" type="button" data-pause-annuler>Annuler</button></p></div></div>`}
      <section class="espace-photos espace-mes-photos" data-mes-photos hidden></section>
      <div class="espace-photos" data-photo-remplacement hidden></div>
      ${p.photos_disponibles === false ? '<p>Les photos ne se chargent pas pour le moment. Recharge la page pour les retrouver.</p>' : ''}
      <div class="espace-suivi" data-profil-suivi></div>
      <label class="annonce-case espace-photo"><input type="checkbox" data-profil-photo${p.photo_partage ? ' checked' : ''}> <span>Si un match me convient, <strong>ma photo</strong> peut être transmise à la personne avec qui elle me met en relation (et à elle seule).</span></label>
      <p class="form-status" data-profil-statut></p><div data-profil-edition hidden></div>`;
    ecouter(box,'click',async e=>{
      if (!lecture.courante()) return;
      const changer = e.target.closest('[data-photo-changer],[data-photo-remplacer]');
      if (changer) {
        const zone = box.querySelector('[data-photo-remplacement]'); if (!zone || zone.dataset.envoi === 'oui') return;
        zone.hidden = false;
        try {
          const { monterRemplacementPhoto } = await import('/assets/annonces.js');
          if (!lecture.courante()) return;
          await monterRemplacementPhoto(zone, { token: jetonFrais(session), photoId: changer.dataset.photoChanger || changer.dataset.photoRemplacer,
            apres: async () => { if (!await profilApresPhoto(session)) return; const st = box.querySelector('[data-profil-statut]'); if (st) st.textContent = '✓ Ta photo a été remplacée.'; },
            annuler: () => { zone.hidden = true; changer.focus(); choixPhotoJusqua = 0; reprendreRendu(); } });
          zone.scrollIntoView({ behavior:'smooth', block:'center' });
        } catch { zone.textContent = 'Le choix de la nouvelle photo ne s’ouvre pas. Réessaie dans un instant.'; }
        return;
      }
      const b=e.target.closest('[data-multiples-choix]');if(!b)return;
      const choix=b.dataset.multiplesChoix;
      if(choix==='oui'&&!confirm('D’autres matchs pourront s’ouvrir, et ton match actuel le verra. Tu confirmes ?'))return;
      const boutons=[...box.querySelectorAll('[data-multiples-choix]')],st=box.querySelector('[data-matchs-preference-statut]');
      boutons.forEach(x=>x.disabled=true);st.textContent='Enregistrement de ton choix…';
      try{
        await appelProfil({action:'annonce_matchs_multiples',choix},session);
        await monProfil(session);
        const message=box.querySelector('[data-matchs-preference-statut]');if(message)message.textContent=choix==='oui'?'Ton accord est enregistré. D’autres matchs pourront s’ouvrir quand l’intérêt est réciproque.':choix==='24h'?'Ton choix est enregistré : pas de nouveau match pendant les premières 24 heures.':'Ton choix est enregistré : tu restes avec ton match.';
        if(choix==='oui')await discussions(session);
      }catch{boutons.forEach(x=>x.disabled=false);const message=box.querySelector('[data-matchs-preference-statut]');if(message)message.textContent='Ton choix n’a pas pu être enregistré. Réessaie.';}
    });
    box.querySelector('[data-profil-discret]')?.addEventListener('change', async (e) => {
      e.target.disabled = true;
      try { await appelProfil({ action: 'annonce_discret', oui: e.target.checked }, session); } catch { e.target.checked = !e.target.checked; }
      e.target.disabled = false;
    });
    box.querySelector('[data-pause-ouvrir]')?.addEventListener('click', () => { box.querySelector('[data-pause-choix]').hidden = false; });
    box.querySelector('[data-pause-annuler]')?.addEventListener('click', () => { box.querySelector('[data-pause-choix]').hidden = true; });
    box.querySelectorAll('[data-annonce-pause]').forEach((b) => b.addEventListener('click', async () => {
      const st = box.querySelector('[data-profil-statut]');
      b.disabled = true;
      try { await appelProfil({ action: 'annonce_pause', pause: b.dataset.annoncePause === 'oui', raison: b.dataset.raison || null }, session); if (b.dataset.raison === 'couple') { location.href = '/notre-couple/'; return; } await monProfil(session); }
      catch { b.disabled = false; if (st) st.textContent = 'Ça n’a pas marché. Réessaie dans un instant.'; }
    }));
    if (p.photos_moderation) {
      stylePhotos();
      if (location.hash === '#photos') box.querySelector('#photos')?.scrollIntoView({block:'start'});
    }
    { const zm = box.querySelector('[data-profil-medias]');
      if (zm) { const { monterAjoutMedias } = await import('/assets/annonces.js'); if (!lecture.courante()) return; await monterAjoutMedias(zm, { token: jetonFrais(session), deja: p.photos || 0, remplacement: Boolean(p.photos_moderation), apres: async (v) => { if (!await profilApresPhoto(session)) return; const st = box.querySelector('[data-ajout-statut]') || box.querySelector('[data-profil-statut]'); if (st) st.textContent = v.erreur || (v.photos < 2 ? '✓ Ta première photo est reçue. Ajoute la seconde quand tu veux.' : '✓ Tes photos sont enregistrées.'); } }); if (!lecture.courante()) return; if (location.hash === '#photos') zm.closest('section').scrollIntoView({ block: 'center' }); } }
    box.querySelector('[data-affichage]')?.addEventListener('click', async (e) => {
      const oui = e.target.closest('[data-affichage-oui]'), non = e.target.closest('[data-affichage-non]');
      if (!oui && !non) return;
      const zone = box.querySelector('[data-affichage]');
      try {
        const r = await appelProfil({ action: 'annonce_affichage_accord', oui: Boolean(oui) }, session);
        zone.innerHTML = oui ? `<h3><svg class="ico" aria-hidden="true"><use href="/icones.svg#circle-check"/></svg> C’est noté</h3><p>${r.visible ? `Ton annonce n° ${esc(r.ref)} est maintenant publiée, de façon anonyme.` : 'Ton accord est bien enregistré.'}</p>` : '<p>C’est noté : ton annonce reste masquée.</p>';
      } catch { zone.insertAdjacentHTML('beforeend', '<p class="form-status">Ta réponse n’est pas passée. Réessaie.</p>'); }
    });
    suivi(box.querySelector('[data-profil-suivi]'), p, session);
    box.querySelector('[data-profil-photo]').addEventListener('change', async (e) => {
      const st = box.querySelector('[data-profil-statut]'); e.target.disabled = true;
      try { await appelProfil({ action: 'annonce_photo_partage', photo_partage: e.target.checked }, session); st.textContent = e.target.checked ? 'C’est noté : ta photo pourra être transmise à ton match.' : 'C’est noté : ta photo ne sera transmise à personne.'; }
      catch { e.target.checked = !e.target.checked; st.textContent = 'Ça n’a pas été enregistré. Réessaie.'; }
      e.target.disabled = false;
    });
    { // Profil incomplet : ce qui manque, pourquoi ça bloque, et le bouton pour le régler.
      const bloc = document.querySelector('[data-incomplet-bloc]');
      const QUOI = {
        photos_refusees: ['Envoie 2 photos valides', 'Tes photos n’ont pas pu être validées. Envoie 2 photos de toi : des vraies photos de toi, et deux photos différentes. Ton compte est suspendu jusque-là (personne ne te voit, tu ne peux ni swiper ni répondre). Il est débloqué dès qu’elles sont envoyées. Elles ne sont jamais publiées.', 'Envoyer mes photos', 'photos'],
        photos: ['Ajoute tes 2 photos', 'Sans tes 2 photos, tu ne peux ni swiper ni répondre. Elles ne sont jamais publiées.', 'Ajouter mes photos', 'photos'],
        contact: ['Indique un contact valable', 'Mets ton numéro de téléphone, ou le lien de ton profil TikTok, Instagram ou Facebook (un prénom ne suffit pas). Sans lui, ton profil n’est pas validé et personne ne te voit.', 'Corriger mon contact', 'modifier'],
        email: ['Corrige ton adresse email', 'Ton adresse email n’est pas valable : on ne peut pas te prévenir de tes matchs.', 'Corriger mon profil', 'modifier'],
        essentiel: ['Complète l’essentiel', 'Ta religion, ton niveau d’études, ta situation et l’âge que tu recherches : sans eux, ton profil n’est pas proposé dans le swipe, pour éviter les matchs qui ne collent pas.', 'Compléter mon profil', 'modifier'],
        textes: ['Présente-toi en quelques phrases', 'Dis qui tu es et qui tu cherches : un profil sans présentation est beaucoup moins choisi.', 'Écrire ma présentation', 'modifier'],
      };
      const manques = (p.a_completer || []).filter((k) => QUOI[k]);
      if (bloc) {
        bloc.hidden = !manques.length;
        if (manques.length) {
          const COURT = { photos: 'ajoute tes 2 photos', photos_refusees: 'envoie 2 photos valides', contact: 'indique un contact valable', email: 'corrige ton adresse email', essentiel: 'complète ton profil', textes: 'écris ta présentation' };
          bloc.innerHTML = `<p class="incomplet-alerte" role="alert">⚠ ${p.invisible ? 'Ton profil n’est pas validé : ' : 'À faire : '}${manques.map((k) => COURT[k]).filter(Boolean).join(', ')}.</p><h2>Ton profil n’est pas terminé</h2><p>${p.invisible ? 'Pour l’instant, personne ne peut te voir. ' : ''}Voici ce qu’il reste à faire :</p><ol class="incomplet-liste">${manques.map((k) => `<li><strong>${QUOI[k][0]}</strong><span>${QUOI[k][1]}</span><button type="button" class="btn btn-ink" data-completer="${QUOI[k][3]}">${QUOI[k][2]}</button></li>`).join('')}</ol>`;
          bloc.querySelectorAll('[data-completer]').forEach((b) => b.addEventListener('click', () => {
            if (b.dataset.completer === 'photos') { const z = document.querySelector('[data-profil-medias]'); if (z) { z.scrollIntoView({ behavior: 'smooth', block: 'center' }); z.classList.add('is-vise'); setTimeout(() => z.classList.remove('is-vise'), 2500); return; } }
            document.querySelector('[data-profil-modifier-haut] button')?.click();
          }));
          if (location.hash === '#a-completer') bloc.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    }
    { // Déclaration de bonne foi : affichée tant que la personne ne s'est pas engagée.
      const bloc = document.querySelector('[data-sincerite-bloc]');
      // Charte déjà signée : le bandeau des valeurs de l'accueil ne s'affiche plus.
      try { if (p.sincerite === true) localStorage.setItem('lfb-charte', '1'); else if (p.sincerite === false) localStorage.removeItem('lfb-charte'); } catch {}
      if (bloc && p.sincerite === false) import('/assets/sincerite.js').then(({ SINCERITE_HTML, brancherSincerite }) => {
        if (!lecture.courante()) return;
        bloc.innerHTML = SINCERITE_HTML; bloc.hidden = false;
        brancherSincerite(bloc, async () => (await supabase.auth.getSession()).data.session?.access_token, () => { bloc.innerHTML = '<p><strong>✓ Merci, ton engagement est enregistré.</strong></p>'; });
        if (location.hash === '#sincerite') bloc.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }).catch(() => {});
      else if (bloc) bloc.hidden = true;
    }
    { // Le bouton « Modifier mon profil » est aussi tout en haut : plus besoin de descendre pour le trouver.
      const haut = document.querySelector('[data-profil-modifier-haut]');
      if (haut) { haut.hidden = false; haut.querySelector('button').onclick = () => { const b = box.querySelector('[data-profil-modifier]'); if (b) b.click(); else if (window.lfbModifierFiche) location.href = window.lfbModifierFiche; else document.querySelector('#mes-fiches')?.scrollIntoView({ behavior: 'smooth' }); }; }
    }
    // Tous les boutons « Modifier / Compléter mon profil » ouvrent le formulaire (9 déc. 2026 : seul le premier marchait).
    const ouvrirEdition = async () => {
      if (!lecture.courante()) return;
      const zone = box.querySelector('[data-profil-edition]');
      if (!zone) return;
      zone.hidden = false;
      const { monterFormulaire } = await import('/assets/annonces.js');
      if (!lecture.courante()) return;
      if (!zone.dataset.monte) { monterFormulaire(zone, { existant: p, token: session.access_token }); zone.dataset.monte = '1'; }
      zone.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    box.querySelectorAll('[data-profil-modifier]').forEach((b) => b.addEventListener('click', ouvrirEdition));
    // Arrivée par le lien « Compléter mon profil » (notification, swipe) : le formulaire s'ouvre tout seul.
    if (location.hash === '#modifier' || (location.hash === '#completer' && (p.incomplet || []).length)) {
      if (p.fiche_live) document.querySelector('#mes-fiches')?.scrollIntoView({ behavior: 'smooth' }); else setTimeout(ouvrirEdition, 300);
    }
    box.querySelectorAll('[data-voir-match]').forEach((b) => b.addEventListener('click', () => voirProfilMatch(Number(b.dataset.voirMatch), session)));
    // Arrivée depuis « C’est réciproque ! » (?voir=123) : le profil complet s’ouvre tout de suite.
    photosMatch.clear(); for (const m of p.matchs_lies || []) if (m.url) photosMatch.set(Number(m.ref), m.url);
    { const v = Number(new URLSearchParams(location.search).get('voir')); if (v && (p.matchs_lies || []).some((m) => Number(m.ref) === v) && !voirProfilMatch.fait) { voirProfilMatch.fait = true; voirProfilMatch(v, session); } }
    // Mes photos : visibles par moi seul·e ici, pour vérifier qu'elles sont bien arrivées. Jamais publiées.
    { const z = box.querySelector('[data-mes-photos]');
      if (z) appelProfil({ action: 'annonce_mes_photos' }, session).then(({ photos = [], medias = [], partage }) => {
        if (!lecture.courante()) return;
        if (!photos.length) return;
        // Une photo iPhone (HEIC) arrive bien, mais beaucoup de téléphones ne savent pas l'afficher : on le dit et on propose de la remplacer.
        const format = new Map(medias.map((m) => [m.url, m.mime]));
        const illisible = (u) => /hei[cf]/i.test(format.get(u) || '');
        const lisibles = photos.filter((u) => !illisible(u));
        // Ma photo, directement en haut de mon profil (Lamia, 17 nov. 2026). Visible par moi seul·e.
        const av = box.querySelector('[data-mon-avatar]'); if (av && lisibles[0]) { av.innerHTML = `<img src="${esc(lisibles[0])}" alt="Ma photo" draggable="false"><span>Ma photo · visible par moi seul·e</span>`; av.hidden = false; }
        z.innerHTML = `<h3><svg class="ico" aria-hidden="true"><use href="/icones.svg#camera"/></svg> Mes photos</h3>
          <p class="espace-mes-photos-grille">${medias.length ? medias.map((m) => (illisible(m.url) ? `<span class="photo-illisible"><strong>Photo bien reçue</strong> mais ton téléphone ne sait pas l’afficher (format iPhone). <button class="link-button" type="button" data-photo-changer="${esc(m.id)}">La remplacer</button></span>` : `<span class="photo-a-changer"><img src="${esc(m.url)}" alt="Ma photo" loading="lazy" data-photo-img="${esc(m.id)}"><button class="link-button" type="button" data-photo-changer="${esc(m.id)}">Remplacer cette photo</button></span>`)).join('') : photos.map((u) => `<img src="${esc(u)}" alt="Ma photo" loading="lazy">`).join('')}</p>
          <p class="aide"><svg class="ico" aria-hidden="true"><use href="/icones.svg#shield"/></svg> Elles sont privées : personne ne les voit dans le swipe ni sur le site. Seule la modération les voit pour vérifier ton profil${partage ? ', et ton match si vous êtes en relation et que tu as accepté de la transmettre' : ''}.</p><p role="status" data-photo-illisible-statut></p>`;
        // Image qui ne s'affiche pas (lien de 10 minutes expiré, format, réseau) : une phrase claire au lieu d'une image cassée.
        z.querySelectorAll('[data-photo-img]').forEach((img) => img.addEventListener('error', () => { img.outerHTML = '<span class="photo-illisible"><strong>Photo reçue</strong> mais elle ne s’affiche pas. Recharge la page ou remplace cette photo.</span>'; }));
        z.hidden = false;
      }).catch(() => {}); }
    box.querySelectorAll('[data-profil-dematcher]').forEach((bouton) => bouton.addEventListener('click', async (e) => {
      if (!confirm(`Mettre fin à ton match avec le profil n° ${bouton.dataset.profilDematcher} ? Une place se libère.`)) return;
      e.target.disabled = true;
      try { await appelProfil({ action: 'annonce_dematcher', ref: Number(bouton.dataset.profilDematcher) }, session); monProfil(session); }
      catch (err) { if (err.code === 'dematch_dans_discussion') { e.target.disabled = false; document.querySelector('[data-espace-discussion-bloc]')?.scrollIntoView({ behavior: 'smooth' }); alert('Vous avez une discussion ouverte : utilise le bouton « Dématcher » sous votre discussion, pour vous dire au revoir.'); return; } box.querySelector('[data-profil-statut]').textContent = 'Ça n’a pas fonctionné. Réessaie, ou écris à Lamia.'; e.target.disabled = false; }
    }));
    return p;
  } catch { if (!lecture.courante()) return null; box.innerHTML = '<p>Ton profil ne s’affiche pas pour le moment. Réessaie dans un instant.</p>'; if (!profilLu) erreurCoeursEnvoyes(session); return null; }
}

// Les demandes envoyées ont leur propre liste dans Mes cœurs. Le paiement n'envoie jamais une réinvitation.
let contexteCoeurs = null, brouillonReinvitation = null, utilisateurBrouillon = null;
let messageCoeurs = '', confirmationReinvitation = null;
const cleBrouillonReinvitation = (session) => `lfb-reinvitation-${session.user.id}`;
function lireBrouillonReinvitation(session) {
  if (utilisateurBrouillon === session.user.id) return brouillonReinvitation;
  utilisateurBrouillon = session.user.id; brouillonReinvitation = null; messageCoeurs = '';
  try {
    const b = JSON.parse(sessionStorage.getItem(cleBrouillonReinvitation(session)) || 'null');
    if (Number.isInteger(b?.ref) && b.ref > 0 && typeof b.message === 'string') brouillonReinvitation = { ref: b.ref, message: b.message.slice(0, 200), paiement: Boolean(b.paiement) };
  } catch { /* un brouillon absent ou illisible n'empêche pas de lire ses cœurs */ }
  return brouillonReinvitation;
}
function garderBrouillonReinvitation(session) {
  try {
    if (brouillonReinvitation) sessionStorage.setItem(cleBrouillonReinvitation(session), JSON.stringify(brouillonReinvitation));
    else sessionStorage.removeItem(cleBrouillonReinvitation(session));
    return true;
  } catch { return false; }
}
function statutCoeurs(texte) { messageCoeurs = texte; const st = $('[data-coeurs-statut]'); if (st) st.textContent = texte; }
function erreurCoeursEnvoyes(session) {
  const box = $('[data-coeurs-envoyes]'); if (!box) return;
  box.closest('section').hidden = false;
  if (contexteCoeurs?.session.user.id === session.user.id) {
    statutCoeurs('L’actualisation a échoué. Les états affichés peuvent avoir changé : réessaie avant d’agir.');
    box.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    box.querySelector('[data-coeurs-reessayer]')?.remove();
    const reessayer = document.createElement('button'); reessayer.type = 'button'; reessayer.className = 'btn btn-line'; reessayer.textContent = 'Réessayer l’actualisation';
    reessayer.dataset.coeursReessayer = '';
    reessayer.addEventListener('click', () => monProfil(session)); box.append(reessayer); return;
  }
  box.innerHTML = '<p role="status">Tes cœurs envoyés ne peuvent pas être chargés pour le moment. Cela ne signifie pas que ta liste est vide.</p><button class="btn btn-line" type="button" data-coeurs-reessayer>Réessayer</button>';
  box.querySelector('[data-coeurs-reessayer]').addEventListener('click', () => monProfil(session));
}
async function actualiserCoeurs(session, texte = '') {
  const profil = await monProfil(session);
  if (profil) statutCoeurs(texte);
  return profil;
}
async function confirmerPaiementReinvitation(session, recommencer = false) {
  const params = new URLSearchParams(location.search), id = params.get('session_id');
  if (params.get('reinvitation') !== '1' || params.get('paiement') !== 'ok' || !id || !/^cs_(live|test)_[\w]+$/.test(id)) return;
  if (confirmationReinvitation && !recommencer) return confirmationReinvitation;
  statutCoeurs('Vérification du paiement et de ton crédit de réinvitation…');
  confirmationReinvitation = (async () => {
    let paye = false;
    try {
      const r = await fetch('/api/preorder/', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify({ action: 'abonnement_confirmer', session_id: id }), signal: AbortSignal.timeout(20000) });
      const d = await r.json().catch(() => ({}));
      paye = r.ok && d.statut === 'paye' && d.type === 'reinvitation';
    } catch { /* le stock lu côté serveur reste la seule autorisation d'envoyer */ }
    const frais = await actualiserCoeurs(session);
    if (frais) statutCoeurs(paye && Number(frais.reinvitations) > 0 ? 'Paiement confirmé et crédit reçu. Ton mot est conservé : vérifie-le, puis confirme l’envoi de ta réinvitation.' : 'Le paiement est encore en cours de confirmation. Ton mot est conservé. Actualise le solde avant de continuer.');
  })();
  return confirmationReinvitation;
}
function coeursEnvoyes(p, session) {
  const box = $('[data-coeurs-envoyes]'); if (!box) return;
  box.closest('section').hidden = false;
  if (!p) { contexteCoeurs = null; box.innerHTML = '<p>Crée ou retrouve ton profil pour suivre tes cœurs envoyés.</p><a class="text-link" href="#mon-profil">Mon profil</a>'; return; }
  contexteCoeurs = { p, session };
  const liste = [...new Map((p.interets || []).map((i) => [i.id || `ref-${i.cible_ref}`, i])).values()], credits = Math.max(0, Number(p.reinvitations) || 0), peutPayer = p.reinvitation_payante_active === true && !window.LFB_PLAY && !p.algerie;
  const b = lireBrouillonReinvitation(session);
  const params = new URLSearchParams(location.search);
  if (b && params.get('reinvitation') === '1' && params.get('paiement') === 'annule') { b.paiement = false; garderBrouillonReinvitation(session); }
  const date = (v) => { const d = new Date(v); return v && Number.isFinite(d.getTime()) ? d.toLocaleDateString(({ en: 'en-GB', ar: 'ar-DZ' }[document.documentElement.lang] || 'fr-FR'), { day: 'numeric', month: 'long', year: 'numeric' }) : '—'; };
  const incluse = (i) => Boolean(i?.relancable?.inclus && Number(i.relancable.restantes) > 0);
  const boutonReinviter = (i) => i.relancable ? `<button class="btn btn-line" type="button" data-reinviter="${esc(i.cible_ref)}">${incluse(i) ? 'Réinviter · inclus' : credits > 0 ? 'Réinviter avec mon crédit' : 'Réinviter · 3 €'}</button>` : '';
  const lignes = liste.map((i) => {
    const etat = etatCoeurEnvoye(i);
    return `<tr><th scope="row" data-col="Profil">n° ${esc(i.cible_ref)}${i.coeur_anime || i.message_at || i.message ? `<details class="coeur-mot"><summary>Voir mon cœur</summary>${rendreCoeurAnime(i.message || "")}</details>` : ''}</th><td data-col="Envoyé le">${esc(date(i.created_at || i.date))}</td><td data-col="État"><strong class="coeur-etat is-${etat.code}">${esc(etat.titre)}</strong><small>${esc(etat.detail)}</small></td><td data-col="Actions">${i.annulable && i.id ? `<button class="btn btn-line" type="button" data-interet-annuler="${esc(i.id)}" data-ref="${esc(i.cible_ref)}">Annuler ma demande</button>` : ''}${boutonReinviter(i)}${i.statut === 'mis_en_relation' ? '<a class="text-link" href="#discussion">Voir mes discussions</a>' : ''}</td></tr>`;
  }).join('');
  const cible = b && liste.find((i) => Number(i.cible_ref) === b.ref && i.relancable);
  const envoiInclus = incluse(cible);
  const attentePaiement = Boolean(b?.paiement && credits === 0 && !envoiInclus && params.get('paiement') !== 'annule');
  const formulaire = cible ? `<form class="coeur-reinvitation" data-reinvitation-form><h3>Réinviter le profil n° ${esc(b.ref)}</h3><p>${envoiInclus ? 'Cette réinvitation est incluse dans ta formule.' : 'Une réinvitation coûte 3 €, avec ou sans mot.'} Elle permet de refaire une demande ; la personne reste libre de refuser.</p>
    <div data-reinvitation-apercu>${rendreCoeurAnime(b.message)}</div><label for="reinvitation-message">Ton mot (facultatif, inclus)<textarea id="reinvitation-message" name="message" maxlength="200" rows="3" placeholder="Quelques mots respectueux, sans numéro ni lien">${esc(b.message)}</textarea></label>
    ${envoiInclus ? `<p class="coeur-credit"><strong>${esc(cible.relancable.restantes)} réinvitation${Number(cible.relancable.restantes) > 1 ? 's' : ''} incluse${Number(cible.relancable.restantes) > 1 ? 's' : ''} restante${Number(cible.relancable.restantes) > 1 ? 's' : ''} pour ce profil.</strong> Aucun crédit acheté n’est utilisé.</p><button class="btn btn-ink" type="submit">Envoyer ma réinvitation incluse</button>` : credits > 0 ? `<p class="coeur-credit"><strong>${credits} crédit${credits > 1 ? 's' : ''} de réinvitation disponible${credits > 1 ? 's' : ''}.</strong> L’envoi utilise 1 crédit, sans nouveau paiement.</p><button class="btn btn-ink" type="submit">Envoyer ma réinvitation</button>` : attentePaiement ? '<p>Ton paiement attend sa confirmation. Aucun mot ne part avant ton accord et la réception du crédit.</p><button class="btn btn-line" type="button" data-reinvitation-actualiser>Actualiser le solde</button>' : peutPayer ? '<label class="annonce-case"><input type="checkbox" name="cgv" required> <span>J’accepte les <a class="text-link" href="/cgv/#abonnement" target="_blank" rel="noopener">conditions de vente</a> et je demande l’accès au service dès le paiement.</span></label><button class="btn btn-ink" type="submit">Réinviter · 3 €</button><small>Après le paiement, tu confirmeras toi-même ta réinvitation.</small>' : '<p>La réinvitation payante est indisponible pour le moment.</p><button class="btn btn-line" type="button" disabled>Réinviter · 3 €</button>'}
    <button class="link-button" type="button" data-reinvitation-fermer>Fermer le brouillon</button><p class="form-status" role="status" data-reinvitation-statut></p></form>` : b ? '<p class="coeur-brouillon">Ton brouillon est conservé, mais cette demande ne peut plus être réinvitée. Actualise les réponses avant de continuer.</p>' : '';
  box.innerHTML = `<p class="coeurs-solde">${liste.some(incluse) ? 'Des réinvitations sont incluses dans ta formule. ' : ''}Crédits de réinvitation achetés : <strong>${credits}</strong>${credits ? ' · un crédit est utilisé seulement lorsque tu confirmes un envoi hors de tes inclusions.' : peutPayer ? ' · hors de tes inclusions : 3 € la réinvitation, mot facultatif inclus.' : ' · l’achat de crédits est indisponible pour le moment.'}</p><p class="form-status" role="status" data-coeurs-statut>${esc(messageCoeurs || (params.get('paiement') === 'annule' && b ? 'Paiement annulé. Ton mot est conservé.' : ''))}</p>
    ${liste.length ? `<div class="coeurs-table-wrap"><table class="coeurs-table" aria-labelledby="coeurs-envoyes-titre"><thead><tr><th scope="col">Profil</th><th scope="col">Envoyé le</th><th scope="col">État</th><th scope="col">Actions</th></tr></thead><tbody>${lignes}</tbody></table></div>` : '<p>Aucun cœur envoyé pour le moment. <a class="text-link" href="/rencontres/swipe/">Découvrir les profils</a></p>'}${formulaire}`;
  ecouter(box, 'click', async (e) => {
    const annuler = e.target.closest('[data-interet-annuler]');
    if (annuler) {
      if (!confirm(`Annuler ta demande au profil n° ${annuler.dataset.ref} ?`)) return;
      annuler.disabled = true;
      try { await appelProfil({ action: 'annonce_interet_annuler', id: annuler.dataset.interetAnnuler }, session); await actualiserCoeurs(session, 'Ta demande est annulée.'); }
      catch (err) { await actualiserCoeurs(session); statutCoeurs(err.code === 'interet_non_annulable' ? 'La personne a déjà répondu ou l’état de la demande a changé. Elle ne peut plus être annulée ici.' : 'L’annulation n’a pas pu être confirmée. Actualise les réponses avant de réessayer.'); }
      return;
    }
    if (e.target.closest('[data-reinvitation-fermer]')) { brouillonReinvitation = null; garderBrouillonReinvitation(session); coeursEnvoyes(p, session); return; }
    if (e.target.closest('[data-reinvitation-actualiser]')) {
      if (params.get('reinvitation') === '1' && params.get('paiement') === 'ok' && params.get('session_id')) await confirmerPaiementReinvitation(session, true);
      else { const frais = await actualiserCoeurs(session); if (frais) statutCoeurs(Number(frais.reinvitations) > 0 ? 'Ton crédit est disponible. Vérifie ton mot, puis confirme l’envoi.' : 'Aucun crédit confirmé pour le moment. Ton mot est conservé.'); }
    }
  });
  const form = box.querySelector('[data-reinvitation-form]');
  if (form) {
    form.elements.message.addEventListener('input', () => { b.message = form.elements.message.value; garderBrouillonReinvitation(session); form.querySelector('[data-reinvitation-apercu]').innerHTML = rendreCoeurAnime(b.message); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); const st = form.querySelector('[data-reinvitation-statut]'), texte = form.elements.message.value.trim();
      if (texte.length > 200) { st.textContent = 'Ton mot peut contenir 200 caractères maximum.'; return; }
      b.message = texte;
      const boutons = [...form.querySelectorAll('button')]; boutons.forEach((x) => { x.disabled = true; });
      try {
        if (envoiInclus || credits > 0) {
          st.textContent = 'Envoi de ta réinvitation…';
          await appelProfil({ action: 'annonce_relancer', ref: b.ref, message: texte }, session);
          brouillonReinvitation = null; garderBrouillonReinvitation(session);
          await actualiserCoeurs(session, 'Ta réinvitation et ton mot sont envoyés. La réponse reste en attente.');
        } else {
          if (attentePaiement) return;
          if (!peutPayer) { st.textContent = 'La réinvitation est indisponible pour le moment.'; return; }
          if (!form.elements.cgv?.checked) { st.textContent = 'Accepte les conditions de vente pour ouvrir le paiement.'; return; }
          b.paiement = true;
          if (!garderBrouillonReinvitation(session)) { b.paiement = false; st.textContent = 'Ton brouillon n’a pas pu être conservé. Le paiement n’a pas été ouvert.'; return; }
          st.textContent = 'Ouverture du paiement de 3 €…';
          const r = await fetch('/api/preorder', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify({ action: 'abonnement_payer', unite: 'reinvitation', ref: b.ref, cgv_accepted: true }), signal: AbortSignal.timeout(20000) });
          const d = await r.json().catch(() => ({}));
          if (!r.ok || !d.url) throw Object.assign(new Error(d.error || 'temporary_failure'), { code: d.error });
          location.href = d.url;
        }
      } catch (err) {
        b.paiement = false; garderBrouillonReinvitation(session);
        const erreurs = { reinvitation_requise: 'Aucun crédit disponible : actualise ton solde avant de continuer.', reinvitation_disponible: 'Tu as déjà un crédit : actualise ton solde pour l’utiliser sans payer à nouveau.', interet_non_relancable: 'Cette demande a changé et ne peut plus être réinvitée. Actualise les réponses.', profil_indisponible: 'Ce profil n’est plus disponible pour cette demande.', message_vide: 'Ton mot est facultatif et limité à 200 caractères, sans numéro ni lien.', paiement_indisponible: 'Le paiement n’est pas disponible pour le moment. Ton mot est conservé.' };
        const texteErreur = erreurs[err.code] || 'L’opération n’a pas pu être confirmée. Ton mot est conservé : actualise les réponses avant de réessayer.';
        st.textContent = texteErreur;
        if (err.code !== 'message_vide') await actualiserCoeurs(session, texteErreur);
      } finally { boutons.forEach((x) => { x.disabled = false; }); }
    });
  }
  if (b && params.get('reinvitation') === '1' && params.get('paiement') && !confirmationReinvitation) { if (b) location.hash = 'coeurs-envoyes'; confirmerPaiementReinvitation(session); }
}
document.addEventListener('click', (e) => {
  const bouton = e.target.closest('[data-reinviter]'); if (!bouton || !contexteCoeurs) return;
  const { p, session } = contexteCoeurs, ref = Number(bouton.dataset.reinviter);
  if (!p.interets?.some((i) => Number(i.cible_ref) === ref && i.relancable)) return;
  const precedent = lireBrouillonReinvitation(session);
  brouillonReinvitation = precedent?.ref === ref ? precedent : { ref, message: '', paiement: false };
  garderBrouillonReinvitation(session); location.hash = 'coeurs-envoyes'; coeursEnvoyes(p, session);
  $('[data-reinvitation-form] textarea')?.focus();
});

// Suivi : mises en relation offertes et du mois, speed datings inclus, demandes envoyées.
// « coeur » : ancienne formule (supprimée le 31/10/2026), gardée pour un éventuel ancien abonnement.
const QUOTAS = { coeur: { nom: 'Cœur', mises: 3, sd: 1 }, passion: { nom: 'Passion', mises: null, sd: 1 }, prestige: { nom: 'Prestige', mises: null, sd: 2 } };
const ETAT_DEMANDE = { mis_en_relation: 'Match en cours', en_reserve: 'En réserve', pas_compatible: 'Sans suite', dematche: 'Match terminé' };
const FIN_DEMANDE = { autre: 'Non de sa part', moi: 'Non de ta part', lamia: 'Annulée', indispo: 'Plus disponible' };
async function suivi(el, p, session) {
  const lecture = lecturesEspace.capturer(session);
  const etat = await etatAbo;
  if (!lecture.courante() || !el || el.isConnected === false) return;
  const a = etat?.abonnement, q = a ? QUOTAS[a.formule] : null, u = etat?.unites || {};
  const s = p.suivi || { mises_total: 0, mises_mois: 0 };
  // Formules du 15 nov. 2026 : matchs illimités, seul le nombre de matchs en même temps change. Court et à jour.
  const FORMULES = { decouverte: { nom: 'Découverte', prix: 'gratuite', jours: 7, sd: 0 }, passion: { nom: 'Passion', prix: '9 € par mois', jours: 14, sd: 1 }, prestige: { nom: 'Prestige', prix: 'abonnement', jours: null, sd: 2 }, coeur: { nom: 'Cœur', prix: 'ancienne formule', jours: 7, sd: 1 } };
  const cle = a?.formule && FORMULES[a.formule] ? a.formule : (p.matchs?.formule && FORMULES[p.matchs.formule] ? p.matchs.formule : 'decouverte');
  const f = FORMULES[cle];
  const lignes = [
    p.matchs ? `<li><strong>Matchs en cours</strong> : ${esc(p.matchs.actifs)}${capaciteMatchs(p.matchs) ? ` · capacité de ${esc(capaciteMatchs(p.matchs))} en même temps` : ''}</li>` : '',
    p.matchs?.au_revoir_nombre ? `<li><strong>Échanges d’au revoir</strong> : ${esc(p.matchs.au_revoir_nombre)} · les matchs correspondants sont terminés</li>` : '',
    `<li><strong>Durée de discussion incluse</strong> : ${f.jours ? `${f.jours} jours` : 'sans limite de durée'}</li>`,
    f.sd ? `<li><strong>Speed dating</strong> : ${f.sd} inclus par mois</li>` : '',
    u.mise_en_relation || u.speed_dating ? `<li><strong>Achetés à l’unité</strong> : ${u.mise_en_relation || 0} place(s) de match · ${u.speed_dating || 0} place(s) de speed dating</li>` : '',
  ].filter(Boolean).join('');
  // Un vrai bouton pour s'abonner (15 déc. 2026 : le petit lien « Voir les formules » passait inaperçu).
  const changer = window.LFB_PLAY || p.algerie ? '' : cle === 'decouverte' ? ` <a class="po-btn" href="/abonnement/">Passer à Passion ou Prestige</a>` : ` <a class="text-link" href="/abonnement/">Changer</a>`;
  const badgeFormule = `<p class="espace-formule is-${esc(cle)}">Ta formule : <strong>${esc(f.nom)}</strong> <small>(${esc(f.prix)})</small>${changer}</p>`;
  const demandes = '<p><a class="text-link" href="#coeurs-envoyes">Retrouver mes cœurs envoyés et leurs réponses</a></p>';
  const heure = (d) => new Date(d).toLocaleTimeString(({ en: 'en-GB', ar: 'ar-DZ' }[document.documentElement.lang] || 'fr-FR'), { hour: '2-digit', minute: '2-digit' });
  // Une photo par match en cours. Pas d'achat dans l'appli Play, ni depuis l'Algérie (paiement en ligne impossible).
  const peutPayer = !window.LFB_PLAY && !p.algerie;
  const unePhoto = (pm) => {
    const titre = `<h3><svg class="ico" aria-hidden="true"><use href="/icones.svg#camera"/></svg> La photo de ton match (profil n° ${esc(pm.ref)})</h3>`;
    if (pm.url) return `${titre}<img class="espace-photo-match" src="${esc(pm.url)}" alt="Photo de ton match" loading="lazy"><p><small>${pm.jusqu_a ? `Visible jusqu’à ${esc(heure(pm.jusqu_a))}. ` : ''}Rien que pour toi : merci de ne pas la partager.</small></p>`;
    if (pm.accepte === false) return `${titre}<p>Ton match n’a pas (encore) accepté de transmettre sa photo.</p>`;
    // Deux choix côte à côte (Lamia, 28 nov. 2026) : cette photo, ou toutes les photos avec Passion.
    if (pm.achetable && peutPayer) return `${titre}<p>Ton match accepte de te montrer sa photo.</p><p class="espace-photo-choix"><a class="po-btn" href="/abonnement/?formule=passion">Toutes les photos de mes matchs · Passion 9 €/mois</a></p><p><small>Ou seulement cette photo, pendant 1 heure :</small></p><label class="annonce-case"><input type="checkbox" data-photo-cgv="${esc(pm.ref)}"> <span>J’accepte les <a href="/cgv/#abonnement" target="_blank">conditions de vente</a> et je demande que l’heure commence dès le paiement.</span></label><p><button class="btn btn-line" type="button" data-photo-acheter="${esc(pm.ref)}">Cette photo · 3 €</button></p><p class="form-status" data-photo-statut="${esc(pm.ref)}"></p>`;
    if (!pm.inclus) return `${titre}<p>Avec <strong>Passion</strong>, tu vois les photos de tes matchs, s’ils ou elles acceptent.</p><p class="espace-photo-choix"><a class="po-btn" href="/abonnement/?formule=passion">Voir les photos · Passion 9 €/mois</a></p>`;
    return `${titre}<p>Elle t’est transmise dès que possible.</p>`;
  };
  const blocPhoto = (p.matchs_lies || []).map(unePhoto).join('');
  const cp = p.choisi_par || { nombre: 0, refs: [] };
  const blocChoisi = !cp.nombre ? '' : cp.inclus
    ? `<h3><svg class="ico" aria-hidden="true"><use href="/icones.svg#heart"/></svg> Qui t’a choisi·e</h3><p>${cp.refs.map((r) => `<strong>n° ${esc(r)}</strong>`).join(', ')} : ${cp.nombre > 1 ? 'ces profils sont' : 'ce profil est'} en tête de ton <a class="text-link" href="/rencontres/swipe/">swipe</a>. Choisis-${cp.nombre > 1 ? 'les' : 'le'} à ton tour pour un intérêt réciproque.</p>`
    : `<h3><svg class="ico" aria-hidden="true"><use href="/icones.svg#heart"/></svg> ${cp.nombre} personne${cp.nombre > 1 ? 's t’ont' : ' t’a'} choisi·e</h3>${p.essai_passion && !window.LFB_PLAY ? `<p>${boutonEssai('Découvre qui : 7 jours de Passion offerts')}</p>` : ''}<p>Découvre qui avec la formule <a class="text-link" href="/abonnement/?formule=passion">Passion</a>${peutPayer ? ', ou pour 2 € pendant 24 heures' : ''}.</p>${peutPayer ? boutonService('qui_choisi', 'Voir qui t’a choisi·e pendant 24 heures', '2 €', 'Voir qui · 2 €') : ''}`;
  const finAvant = p.en_avant_jusqu_a ? new Date(p.en_avant_jusqu_a).toLocaleDateString(({ en: 'en-GB', ar: 'ar-DZ' }[document.documentElement.lang] || 'fr-FR'), { day: 'numeric', month: 'long' }) : '';
  const blocAvant = finAvant ? `<h3><svg class="ico" aria-hidden="true"><use href="/icones.svg#star"/></svg> Ton profil est mis en avant</h3><p>En tête du swipe jusqu’au ${esc(finAvant)}.</p>` : peutPayer ? `<h3><svg class="ico" aria-hidden="true"><use href="/icones.svg#star"/></svg> Mets ton profil en avant</h3><p>7 jours en tête du swipe.</p>${boutonService('profil_avant', 'Profil mis en avant pendant 7 jours', '5 €', 'Mettre en avant · 5 €')}` : '';
  // Passage en live (1er janv. 2027) : à côté de la mise en avant, sans photo ou avec photo.
  const blocLive = peutPayer ? `<h3><svg class="ico" aria-hidden="true"><use href="/icones.svg#live"/></svg> Passe dans le live de Lamia</h3><p>Lamia présente ton profil en priorité à son prochain live, sans prénom ni contact.</p>${boutonService('live_priorite', 'Présenté·e dans le live, sans photo', '5 €', 'En live sans photo · 5 €')}${boutonService('live_photo', 'Présenté·e dans le live avec ta photo', '9 €', 'En live avec photo · 9 €')}` : '';
  el.innerHTML = `<h3>Mon suivi</h3>${badgeFormule}<ul>${lignes}</ul>${blocChoisi}${blocAvant}${blocLive}${blocPhoto}${vitrinePrivileges(cle, { play: Boolean(window.LFB_PLAY), algerie: Boolean(p.algerie) })}${p.essai_passion && !window.LFB_PLAY && !cp.nombre ? `<p class="privileges-essai">${boutonEssai()}</p>` : ''}${window.LFB_PLAY ? '<div data-play-offres></div>' : ''}${blocParrainage(p.parrainage)}
    <p><a class="po-btn" href="/rencontres/swipe/"><svg class="ico" aria-hidden="true"><use href="/icones.svg#heart"/></svg> Swiper les profils</a></p>
    <h3>Mes cœurs</h3>${demandes}`;
  if (window.LFB_PLAY) offresPlay().then((l) => { const z = el.querySelector('[data-play-offres]'); const h = offresPlayHtml(l, cle); if (z && h) z.innerHTML = vitrinePrivileges(cle, { algerie: true }) + h; });
  el.querySelectorAll('[data-photo-acheter]').forEach((b) => b.addEventListener('click', async () => {
    const ref = b.dataset.photoAcheter, st = el.querySelector(`[data-photo-statut="${ref}"]`);
    if (!el.querySelector(`[data-photo-cgv="${ref}"]`)?.checked) { st.textContent = 'Coche la case des conditions de vente pour continuer.'; return; }
    b.disabled = true; st.textContent = 'Ouverture du paiement…';
    try {
      const { data } = await supabase.auth.getSession();
      const r = await fetch('/api/preorder', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token}` }, body: JSON.stringify({ action: 'abonnement_payer', unite: 'photo_match', ref: Number(ref), cgv_accepted: true }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.url) { location.href = d.url; return; }
      st.textContent = d.error === 'photo_indisponible' ? 'Cette photo n’est pas disponible : ton match l’a peut-être retirée.' : 'Le paiement n’a pas pu s’ouvrir. Réessaie dans un instant.';
    } catch { st.textContent = 'Le paiement n’a pas pu s’ouvrir. Réessaie dans un instant.'; }
    b.disabled = false;
  }));
}

// Abonnement « Trouve ton âme sœur » : formule en cours, achats à l'unité, gestion (résiliation) chez Stripe.
const NOMS_FORMULES = { coeur: 'Cœur', passion: 'Passion', prestige: 'Prestige' };
const ETATS_ABO = { actif: 'Actif', impaye: 'Paiement à régulariser', en_attente: 'En attente', suspendu: 'Suspendu' };
function monAbonnement(etat, session) {
  const box = document.querySelector('[data-espace-abonnement]');
  const lecture = lecturesEspace.capturer(session);
  if (!box || !lecture.courante()) return;
  const a = etat?.abonnement, u = etat?.unites || {};
  const date = (d) => new Date(d).toLocaleDateString(({ en: 'en-GB', ar: 'ar-DZ' }[document.documentElement.lang] || 'fr-FR'), { day: 'numeric', month: 'long', year: 'numeric' });
  const unites = [u.mise_en_relation ? `${u.mise_en_relation} mise(s) en relation` : '', u.speed_dating ? `${u.speed_dating} place(s) de speed dating` : ''].filter(Boolean).join(' · ');
  if (a?.offert) { box.innerHTML = `<article class="espace-achat"><div><p class="event-date">Offerte par Lamia</p><h3>Formule ${esc(NOMS_FORMULES[a.formule] || a.formule)}</h3><p>${a.raison === 'moderateur' ? 'Merci d’être là, ami·e de Lamia ' : ''}Rien à payer.</p>${unites ? `<p>À l’unité : ${esc(unites)}</p>` : ''}</div></article>`; return; }
  box.innerHTML = a
    ? `<article class="espace-achat"><div><p class="event-date">Abonnement ${a.periode === 'an' ? 'annuel' : 'mensuel'}</p><h3>Formule ${esc(NOMS_FORMULES[a.formule] || a.formule)}</h3>
        <p>${esc(ETATS_ABO[a.statut] || a.statut)}${a.fin_periode ? ` · ${a.resiliation_prevue ? 'se termine le' : 'prochaine échéance le'} ${esc(date(a.fin_periode))}` : ''}</p>${unites ? `<p>À l’unité : ${esc(unites)}</p>` : ''}</div>
        <div class="espace-achat-droite"><button class="btn btn-ink" type="button" data-gerer-abo>${a.resiliation_prevue ? 'Gérer mon abonnement' : 'Me désabonner ou changer'}</button></div></article><p class="aide">${a.resiliation_prevue ? 'Ta résiliation est enregistrée : rien ne sera plus prélevé.' : 'Pour te désabonner : touche ce bouton, puis « Annuler l’abonnement » sur la page sécurisée de Stripe. Ta formule reste active jusqu’à la fin de la période déjà payée.'}</p><p class="form-status" data-gerer-statut></p>`
    : `<p>${unites ? `À l’unité : ${esc(unites)}. ` : ''}Formule Découverte (gratuite) : 1 match en cours à la fois. <a class="text-link" href="/abonnement/">Voir les formules</a></p>`;
  box.querySelector('[data-gerer-abo]')?.addEventListener('click', async (e) => {
    // Abonnement pris dans l'appli Google Play : il se gère dans Google Play (30 déc. 2026).
    if (a?.source === 'play') { location.href = `https://play.google.com/store/account/subscriptions?sku=${encodeURIComponent(a.formule)}&package=com.lamiafemmeberbere.lfb`; return; }
    if (!lecture.courante()) return;
    const st = box.querySelector('[data-gerer-statut]'); e.target.disabled = true; st.textContent = 'Ouverture…';
    try {
      const r = await fetch('/api/preorder', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify({ action: 'abonnement_gerer' }) });
      const d = await r.json().catch(() => ({}));
      if (!lecture.courante()) return;
      if (r.ok && d.url) { location.href = d.url; return; }
      throw new Error();
    } catch { if (!lecture.courante()) return; st.textContent = 'La gestion de l’abonnement n’a pas pu s’ouvrir. Écris à Lamia depuis les Confidences.'; e.target.disabled = false; }
  });
}

boutonsSociaux(supabase, { url: 'https://tybwvxinigahhntfeeur.supabase.co', cle: 'sb_publishable_hhPNMz5NsJJQW5OVEXG19A_ApmOIAzc', zone: $('[data-connexion-sociale]'), retour: '/mon-espace/', onErreur: () => say($('[data-espace-status]'), 'La connexion avec ce compte n’a pas fonctionné. Réessaie, ou utilise ton email.', true) });

$('[data-espace-login]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target), st = $('[data-espace-status]');
  say(st, 'Un instant…');
  const { error } = await supabase.auth.signInWithPassword({ email: f.get('email'), password: f.get('password') });
  if (error) return say(st, /Invalid login/i.test(error.message) ? 'Email ou mot de passe incorrect.' : /not confirmed/i.test(error.message) ? 'Ton adresse n’est pas encore confirmée.' : 'La connexion n’a pas fonctionné. Réessaie.', true);
  say(st, '');
  render();
});

$('[data-espace-reset]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target), st = $('[data-reset-status]');
  // Connexion sans mot de passe : un lien par email (le lien connecte directement ; le mot de passe se change ensuite dans l'espace).
  // Le lien part par l'email du site (pas de limite « trop de demandes » partagée par tout le site).
  say(st, 'Un instant…');
  let rep;
  try { rep = await api({ action: 'annonce_lien_connexion', email: String(f.get('email')).trim(), retour: 'espace', langue: document.documentElement.lang, en: document.documentElement.lang === 'en' }); }
  catch (err) { return say(st, err.code === 'trop_de_demandes' ? 'Plusieurs liens sont déjà partis pour cette adresse. Regarde dans tes emails (et les courriers indésirables), ou réessaie dans une heure.' : err.code === 'email_invalide' ? 'Vérifie ton adresse email.' : err.code === 'envoi_impossible' ? 'Nos emails sont retardés pour le moment. Ton inscription est bien enregistrée : réessaie de demander ton lien plus tard (ce soir ou demain) ou écris à Lamia sur ses réseaux.' : 'L’envoi n’a pas fonctionné. Réessaie dans un instant.', true); }
  if (rep && rep.existe === false) return say(st, 'Aucun espace n’existe avec cet email. Crée-le juste en dessous, c’est rapide.', true);
  say(st, 'C’est parti ! Ouvre l’email que tu viens de recevoir et clique sur le lien (pense aux courriers indésirables).');
});

$('[data-espace-newpass]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target), st = $('[data-newpass-status]');
  const { error } = await supabase.auth.updateUser({ password: f.get('password') });
  if (error) return say(st, /different|same/i.test(error.message) ? 'C’est déjà ton mot de passe actuel : tu es connecté·e, tu peux continuer.' : /weak|least|characters/i.test(error.message) ? 'Mot de passe trop simple : 8 caractères minimum, avec des lettres et des chiffres.' : /session|expired|jwt/i.test(error.message) ? 'Le lien a expiré. Redemande un lien de connexion.' : 'Le mot de passe n’a pas été enregistré. Réessaie.', true);
  recovering = false;
  render();
});

// Déconnexion fiable : on efface la session de ce navigateur même si le serveur ne répond pas.
// Deux boutons : en haut de chaque écran de Mon espace et dans « Mon compte ».
document.querySelectorAll('[data-espace-logout]').forEach((b) => b.addEventListener('click', async (e) => {
  if (!confirm('Tu restes connecté·e même en fermant l’appli. Te déconnecter quand même ?')) return;
  e.currentTarget.disabled = true;
  e.currentTarget.textContent = 'Déconnexion…';
  synchroniserSessionEspace(null, { forcer: true });
  effacerCouple();
  try { await Promise.race([supabase.auth.signOut({ scope: 'local' }), new Promise((r) => setTimeout(r, 3000))]); } catch { /* on nettoie quand même */ }
  try { Object.keys(localStorage).filter((k) => k.startsWith('sb-')).forEach((k) => localStorage.removeItem(k)); } catch { /* stockage indisponible */ }
  location.replace(`${['en', 'ar', 'kab'].includes(document.documentElement.lang) ? `/${document.documentElement.lang}` : ''}/mon-espace/`);
}));

$('[data-espace-mdp]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target), st = $('[data-mdp-status]');
  if (f.get('password') !== f.get('password2')) return say(st, 'Les deux mots de passe ne sont pas identiques.', true);
  say(st, 'Un instant…');
  const { error } = await supabase.auth.updateUser({ password: f.get('password') });
  if (error) return say(st, /different|same/i.test(error.message) ? 'Choisis un mot de passe différent de l’actuel.' : /reauth|recent/i.test(error.message) ? 'Par sécurité, déconnecte-toi puis reconnecte-toi avant de changer ton mot de passe.' : 'Le mot de passe n’a pas été enregistré (8 caractères minimum).', true);
  e.target.reset();
  say(st, 'C’est enregistré : ton nouveau mot de passe est actif.');
});

const naissanceInscription = $('[data-espace-signup] [name=birth_date]');
if (naissanceInscription) naissanceInscription.max = dateMajorite();
$('[data-espace-signup]').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (creationCompteEnCours || redirectionCompteEnCours) return;
  const f = new FormData(e.target), st = $('[data-signup-status]');
  if (!f.get('legal_accepted')) return say(st, 'Confirme que tu as 18 ans ou plus et que tu acceptes les Conditions d’utilisation après lecture de la Politique de confidentialité.', true);
  const naissance = verifierNaissance(String(f.get('birth_date') || ''));
  if (!naissance.ok) return say(st, naissance.error === 'mineur' ? 'Tu dois avoir 18 ans ou plus pour créer ton compte.' : 'Vérifie ta date de naissance.', true);
  let destination = retourCompte(new URLSearchParams(location.search).get('retour'));
  try { destination ||= retourCompte(localStorage.getItem('lfb-retour')); } catch { /* stockage indisponible */ }
  destination ||= '/mon-espace/';
  const bouton = e.target.querySelector('[type=submit]');
  creationCompteEnCours = true; if (bouton) bouton.disabled = true;
  say(st, 'Création de ton compte…');
  try {
    await creerCompte({ email: String(f.get('email')).trim(), password: String(f.get('password')), prenom: String(f.get('first_name')).trim(), source: 'mon-espace', birth_date: String(f.get('birth_date')), majeur: true, conditions: true });
    const { error } = await supabase.auth.signInWithPassword({ email: String(f.get('email')).trim(), password: String(f.get('password')) });
    if (error) return say(st, 'Ton compte est créé : connecte-toi avec ton e-mail et ton mot de passe.');
    redirectionCompteEnCours = true;
    try { localStorage.removeItem('lfb-retour'); } catch { /* stockage indisponible */ }
    say(st, 'Ton compte est créé. Ouverture de ton espace…'); e.target.reset(); location.assign(destination);
  } catch (err) {
    if (err.code === 'confirmation_requise') return say(st, err.message);
    return say(st, err.code === 'compte_existe' ? 'Un compte TAYRI existe déjà avec cet e-mail : connecte-toi, ou reçois un lien pour choisir ton mot de passe.' : err.code === 'trop_de_demandes' ? 'Plusieurs comptes viennent d’être créés depuis cette connexion. Réessaie dans une heure.' : err.code === 'mot_de_passe' ? 'Ce mot de passe est trop simple ou trop connu. Choisis-en un autre, d’au moins 8 caractères.' : err.code === 'email_invalide' ? 'Vérifie ton adresse e-mail.' : ['adulthood_required', 'terms_required'].includes(err.code) ? 'Confirme ta majorité et l’acceptation des Conditions d’utilisation.' : 'La création n’a pas fonctionné. Réessaie.', true);
  } finally {
    creationCompteEnCours = false; if (bouton) bouton.disabled = false;
  }
});

// Arrivée par un lien « nouveau mot de passe » : le formulaire s'affiche tout de suite, sans attendre la connexion.
if (/[#&]type=recovery\b/.test(location.hash)) recovering = true;
// Lien expiré ou déjà utilisé : on le dit, et on propose d'en recevoir un nouveau.
if (/[#&]error_code=otp_expired\b/.test(location.hash)) {
  const st = $('[data-reset-status]');
  say(st, 'Ce lien a expiré ou a déjà servi. Écris ton email ici pour en recevoir un nouveau.', true);
  st?.closest('details')?.setAttribute('open', '');
  st?.closest('form')?.scrollIntoView({ block: 'center' });
  history.replaceState(null, '', location.pathname);
}
let compteAffiche = null;
supabase.auth.onAuthStateChange((event, session) => {
  if (session && session.user?.id === compteAffiche && event !== 'PASSWORD_RECOVERY' && photoEnCours()) { renduDiffere = true; return; }
  compteAffiche = session?.user?.id || null;
  synchroniserSessionEspace(session);
  if (event === 'PASSWORD_RECOVERY') recovering = true;
  if (!session) effacerCouple(); else lireCouple(session.user?.id);
  render();
});
render();

// Fiche créée en live avec Lamia, reliée à ce compte depuis le lien personnel.
const ETAT_FICHE = { confirmee: 'Confirmée : visible sur le site, anonyme', en_attente: 'Visible sur le site, en attente de ta confirmation', a_modifier: 'À corriger par toi : clique sur « Modifier mon annonce »', retiree: 'Retirée du site' };
async function mesFiches(session) {
  const box = document.querySelector('[data-espace-fiches]');
  if (!box) return;
  const lecture = lecturesEspace.commencer(session, 'fiches');
  if (!lecture.courante()) return;
  try {
    const { fiches = [] } = await appelProfil({ action: 'annonce_mes_fiches_outil' }, session);
    if (!lecture.courante()) return;
    // « Modifier mon profil » mène droit au formulaire de la fiche : un seul geste.
    if (fiches[0]?.lien) { window.lfbModifierFiche = `${fiches[0].lien}#modifier`; document.querySelectorAll('a[href="#mes-fiches"]').forEach((x) => { x.href = window.lfbModifierFiche; x.setAttribute('data-lien-fiche-prive', ''); }); }
    // Fiche créée en live reliée à ce compte : pas besoin d'inviter à « confier un profil ».
    if (fiches.length) { const sans = document.querySelector('[data-sans-profil]'); if (sans) sans.remove(); else setTimeout(() => { if (lecture.courante()) document.querySelector('[data-sans-profil]')?.remove(); }, 1500); }
    box.innerHTML = fiches.map((f) => `<article class="espace-achat"><div><p class="event-date">Fiche n° ${esc(f.ref)} · créée en live avec Lamia</p><h3>${esc(ETAT_FICHE[f.etat] || f.etat)}</h3>
      <p>${esc([f.age && `${f.age} ans`, f.ville, f.pays].filter(Boolean).join(' · '))}</p>
      <p><svg class="ico" aria-hidden="true"><use href="/icones.svg#mail"/></svg> <strong>${esc(f.interets.total)}</strong> personne(s) intéressée(s)${f.interets.mis_en_relation ? ` · ${esc(f.interets.mis_en_relation)} mise(s) en relation` : ''}${f.interets.dernier ? ` · dernier intérêt le ${esc(new Date(f.interets.dernier).toLocaleDateString(({ en: 'en-GB', ar: 'ar-DZ' }[document.documentElement.lang] || 'fr-FR'), { day: 'numeric', month: 'long' }))}` : ''}</p></div>
      <div class="espace-achat-droite"><a class="btn btn-ink" href="${esc(f.lien)}">Voir ma fiche</a> <a class="btn btn-line" href="${esc(f.lien)}#modifier">Modifier mon profil</a></div></article>`).join('');
  } catch { if (!lecture.courante()) return; box.innerHTML = ''; }
}

// Une différence avec ce que la personne cherche : une ligne rouge sur le profil, jamais une question ni un blocage.
const ligneDifference = (d) => (Array.isArray(d) && d.length ? `<p class="espace-diff-ligne">${d.map((p) => esc(p)).join(' ')}</p>` : '');
// Profils proposés par Lamia (depuis son outil) : fiche anonyme et réponse oui / non.
// « Voir son profil » sur chaque demande reçue (Lamia, 16 nov. 2026) : le profil complet, comme dans le swipe, avec les différences en rouge.
const fichesVues = new Map();
const boutonVoirProfil = (f, diffs) => { fichesVues.set(String(f.ref), { f, diffs }); return `<p class="interet-voir"><button type="button" class="btn btn-line" data-voir-profil="${esc(f.ref)}"><svg class="ico" aria-hidden="true"><use href="/icones.svg#user"/></svg> Voir son profil</button></p>`; };
function ouvrirProfil(ref) {
  const x = fichesVues.get(String(ref));
  if (!x) return;
  const { f, diffs } = x, femme = f.genre === 'femme', mr = metierEtReligion(f);
  const ages = f.age_min || f.age_max ? ` (${f.age_min || 18} à ${f.age_max || 99} ans)` : '';
  const tags = (f.caracteristiques || []).slice(0, 10);
  document.querySelector('.espace-profil-fenetre')?.remove();
  const d = document.createElement('div');
  d.className = 'espace-profil-fenetre'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', `Profil n° ${f.ref}`);
  d.innerHTML = `<div class="espace-profil-boite">
    <button type="button" class="espace-profil-fermer" data-fermer aria-label="Fermer">✕</button>
    <p class="annonce-ref">Profil n° ${esc(f.ref)}</p>${badgesProfil(f)}
    <h2>${femme ? 'Une femme' : 'Un homme'}${f.age ? `, ${esc(f.age)} ans` : ''}</h2>
    ${ligneDifference(diffs)}
    <p class="annonce-lieu">${esc([f.ville, f.pays && lib(f.pays), f.situation && lib(f.situation)].filter(Boolean).join(' · '))}</p>
    ${origineLisible(f.origine) || f.village ? `<p class="annonce-origine"><b>${esc([origineLisible(f.origine), f.village && `de ${f.village}`].filter(Boolean).join(' · '))}</b></p>` : ''}
    ${mr.metier ? `<p>${esc(mr.metier)}</p>` : ''}${mr.religion ? `<p>${esc(mr.religion)}</p>` : ''}
    ${secteurLisible(f.secteur) ? `<p><strong>Cherche en :</strong> ${esc(secteurLisible(f.secteur))}</p>` : ''}
    ${tags.length ? `<p class="annonce-tags">${tags.map((t) => `<span>${esc(lib(t))}</span>`).join('')}</p>` : ''}
    ${f.profil ? `<h3>Qui je suis</h3><p data-membre>${esc(f.profil)}</p>` : ''}
    ${f.recherche ? `<h3>Qui je cherche${esc(ages)}</h3><p data-membre>${esc(f.recherche)}</p>` : ''}
    ${foiEtVie(f).replace(/<h4>/g, '<h3>').replace(/<\/h4>/g, '</h3>')}
    <p><button type="button" class="btn btn-ink" data-fermer>Revenir à la demande</button></p></div>`;
  document.body.appendChild(d);
  d.querySelector('[data-fermer]').focus();
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-fermer]')) d.remove(); });
  document.addEventListener('keydown', function esc_(e) { if (e.key === 'Escape') { d.remove(); document.removeEventListener('keydown', esc_); } });
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-voir-profil]'); if (b) ouvrirProfil(b.dataset.voirProfil); });

// Match en direct : la personne en match dit si elle veut être prévenue quand Lamia lui trouve quelqu'un en live.
async function matchLive(session) {
  const box = document.querySelector('[data-espace-matchlive]');
  if (!box) return;
  const sec = box.closest('section');
  let etat;
  try { etat = await appelProfil({ action: 'annonce_match_live_etat' }, session); } catch { return; }
  if (!etat?.demande) return;
  const afficher = () => {
    sec.hidden = false;
    box.innerHTML = `<p class="interet-boutons"><button type="button" class="btn ${etat.choix === true ? 'btn-ink' : 'btn-line'}" data-matchlive="oui">Oui, prévenez-moi</button><button type="button" class="btn ${etat.choix === false ? 'btn-ink' : 'btn-line'}" data-matchlive="non">Non, pas pendant mon match</button></p>
      <p class="aide">${etat.choix === true ? 'C’est noté : tu seras prévenu(e) si Lamia te trouve quelqu’un en live.' : etat.choix === false ? 'C’est noté : Lamia ne te proposera personne tant que tu es en match. Tu peux changer d’avis quand tu veux.' : 'Tu peux changer d’avis quand tu veux.'}</p>`;
  };
  afficher();
  ecouter(box, 'click', async (e) => {
    const b = e.target.closest('[data-matchlive]');
    if (!b) return;
    box.querySelectorAll('button').forEach((x) => { x.disabled = true; });
    try { const r = await appelProfil({ action: 'annonce_match_live_choix', choix: b.dataset.matchlive }, session); etat = { ...etat, choix: r.choix }; afficher(); }
    catch (err) { box.querySelectorAll('button').forEach((x) => { x.disabled = false; }); direErreurReponse(box, err); }
  });
}

async function propositions(session) {
  const box = document.querySelector('[data-espace-propositions]');
  if (!box) return;
  let liste = [];
  const carte = (x) => {
    const f = x.fiche;
    const infos = [f.genre === 'femme' ? 'Une femme' : 'Un homme', f.age && `${f.age} ans`, origineLisible(f.origine), f.ville, f.village && `originaire de ${f.village}`, f.pays, f.situation].filter(Boolean);
    const ages = f.age_min || f.age_max ? ` · ${f.age_min || 18} à ${f.age_max || 99} ans` : '';
    const rep = x.reponse === 'oui' ? '<p class="espace-match">Tu as dit oui ! Si l’autre personne dit oui aussi, vous êtes mis en relation tout de suite et une discussion s’ouvre ici.</p>'
      : x.reponse === 'non' ? '<p>Tu as répondu : pas pour moi.</p>'
      : x.reponse === 'temps' ? '<p class="espace-match">Tu as dit que ce profil te plaît et que tu as besoin de temps pour dématcher. La discussion est ouverte : écris-lui dès que tu es prêt(e).</p>'
      : `<p class="interet-boutons"><button type="button" class="btn btn-ink" data-proposition="oui" data-id="${esc(x.id)}">Ce profil m’intéresse</button>${x.live ? `<button type="button" class="btn btn-line" data-proposition="temps" data-id="${esc(x.id)}">Il me plaît, laisse-moi le temps de dématcher</button>` : ''}<button type="button" class="btn btn-line" data-proposition="non" data-id="${esc(x.id)}">Pas pour moi</button></p>${x.live ? '<p class="aide">Proposé par Lamia pendant son live. Si tu dis oui, une discussion s’ouvre tout de suite, même si tu es déjà en match.</p>' : ''}`;
    return `<article class="espace-achat interet-recu proposition"><div><p class="event-date">Proposé pour toi · profil n° ${esc(f.ref)} · le ${esc(new Date(x.le).toLocaleDateString(({ en: 'en-GB', ar: 'ar-DZ' }[document.documentElement.lang] || 'fr-FR'), { day: 'numeric', month: 'long' }))}</p>
      <h3>${esc(infos.join(' · '))}</h3>
      ${ligneDifference(x.differences)}
      ${boutonVoirProfil(f, x.differences)}
      ${x.message ? `<p class="proposition-mot">« ${esc(x.message)} »</p>` : ''}
      ${f.profil ? `<p><strong>Qui je suis :</strong> <span data-membre>${esc(f.profil)}</span></p>` : ''}
      ${f.recherche ? `<p><strong>Qui je cherche${esc(ages)} :</strong> <span data-membre>${esc(f.recherche)}</span></p>` : ''}
      ${secteurLisible(f.secteur) ? `<p><strong>Cherche en :</strong> ${esc(secteurLisible(f.secteur))}</p>` : ''}
      ${rep}${moderation(f.ref)}</div></article>`;
  };
  // Rien à montrer : la partie entière disparaît, pour ne pas alourdir la page.
  const afficher = () => { box.innerHTML = liste.length ? enDeuxTemps(liste, carte, 'proposition') : ''; const sec = box.closest('section'); if (sec) { sec.hidden = !liste.length; if (liste.length && !sec.dataset.montre && location.hash === `#${sec.id}`) { sec.dataset.montre = '1'; sec.scrollIntoView({ behavior: 'smooth' }); } } };
  try { ({ propositions: liste = [] } = await appelProfil({ action: 'annonce_propositions' }, session)); afficher(); }
  catch { box.innerHTML = '<p>Les propositions ne s’affichent pas pour le moment.</p>'; return; }
  ecouter(box, 'click', async (e) => {
    const b = e.target.closest('[data-proposition]');
    if (!b) return;
    b.parentElement.querySelectorAll('button').forEach((x) => { x.disabled = true; });
    try { const r = await appelProfil({ action: 'annonce_proposition_rep', id: b.dataset.id, reponse: b.dataset.proposition }, session); liste = liste.map((x) => (x.id === b.dataset.id ? { ...x, reponse: b.dataset.proposition } : x)); afficher(); if (r?.mis_en_relation) location.hash = '#discussion', location.reload(); }
    catch (err) { b.parentElement.querySelectorAll('button').forEach((x) => { x.disabled = false; }); direErreurReponse(b.parentElement, err); }
  });
}

// Les fiches auxquelles on a déjà répondu : une ligne chacune, repliées sous le titre.
const REPONDU = { proposition: { oui: 'Tu as dit oui', non: 'Tu as dit non', temps: 'Tu as demandé du temps' }, avis: { oui: 'Différence acceptée', non: 'Tu as dit non' }, interet: { oui: 'Tu as dit oui', non: 'Tu as dit non' } };
function enDeuxTemps(liste, carte, type, courant = null) {
  const terminee = (x) => type === 'interet' && ['dematche', 'pas_compatible'].includes(x.statut);
  const a = liste.filter((x) => !x.reponse && !terminee(x)), r = liste.filter((x) => x.reponse || terminee(x));
  const court = (x) => `<li ${type === 'interet' ? `id="interet-${esc(x.id)}"` : ''}${x.id === courant ? ' aria-current="true"' : ''}>n° ${esc(x.fiche.ref)} · <strong>${esc(type === 'interet' ? libelleInteret(x) : REPONDU[type][x.reponse] || '')}</strong></li>`;
  return `${a.map(carte).join('')}${r.length ? `<details class="espace-deja" ${r.some((x)=>x.id === courant) ? 'open' : ''}><summary>${type === 'interet' ? 'Historique de tes réponses' : 'Déjà répondu'} <span class="espace-nb">${r.length}</span></summary>${type === 'interet' ? '<p class="aide">Les réponses passées ne sont pas des matchs actifs.</p>' : ''}<ul>${r.map(court).join('')}</ul></details>` : ''}`;
}

// Une réponse refusée se dit toujours : sinon le bouton semble ne rien faire.
function direErreurReponse(boutons, err) {
  boutons.parentElement.querySelector('.interet-erreur')?.remove();
  const p = document.createElement('p');
  p.className = 'interet-erreur'; p.setAttribute('role', 'alert');
  p.innerHTML = err?.code === 'annonce_en_pause'
    ? '<strong>Ton annonce est en pause.</strong> Reprends-la pour dire oui : le bouton est dans ton profil, plus haut.'
    : err?.code === 'profil_non_verifie'
    ? '<strong>La rencontre attend la validation de Lamia.</strong> Tu retrouveras son suivi dans ton profil.'
    : err?.code === 'profil_incomplet'
    ? `<strong>Complète ton profil pour dire oui</strong> : il te manque ${esc((err.data?.manques || err.manques || []).join(', ') || 'quelques informations')}. <a class="text-link" href="#mon-profil">Compléter mon profil</a>`
    : err?.code === 'photos_requises'
    ? '<strong>Il te manque tes 2 photos</strong> pour dire oui. Elles restent privées. <a class="text-link" href="#photos">Ajouter mes photos</a>'
    : err?.code === 'sincerite_requise'
    ? '<strong>Un dernier petit pas avant de dire oui :</strong> signe ta déclaration de sincérité (une case à cocher). <a class="text-link" href="#sincerite">Je la signe</a>'
    : err?.code === 'login_required'
    ? '<strong>Ta session a expiré.</strong> Reconnecte-toi, puis réponds de nouveau.'
    : err?.code === 'not_found'
    ? 'Cette demande n’existe plus. Actualise la page pour voir où elle en est.'
    : err?.code === 'rate_limited' || err?.code === 'trop_de_demandes'
    ? 'Trop d’essais d’un coup. Attends une minute puis réessaie.'
    : err?.code === 'interet_termine'
    ? 'Cet intérêt n’est plus actif. Actualise la page pour retrouver son état dans ton historique.'
    : 'Ta réponse n’est pas passée. Vérifie ta connexion et réessaie.';
  boutons.after(p);
}

// « Lamia te demande ton avis » : un de tes critères (secteur…) n'est pas respecté par un profil ; d'accord quand même ?
async function avisLamia(session) {
  const ancre = document.querySelector('[data-espace-interets]');
  if (!ancre) return;
  let liste = [];
  try { ({ avis: liste = [] } = await appelProfil({ action: 'annonce_avis_lamia' }, session)); } catch { return; }
  if (!liste.length) return;
  // Une seule boîte, même si l'espace se recharge (sinon les avis s'affichent en double).
  document.querySelectorAll('#avis').forEach((x) => x.remove());
  const box = document.createElement('div');
  box.className = 'espace-interets espace-avis'; box.id = 'avis';
  ancre.before(box);
  const carte = (x) => {
    const f = x.fiche;
    const infos = [f.genre === 'femme' ? 'Une femme' : 'Un homme', f.age && `${f.age} ans`, f.ville, f.pays, f.situation].filter(Boolean);
    const ages = f.age_min || f.age_max ? ` · ${f.age_min || 18} à ${f.age_max || 99} ans` : '';
    const rep = x.reponse === 'oui' ? '<p class="espace-match"><svg class="ico" aria-hidden="true"><use href="/icones.svg#thumbs-up"/></svg> Tu as dit oui : c’est noté.</p><p>Pense à mettre à jour ce que tu recherches pour recevoir aussi ce genre de profils : <a class="text-link" href="#mon-profil">Modifier mon annonce</a>.</p>'
      : x.reponse === 'non' ? '<p>Tu as répondu non : c’est noté, merci.</p>'
      : `<p><strong>Tu acceptes quand même ?</strong></p><p class="interet-boutons"><button type="button" class="btn btn-ink" data-avis="oui" data-id="${esc(x.id)}">Oui</button><button type="button" class="btn btn-line" data-avis="non" data-id="${esc(x.id)}">Non</button></p>`;
    return `<article class="espace-achat interet-recu proposition"><div><p class="event-date"><svg class="ico" aria-hidden="true"><use href="/icones.svg#message-circle"/></svg> Ton avis · profil n° ${esc(f.ref)}</p>
      ${(() => { const d = phrasesDifference(criteresDeQuestion(x.question), f); return d.length ? `<p class="espace-diff-intro">Ce profil ne correspond pas à ce que tu as demandé :</p><ul class="espace-diff">${d.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : `<p class="proposition-mot">${esc(x.question)}</p>`; })()}
      <h3>${esc(infos.join(' · '))}</h3>
      ${f.profil ? `<p><strong>Qui je suis :</strong> <span data-membre>${esc(f.profil)}</span></p>` : ''}
      ${f.recherche ? `<p><strong>Qui je cherche${esc(ages)} :</strong> <span data-membre>${esc(f.recherche)}</span></p>` : ''}
      ${secteurLisible(f.secteur) ? `<p><strong>Cherche en :</strong> ${esc(secteurLisible(f.secteur))}</p>` : ''}
      ${rep}${moderation(f.ref)}</div></article>`;
  };
  const afficher = () => { box.innerHTML = `<h3 class="espace-avis-titre">Un profil avec une différence</h3>${enDeuxTemps(liste, carte, 'avis')}`; };
  afficher();
  ecouter(box, 'click', async (e) => {
    const b = e.target.closest('[data-avis]');
    if (!b) return;
    b.parentElement.querySelectorAll('button').forEach((y) => { y.disabled = true; });
    try { await appelProfil({ action: 'annonce_repondre_avis', id: b.dataset.id, reponse: b.dataset.avis }, session); liste = liste.map((y) => (y.id === b.dataset.id ? { ...y, reponse: b.dataset.avis } : y)); afficher(); }
    catch (err) { b.parentElement.querySelectorAll('button').forEach((y) => { y.disabled = false; }); direErreurReponse(b.parentElement, err); }
  });
}

// Intérêts reçus : fiche anonyme de la personne intéressée, et réponse oui / non.
async function interetsRecus(session, profilPret = null) {
  const lecture = lecturesEspace.capturer(session);
  const box = document.querySelector('[data-espace-interets]');
  if (!box) return;
  let liste = [], notification = null;
  const notificationId = new URLSearchParams(location.search).get('interet');
  const carte = (i) => {
    const f = i.fiche;
    const infos = [f.genre === 'femme' ? 'Une femme' : 'Un homme', f.age && `${f.age} ans`, f.ville, f.pays, f.situation].filter(Boolean);
    const ages = f.age_min || f.age_max ? ` · ${f.age_min || 18} à ${f.age_max || 99} ans` : '';
    const rep = i.reponse === 'oui' ? `<p class="espace-match"><svg class="ico" aria-hidden="true"><use href="/icones.svg#heart"/></svg> ${esc(libelleInteret(i))}.</p>`
      : i.reponse === 'non' ? '<p>Tu as répondu : pas pour moi.</p>'
      : `<p class="interet-boutons"><button type="button" class="btn btn-ink" data-repondre="oui" data-id="${esc(i.id)}"><svg class="ico" aria-hidden="true"><use href="/icones.svg#heart"/></svg> Ça m’intéresse aussi</button><button type="button" class="btn btn-line" data-repondre="non" data-id="${esc(i.id)}">Pas pour moi</button></p>`;
    return `<article class="espace-achat interet-recu" id="interet-${esc(i.id)}"${i.id === notificationId ? ' aria-current="true"' : ''}><div><p class="event-date">Profil n° ${esc(f.ref)} · intéressé·e par ta fiche n° ${esc(i.pour)} · le ${esc(new Date(i.le).toLocaleDateString(({ en: 'en-GB', ar: 'ar-DZ' }[document.documentElement.lang] || 'fr-FR'), { day: 'numeric', month: 'long' }))}</p>
      <h3>${esc(infos.join(' · '))}</h3>
      ${ligneDifference(i.differences)}
      ${boutonVoirProfil(f, i.differences)}
      ${rendreCoeurAnime(i.message || "")}
      ${f.profil ? `<p><strong>Qui je suis :</strong> <span data-membre>${esc(f.profil)}</span></p>` : ''}
      ${f.recherche ? `<p><strong>Qui je cherche${esc(ages)} :</strong> <span data-membre>${esc(f.recherche)}</span></p>` : ''}
      ${secteurLisible(f.secteur) ? `<p><strong>Cherche en :</strong> ${esc(secteurLisible(f.secteur))}</p>` : ''}
      ${rep}${moderation(f.ref)}</div></article>`;
  };
  const afficher = () => { if (!lecture.courante()) return; liste = [...new Map(liste.map((i) => [i.id, i])).values()]; box.innerHTML = `${notification ? `<p class="interet-notification" role="status">${esc(notification.texte)}</p>` : ''}${liste.length ? enDeuxTemps(liste, carte, 'interet', notificationId) : '<p>Aucun nouvel intérêt à traiter pour le moment. Les intérêts terminés ou déjà traités ne créent pas de nouveau match.</p>'}`; const sec = box.closest('section'); if (sec) { sec.hidden = false; if (!sec.dataset.montre && location.hash === `#${sec.id}`) { sec.dataset.montre = '1'; sec.scrollIntoView({ behavior: 'smooth' }); } } };
  try { ({ interets: liste = [], notification } = await appelProfil({ action: 'annonce_interets_recus', ...(notificationId ? {notification_id:notificationId} : {}) }, session)); await profilPret;afficher(); }
  catch { await profilPret;if(!lecture.courante())return;const sec=box.closest('section');if(sec)sec.hidden=false;box.innerHTML = '<p role="status">Les intérêts reçus ne peuvent pas être chargés pour le moment. Cela ne signifie pas que ta liste est vide.</p><button type="button" class="btn btn-line" data-recharger-interets>Réessayer</button>';box.querySelector('[data-recharger-interets]').addEventListener('click',()=>interetsRecus(session));if(sec&&location.hash==='#interets')sec.scrollIntoView({block:'start'});return; }
  ecouter(box, 'click', async (e) => {
    const b = e.target.closest('[data-repondre]');
    if (!b) return;
    b.parentElement.querySelectorAll('button').forEach((x) => { x.disabled = true; });
    try { const r = await appelProfil({ action: 'annonce_repondre_interet', id: b.dataset.id, reponse: b.dataset.repondre }, session); if(r.reponse)liste = liste.map((x) => (x.id === b.dataset.id ? { ...x, reponse: r.reponse } : x)); afficher(); await Promise.all([monProfil(session), interetsRecus(session)]); }
    catch (err) { b.parentElement.querySelectorAll('button').forEach((x) => { x.disabled = false; }); direErreurReponse(b.parentElement, err); }
  });
}


// ---------------------------------------------------------------- notifications sur ce téléphone (intérêts, matchs, mises en relation)
(function notifications() {
  const box = document.querySelector('[data-espace-notifs]');
  if (!box) return;
  const possible = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent), installee = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const octets = (b64) => { const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4)); return Uint8Array.from(s, (c) => c.charCodeAt(0)); };
  const dire = (html) => { box.innerHTML = html; };
  async function etat() {
    if (!possible) return dire(ios && !installee ? '<p><svg class="ico" aria-hidden="true"><use href="/icones.svg#bell"/></svg> Sur iPhone, les notifications marchent avec l’application installée : <a class="text-link" href="/application/">installe-la</a>, puis reviens ici depuis l’icône.</p><p class="espace-aide">En attendant, tu es prévenu·e par email.</p>' : '<p><svg class="ico" aria-hidden="true"><use href="/icones.svg#bell"/></svg> Ce navigateur ne permet pas les notifications. Tu es prévenu·e par email.</p>');
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub && Notification.permission === 'granted') {
      let prefs = {}; try { prefs = JSON.parse(localStorage.getItem('lfb-notif-prefs') || '{}'); } catch { /* */ }
      const T = [['boutique', 'Boutique', '#C9BCE8'], ['article', 'Articles', '#6C5BA7'], ['actu', 'Actus', '#2e9d5b'], ['live', 'Lives', '#c8213f']];
      dire(`<p><svg class="ico" aria-hidden="true"><use href="/icones.svg#bell"/></svg> <strong>Notifications activées sur ce téléphone.</strong> Tu es toujours prévenu·e pour tes rencontres (intérêt, réciproque, match). En plus, je veux être prévenu·e des nouveautés :</p><div class="notif-prefs">${T.map(([k, n, c]) => `<label style="--c:${c}"><input type="checkbox" data-pref="${k}"${prefs[k] === false ? '' : ' checked'}> ${n}</label>`).join('')}</div><p><button type="button" class="btn btn-line" data-notif-off>Désactiver sur ce téléphone</button></p>`);
      box.querySelectorAll('[data-pref]').forEach((c) => c.addEventListener('change', async () => {
        const p = Object.fromEntries([...box.querySelectorAll('[data-pref]')].map((x) => [x.dataset.pref, x.checked]));
        try { localStorage.setItem('lfb-notif-prefs', JSON.stringify(p)); } catch { /* */ }
        const { data: { session } } = await supabase.auth.getSession();
        if (session) fetch('/api/confidences/', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify({ action: 'annonce_notif_prefs', endpoint: sub.endpoint, prefs: p }) }).catch(() => {});
      }));
      return;
    }
    if (Notification.permission === 'denied') return dire('<p><svg class="ico" aria-hidden="true"><use href="/icones.svg#bell-off"/></svg> Les notifications sont bloquées pour ce site dans les réglages de ton téléphone. Autorise-les dans les réglages du navigateur, puis recharge la page.</p>');
    dire(`<div class="avec-aide"><button type="button" class="btn btn-ink" data-notif-on><svg class="ico" aria-hidden="true"><use href="/icones.svg#bell"/></svg> Activer les notifications</button>${aideQ('Sois prévenu·e tout de suite quand quelqu’un s’intéresse à toi, quand c’est réciproque, quand Lamia te trouve un match… et des nouveautés de la boutique, des articles et des lives.')}</div>`);
  }
  ecouter(box, 'click', async (e) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    const appel = (body) => fetch('/api/confidences/', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify(body) }).then((r) => r.json());
    if (e.target.closest('[data-notif-on]')) {
      e.target.disabled = true;
      try {
        if ((await Notification.requestPermission()) !== 'granted') return etat();
        const reg = (await navigator.serviceWorker.getRegistration('/')) || (await navigator.serviceWorker.register('/sw.js', { scope: '/' }));
        await navigator.serviceWorker.ready;
        const { publicKey } = await appel({ action: 'annonce_push_cle' });
        const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: octets(publicKey) }));
        const r = await appel({ action: 'annonce_push_abonner', subscription: sub.toJSON(), tester: true });
      } catch { /* */ }
      etat();
    }
    if (e.target.closest('[data-notif-off]')) {
      const reg = await navigator.serviceWorker.getRegistration('/');
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) { await appel({ action: 'annonce_push_desabonner', endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe().catch(() => {}); }
      etat();
    }
  });
  supabase.auth.getSession().then(({ data: { session } }) => { if (session) etat(); });
})();


// ---------------------------------------------------------------- discussion après une mise en relation (7 jours, 14 avec Passion, sans limite avec Prestige)
async function discussions(session) {
  const bloc = document.querySelector('[data-espace-discussion-bloc]'), box = document.querySelector('[data-espace-discussion]');
  if (!bloc || !box) return;
  const lecture = lecturesEspace.commencer(session, 'discussions');
  if (!lecture.courante()) return;
  let liste = [], ouverte = null, salut = '', e = '·e';
  clearInterval(minuterieDiscussions);
  const heure = (d) => new Date(d).toLocaleString(({ en: 'en-GB', ar: 'ar-DZ' }[document.documentElement.lang] || 'fr-FR'), { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const reste = (d) => { const ms = new Date(d.ferme_at) - Date.now(); if (ms <= 0) return 'terminée'; if (ms > 365 * 86400e3) return 'sans limite de durée'; const j = Math.floor(ms / 86400e3), h = Math.floor((ms % 86400e3) / 3600e3); return j ? `encore ${j} jour${j > 1 ? 's' : ''}${h ? ` et ${h} h` : ''}` : `encore ${h} h`; };
  // Parcours vers le mariage : ouvert avec la discussion, les deux valident chaque étape.
  const vueParcours = (d) => {
    const p = d.parcours;
    if (!p) return '';
    // La frise : chaque étape en un mot, celle en cours bien visible. Le détail n'est donné que pour l'étape en cours.
    const frise = p.etapes.map((x) => `<li class="parcours-mot is-${esc(x.etat)}"${x.etat === 'en_cours' ? ' aria-current="step"' : ''}><span>${x.etat === 'faite' ? '✓' : esc(x.numero)}</span>${esc(x.mot)}</li>`).join('');
    const x = p.etapes.find((y) => y.etat === 'en_cours');
    const questions = x && p.actif && d.ouverte && x.questions.length ? `<div class="parcours-questions"><small>Une question pour commencer :</small>${x.questions.map((q) => `<button type="button" class="parcours-question" data-parcours-question="${esc(q)}">${esc(q)}</button>`).join('')}</div>` : '';
    const etat = !x || !p.actif ? '' : x.moi
      ? `<p class="parcours-attente">✓ Tu as validé. On attend ${esc(d.avec)}.</p>`
      : `<p class="parcours-valider">${x.lui ? `<span>${esc(d.avec)} a déjà validé.</span> ` : ''}<button type="button" class="btn btn-ink" data-parcours-valider="${esc(x.id)}">Nous avons vécu cette étape</button></p>`;
    const detail = x ? `<div class="parcours-detail"><strong>${esc(x.titre)}</strong><p>${esc(x.texte)}</p>${questions}${etat}</div>` : '';
    return `<details class="parcours" ${p.fini ? '' : 'open'}><summary><svg class="ico" aria-hidden="true"><use href="/icones.svg#gem"/></svg> Votre parcours vers le mariage <span>${p.fini ? 'Terminé, félicitations !' : `Étape ${esc(p.courante + 1)} sur ${esc(p.total)} : ${esc(x.mot)}`}</span></summary><p class="parcours-livre">Le parcours de mariage de Lamia, détaillé dans l’ebook <a class="text-link" href="/werdi-ouvre-les-yeux/"><em>Werdi, ouvre les yeux !</em></a></p><ol class="parcours-frise">${frise}</ol>${detail}</details>`;
  };
  const raisonsDematch = [['physique', 'Physique'], ['enfants', 'Enfants'], ['localisation', 'Localisation'], ['caractere', 'Caractère'], ['valeurs', 'Valeurs'], ['parcours', 'Une étape du parcours'], ['autre', 'Autre raison']]
    .map(([v, t]) => `<label><input type="radio" name="raison" value="${v}" required> ${t}</label>`).join('');
  let dematchOuvert = null;
  const peutNumero = (d) => d.numero_possible ?? (d.ouverte && !d.dematch && !d.close_raison);
  // Fin des 7 jours (Lamia, 16 nov. 2026) : une bulle « C'est fini ? ou on est en couple ? ».
  // Si les deux disent « en couple », leur espace commun s'ouvre et la discussion ne se termine plus.
  const finBulle = (d) => {
    if (d.dematch) return ''; // un match terminé n'invite plus à se déclarer en couple
    const f = d.fin || {};
    if (f.couple) return '<div class="disc-fin is-couple"><p><strong>Vous êtes en couple 💞</strong></p><p><a class="btn btn-ink" href="/notre-couple/">Notre espace de couple</a></p></div>';
    if (d.dematch || d.close_raison === 'signalee' || d.annulee || (!d.ouverte && d.vide)) return '';
    // On demande aussi à ceux qui ont échangé leurs numéros, et à ceux qui se parlent depuis plus d'une semaine
    // (Passion : 14 jours, Prestige : sans fin — la question vient au bout de 7 jours). Lamia, 16 nov. 2026.
    const bientot = d.ouverte && new Date(d.ferme_at) - Date.now() < 24 * 3600e3;
    const uneSemaine = d.ouverte_at && Date.now() - new Date(d.ouverte_at) >= 7 * 86400e3;
    if (d.ouverte && !bientot && !uneSemaine && !d.echange) return '';
    if (f.mien === 'couple') return `<div class="disc-fin"><p>Tu as dit que vous êtes en couple. ${esc(d.avec)} n’a pas encore répondu.</p></div>`;
    if (f.mien === 'fini') return '';
    return `<div class="disc-fin"><p><strong>${d.echange ? 'Vous avez échangé vos numéros.' : !d.ouverte ? 'Votre discussion est terminée.' : bientot ? 'Votre discussion se termine bientôt.' : 'Cela fait plus d’une semaine que vous vous parlez.'}</strong> Où en êtes-vous ?</p>
      <p class="espace-sans-liens"><button type="button" class="btn btn-ink" data-disc-fin="couple">On est en couple 💞</button> <button type="button" class="btn btn-line" data-disc-fin="fini">C’est fini</button></p>
      ${f.son_couple ? `<p class="aide">${esc(d.avec)} a dit que vous êtes en couple.</p>` : ''}</div>`;
  };
  const vue = (d) => {
    // Message « une seule rencontre à la fois » (27 déc. 2026) : le lien devient un bouton vers les formules (pas dans l'appli Play).
    const texteSysteme = (t) => {
      const formules = /lamia-femme-berbere\.com\/abonnement\//.test(t);
      const propre = esc(String(t).replace(/,?\s*(sur|dans « Formules »)?\s*\(?lamia-femme-berbere\.com\/abonnement\/\)?/g, '').replace(/\s+\./g, '.'));
      return formules && !window.LFB_PLAY ? `${propre} <a class="btn btn-privilege disc-formules" href="/abonnement/">Voir les formules</a>` : propre;
    };
    const msgs = d.messages.map((m) => { const mot = !m.lamia && !m.par_lamia ? lireMot(m.texte) : null; return `<p class="disc-msg ${m.moi ? 'is-moi' : ''}${m.par_lamia ? ' is-lamia' : m.lamia ? ' is-systeme' : ''}${mot ? ' is-mot' : ''}"><span>${m.par_lamia ? '<b class="disc-lamia">Lamia</b>' : ''}${mot ? motHtml(mot, m, d) : m.lamia && !m.par_lamia ? texteSysteme(m.texte) : esc(m.texte)}</span><small>${esc(heure(m.le))}</small></p>`; }).join('') || (d.ouverte ? `<p class="disc-vide">${salut ? `${esc(salut)}, dis` : 'Dis'} bonjour à ${esc(d.avec)}</p>` : '');
    const numeros = d.echange
      ? `<div class="disc-numeros is-ok"><svg class="ico" aria-hidden="true"><use href="/icones.svg#phone"/></svg> Vous avez échangé vos numéros. Celui de ${esc(d.avec)} : ${/^\+\d+$/.test(d.son_numero || '') ? `<a href="tel:${esc(d.son_numero)}"><strong>${esc(d.son_numero)}</strong></a>` : `<strong>${esc(d.son_numero)}</strong>`}</div>`
      : d.mon_numero
        ? `<div class="disc-numeros"><svg class="ico" aria-hidden="true"><use href="/icones.svg#phone"/></svg> Tu as donné ton numéro. ${esc(d.avec)} le verra dès qu’il ou elle aura donné le sien${d.il_a_partage ? '' : ' (on l’a prévenu·e)'}.</div>`
        : peutNumero(d) && numeroIndisponible ? `<p class="disc-numeros" role="status">L’échange de numéros est momentanément indisponible. Réessaie dans quelques instants.</p>`
        : peutNumero(d) && (d.numero_ok === undefined ? numeroBloque : d.numero_ok === false) ? `<div class="disc-numeros"><svg class="ico" aria-hidden="true"><use href="/icones.svg#phone"/></svg> ${d.il_a_partage ? `<strong>${esc(d.avec)} a donné son numéro.</strong> ` : ''}${parrainage ? `Pour échanger vos numéros, invite ${parrainage.besoin} amis à s’inscrire sur TAYRI avec ton lien (${Math.min(parrainage.filleuls, parrainage.besoin)}/${parrainage.besoin}).${parrainage.code ? ` <button type="button" class="btn btn-ink" data-inviter="${esc(String(parrainage.code))}">Inviter mes amis</button>` : ''}` : `Pour échanger vos numéros, il suffit que l’un de vous deux soit abonné (Passion ou Prestige).${window.LFB_PLAY ? '' : ' <a class="btn btn-ink" href="/abonnement/">Voir les formules</a>'}`}</div>`
        : peutNumero(d) ? `<form class="disc-numeros" data-disc-numero><label><svg class="ico" aria-hidden="true"><use href="/icones.svg#phone"/></svg> ${d.il_a_partage ? `<strong>${esc(d.avec)} a donné son numéro</strong> : donne le tien pour le voir` : `${salut ? `${esc(salut)}, prêt${e}` : `Prêt${e}`} à passer au téléphone ? Donne ton numéro`} </label><span class="disc-contact-champs"><select name="canal" aria-label="Type de contact"><option value="telephone">Téléphone</option><option value="instagram">Instagram</option><option value="snapchat">Snapchat</option><option value="tiktok">TikTok</option><option value="facebook">Facebook</option></select><input name="telephone" type="text" autocomplete="tel" placeholder="06 12 34 56 78 ou ton pseudo" aria-label="Ton numéro ou ton pseudo" required></span><button class="btn btn-privilege" type="submit">Échanger nos contacts</button><small>Ton contact n’est montré que quand vous l’avez donné tous les deux.</small></form>` : '';
    // Discussion ouverte bien encadrée (Lamia, 17 nov. 2026 : « sinon c'est fondu dans le fond »).
    const ecrire = d.ouverte && !d.dematch;
    return `<article class="disc${ecrire ? ' is-ouverte' : ''}" data-disc="${esc(d.id)}">
      ${ecrire ? '<p class="disc-ouverte-ligne">Votre discussion est ouverte : vous pouvez échanger</p>' : ''}
      <header class="disc-tete">${(() => { const u = photosMatch.get(Number(d.avec_ref)) || photosMatch.get(Number(d.ancien_ref)); return u && d.ouverte ? `<img class="disc-photo" src="${esc(u)}" alt="Photo de ton match" draggable="false">` : ''; })()}<strong>Avec ${esc(d.avec)}</strong><span>${esc(titreDiscussion(d))}${d.ouverte ? ` · ${esc(reste(d))}` : ''}</span></header>
      ${d.ses_autres_matchs > 0 ? `<p class="disc-honnete">Par honnêteté : ${esc(d.avec)} a aussi ${d.ses_autres_matchs} autre${d.ses_autres_matchs > 1 ? 's' : ''} match${d.ses_autres_matchs > 1 ? 's' : ''} en cours.</p>` : ''}
      ${d.mes_autres_matchs > 0 ? `<p class="disc-honnete">De ton côté, tu as ${d.mes_autres_matchs} autre${d.mes_autres_matchs > 1 ? 's' : ''} match${d.mes_autres_matchs > 1 ? 's' : ''} en cours : ${esc(d.avec)} le voit aussi.</p>` : ''}
      ${vueParcours(d)}
      ${videoService && d.video && !d.video.par_moi ? '<p class="disc-video"><button type="button" class="btn btn-privilege" data-disc-video>📹 Rejoindre l’appel vidéo</button></p>'
        : videoService && d.video_possible && (videoDroit || !window.LFB_PLAY) ? `<p class="disc-video"><button type="button" class="btn btn-privilege is-prestige" data-disc-video${videoDroit ? '' : ' data-video-verrou'}>📹 ${d.video?.par_moi ? 'Revenir dans l’appel vidéo' : `Appel vidéo avec ${esc(d.avec)}`}</button></p>` : ''}
      <div class="disc-fil" data-disc-fil>${msgs || (d.effacee ? '<p>Messages effacés pour toi.</p>' : '')}</div>
      ${d.messages.length ? '<p><button type="button" class="link-button" data-disc-effacer>Effacer pour moi</button></p>' : ''}
      ${d.dematch ? `<div class="disc-dematch-etat">${d.dematch.par_moi
        ? `<strong><svg class="ico" aria-hidden="true"><use href="/icones.svg#handshake"/></svg> Tu as mis fin à ce match.</strong> ${d.ouverte && d.dematch.restants ? `Il te reste <strong>${esc(d.dematch.restants)} message${d.dematch.restants > 1 ? 's' : ''}</strong> pour dire au revoir.` : d.ouverte ? 'Tu as utilisé tes messages d’au revoir.' : 'Cet échange est terminé.'}`
        : `<strong><svg class="ico" aria-hidden="true"><use href="/icones.svg#mail"/></svg> ${esc(d.avec)} a mis fin à ce match.</strong> Raison : ${esc(d.dematch.raison)}. ${d.ouverte && d.dematch.restants ? `Tu peux répondre, il te reste ${esc(d.dematch.restants)} message${d.dematch.restants > 1 ? 's' : ''} pour dire au revoir.` : d.ouverte ? 'Tu as utilisé tes messages d’au revoir.' : 'Cet échange est terminé.'}`}
        ${d.ouverte ? `<small>La discussion se ferme le ${esc(new Date(d.dematch.fin).toLocaleString(({ en: 'en-GB', ar: 'ar-DZ' }[document.documentElement.lang] || 'fr-FR'), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))}.</small>` : ''}</div>` : ''}
      ${d.ouverte && (!d.dematch || d.dematch.restants) ? `${d.dematch ? '' : `<p class="mots-ouvrir-ligne"><button type="button" class="mots-ouvrir${motsOuvert === d.id ? ' is-ouvert' : ''}" data-mots-ouvrir aria-expanded="${motsOuvert === d.id}"><svg class="ico" aria-hidden="true"><use href="/icones.svg#heart"/></svg> Mots d’amour</button></p>${panneauMots(d)}`}<form class="disc-saisie" data-disc-envoi><textarea name="texte" rows="2" maxlength="1000" placeholder="Ton message…" required></textarea><button class="btn btn-ink" type="submit">Envoyer</button></form>
      <p class="disc-aide">${d.dematch ? 'Ces derniers messages servent à vous dire au revoir. Les numéros, liens et emails restent masqués.' : 'Pour ta sécurité, les numéros, liens et emails écrits dans les messages sont masqués : utilise le bouton ci-dessous pour échanger vos numéros. Reste sur l’application tant que tu n’es pas sûr·e : ton numéro et tes réseaux restent protégés.'}</p>` : ''}
      ${d.ouverte && !d.dematch && !d.prenom?.partage ? (d.prenom?.demander
        ? `<div class="disc-prenom"><p><svg class="ico" aria-hidden="true"><use href="/icones.svg#hand"/></svg> <strong>Veux-tu partager ton prénom${d.prenom.mien ? ` (${esc(d.prenom.mien)})` : ''} avec ton match ?</strong> Rien ne presse : tu peux aussi le faire plus tard, après vos premiers échanges.</p><p><button type="button" class="btn btn-ink" data-disc-prenom="partager">Oui, partager</button> <button type="button" class="btn btn-line" data-disc-prenom="plus_tard">Plus tard</button></p></div>`
        : '<p class="disc-prenom-lien"><button type="button" class="link-button" data-disc-prenom="partager"><svg class="ico" aria-hidden="true"><use href="/icones.svg#hand"/></svg> Partager mon prénom</button></p>') : ''}
      ${!d.ouverte && peutNumero(d) && !d.echange ? '<p class="disc-numeros">Le délai de discussion est terminé. Vous pouvez encore choisir d’échanger vos numéros si vous le souhaitez tous les deux.</p>' : ''}
      ${d.dematch ? '' : numeros}
      ${d.son_bloque_photos ? '<p class="disc-photos-requises"><strong>Votre match est bloqué.</strong> Ses photos ont été refusées (ou manquent) : nous attendons sa correction. La discussion reprend dès qu’elles sont validées.</p>' : ''}
      ${d.prolongeable && !window.LFB_PLAY && new Date(d.ferme_at) - Date.now() < 72 * 3600e3 ? `<div class="disc-prolonger">${d.ouverte ? '' : '<p>Votre discussion est terminée, mais vous pouvez la rouvrir.</p>'}${boutonService('prolonger_discussion', 'Prolonger la discussion de 7 jours', '3 €', '7 jours de plus · 3 €', d.id)}</div>` : ''}
      ${finBulle(d)}
      ${d.ouverte && !d.dematch ? (dematchOuvert === d.id ? `<form class="disc-dematch" data-disc-dematch-form>
        <h4><svg class="ico" aria-hidden="true"><use href="/icones.svg#handshake"/></svg> Tu peux dématcher, avec élégance</h4>
        <p>Ton match sera informé de ton dématch, avec ta raison. Choisis ci-dessous quand tu veux être libre pour d’autres rencontres.</p>
        <fieldset><legend>Pourquoi tu dématches ?</legend>${raisonsDematch}</fieldset>
        <label class="disc-dematch-etape" data-dematch-etape hidden>Quelle étape ? <select name="etape">${(d.parcours?.etapes || []).map((x) => `<option value="${esc(x.id)}">${esc(x.mot)}</option>`).join('')}</select></label>
        <fieldset><legend>Et ensuite ?</legend>
          <label><input type="radio" name="fin" value="maintenant" checked> Terminer maintenant : je suis libre tout de suite</label>
          <label><input type="radio" name="fin" value="48h"> Garder la discussion ouverte 48 h pour se dire au revoir (je reste occupé·e jusque-là)</label></fieldset>
        <p class="disc-dematch-actions"><button class="btn btn-ink" type="submit">Confirmer le dématch</button> <button type="button" class="link-button" data-disc-dematch-annuler>Je reste</button></p></form>`
        : `<p class="disc-dematch-lien"><button type="button" class="btn btn-line" data-disc-dematch>Dématcher</button></p>`) : ''}
      ${d.ouverte ? `<p><button type="button" class="link-button" data-disc-signaler><svg class="ico" aria-hidden="true"><use href="/icones.svg#flag"/></svg> Bloquer et signaler</button></p>` : ''}
    </article>`;
  };
  // Encart « Mes matchs » en haut de Mon espace (Lamia, 16 nov. 2026) : les matchs en cours avec deux actions simples,
  // et l'historique à déplier. La discussion complète reste plus bas.
  const resume = () => {
    const el = $('[data-mes-matchs]');
    if (!el) return;
    const enCours = liste.filter((d) => d.ouverte && !d.dematch), passes = liste.filter((d) => !d.ouverte || d.dematch);
    el.hidden = !liste.length;
    if (!liste.length) return;
    const fin = (d) => d.dematch ? `dématché${d.dematch.raison ? ` · ${esc(d.dematch.raison)}` : ''}` : d.echange ? 'numéros échangés' : d.close_raison === 'signalee' ? 'fermé (signalé)' : d.annulee ? 'annulé' : 'terminé';
    el.innerHTML = `<h3><svg class="ico" aria-hidden="true"><use href="/icones.svg#heart"/></svg> Mes matchs</h3>
      ${enCours.length ? `<ul class="mm-liste">${enCours.map((d) => `<li><span><strong>${esc(d.avec)}</strong><small>${esc(reste(d))}</small></span><span class="mm-actions"><button type="button" class="btn btn-ink" data-mm-voir="${esc(d.id)}">Voir la discussion</button><button type="button" class="btn btn-line" data-mm-dematcher="${esc(d.id)}">Dématcher</button></span></li>`).join('')}</ul>` : '<p>Aucun match en cours pour l’instant.</p>'}
      ${passes.length ? `<details class="mm-histo"><summary>Historique (${passes.length})</summary><ul>${passes.map((d) => `<li><strong>${esc(d.avec)}</strong> · ${fin(d)}${d.ferme_at ? ` · ${esc(new Date(d.ferme_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }))}` : ''} <button type="button" class="link-button" data-mm-voir="${esc(d.id)}">${d.echange ? 'Voir le numéro' : peutNumero(d) ? 'Échanger nos numéros' : 'Relire'}</button></li>`).join('')}</ul></details>` : ''}`;
  };
  if ($('[data-mes-matchs]')) ecouter($('[data-mes-matchs]'), 'click', (ev) => {
    const voir = ev.target.closest('[data-mm-voir]'), dem = ev.target.closest('[data-mm-dematcher]');
    if (!voir && !dem) return;
    const id = (voir || dem).dataset.mmVoir || (voir || dem).dataset.mmDematcher;
    if (dem) { dematchOuvert = id; afficher(); }
    const art = box.querySelector(`[data-disc="${CSS.escape(id)}"]`);
    (dem ? art?.querySelector('[data-disc-dematch-form]') : art)?.scrollIntoView({ behavior: 'smooth', block: dem ? 'center' : 'start' });
  });
  let videoDroit = false, videoService = false, photosRequises = false, numeroBloque = false, numeroIndisponible = false, parrainage = null;
  // Mots d'amour animés (12 déc. 2026) : le panneau ouvert, l'offre, et les lettres scellées déjà ouvertes (sur ce téléphone).
  let motsPremium = false, motsOuvert = null, motsOffre = false;
  const lettresOuvertes = (() => { try { return new Set(JSON.parse(localStorage.getItem('lfb-lettres') || '[]')); } catch { return new Set(); } })();
  const panneauMots = (d) => motsOuvert !== d.id ? '' : `<div class="mots-panneau" data-mots-panneau>
      <p class="mots-titre">Les mots d’amour TAYRI</p>
      <div class="mots-grille">${MOTS_AMOUR.filter((m) => !m.ecrit).map((m) => `<button type="button" class="mots-choix is-${m.anim}" data-mot-envoyer="${m.cle}">${esc(m.texte)}${!m.libre && !motsPremium ? '<span class="mots-cadenas" aria-label="Avec Passion ou l’écrin"> ✦</span>' : ''}</button>`).join('')}</div>
      ${motsPremium ? `<form class="mots-lettre" data-lettre-form><label>Une lettre scellée : ${esc(d.avec)} brisera le cachet pour la lire<textarea name="texte" rows="2" maxlength="300" required placeholder="Quelques mots, rien que pour lui ou elle…"></textarea></label><button class="btn btn-ink" type="submit">Sceller et envoyer</button></form>` : '<p class="mots-lettre-teaser">✦ La lettre scellée : ton mot à toi, sous un cachet que ton match brise d’un geste.</p>'}
      ${!motsPremium && motsOffre ? (window.LFB_PLAY ? '<p class="mots-offre">Ces mots d’amour viennent avec Passion ou Prestige.</p>' : `<div class="mots-offre"><p><strong>Tous les mots d’amour et la lettre scellée</strong> viennent avec Passion. Ou juste pour 7 jours, sans abonnement :</p>${boutonService('ecrin', 'L’écrin des mots d’amour (7 jours)', '2,99 €', 'L’écrin 7 jours · 2,99 €')}<p><a class="text-link" href="/abonnement/?formule=passion">Voir Passion · 9 € par mois</a></p></div>`) : ''}
    </div>`;
  const motHtml = (mot, m, d) => {
    const cleLettre = `${d.id}|${m.le}`;
    const scellee = mot.ecrit !== undefined && mot.cle === 'lettre' && !m.moi && !lettresOuvertes.has(cleLettre);
    return `<b class="mot-amour is-${mot.anim}${scellee ? ' is-scellee' : ''}"${scellee ? ` role="button" tabindex="0" data-lettre-ouvrir="${esc(cleLettre)}"` : ''}><b class="mot-amour__deco" aria-hidden="true"></b><b class="mot-amour__texte">${esc(mot.cle === 'lettre' ? mot.ecrit : mot.texte)}</b>${scellee ? '<b class="mot-amour__cachet" aria-hidden="true">ⵣ</b><b class="mot-amour__ouvre">Une lettre scellée pour toi · touche pour l’ouvrir</b>' : ''}</b>`;
  };
  const afficher = () => {
    if (!lecture.courante()) return;
    bloc.hidden = false;
    resume();
    // Lamia, 27 déc. 2026 : une page Messages vide dit quoi faire, au lieu de rester blanche.
    const lienLamia = '<a class="disc-lien-lamia" href="/confidences/#conversation"><img src="/images/marque/tayri-coeur.webp" width="36" height="36" alt=""><span><strong>Lamia</strong><small>Ta conversation privée avec Lamia</small></span></a>';
    if (!liste.length) { document.querySelector(".disc-barre-contact")?.remove(); box.innerHTML = lienLamia + '<div class="disc-vide"><img src="/images/marque/tayri-coeur.webp" width="72" height="72" alt=""><p><strong>Pas encore de discussion</strong></p><p>Quand un cœur est réciproque, votre discussion privée s’ouvre ici.</p><p class="po-actions"><a class="po-btn" href="/rencontres/swipe/">Découvrir les profils</a><a class="po-btn-verre" href="/profils-par-lamia/">Demander à Lamia</a></p></div>'; return; }
    const brouillons = Object.fromEntries([...box.querySelectorAll('[data-disc]')].map((a) => [a.dataset.disc, a.querySelector('textarea')?.value || '']));
    box.innerHTML = lienLamia + (aCompleter.length ? `<p class="disc-photos-requises"><strong>Bravo, c’est réciproque ! Complète ton profil pour ouvrir la discussion.</strong> Il te manque : ${esc(aCompleter.join(', '))}. <a class="po-btn" href="/mon-espace/#mon-profil">Compléter mon profil</a></p>` : '') + (photosRequises ? '<p class="disc-photos-requises"><strong>Ajoute tes 2 photos pour continuer.</strong> Sans photo validée, tu ne peux plus écrire dans tes discussions. <a class="text-link" href="#mon-profil">Modifier mon profil</a></p>' : '') + liste.filter((d) => d.ouverte || !d.vide || peutNumero(d) || d.echange || d.mon_numero).map(vue).join('');
    barreContact();
    box.querySelectorAll('[data-disc]').forEach((a) => { const t = a.querySelector('textarea'); if (t && brouillons[a.dataset.disc]) t.value = brouillons[a.dataset.disc]; const f = a.querySelector('[data-disc-fil]'); f.scrollTop = f.scrollHeight; });
  };
  // Bouton toujours visible, hors du cadre de la discussion (Lamia, 30 déc. 2026) : échanger son téléphone ou ses réseaux.
  // Contact bloqué par la formule : il ouvre l'explication avec Passion ou l'option à 5 € ; sinon, il mène au formulaire d'échange.
  const barreContact = () => {
    document.querySelector('.disc-barre-contact')?.remove();
    const cible = liste.find((d) => d.ouverte && !d.dematch && !d.echange && peutNumero(d));
    if (!cible) return;
    const bloque = cible.numero_ok === undefined ? numeroBloque : cible.numero_ok === false;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'disc-barre-contact privilege';
    b.innerHTML = `<svg class="ico" aria-hidden="true"><use href="/icones.svg#phone"/></svg> Échanger téléphone ou réseaux avec ${esc(cible.avec)}`;
    b.addEventListener('click', () => {
      if (bloque && !window.LFB_PLAY) return void avisContactMasque(false);
      const art = document.querySelector(`[data-disc="${CSS.escape(cible.id)}"]`);
      const zone = art?.querySelector('[data-disc-numero]') || art?.querySelector('.disc-numeros');
      (zone || art)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      zone?.querySelector('input')?.focus({ preventScroll: true });
    });
    document.body.append(b);
  };
  let aCompleter = [];
  let versionLecture = 0;
  const charger = async () => {
    const demande = ++versionLecture;
    if (!lecture.courante()) return;
    try {
      const r = await appelProfil({ action: 'annonce_discussions' }, session);
      if (!lecture.courante() || demande !== versionLecture) return;
      liste = r.discussions || []; motsPremium = Boolean(r.mots_premium); videoDroit = Boolean(r.video_droit); videoService = Boolean(r.video_service); photosRequises = Boolean(r.photos_requises); aCompleter = r.profil_a_completer || []; numeroBloque = r.numero_ok === false; numeroIndisponible = Boolean(r.numero_indisponible); parrainage = r.parrainage || null;
      if (document.documentElement.lang !== 'en') { salut = r.adresse || ''; e = r.accord ?? e; const nom = $('[data-espace-nom]'), h1 = nom?.closest('h1'); if (salut && h1) { h1.replaceChildren(nom); nom.textContent = salut; } }
      afficher();
    } catch {
      if (!lecture.courante() || demande !== versionLecture) return;
      bloc.hidden = false;
      box.innerHTML = '<p role="status">Tes discussions ne peuvent pas être actualisées pour le moment. Cela ne signifie pas que ta liste est vide.</p><button type="button" class="btn btn-line" data-disc-reessayer>Réessayer</button>';
      box.querySelector('[data-disc-reessayer]')?.addEventListener('click', charger);
    }
  };
  { const h = location.hash.match(/^#dematcher-(.+)$/); if (h) dematchOuvert = decodeURIComponent(h[1]); }
  await charger();
  if (!lecture.courante()) return;
  if (dematchOuvert && liste.length) box.querySelector(`[data-disc="${CSS.escape(dematchOuvert)}"] [data-disc-dematch-form]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  else if (location.hash === '#discussion' && liste.length) bloc.scrollIntoView({ behavior: 'smooth' });
  // Les nouveaux messages arrivent toutes les 20 secondes tant que la page est ouverte et regardée ;
  // après 15 minutes sans geste, on arrête (le prochain geste relance). Économie de la base (17 nov. 2026).
  let dernierGeste = Date.now();
  ['pointerdown', 'keydown', 'scroll'].forEach((t) => window.addEventListener(t, () => { dernierGeste = Date.now(); }, { passive: true }));
  const aSuivre = () => liste.some((d) => d.ouverte || (peutNumero(d) && !d.echange));
  if (aSuivre()) minuterieDiscussions = setInterval(() => { if (aSuivre() && !document.hidden && !dematchOuvert && !box.contains(document.activeElement) && Date.now() - dernierGeste < 15 * 60e3) charger(); }, 20000);
  ecouter(box, 'submit', async (e) => {
    if (!lecture.courante()) return;
    e.preventDefault();
    const a = e.target.closest('[data-disc]'), id = a?.dataset.disc;
    const bouton = e.target.querySelector('button'); bouton.disabled = true;
    try {
      if (e.target.matches('[data-disc-dematch-form]')) {
        await appelProfil({ action: 'annonce_discussion_dematcher', id, raison: e.target.raison.value, etape: e.target.etape?.value, immediat: e.target.fin?.value !== '48h' }, session);
        dematchOuvert = null;
        await monProfil(session);
        await charger();
        return;
      }
      if (e.target.matches('[data-lettre-form]')) {
        const texte = e.target.texte.value.trim();
        const r = await appelProfil({ action: 'annonce_discussion_envoyer', id, mot: 'lettre', texte }, session);
        motsOuvert = null;
        const disc = liste.find((x) => x.id === id);
        if (disc) { disc.messages = [...(disc.messages || []), { moi: true, texte: r.texte || `[[tayri:lettre]]${texte}`, le: new Date().toISOString() }]; afficher(); }
      } else if (e.target.matches('[data-disc-envoi]')) {
        const texte = e.target.texte.value.trim();
        const r = await appelProfil({ action: 'annonce_discussion_envoyer', id, texte }, session);
        e.target.texte.value = '';
        // Le message s'affiche tout de suite, même si le rechargement est lent (17 nov. 2026).
        const disc = liste.find((x) => x.id === id);
        if (disc) { disc.messages = [...(disc.messages || []), { moi: true, texte: r.texte || texte, le: new Date().toISOString() }]; afficher(); }
        if (r.masque) avisContactMasque(Boolean(disc?.echange) || !(disc?.numero_ok === undefined ? numeroBloque : disc?.numero_ok === false));
      } else if (e.target.matches('[data-disc-numero]')) {
        await appelProfil({ action: 'annonce_discussion_numero', id, telephone: e.target.telephone.value, canal: e.target.canal?.value || 'telephone' }, session);
      }
      await charger();
    } catch (err) {
      alert(err.code === 'reseau_invalide' ? 'Ce pseudo ou ce lien ne semble pas valide. Exemple : @prenom.kabyle ou le lien de ton profil.' : err.code === 'telephone_invalide' ? 'Ce numéro ne semble pas valide. Exemple : 06 12 34 56 78 ou +213 5 12 34 56 78.' : err.code === 'au_revoir_fini' ? 'Tu as écrit tes deux messages d’au revoir.' : err.code === 'raison_requise' ? 'Choisis une raison.' : err.code === 'discussion_fermee' ? 'Cette discussion est terminée.' : err.code === 'profil_a_completer' ? `Bravo, c’est réciproque ! Complète d’abord ton profil pour ouvrir la discussion (il te manque : ${(err.data?.manques || []).join(', ')}). Va dans « Mon profil ».` : err.code === 'photos_requises' ? 'Ajoute tes 2 photos (dans « Modifier mon profil ») pour continuer la discussion.' : err.code === 'numero_indisponible' ? 'L’échange de numéros est momentanément indisponible. Réessaie dans quelques instants.' : err.code === 'numero_formule' ? 'Pour échanger vos numéros, il suffit que l’un de vous deux soit abonné (Passion ou Prestige).' : err.code === 'rate_limited' ? 'Doucement Réessaie dans quelques minutes.' : e.target.matches('[data-disc-numero]') ? 'Ton numéro n’a pas pu être enregistré. Réessaie.' : 'Le message n’est pas parti. Réessaie.');
    }
    bouton.disabled = false;
  });
  ecouter(box, 'change', (e) => {
    if (!lecture.courante()) return;
    if (e.target.name !== 'raison') return;
    const champ = e.target.closest('form').querySelector('[data-dematch-etape]');
    if (champ) champ.hidden = e.target.value !== 'parcours';
  });
  ecouter(box, 'click', async (e) => {
    if (!lecture.courante()) return;
    const discId = e.target.closest('[data-disc]')?.dataset.disc;
    // Appel vidéo (30 déc. 2026) : privilège Prestige pour lancer ; rejoindre est ouvert à tous.
    const videoBtn = e.target.closest('[data-disc-video]');
    if (videoBtn && discId) {
      if (videoBtn.hasAttribute('data-video-verrou')) return void avisPrestigeVideo();
      const fen = window.open('', '_blank');
      videoBtn.disabled = true;
      try {
        const r = await appelProfil({ action: 'annonce_discussion_video', id: discId }, session);
        if (fen) fen.location.href = r.url; else location.href = r.url;
        await charger();
      } catch (err) {
        fen?.close();
        if (err.code === 'video_prestige') avisPrestigeVideo();
        else alert(err.code === 'video_trop_tot' ? 'Échangez d’abord quelques messages tous les deux : l’appel vidéo s’ouvre ensuite.' : err.code === 'discussion_fermee' ? 'Cette discussion est terminée.' : 'L’appel vidéo n’a pas pu s’ouvrir. Réessaie dans un instant.');
      }
      videoBtn.disabled = false;
      return;
    }
    const effacer = e.target.closest('[data-disc-effacer]');
    if (effacer && discId) {
      const disc = liste.find(x => x.id === discId);
      const jusqua = disc?.messages.at(-1)?.le;
      if (!jusqua || !confirm('Effacer les messages affichés sur tous tes appareils ? Le match reste inchangé. L’autre personne garde ses messages et tu verras les nouveaux.')) return;
      effacer.disabled = true;
      try {
        await appelProfil({ action: 'annonce_discussion_effacer', id: discId, jusqua }, session);
        disc.messages = [];
        disc.effacee = true;
        afficher();
        await charger();
      } catch {
        effacer.disabled = false;
        alert('Effacement impossible. Réessaie dans un instant.');
      }
      return;
    }
    if (e.target.closest('[data-mots-ouvrir]')) { motsOuvert = motsOuvert === discId ? null : discId; motsOffre = false; afficher(); return; }
    const lettre = e.target.closest('[data-lettre-ouvrir]');
    if (lettre) { lettresOuvertes.add(lettre.dataset.lettreOuvrir); try { localStorage.setItem('lfb-lettres', JSON.stringify([...lettresOuvertes].slice(-200))); } catch { /* */ } lettre.classList.add('is-ouverte'); setTimeout(afficher, 900); return; }
    const motChoix = e.target.closest('[data-mot-envoyer]');
    if (motChoix) {
      const mot = MOTS_AMOUR.find((m) => m.cle === motChoix.dataset.motEnvoyer);
      if (!mot.libre && !motsPremium) { motsOffre = true; afficher(); box.querySelector('[data-mots-panneau] .mots-offre')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      motChoix.disabled = true;
      try {
        await appelProfil({ action: 'annonce_discussion_envoyer', id: discId, mot: mot.cle }, session);
        const disc = liste.find((x) => x.id === discId);
        if (disc) disc.messages = [...(disc.messages || []), { moi: true, texte: `[[tayri:${mot.cle}]]`, le: new Date().toISOString() }];
        motsOuvert = null; afficher(); charger();
      } catch (err) { motChoix.disabled = false; if (err.code === 'mots_premium') { motsOffre = true; afficher(); } else alert(err.code === 'photos_requises' ? 'Ajoute tes 2 photos pour continuer.' : err.code === 'discussion_fermee' ? 'Cette discussion est terminée.' : 'Le mot n’est pas parti. Réessaie dans un instant.'); }
      return;
    }
    const b = e.target.closest('[data-inviter]');
    if (b) {
    const lien = `${location.origin}/?invite=${encodeURIComponent(b.dataset.inviter)}`;
    const texte = `Rejoins-moi sur TAYRI, l’appli de rencontres kabyles sérieuses de Lamia Femme Berbère : ${lien}`;
    try { if (navigator.share) { await navigator.share({ title: 'TAYRI', text: texte, url: lien }); return; } } catch { return; }
    try { await navigator.clipboard.writeText(texte); alert('Lien copié : colle-le dans WhatsApp, Messenger ou un SMS.'); } catch { prompt('Copie ce lien et envoie-le à tes amis :', lien); }
    return;
    }
    const finBtn = e.target.closest('[data-disc-fin]');
    if (finBtn) {
      finBtn.disabled = true;
      try {
        const r = await appelProfil({ action: 'annonce_discussion_fin', id: finBtn.closest('[data-disc]').dataset.disc, choix: finBtn.dataset.discFin }, session);
        if (r.couple) { location.href = '/notre-couple/'; return; }
        await charger();
      } catch { finBtn.disabled = false; }
      return;
    }
    const choixPrenom = e.target.closest('[data-disc-prenom]');
    if (choixPrenom) {
      choixPrenom.disabled = true;
      try { await appelProfil({ action: 'annonce_discussion_prenom', id: choixPrenom.closest('[data-disc]').dataset.disc, choix: choixPrenom.dataset.discPrenom }, session); await charger(); }
      catch (err) { choixPrenom.disabled = false; alert(err.code === 'prenom_absent' ? 'Ajoute d’abord ton prénom dans ton annonce.' : 'Ça n’a pas marché. Réessaie dans un instant.'); }
      return;
    }
    const ouvrir = e.target.closest('[data-disc-dematch]');
    if (ouvrir) { dematchOuvert = ouvrir.closest('[data-disc]').dataset.disc; afficher(); return; }
    if (e.target.closest('[data-disc-dematch-annuler]')) { dematchOuvert = null; afficher(); return; }
    const question = e.target.closest('[data-parcours-question]');
    if (question) { const t = question.closest('[data-disc]').querySelector('textarea'); if (t) { t.value = question.textContent.trim(); t.focus(); } return; }
    const valider = e.target.closest('[data-parcours-valider]');
    if (valider) {
      valider.disabled = true;
      try { await appelProfil({ action: 'annonce_parcours_valider', id: valider.closest('[data-disc]').dataset.disc, etape: valider.dataset.parcoursValider }, session); await charger(); } catch { valider.disabled = false; alert('La validation n’est pas passée. Réessaie.'); }
      return;
    }
    if (!e.target.closest('[data-disc-signaler]')) return;
    const id = e.target.closest('[data-disc]').dataset.disc;
    const { demanderSignalement, proposerFinPolie } = await import('/assets/signaler.js');
    const choix = await proposerFinPolie();
    if (!choix) return;
    if (choix === 'polie') { dematchOuvert = id; afficher(); box.querySelector(`[data-disc="${CSS.escape(id)}"] [data-disc-dematch-form]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    const sig = await demanderSignalement('Bloquer et signaler', 'La discussion sera fermée, vous ne vous reverrez plus, et la modération la lira.');
    if (!sig) return;
    try {
      await appelProfil({ action: 'annonce_discussion_signaler', id, ...sig }, session);
      // Un signalement protège aussi : les deux personnes ne se revoient plus, et le match s'arrête.
      const avec = liste.find((x) => x.id === id)?.avec_ref;
      if (avec) await appelProfil({ action: 'annonce_bloquer', ref: avec, motif: 'Discussion signalée' }, session).catch(() => {});
      clearInterval(minuterieDiscussions); await charger(); alert('Merci. La modération est prévenue.'); } catch { alert('Le signalement n’est pas parti. Réessaie.'); }
  });
  ecouter(box, 'keydown', (e) => { if (lecture.courante() && e.key === 'Enter' && !e.shiftKey && e.target.matches('textarea')) { e.preventDefault(); e.target.form.requestSubmit(); } });
}


// ---------------------------------------------------------------- supprimer mon compte
document.querySelector('[data-espace-supprimer]')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const st = document.querySelector('[data-supprimer-status]'), bouton = e.target.querySelector('button');
  const confirmation = String(new FormData(e.target).get('confirmation') || '').trim();
  if (confirmation.toUpperCase() !== 'SUPPRIMER') return say(st, 'Écris SUPPRIMER pour confirmer.', true);
  if (!confirm('Supprimer définitivement ton compte ? Ce n’est pas réversible.')) return;
  bouton.disabled = true;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    await appelProfil({ action: 'annonce_supprimer_compte', confirmation }, session);
    effacerCouple();
    await supabase.auth.signOut().catch(() => {});
    say(st, 'Ton compte est supprimé. Merci d’être passé·e chez Lamia, prends soin de toi.');
    setTimeout(() => { location.href = '/'; }, 2500);
  } catch (err) {
    bouton.disabled = false;
    say(st, err.code === 'abonnement_actif' ? 'Tu as un abonnement en cours : résilie-le d’abord dans « Mon abonnement », puis reviens ici.' : 'La suppression n’a pas fonctionné. Réessaie, ou écris à Lamia.', true);
  }
});

// Les parties repliées de Mon espace s'ouvrent quand un lien y mène, ou quand elles ont quelque chose à montrer (une soirée réservée).
function deplierEspace() {
  let cible = null;
  try { cible = location.hash.length > 1 ? document.querySelector(location.hash) : null; } catch { /* lien de connexion : pas une ancre */ }
  const pli = cible?.closest('details.espace-pli');
  if (pli) { pli.open = true; cible.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
}
addEventListener('hashchange', deplierEspace);
deplierEspace();
document.querySelectorAll('details.espace-pli[data-ouvre-si]').forEach((pli) => {
  const temoin = pli.querySelector(pli.dataset.ouvreSi);
  if (!temoin) return;
  const voir = () => { if (!temoin.hidden) pli.open = true; };
  new MutationObserver(voir).observe(temoin, { attributes: true, attributeFilter: ['hidden'] });
  voir();
});

// Numéro, Snap, Insta… masqué dans un message : on explique et on propose l'option qui débloque l'échange (Lamia, 28 déc. 2026).
// Appel vidéo réservé à Prestige : la fenêtre dit ce que c'est et mène à la formule (jamais dans l'appli Play).
function avisPrestigeVideo() {
  if (window.LFB_PLAY) return;
  document.querySelector('.avis-contact')?.remove();
  const d = document.createElement('dialog'); d.className = 'avis-contact';
  d.innerHTML = '<h2>★★ L’appel vidéo, privilège Prestige</h2><p>Voyez-vous et parlez-vous en vidéo, <strong>sans jamais donner ton numéro</strong>. La salle est privée, pour vous deux seulement, et rien n’est enregistré.</p><p>Avec Prestige, tu lances l’appel ; ton match le rejoint, même sans abonnement.</p><p class="bal-actions"><a class="btn btn-privilege" href="/abonnement/?formule=prestige">Passer à Prestige</a><button type="button" class="btn btn-line" data-avis-fermer>Plus tard</button></p>';
  document.body.append(d);
  d.addEventListener('click', (e) => { if (e.target.closest('[data-avis-fermer]')) d.close(); });
  d.addEventListener('close', () => d.remove());
  try { d.showModal(); } catch { d.setAttribute('open', ''); }
}
function avisContactMasque(libre) {
  document.querySelector('.avis-contact')?.remove();
  const d = document.createElement('dialog'); d.className = 'avis-contact';
  const corps = libre
    ? '<p>Dans les messages, les numéros, Snap, Insta et emails sont masqués. Pour passer au téléphone, utilise « Échanger nos numéros » en bas de la discussion : ton numéro n’est montré que quand vous l’avez partagé tous les deux.</p><p class="bal-actions"><button type="button" class="btn btn-ink" data-avis-numero>Échanger nos numéros</button><button type="button" class="btn btn-line" data-avis-fermer>Fermer</button></p>'
    : window.LFB_PLAY
      ? '<p>Dans les messages, les numéros, Snap, Insta et emails sont masqués, pour la sécurité de tous. L’échange de numéros n’est pas encore ouvert pour vous deux.</p><p class="bal-actions"><button type="button" class="btn btn-ink" data-avis-fermer>J’ai compris</button></p>'
      : '<p>Dans les messages, les numéros, Snap, Insta et emails sont masqués, pour la sécurité de tous.</p><p><strong>Pour échanger vos numéros ou vos réseaux</strong> avec le bouton prévu :</p><ul><li>la formule <strong>Passion</strong> (9 € par mois) : numéros et réseaux débloqués avec tes matchs, et 3 discussions à la fois. Si ton match l’a déjà, c’est ouvert pour vous deux ;</li><li>ou <strong>« Découvre ton match »</strong> (5 €, 7 jours, sans abonnement).</li></ul><p class="bal-actions"><a class="btn btn-privilege" href="/abonnement/">Voir la formule Passion</a><a class="btn btn-privilege" href="/abonnement/#unites">Option à 5 €</a><button type="button" class="btn btn-line" data-avis-fermer>Plus tard</button></p>';
  d.innerHTML = `<h2>Ton contact a été masqué</h2>${corps}`;
  document.body.append(d);
  d.addEventListener('click', (e) => {
    if (e.target.closest('[data-avis-fermer]')) d.close();
    if (e.target.closest('[data-avis-numero]')) { d.close(); document.querySelector('[data-disc-numero]')?.scrollIntoView({ block: 'center' }); document.querySelector('[data-disc-numero] input')?.focus(); }
  });
  d.addEventListener('close', () => d.remove());
  try { d.showModal(); } catch { d.setAttribute('open', ''); }
}

// Parrainage pour tous (31 déc. 2026) : 7 jours de « Découvre ton match » offerts tous les 2 amis inscrits avec le lien.
function blocParrainage(pr) {
  if (!pr?.code) return '';
  try { localStorage.setItem('lfb-mon-code', String(pr.code)); } catch { /* */ }
  const n = Number(pr.filleuls) || 0, par = Number(pr.par_recompense) || 2, reste = par - (n % par);
  return `<div class="parrainage-carte"><h3><svg class="ico" aria-hidden="true"><use href="/icones.svg#heart"/></svg> Invite tes amis, gagne 7 jours offerts</h3><p>Tous les ${par} amis qui s’inscrivent avec ton lien, tu reçois 7 jours pour voir la photo de ton match et échanger vos numéros, sans payer.</p><p class="parrainage-compte">${n} ami${n > 1 ? 's' : ''} inscrit${n > 1 ? 's' : ''} · encore ${reste} pour tes prochains 7 jours</p><button type="button" class="btn btn-privilege" data-inviter-ami="${esc(String(pr.code))}">Inviter mes amis sur WhatsApp</button></div>`;
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-inviter-ami]');
  if (!b) return;
  const lien = `${location.origin}/?invite=${encodeURIComponent(b.dataset.inviterAmi)}`;
  const texte = `Azul ! Je suis sur TAYRI, l’appli de rencontre kabyle sérieuse pour se marier, sans photo affichée. Inscris-toi gratuitement avec mon lien : ${lien}`;
  try { if (navigator.share) { await navigator.share({ title: 'TAYRI', text: texte }); return; } } catch { return; }
  location.href = `https://wa.me/?text=${encodeURIComponent(texte)}`;
});
