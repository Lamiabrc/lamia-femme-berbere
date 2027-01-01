import { verifierNaissance, dateMajorite } from '/majorite.mjs';
// Confirmation d'une fiche créée en live avec Lamia : la personne ouvre son lien personnel,
// voit sa fiche anonyme et choisit : « je confirme » (elle apparaît dans les profils) ou « je ne veux plus apparaître ».
import { api, esc, PUBLIC_KEY, creerCompte } from './confidences-commun.js';
import { createClient } from '/vendor/supabase.mjs';
import { creerLecteurSessionSwipe } from '/swipe-parcours.mjs';

const supabase = createClient('https://tybwvxinigahhntfeeur.supabase.co', PUBLIC_KEY);
import { lib, O } from './matching-options.mjs';

const zone = document.querySelector('[data-confirmer]');
const q = new URLSearchParams(location.search);
const n = q.get('n'), t = q.get('t');

const ERREURS = {
  lien_invalide: 'Ce lien ne fonctionne pas. Vérifie que tu l’as copié en entier, ou écris à Lamia pour qu’elle te le renvoie.',
  invalid_birth_date: 'Indique une date de naissance valide. Elle reste privée.',
  mineur: 'Tu dois avoir 18 ans ou plus pour créer ton compte et activer ton annonce.',
  age_invalide: 'Indique ton âge (18 ans minimum).',
  fiche_retiree: 'Cette fiche n’est plus sur le site. Écris à Lamia si tu veux revenir.',
  deja_liee: 'Cette fiche est déjà reliée à un autre compte. Écris à Lamia pour qu’elle t’aide.',
  photos_requises: 'Il faut 2 photos reçues pour confirmer ta fiche. Ajoute les photos manquantes ci-dessous, puis réessaie.',
  photos_a_remplacer: 'Des photos doivent être remplacées. Ouvre Mon espace pour les corriger, puis reviens sur ce lien.',
  email_non_confirme: 'Confirme ton adresse email avec le lien reçu par mail, puis reviens sur cette page.',
  login_required: 'Ta connexion a expiré. Reconnecte-toi puis reviens sur ce lien.',
  session_changee: 'Ton compte a changé. Recharge ce lien pour continuer avec le compte actuellement connecté.',
  session_indisponible: 'Ta connexion n’a pas pu être vérifiée. Réessaie dans un instant.',
  upload_incomplet: 'Les 2 photos ne sont pas toutes arrivées. Ta sélection est conservée : réessaie l’envoi.',
  upload_failed: 'L’envoi des photos n’a pas abouti. Ta sélection est conservée : réessaie.',
  profil_incomplet: 'Il manque encore des informations à ton annonce. Complète-la avec « Modifier ma fiche », puis réessaie l’activation.',
  annonce_en_pause: 'Tes rencontres sont en pause. Reprends-les dans Mon espace avant d’activer ton annonce.',
  compte_bloque: 'Ce compte ne peut pas activer d’annonce. Écris à Lamia pour qu’elle t’aide.',
  fiche_deja_associee: 'Une autre fiche est déjà associée à ce compte. Écris à Lamia pour qu’elle t’aide.',
  preference_concurrente: 'Ta fiche a changé ailleurs. Recharge ce lien pour reprendre son état actuel.',
};

const codeErreur = (code) => Object.assign(new Error(code), { code });
const mesurerFiche = (event) => { try { globalThis.window?.lfbEvent?.(event); } catch { /* la mesure ne bloque jamais le parcours */ } };
export function confirmationPhotosConfirmee(d, ref) {
  const p = d?.photos;
  const active = d?.profil_valide === true && p?.etat === 'validees';
  const attente = d?.profil_valide === false && d.examen_en_attente === true && p?.etat === 'a_verifier';
  if (d?.ok !== true || Number(d.fiche?.ref) !== Number(ref) || d.confirme !== true || d.infos_confirmees !== true || d.complet !== true
    || (!active && !attente) || p?.nombre !== 2 || p.requises !== 2
    || d.retire === true || d.efface === true || d.supprimee === true) throw codeErreur('confirmation_non_confirmee');
  return d;
}

export async function confirmerInformationsFiche({ appeler = api, n, t }) {
  const d = await appeler({ action: 'annonce_confirmer_infos_outil', n, t });
  if (d?.ok !== true || Number(d.ref) !== Number(n) || d.infos_confirmees !== true || typeof d.compte !== 'boolean') throw codeErreur('confirmation_non_confirmee');
  return d;
}

