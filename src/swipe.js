// Swipe des profils vérifiés : à droite « ça m'intéresse », à gauche « pas pour moi ».
import { demanderLieux } from './lieux-obligatoires.mjs';
import { bandeauPrivileges, boutonEssai, brancherEssai } from './privileges.mjs';
import { offresPlay, offresPlayHtml, brancherPlay } from './play-billing.mjs';
brancherPlay(() => jetonCourant());
brancherEssai(() => jetonCourant());
// Anonyme : on ne voit que des numéros de profil. Quand deux personnes se choisissent, Lamia est alertée et fait la mise en relation.
// Swipe sans limite. Matchs en même temps : 1 en Découverte (Lamia en débloque d'autres en live), 3 avec une formule.
// « Qui m'a choisi·e » (Passion, Prestige) : ces profils passent en tête.
import { api as apiConfidences, esc, PUBLIC_KEY, matchPleinHtml } from './confidences-commun.js';
import { O, lib, paysSwipe, paysDisponibles, secteurLisible, foiEtVie, badgesProfil, origineLisible, metierEtReligion } from './matching-options.mjs';
import { SINCERITE_HTML, brancherSincerite } from './sincerite.js';
import { SIGNALEMENT_HTML, lireSignalement } from './signaler.js';
import { createClient } from '/vendor/supabase.mjs';
import { dansZone, ongletsZones, ZONES } from './apercus-profils.mjs';
import { rendreCoeurAnime } from './coeurs-envoyes.mjs';
import { actionClavierSwipe, bornerHistoriqueSwipe, lireHistoriqueSwipe, ecrireHistoriqueSwipe, creerLecteurSessionSwipe } from '/swipe-parcours.mjs';

const supabase = createClient('https://tybwvxinigahhntfeeur.supabase.co', PUBLIC_KEY);
const zone = document.querySelector('[data-swipe]');
const compteur = document.querySelector('[data-swipe-compteur]');
let essaiPassion = false, infosAbo = {}, creditsCoeur = 0, coeursPayants = false, achatCoeurActif = false, utilisateurCourant = null;
let modeTest = false, maRef = null;
const lireSession = creerLecteurSessionSwipe(supabase.auth, { compte: () => utilisateurCourant });
function signalerSession(err) {
  if (!['login_required', 'session_changee'].includes(err.code)) return false;
  if (err.swipeSessionSignalee) return true;
  err.swipeSessionSignalee = true;
  const changement = err.code === 'session_changee';
  fenetre(`<h2>${changement ? 'Ton compte a changé' : 'Ta connexion a expiré'}</h2><p>${changement ? 'Recharge les profils depuis ton compte avant de continuer.' : 'Reconnecte-toi pour continuer à découvrir et choisir les profils.'}</p><p><a class="po-btn" href="/mon-espace/?retour=${encodeURIComponent(location.pathname + location.search)}">${changement ? 'Retourner à mon espace' : 'Me reconnecter'}</a></p>`, 'swipe-session');
  return true;
}
async function jetonCourant() {
  try { return (await lireSession()).access_token; }
  catch (err) { signalerSession(err); throw err; }
}
async function api(body) {
  try { return await apiConfidences(body, await jetonCourant()); }
  catch (err) { signalerSession(err); throw err; }
}
// L'espace célibataire d'après les maquettes de Lamia (17 nov. 2026) : bleu nuit pour un homme, rose pour une femme (le titulaire du compte).
function theme(genre, garder = true) {
  if (!['homme', 'femme'].includes(genre)) return;
  if (garder) try { localStorage.setItem('lfb-mon-genre', genre); } catch { /* */ }
  document.body.classList.toggle('tayri-homme', genre === 'homme'); document.body.classList.toggle('tayri-femme', genre === 'femme');
  if (!document.body.classList.contains('charte-couple')) { document.body.classList.toggle('charte-homme', genre === 'homme'); document.body.classList.toggle('charte-femme', genre !== 'homme'); }
  const h = document.querySelector('[data-tayri-hero]'); if (h) h.src = `/images/celib/hero-${genre}.webp`;
  document.querySelectorAll('[data-tayri-img]').forEach((i) => { i.src = i.dataset.tayriImg === 'coeur' ? `/images/celib/coeur-${genre}.webp` : `/images/celib/onglet-${i.dataset.tayriImg}-${genre}.webp`; });
}
// Avant de connaître le genre (premier passage, compte sans profil comme celui de Lamia) : le rose, sans le retenir.
{ let g = null; try { g = localStorage.getItem('lfb-mon-genre'); } catch { /* */ } theme(g || 'femme', false); }
let tour = 1, tourAnnonce = false, dejaCharge = false, enRecharge = false, envoi = Promise.resolve(), tous = [], profils = [], occupe = false, quota = { limite: null, restants: null }, choisi = { nombre: 0, refs: [] }, matchs = { actifs: 0, limite: 1, formule: 'decouverte' }, coeurs = 0;
const bandeau = document.querySelector('[data-swipe-infos]');

const message = (html) => { zone.innerHTML = `<div class="swipe-message">${html}</div>`; document.querySelector('[data-swipe-boutons]').hidden = true; };

