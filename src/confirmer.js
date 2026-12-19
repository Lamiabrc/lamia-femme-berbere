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
};

const codeErreur = (code) => Object.assign(new Error(code), { code });
export function confirmationPhotosConfirmee(d, ref) {
  const p = d?.photos;
  if (d?.ok !== true || Number(d.fiche?.ref) !== Number(ref) || d.confirme !== true || d.infos_confirmees !== true || d.complet !== true
    || typeof d.profil_valide !== 'boolean' || p?.nombre !== 2 || p.requises !== 2 || !['a_verifier', 'validees'].includes(p.etat)
    || d.retire === true || d.efface === true || d.supprimee === true) throw codeErreur('confirmation_non_confirmee');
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
  async function finaliser({ photos = [], compteAttendu } = {}) {
    if (occupe || detruit) return null;
    const g = ++sequence; occupe = true;
    compte ||= compteAttendu || null;
    const demande = async (body) => {
      const s = await verifierSession(g); compte ||= s.user.id;
      const r = await appeler({ ...body, n, t }, s.access_token);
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
        const envoye = await outils.envoyerPhotosCompte(photos.slice(-manque), s.access_token, { n, t, verifierSession: () => verifierSession(g) });
        await verifierSession(g);
        if (envoye !== true) throw codeErreur('upload_incomplet');
      }
      progression('Confirmation de ta fiche…');
      return confirmationPhotosConfirmee(await demande({ action: 'annonce_confirmer_outil' }), n);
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
  if (d.confirme === true) { try { confirmationPhotosConfirmee(d, n); } catch { d = { ...d, confirme: false }; } }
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
  if (d.confirme) {
    entete(d.profil_valide ? 'Ta fiche est confirmée' : 'Tes photos sont reçues', d.profil_valide ? 'Ton profil est validé. Tu peux retrouver les rencontres dans ton espace.' : 'Lamia doit encore vérifier ton profil avant de le valider.');
    zone.innerHTML = `${fiche(f)}<div class="confirmer-etat" role="status"><p><strong>${d.profil_valide ? 'Merci, ta fiche et tes 2 photos sont confirmées.' : 'Ta fiche et tes 2 photos sont bien reçues. Lamia doit encore vérifier ton profil.'}</strong></p>
      <p>Ton prénom, tes contacts et tes photos ne sont pas publiés dans les profils.</p>
      <p class="confirmer-actions"><a class="po-btn" href="/mon-espace/">Retrouver mon suivi</a>${d.profil_valide ? '<a class="po-btn-verre" href="/rencontres/swipe/">Découvrir les profils</a>' : ''}</p>
      <p class="confirmer-actions"><button type="button" class="po-btn-verre" data-modifier>Modifier ma fiche</button><button type="button" class="po-btn-verre" data-retirer>Je ne veux plus apparaître</button></p>${formulaire(f)}${effacer}</div>`;
    return;
  }
  // Une seule étape : la fiche, puis un seul bouton qui confirme et crée l'accès.
  zone.innerHTML = `<p class="confirmer-intro">Voici ta fiche. Elle est <strong>anonyme</strong> : ni prénom, ni TikTok, ni numéro, ni photo.</p>
    ${fiche(f)}
    <div class="confirmer-etat" data-simple><p class="annonce-vide">Un instant…</p></div>
    <p class="confirmer-note">Pas tout à fait ça ? <button type="button" class="confirmer-lien" data-modifier>Modifier ma fiche</button> · <button type="button" class="confirmer-lien" data-retirer>Ne pas apparaître</button></p>
    ${formulaire(f)}${effacer}`;
  monterSimple(d);
}

const htmlChoixPhotos = `<p>Ajoute tes photos manquantes : il faut <strong>2 photos reçues</strong> pour confirmer ta fiche. Elles restent privées.</p><label class="annonce-depot">＋ Choisir mes photos<input type="file" accept="image/*" multiple hidden data-e3-fichiers></label><ul class="annonce-apercu" data-e3-liste></ul><p class="confirmer-note" role="status" data-e3-msg></p>`;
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

// Le compte existant suit le même contrôle des photos que la création d'accès.
async function monterSimple(d) {
  const z = zone.querySelector('[data-simple]');
  if (!z) return;
  let session;
  try { const r = await supabase.auth.getSession(); if (r.error) throw r.error; session = r.data?.session; }
  catch { if (zone.querySelector('[data-simple]') === z) z.innerHTML = '<p class="confirmer-erreur">Ta connexion n’a pas pu être vérifiée. Actualise cette page pour réessayer.</p>'; return; }
  if (zone.querySelector('[data-simple]') !== z) return;
  let avancer = () => {};
  const finalisation = creerFinalisationFiche({ auth: supabase.auth, n, t, progression: (texte) => avancer(texte), sessionChangee: () => {
    z.innerHTML = '<p class="confirmer-erreur">Ton compte a changé ou ta connexion a expiré. Recharge ce lien pour continuer.</p><p><a class="po-btn-verre" href="' + esc(location.pathname + location.search) + '">Recharger ma fiche</a></p>';
  } });
  arreterParcours = () => finalisation.detruire();
  const finir = async (s, dire, photos = [], progression = () => {}) => {
    avancer = progression;
    try {
      const resultat = await finalisation.finaliser({ photos, compteAttendu: s?.user?.id });
      if (!resultat || zone.querySelector('[data-simple]') !== z) return;
      finalisation.detruire(); afficher(resultat);
      if (resultat.profil_valide) location.assign('/rencontres/swipe/?bienvenue=1');
    }
    catch (e) { if (zone.querySelector('[data-simple]') === z) dire(ERREURS[e.code] || 'La confirmation n’a pas abouti. Ta sélection est conservée : réessaie dans un instant.'); }
  };
  if (session) {
    const etat = { photos: [] }, minimum = Math.max(0, 2 - (d.photos?.nombre || 0));
    z.innerHTML = `<p>Tu es connecté·e avec <strong>${esc(session.user.email)}</strong>.</p>${minimum ? htmlChoixPhotos : '<p>Tes 2 photos sont déjà reçues. Elles seront vérifiées à nouveau avant la confirmation.</p>'}<p class="confirmer-actions"><button type="button" class="po-btn" data-tout${minimum ? ' disabled' : ''}>${minimum ? 'Envoyer mes photos et confirmer ma fiche' : 'Je confirme ma fiche'}</button></p><p class="confirmer-note" role="status" data-simple-msg></p><p><a class="confirmer-lien" href="/mon-espace/">Ouvrir Mon espace</a></p>`;
    const bouton = z.querySelector('[data-tout]'), msg = z.querySelector('[data-simple-msg]');
    bouton.addEventListener('click', () => {
      if (bouton.disabled) return;
      bouton.disabled = true;
      finir(session, (texte) => { msg.textContent = texte; bouton.disabled = false; }, etat.photos, (texte) => { msg.textContent = texte; });
    });
    if (minimum) installerChoixPhotos(z, etat, { minimum, bouton });
    return;
  }
  parcours(z, finir, () => finalisation.annuler());
}

// Parcours guidé en 4 étapes, une seule chose à faire à la fois (Lamia, 1er déc. 2026) :
// 1. je confirme · 2. mon email · 3. mes photos · 4. un mot de passe pour tout protéger.
// Les photos sont gardées sur le téléphone jusqu'à l'étape 4, puis envoyées dès que le compte existe.
function parcours(z, finir, annuler = () => {}, chargerOutils = () => import('/assets/annonces.js')) {
  const etat = { prenom: '', email: '', photos: [], session: null };
  const entete = (i, titre) => `<p class="confirmer-note" style="margin:0 0 4px;letter-spacing:.04em">ÉTAPE ${i} SUR 4</p><div style="display:flex;gap:6px;margin:0 0 14px" aria-hidden="true">${[1, 2, 3, 4].map((k) => `<span style="flex:1;height:5px;border-radius:3px;background:${k <= i ? '#7a1e3a' : '#e8d9cc'}"></span>`).join('')}</div><h2 style="margin:0 0 8px">${titre}</h2>`;
  const retour = (i) => `<p class="confirmer-note"><button type="button" class="confirmer-lien" data-etape="${i}">‹ Revenir</button></p>`;
  const etapes = {
    1: () => { z.innerHTML = `${entete(1, 'C’est bien toi ?')}<p>Si cette fiche te correspond, confirme-la. Elle reste anonyme : ni prénom, ni TikTok, ni numéro, ni photo.</p><p class="confirmer-actions"><button type="button" class="po-btn" data-suivant="2"><svg class="ico" aria-hidden="true"><use href="/icones.svg#circle-check"/></svg> Oui, je confirme ma fiche</button></p>`; },
    2: () => {
      z.innerHTML = `${entete(2, 'Ton prénom et ton email')}<form class="confirmer-modif" data-e2><p>Pour te prévenir quand quelqu’un te choisit. Ton email n’est jamais montré.</p><label>Ton prénom<input name="prenom" autocomplete="given-name" required value="${esc(etat.prenom)}"></label><label>Ton email<input name="email" type="email" autocomplete="email" required value="${esc(etat.email)}"></label><button type="submit" class="po-btn">Continuer</button></form>${retour(1)}`;
      const f = z.querySelector('form'); f.prenom.focus();
      f.addEventListener('submit', (e) => { e.preventDefault(); if (!f.reportValidity()) return; if (etat.email !== f.email.value.trim()) etat.session = null; etat.prenom = f.prenom.value.trim(); etat.email = f.email.value.trim(); aller(3); });
    },
    3: () => {
      z.innerHTML = `${entete(3, 'Ajoute tes 2 photos')}${htmlChoixPhotos}<p class="confirmer-actions"><button type="button" class="po-btn" data-e3-ok disabled>Continuer</button></p>${retour(2)}`;
      installerChoixPhotos(z, etat, { bouton: z.querySelector('[data-e3-ok]'), suite: () => aller(4), chargerOutils });
    },
    4: () => {
      z.innerHTML = `${entete(4, 'Protège tout ça avec un mot de passe')}<form class="confirmer-modif" data-e4><p>Avec <strong>${esc(etat.email)}</strong> et ce mot de passe, tu retrouves ton espace et tes matchs.</p><label>Ton mot de passe (8 caractères minimum)<input name="mdp" type="password" minlength="8" autocomplete="new-password" required></label><button type="submit" class="po-btn" data-e4-ok><svg class="ico" aria-hidden="true"><use href="/icones.svg#circle-check"/></svg> Terminer</button><p class="confirmer-note" role="status" data-e4-msg></p></form>${retour(3)}`;
      const f = z.querySelector('form'), msg = f.querySelector('[data-e4-msg]'), bouton = f.querySelector('[data-e4-ok]'); f.mdp.focus();
      f.addEventListener('submit', async (e) => {
        e.preventDefault(); if (bouton.disabled || !f.reportValidity()) return;
        if (etat.photos.length < 2) { aller(3); return; }
        const dire = (x) => { msg.innerHTML = x; bouton.disabled = false; };
        bouton.disabled = true; msg.textContent = 'Création de ton espace…';
        if (etat.session) { await finir(etat.session, dire, etat.photos, (texte) => { msg.textContent = texte; }); return; }
        const mdp = f.mdp.value;
        try { await creerCompte({ email: etat.email, password: mdp, prenom: etat.prenom, source: 'fiche-live' }); }
        catch (err) {
          if (f.isConnected === false) return;
          if (err.code === 'confirmation_requise') { z.innerHTML = '<p class="confirmer-etat" role="status"><strong>Vérifie ton mail pour confirmation.</strong></p><p class="confirmer-note">Ouvre l’email que nous venons de t’envoyer (regarde aussi les courriers indésirables), puis reviens sur ce lien pour envoyer tes 2 photos. Ta fiche ne sera confirmée qu’après leur réception.</p>'; return; }
          if (err.code !== 'compte_existe') return dire(err.code === 'trop_de_demandes' ? 'Plusieurs comptes viennent d’être créés depuis cette connexion. Réessaie dans une heure.' : err.code === 'mot_de_passe' ? 'Ce mot de passe est trop simple ou trop connu. Choisis-en un autre, d’au moins 8 caractères.' : err.code === 'email_invalide' ? 'Cet email ne semble pas valide. <button type="button" class="confirmer-lien" data-etape="2">Le corriger</button>' : 'Ton espace n’a pas pu être créé. Réessaie dans un instant.');
        }
        if (f.isConnected === false) return;
        let co;
        try { co = await supabase.auth.signInWithPassword({ email: etat.email, password: mdp }); }
        catch { return dire('La connexion n’a pas abouti. Réessaie dans un instant.'); }
        if (co.error?.code === 'email_not_confirmed') return dire(ERREURS.email_non_confirme);
        if (co.error || !co.data?.session?.user?.id) return dire('Cet email a déjà un compte, avec un autre mot de passe. Saisis le bon, ou <a href="/mon-espace/">choisis-en un nouveau</a>, puis reviens sur ce lien.');
        if (f.isConnected === false) return;
        etat.session = { user: { id: co.data.session.user.id } };
        await finir(etat.session, dire, etat.photos, (texte) => { msg.textContent = texte; });
      });
    },
  };
  const aller = (i) => { annuler(); etapes[i](); z.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  z.addEventListener('click', (e) => { const b = e.target.closest('[data-suivant],[data-etape]'); if (!b || b.disabled) return; aller(Number(b.dataset.suivant || b.dataset.etape)); });
  etapes[1]();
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