// Toute réussite vient du serveur, après la liaison et les fichiers réellement reçus.
export function creerFinalisationFiche({ auth, appeler = api, chargerOutils = () => import('/assets/annonces.js'), n, t, progression = () => {}, sessionChangee = () => {} }) {
  let compte = null, sequence = 0, occupe = false, detruit = false;
  const session = creerLecteurSessionSwipe(auth, { compte: () => compte });
  const valide = (g) => !detruit && g === sequence;
  const verifierSession = async (g) => {
    const s = await session();
    if (!valide(g)) throw codeErreur('action_invalidee');
    return s;
  };
  const abonnement = auth.onAuthStateChange?.((_event, s) => {
    if (detruit || !compte || s?.user?.id === compte) return;
    sequence += 1; occupe = false; sessionChangee();
  });
  async function finaliser({ photos = [], compteAttendu, birth_date } = {}) {
    const naissance = verifierNaissance(birth_date);
    if (!naissance.ok) throw codeErreur(naissance.error);
    if (occupe || detruit) return null;
    const g = ++sequence; occupe = true;
    compte ||= compteAttendu || null;
    const demande = async (body) => {
      const s = await verifierSession(g); compte ||= s.user.id;
      const r = await appeler({ ...body, n, t, birth_date }, s.access_token);
      await verifierSession(g);
      return r;
    };
    try {
      progression('Liaison de ta fiche…');
      const liee = await demande({ action: 'annonce_lier_fiche_outil' });
      if (liee?.ok !== true || Number(liee.ref) !== Number(n)) throw codeErreur('liaison_non_confirmee');
      progression('Vérification de tes photos…');
      const v = await demande({ action: 'annonce_medias_verifier' });
      if (v?.ok !== true || typeof v.medias_ok !== 'boolean' || !Number.isSafeInteger(v.photos) || v.photos < 0 || (v.medias_ok && v.photos < 2)) throw codeErreur('verification_non_confirmee');
      if (!v.medias_ok) {
        const manque = Math.max(0, 2 - v.photos);
        if (!manque) throw codeErreur('photos_a_remplacer');
        if (photos.length < manque) throw codeErreur('photos_requises');
        progression('Envoi de tes photos…');
        const outils = await chargerOutils(), s = await verifierSession(g);
        // Après un envoi interrompu, les premières photos peuvent déjà être reçues.
        const envoye = await outils.envoyerPhotosCompte(photos.slice(-manque), s.access_token, { n, t, birth_date, verifierSession: () => verifierSession(g) });
        await verifierSession(g);
        if (envoye !== true) throw codeErreur('upload_incomplet');
      }
      progression('Envoi de ton profil pour examen…');
      const resultat = confirmationPhotosConfirmee(await demande({ action: 'annonce_confirmer_outil' }), n);
      mesurerFiche('fiche_activation_confirmee');
      return resultat;
    } catch (e) { if (!valide(g)) return null; throw e; }
    finally { if (valide(g)) occupe = false; }
  }
  return { finaliser, annuler() { sequence += 1; occupe = false; }, detruire() { if (detruit) return; detruit = true; sequence += 1; abonnement?.data?.subscription?.unsubscribe?.(); } };
}

function fiche(f) {
  const infos = [f.age && `${f.age} ans`, f.pays && lib(f.pays), f.situation && lib(f.situation), f.enfants === 'Oui' ? 'avec enfant(s)' : f.enfants === 'Non' ? 'sans enfant' : '', f.etudes && `études : ${lib(f.etudes).toLowerCase()}`].filter(Boolean);
  const ages = f.age_min || f.age_max ? ` · ${f.age_min || 18} à ${f.age_max || 99} ans` : '';
  return `<article class="confirmer-fiche">
    <p class="confirmer-num">Fiche n° ${esc(f.ref)} · ${f.genre === 'femme' ? 'une femme' : 'un homme'}</p>
    <p class="confirmer-infos">${esc(infos.join(' · '))}</p>
    ${f.ville || f.village ? `<p class="confirmer-infos">${esc([f.ville, f.village && `village : ${f.village}`].filter(Boolean).join(' · '))}</p>` : ''}
    ${f.profil ? `<h3>Qui je suis</h3><p data-membre>${esc(f.profil)}</p>` : ''}
    <h3>Qui je cherche${esc(ages)}</h3><p>${esc(f.recherche || 'À préciser avec Lamia.')}</p>
  </article>`;
}