// La fiche : l'essentiel en grand, dans un bijou rond (femme) ou triangulaire (homme). Le reste s'ouvre avec « Voir le profil ».
const statut = (a) => (a.piece_identite ? 'Identité vérifiée' : a.examine === true ? 'Profil examiné par Lamia' : a.attente_validation ? 'Annonce présentée en live par Lamia' : a.outil && !a.confirme ? 'En attente de confirmation' : 'Profil de rencontre');
// Ce que la personne recherche, en une ligne lisible (âge, religion, pratique, études, origine, et ce qu'elle accepte).
function cherche(a) {
  const c = a.cherche || {};
  const ages = a.age_min || a.age_max ? `${a.age_min || 18} à ${a.age_max || 99} ans` : '';
  return [ages, c.religion && lib(c.religion), c.pratique && lib(c.pratique).toLowerCase(), c.etudes && `études : ${lib(c.etudes)}`, c.kabyle ? 'kabyle uniquement' : (c.origines || []).length ? `origine : ${c.origines.map(lib).join(', ')}` : '', c.enfants && 'accepte les enfants', c.divorce && 'accepte un divorce', c.veuf && 'accepte un veuvage'].filter(Boolean);
}
function carte(a) {
  const femme = a.genre === 'femme';
  const mr = metierEtReligion(a);
  const tags = (a.caracteristiques || []).slice(0, 8);
  // Carte courte (Lamia, 15 nov.) : le pays seulement sans ville, pas de « Partout », origine et village sur une ligne.
  const infos = [!a.ville && a.pays && lib(a.pays), a.situation && lib(a.situation), a.enfants === 'Oui' ? 'avec enfant(s)' : a.enfants === 'Non' ? 'sans enfant' : ''].filter(Boolean);
  // « En bref » (Lamia, 21 nov. 2026 : « ça manque d'info ») : ce que la fiche contient déjà, avec des intitulés clairs. « Pas important » n'est pas une information.
  const utile = (v) => v && !/^pas important$/i.test(String(v).trim());
  const bref = [['Profession', mr.metier], ['Études', utile(a.etudes) && lib(a.etudes)], ['Situation', a.situation && lib(a.situation)], ['Enfants', a.enfants === 'Oui' ? 'Oui' : a.enfants === 'Non' ? 'Non' : ''], ['Vit en', a.ville && a.pays && a.ville !== a.pays ? `${a.ville}, ${lib(a.pays)}` : (a.ville || (a.pays && lib(a.pays)))]].filter(([, v]) => v);
  const secteur = /^partout$/i.test(secteurLisible(a.secteur).trim()) ? '' : secteurLisible(a.secteur);
  const ages = a.age_min || a.age_max ? ` (${a.age_min || 18} à ${a.age_max || 99} ans)` : '';
  const lieu = a.ville || (a.pays && lib(a.pays)) || '';
  return `<article class="swipe-carte ${a.genre === 'homme' ? 'est-homme' : a.genre === 'femme' ? 'est-femme' : ''}" data-ref="${a.ref}">
    <span class="swipe-tampon is-oui" aria-hidden="true">Intéressé·e</span><span class="swipe-tampon is-non" aria-hidden="true">Pas pour moi</span>
    ${a.ta_choisi || a.coeur_message ? `<div class="swipe-coeur-mot">${rendreCoeurAnime(a.coeur_message || "")}</div>` : ''}
    ${a.ta_choisi ? '<span class="swipe-ta-choisi"><svg class="ico" aria-hidden="true"><use href="/icones.svg#heart"/></svg> Ce profil t’a choisi·e</span>' : ''}
    ${a.piece_identite ? '<span class="swipe-verifie"><svg class="ico" aria-hidden="true"><use href="/icones.svg#circle-check"/></svg> Identité vérifiée</span>' : ''}
    ${a.deja_en_match ? '<p class="swipe-deja-match">Déjà en match : sa réponse risque de tarder.</p>' : ''}
    ${a.revu ? `<p class="swipe-seconde" role="group" aria-label="Tu l’avais passé : seconde chance pour le profil n° ${esc(a.ref)} ?"><span aria-hidden="true">Seconde chance ?</span><button type="button" data-seconde="oui"><svg class="ico" aria-hidden="true"><use href="/icones.svg#coeur-plein"/></svg> Oui</button><button type="button" data-seconde="non">Non</button></p>` : a.hors_criteres ? '<span class="swipe-ta-choisi"><svg class="ico" aria-hidden="true"><use href="/icones.svg#globe"/></svg> Un peu hors de tes critères</span>' : ''}
    <div class="swipe-resume">
      <svg class="swipe-bijou" viewBox="0 -22 180 276" aria-hidden="true" focusable="false"><use href="#bijou-${femme ? 'femme' : 'homme'}"/></svg>
      <p class="swipe-numero">Profil n° ${esc(a.ref)}</p>
      <h2>${femme ? 'Une femme' : 'Un homme'}, ${esc(a.age)} ans</h2>
      ${lieu ? `<p class="swipe-lieu">${esc(lieu)}</p>` : ''}
      ${origineLisible(a.origine) ? `<p class="swipe-origine">${esc(origineLisible(a.origine))}</p>` : ''}
      ${a.village ? `<p class="swipe-village">Originaire de ${esc(a.village)}</p>` : ''}
      ${mr.metier ? `<p class="swipe-metier">${esc(mr.metier)}</p>` : ''}
      ${mr.religion ? `<p class="swipe-religion">${esc(mr.religion)}</p>` : ''}
      ${cherche(a).length ? `<p class="swipe-cherche"><b>Recherche :</b> ${esc(cherche(a).join(' · '))}</p>` : ''}
      <p class="swipe-statut${a.attente_validation ? ' is-attente' : ''}">${a.attente_validation ? '' : '<span aria-hidden="true">✓</span> '}${statut(a)}</p>
      <button type="button" class="swipe-voir" data-voir aria-expanded="false">Voir le profil</button>
    </div>
    <div class="swipe-texte" data-details hidden>
      <button type="button" class="swipe-voir" data-voir aria-expanded="true">Fermer</button>
      <p class="annonce-ref${a.piece_identite ? ' is-piece' : ''}">Profil n° ${a.ref} · ${statut(a)}</p>
      ${badgesProfil(a)}
      <h2>${femme ? 'Une femme' : 'Un homme'}, ${esc(a.age)} ans</h2>
      <p class="annonce-lieu"><svg class="ico" aria-hidden="true"><use href="/icones.svg#lieu"/></svg>${esc([a.ville, ...infos].filter(Boolean).join(' · '))}</p>
      ${origineLisible(a.origine) || a.village ? `<p class="annonce-origine"><b>${esc([origineLisible(a.origine), a.village && `de ${a.village}`].filter(Boolean).join(' · '))}</b></p>` : ''}
      ${secteur ? `<p class="annonce-lieu annonce-secteur"><svg class="ico" aria-hidden="true"><use href="/icones.svg#boussole"/></svg> Cherche en : <b>${esc(secteur)}</b></p>` : ''}
      ${tags.length ? `<p class="annonce-tags">${tags.map((t) => `<span>${esc(lib(t))}</span>`).join('')}</p>` : ''}
      ${bref.length ? `<h3>En bref</h3><dl class="annonce-bref">${bref.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
      ${a.profil ? `<h3>Qui je suis</h3><p data-membre>${esc(a.profil)}</p>` : ''}
      ${a.recherche || cherche(a).length ? `<h3>Qui je cherche${ages}</h3>${cherche(a).length ? `<p class="annonce-tags">${cherche(a).map((t) => `<span>${esc(t)}</span>`).join('')}</p>` : ''}${a.recherche ? `<p data-membre>${esc(a.recherche)}</p>` : ''}` : ''}
      ${foiEtVie(a).replace(/<h4>/g, '<h3>').replace(/<\/h4>/g, '</h3>')}
      <section class="fiche-avancer" aria-label="Avancer avec le profil n° ${esc(a.ref)}">
        <h3>Ce profil te plaît ? Choisis comment avancer</h3>
        <div class="fiche-avancer-option">
          <p class="fiche-avancer-titre"><svg class="ico" aria-hidden="true"><use href="/icones.svg#coeur-plein"/></svg> <b>Un cœur animé</b> <span>${coeursPayants ? "2 € · mot inclus" : "dans ta formule"}</span></p>
          <p>Si le n° ${esc(a.ref)} te choisit aussi, c’est un match : vous êtes mis en relation.</p>
          <p class="po-actions"><button type="button" class="po-btn" data-choix-coeur>Envoyer mon cœur</button></p>
        </div>
        <div class="fiche-avancer-option swipe-lamia">
          <p class="fiche-avancer-titre"><svg class="ico" aria-hidden="true"><use href="/icones.svg#handshake"/></svg> <b>Le match par Lamia</b> <span>8 €</span></p>
          <ul class="swipe-lamia-etapes"><li>Lamia regarde vos deux profils.</li><li>Elle vous met en relation, sans attendre son cœur.</li><li>Vous êtes prévenus tous les deux et une discussion privée s’ouvre.</li></ul>
          <label class="lettre-cgv"><input type="checkbox" data-lamia-cgv><span>J’accepte les <a class="text-link" href="/cgv/" target="_blank">conditions de vente</a></span></label>
          <p class="po-actions"><button type="button" class="po-btn" data-lamia-match="${a.ref}">Demander à Lamia · 8 €</button></p>
        </div>
      </section>
      <p class="profil-moderer"><button type="button" class="link-button" data-moderer="${a.ref}"><svg class="ico" aria-hidden="true"><use href="/icones.svg#flag"/></svg> Bloquer et signaler</button></p>
    </div>
  </article>`;
}

// ---------------------------------------------------------------- filtres (âge, religion, pratique, pays, enfants, tabac, pièce d'identité)
const CLE_FILTRES = 'lfb-swipe-filtres';
let filtres = { zone: '', ville: '', region: '', origine: '', age_min: '', age_max: '', religion: '', pratique: '', pays: '', enfants: '', situation: '', etudes: '', non_fumeur: false, piece: false, inclure_inconnus: true };
// Filtre par ville, région, région d'origine (29 déc. 2026) : appliqué par le serveur, les villes ne sont jamais envoyées.
const lieuFiltre = () => ({ ville: filtres.ville || '', region: filtres.region || '', origine: filtres.origine || '', inconnus: Boolean(filtres.inclure_inconnus) });
const cleLieu = () => JSON.stringify(lieuFiltre());
const lireFiltres = () => { try { return JSON.parse(localStorage.getItem(CLE_FILTRES) || 'null'); } catch { return null; } };
const garderFiltres = () => { try { localStorage.setItem(CLE_FILTRES, JSON.stringify(filtres)); } catch { /* */ } };
// Statut marital et niveau d'études (demande d'une membre, 16 nov. 2026). Les valeurs varient un peu (accents, « Célibataire ») : on les ramène à une seule.
const sansAccent = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const SITUATIONS = [['jamais', 'Jamais marié(e)'], ['divorce', 'Divorcé(e)'], ['veuf', 'Veuf / veuve'], ['separe', 'Séparé(e)'], ['papier', 'Marié(e) sur papier uniquement']];
const situationDe = (v) => { const x = sansAccent(v); if (!x) return ''; if (/jamais|celibataire/.test(x)) return 'jamais'; if (/divorc/.test(x)) return 'divorce'; if (/veu/.test(x)) return 'veuf'; if (/separ/.test(x)) return 'separe'; if (/papier/.test(x)) return 'papier'; return ''; };
const NIVEAUX = [['2', 'Collège ou plus'], ['3', 'Lycée ou plus'], ['4', 'Universitaire']];
const niveauDe = (v) => { const x = sansAccent(v); if (!x) return 0; if (/univ|master|licence|doctor|bac ?\+/.test(x)) return 4; if (/lycee|bac/.test(x)) return 3; if (/college/.test(x)) return 2; if (/primaire/.test(x)) return 1; return 0; };
function correspond(p, sansPays = false) {
  const f = filtres, inconnu = (v) => !v && f.inclure_inconnus;
  if (f.age_min && p.age < Number(f.age_min)) return false;
  if (f.age_max && p.age > Number(f.age_max)) return false;
  if (f.religion && p.religion !== f.religion && !inconnu(p.religion)) return false;
  if (f.pratique && p.pratique !== f.pratique && !inconnu(p.pratique)) return false;
  if (!sansPays && !f.pays && !dansZone(p.pays, f.zone)) return false;
  if (!sansPays && f.pays && paysSwipe(p.pays) !== f.pays) return false;
  if (f.enfants && p.enfants !== f.enfants && !inconnu(p.enfants)) return false;
  if (f.situation) { const s = situationDe(p.situation); if (s ? s !== f.situation : !f.inclure_inconnus) return false; }
  if (f.etudes) { const n = niveauDe(p.etudes); if (n ? n < Number(f.etudes) : !f.inclure_inconnus) return false; }
  if (f.non_fumeur) { const t = (p.mode_vie || []).find((x) => /^Fumeur/.test(x)); if (t ? t !== 'Fumeur: non' : !f.inclure_inconnus) return false; }
  if (f.piece && !p.piece_identite) return false;
  return true;
}
const nbFiltres = () => ['ville', 'region', 'origine', 'age_min', 'age_max', 'religion', 'pratique', 'pays', 'enfants', 'situation', 'etudes'].filter((k) => filtres[k]).length + (filtres.non_fumeur ? 1 : 0) + (filtres.piece ? 1 : 0);
function appliquer() { profils = tous.filter((p) => correspond(p)); const b = document.querySelector('[data-filtres-ouvrir] b'); if (b) b.textContent = nbFiltres() ? `(${nbFiltres()})` : ''; afficher(); }
// Recherche par numéro (« profil n° 123 » dit en live) : le profil passe en haut de la pile, prêt pour le cœur.
const CLE_PROFIL = 'lfb-profil-cherche';
async function chercherProfil(valeur, { discret = false } = {}) {
  const st = document.querySelector('[data-cherche-statut]');
  const ref = Number.parseInt(String(valeur || '').replace(/\D/g, ''), 10);
  const dire = (t) => { if (st && !discret) st.textContent = t; };
  if (!ref) return dire('Écris le numéro du profil.');
  let p = tous.find((x) => Number(x.ref) === ref);
  if (!p) {
    // Les références données en live sont consultables même hors filtres.
    // Le serveur vérifie toujours visibilité, blocages et confidentialité.
    try {
      const resultat = await api({ action: 'annonce_swipe_chercher', ref });
      p = resultat.profil;
    } catch (e) {
      if (signalerSession(e)) return;
      return dire(e.code === 'profil_indisponible'
        ? `Le profil n° ${ref} est indisponible ou ne peut pas être affiché.`
        : 'Recherche indisponible pour le moment. Réessaie.');
    }
  }
  if (!p) return dire(`Le profil n° ${ref} est indisponible.`);
  dire(p.hors_criteres ? 'Profil trouvé ! Il est hors de tes critères habituels ; tu peux le consulter.' : '');
  window.lfbEvent?.('recherche_profil');
  profils = [p, ...profils.filter((x) => Number(x.ref) !== ref)];
  afficher();
  try { zone.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch { /* */ }
}
document.querySelector('[data-cherche-profil]')?.addEventListener('submit', (e) => { e.preventDefault(); chercherProfil(e.target.elements.ref.value); });
function monterFiltres() {
  const zoneF = document.querySelector('[data-swipe-filtres]');
  if (!zoneF) return;
  const opt = (list, val) => `<option value="">Peu importe</option>${list.map((v) => `<option value="${esc(v)}"${v === val ? ' selected' : ''}>${esc(lib(v))}</option>`).join('')}`;
  filtres.pays = paysSwipe(filtres.pays);
  const pays = paysDisponibles(tous, filtres.pays);
  if (!ZONES.some(([id]) => id === filtres.zone)) filtres.zone = '';
  zoneF.innerHTML = `${ongletsZones(filtres.pays ? '' : filtres.zone || 'tous')}<button type="button" class="swipe-filtres-bouton" data-filtres-ouvrir aria-expanded="false"><svg class="ico" aria-hidden="true"><use href="/icones.svg#filtres"/></svg> Filtres <b></b></button>
    <form class="swipe-filtres" data-filtres hidden>
      <div class="swipe-filtres-grille">
        <label>Ville<input name="ville" maxlength="80" value="${esc(filtres.ville || '')}" placeholder="Lyon, Alger…"></label>
        <label>Région<input name="region" maxlength="80" value="${esc(filtres.region || '')}" placeholder="Île-de-France, Kabylie…"></label>
        <label style="grid-column:1/-1">Région d’origine<input name="origine" maxlength="80" value="${esc(filtres.origine || '')}" placeholder="Béjaïa, Azazga…"></label>
        <label>Âge de<input name="age_min" type="number" min="18" max="99" inputmode="numeric" value="${esc(filtres.age_min)}" placeholder="18"></label>
        <label>à<input name="age_max" type="number" min="18" max="99" inputmode="numeric" value="${esc(filtres.age_max)}" placeholder="99"></label>
        <label>Religion<select name="religion">${opt(O.religion, filtres.religion)}</select></label>
        <label>Pratique<select name="pratique">${opt(O.pratique, filtres.pratique)}</select></label>
        <label>Pays<select name="pays">${opt(pays, filtres.pays)}</select></label>
        <label>Enfants<select name="enfants"><option value="">Peu importe</option><option value="Non"${filtres.enfants === 'Non' ? ' selected' : ''}>Sans enfant</option><option value="Oui"${filtres.enfants === 'Oui' ? ' selected' : ''}>Avec enfant(s)</option></select></label>
        <label>Statut marital<select name="situation"><option value="">Peu importe</option>${SITUATIONS.map(([v, t]) => `<option value="${v}"${filtres.situation === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>Études<select name="etudes"><option value="">Peu importe</option>${NIVEAUX.map(([v, t]) => `<option value="${v}"${filtres.etudes === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      </div>
      <label class="swipe-case"><input type="checkbox" name="non_fumeur"${filtres.non_fumeur ? ' checked' : ''}> Non-fumeur seulement</label>
      <label class="swipe-case"><input type="checkbox" name="piece"${filtres.piece ? ' checked' : ''}> Vérifiés avec pièce d’identité seulement</label>
      <label class="swipe-case"><input type="checkbox" name="inclure_inconnus"${filtres.inclure_inconnus ? ' checked' : ''}> Garder les profils qui n’ont pas répondu à ces questions</label>
      <p class="swipe-filtres-bas"><span data-filtres-nombre></span><button type="button" class="po-btn-verre" data-filtres-effacer>Tout effacer</button><button type="submit" class="po-btn">Voir les profils</button></p>
    </form>`;
  zoneF.querySelector('.zones-onglets').addEventListener('click', (e) => { const b = e.target.closest('[data-zone]'); if (!b) return; const z = b.dataset.zone; filtres.pays = ''; filtres.zone = z === 'tous' ? '' : z; garderFiltres(); monterFiltres(); appliquer(); zoneF.querySelector(`[data-zone="${z}"]`)?.focus(); });
  const form = zoneF.querySelector('[data-filtres]'), bouton = zoneF.querySelector('[data-filtres-ouvrir]');
  const lire = () => { const F = form.elements; filtres = { zone: F.pays.value ? '' : filtres.zone || '', ville: F.ville.value.trim(), region: F.region.value.trim(), origine: F.origine.value.trim(), age_min: F.age_min.value, age_max: F.age_max.value, religion: F.religion.value, pratique: F.pratique.value, pays: F.pays.value, enfants: F.enfants.value, situation: F.situation.value, etudes: F.etudes.value, non_fumeur: F.non_fumeur.checked, piece: F.piece.checked, inclure_inconnus: F.inclure_inconnus.checked }; };
  const compter = () => { lire(); const effectifs = new Map();
    let n = 0;
    for (const p of tous) {
      if (!correspond(p, true)) continue;
      const valeur = paysSwipe(p.pays);
      effectifs.set(valeur, (effectifs.get(valeur) || 0) + 1);
      if (filtres.pays ? filtres.pays === valeur : dansZone(p.pays, filtres.zone)) n++;
    }
    for (const option of form.elements.pays.options) {
      if (option.value) option.textContent = lib(option.value) + ' (' + (effectifs.get(option.value) || 0) + ')';
    }
    zoneF.querySelector('[data-filtres-nombre]').textContent = `${n} profil${n > 1 ? 's' : ''} correspond${n > 1 ? 'ent' : ''}`; };
  bouton.addEventListener('click', () => { form.hidden = !form.hidden; bouton.setAttribute('aria-expanded', String(!form.hidden)); if (!form.hidden) compter(); });
  form.addEventListener('input', compter); form.addEventListener('change', compter);
  form.addEventListener('submit', async (e) => { e.preventDefault(); const avant = cleLieu(); lire(); garderFiltres(); form.hidden = true; bouton.setAttribute('aria-expanded', 'false'); if (cleLieu() !== avant) await rechargerLieu(); zoneF.querySelectorAll('[data-zone]').forEach((b) => b.setAttribute('aria-pressed', String(!filtres.pays && b.dataset.zone === (filtres.zone || 'tous')))); appliquer(); });
  zoneF.querySelector('[data-filtres-effacer]').addEventListener('click', () => { const avantLieu = cleLieu(); filtres = { zone: '', ville: '', region: '', origine: '', age_min: '', age_max: '', religion: '', pratique: '', pays: '', enfants: '', situation: '', etudes: '', non_fumeur: false, piece: false, inclure_inconnus: true }; garderFiltres(); monterFiltres(); if (cleLieu() !== avantLieu) rechargerLieu().then(appliquer); else appliquer(); });
}
// Nouvelle liste du serveur quand le lieu change.
async function rechargerLieu() {
  try { const l = await api({ action: 'annonce_swipe_liste', lieu: lieuFiltre() }); tous = l.profils || []; } catch { /* la liste actuelle reste affichée */ }
}

function appliquerModeProfil(liste) {
  modeTest = liste?.mode_test === true;
  maRef = Number.isSafeInteger(liste?.ma_ref) && liste.ma_ref > 0 ? liste.ma_ref : null;
}
function infos() {
  const lignes = [];
  if (modeTest) {
    lignes.push(`<p class="swipe-info" role="status"><strong>Mode test${maRef ? ` · Mon profil n° ${maRef}` : ''}</strong><br>Seuls les profils de test compatibles sont proposés ici.</p>`);
    if (!profils.length) { bandeau.innerHTML = lignes.join(''); return; }
  }
  if (choisi.nombre) lignes.push(choisi.refs.length
    ? `<p class="swipe-info is-choisi"><svg class="ico" aria-hidden="true"><use href="/icones.svg#coeur-plein"/></svg> <strong>${choisi.nombre} personne${choisi.nombre > 1 ? 's t’ont' : ' t’a'} choisi·e</strong> : ${choisi.nombre > 1 ? 'elles sont' : 'elle est'} en tête de ta pile, marquée${choisi.nombre > 1 ? 's' : ''}.</p>`
    : `<p class="swipe-info is-choisi"><svg class="ico" aria-hidden="true"><use href="/icones.svg#coeur-plein"/></svg> <strong>${choisi.nombre} personne${choisi.nombre > 1 ? 's t’ont' : ' t’a'} choisi·e</strong> <span class="swipe-flou" aria-hidden="true">n° ••• · n° •••</span><br>${essaiPassion ? boutonEssai('Découvre qui : 7 jours de Passion offerts') : '<a href="/abonnement/?formule=passion">Découvre qui avec la formule Passion</a>'}</p>`);
  // Matchs en cours : la carte avec sa jauge dorée, comme sur la maquette.
  const cm = document.querySelector('[data-tayri-matchs]');
  if (cm) { cm.hidden = !matchs.limite; if (matchs.limite) { const pct = Math.min(100, Math.round((matchs.actifs / matchs.limite) * 100)); cm.innerHTML = `<span class="tayri-matchs-coeurs" aria-hidden="true">${'♥'.repeat(Math.min(matchs.actifs, 10)) || '♡'}</span><div><p>Mes matchs en cours : <strong>${matchs.actifs} sur ${matchs.limite}</strong></p><div class="tayri-jauge" role="progressbar" aria-label="Matchs en cours" aria-valuemin="0" aria-valuemax="${matchs.limite}" aria-valuenow="${matchs.actifs}"><i style="width:${pct}%"></i></div>${matchs.actifs >= matchs.limite ? '<p class="tayri-matchs-plein">Au complet : termine un match dans ton espace pour en commencer un autre.</p>' : ''}</div>`; } }
  // Les mots doux du mois s'affichent sous leur bouton (la carte « Offrir un cœur avec message » faisait doublon, retirée le 2 déc. 2026).
  const nomMot = document.querySelector('[data-swipe-mot-nom]');
  if (nomMot) nomMot.textContent = creditsCoeur > 0 ? `Cœur animé (${creditsCoeur})` : achatCoeurActif ? 'Cœur animé · 2 €' : 'Cœur animé';
  // Abonné·e sans match : les photos ne s'affichent pas pendant le swipe (profils anonymes), mais une fois le match fait (8 déc. 2026).
  if (['passion', 'prestige'].includes(matchs.formule) && !matchs.actifs) lignes.push('<p class="swipe-info"><svg class="ico" aria-hidden="true"><use href="/icones.svg#image"/></svg> Ici les profils restent anonymes, pour tout le monde. <strong>Ta formule te montre la photo de tes matchs</strong> : swipe à droite ou envoie un cœur ; dès que vous matchez et qu’il ou elle accepte, sa photo s’affiche dans votre discussion.</p>');
  if (quota.limite) lignes.push(`<p class="swipe-info">Il te reste <strong>${quota.restants}</strong> profil${quota.restants > 1 ? 's' : ''} sur la limite de ${quota.limite} profils indiquée pour ton compte.</p>`);
  if (profilInvisible) {
    const QUOI = { photos: 'ajoute tes 2 photos', photos_refusees: 'envoie 2 photos valides', contact: 'indique un contact valable', email: 'corrige ton adresse email', essentiel: 'complète ton profil (religion, études, situation, âge recherché)', textes: 'écris ta présentation' };
    const m = aCompleterSwipe.map((k) => QUOI[k]).filter(Boolean);
    lignes.unshift(`<p class="swipe-info swipe-alerte" role="alert">${m.length ? `⚠ Ton profil n’est pas validé : ${m.join(', ')}.` : '⚠ Ton profil n’est pas encore validé : il est en cours de vérification.'} Tant que ce n’est pas fait, personne ne te voit et tu ne peux pas swiper. <a href="/mon-espace/#a-completer">Voir ce qu’il manque</a></p>`);
  }
  if (!modeTest && (tous.length ? !profils.some((x) => !x.revu) : chargeFait)) lignes.unshift(`<p class="swipe-info"><strong>Tu as vu tous les profils qui te correspondent et qui te cherchent aussi.</strong> De nouveaux profils arrivent chaque jour. En attendant, tu revois ceux que tu avais passés ; tu peux aussi élargir ta recherche avec « Modifier mon profil ». <a href="/mon-espace/">Mon espace</a></p>`);
  bandeau.innerHTML = lignes.join('');
}
function plusDeProfilsAujourdhui() {
  message(`<p class="swipe-coeur"><svg class="ico" aria-hidden="true"><use href="/icones.svg#hourglass"/></svg></p><h2>Ta limite de découverte est atteinte</h2><p>Tu as atteint la limite de ${quota.limite} profils indiquée pour ton compte.</p><p>Retrouve les informations de ton compte dans ton espace.</p><p class="po-actions"><a class="po-btn-verre" href="/mon-espace/">Mon espace</a></p>`);
}
function afficher() {
  infos();
  if (modeTest && !profils.length) {
    compteur.textContent = '';
    return message('<h2>Aucun profil test compatible disponible pour le moment</h2><p>Ton compte est en mode test. Seuls les profils de test compatibles avec ta recherche sont proposés ici.</p><p><a class="po-btn-verre" href="/mon-espace/">Mon espace</a></p>');
  }
  if (quota.limite && quota.restants <= 0 && profils.length) return plusDeProfilsAujourdhui();
  const nouveaux = profils.filter((p) => !p.revu).length;
  // On arrive aux profils déjà passés : c'est un nouveau tour, on le dit.
  if (profils[0]?.revu && !tourAnnonce) {
    tourAnnonce = true; tour += 1;
    toast(`Tour ${tour} ! Tu as tout vu : voici une seconde chance`);
    vibrer(30);
  }
  compteur.textContent = nouveaux ? `${nouveaux} profil${nouveaux > 1 ? 's' : ''} à découvrir` : profils.length ? `Tour ${tour} · encore ${profils.length} profil${profils.length > 1 ? 's' : ''}` : '';
  // Fin de la pile : on repart pour un tour, le swipe ne s'arrête jamais.
  if (!profils.length && !tous.length && dejaCharge && !enRecharge) { recharger(); return; }
  if (!profils.length && tous.length) return message(`<p class="swipe-coeur"></p><h2>Aucun profil avec ces filtres</h2><p>Les nombres par pays tiennent compte de tes autres filtres et des critères des membres. Choisis « Peu importe » pour voir tous les pays.</p><p>${tous.length} profil${tous.length > 1 ? 's restent' : ' reste'} à découvrir si tu élargis ta recherche : ouvre les filtres et enlève un critère.</p>`);
  if (!profils.length) return message(`<p class="swipe-coeur"><svg class="ico" aria-hidden="true"><use href="/icones.svg#mail"/></svg></p><h2>Tu as vu tous les profils pour le moment</h2>${coeurs ? `<p><strong>${coeurs} coup${coeurs > 1 ? 's' : ''} de cœur</strong> envoyé${coeurs > 1 ? 's' : ''} aujourd’hui</p>` : ''}<p>Tes choix sont notés. Si une personne que tu as choisie te choisit aussi, vous êtes mis en relation. Ton identité n’est jamais révélée : les autres ne voient qu’un numéro de profil.</p><p>De nouveaux profils arrivent chaque semaine : reviens bientôt.</p><p><a class="po-btn" href="/mon-espace/">Suivre mes demandes</a></p>`);
  zone.innerHTML = profils.slice(0, 2).reverse().map(carte).join('');
  document.querySelector('[data-swipe-boutons]').hidden = false;
  glisser(zone.lastElementChild);
}

// ---------------------------------------------------------------- effets : cœurs, vibration, encouragements, match
const vibrer = (m) => { try { navigator.vibrate?.(m); } catch { /* */ } };
// Éclat de petits cœurs dessinés (Lamia, 2 déc. 2026 : « le cœur, je ne le vois pas partir » ; les émojis retirés le 17 nov. laissaient un éclat vide,
// et l'iPhone ne vibre pas).
const COULEURS_ECLAT = ['#c22d4a', '#e0566e', '#d9b46a', '#8e1730'];
function eclat(x, y, n = 14) {
  for (let i = 0; i < n; i += 1) {
    const s = document.createElement('span');
    s.className = 'swipe-eclat'; s.style.color = COULEURS_ECLAT[i % COULEURS_ECLAT.length];
    s.innerHTML = '<svg class="ico" aria-hidden="true"><use href="/icones.svg#coeur-plein"/></svg>';
    const ang = Math.random() * Math.PI * 2, dist = 70 + Math.random() * 120;
    s.style.left = `${x}px`; s.style.top = `${y}px`;
    s.style.setProperty('--dx', `${Math.cos(ang) * dist}px`); s.style.setProperty('--dy', `${Math.sin(ang) * dist - 60}px`);
    s.style.fontSize = `${16 + Math.random() * 18}px`;
    document.body.appendChild(s); setTimeout(() => s.remove(), 1100);
  }
}
function toast(texte) {
  document.querySelectorAll('.swipe-toast').forEach((x) => x.remove()); // un seul message à la fois, jamais empilés
  const t = document.createElement('div'); t.className = 'swipe-toast'; t.setAttribute('role', 'status'); t.textContent = texte;
  document.body.appendChild(t); setTimeout(() => t.classList.add('is-sortie'), 1600); setTimeout(() => t.remove(), 2100);
}
const PALIERS = { 5: '5 coups de cœur ! Tu es lancé·e', 10: '10 coups de cœur : on adore ton énergie', 25: '25 ! Ton âme sœur est peut-être tout près', 50: '50 coups de cœur : tu es une star du swipe' };
function fenetre(html, classe = '', fermer = '<p class="po-actions"><button type="button" class="po-btn" data-fermer>Continuer</button></p>') {
  document.querySelector('.swipe-fenetre')?.remove();
  const d = document.createElement('div'); d.className = `swipe-fenetre ${classe}`; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true');
  d.innerHTML = `<div class="swipe-fenetre-boite">${html}${fermer}</div>`;
  document.body.appendChild(d);
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-fermer]')) d.remove(); });
  return d;
}
// Première visite (ou juste après l'inscription) : ce qu'il faut faire, en trois gestes.
function bienvenue() {
  let deja = false;
  try { deja = localStorage.getItem('lfb_swipe_bienvenue') === '1'; } catch { /* */ }
  if (deja && !new URLSearchParams(location.search).has('bienvenue')) return;
  try { localStorage.setItem('lfb_swipe_bienvenue', '1'); } catch { /* */ }
  const d = fenetre(`<h2>Bienvenue !</h2>
    <ul class="swipe-bienvenue">
      <li><svg class="ico" aria-hidden="true"><use href="/icones.svg#heart"/></svg> Il te plaît</li>
      <li><svg class="ico" aria-hidden="true"><use href="/icones.svg#croix"/></svg> Pas pour toi</li>
      <li><img class="tayri-coeur-mini" src="/images/marque/tayri-coeur.webp" alt="" width="18" height="18"> Ton cœur avec un mot doux</li>
      <li>Les deux d’accord : <strong>match</strong></li>
    </ul>`, 'swipe-fenetre-bienvenue');
  const b = d.querySelector('[data-fermer]'); if (b) b.textContent = 'C’est parti';
}
function celebrerMatch(ref) {
  vibrer([40, 60, 40, 60, 120]);
  const d = fenetre(`<p class="swipe-match-coeurs" aria-hidden="true"><img class="tayri-coeur-match" src="/images/marque/tayri-coeur.webp" alt="" width="84" height="84"></p><h2>C’est réciproque !</h2><p>Le profil <strong>n° ${esc(ref)}</strong> t’a choisi·e aussi. Vous êtes mis en relation très vite : ta discussion s’ouvre dans ton espace.</p>`, 'is-match');
  const r = d.querySelector('.swipe-fenetre-boite').getBoundingClientRect();
  for (let k = 0; k < 3; k += 1) setTimeout(() => eclat(r.left + r.width / 2, r.top + 60, 22), k * 280);
}
// Matchs au complet : avec qui, l'invitation à dématcher (raisons ouvertes dans l'espace) et l'abonnement pour plusieurs matchs.
// Déclaration de bonne foi : demandée une fois, avant le premier cœur.
let sincerite = true;
let aCompleterSwipe = [];
let profilInvisible = false; // profil pas encore validé : personne ne le voit
let chargeFait = false; // la pile a été chargée au moins une fois (pour distinguer « vide » de « pas encore là »)
function demanderSincerite() {
  const d = fenetre(SINCERITE_HTML, 'swipe-sincerite');
  d.querySelector('[data-fermer]')?.closest('p')?.remove();
  brancherSincerite(d, jetonCourant, () => { sincerite = true; d.remove(); toast('Merci. Tu peux envoyer tes cœurs.'); });
  return d;
}
async function limiteAtteinte() {
  vibrer(80);
  try {
    const r = await api({ action: 'annonce_discussions' });
    const ouverts = (r.discussions || []).filter((d) => d.ouverte && !d.dematch);
    return fenetre(`<p class="swipe-match-coeurs" aria-hidden="true"><svg class="ico" aria-hidden="true"><use href="/icones.svg#heart"/></svg></p>${matchPleinHtml(ouverts, infosAbo)}`);
  } catch (err) { if (!signalerSession(err)) toast('Tes matchs ne peuvent pas être vérifiés pour le moment. Réessaie.'); }
}
// Toujours à portée de main pendant le swipe : s'abonner, ou monter en Prestige.
function boutonAbo(formule, algerie) {
  const z = document.querySelector('[data-swipe-abo]');
  if (z && modeTest) { z.innerHTML = ''; z.hidden = true; return; }
  if (!z || formule === 'prestige') return;
  // Appli Google Play : seulement les abonnements Google Play, s'ils existent (30 déc. 2026).
  if (window.LFB_PLAY) { offresPlay().then((l) => { const h = offresPlayHtml(l, formule); if (h) { z.innerHTML = h; z.hidden = false; } }); return; }
  z.innerHTML = algerie
    ? '<a class="swipe-abo-btn" href="/salon/"><svg class="ico" aria-hidden="true"><use href="/icones.svg#video"/></svg> Plus de matchs : viens au live</a>'
    : formule === 'passion'
      ? '<a class="swipe-abo-btn" href="/abonnement/?formule=prestige"><svg class="ico" aria-hidden="true"><use href="/icones.svg#heart"/></svg> Passer à Prestige</a>'
      : essaiPassion ? boutonEssai() : '<a class="swipe-abo-btn" href="/abonnement/"><svg class="ico" aria-hidden="true"><use href="/icones.svg#heart"/></svg> S’abonner dès 9 €</a>';
  z.innerHTML += bandeauPrivileges(formule, { algerie });
  z.hidden = false;
}

// Plus de match disponible : le live, et les formules pour celles et ceux qui peuvent payer en ligne.
function quotaAtteint({ algerie, formule } = {}) {
  infosAbo = { ...infosAbo, ...(typeof formule === 'string' ? { formule } : {}), ...(typeof algerie === 'boolean' ? { algerie } : {}) };
  return limiteAtteinte();
}
// Bloquer ou signaler le profil affiché. Bloquer le retire tout de suite, et la personne n'en sait rien.
function moderer(ref) {
  const d = fenetre(`<h2>Profil n° ${esc(ref)}</h2><p>Vous ne vous verrez plus et vous ne pourrez plus vous écrire. La modération reçoit une alerte et regarde ce profil. La personne n’est pas prévenue.</p>${SIGNALEMENT_HTML}<p class="po-actions"><button type="button" class="po-btn" data-bloquer><svg class="ico" aria-hidden="true"><use href="/icones.svg#flag"/></svg> Bloquer et signaler</button></p><p class="form-status" role="status" data-moderer-statut></p>`);
  const envoyer = async (action, fin) => {
    const sig = lireSignalement(d, d.querySelector('[data-moderer-statut]'));
    if (!sig) return;
    d.querySelectorAll('button').forEach((x) => { x.disabled = true; });
    try { await api({ action, ref, ...sig }); fin(); }
    catch { d.querySelectorAll('button').forEach((x) => { x.disabled = false; }); d.querySelector('[data-moderer-statut]').textContent = 'Ça n’a pas abouti. Réessaie dans un instant.'; }
  };
  d.querySelector('[data-bloquer]').addEventListener('click', () => envoyer('annonce_bloquer_signaler', () => { d.remove(); tous = tous.filter((p) => p.ref !== ref); profils = profils.filter((p) => p.ref !== ref); historique = historique.filter((x) => x.profil.ref !== ref); garderDernier(); majAnnuler(); afficher(); toast('C’est fait. Vous ne vous verrez plus, Lamia est prévenue.'); }));
}
zone.addEventListener('click', (e) => { const b = e.target.closest('[data-moderer]'); if (b) moderer(Number(b.dataset.moderer)); });
// Fiche ouverte : « Envoyer mon cœur » (gratuit) à côté du match par Lamia. Seconde chance : « Oui » ou « Non » directement sur la carte.
zone.addEventListener('click', (e) => {
  const b = e.target.closest('[data-choix-coeur], [data-seconde]');
  if (!b) return;
  const c = b.closest('.swipe-carte');
  if (!c || !profils.length || String(profils[0].ref) !== c.dataset.ref) return;
  const depart = centreVisible(b);
  const d = c.querySelector('[data-details]');
  if (d && !d.hidden) { d.hidden = true; c.classList.remove('is-details'); }
  choisir(b.dataset.seconde || 'oui', undefined, depart);
});
zone.addEventListener('click', (e) => {
  if (!e.target.closest('[data-voir]')) return;
  const c = e.target.closest('.swipe-carte'), d = c.querySelector('[data-details]');
  d.hidden = !d.hidden; c.classList.toggle('is-details', !d.hidden);
  if (!d.hidden) d.scrollTop = 0;
});

// Revenir en arrière (Lamia, 16 nov. 2026) : le dernier profil pour tout le monde, jusqu'à 10 en Passion, sans limite en Prestige.
// Les profils passés restent annulables même après avoir fermé l'appli (fiches anonymes gardées sur ce téléphone).
let retourMax = 1;
async function annulerDernier() {
  if (!historique.length || occupe) return;
  const d = historique[historique.length - 1];
  occupe = true; majAnnuler();
  try {
    const resultat = await api({ action: 'annonce_swipe_annuler', ref: d.profil.ref });
    if (resultat?.ok !== true) throw new Error('annulation_non_confirmee');
    historique.pop(); garderDernier();
    if (d.choix === 'oui') coeurs = Math.max(0, coeurs - 1);
    tous = [d.profil, ...tous.filter((p) => Number(p.ref) !== Number(d.profil.ref))]; profils = [d.profil, ...profils.filter((p) => Number(p.ref) !== Number(d.profil.ref))];
    afficher(); vibrer(10);
    zone.lastElementChild?.classList.add('is-retour');
  } catch (err) {
    if (signalerSession(err)) return;
    toast(err.code === 'retour_limite' ? 'Revenir plus loin en arrière : avec la formule Passion (10 profils) ou Prestige (sans limite).' : err.code === 'swipe_non_annulable' ? 'Ce choix ne peut plus être annulé : il a déjà été traité ou un match existe. Actualise les profils.' : 'L’annulation n’a pas été confirmée. Ton dernier choix est conservé : réessaie.');
  } finally { occupe = false; majAnnuler(); }
}
let historique = [];
function garderDernier() { try { ecrireHistoriqueSwipe(localStorage, utilisateurCourant, historique, retourMax); } catch { /* stockage indisponible */ } }
function restaurerDernier() {
  try { historique = lireHistoriqueSwipe(localStorage, utilisateurCourant, retourMax); } catch { historique = []; }
  garderDernier(); majAnnuler();
}
function noterSwipe(d) { historique = bornerHistoriqueSwipe([...historique, d], retourMax); garderDernier(); majAnnuler(); }
const majAnnuler = () => { const b = document.querySelector('[data-swipe-annuler]'); if (b) b.disabled = occupe || !historique.length; };

// Le centre du premier élément visible à l'écran : les cœurs partent du bouton touché, sinon du bouton cœur, sinon de la carte.
function centreVisible(...els) {
  for (const x of els) {
    if (!x) continue;
    const r = x.getBoundingClientRect();
    if (r.width && r.bottom > 0 && r.top < innerHeight) return [r.left + r.width / 2, r.top + r.height / 2];
  }
  return null;
}
async function choisir(choix, mot, origine = null, coeurConfirme = false) {
  if (occupe || !profils.length) return false;
  const profil = profils[0], ref = profil.ref;
  if (choix === 'oui' && !sincerite) { demanderSincerite(); return false; }
  if (choix === 'oui' && matchs.limite && matchs.actifs >= matchs.limite) { limiteAtteinte(); return false; }
  if (choix === 'oui' && coeursPayants && !coeurConfirme) { ouvrirCoeur(ref); return false; }
  occupe = true; majAnnuler();
  const el = zone.querySelector(`.swipe-carte[data-ref="${ref}"]`);
  const depart = choix !== 'oui' ? null : Array.isArray(origine) ? origine : centreVisible(origine, document.querySelector('[data-swipe-oui]'), el);
  try {
    envoi = api({ action: 'annonce_swipe', ref, choix, ...(typeof mot === 'string' ? { message: mot } : {}), ...(coeurConfirme ? { coeur_anime: true } : {}) });
    const r = await envoi;
    // Un refus serveur ne retire ni le profil de la pile, ni un crédit affiché.
    if (Number.isFinite(r?.coeurs_message)) creditsCoeur = Math.max(0, r.coeurs_message);
    else if (r?.coeur_consomme) creditsCoeur = Math.max(0, creditsCoeur - 1);
    if (r?.matchs) matchs = { ...matchs, ...r.matchs };
    let palier = '';
    if (choix === 'oui') {
      if (depart) eclat(depart[0], depart[1]);
      vibrer(18); coeurs += r?.deja ? 0 : 1; palier = PALIERS[coeurs] || '';
      window.lfbEvent?.('swipe_interesse');
      try { sessionStorage.removeItem(cleBrouillonCoeur()); } catch { /* stockage indisponible */ }
    } else vibrer(8);
    noterSwipe({ profil, choix });
    if (el) { el.classList.add(choix === 'oui' ? 'vers-oui' : 'vers-non'); el.style.transition = 'transform .35s ease, opacity .35s ease'; el.style.transform = `translateX(${choix === 'oui' ? 130 : -130}%) rotate(${choix === 'oui' ? 18 : -18}deg)`; el.style.opacity = '0'; }
    await new Promise((ok) => setTimeout(ok, 300));
    profils = profils.filter((p) => p.ref !== ref); tous = tous.filter((p) => p.ref !== ref);
    infos(); afficher();
    if (r?.match) { historique = historique.filter((d) => d.profil.ref !== ref); garderDernier(); majAnnuler(); celebrerMatch(r.ref); }
    else if (choix === 'oui') toast(r?.deja ? `Ton cœur vers le n° ${ref} est déjà enregistré.` : mot ? `Ton cœur animé et ton mot sont envoyés au n° ${ref}.` : `Cœur envoyé au n° ${ref}${palier ? ` · ${palier}` : ''}${profil?.deja_en_match ? '. Cette personne est déjà en match : sa réponse risque de tarder.' : ''}`);
    return true;
  } catch (err) {
    if (signalerSession(err)) return false;
    if (err.code === 'profil_non_verifie') toast('Cette rencontre attend la validation de Lamia. Retrouve le suivi dans Mon espace.');
    else if (err.code === 'profil_incomplet') fenetre(`<h2>Complète ton profil</h2><p>Il te manque : <strong>${esc((err.data?.manques || []).join(', '))}</strong>.</p><p><a class="po-btn" href="/mon-espace/#completer">Compléter mon profil</a></p>`);
    else if (err.code === 'sincerite_requise') { sincerite = false; demanderSincerite(); }
    else if (err.code === 'hors_de_ses_criteres') toast('Ton cœur n’est pas parti : ce profil recherche un autre âge ou une autre zone.');
    else if (err.code === 'reinvitation_requise') fenetre('<h2>Cette personne a déjà répondu non</h2><p>Ton nouveau cœur n’a pas été envoyé. Retrouve les possibilités de réinvitation dans Mes cœurs.</p><p><a class="po-btn" href="/mon-espace/#coeurs-envoyes">Voir mes cœurs envoyés</a></p>');
    else if (err.code === 'coeur_requis') { creditsCoeur = 0; infos(); toast('Aucun cœur disponible. Ton envoi n’a pas été enregistré.'); }
    else if (err.code === 'quota_matchs') quotaAtteint(err);
    else if (err.code === 'limite_matchs') { matchs = { ...matchs, actifs: err.actifs ?? matchs.limite }; infos(); limiteAtteinte(); }
    else toast('Ton choix n’a pas pu être confirmé. Le profil reste ici : réessaie.');
    return false;
  } finally { occupe = false; majAnnuler(); }
}

// Glisser au doigt ou à la souris. La carte revient en place avant une confirmation ou un achat.
function glisser(el) {
  if (!el) return;
  let x0 = null, dx = 0;
  el.addEventListener('pointerdown', (e) => {
    if (occupe || e.target.closest('a,button,input,label,select,textarea')) return;
    x0 = e.clientX; dx = 0; el.setPointerCapture(e.pointerId); el.style.transition = 'none';
  });
  el.addEventListener('pointermove', (e) => {
    if (x0 === null) return;
    dx = e.clientX - x0;
    el.style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`;
    el.classList.toggle('vers-oui', dx > 40); el.classList.toggle('vers-non', dx < -40);
    const dessous = el.previousElementSibling;
    if (dessous) dessous.style.transform = `scale(${0.95 + Math.min(Math.abs(dx), 150) / 3000}) translateY(${12 - Math.min(Math.abs(dx), 150) / 12.5}px)`;
    const bouton = document.querySelector(dx > 0 ? '[data-swipe-oui]' : '[data-swipe-non]');
    document.querySelectorAll('.swipe-boutons button').forEach((x) => x.classList.toggle('is-actif', x === bouton && Math.abs(dx) > 40));
  });
  const fin = () => {
    if (x0 === null) return;
    x0 = null;
    el.style.transition = 'transform .25s ease'; el.style.transform = ''; el.classList.remove('vers-oui', 'vers-non');
    if (el.previousElementSibling) el.previousElementSibling.style.transform = '';
    document.querySelectorAll('.swipe-boutons button').forEach((x) => x.classList.remove('is-actif'));
    if (Math.abs(dx) > 110) choisir(dx > 0 ? 'oui' : 'non');
  };
  el.addEventListener('pointerup', fin); el.addEventListener('pointercancel', fin);
}
document.querySelector('[data-swipe-non]').addEventListener('click', () => choisir('non'));
document.querySelector('[data-swipe-oui]').addEventListener('click', () => choisir('oui'));
// Un cœur animé, avec un mot facultatif inclus : le paiement achète le cœur.
const cleBrouillonCoeur = () => `lfb-coeur-anime-${utilisateurCourant || 'invite'}`;
function brouillonCoeur() {
  try { const b = JSON.parse(sessionStorage.getItem(cleBrouillonCoeur()) || 'null'); return Number.isSafeInteger(b?.ref) && typeof b.message === 'string' ? b : null; } catch { return null; }
}
function conserverCoeur(b) { try { sessionStorage.setItem(cleBrouillonCoeur(), JSON.stringify(b)); return true; } catch { return false; } }
async function actualiserCreditsCoeur() {
  const liste = await api({ action: 'annonce_swipe_liste' });
  creditsCoeur = Math.max(0, Number(liste.coeurs_message) || 0);
  coeursPayants = liste.coeurs_payants === true; achatCoeurActif = liste.coeur_anime_achat_actif === true;
  infos(); return creditsCoeur;
}
function ouvrirCoeur(ref = profils[0]?.ref, avis = '') {
  if (occupe || !Number.isSafeInteger(Number(ref)) || Number(profils[0]?.ref) !== Number(ref)) return;
  const ancien = brouillonCoeur(), b = ancien?.ref === Number(ref) ? ancien : { ref: Number(ref), message: '', paiement: false };
  const peutAcheter = achatCoeurActif && !window.LFB_PLAY && !infosAbo.algerie;
  const enAttentePaiement = b.paiement && creditsCoeur === 0;
  const d = fenetre(`<h2>Un cœur animé pour le n° ${esc(ref)}</h2>
    <div data-coeur-apercu>${rendreCoeurAnime(b.message)}</div>
    <p>Ton mot est facultatif et inclus. Tu achètes un cœur, pas un message ni une réponse.</p>
    <label class="lettre-papier">Ton mot, si tu le souhaites<textarea data-mot rows="3" maxlength="200" placeholder="Quelques mots sincères, sans numéro ni lien">${esc(b.message)}</textarea></label>
    <p class="lettre-compte"><span data-mot-compte>${b.message.length}</span> / 200</p>
    ${creditsCoeur > 0 ? `<p>${creditsCoeur} cœur${creditsCoeur > 1 ? 's' : ''} disponible${creditsCoeur > 1 ? 's' : ''}. Cet envoi utilise un cœur, sans nouveau paiement.</p><button class="po-btn" type="button" data-coeur-envoyer>Envoyer mon cœur animé</button>` : enAttentePaiement ? '<p>Ton paiement attend sa confirmation. Ne paie pas à nouveau : actualise le cœur disponible.</p><button class="po-btn" type="button" data-coeur-actualiser>Actualiser mon cœur</button>' : peutAcheter ? '<p><strong>Un cœur animé : 2 €</strong>, avec ou sans mot.</p><label><input type="checkbox" data-coeur-cgv> J’accepte les <a href="/cgv/" target="_blank" rel="noopener">conditions de vente</a>.</label><p><button class="po-btn" type="button" data-coeur-acheter>Acheter un cœur animé · 2 €</button></p><p>Après le paiement, tu confirmeras toi-même son envoi.</p>' : '<p>L’achat de cœurs animés est indisponible pour le moment.</p>'}
    ${!coeursPayants ? '<p><button class="po-btn-verre" type="button" data-coeur-simple>Envoyer le cœur inclus dans ma formule</button></p>' : ''}
    <p role="status" data-coeur-statut>${esc(avis)}</p>`, 'is-coeur-anime', '<p><button type="button" class="link-button" data-fermer>Plus tard</button></p>');
  const champ = d.querySelector('[data-mot]'), st = d.querySelector('[data-coeur-statut]');
  champ.addEventListener('input', () => { b.message = champ.value; conserverCoeur(b); d.querySelector('[data-mot-compte]').textContent = String(champ.value.length); d.querySelector('[data-coeur-apercu]').innerHTML = rendreCoeurAnime(champ.value); });
  d.querySelector('[data-coeur-actualiser]')?.addEventListener('click', async (e) => {
    const bouton = e.currentTarget; bouton.disabled = true;
    try {
      await actualiserCreditsCoeur();
      if (new URLSearchParams(location.search).get('coeuranime') === '1') await retourAchatCoeur();
      else { b.paiement = creditsCoeur === 0; conserverCoeur(b); ouvrirCoeur(Number(ref), creditsCoeur > 0 ? 'Ton cœur est disponible. Confirme son envoi quand tu le souhaites.' : 'La confirmation est toujours en attente. Ne paie pas à nouveau.'); }
    } catch { st.textContent = 'La confirmation ne peut pas être vérifiée pour le moment. Ne paie pas à nouveau.'; }
    finally { bouton.disabled = false; }
  });
  d.querySelector('[data-coeur-envoyer]')?.addEventListener('click', async (e) => {
    const texte = champ.value.trim();
    const bouton = e.currentTarget; bouton.disabled = true;
    const ok = await choisir('oui', texte, null, true);
    if (ok) d.remove(); else { bouton.disabled = false; st.textContent = 'L’envoi n’est pas confirmé. Ton mot reste dans le brouillon.'; }
  });
  d.querySelector('[data-coeur-simple]')?.addEventListener('click', async (e) => { const bouton = e.currentTarget; bouton.disabled = true; if (await choisir('oui')) d.remove(); else bouton.disabled = false; });
  d.querySelector('[data-coeur-acheter]')?.addEventListener('click', async (e) => {
    if (!d.querySelector('[data-coeur-cgv]').checked) { st.textContent = 'Accepte les conditions de vente avant d’ouvrir le paiement.'; return; }
    b.message = champ.value; b.paiement = true;
    if (!conserverCoeur(b)) { st.textContent = 'Le brouillon n’a pas pu être conservé. Le paiement n’a pas été ouvert.'; return; }
    const bouton = e.currentTarget; bouton.disabled = true; st.textContent = 'Ouverture du paiement de 2 €…';
    try {
      const r = await fetch('/api/preorder', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await jetonCourant()}` }, body: JSON.stringify({ action: 'abonnement_payer', unite: 'coeur_anime', ref: Number(ref), cgv_accepted: true }), signal: AbortSignal.timeout(20000) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.url) throw Object.assign(new Error('paiement'), { code: j.error });
      location.href = j.url;
    } catch (err) {
      b.paiement = false; conserverCoeur(b); bouton.disabled = false;
      if (signalerSession(err)) return;
      if (err.code === 'coeur_disponible') { try { await actualiserCreditsCoeur(); ouvrirCoeur(Number(ref), 'Ton cœur est déjà disponible, sans nouveau paiement.'); } catch { st.textContent = 'Actualise les cœurs disponibles avant de payer à nouveau.'; } }
      else st.textContent = err.code === 'paiement_indisponible' ? 'Le paiement est indisponible pour le moment. Ton mot est conservé.' : 'Le paiement n’a pas pu s’ouvrir. Ton mot est conservé.';
    }
  });
}
async function retourAchatCoeur() {
  const params = new URLSearchParams(location.search);
  if (params.get('coeuranime') !== '1') return;
  let b = brouillonCoeur(); const ref = Number(params.get('profil') || b?.ref);
  if (!b && Number.isSafeInteger(ref) && ref > 0) b = { ref, message: '', paiement: params.get('paiement') === 'ok' };
  let avis = 'Paiement annulé. Ton brouillon est conservé.';
  if (params.get('paiement') === 'ok') {
    avis = 'Le paiement attend sa confirmation. Aucun cœur n’a encore été envoyé.';
    const id = params.get('session_id');
    if (/^cs_(test|live)_[\w]+$/.test(id || '')) {
      try {
        const r = await fetch('/api/preorder', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await jetonCourant()}` }, body: JSON.stringify({ action: 'abonnement_confirmer', session_id: id }), signal: AbortSignal.timeout(20000) });
        const j = await r.json();
        if (!r.ok || j.error) throw Object.assign(new Error('confirmation'), { code: j.error });
        await actualiserCreditsCoeur();
        if (r.ok && j.type === 'coeur_anime' && j.statut === 'paye' && creditsCoeur > 0) avis = 'Paiement confirmé : ton cœur est disponible. Vérifie ton mot, puis confirme son envoi.';
      } catch (err) { if (signalerSession(err)) return; /* aucun envoi sur une simple adresse de retour */ }
    }
  }
  if (b) { b.paiement = params.get('paiement') === 'ok' && creditsCoeur === 0; conserverCoeur(b); }
  if (ref > 0) { await chercherProfil(ref, { discret: true }); ouvrirCoeur(ref, avis); }
}
document.querySelector('[data-swipe-mot]')?.addEventListener('click', () => ouvrirCoeur());