// « Modifier ma fiche » : tout est déjà rempli avec ce que Lamia a noté ; la personne corrige et enregistre elle-même.
const ETUDES = [...O.etudeCategorie, ...Object.values(O.etudeDetail).flat()];
const choix = (nom, titre, liste, v) => `<label>${titre}<select name="${nom}"><option value="">—</option>${[...new Set([...(v && !liste.includes(v) ? [v] : []), ...liste])].map((x) => `<option value="${esc(x)}"${x === v ? ' selected' : ''}>${esc(lib(x))}</option>`).join('')}</select></label>`;
const champ = (nom, titre, v, max) => `<label>${titre}<input name="${nom}" maxlength="${max}" value="${esc(v || '')}"></label>`;
const formulaire = (f) => `<form class="confirmer-modif" data-form-modif hidden>
  <p><strong>Corrige ce qui ne va pas, puis enregistre.</strong> C’est pris en compte tout de suite.</p>
  <label>Ton âge<input name="age" type="number" min="18" max="99" value="${esc(f.age || '')}" required></label>
  ${choix('pays', 'Le pays où tu vis', O.pays, f.pays)}
  ${champ('ville', 'Ta ville', f.ville, 60)}
  ${champ('village', 'Ton village ou ta ville d’origine', f.village, 60)}
  ${champ('metier', 'Ton métier ou ton secteur d’activité', f.metier, 80)}
  ${choix('situation', 'Ta situation', O.situation, f.situation)}
  ${choix('enfants', 'Tu as des enfants ?', O.enfants, f.enfants)}
  ${choix('etudes', 'Tes études', ETUDES, f.etudes)}
  ${choix('religion', 'Ta religion', O.religion, f.religion)}
  ${choix('pratique', 'Ta pratique', O.pratique, f.pratique)}
  <label>Qui je suis<textarea name="profil" rows="4" maxlength="700">${esc(f.profil || '')}</textarea></label>
  <label>Qui je cherche<textarea name="recherche" rows="4" maxlength="700">${esc(f.recherche || '')}</textarea></label>
  <label>Âge recherché, de<input name="age_min" type="number" min="18" max="99" value="${esc(f.age_min || '')}"></label>
  <label>à<input name="age_max" type="number" min="18" max="99" value="${esc(f.age_max || '')}"></label>
  ${champ('secteur', 'Où tu cherches (pays, région)', f.secteur, 120)}
  <button type="submit" class="po-btn">Enregistrer ma fiche</button>
  <p class="confirmer-note">Ne mets ni numéro, ni TikTok, ni email : ils sont retirés automatiquement.</p></form>`;
const effacer = `<p class="confirmer-note"><button type="button" class="confirmer-lien" data-effacer>Demander l’effacement de mes informations</button></p>`;

// Quelqu'un a choisi cette fiche : son annonce anonyme, et ce qu'il reste à faire pour répondre.
function choisie(d) {
  const l = d.interets || [];
  if (!l.length) return '';
  const n = l.length, plus = n > 3 ? `<p class="confirmer-note">Et ${n - 3} autre${n - 3 > 1 ? 's' : ''} : tu les verras dans ton espace.</p>` : '';
  const suite = d.confirme && d.compte
    ? '<p class="confirmer-actions"><a class="po-btn" href="/mon-espace/#interets">Répondre dans mon espace</a></p>'
    : d.confirme
      ? '<p><strong>Dernière étape :</strong> crée ton accès ci-dessous pour répondre.</p>'
      : '<p><strong>Pour répondre, il te reste à confirmer ta fiche, créer ton compte et ajouter 2 photos.</strong> C’est gratuit et ça prend une minute. Personne ne verra ton prénom, tes contacts ni tes photos dans les profils.</p><p class="confirmer-actions"><button type="button" class="po-btn" data-aller-confirmer>Confirmer ma fiche et créer mon compte</button></p>';
  return `<section class="confirmer-choisie">
    <h2><svg class="ico" aria-hidden="true"><use href="/icones.svg#mail"/></svg> ${n > 1 ? `${n} personnes s’intéressent` : 'Quelqu’un s’intéresse'} à toi</h2>
    <p>${n > 1 ? 'Voici leurs annonces, anonymes comme la tienne.' : 'Voici son annonce, anonyme comme la tienne.'}</p>
    ${l.slice(0, 3).map(fiche).join('')}${plus}${suite}
  </section>`;
}

let arreterParcours = () => {};
function afficher(d) {
  arreterParcours(); arreterParcours = () => {};
  if (d.profil_valide === true || d.examen_en_attente === true) { try { confirmationPhotosConfirmee(d, n); } catch { d = { ...d, profil_valide: false, examen_en_attente: false }; } }
  afficherFiche(d);
  if (d.corrige && !d.retire && !d.efface) zone.insertAdjacentHTML('afterbegin', '<p class="confirmer-etat" role="status"><strong>✓ Ta fiche est à jour.</strong></p>');
  if (!d.retire && !d.efface) zone.insertAdjacentHTML('afterbegin', choisie(d));
  // Arrivée depuis « Modifier mon annonce » : le formulaire s'ouvre directement.
  if (location.hash === '#modifier') zone.querySelector('[data-modifier]')?.click();
}
// L'en-tête de la page (« Ta fiche est prête ») suit l'état réel de la fiche.
function entete(titre, texte) {
  const h = document.querySelector('.po-hero h1'), p = document.querySelector('.po-hero .po-lead');
  if (h) h.textContent = titre;
  if (p) p.textContent = texte;
}
function afficherFiche(d) {
  const f = d.fiche;
  // Fiche supprimée avec son contenu (2 déc. 2026) : elle ne peut plus être confirmée. On le dit, sans montrer de texte effacé,
  // et on donne un chemin : créer son profil soi-même, ou écrire à Lamia.
  if (d.supprimee) {
    const le = d.supprimee_le ? new Date(d.supprimee_le).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }) : '';
    entete('Cette fiche n’existe plus', `La fiche n° ${f?.ref || ''} a été supprimée${le ? ` le ${le}` : ''}. Elle ne peut plus être confirmée.`);
    zone.innerHTML = `<div class="confirmer-etat"><p><strong>Tu veux rejoindre les rencontres de Lamia ?</strong> Crée ton profil : c’est gratuit et ça prend une minute. Il reste anonyme : ni prénom, ni TikTok, ni numéro, ni photo dans les profils.</p>
      <p class="confirmer-actions"><a class="po-btn" href="/rencontres/#confier">Créer mon profil</a><a class="po-btn-verre" href="/confidences/">Écrire à Lamia</a></p></div>`;
    return;
  }
  if (d.efface) {
    zone.innerHTML = `<div class="confirmer-etat"><p><strong>C’est noté.</strong> Ta fiche est retirée du site et Lamia est prévenue de ta demande d’effacement.</p><p>Merci de ta confiance, et belle route à toi.</p></div>`;
    return;
  }
  if (d.retire) {
    entete('Ta fiche n’apparaît plus', 'Elle a été retirée du site et ne peut plus être confirmée telle quelle.');
    zone.innerHTML = `${fiche(f)}<div class="confirmer-etat"><p><strong>Ta fiche n’apparaît plus sur le site.</strong> C’est noté, et Lamia est prévenue. Si tu changes d’avis, écris-lui, ou crée ton profil toi-même.</p><p class="confirmer-actions"><a class="po-btn-verre" href="/confidences/">Écrire à Lamia</a><a class="po-btn-verre" href="/rencontres/#confier">Créer mon profil</a></p></div>`;
    return;
  }
  if (d.examen_en_attente === true) {
    entete('Ton profil attend l’examen de Lamia', 'Tes informations et tes photos sont reçues. Lamia examine ton profil avant sa publication.');
    zone.innerHTML = `${fiche(f)}<div class="confirmer-etat" role="status"><p><strong>Ton profil est bien arrivé. Il reste en attente de l’examen de Lamia.</strong></p><p>Tu peux suivre son état dans Mon espace. Tes photos et tes coordonnées restent privées.</p><p class="confirmer-actions"><a class="po-btn" href="/mon-espace/">Suivre mon profil</a></p></div>`;
    return;
  }
  if (d.profil_valide) {
    entete('Ton annonce est activée', 'Tes 2 photos sont reçues et ton annonce est active. Retrouve les rencontres dans ton espace.');
    zone.innerHTML = `${fiche(f)}<div class="confirmer-etat" role="status"><p><strong>Ton annonce est activée. Tes 2 photos sont bien reçues.</strong></p>
      <p>Ton prénom, tes contacts et tes photos ne sont pas publiés dans les profils.</p>
      <p class="confirmer-actions"><a class="po-btn" href="/mon-espace/">Retrouver mon suivi</a>${d.profil_valide ? '<a class="po-btn-verre" href="/rencontres/swipe/">Découvrir les profils</a>' : ''}</p>
      <p class="confirmer-actions"><button type="button" class="po-btn-verre" data-modifier>Modifier ma fiche</button><button type="button" class="po-btn-verre" data-retirer>Je ne veux plus apparaître</button></p>${formulaire(f)}${effacer}</div>`;
    return;
  }
  // Une seule étape : la fiche, puis un seul bouton qui confirme et crée l'accès.
  zone.innerHTML = `<p class="confirmer-intro">Voici ta fiche. Elle est <strong>anonyme</strong> : ni prénom, ni TikTok, ni numéro, ni photo.</p>
    ${fiche(f)}
    <div class="confirmer-etat" data-simple style="scroll-margin-top:6rem"><p class="annonce-vide">Un instant…</p></div>
    <p class="confirmer-note">Pas tout à fait ça ? <button type="button" class="confirmer-lien" data-modifier>Modifier ma fiche</button> · <button type="button" class="confirmer-lien" data-retirer>Ne pas apparaître</button></p>
    ${formulaire(f)}${effacer}`;
  monterSimple(d);
}