document.querySelector('[data-swipe-annuler]')?.addEventListener('click', annulerDernier);
addEventListener('keydown', (e) => {
  if (!utilisateurCourant) return;
  const action = actionClavierSwipe(e);
  if (!action) return;
  e.preventDefault();
  if (action === 'annuler') annulerDernier(); else choisir(action);
});

(async () => {
  try {
    const session = await lireSession();
    utilisateurCourant = session.user.id;
    let adresse;
    let formule, algerie;
    let liste;
    { const g = lireFiltres(); if (g) filtres = { ...filtres, ...g }; }
    ({ profils: tous, quota, choisi, matchs = matchs, adresse, formule, algerie } = liste = await api({ action: 'annonce_swipe_liste', lieu: lieuFiltre() }));
    essaiPassion = liste.essai_passion === true && !window.LFB_PLAY;
    appliquerModeProfil(liste);
    if (liste.mes_lieux) demanderLieux(liste.mes_lieux, (v) => api({ action: 'annonce_lieux', ...v }));
    sincerite = liste.sincerite !== false; try { if (sincerite) localStorage.setItem('lfb-charte', '1'); } catch {}
    profilInvisible = Boolean(liste.invisible); aCompleterSwipe = liste.a_completer || [];
    chargeFait = true;
    if (!sincerite) setTimeout(demanderSincerite, 600); // obligatoire : demandée dès l'ouverture du swipe
    creditsCoeur = liste.coeurs_message || 0; coeursPayants = liste.coeurs_payants === true; achatCoeurActif = liste.coeur_anime_achat_actif === true;
    theme(liste.genre === 'femme' ? 'homme' : liste.genre === 'homme' ? 'femme' : null);
    retourMax = liste.retour === null ? 0 : (liste.retour || 1); // 0 = sans limite
    boutonAbo(formule, algerie);
    infosAbo = { formule, algerie };
    dejaCharge = true;
    const salut = document.querySelector('[data-swipe-adresse]');
    if (salut && adresse) { salut.textContent = adresse; salut.hidden = false; }
    restaurerDernier();
    // Âge et localisation sont déjà appliqués par le serveur, dans les deux sens. Ici : les filtres choisis, gardés sur ce téléphone.
    const gardes = lireFiltres();
    if (gardes) filtres = { ...filtres, ...gardes };
    monterFiltres();
    appliquer();
    bienvenue();
    // Profil demandé par un lien (?profil=123) ou cherché avant de créer son profil : on le remet devant.
    let voulu = new URLSearchParams(location.search).get('profil');
    try { voulu = voulu || localStorage.getItem(CLE_PROFIL); localStorage.removeItem(CLE_PROFIL); } catch { /* */ }
    if (voulu) await chercherProfil(voulu, { discret: !new URLSearchParams(location.search).get('profil') });
    await retourAchatCoeur();
  } catch (err) {
    if (err.code === 'login_required' && !utilisateurCourant) {
      const connecte = zone.closest('[data-swipe-connecte]') || zone.closest('.swipe-app');
      if (connecte) connecte.hidden = true;
      let publicBloc = document.querySelector('[data-swipe-accueil]');
      if (!publicBloc) {
        publicBloc = document.createElement('section'); publicBloc.className = 'swipe-page accueil-swipe apercu-public'; publicBloc.dataset.swipeAccueil = ''; publicBloc.id = 'profils-anonymes';
        publicBloc.innerHTML = '<div class="swipe-app"><h2 data-inv-titre>Découvre les annonces anonymes</h2><p>Tu peux regarder avant de créer ton compte. Les aperçus affichent seulement l’âge, le pays et une présentation générale pour protéger l’anonymat.</p><form class="swipe-cherche" data-cherche-profil role="search"><input name="ref" inputmode="numeric" autocomplete="off" maxlength="10" placeholder="N° du profil" aria-label="N° du profil"><button type="submit">Chercher</button><p role="status" data-cherche-statut></p></form><div data-inv-pile></div><p><a class="text-link" href="/rencontres/#confier">Créer mon profil gratuitement</a></p></div>';
        (connecte || zone).before(publicBloc);
      }
      const { monterApercuPublic } = await import('./swipe-accueil.js');
      await monterApercuPublic(publicBloc);
      return;
    }
    if (signalerSession(err)) return;
    if (err.code === 'annonce_en_pause') return message('<h2>Ton annonce est en pause</h2><p>Reprends-la dans ton espace pour découvrir les profils.</p><p><a class="po-btn" href="/mon-espace/">Aller à mon espace</a></p>');
    if (err.code === 'photos_requises') return message('<h2>Ajoute 2 photos</h2><p>Puis les profils s’affichent ici.</p><p><a class="po-btn" href="/mon-espace/#photos">Ajouter mes photos</a></p>');
    if (err.code === 'fiche_a_confirmer') return message(`<h2>Confirme ta fiche</h2><p>Puis les profils s’affichent ici.</p><p><a class="po-btn" href="${String(err.data?.lien || '/mon-espace/').replace(/"/g, '')}">Confirmer ma fiche</a></p>`);
    if (err.code === 'fiche_live') return message('<h2>Ta fiche du live est bien là</h2><p>Il lui manque ton âge ou ton genre pour que tu puisses swiper. Écris à Lamia pour qu’elle la complète : inutile de refaire un profil.</p><p><a class="po-btn" href="/mon-espace/">Aller dans mon espace</a></p>');
    if (err.code === 'moderateur_sans_annonce') return message('<h2><svg class="ico" aria-hidden="true"><use href="/icones.svg#shield"/></svg> Ton compte d’ami·e de Lamia</h2><p>Tu peux lire toutes les annonces anonymes. Sans annonce à toi, tu ne swipes pas et tu ne matches pas. Tu peux en créer une quand tu veux.</p><p><a class="po-btn" href="/rencontres/#confier">Créer une annonce</a> <a class="po-btn" href="/rencontres/">Voir les annonces</a></p>');
    if (err.code === 'pas_de_profil') return message('<h2>Crée d’abord ton profil</h2><p>Pour swiper, il faut ton profil : c’est lui qui sera proposé aux personnes qui te correspondent.</p><p><a class="po-btn" href="/rencontres/#confier"><svg class="ico" aria-hidden="true"><use href="/icones.svg#mail"/></svg> Créer mon profil</a></p>');
    if (err.code === 'en_match') return message('<h2><svg class="ico" aria-hidden="true"><use href="/icones.svg#heart"/></svg> Tes matchs en cours sont au complet</h2><p>Tu peux mettre fin à l’un d’eux depuis ton espace pour choisir d’autres profils.</p><p><a class="po-btn" href="/mon-espace/">Mon espace</a></p>');
    message('<h2>Les profils ne s’affichent pas pour le moment</h2><p>Réessaie dans un instant.</p>');
  }
})();