// Navigateur de TikTok, Instagram, Facebook… : l'ajout de photos y est souvent bloqué (1er janv. 2027, membre bloquée
// depuis un lien TikTok). On le dit avant le choix des photos, avec un lien à ouvrir dans Chrome ou Safari.
const APPLI_INTEGREE = [[/musical_ly|BytedanceWebview|TikTok|trill/i, 'TikTok'], [/Instagram/i, 'Instagram'], [/FBAN|FBAV|FB_IAB|FBIOS|Messenger/i, 'Facebook'], [/Snapchat/i, 'Snapchat']];
export function avisNavigateurIntegre(ua = globalThis.navigator?.userAgent || '', url = globalThis.location?.href || '') {
  const app = APPLI_INTEGREE.find(([re]) => re.test(ua));
  if (!app) return '';
  const android = /Android/i.test(ua);
  let chrome = '';
  try { const u = new URL(url); chrome = android ? `<a class="po-btn" href="intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;end">Ouvrir dans Chrome</a>` : ''; } catch { /* */ }
  const consigne = android ? 'touche ⋮ en haut à droite, puis « Ouvrir dans le navigateur »' : 'touche … ou l’icône de partage, puis « Ouvrir dans Safari »';
  return `<div class="confirmer-erreur" role="alert" data-appli-photos><p><strong>Tu es dans le navigateur de ${app[1]} : il bloque souvent l’ajout de photos.</strong></p><p>Pour ajouter tes photos, ouvre cette page dans ${android ? 'Chrome' : 'Safari'} : ${consigne}. Ta fiche et ton compte sont gardés.</p><p class="confirmer-actions">${chrome}<button type="button" class="po-btn-verre" data-copier-lien>Copier le lien</button></p></div>`;
}
const htmlChoixPhotos = `<p>Ajoute <strong>2 photos réelles de toi, avec ton visage visible</strong>. Elles restent privées et ne sont pas publiées dans les profils. Lamia examine ton profil avant sa publication.</p><label class="annonce-depot">＋ Choisir mes 2 photos<input type="file" accept="image/*" multiple hidden data-e3-fichiers></label><ul class="annonce-apercu" data-e3-liste></ul><p class="confirmer-note" role="status" data-e3-msg></p>`;
async function installerChoixPhotos(z, etat, { minimum = 2, bouton, suite, chargerOutils = () => import('/assets/annonces.js') }) {
  const ul = z.querySelector('[data-e3-liste]'), msg = z.querySelector('[data-e3-msg]'), input = z.querySelector('[data-e3-fichiers]');
  const courant = () => z.isConnected !== false && z.querySelector('[data-e3-liste]') === ul;
  const maj = (outils) => {
    if (!courant()) return;
    outils.apercuPhotos(ul, etat.photos, (i) => { etat.photos.splice(i, 1); maj(outils); });
    bouton.disabled = etat.photos.length < minimum;
  };
  bouton.disabled = etat.photos.length < minimum;
  let outils;
  try { outils = await chargerOutils(); } catch {
    if (courant()) { msg.textContent = 'Les photos n’ont pas pu être préparées. Actualise cette page pour réessayer.'; bouton.disabled = true; }
    return;
  }
  if (!courant()) return;
  maj(outils);
  input.addEventListener('change', async (e) => {
    const fichiers = [...e.target.files]; e.target.value = ''; if (!fichiers.length) return;
    bouton.disabled = true; msg.textContent = 'Préparation…';
    try {
      const { bonnes, refus } = await outils.preparerPhotos(fichiers);
      if (!courant()) return;
      etat.photos = [...etat.photos, ...bonnes].slice(-2); msg.textContent = refus[0] || '';
    } catch { if (courant()) msg.textContent = 'Cette photo ne peut pas être lue. Choisis-en une autre, ou refais la photo.'; }
    maj(outils);
  });
  bouton.addEventListener('click', () => { if (!bouton.disabled) suite?.(); });
}

// Le consentement, le compte et l'activation sont trois états distincts.
async function monterSimple(d) {
  const z = zone.querySelector('[data-simple]');
  if (!z) return;
  let session;
  try { const r = await supabase.auth.getSession(); if (r.error) throw r.error; session = r.data?.session; }
  catch { if (zone.querySelector('[data-simple]') === z) z.innerHTML = '<p class="confirmer-erreur">Ta connexion n’a pas pu être vérifiée. Actualise cette page pour réessayer.</p>'; return; }
  if (zone.querySelector('[data-simple]') !== z) return;
  let avancer = () => {};
  const finalisation = creerFinalisationFiche({ auth: supabase.auth, n, t, progression: (texte) => avancer(texte), sessionChangee: () => {
    z.innerHTML = '<p class="confirmer-erreur">Ton compte a changé ou ta connexion a expiré. Recharge ce lien pour continuer.</p><p><a class="po-btn-verre" href="' + esc(location.pathname + location.search) + '">Recharger mon annonce</a></p>';
  } });
  const finir = async (s, dire, photos = [], progression = () => {}, birth_date) => {
    avancer = progression;
    try {
      const resultat = await finalisation.finaliser({ photos, compteAttendu: s?.user?.id, birth_date });
      if (!resultat || zone.querySelector('[data-simple]') !== z) return;
      finalisation.detruire(); afficher(resultat);
      if (resultat.profil_valide === true) location.assign('/rencontres/swipe/?bienvenue=1');
    } catch (e) {
      if (zone.querySelector('[data-simple]') === z) dire(ERREURS[e.code] || 'L’activation n’a pas abouti. Ta sélection est conservée : réessaie dans un instant.');
    }
  };
  const guide = parcours(z, finir, () => finalisation.annuler(), () => import('/assets/annonces.js'), {
    infosConfirmees: d.infos_confirmees === true, compteLie: d.compte === true, sessionInitiale: session,
    photosNombre: d.photos?.nombre || 0, recharger: () => agir('annonce_fiche_outil'),
  });
  arreterParcours = () => { guide.detruire(); finalisation.detruire(); };
}