// Un nouveau tour : attend que le dernier choix soit enregistré, puis relit la pile.
// Si elle est vraiment vide (tout a été choisi), afficher() montre le message de fin.
async function recharger() {
  enRecharge = true;
  zone.innerHTML = '<p class="annonce-vide">Les profils arrivent…</p>';
  try {
    await envoi.catch(() => {});
    tourAnnonce = false;
    const liste = await api({ action: 'annonce_swipe_liste' });
    ({ profils: tous, quota, choisi, matchs = matchs } = liste);
    appliquerModeProfil(liste);
    appliquer();
  } catch (err) { if (!signalerSession(err)) message('<h2>Les profils ne s’affichent pas pour le moment</h2><p>Réessaie dans un instant.</p>'); }
  enRecharge = false;
}

// Demander à Lamia de nous mettre en relation : 8 €, payés par celui qui demande (Lamia, 26 nov. 2026).
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-lamia-match]');
  if (!b) return;
  const boite = b.closest('.swipe-lamia');
  if (!boite.querySelector('[data-lamia-cgv]').checked) return toast('Coche les conditions de vente pour continuer.');
  b.disabled = true;
  try {
    const r = await fetch('/api/preorder', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await jetonCourant()}` }, body: JSON.stringify({ action: 'abonnement_payer', unite: 'match_lamia', ref: b.dataset.lamiaMatch, cgv_accepted: true }) });
    const j = await r.json().catch(() => ({}));
    if (signalerSession({ code: j.error })) { b.disabled = false; return; }
    if (j.url) { location.href = j.url; return; }
    toast(j.error === 'profil_requis' ? 'Il faut ton profil en ligne pour demander une mise en relation.' : j.error === 'profil_indisponible' ? 'Ce profil n’est plus disponible.' : 'Le paiement n’a pas pu s’ouvrir. Réessaie dans un instant.');
  } catch (err) { if (!signalerSession(err)) toast('Le paiement n’a pas pu s’ouvrir. Réessaie dans un instant.'); }
  b.disabled = false;
});