// 1. confirmer les informations · 2. email · 3. mot de passe · 4. photos et activation.
function parcours(z, finir, annuler = () => {}, chargerOutils = () => import('/assets/annonces.js'), options = {}) {
  const auth = options.auth || supabase.auth, creer = options.creerCompte || creerCompte;
  const confirmerInfos = options.confirmerInfos || (() => confirmerInformationsFiche({ n, t }));
  const etat = { infos: options.infosConfirmees === true, email: options.sessionInitiale?.user?.email || '', birth_date: '', mode: options.compteLie ? 'connexion' : 'creer', photos: [], session: options.sessionInitiale || null };
  let revision = 0, detruit = false, etapeActive = 0;
  const mesures = new Set();
  const noter = (event) => { if (!mesures.has(event)) { mesures.add(event); mesurerFiche(event); } };
  noter('fiche_parcours_ouvert');
  const courant = (r) => !detruit && revision === r && z.isConnected !== false;
  const entete = (i, titre) => `<p class="confirmer-note" style="margin:0 0 4px;letter-spacing:.04em">ÉTAPE ${i} SUR 4</p><div style="display:flex;gap:6px;margin:0 0 14px" aria-hidden="true">${[1, 2, 3, 4].map((k) => `<span style="flex:1;height:5px;border-radius:3px;background:${k <= i ? '#7a1e3a' : '#e8d9cc'}"></span>`).join('')}</div><h2 style="margin:0 0 8px">${titre}</h2>`;
  const retour = (i) => `<p class="confirmer-note"><button type="button" class="confirmer-lien" data-etape="${i}">‹ Revenir</button></p>`;
  const merci = '<p><strong>Merci d’avoir confirmé ton annonce. Il ne te reste plus qu’à créer ton compte.</strong></p>';
  const attendreEmail = () => {
    revision += 1; annuler(); etapeActive = 0;
    z.innerHTML = '<p class="confirmer-etat" role="status"><strong>Confirme ton email pour continuer.</strong></p><p>Ouvre le lien reçu par email (regarde aussi les courriers indésirables), puis reviens ici : tes informations sont déjà confirmées et tu reprendras à l’ajout de tes photos.</p><p><button type="button" class="po-btn" data-reprendre>J’ai confirmé mon email : continuer</button></p><p><a class="po-btn-verre" href="/mon-espace/?retour=' + encodeURIComponent(location.pathname + location.search) + '">Me connecter / recevoir un lien</a></p>';
  };
  const etapes = {
    1: () => {
      z.innerHTML = `${entete(1, 'Confirme ton annonce')}<p>Si cette annonce te correspond, confirme ses informations. Ton compte et tes photos seront ajoutés ensuite.</p><p class="confirmer-actions"><button type="button" class="po-btn" data-confirmer-infos>Confirmer mon annonce</button></p><p class="confirmer-note" role="status" data-infos-msg></p>`;
      const bouton = z.querySelector('[data-confirmer-infos]'), msg = z.querySelector('[data-infos-msg]'), r = revision;
      bouton.addEventListener('click', async () => {
        if (bouton.disabled) return;
        bouton.disabled = true; msg.textContent = 'Confirmation de tes informations…';
        try {
          const d = await confirmerInfos();
          if (!courant(r)) return;
          if (d?.ok !== true || Number(d.ref) !== Number(n) || d.infos_confirmees !== true || typeof d.compte !== 'boolean') throw codeErreur('confirmation_non_confirmee');
          noter('fiche_infos_confirmees');
          etat.infos = true; if (d.compte) etat.mode = 'connexion';
          aller(2);
        } catch (e) { if (courant(r)) { msg.textContent = ERREURS[e.code] || 'Tes informations n’ont pas pu être confirmées. Réessaie dans un instant.'; bouton.disabled = false; } }
      });
    },
    2: () => {
      z.innerHTML = `${entete(2, 'Ton email')}${merci}<form class="confirmer-modif" data-email><label>Ta date de naissance <small>(elle reste privée ; seul ton âge sera affiché)</small><input name="birth_date" type="date" autocomplete="bday" max="${dateMajorite()}" required value="${esc(etat.birth_date)}"></label><p class="confirmer-note" role="alert" data-naissance-msg></p><label>Ton email<input name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" required value="${esc(etat.email)}"></label><button type="submit" class="po-btn">OK</button></form><p class="confirmer-note">Tu as déjà un compte ? Utilise son email, puis choisis « J’ai déjà un compte » à l’étape suivante.</p>`;
      const f = z.querySelector('form'); f.email.focus();
      f.addEventListener('submit', (e) => { e.preventDefault(); const naissance = verifierNaissance(f.birth_date.value); if (!naissance.ok) { z.querySelector('[data-naissance-msg]').textContent = ERREURS[naissance.error]; return; } if (!f.reportValidity()) return; etat.birth_date = f.birth_date.value; if (etat.email !== f.email.value.trim()) etat.session = null; etat.email = f.email.value.trim(); noter('fiche_email_valide'); aller(etat.session ? 4 : 3); });
    },
    3: () => {
      z.innerHTML = `${entete(3, 'Ton mot de passe')}<form class="confirmer-modif" data-compte><p>Avec <strong>${esc(etat.email)}</strong> et ce mot de passe, tu retrouves ton compte.</p><p class="confirmer-actions"><button type="button" class="po-btn-verre" data-mode="creer" aria-pressed="${etat.mode === 'creer'}">Je crée mon compte</button><button type="button" class="po-btn-verre" data-mode="connexion" aria-pressed="${etat.mode === 'connexion'}">J’ai déjà un compte</button></p><label>Ton mot de passe${etat.mode === 'creer' ? ' (8 caractères minimum)' : ''}<input name="mdp" type="password" minlength="${etat.mode === 'creer' ? 8 : 1}" maxlength="72" autocomplete="${etat.mode === 'creer' ? 'new-password' : 'current-password'}" required></label><button type="submit" class="po-btn" data-compte-ok>OK</button><p class="confirmer-note" role="status" data-compte-msg></p><p><a href="/mon-espace/?retour=${encodeURIComponent(location.pathname + location.search)}">Mot de passe oublié / recevoir un lien de connexion</a></p></form>${retour(2)}`;
      const f = z.querySelector('form'), msg = f.querySelector('[data-compte-msg]'), bouton = f.querySelector('[data-compte-ok]'), r = revision; f.mdp.focus();
      f.addEventListener('submit', async (e) => {
        e.preventDefault(); if (bouton.disabled || !f.reportValidity()) return;
        bouton.disabled = true; msg.textContent = etat.mode === 'creer' ? 'Création de ton compte…' : 'Connexion…';
        const mdp = f.mdp.value;
        if (etat.mode === 'creer') {
          try { await creer({ email: etat.email, password: mdp, source: 'fiche-live', birth_date: etat.birth_date }); }
          catch (err) {
            if (!courant(r) || f.isConnected === false) return;
            if (err.code === 'confirmation_requise') { attendreEmail(); return; }
            if (err.code === 'compte_existe') { etat.mode = 'connexion'; f.mdp.autocomplete = 'current-password'; f.mdp.minLength = 1; }
            else { msg.textContent = err.code === 'trop_de_demandes' ? 'Plusieurs comptes viennent d’être créés depuis cette connexion. Réessaie dans une heure.' : err.code === 'mot_de_passe' ? 'Choisis un mot de passe d’au moins 8 caractères, moins facile à deviner.' : err.code === 'email_invalide' ? 'Cet email ne semble pas valide. Reviens à l’étape précédente pour le corriger.' : 'Le compte n’a pas pu être créé. Réessaie dans un instant.'; bouton.disabled = false; return; }
          }
        }
        if (!courant(r) || f.isConnected === false) return;
        let co;
        try { co = await auth.signInWithPassword({ email: etat.email, password: mdp }); }
        catch { if (courant(r)) { msg.textContent = 'La connexion n’a pas abouti. Réessaie dans un instant.'; bouton.disabled = false; } return; }
        if (!courant(r) || f.isConnected === false) return;
        if (co.error?.code === 'email_not_confirmed') { attendreEmail(); return; }
        if (co.error || !co.data?.session?.user?.id) { msg.textContent = 'Email ou mot de passe incorrect. Tu peux réessayer ici ou recevoir un lien de connexion.'; bouton.disabled = false; return; }
        etat.session = { user: { id: co.data.session.user.id, email: co.data.session.user.email || etat.email } };
        noter('fiche_acces_confirme');
        aller(4);
      });
    },
    4: () => {
      if (!etat.session || !verifierNaissance(etat.birth_date).ok) { aller(2); return; }
      noter('fiche_photos_ouvertes');
      const minimum = Math.max(0, 2 - (options.photosNombre || 0)), r = revision;
      z.innerHTML = `${entete(4, 'Tes 2 photos réelles')}${minimum ? avisNavigateurIntegre() : ''}${etat.session.user.email ? `<p>Compte connecté : <strong>${esc(etat.session.user.email)}</strong>.</p>` : ''}${minimum ? htmlChoixPhotos : '<p>Tes 2 photos sont déjà reçues. Lamia les examine avant la publication de ton profil.</p>'}<p class="confirmer-actions"><button type="button" class="po-btn" data-photos-ok${minimum && etat.photos.length < minimum ? ' disabled' : ''}>${minimum ? 'Envoyer mes photos pour examen' : 'Envoyer mon profil pour examen'}</button></p><p class="confirmer-note" role="status" data-final-msg></p><p><a class="confirmer-lien" href="/mon-espace/?retour=${encodeURIComponent(location.pathname + location.search)}">Changer de compte / me reconnecter</a></p>`;
      const bouton = z.querySelector('[data-photos-ok]'), msg = z.querySelector('[data-final-msg]');
      bouton.addEventListener('click', async () => {
        if (bouton.disabled) return;
        bouton.disabled = true;
        await finir(etat.session, (texte) => { if (courant(r)) { msg.textContent = texte; bouton.disabled = false; } }, etat.photos, (texte) => { if (courant(r)) msg.textContent = texte; }, etat.birth_date);
      });
      if (minimum) installerChoixPhotos(z, etat, { minimum, bouton, chargerOutils });
    },
  };
  const aller = (i) => { if (detruit) return; annuler(); revision += 1; etapeActive = i; etapes[i](); z.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  z.addEventListener('click', (e) => {
    const b = e.target.closest('[data-etape], [data-mode], [data-reprendre]'); if (!b || b.disabled || detruit) return;
    if (b.hasAttribute('data-reprendre')) { options.recharger?.(); return; }
    if (b.dataset.mode) { if (etapeActive !== 3 || z.querySelector('[data-compte-ok]')?.disabled) return; etat.mode = b.dataset.mode === 'connexion' ? 'connexion' : 'creer'; aller(3); return; }
    aller(Number(b.dataset.etape));
  });
  aller(etat.infos ? 2 : 1);
  return { detruire() { detruit = true; revision += 1; annuler(); } };
}

async function agir(action, extra = {}) {
  zone.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  try { const { data: { session } } = await supabase.auth.getSession(); afficher(await api({ action, n, t, ...extra }, session?.access_token)); }
  catch (e) { zone.innerHTML = `<p class="confirmer-erreur">${esc(ERREURS[e.code] || 'Un souci est survenu. Réessaie dans un instant.')}</p>`; }
}

zone.addEventListener('click', (e) => {
  if (e.target.closest('[data-aller-confirmer]')) { const c = zone.querySelector('[data-simple]'); c?.scrollIntoView({ behavior: 'smooth', block: 'center' }); c?.querySelector('input, [data-tout]')?.focus({ preventScroll: true }); }
  else if (e.target.closest('[data-confirmer-oui]')) agir('annonce_confirmer_outil');
  else if (e.target.closest('[data-retirer]') && confirm('Ta fiche ne sera plus visible sur le site. Tu confirmes ?')) agir('annonce_retirer_outil');
  else if (e.target.closest('[data-modifier]')) { const fm = zone.querySelector('[data-form-modif]'); fm.hidden = false; fm.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  else if (e.target.closest('[data-effacer]') && confirm('Ta fiche sera retirée du site et ta demande d’effacement sera transmise à Lamia. Tu confirmes ?')) agir('annonce_effacer_outil');
});
zone.addEventListener('submit', (e) => {
  if (!e.target.closest('[data-form-modif]')) return;
  e.preventDefault();
  agir('annonce_modifier_outil', { fiche: Object.fromEntries(new FormData(e.target)) });
});

if (!n || !t) zone.innerHTML = `<p class="confirmer-erreur">${esc(ERREURS.lien_invalide)}</p>`;
else agir('annonce_fiche_outil');

globalThis.document?.addEventListener?.('click', async (e) => {
  const b = e.target.closest?.('[data-copier-lien]');
  if (!b) return;
  try { await navigator.clipboard.writeText(location.href); } catch {
    const t = document.createElement('textarea'); t.value = location.href; document.body.append(t); t.select();
    try { document.execCommand('copy'); } catch { /* */ }
    t.remove();
  }
  b.textContent = 'Lien copié : colle-le dans ' + (/Android/i.test(navigator.userAgent) ? 'Chrome' : 'Safari');
});
