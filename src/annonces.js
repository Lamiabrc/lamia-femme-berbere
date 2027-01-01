import { ageDepuisNaissance, verifierNaissance, dateMajorite } from '/majorite.mjs';
// Annonces de rencontre : dépôt et affichage après examen par Lamia.
import { api, esc, PUBLIC_KEY, creerCompte, matchsOuverts, SECURITE_APPLI } from './confidences-commun.js';
import { O, lib, secteurLisible, telephoneNormal, foiEtVie, badgesProfil, origineLisible, metierEtReligion, texteCredible } from './matching-options.mjs';
import { createClient } from '/vendor/supabase.mjs';
import { composerInscription, brouillonLocal, perime, valeursBrouillon, champBrouillon, restaurerValeursBrouillon } from './inscription-courte.mjs';

// Compte (le même que « Mon espace ») : chaque profil y est lié pour pouvoir être modifié.
const supabase = createClient('https://tybwvxinigahhntfeeur.supabase.co', PUBLIC_KEY);
const sessionActive = async () => { try { return (await supabase.auth.getSession()).data.session; } catch { return null; } };

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const say = (el, m, err = false) => { if (!el) return; el.textContent = m; el.classList.toggle('is-error', err); };
const ERR = {
  consent_required: 'Coche les cases obligatoires en bas du formulaire pour continuer.',
  identite_trop: 'Une seule photo de pièce d’identité suffit.',
  missing_name: 'Indique ton prénom ou ton pseudo.',
  missing_genre: 'Dis-nous si tu es une femme ou un homme.',
  invalid_birth_date: 'Vérifie ta date de naissance.',
  mineur: 'Les annonces sont réservées aux personnes majeures (18 ans et plus).',
  missing_lieu: 'Indique ta ville et ton pays.',
  origine_requise: 'Indique ton origine : kabyle, chaouie, touarègue, amazighe ou autre.',
  invalid_email: 'Vérifie ton adresse email : Lamia en a besoin pour te répondre.',
  textes_courts: 'Raconte-toi un peu plus : au moins quelques phrases pour ton profil et pour la personne que tu cherches.',
  textes_illisibles: 'Écris avec de vrais mots : présente-toi et dis qui tu cherches, sinon personne ne pourra te choisir.',
  medias_requis: 'Ajoute 2 photos de toi, visage visible.',
  annonce_en_pause: 'Ton annonce est en pause. Reprends-la dans « Mon espace ».',
  photos_requises: 'Ajoute d’abord 2 photos de toi, dans « Mon espace ».',
  profil_incomplet: 'Complète d’abord ton profil (présentation, ce que tu recherches, religion, études, situation, âge recherché) dans « Mon espace ».',
  medias_trop: 'Deux photos au maximum.',
  identite_requise: 'Ajoute la photo de ta pièce d’identité, le numéro caché par ta main.',
  file_type: 'Ce type de fichier n’est pas accepté : photos (JPG, PNG, HEIC), ou PDF pour la pièce d’identité.',
  file_size: 'Un fichier est trop lourd : 12 Mo par photo, 50 Mo pour la vidéo.',
  rate_limited: 'Tu as déjà déposé plusieurs annonces aujourd’hui : réessaie demain.',
  upload_failed: 'Tes photos ne sont pas arrivées. Vérifie ta connexion, puis appuie à nouveau sur « Envoyer » : ton profil reprend là où il s’est arrêté.',
  contact_requis: 'Indique le lien de ton TikTok, Instagram ou Facebook : Lamia en a besoin pour la mise en relation.',
  compte_requis: 'Crée d’abord ton compte (ou connecte-toi) : il faut un compte pour créer ton profil ou dire qu’un profil t’intéresse.',
  profil_non_verifie: 'La rencontre attend la validation de Lamia. Tu peux suivre ton profil dans Mon espace.',
  connexion: 'Email ou mot de passe incorrect.',
  trop_de_demandes: 'Trop de demandes en ce moment. Réessaie dans une heure.',
  compte_impossible: 'La création du compte n’a pas fonctionné. Réessaie dans un instant.',
  telephone_invalide: 'Ce numéro de téléphone n’est pas valide. Mets-le en entier, avec l’indicatif si tu n’es pas en France (par ex. +213 5 12 34 56 78).',
  compte_autre_email: 'Tu es connecté(e) avec une autre adresse email : utilise celle de ton compte.',
  mot_de_passe: 'Ce mot de passe est trop simple ou trop connu. Choisis-en un autre, d’au moins 8 caractères.',
  compte_existant: 'Tu as déjà un compte avec cet email. Mets ton mot de passe, ou reçois un lien pour entrer sans mot de passe.',
  deja_profil: 'Tu as déjà un profil chez Lamia : modifie-le dans « Mon espace ».',
  deja_profil_lien: 'Un profil existe déjà avec ce lien de réseau social. Connecte-toi avec le compte qui l’a créé (« Mon espace »), ou écris à Lamia si ce n’est pas toi.',
  tiktok_live: 'Indique le pseudo ou le lien TikTok que tu avais en live, pour que Lamia retrouve ta fiche.',
  enregistrement: 'Ton profil n’a pas pu être enregistré. Vérifie que tous les champs sont remplis, puis réessaie. Si ça recommence, écris à Lamia.',
  login_required: 'Ta connexion a expiré : reconnecte-toi dans « Mon espace », puis réessaie.',
  limite_matchs: 'Tu as atteint le nombre de matchs en cours de ta formule. Termines-en un depuis ton espace, prends une place de match en plus (5 € pour 30 jours), ou passe à une formule supérieure.',
  sincerite_requise: 'Avant d’envoyer un cœur, confirme ta déclaration de bonne foi dans « Mon espace ».',
  hors_de_ses_criteres: 'Ce profil cherche quelqu’un d’un autre âge ou d’une autre zone : ton cœur n’est pas parti.',
  quota_matchs: 'Tu as utilisé tes matchs disponibles. Prends une place de match en plus à 5 €, ou choisis une formule pour avoir plus de matchs en cours.',
  en_match: 'Tu as atteint le nombre de matchs en cours de ta formule : mets fin à l’un d’eux dans « Mon espace » pour en découvrir d’autres.',
};
const VIP_APRES_INSCRIPTION = '<aside class="vip-accueil"><h3>Matching VIP</h3><p>Tu n’as pas le temps de chercher ? Lamia cherche pour toi, avec un accompagnement personnalisé. Premier rendez-vous offert.</p><a class="btn btn-line" href="/agence-matrimoniale/">Découvrir Matching VIP</a></aside>';
export function resultatInscriptionHtml(fin = {}, { prenom = '', session = null } = {}) {
  const manques = Array.isArray(fin.a_completer) ? [...new Set(fin.a_completer.filter((m) => typeof m === 'string' && m.trim()))] : [];
  let suite;
  if (fin.en_ligne === true) suite = '<p>Il est en ligne : tu peux découvrir les profils dès maintenant.</p><p><a class="btn btn-ink" href="/rencontres/swipe/">Découvrir les profils</a></p>';
  else if (manques.length) suite = `<p>Pour mettre ton profil en ligne, voici les éléments à compléter :</p><ul>${manques.map((m) => `<li>${esc(m)}</li>`).join('')}</ul><p><a class="btn btn-ink" href="/mon-espace/#completer">Compléter mon profil</a></p>`;
  else if (fin.statut === 'a_verifier') suite = '<p>Ton profil attend maintenant l’examen de Lamia avant sa publication. Tu peux suivre son avancement dans ton espace.</p><p><a class="btn btn-ink" href="/mon-espace/">Suivre mon profil</a></p>';
  else suite = '<p>Retrouve le suivi de ton profil dans ton espace.</p><p><a class="btn btn-ink" href="/mon-espace/">Retrouver mon espace</a></p>';
  const email = session?.user?.user_metadata?.a_reconfirmer === true ? '<p>Ton adresse email reste à confirmer. Retrouve le suivi de ton compte dans <a href="/mon-espace/">Mon espace</a>.</p>' : '';
  return `<div class="annonce-merci"><p class="lfb-azul" lang="ber">ⵜⴰⵏⴻⵎⵎⵉⵔⵜ</p><h3>Merci ${esc(prenom)}, ton profil est bien arrivé.</h3>${suite}${email}</div>`;
}
const opts = (list, vide = 'Choisis…') => `<option value="">${vide}</option>${list.map((v) => `<option value="${esc(v)}">${esc(lib(v))}</option>`).join('')}`;
const puces = (name, list) => `<div class="annonce-puces">${list.map((v) => `<label><input type="checkbox" name="${name}" value="${esc(v)}"><span>${esc(lib(v))}</span></label>`).join('')}</div>`;
const PAR_EXT = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', pdf: 'application/pdf' };
const typeDe = (f) => (f.type && f.type !== 'application/octet-stream' ? f.type : PAR_EXT[String(f.name || '').split('.').pop().toLowerCase()] || 'application/octet-stream');
const maxNaissance = dateMajorite;

export function formulaireHtml() {
  return `<form class="annonce-form" data-annonce-form novalidate>
  <div class="annonce-etape" style="--cc:#d9822b">
    <h3><span>0</span> Pour commencer</h3>
    <p class="annonce-sous annonce-moi">Moi</p>
    <div class="annonce-grille">
      <label>Ton prénom ou ton pseudo <small>(pseudo accepté)</small><input name="prenom" maxlength="60" autocomplete="given-name" required></label>
      <fieldset class="annonce-choix"><legend>Tu es</legend>
      <label><input type="radio" name="genre" value="femme"> Femme</label>
      <label><input type="radio" name="genre" value="homme"> Homme</label>
      </fieldset>
      <label data-age hidden>Ton âge<input name="age" type="number" readonly></label>
      <label data-naissance>Ta date de naissance <small>(elle reste privée ; seul ton âge sera affiché)</small><input name="birth_date" type="date" autocomplete="bday" max="${maxNaissance()}" required><small data-age-calcule></small></label>
      <label data-plus-tard>Les langues que tu parles<input name="langue" maxlength="80" placeholder="Kabyle, tamazight, français…"></label>
    </div>
    <div data-plus-tard>
    <p class="annonce-sous annonce-cherche">Je cherche</p>
      <div class="annonce-ages"><label>Âge de</label><input name="age_min" type="number" min="18" max="99" inputmode="numeric" aria-label="Âge minimum" placeholder="25"><label>à</label><input name="age_max" type="number" min="18" max="99" inputmode="numeric" aria-label="Âge maximum" placeholder="40"><span>ans</span></div>
    </div>
    <div class="annonce-live" data-bloc-live>
    <fieldset class="annonce-choix"><legend>As-tu déjà créé ton profil en live avec Lamia ?</legend>
    <label><input type="checkbox" name="live" value="oui"> Oui</label>
    </fieldset>
    <div data-si-live hidden>
    <label>Ton pseudo ou ton lien TikTok de l’époque<input name="tiktok_live" maxlength="200" placeholder="@tonpseudo"></label>
    </div>
    </div>
  </div>
  <div class="annonce-etape" style="--cc:#c2495b" data-plus-tard>
    <h3><span>0</span> Statut et enfants</h3>
    <p class="annonce-sous annonce-moi">Moi</p>
    <div class="annonce-grille">
      <label>Ta situation<select name="situation">${opts(O.situation)}</select></label>
      <label>As-tu des enfants ?<select name="enfants">${opts(O.enfants)}</select></label>
      <label data-si-enfants hidden>Combien ?<input name="nbEnfants" type="number" min="0" max="15" inputmode="numeric"></label>
      <label data-si-enfants hidden>Leurs âges<input name="ageEnfants" maxlength="60" placeholder="3 et 7 ans"></label>
      <label>Souhaites-tu des enfants ?<select name="desirEnfants">${opts(O.desirEnfants)}</select></label>
    </div>
    <p class="annonce-sous annonce-cherche">Je cherche</p>
    <div class="annonce-puces annonce-accepte">
      <label><input type="checkbox" name="accepteDivorce"><span>J’accepte une personne divorcée</span></label>
      <label><input type="checkbox" name="accepteVeuf"><span>J’accepte une personne veuve</span></label>
      <label><input type="checkbox" name="accepteEnfants"><span>J’accepte une personne qui a des enfants</span></label>
      <label><input type="checkbox" name="acceptePlusieursEnfants"><span>… même plusieurs enfants</span></label>
    </div>
  </div>
  <div class="annonce-etape" style="--cc:#2f8f83">
    <h3><span>0</span> Secteur géographique</h3>
    <p class="annonce-sous annonce-moi">Moi</p>
    <div class="annonce-grille">
      <label>Ta ville<input name="ville" maxlength="80" autocomplete="address-level2" required></label>
      <label>Ta région<input name="regionResidence" maxlength="80" placeholder="Île-de-France, Kabylie…" required></label>
      <label>Ton pays de résidence<select name="pays">${opts(O.pays)}</select></label>
      <label>Ta région ou ton village d’origine<input name="villageOrigine" maxlength="80" placeholder="Azazga, Béjaïa, Aït Yenni…" required></label>
      <label data-plus-tard>Bouger pour l’amour ?<select name="mobiliteGeographique">${opts(O.mobilite)}</select></label>
    </div>
    <p class="annonce-sous annonce-cherche">Je cherche</p>
    <div class="annonce-grille">
      <label data-plus-tard>Où doit-elle vivre ?<select name="zoneGeo">${opts(O.zoneGeo)}</select></label>
    </div>
  </div>
  <div class="annonce-etape" style="--cc:#6c5ba7" data-plus-tard>
    <h3><span>0</span> Valeurs et religion</h3>
    <p class="annonce-sous annonce-moi">Moi</p>
    <div class="annonce-grille">
      <label>Ta religion<select name="religion">${opts(O.religion)}</select></label>
      <label>Ta pratique <small>(facultatif)</small><select name="pratique">${opts(O.pratique, 'Je préfère ne pas dire')}</select></label>
      <label class="annonce-large">Ta foi et ta pratique en quelques mots <small>(facultatif : prière, ramadan, ce qui compte pour toi…)</small><textarea name="religionTexte" rows="2" maxlength="300"></textarea></label>
    </div>
    <p class="annonce-sous annonce-cherche">Je cherche</p>
    <div class="annonce-grille">
      <label>Sa religion<select name="religionRecherche">${opts(O.religionRecherche)}</select></label>
      <label>Sa pratique<select name="pratiqueRecherche">${opts(O.pratiqueRecherche)}</select></label>
      <label data-hidjab hidden>Qu’elle porte le hijab ?<select name="rechercheFemmeHidjabiste">${opts(O.hidjab)}</select></label>
    </div>
  </div>
  <div class="annonce-etape" style="--cc:#3a6fb0" data-plus-tard>
    <h3><span>0</span> Professionnel</h3>
    <p class="annonce-sous annonce-moi">Moi</p>
    <div class="annonce-grille">
      <label>Ton niveau d’études<select name="niveauEtudeCategorie">${opts(O.etudeCategorie)}</select></label>
      <label>Ton diplôme<select name="niveauEtudeDetail"><option value="">Choisis d’abord ton niveau</option></select></label>
      <label>Diplôme obtenu en<select name="etudesPaysObtention">${opts(O.etudesPaysObtention)}</select></label>
      <label>Ta profession<input name="profession" maxlength="80"></label>
      <label data-vision>Le travail dans le couple<select name="visionFinanciere"><option value="">Choisis d’abord femme ou homme</option></select></label>
    </div>
    <p class="annonce-sous annonce-cherche">Je cherche</p>
    <div class="annonce-grille">
      <label>Son niveau d’études<select name="etudesRecherche">${opts(O.etudesRecherche)}</select></label>
    </div>
  </div>
  <div class="annonce-etape" style="--cc:#d4577a" data-plus-tard>
    <h3><span>0</span> Hygiène de vie</h3>
    <p class="annonce-sous annonce-moi">Moi</p>
    <div class="annonce-grille">
      <label>Tabac<select name="fumeur">${opts(O.fumeur)}</select></label>
      <label>Sport<select name="sport">${opts(O.sport)}</select></label>
      <label>Alcool<select name="alcool">${opts(O.alcool)}</select></label>
      <label>Chique (chemma)<select name="chemma">${opts(O.chemma)}</select></label>
      <label>Ta taille <small>(en cm, facultatif)</small><input name="tailleCm" type="number" min="120" max="230" inputmode="numeric" placeholder="170"></label>
      <label>Ta situation administrative <small>(facultatif)</small><select name="situationAdministrative">${opts(O.situationAdministrative, 'Je préfère ne pas dire')}</select></label>
      <label>Propriétaire de ton logement ? <small>(facultatif)</small><select name="proprietaire">${opts(O.proprietaire, 'Je préfère ne pas dire')}</select></label>
    </div>
    <p class="annonce-sous annonce-cherche">Je cherche</p>
    <div class="annonce-grille">
      <label>Son tabac <small>(facultatif)</small><select name="fumeurRecherche">${opts(O.fumeur, 'Peu importe')}</select></label>
      <label>Son alcool <small>(facultatif)</small><select name="alcoolRecherche">${opts(O.alcool, 'Peu importe')}</select></label>
      <label>Son sport <small>(facultatif)</small><select name="sportRecherche">${opts(O.sport, 'Peu importe')}</select></label>
      <label>Sa chemma <small>(facultatif)</small><select name="chemmaRecherche">${opts(O.chemma, 'Peu importe')}</select></label>
      <label>Sa taille minimum <small>(cm, facultatif)</small><input name="tailleMinRechercheCm" type="number" min="120" max="230" inputmode="numeric" placeholder="170"></label>
    </div>
  </div>
  <div class="annonce-etape" style="--cc:#a8486f" data-plus-tard>
    <h3><span>0</span> Personnalité</h3>
    <p class="annonce-sous annonce-moi">Moi</p>
    <p class="annonce-sous">Ce qui te ressemble <small>(jusqu’à 6)</small></p>${puces('caracteristiques', O.caracteristiques)}
    <p class="annonce-sous">Face aux émotions <small>(facultatif)</small></p>${puces('gestionEmotionnelle', O.gestionEmotionnelle)}
    <p class="annonce-sous">Les réseaux sociaux <small>(facultatif)</small></p>${puces('rapportReseaux', O.rapportReseaux)}
    <div class="annonce-grille">
      <label>La belle-famille <small>(facultatif)</small><select name="belleFamille">${opts(O.belleFamille, 'Je préfère ne pas dire')}</select></label>
      <label>Quand tu échanges <small>(facultatif)</small><select name="impressionEchange">${opts(O.impressionEchange, 'Je préfère ne pas dire')}</select></label>
      <label class="annonce-large">Autre chose sur ton mode de vie <small>(facultatif : habitudes, alimentation, sorties…)</small><textarea name="autresModeVie" rows="2" maxlength="300"></textarea></label>
    </div>
    <p class="annonce-sous annonce-cherche">Je cherche</p>
    <p class="annonce-sous">Son caractère <small>(jusqu’à 6)</small></p>${puces('caracteristiquesRecherche', O.caracteristiques)}
  </div>
  <div class="annonce-etape" style="--cc:#b8872b">
    <h3><span>0</span> Mes origines</h3>
    <p class="annonce-sous annonce-moi">Moi</p>
    <p class="annonce-sous" id="ton-origine">Ton origine <small>(affichée sur ton profil, 3 au maximum)</small></p>${puces('origineTags', O.origine)}
    <p class="annonce-sous annonce-cherche">Je cherche</p>
    <div data-plus-tard>
    <p class="annonce-sous">Ses origines <small>(laisse vide si peu importe)</small></p>${puces('origineRechercheTags', O.origine)}
    <div class="annonce-puces annonce-accepte">
      <label><input type="checkbox" name="kabyleUniquement"><span>Uniquement kabyle</span></label>
    </div>
    </div>
  </div>
  <div class="annonce-etape" style="--cc:#8a6d3b" data-plus-tard>
    <h3><span>0</span> Mon histoire</h3>
    <label>Parle-nous de toi avec ton cœur <small>(ton caractère, tes valeurs, ce que tu aimes)</small><textarea name="profil" rows="5" maxlength="1500" placeholder="Écris comme si tu te présentais à une amie de Lamia."></textarea></label>
    <label>Dis-nous qui tu aimerais rencontrer <small>(vos projets, ce qui compte pour toi)</small><textarea name="recherche" rows="4" maxlength="1500" placeholder="Mariage, valeurs, région… dis ce qui est important pour toi."></textarea></label>
  </div>
  <div class="annonce-etape" data-etape-medias>
    <h3><span>4</span> Tes 2 photos</h3>
    <p class="annonce-aide">Deux photos récentes de toi, visage visible. Pas de paysage ni d’image trouvée sur internet : Lamia les regarde. Souris, sois toi-même : c’est ce qui touche le plus.</p>
    <label class="annonce-depot">＋ Ajouter mes 2 photos<input type="file" accept="image/*" multiple data-medias></label>
    <ul class="annonce-apercu" data-medias-liste></ul>
  </div>
  <div class="annonce-etape annonce-id" data-plus-tard>
    <h3><span>5</span> Facultatif : ta pièce d’identité, pour un profil encore plus sûr</h3>
    <p class="annonce-aide">Ce n’est pas obligatoire. Le badge <strong>« Identité vérifiée »</strong> apparaît seulement après un contrôle spécifique par Lamia, jamais au seul dépôt du document. Prends en photo ta carte d’identité, ton passeport ou ton titre de séjour, <strong>en posant ta main (ou un doigt) sur le numéro du document</strong> pour le cacher.</p>
    <p class="annonce-aide"><svg class="ico" aria-hidden="true"><use href="/icones.svg#lock"/></svg> Cette photo n’est <strong>jamais publiée</strong>. Seule Lamia la voit, et elle est <strong>supprimée dès la vérification faite</strong>.</p>
    <label class="annonce-depot">＋ Ajouter la photo de ma pièce d’identité<input type="file" accept="image/*,.pdf,application/pdf" data-identite></label>
    <ul class="annonce-apercu" data-identite-liste></ul>
  </div>
  <div class="annonce-etape" data-plus-tard>
    <h3><span>6</span> Ton contact (jamais affiché)</h3>
    <p class="annonce-aide" data-connecte hidden></p>
    <div class="annonce-grille">
      <label data-compte-email>Ton email<input name="email" type="email" autocomplete="email" required></label>
      <label data-reseau>Ton lien TikTok, Instagram ou Facebook <small>(facultatif)</small><input name="contactReseau" maxlength="200" placeholder="https://www.tiktok.com/@tonpseudo"></label>
    </div>
    <label class="annonce-case"><input type="checkbox" name="sans_reseau"> <span>Je n’ai aucun profil sur les réseaux sociaux : je donne mon numéro de téléphone à la place.</span></label>
    <label data-tel hidden>Ton numéro de téléphone <small>(obligatoire si tu n’as pas de réseau ; avec l’indicatif si tu n’es pas en France, par ex. +213…)</small><input name="telephone" type="tel" autocomplete="tel" maxlength="25" placeholder="06 12 34 56 78"></label>
    <p class="annonce-aide">Tes coordonnées ne sont jamais affichées ni transmises : c’est Lamia qui te contacte pour une mise en relation.</p>
  </div>
  <label class="annonce-case" data-consent-depot><input type="checkbox" name="majeur"> <span>J’ai 18 ans ou plus et cette annonce est sincère : je cherche une vraie rencontre.</span></label>
  <label class="annonce-case" data-consent-depot><input type="checkbox" name="publication"> <span>Je confie mon profil à Lamia : il n’est publié nulle part, seule Lamia le voit et l’utilise dans son outil de matching pour me proposer des mises en relation. Je peux le retirer et faire effacer mes données à tout moment.</span></label>
  <label class="annonce-case" data-identite-accord hidden><input type="checkbox" name="identite_ok"> <span>J’accepte que Lamia voie la photo de ma pièce d’identité pour vérifier mon profil, sachant qu’elle est supprimée juste après. <a href="/confidentialite/" target="_blank" rel="noopener">Confidentialité</a></span></label>
  <label class="annonce-case"><input type="checkbox" name="anonyme_ok"> <span>Facultatif : j’accepte que Lamia affiche mon profil <strong>anonymement</strong> dans les Rencontres du site (âge, pays, textes et caractéristiques, <strong>sans prénom, photo, ville ni contact</strong>), pour que d’autres puissent dire qu’il les intéresse.</span></label>
  <label class="annonce-case"><input type="checkbox" name="photo_partage"> <span>Facultatif : si un match me convient, j’accepte que Lamia transmette <strong>ma photo</strong> à la personne avec qui elle me met en relation, et à elle seule. Jamais sur le site, jamais à quelqu’un d’autre. Je peux changer d’avis à tout moment depuis mon espace.</span></label>
  <input type="hidden" name="interet_ref" value="">
  <p class="annonce-interet" data-interet-info hidden></p>
  <input class="hp" name="zz_site" tabindex="-1" autocomplete="off" aria-hidden="true">
  <button class="btn btn-ink annonce-envoyer" type="submit"><svg class="ico" aria-hidden="true"><use href="/icones.svg#mail"/></svg> Envoyer mon profil à Lamia</button>
  <p class="form-status" role="status" data-annonce-statut></p>
</form>`;
}

// Copie en mémoire dès le choix : sur Android, la photo prise dans la galerie ou Google Photos est une copie temporaire
// qui peut disparaître pendant qu'on remplit le formulaire (l'envoi échouait alors sans bruit). Les photos sont aussi réduites.
async function enMemoire(f, max = 1600) {
  const type = typeDe(f), nom = f.name || 'fichier';
  // Certaines galeries Android donnent la photo sans format ni extension : si le téléphone sait la lire, c'est une photo.
  if ((type.startsWith('image/') && !/gif/.test(type)) || type === 'application/octet-stream') {
    try {
      const img = await createImageBitmap(f);
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); img.close?.();
      const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
      if (blob && blob.size) return new File([blob], nom.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
    } catch { /* on garde l'original, copié ci-dessous */ }
  }
  const buf = await f.arrayBuffer();
  return new File([buf], nom, { type });
}
async function copier(liste, max) {
  const out = [];
  for (const f of liste) {
    try { out.push(await enMemoire(f, max)); }
    catch { throw Object.assign(new Error('illisible'), { code: 'fichier_illisible' }); }
  }
  return out;
}

function apercu(ul, fichiers, retirer) {
  ul.innerHTML = fichiers.map((f, i) => `<li>${f.type.startsWith('image/') && !/heic|heif/.test(f.type) ? `<img src="${URL.createObjectURL(f)}" alt="">` : f.type.startsWith('video/') ? '<span class="annonce-ico"><svg class="ico" aria-hidden="true"><use href="/icones.svg#clapperboard"/></svg></span>' : '<span class="annonce-ico"><svg class="ico" aria-hidden="true"><use href="/icones.svg#file-text"/></svg></span>'}<small>${esc(f.name || 'fichier')}</small><button type="button" data-i="${i}" aria-label="Retirer ce fichier">✕</button></li>`).join('');
  $$('button', ul).forEach((b) => b.addEventListener('click', () => retirer(Number(b.dataset.i))));
}

// Le compte vient à la fin ; on peut commencer sans être connecté.
export async function monterFormulaire(box, { existant = null, token = null } = {}) {
  if (!box) return;
  await monterFormulaireConnecte(box, { existant, token });
  appliquerInteret(box);
}

function porteCompte(box) {
  const ref = box.dataset.interet;
  box.innerHTML = `<div class="annonce-porte">
    <h3>Connecte-toi ou crée ton profil</h3>
    ${ref ? `<p class="annonce-interet"><svg class="ico" aria-hidden="true"><use href="/icones.svg#mail"/></svg> Le profil n° ${esc(ref)} t’intéresse : crée d’abord ton compte, puis ton profil. Lamia regardera si vous pouvez correspondre.</p>` : ''}
    <p class="annonce-aide">Déjà un compte ? Connecte-toi. Sinon, commence ici : ton email et un mot de passe, puis ton profil. Tu pourras le modifier et suivre tes mises en relation.</p>
    <div class="annonce-onglets" role="tablist"><button type="button" role="tab" data-mode="creer" aria-selected="true">Créer mon profil</button><button type="button" role="tab" data-mode="connexion" aria-selected="false">Me connecter</button></div>
    <form class="annonce-grille" data-porte novalidate>
      <label data-seulement-creer>Ton prénom<input name="prenom" maxlength="60" autocomplete="given-name"></label><label data-seulement-creer>Ta date de naissance <small>(privée)</small><input name="birth_date" type="date" autocomplete="bday" max="${maxNaissance()}"></label>
      <label>Ton email<input name="email" type="email" autocomplete="email" required></label>
      <label>Mot de passe <small>(8 caractères minimum)</small><input name="mdp" type="password" minlength="8" autocomplete="new-password" required></label>
      <button class="btn btn-ink" type="submit">Continuer</button>
      <p class="form-status" role="status" data-porte-statut></p>
      <p class="annonce-aide" data-seulement-connexion hidden><a class="text-link" href="/mon-espace/">Mot de passe oublié ?</a></p>
    </form>
  </div>`;
  const f = $('[data-porte]', box), st = $('[data-porte-statut]', box);
  let mode = 'creer';
  $$('[data-mode]', box).forEach((b) => b.addEventListener('click', () => {
    mode = b.dataset.mode;
    $$('[data-mode]', box).forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    $$('[data-seulement-creer]', f).forEach(el => { el.hidden = mode !== 'creer'; }); $('[data-seulement-connexion]', f).hidden = mode === 'creer';
    f.mdp.autocomplete = mode === 'creer' ? 'new-password' : 'current-password';
    $('button[type=submit]', f).textContent = mode === 'creer' ? 'Continuer' : 'Me connecter';
    say(st, '');
  }));
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = f.email.value.trim(), mdp = f.mdp.value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return say(st, ERR.invalid_email, true);
    if (mdp.length < 8) return say(st, ERR.mot_de_passe, true);
    if (mode === 'creer' && !verifierNaissance(f.birth_date.value).ok) return say(st, ERR[verifierNaissance(f.birth_date.value).error], true);
    if (mode === 'creer' && !f.prenom.value.trim()) return say(st, ERR.missing_name, true);
    const btn = $('button[type=submit]', f); btn.disabled = true; say(st, 'Un instant…');
    try {
      let session = null;
      if (mode === 'creer') {
        try { await creerCompte({ email, password: mdp, prenom: f.prenom.value.trim(), source: 'rencontres', birth_date: f.birth_date.value }); }
        catch (err) { if (err.code === 'confirmation_requise') throw err; if (err.code !== 'compte_existe') throw Object.assign(new Error(), { code: ['mot_de_passe', 'trop_de_demandes'].includes(err.code) ? err.code : err.code === 'email_invalide' ? 'invalid_email' : 'compte_impossible' }); }
      }
      if (!session) {
        const co = await supabase.auth.signInWithPassword({ email, password: mdp });
        if (co.error) {
          if (/not confirmed/i.test(co.error.message)) { say(st, 'Ton compte est créé. Clique sur le lien reçu par email pour confirmer ton adresse (regarde aussi les courriers indésirables), puis reviens ici et choisis « J’ai déjà un compte ».'); btn.disabled = false; return; }
          throw Object.assign(new Error(), { code: mode === 'creer' ? 'compte_existant' : 'connexion' });
        }
        session = co.data.session;
      }
      monterFormulaire(box);
    } catch (err) {
      if (err.code === 'confirmation_requise') { say(st, err.message); btn.disabled = false; return; }
      // La personne a déjà un compte mais était sur « Créer mon profil » : on la met sur « Me connecter », sans la gronder.
      if (err.code === 'compte_existant') $('[data-mode=connexion]', box)?.click();
      say(st, ERR[err.code] || 'Ça n’a pas fonctionné. Réessaie dans un instant.', err.code !== 'compte_existant'); btn.disabled = false;
      // Compte existant ou mot de passe oublié : un lien de connexion par email, en un clic.
      if (['compte_existant', 'connexion'].includes(err.code)) {
        const lien = document.createElement('button');
        lien.type = 'button'; lien.className = err.code === 'compte_existant' ? 'btn btn-ink' : 'btn btn-line'; lien.textContent = 'Recevoir un lien de connexion par email';
        st.append(document.createElement('br'), lien);
        lien.addEventListener('click', async () => {
          lien.disabled = true;
          try {
            const r = await api({ action: 'annonce_lien_connexion', email, retour: 'rencontres' });
            say(st, r.existe === false ? 'Aucun compte n’existe avec cet email : choisis « Créer mon compte ».' : 'C’est parti ! Ouvre l’email que tu viens de recevoir et clique sur « Me connecter » (regarde aussi les courriers indésirables).', r.existe === false);
          } catch (e2) { say(st, e2.code === 'envoi_impossible' ? 'Nos emails sont retardés pour le moment. Ton inscription est bien enregistrée : réessaie de demander ton lien plus tard (ce soir ou demain) ou écris à Lamia sur ses réseaux.' : e2.code === 'trop_de_demandes' ? 'Plusieurs liens sont déjà partis : regarde dans tes emails, ou réessaie dans une heure.' : 'L’envoi n’a pas fonctionné. Réessaie dans un instant.', true); lien.disabled = false; }
        });
      }
    }
  });
}

function appliquerInteret(box) {
  const ref = box.dataset.interet, form = box.querySelector('[data-annonce-form]');
  if (!form || !ref) return;
  form.elements.interet_ref.value = ref;
  const info = form.querySelector('[data-interet-info]');
  form.prepend(info);
  info.hidden = false;
  info.textContent = `Le profil n° ${ref} t’intéresse. Aucun intérêt n’a été envoyé. Crée ton profil ci-dessous ; tu pourras confirmer ton choix après son examen par Lamia.`;
  const compte = document.createElement('a'); compte.className = 'text-link'; compte.href = `/mon-espace/?retour=${encodeURIComponent(`/rencontres/swipe/?profil=${ref}`)}`; compte.textContent = 'J’ai déjà un compte'; info.append(' ', compte);
}

async function monterFormulaireConnecte(box, { existant = null, token = null } = {}) {
  box.innerHTML = formulaireHtml();
  const form = $('[data-annonce-form]', box), st = $('[data-annonce-statut]', form);
  const estLive = () => form.querySelector('[name=live]:checked')?.value === 'oui';
  const sansReseau = () => form.elements.sans_reseau.checked;
  form.elements.sans_reseau.addEventListener('change', () => { $('[data-tel]', form).hidden = !sansReseau(); $('[data-reseau]', form).hidden = sansReseau(); });
  form.addEventListener('change', (e) => {
    if (e.target.name !== 'live') return;
    $('[data-si-live]', form).hidden = !estLive();
    form.classList.toggle('is-live', estLive());
  });
  // Déjà connecté(e) : l'email du compte est repris, pas de mot de passe à donner.
  const sessionInitiale = await sessionActive();
  Promise.resolve(sessionInitiale).then((s) => {
    if (!s || existant) return;
    form.elements.email.value = s.user.email; form.elements.email.readOnly = true;
    $('[data-mdp]', form)?.setAttribute('hidden', '');
    const c = $('[data-connecte]', form); c.hidden = false; c.textContent = `Tu es connecté(e) : ton profil sera lié à ton compte ${s.user.email}.`;
  });
  let medias = [], identite = [], envoi = null;
  let sauverCourt = async () => true;
  const majMedias = () => { apercu($('[data-medias-liste]', form), medias, (i) => { if(envoi)return say(st,'Termine l’envoi en cours. Tu pourras modifier tes photos depuis ton espace.'); medias.splice(i, 1); majMedias(); }); sauverCourt(); };
  const majId = () => { apercu($('[data-identite-liste]', form), identite, (i) => { identite.splice(i, 1); majId(); }); const acc = $('[data-identite-accord]', form); if (acc) acc.hidden = !identite.length; };
  $('[data-medias]', form).addEventListener('change', async (e) => {
    if(envoi)return say(st,'Termine l’envoi en cours avant de modifier tes photos.');
    const choisis = [...e.target.files]; e.target.value = '';
    if (!choisis.length) return;
    say(st, 'Préparation de tes photos…');
    let nouveaux;
    try { nouveaux = await copier(choisis, 1600); } catch { return say(st, 'Cette photo ne peut pas être lue par ton téléphone. Choisis-la à nouveau, ou prends une autre photo.', true); }
    // Le format se juge après conversion en JPG, pas sur le nom donné par la galerie.
    const refus = nouveaux.map(problemePhoto).find(Boolean);
    if (refus) return say(st, refus, true);
    const tous = [...medias, ...nouveaux].filter((f) => !typeDe(f).startsWith('video/'));
    if (tous.length < medias.length + nouveaux.length) say(st, 'Les vidéos ne sont pas acceptées : choisis 2 photos de toi.', true);
    else if (tous.length > 2) say(st, 'Deux photos au maximum : j’ai gardé les deux dernières.');
    else say(st, '');
    medias = tous.slice(-2);
    majMedias();
  });
  $('[data-identite]', form).addEventListener('change', async (e) => {
    const choisis = [...e.target.files].slice(0, 1); e.target.value = '';
    if (!choisis.length) return;
    try { identite = await copier(choisis, 2000); } catch { return say(st, 'Ce document ne peut pas être lu par ton téléphone. Choisis-le à nouveau.', true); }
    majId();
  });
  // Champs qui dépendent d'autres réponses (comme dans l'outil de matching).
  const F = form.elements;
  F.enfants.addEventListener('change', () => $$('[data-si-enfants]', form).forEach((l) => { l.hidden = F.enfants.value !== 'Oui'; }));
  F.niveauEtudeCategorie.addEventListener('change', () => { const d = O.etudeDetail[F.niveauEtudeCategorie.value] || []; F.niveauEtudeDetail.innerHTML = d.length ? opts(d) : '<option value="">Choisis d’abord ton niveau</option>'; });
  form.addEventListener('change', (e) => {
    if (e.target.name === 'genre') {
      const femme = e.target.value === 'femme';
      F.visionFinanciere.innerHTML = opts(femme ? O.visionFemme : O.visionHomme);
      $('[data-hidjab]', form).hidden = femme;
    }
    if (['caracteristiques', 'caracteristiquesRecherche'].includes(e.target.name) && e.target.checked && $$(`[name=${e.target.name}]:checked`, form).length > 6) { e.target.checked = false; say(st, 'Six choix au maximum : garde ceux qui te ressemblent le plus.'); }
  });

  const corrige = (e) => e.target.closest?.('.is-manquant, label')?.classList.remove('is-manquant');
  form.addEventListener('input', corrige); form.addEventListener('change', corrige);
  const calculerAge = () => { const age = ageDepuisNaissance(F.birth_date.value); F.age.value = age ?? ''; const indication = $('[data-age-calcule]', form); if (indication) indication.textContent = age === null ? '' : `${age} ans`; };
  F.birth_date.addEventListener('input', calculerAge); F.birth_date.addEventListener('change', calculerAge);
  if (existant) return monterEdition(form, st, existant, token);
  const court = composerInscription(form, { optionsOrigine: O.origine, esc, libelle: lib });
  court.connexion(sessionInitiale);
  let scope = sessionInitiale?.user.id || 'invite', etapes;
  let historique=null;
  const reponses=()=>({...valeursBrouillon(form),...(historique?{historique}:{})});
  let sauvegarde = Promise.resolve(true), erreurStockage = false;
  sauverCourt = () => {
    const valeur = { savedAt: Date.now(), valeurs: reponses(), medias: [...medias], etape: etapes?.index() || 0, envoi: envoi ? { ...envoi, faits: [...envoi.faits] } : null };
    sauvegarde = sauvegarde.then(async () => { try { await brouillonLocal(scope, valeur); erreurStockage = false; return true; } catch { erreurStockage = true; return false; } });
    return sauvegarde;
  };
  // Tout ce qui manque, d'un coup : la liste exacte, chaque champ entouré, et un clic emmène au champ.
  const calculerManques = () => {
    const f = form.elements;
    const manques = [];
    const manque = (texte, el) => manques.push({ texte, el });
    const live = estLive();
    if (!f.prenom.value.trim()) manque('Ton prénom ou ton pseudo', f.prenom);
    if (!form.querySelector('[name=genre]:checked')) manque('Femme ou homme', form.querySelector('[name=genre]')?.closest('label'));
    const naissance = verifierNaissance(f.birth_date.value);
    if (!naissance.ok) manque(naissance.error === 'mineur' ? 'Tu dois avoir 18 ans ou plus pour t’inscrire.' : 'Ta date de naissance : indique une date valide.', f.birth_date);
    // Région et origines : demandées juste après la création du compte (1er janv. 2027).
    if (!live && f.ville.value.trim().length < 2) manque('Ta ville', f.ville);
    if (!live && !f.pays.value) manque('Ton pays', f.pays);
    if (!live && !f.zoneGeo.closest('[hidden]') && !f.zoneGeo.value) manque('Où doit vivre la personne que tu cherches', f.zoneGeo);
    if (f.recherche.value.trim() && f.recherche.value.trim().length < 20) manque('Ta phrase sur la personne recherchée : 20 caractères au moins, ou laisse vide', f.recherche);
    if (live && !f.tiktok_live.value.trim()) manque('Ton pseudo ou lien TikTok du live', f.tiktok_live);
    if (!live) {
      if (medias.length < 2) manque('2 photos de toi', $('[data-medias]', form).closest('label'));
    }
    // Inscription en 2 étapes (29 déc. 2026) : âge recherché, secteur et « qui tu cherches » se remplissent dans « Compléter mon profil ».
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.value.trim())) manque('Ton email', f.email);
    if (!sessionInitiale && f.inscription_password.value.length<8) manque('Un mot de passe de 8 caractères minimum', f.inscription_password);
    if (sansReseau() && !telephoneNormal(f.telephone.value)) manque(f.telephone.value.trim() ? 'Ton numéro de téléphone n’est pas valide (mets l’indicatif si tu n’es pas en France)' : 'Ton numéro de téléphone (puisque tu n’as pas de réseau social)', f.telephone);
    // Inscription courte : situation, études, religion et âge recherché sont cachés ici (« plus tard ») ; ils se complètent dans
    // « Mon espace » avant le premier cœur. Les exiger ici bloquait toutes les inscriptions depuis le 15 nov. 2026.
    manques.push(...manquesEssentiels(form).filter((x) => x.el && !x.el.closest('[hidden]')));
    if (!f.majeur.checked) manque('La case « J’ai 18 ans ou plus… »', f.majeur.closest('label'));
    if (!f.publication.checked) manque('La case « Je confie mon profil à Lamia… »', f.publication.closest('label'));
    if (identite.length && !f.identite_ok.checked) manque('La case d’accord pour ta pièce d’identité (ou retire la photo)', f.identite_ok.closest('label'));
    return manques;
  };
  const afficherManques = (manques, ou = st) => {
    $$('.is-manquant', form).forEach((x) => x.classList.remove('is-manquant'));
    $$('[data-manques]', form).forEach((x) => x.remove());
    if (manques.length) {
      say(st, '');
      const liste = document.createElement('div');
      liste.className = 'annonce-manques'; liste.setAttribute('data-manques', ''); liste.setAttribute('role', 'alert');
      liste.innerHTML = `<p><strong>Il manque ${manques.length > 1 ? `${manques.length} informations` : 'une information'} pour envoyer ton profil :</strong></p><ol>${manques.map((m, k) => `<li><button type="button" data-aller="${k}">${esc(m.texte)}</button></li>`).join('')}</ol>`;
      if (ou === st) st.before(liste); else ou.append(liste);
      manques.forEach((m) => (m.el?.closest('label') || m.el)?.classList.add('is-manquant'));
      liste.querySelectorAll('[data-aller]').forEach((b) => b.addEventListener('click', () => { const el = manques[b.dataset.aller].el; etapes?.allerA(el); try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch { /* */ } el.focus?.(); }));
      try { liste.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch { /* */ }
      return true;
    }
    return false;
  };
  // Formulaire en étapes, comme une appli : une étape à la fois, barre de progression, brouillon gardé.
  const sauverEtape = async()=>{await sauverCourt();if(sessionInitiale)await api({action:'annonce_brouillon',donnees:reponses(),etape:etapes.index()+1},sessionInitiale.access_token).catch(()=>{});};
  etapes = monterEtapes(form, { calculerManques, afficherManques, court: true, sauvegarder: sauverEtape });
  const pause=document.createElement('button');pause.type='button';pause.className='inscription-pause';pause.textContent='Continuer plus tard';
  const retourPause=document.createElement('p');retourPause.className='form-status inscription-brouillon-statut';retourPause.dataset.brouillonStatut='';retourPause.setAttribute('role','status');retourPause.setAttribute('aria-live','polite');retourPause.setAttribute('aria-atomic','true');
  form.append(pause,retourPause);
  const erreurBrouillon='Le brouillon n’a pas pu être enregistré sur cet appareil. Garde cette page ouverte et réessaie.';
  pause.addEventListener('click',async()=>{
    pause.disabled=true;say(retourPause,'Enregistrement du brouillon…');
    try{
      const ok=await sauverCourt();
      say(retourPause,ok?'Brouillon enregistré sur cet appareil pendant 7 jours. Reviens avec le même navigateur pour reprendre à l’étape où tu t’es arrêté(e). Ton e-mail et ton mot de passe ne sont pas enregistrés dans ce brouillon.':erreurBrouillon,!ok);
      // L’accusé local ne dépend pas du serveur : il ne promet pas une reprise entre appareils.
      if(ok&&sessionInitiale)api({action:'annonce_brouillon',donnees:reponses(),etape:etapes.index()+1},sessionInitiale.access_token).catch(()=>{});
      retourPause.scrollIntoView({block:'nearest'});
    }finally{pause.disabled=false;}
  });
  const sauverSaisie=()=>{sauverCourt().then(ok=>{if(!ok)say(retourPause,erreurBrouillon,true);});};
  form.addEventListener('input',sauverSaisie);form.addEventListener('change',sauverSaisie);
  let reprise=null;
  try { reprise=await brouillonLocal(scope);if(perime(reprise)){await brouillonLocal(scope,null);reprise=null;} } catch { erreurStockage=true; }
  if(!reprise&&sessionInitiale)try{const r=await api({action:'annonce_brouillon'},sessionInitiale.access_token);const distant=r.brouillon?{savedAt:Date.parse(r.brouillon.saved_at),valeurs:r.brouillon.donnees,etape:r.brouillon.etape-1,medias:[],depuisServeur:true}:null;if(!perime(distant))reprise=distant;}catch{/* le formulaire reste utilisable */}
  // Après connexion d'un compte existant : proposer explicitement le brouillon commencé
  // avant connexion, sans le recopier automatiquement dans un autre compte.
  if(!reprise&&sessionInitiale)try{const invite=await brouillonLocal('invite');if(!perime(invite))reprise={...invite,scopeInvite:true};}catch{/* */}
  // Reprendre aussi l'ancien formulaire sans jeter ses réponses détaillées.
  if(!reprise)try{
    const ancien=JSON.parse(localStorage.getItem(BROUILLON)||'null');
    if(ancien&&typeof ancien==='object'){
      // Fixer une seule fois le départ des sept jours pour les anciens formats sans date.
      if(!Number.isFinite(ancien._savedAt)){ancien._savedAt=Date.now();localStorage.setItem(BROUILLON,JSON.stringify(ancien));}
      if(perime({savedAt:ancien._savedAt})){localStorage.removeItem(BROUILLON);throw new Error('brouillon_expire');}
      const matching={};for(const k of [...CHAMPS,...LISTES,...CASES])if(Object.hasOwn(ancien,k))matching[k]=CASES.includes(k)?(Array.isArray(ancien[k])?ancien[k].length>0:ancien[k]===true):ancien[k];
      reprise={savedAt:ancien._savedAt,valeurs:{...ancien,origineCourte:ancien.origineTags?.[0]||'',historique:{profil:ancien.profil||'',matching}},etape:0,medias:[],ancienLocal:true};
    }
  }catch{/* ancien brouillon illisible : rien n'est effacé */}
  if(reprise){
    form.hidden=true;
    const choix=document.createElement('div');choix.className='inscription-reprise';choix.innerHTML=`<h3>Tu as un profil en cours</h3><p>Reprends ton brouillon à l’étape où tu t’es arrêté(e).</p><p>${reprise.depuisServeur?'Tes réponses sont retrouvées dans ton compte. Choisis de nouveau tes photos sur cet appareil.':'Tes réponses et tes photos sont conservées sur cet appareil pendant 7 jours après la dernière sauvegarde. Ton e-mail, ton mot de passe et tes accords de partage ne sont pas restaurés.'}</p><button class="btn btn-ink" type="button" data-reprendre>Reprendre mon brouillon</button><button class="inscription-pause" type="button" data-recommencer>Supprimer le brouillon</button><div data-confirmer-suppression hidden><p>Supprimer le brouillon de cet appareil ?</p><button class="btn btn-line" type="button" data-supprimer-confirmer>Oui, supprimer le brouillon</button><button class="btn btn-line" type="button" data-supprimer-annuler>Garder mon brouillon</button></div><p class="form-status" role="status" data-reprise-statut></p>`;box.prepend(choix);
    $('[data-reprendre]',choix).addEventListener('click',async()=>{
      historique=reprise.valeurs?.historique||null;
      restaurerValeursBrouillon(form,reprise.valeurs||{});
      court.origine.dispatchEvent(new Event('change',{bubbles:true}));medias=(reprise.medias||[]).filter(x=>x instanceof Blob).slice(0,2);
      if(reprise.envoi)envoi={...reprise.envoi,faits:new Set(reprise.envoi.faits||[])};
      form.hidden=false;choix.remove();etapes.montrer(verifierNaissance(F.birth_date.value).ok ? reprise.etape||0 : 0);calculerAge();majMedias();
      if(reprise.scopeInvite && await sauverCourt())await brouillonLocal('invite',null).catch(()=>{});
    });
    const confirmation=$('[data-confirmer-suppression]',choix),statutReprise=$('[data-reprise-statut]',choix);
    $('[data-recommencer]',choix).addEventListener('click',()=>{confirmation.hidden=false;$('[data-supprimer-confirmer]',choix).focus();});
    $('[data-supprimer-annuler]',choix).addEventListener('click',()=>{confirmation.hidden=true;$('[data-recommencer]',choix).focus();});
    $('[data-supprimer-confirmer]',choix).addEventListener('click',async e=>{
      const bouton=e.currentTarget;bouton.disabled=true;say(statutReprise,'Suppression du brouillon…');
      try{
        await sauvegarde;
        if(reprise.depuisServeur&&sessionInitiale)await api({action:'annonce_brouillon_supprimer'},sessionInitiale.access_token);
        else if(reprise.ancienLocal)localStorage.removeItem(BROUILLON);
        else await brouillonLocal(reprise.scopeInvite?'invite':scope,null);
        form.hidden=false;choix.remove();say(retourPause,'Le brouillon a été supprimé. Tu peux commencer un nouveau profil.');
      }catch{say(statutReprise,'Le brouillon n’a pas pu être supprimé. Réessaie ; il reste disponible pour la reprise.',true);bouton.disabled=false;}
    });
  }
  else {window.lfbEvent?.('inscription_etape_1');if(erreurStockage)say(retourPause,erreurBrouillon,true);}
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = form.elements;
    const live = estLive();
    const manques = calculerManques();
    if (manques.length) { etapes?.allerA(manques[0].el); afficherManques(manques, etapes ? etapes.courante() : st); fenetreManques(manques, form, { allerA: (el) => etapes?.allerA(el) }); return; }
    let session = await sessionActive();
    // Engagement avant la création du compte (Lamia, 30 nov. 2026) : majorité et bonne foi.
    if (!session && !(await fenetreEngagement())) return;
    const btn = $('.annonce-envoyer', form); btn.disabled = true;
    const fichiers = [...medias.map((x) => ({ blob: x, role: 'media' })), ...identite.map((x) => ({ blob: x, role: 'identite' }))];
    // Si un premier essai a échoué pendant l'envoi des photos, on reprend le même profil (pas de doublon).
    const cle = fichiers.map((x) => `${x.role}:${x.blob.size}`).join('|');
    if (envoi && envoi.cle !== cle) envoi = null;
    try {
      await sauverCourt();
      if (!session) {
        say(st,'Création de ton compte…');
        await creerCompte({email:f.email.value.trim(),password:f.inscription_password.value,prenom:f.prenom.value,source:'inscription-phase1',birth_date:f.birth_date.value,brouillon:reponses()});
        // Compatibilité avec le fonctionnement actuel : seulement quand le serveur
        // n'a pas demandé de confirmation email, connecter le compte qui vient d'être créé.
        const connexion=await supabase.auth.signInWithPassword({email:f.email.value.trim(),password:f.inscription_password.value});
        if(connexion.error || !connexion.data?.session)throw Object.assign(new Error('Connecte-toi pour continuer.'),{code:'compte_existe'});
        session=connexion.data.session;
        const ancien=scope;scope=session.user.id;if(await sauverCourt())await brouillonLocal(ancien,null).catch(()=>{});else scope=ancien;
      }
      say(st, 'Envoi de ton annonce…');
      const res = envoi?.res || await api({
        live, tiktok_live: f.tiktok_live.value,
        action: 'annonce_deposer', prenom: f.prenom.value, genre: form.querySelector('[name=genre]:checked').value, birth_date: f.birth_date.value,
        ville: f.ville.value, pays: f.pays.value, profil: historique?.profil || f.profil.value, recherche: f.recherche.value,
        matching: {...(historique?.matching||{}),origineTags:historique?.matching?.origineTags?.length?historique.matching.origineTags:[f.origineCourte.value].filter(Boolean),situation:f.situation.value,...Object.fromEntries(['zoneGeo','regionResidence','villageOrigine'].map(k=>[k,f[k].value.trim()]).filter(([,v])=>v))}, inscription_version: 3,
        age_min: f.age_min.value, age_max: f.age_max.value, email: session.user.email, sans_reseau: sansReseau(), telephone: sansReseau() ? f.telephone.value : '',
        majeur: true, publication: true, identite_ok: Boolean(identite.length && f.identite_ok.checked), website: f.zz_site.value, anonyme_ok: f.anonyme_ok.checked, photo_partage: f.photo_partage.checked, interet_ref: f.interet_ref.value,
        medias: fichiers.map((x) => ({ role: x.role, type: typeDe(x.blob), size: x.blob.size })),
      }, session?.access_token);
      if (!envoi) envoi = { cle, res, faits: new Set() };
      $$('input,select,textarea',form).forEach(el=>{el.disabled=true;});
      await sauverCourt();
      for (const [i, up] of (res.uploads || []).entries()) {
        if (envoi.faits.has(i)) continue;
        say(st, `Envoi de tes fichiers (${i + 1}/${res.uploads.length})…`);
        let ok = false;
        for (let essai = 0; essai < 3 && !ok; essai++) {
          if (essai) { say(st, `Envoi de tes fichiers (${i + 1}/${res.uploads.length}), nouvel essai…`); await new Promise((r) => setTimeout(r, 1500 * essai)); }
          try {
            const r = await fetch(up.url, { method: 'PUT', headers: { apikey: PUBLIC_KEY, 'Content-Type': up.type, 'x-upsert': 'false' }, body: fichiers[i].blob });
            // 400/409 « existe déjà » : le fichier était arrivé lors d'un essai précédent.
            ok = r.ok || r.status === 409 || (r.status === 400 && /exist|duplicate/i.test(await r.text().catch(() => '')));
          } catch { ok = false; }
        }
        if (!ok) throw Object.assign(new Error('upload_failed'), { code: 'upload_failed' });
        envoi.faits.add(i);
        await sauverCourt();
      }
      const fin = res.annonce_id ? await api({ action: 'annonce_finaliser', annonce_id: res.annonce_id, token: res.token }) : {};
      envoi = null;
      window.lfbEvent?.('annonce_deposee');
      try { localStorage.removeItem(BROUILLON); } catch { /* */ }
      await brouillonLocal(scope,null).catch(()=>{});
      box.classList.add('inscription-resultat');
      box.innerHTML = resultatInscriptionHtml(fin, { prenom: f.prenom.value.trim(), session }) + (f.pays.value === "Algerie" ? "" : VIP_APRES_INSCRIPTION);
    } catch (err) {
      btn.disabled = false;
      if (err.data?.brouillon_id) { const ancien=scope;scope=err.data.brouillon_id;if(await sauverCourt())await brouillonLocal(ancien,null).catch(()=>{});else scope=ancien; }
      if (['confirmation_requise','envoi_impossible','compte_existe','brouillon_indisponible'].includes(err.code)) {
        f.inscription_password.value='';
        say(st,err.code==='confirmation_requise'?'Ouvre l’email TAYRI pour confirmer ton adresse, puis reviens ici : tes réponses sont gardées.':err.code==='compte_existe'?'Tu as déjà un compte. Connecte-toi pour reprendre ton inscription.':err.code==='brouillon_indisponible'?'Le compte a été créé, mais la sauvegarde en ligne n’a pas répondu. Ton brouillon reste sur cet appareil. Reçois un lien pour continuer.':'Le compte est créé, mais l’email n’a pas pu partir. Ton brouillon est gardé : redemande un lien dans un instant.',err.code!=='confirmation_requise');
        const lien=document.createElement('a');lien.className='btn btn-line';lien.href='/mon-espace/?retour=%2Frencontres%2F%23confier';lien.textContent='Me connecter / recevoir un lien';st.append(document.createElement('br'),lien);return;
      }
      say(st, ERR[err.code] || (err.code && !/^http_/.test(err.code) ? `L’envoi n’a pas abouti (${err.code}). Réessaie, ou écris à Lamia en lui donnant ce code.` : 'L’envoi n’a pas abouti : la connexion a coupé ou le serveur n’a pas répondu. Réessaie dans un instant ; si ça recommence, écris à Lamia.'), true);
    }
  });
}

const CHAMPS = ['villageOrigine', 'regionResidence', 'langue', 'situation', 'enfants', 'nbEnfants', 'ageEnfants', 'desirEnfants', 'niveauEtudeCategorie', 'niveauEtudeDetail', 'etudesPaysObtention', 'profession', 'tailleCm', 'religion', 'pratique', 'mobiliteGeographique', 'visionFinanciere', 'fumeur', 'sport', 'alcool', 'chemma', 'religionTexte', 'autresModeVie', 'zoneGeo', 'religionRecherche', 'pratiqueRecherche', 'etudesRecherche', 'rechercheFemmeHidjabiste', 'contactReseau', 'situationAdministrative', 'proprietaire', 'belleFamille', 'impressionEchange', 'tailleMinRechercheCm', 'fumeurRecherche', 'alcoolRecherche', 'sportRecherche', 'chemmaRecherche'];
const LISTES = ['origineTags', 'caracteristiques', 'origineRechercheTags', 'caracteristiquesRecherche', 'gestionEmotionnelle', 'rapportReseaux'];
const CASES = ['kabyleUniquement', 'accepteDivorce', 'accepteVeuf', 'accepteEnfants', 'acceptePlusieursEnfants'];
function lireMatching(form) {
  const f = form.elements, m = {};
  for (const n of CHAMPS) m[n] = f[n]?.value || '';
  for (const n of LISTES) m[n] = $$(`[name=${n}]:checked`, form).map((x) => x.value);
  for (const n of CASES) {
    if(f[n].tagName==='SELECT')m[n]=f[n].value?f[n].value==='oui':null;
    else m[n]=f[n].checked;
  }
  return m;
}

// Fenêtre d'engagement à la création du compte : l'inscription ne part que si les deux cases sont cochées.
function fenetreEngagement() {
  return new Promise((ok) => {
    document.querySelector('.annonce-fenetre-engagement')?.remove();
    const d = document.createElement('div');
    d.className = 'swipe-fenetre annonce-fenetre-engagement'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'engagement-titre');
    d.innerHTML = `<div class="swipe-fenetre-boite engagement-boite"><h2 id="engagement-titre">Avant de créer ton compte</h2>
      <p>TAYRI est réservée aux rencontres sérieuses entre adultes. Confirme ton engagement :</p>
      <label class="engagement-case"><input type="checkbox" data-eng="majeur"> <span>Je certifie avoir <strong>18 ans ou plus</strong>.</span></label>
      <label class="engagement-case"><input type="checkbox" data-eng="foi"> <span>Je m’inscris <strong>de bonne foi</strong> : mes informations et mes photos sont vraies, je cherche une rencontre sincère et je respecte les <a href="/conditions-utilisation/" target="_blank" rel="noopener">conditions d’utilisation</a>.</span></label>
      <p class="engagement-note">Un faux profil, une fausse déclaration d’âge ou un comportement interdit entraîne la suppression du compte.</p>
      <p class="po-actions"><button type="button" class="po-btn" data-eng-ok disabled>Je m’engage et je crée mon compte</button><button type="button" class="btn btn-line" data-eng-non>Annuler</button></p></div>`;
    document.body.appendChild(d);
    const cases = [...d.querySelectorAll('[data-eng]')], valider = d.querySelector('[data-eng-ok]');
    const fermer = (r) => { d.remove(); document.removeEventListener('keydown', echap); ok(r); };
    const echap = (e) => { if (e.key === 'Escape') fermer(false); };
    document.addEventListener('keydown', echap);
    cases.forEach((c) => c.addEventListener('change', () => { valider.disabled = !cases.every((x) => x.checked); }));
    valider.addEventListener('click', () => { window.lfbEvent?.('inscription_engagement'); fermer(true); });
    d.querySelector('[data-eng-non]').addEventListener('click', () => fermer(false));
    d.addEventListener('click', (e) => { if (e.target === d) fermer(false); });
    setTimeout(() => cases[0].focus(), 50);
  });
}
// Ce qui manque, dans une fenêtre claire (Lamia, 15 nov. 2026) : chaque champ à compléter, avec un bouton qui y mène
// et le surligne. Utilisé à la création et à la modification du profil.
function fenetreManques(manques, form, { titre = 'Il manque une information', allerA = null } = {}) {
  document.querySelector('.annonce-fenetre-manques')?.remove();
  $$('.is-manquant', form).forEach((x) => x.classList.remove('is-manquant'));
  manques.forEach((m) => (m.el?.closest('label') || m.el)?.classList.add('is-manquant'));
  const d = document.createElement('div');
  d.className = 'swipe-fenetre annonce-fenetre-manques'; d.setAttribute('role', 'alertdialog'); d.setAttribute('aria-modal', 'true');
  d.innerHTML = `<div class="swipe-fenetre-boite"><h2>${manques.length > 1 ? `Il manque ${manques.length} informations` : esc(titre)}</h2>
    <p>Complète ${manques.length > 1 ? 'ces champs' : 'ce champ'} pour enregistrer ton profil :</p>
    <ol class="manques-liste">${manques.map((m, k) => `<li><button type="button" class="manques-aller" data-aller="${k}"><span>${esc(m.texte)}</span><b>Compléter →</b></button></li>`).join('')}</ol>
    <p class="po-actions"><button type="button" class="po-btn" data-aller="0">Compléter maintenant</button></p></div>`;
  document.body.appendChild(d);
  d.addEventListener('click', (e) => {
    const b = e.target.closest('[data-aller]');
    if (!b && e.target !== d) return;
    d.remove();
    const el = manques[b ? Number(b.dataset.aller) : 0]?.el;
    if (!el) return;
    allerA?.(el);
    const cible = el.closest('label') || el;
    try { cible.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch { /* */ }
    cible.classList.add('is-manquant', 'is-vise'); setTimeout(() => cible.classList.remove('is-vise'), 2400);
    const champ = cible.matches('input,select,textarea') ? cible : cible.querySelector('input,select,textarea');
    setTimeout(() => champ?.focus({ preventScroll: true }), 450);
  });
}
// L'essentiel demandé à tous (religion, études, situation, âge recherché) : sans lui, le profil n'est pas proposé.
function manquesEssentiels(form) {
  const f = form.elements, out = [];
  const m = (texte, el) => out.push({ texte, el });
  if (!f.situation?.value) m('Ta situation (célibataire, divorcé·e…)', f.situation);
  if (!f.niveauEtudeCategorie?.value) m('Ton niveau d’études', f.niveauEtudeCategorie);
  if (!f.religion?.value) m('Ta religion (tu peux choisir « Je préfère ne pas dire »)', f.religion);
  const amin = Number.parseInt(f.age_min?.value, 10), amax = Number.parseInt(f.age_max?.value, 10);
  if (!(amin >= 18) || !(amax >= 18)) m('L’âge de la personne que tu cherches (de … à … ans)', f.age_min);
  else if (amin > amax) m('L’âge recherché : le premier âge doit être plus petit que le second', f.age_min);
  return out;
}

// « Mon espace » : le même formulaire, prérempli, pour modifier son profil.
function monterEdition(form, st, p, token) {
  const F = form.elements;
  for (const sel of ['[data-bloc-live]', '[data-etape-medias]', '.annonce-id', '[data-compte-email]', '[data-mdp]', '[data-consent-depot]', '[data-identite-accord]']) $$(sel, form).forEach((el) => { el.hidden = true; });
  const poser = (n, v) => { const el = F[n]; if (!el || v === undefined || v === null) return; el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
  poser('prenom', p.prenom); poser('ville', p.ville); poser('pays', p.pays); poser('profil', p.profil); poser('recherche', p.recherche);
  poser('age_min', p.age_min ?? ''); poser('age_max', p.age_max ?? '');
  const g = form.querySelector(`[name=genre][value="${p.genre}"]`); if (g) { g.checked = true; g.dispatchEvent(new Event('change', { bubbles: true })); }
  // Le genre reste modifiable : un mauvais clic à l'inscription (une femme inscrite « homme ») se corrige ici (Lamia, 15 nov. 2026).
  $('[data-age]', form).hidden = true; $('[data-naissance]', form).hidden = false;
  F.birth_date.value = p.birth_date || '';
  const m = p.matching || {};
  poser('niveauEtudeCategorie', m.niveauEtudeCategorie);
  for (const n of CHAMPS) if (n !== 'niveauEtudeCategorie') poser(n, m[n]);
  for (const n of LISTES) for (const v of m[n] || []) { const c = form.querySelector(`[name=${n}][value="${CSS.escape(v)}"]`); if (c) c.checked = true; }
  for (const n of CASES) {
    const ancien=F[n], choix=document.createElement('select');choix.name=n;
    choix.innerHTML='<option value="">Non renseigné</option><option value="oui">Oui</option><option value="non">Non</option>';
    choix.value=m[n]===true?'oui':m[n]===false?'non':'';
    ancien.replaceWith(choix);
    const label=choix.closest('label'),texte=label?.querySelector('span');if(texte)label.insertBefore(texte,choix);
  }
  F.anonyme_ok.checked = Boolean(p.anonyme_ok);
  if (p.sans_reseau) { F.sans_reseau.checked = true; F.telephone.value = p.telephone || ''; F.sans_reseau.dispatchEvent(new Event('change')); }
  F.photo_partage.checked = Boolean(p.photo_partage);
  const etapes = monterEtapes(form, { calculerManques: () => [], afficherManques: () => false, edition: true });
  const btn = $('.annonce-envoyer', form); btn.textContent = 'Enregistrer mes modifications';
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const manques = [];
    const m = (texte, el) => manques.push({ texte, el });
    if (!F.birth_date.value || F.birth_date.value > maxNaissance()) m('Ta date de naissance (18 ans ou plus)', F.birth_date);
    if (!form.querySelector('[name=origineTags]:checked')) m('Ton origine (kabyle, chaouie, touarègue, amazighe ou autre)', form.querySelector('[name=origineTags]')?.closest('.annonce-puces') || form.querySelector('#ton-origine'));
    manques.push(...manquesEssentiels(form));
    for (const [t, nom] of [[F.profil, 'Ta présentation'], [F.recherche, 'Qui tu cherches']]) {
      if (t.value.trim() && t.value.trim().length < 20) m(`${nom} : quelques phrases de plus (20 caractères au moins)`, t);
      else if (!texteCredible(t.value)) m(`${nom} : écris avec de vrais mots`, t);
    }
    if (F.sans_reseau.checked && !telephoneNormal(F.telephone.value)) m('Ton numéro de téléphone (avec l’indicatif si tu n’es pas en France)', F.telephone);
    if (manques.length) { say(st, `Il manque ${manques.length > 1 ? `${manques.length} informations` : 'une information'} : regarde les champs entourés.`, true); return fenetreManques(manques, form, { allerA: (el) => etapes?.allerA(el) }); }
    btn.disabled = true; say(st, 'Enregistrement…');
    try {
      await api({ action: 'annonce_modifier', genre: form.querySelector('[name=genre]:checked')?.value, prenom: F.prenom.value, birth_date: F.birth_date.value, ville: F.ville.value, pays: F.pays.value, profil: F.profil.value, recherche: F.recherche.value, age_min: F.age_min.value, age_max: F.age_max.value, anonyme_ok: F.anonyme_ok.checked, photo_partage: F.photo_partage.checked, sans_reseau: F.sans_reseau.checked, telephone: F.sans_reseau.checked ? F.telephone.value : '', matching: lireMatching(form) }, token);
      say(st, '✓ Ton profil est à jour. Lamia est prévenue.');
    } catch (err) {
      const champ = { missing_lieu: F.pays, telephone_invalide: F.telephone, invalid_birth_date: F.birth_date, mineur: F.birth_date, textes_courts: F.profil, textes_illisibles: F.profil }[err.code];
      say(st, ERR[err.code] || 'L’enregistrement n’a pas abouti. Réessaie dans un instant.', true);
      if (champ) fenetreManques([{ texte: ERR[err.code] || 'Ce champ est à corriger', el: champ }], form, { titre: 'Un champ est à corriger' });
    }
    btn.disabled = false;
  });
}

// « Ce profil m'intéresse » : si la personne a déjà un profil, la demande part directement.
async function interesse(ref) {
  const s = await sessionActive();
  if (s) {
    try {
      await api({ action: 'annonce_interet', ref }, s.access_token);
      montrerMessage(`C’est noté : Lamia sait que le profil n° ${ref} t’intéresse. Elle regarde si vous pouvez correspondre. Ton identité reste secrète : seul ton numéro de profil peut apparaître.`);
      window.lfbEvent?.('interet_profil');
      return;
    } catch (err) {
      if (err.code === 'en_match') return montrerMessage(ERR.en_match, true);
      if (err.code === 'limite_matchs') {
        const o = await matchsOuverts(s.access_token);
        if (o.length === 1) { montrerMessage(`Tu es déjà en match avec ${o[0].avec}. Ce match n’était pas assez bien pour toi ? Tu vas pouvoir dématcher, ou prendre une formule pour plusieurs matchs en même temps. ${SECURITE_APPLI}`, true); setTimeout(() => { location.href = `/mon-espace/#dematcher-${encodeURIComponent(o[0].id)}`; }, 4500); return; }
        return montrerMessage(ERR.limite_matchs, true);
      }
      if (err.code === 'sincerite_requise') return montrerMessage(ERR.sincerite_requise, true);
      if (err.code === 'hors_de_ses_criteres') return montrerMessage(ERR.hors_de_ses_criteres, true);
      if (err.code === 'quota_matchs') return montrerMessage(ERR.quota_matchs, true);
      if (err.code !== 'pas_de_profil') return montrerMessage('La demande n’a pas pu partir. Réessaie dans un instant.', true);
    }
  }
  ouvrirFormulaire(ref);
}
function montrerMessage(texte, erreurMsg = false) {
  let m = document.querySelector('[data-message-interet]');
  if (!m) { m = document.createElement('div'); m.className = 'annonce-flash'; m.setAttribute('data-message-interet', ''); m.setAttribute('role', 'status'); document.body.appendChild(m); }
  m.textContent = texte; m.classList.toggle('is-error', erreurMsg); m.hidden = false;
  clearTimeout(montrerMessage.t); montrerMessage.t = setTimeout(() => { m.hidden = true; }, 7000);
}

function carte(a) {
  const ages = a.age_min || a.age_max ? ` · ${a.age_min || 18} à ${a.age_max || 99} ans` : '';
  const tags = a.caracteristiques || [];
  const infos = [a.genre === 'femme' ? 'Une femme' : 'Un homme', `${a.age} ans`, lib(a.pays), a.situation && lib(a.situation), a.enfants === 'Oui' ? 'avec enfant(s)' : a.enfants === 'Non' ? 'sans enfant' : '', a.etudes && `études : ${lib(a.etudes).toLowerCase()}`].filter(Boolean);
  return `<article class="annonce-carte annonce-anonyme ${a.genre === 'homme' ? 'est-homme' : a.genre === 'femme' ? 'est-femme' : ''}">
    <div class="annonce-sceau" aria-hidden="true"><img src="/images/outil/${a.genre === 'femme' ? 'avatar-femme' : 'avatar-homme'}.webp" alt="" width="80" height="80"></div>
    <div class="annonce-texte">
      <p class="annonce-ref${a.piece_identite ? ' is-piece' : ''}">Profil n° ${a.ref} · ${a.piece_identite ? 'Identité vérifiée' : a.examine === true ? 'Profil examiné par Lamia' : a.attente_validation ? 'Annonce présentée en live par Lamia' : a.outil && !a.confirme ? 'En attente de confirmation' : 'Profil de rencontre'}</p>
      ${badgesProfil(a)}
      <h3>${esc(infos.slice(0, 2).join(', '))}</h3>
      <p class="annonce-lieu"><svg class="ico" aria-hidden="true"><use href="/icones.svg#lieu"/></svg>${esc([a.ville, ...infos.slice(2)].filter(Boolean).join(' · '))}</p>
      ${origineLisible(a.origine) ? `<p class="annonce-origine">Origine : <b>${esc(origineLisible(a.origine))}</b></p>` : ''}
      ${a.village ? `<p class="annonce-lieu"><svg class="ico" aria-hidden="true"><use href="/icones.svg#maison"/></svg> Originaire de ${esc(a.village)}</p>` : ''}
      ${[metierEtReligion(a).metier, metierEtReligion(a).religion].filter(Boolean).length ? `<p class="annonce-lieu annonce-metier">${esc([metierEtReligion(a).metier, metierEtReligion(a).religion].filter(Boolean).join(' · '))}</p>` : ''}
      ${secteurLisible(a.secteur) ? `<p class="annonce-lieu annonce-secteur"><svg class="ico" aria-hidden="true"><use href="/icones.svg#boussole"/></svg> Cherche en : <b>${esc(secteurLisible(a.secteur))}</b></p>` : ''}
      ${tags.length ? `<p class="annonce-tags">${tags.map((t) => `<span>${esc(lib(t))}</span>`).join('')}</p>` : ''}
      <h4>Qui je suis</h4><p data-membre>${esc(a.profil)}</p>
      <h4>Qui je cherche${ages}</h4><p data-membre>${esc(a.recherche)}</p>
      ${foiEtVie(a)}
      <button type="button" class="btn btn-ink" data-interet="${a.ref}"><svg class="ico" aria-hidden="true"><use href="/icones.svg#coeur"/></svg> Ce profil m’intéresse</button><span class="profil-moderer"><button type="button" class="link-button" data-liste-bloquer="${a.ref}"><svg class="ico" aria-hidden="true"><use href="/icones.svg#flag"/></svg> Bloquer et signaler</button></span>
    </div>
  </article>`;
}

export { monterEdition };
export async function monterListe(box) {
  if (!box) return;
  try {
    const { annonces } = await api({ action: 'annonces_publiques' });
    if (!annonces.length) { box.innerHTML = '<p class="annonce-vide">Les premiers profils anonymes arrivent très bientôt. Et si le premier, c’était le tien ?</p>'; return; }
    // Deux catégories séparées, comme dans l'outil : les femmes, les hommes.
    const groupes = { femme: annonces.filter((a) => a.genre === 'femme'), homme: annonces.filter((a) => a.genre === 'homme') };
    const onglets = document.createElement('div');
    onglets.className = 'annonce-onglets'; onglets.setAttribute('role', 'tablist'); onglets.setAttribute('aria-label', 'Catégories de profils');
    onglets.innerHTML = [['femme', 'Les femmes'], ['homme', 'Les hommes']].map(([g, t]) => `<button type="button" role="tab" data-genre="${g}">${t} <b>${groupes[g].length}</b></button>`).join('');
    box.before(onglets);
    // 20 profils par page.
    const limite = Number(box.dataset.limite) || 0;
    const PAR_PAGE = limite || 20;
    const pages = document.createElement('nav');
    pages.className = 'annonce-pages'; pages.setAttribute('aria-label', 'Pages de profils');
    box.after(pages);
    let genre = 'femme';
    const montrer = (g, page = 1, defiler = false) => {
      genre = g;
      onglets.querySelectorAll('[data-genre]').forEach((x) => x.setAttribute('aria-selected', String(x.dataset.genre === g)));
      const liste = groupes[g], n = Math.ceil(liste.length / PAR_PAGE);
      box.innerHTML = liste.length ? liste.slice((page - 1) * PAR_PAGE, page * PAR_PAGE).map(carte).join('') : `<p class="annonce-vide">Pas encore de profil dans cette catégorie. Et si le premier, c’était le tien ?</p>`;
      pages.innerHTML = n > 1 && !limite ? [
        `<button type="button" data-page="${page - 1}" ${page === 1 ? 'disabled' : ''} aria-label="Page précédente">‹</button>`,
        ...Array.from({ length: n }, (_, i) => `<button type="button" data-page="${i + 1}" ${i + 1 === page ? 'aria-current="page"' : ''}>${i + 1}</button>`),
        `<button type="button" data-page="${page + 1}" ${page === n ? 'disabled' : ''} aria-label="Page suivante">›</button>`,
      ].join('') : '';
      if (defiler) onglets.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    pages.addEventListener('click', (e) => { const x = e.target.closest('[data-page]'); if (x && !x.disabled) montrer(genre, Number(x.dataset.page), true); });
    onglets.addEventListener('click', (e) => { const x = e.target.closest('[data-genre]'); if (x) montrer(x.dataset.genre); });
    montrer(groupes.femme.length || !groupes.homme.length ? 'femme' : 'homme');
    // Membre connecté : on ouvre sur l'autre genre (une femme voit d'abord les hommes, et inversement).
    let memo = null; try { memo = localStorage.getItem('lfb_mon_genre'); } catch { /* */ }
    const ouvrirAutre = (g) => { const autre = g === 'femme' ? 'homme' : g === 'homme' ? 'femme' : ''; if (autre && groupes[autre].length) montrer(autre); };
    if (memo) ouvrirAutre(memo);
    sessionActive().then(async (s) => {
      if (!s) return;
      const r = await api({ action: 'mon_genre' }, s.access_token).catch(() => null);
      if (r?.genre) { try { localStorage.setItem('lfb_mon_genre', r.genre); } catch { /* */ } if (r.genre !== memo) ouvrirAutre(r.genre); }
    });
  } catch { box.innerHTML = '<p class="annonce-vide">Les annonces n’ont pas pu s’afficher. Recharge la page dans un instant.</p>'; }
}

// Lien « Retirer mon annonce » reçu par email.
export async function retraitDepuisLien() {
  const v = new URLSearchParams(location.search).get('retirer');
  if (!v) return;
  const [id, token] = v.split('.');
  const zone = document.querySelector('[data-annonce-retrait]');
  if (!zone) return;
  zone.hidden = false;
  zone.innerHTML = '<p>Tu veux retirer ton profil ? Tes textes, tes photos et ta vidéo seront effacés.</p><p><button type="button" class="btn btn-ink" data-retirer-ok>Oui, retirer mon profil</button></p><p class="form-status" data-retrait-statut></p>';
  zone.querySelector('[data-retirer-ok]').addEventListener('click', async () => {
    try { await api({ action: 'annonce_retirer', annonce_id: id, token }); zone.innerHTML = '<p>C’est fait : ton profil est retiré et tes photos sont effacées. Lamia te souhaite le meilleur</p>'; }
    catch { say(zone.querySelector('[data-retrait-statut]'), 'Ce lien ne fonctionne pas. Écris à Lamia dans les Confidences, elle retirera ton annonce.', true); }
  });
}

// Montage automatique sur les pages qui ont les emplacements (Patio).
retraitDepuisLien();
// Un membre qui a déjà son profil ne doit pas remplir le formulaire pour rien (il était refusé à la fin).
async function aDejaUnProfil() {
  const s = await sessionActive();
  if (!s) return false;
  try { return Boolean((await api({ action: 'annonce_mon_profil', discret: true }, s.access_token)).profil); } catch { return false; }
}
async function ouvrirFormulaire(ref) {
  const box = document.querySelector('[data-annonce-box]');
  if (!box) return;
  if (!ref && !box.dataset.monte && await aDejaUnProfil()) {
    box.innerHTML = '<div class="annonce-deja"><h3>Tu as déjà ton profil</h3><p>Pas besoin d’en créer un autre. Modifie-le dans ton espace, ou continue à swiper.</p><p class="po-actions"><a class="po-btn" href="/mon-espace/#mon-profil">Modifier mon profil</a><a class="po-btn-verre" href="/rencontres/swipe/">Swiper</a></p></div>';
    box.hidden = false;
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  if (ref) { box.dataset.interet = ref; window.lfbEvent?.('interet_profil'); }
  if (!box.dataset.monte || ref) { monterFormulaire(box); box.dataset.monte = '1'; }
  box.hidden = false;
  document.querySelector('.patio-etapes')?.setAttribute('hidden', '');
  document.querySelectorAll('[data-annonce-ouvrir]').forEach((b) => b.setAttribute('aria-expanded', 'true'));
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
document.querySelectorAll('[data-annonce-ouvrir]').forEach((b) => b.addEventListener('click', () => ouvrirFormulaire()));
document.addEventListener('click', (e) => { const b = e.target.closest('[data-interet]'); /* la boîte du formulaire porte aussi data-interet : un clic dedans ne doit pas le recharger */ if (b && !b.matches('[data-annonce-box]')) interesse(b.dataset.interet); });
// Bloquer ou signaler un profil depuis la liste (il faut être connecté).
document.addEventListener('click', async (e) => {
  const bouton = e.target.closest('[data-liste-bloquer]');
  if (!bouton) return;
  const s = await sessionActive();
  if (!s) return alert('Connecte-toi pour bloquer et signaler un profil.');
  const ref = bouton.dataset.listeBloquer;
  const { demanderSignalement } = await import('/assets/signaler.js');
  const sig = await demanderSignalement(`Profil n° ${ref}`, 'Vous ne vous verrez plus et Lamia est prévenue.');
  if (!sig) return;
  try {
    await api({ action: 'annonce_bloquer_signaler', ref, ...sig }, s.access_token);
    bouton.closest('.annonce-carte')?.remove();
    alert('C’est fait. Lamia est prévenue.');
  } catch { alert('Ça n’a pas abouti. Réessaie dans un instant.'); }
});
const liste = document.querySelector('[data-annonces-liste]');
if (liste) monterListe(liste);
// « Créer mon profil » (bouton du haut, liens #confier) : le formulaire s'ouvre directement.
const viaAncre = async () => {
  const box = document.querySelector('[data-annonce-box]');
  if (location.hash !== '#confier' || !box) return;
  const voulu = new URLSearchParams(location.search).get('interet'); // « Dire Oui » depuis l'accueil
  if (!/^[1-9]\d{0,9}$/.test(voulu || '')) return ouvrirFormulaire();
  // Ce module peut être chargé deux fois (avec et sans version) : ne monter le formulaire qu'une fois par profil voulu.
  if (box.dataset.interetOuvert === voulu) return;
  box.dataset.interetOuvert = voulu;
  if (await aDejaUnProfil()) return location.replace(`/rencontres/swipe/?profil=${voulu}`);
  ouvrirFormulaire(voulu);
};
viaAncre();
addEventListener('hashchange', viaAncre);


// ---------------------------------------------------------------- formulaire en étapes (création de profil)
const BROUILLON = 'lfb-brouillon-profil';
function monterEtapes(form, { calculerManques, afficherManques, edition = false, court = false, sauvegarder = null }) {
  // La fin du formulaire (accords + bouton d'envoi) devient la dernière étape.
  const enfants = [...form.children];
  const derniere = enfants.filter((x) => x.classList.contains('annonce-etape')).pop();
  if (!derniere) return null;
  const fin = court ? derniere : document.createElement('div');
  if (!court) {
  fin.className = 'annonce-etape annonce-etape-fin';
  fin.innerHTML = '<h3><span>✓</span> Tes accords, et c’est parti</h3>';
  enfants.slice(enfants.indexOf(derniere) + 1).forEach((x) => { if (!x.matches('[data-interet-info]')) fin.append(x); });
  form.append(fin);
  }
  const toutes = () => $$(':scope > .annonce-etape', form).filter((x) => !x.hidden);
  const progres = document.createElement('div');
  progres.className = 'annonce-progres';
  progres.innerHTML = '<div class="annonce-progres-barre"><span></span></div><p></p>';
  form.prepend(progres);
  const nav = document.createElement('div');
  nav.className = 'annonce-nav';
  nav.innerHTML = '<button type="button" class="btn btn-line" data-etape-prec>← Précédent</button><button type="button" class="btn btn-ink" data-etape-suiv>Suivant →</button>';
  form.append(nav);
  // Menu des cartes (Lamia, 26 nov. 2026) : en modification, on saute directement à la carte voulue.
  const menu = document.createElement('div');
  menu.className = 'annonce-menu';
  if (edition) {
    toutes().forEach((x, k) => { if (x.classList.contains('annonce-etape-fin')) return; const b = document.createElement('button'); b.type = 'button'; b.dataset.menuCarte = String(k); b.style.setProperty('--cc', x.style.getPropertyValue('--cc') || '#2F2B3D'); b.textContent = x.querySelector(':scope > h3')?.textContent.replace(/^\s*\S+\s/, '') || `Carte ${k + 1}`; b.addEventListener('click', () => montrer(k)); menu.append(b); });
    progres.after(menu);
  }
  let i = 0;
  const montrer = (n, defiler = true) => {
    const l = toutes(); i = Math.max(0, Math.min(n, l.length - 1));
    l.forEach((x, k) => x.classList.toggle('etape-off', k !== i));
    l.forEach((x, k) => { const n = x.querySelector(':scope > h3 > span'); if (n && !x.classList.contains('annonce-etape-fin')) n.textContent = String(k + 1); });
    $('span', progres).style.width = `${Math.round(((i + 1) / l.length) * 100)}%`;
    $('p', progres).textContent = `Étape ${i + 1} sur ${l.length}`;
    $('[data-etape-prec]', nav).hidden = i === 0;
    $('[data-etape-suiv]', nav).hidden = i === l.length - 1;
    if (!edition && !court) sauver();
    if (court && defiler) { sauvegarder?.(); window.lfbEvent?.(`inscription_etape_${i+1}`); }
    $$('[data-menu-carte]', menu).forEach((x, k) => { x.classList.toggle('annonce-menu-on', k === i); x.setAttribute('aria-current', k === i ? 'step' : 'false'); });
    if (defiler) try { progres.scrollIntoView({ behavior: 'smooth', block: 'start' }); toutes()[i].querySelector('h3')?.focus({preventScroll:true}); } catch { /* */ }
  };
  $('[data-etape-prec]', nav).addEventListener('click', () => montrer(i - 1));
  $('[data-etape-suiv]', nav).addEventListener('click', () => {
    const cur = toutes()[i];
    const m = calculerManques().filter((x) => x.el && cur.contains(x.el));
    if (afficherManques(m, cur)) return;
    montrer(i + 1);
  });
  // Brouillon : tout ce qui est écrit est gardé sur ce téléphone (sauf les fichiers), pour reprendre plus tard.
  const sauver = () => {
    try {
      const v = { _etape: i, _savedAt: Date.now() };
      for (const el of form.elements) {
        if (!champBrouillon(el)) continue;
        if (el.type === 'checkbox') { if (el.checked) (v[el.name] ||= []).push(el.value); }
        else if (el.type === 'radio') { if (el.checked) v[el.name] = el.value; }
        else if (el.value) v[el.name] = el.value;
      }
      localStorage.setItem(BROUILLON, JSON.stringify(v));
    } catch { /* stockage indisponible */ }
  };
  let brouillon = null;
  if (!edition && !court) try { brouillon = JSON.parse(localStorage.getItem(BROUILLON) || 'null'); } catch { /* */ }
  if (brouillon) {
    const remplir = () => {
      for (const el of form.elements) {
        if (!champBrouillon(el) || !(el.name in brouillon)) continue;
        const val = brouillon[el.name];
        if (el.type === 'checkbox') el.checked = Array.isArray(val) && val.includes(el.value);
        else if (el.type === 'radio') el.checked = el.value === val;
        else el.value = val;
      }
    };
    remplir();
    for (const n of ['live', 'genre', 'enfants', 'niveauEtudeCategorie', 'sans_reseau']) form.querySelector(`[name=${n}]:checked, select[name=${n}], [name=${n}][type=checkbox]`)?.dispatchEvent(new Event('change', { bubbles: true }));
    remplir(); // les listes qui dépendent d'une autre réponse (diplôme, vision du couple) sont remplies maintenant
    const note = document.createElement('p');
    note.className = 'annonce-aide annonce-reprise';
    note.innerHTML = 'On a gardé ce que tu avais commencé. <button type="button" class="link-button">Tout effacer</button>';
    $('button', note).addEventListener('click', () => { try { localStorage.removeItem(BROUILLON); } catch { /* */ } location.reload(); });
    progres.after(note);
  }
  if (!edition && !court) { form.addEventListener('input', sauver); form.addEventListener('change', sauver); }
  montrer(brouillon?._etape || 0, false);
  return {
    index: () => i,
    montrer,
    courante: () => toutes()[i],
    allerA: (el) => { const k = toutes().findIndex((x) => x.contains(el)); if (k >= 0 && k !== i) montrer(k, false); },
  };
}

// Dire pourquoi les photos n'arrivent pas (23 nov. 2026, Lamia) : jamais un message vague, toujours la cause et quoi faire.
const PHOTOS_OK = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const nomFormat = (f) => (String(f.name || '').split('.').pop() || typeDe(f)).toUpperCase().slice(0, 5);
export function problemePhoto(f) {
  const t = typeDe(f);
  if (t.startsWith('video/')) return 'Les vidéos ne sont pas acceptées : choisis des photos de toi.';
  if (!PHOTOS_OK.includes(t)) return `Le format ${nomFormat(f)} n’est pas accepté. Choisis une photo JPG, PNG ou HEIC (une capture d’écran ou une photo prise avec ton téléphone convient).`;
  if (f.size > 12 * 1024 * 1024) return `Cette photo pèse ${Math.round(f.size / 1048576)} Mo : le maximum est 12 Mo. Choisis-en une plus légère ou prends-la à nouveau.`;
  if (!(f.size > 0)) return 'Ce fichier est vide. Choisis une autre photo.';
  return '';
}
export function raisonEchecPhotos(e) {
  const c = e?.code || (e instanceof TypeError ? 'upload_reseau' : /^http_5/.test(e?.message || '') ? 'upload_serveur' : /^http_401$/.test(e?.message || '') ? 'login_required' : '');
  const m = {
    login_required: 'Ta session a expiré. Reconnecte-toi, puis ajoute à nouveau tes photos.',
    pas_de_profil: 'Ton profil n’est pas encore créé : termine-le d’abord, puis ajoute tes photos.',
    profil_inactif: 'Ton profil est retiré ou bloqué : écris à Lamia pour comprendre.',
    medias_trop: 'Il faut 2 photos exactement, pas plus.',
    rate_limited: 'Trop d’essais d’un coup. Attends quelques minutes puis réessaie.',
    trop_de_demandes: 'Trop d’essais d’un coup. Attends quelques minutes puis réessaie.',
    upload_status_413: 'Une photo est trop lourde pour être envoyée. Choisis-en une plus légère.',
    upload_status_401: 'Ta connexion a expiré pendant l’envoi. Recharge la page, reconnecte-toi, puis réessaie.',
    upload_status_403: 'Ta connexion a expiré pendant l’envoi. Recharge la page, reconnecte-toi, puis réessaie.',
    upload_status_415: 'Ce format de photo n’est pas accepté. Choisis une photo JPG, PNG ou HEIC.',
    upload_reseau: 'Ta connexion internet a coupé pendant l’envoi. Vérifie le Wi-Fi ou la 4G/5G, puis appuie sur « Envoyer » : rien n’est perdu.',
    upload_serveur: 'Notre serveur n’a pas pu recevoir la photo pour le moment. Réessaie dans quelques minutes : ce n’est pas ta faute.',
    upload_incomplet: 'Les photos ne sont pas toutes arrivées. Appuie à nouveau sur « Envoyer » : on reprend là où ça s’est arrêté.',
    photo_obsolete: 'Cette photo a déjà changé. Recharge ton espace avant de la remplacer à nouveau.',
    photo_invalide: 'Ce remplacement n’est plus disponible. Choisis à nouveau ta photo puis réessaie.',
    upload_failed: 'La nouvelle photo n’est pas encore arrivée. Réessaie : ta photo actuelle est conservée.',
  }[c] || ERR[c];
  if (m) return m;
  return `L’envoi n’a pas abouti${c ? ` (code : ${c})` : ''}. Réessaie ; si ça recommence, écris-moi ce code et ta marque de téléphone, je regarde tout de suite.`;
}
// Le modèle du téléphone, pour que Lamia comprenne. Chrome Android le donne ; sinon, on garde le texte du navigateur.
async function infosAppareil() {
  let modele = '';
  try { const h = await navigator.userAgentData?.getHighEntropyValues?.(['model', 'platformVersion']); modele = [h?.model, h?.platformVersion && `Android ${h.platformVersion}`].filter(Boolean).join(' · '); } catch { /* */ }
  const ua = navigator.userAgent || '';
  return { appareil: modele || (ua.match(/\(([^)]+)\)/)?.[1] || ''), navigateur: ua.slice(0, 160), ecran: `${screen.width}x${screen.height}` };
}
// Prévenir Lamia toute seule : elle voit la cause et le téléphone, la personne n'a rien à écrire.
async function prevenirLamiaPhotos(e, choix, token) {
  try { await api({ action: 'annonce_probleme_photos', code: e?.code || e?.message || '', etape: 'envoi', fichiers: choix.map((f) => ({ type: typeDe(f), size: f.size })), ...(await infosAppareil()) }, token); return true; }
  catch { return false; }
}
// Un PUT de photo : on garde la vraie cause de l'échec.
async function envoyerFichierPhoto(up, blob) {
  let r;
  try { r = await fetch(up.url, { method: 'PUT', headers: { apikey: PUBLIC_KEY, 'Content-Type': up.type, 'x-upsert': 'false' }, body: blob }); }
  catch { throw Object.assign(new Error('upload_reseau'), { code: 'upload_reseau' }); }
  if (r.ok || r.status === 409) return;
  const code = r.status >= 500 ? 'upload_serveur' : `upload_status_${r.status}`;
  throw Object.assign(new Error(code), { code });
}
// Ajouter ses photos (espace membre, fiche du live) : 2 photos de soi. Elles restent privées.
// Le jeton peut être une fonction : si la connexion se renouvelle pendant que la galerie est ouverte, l'envoi prend le nouveau.
const jetonActuel = async (token) => (typeof token === 'function' ? token() : token);
export async function monterAjoutMedias(box, { token: source, deja = 0, remplacement = false, apres = () => {} }) {
  const manque = Math.max(1, 2 - deja);
  box.innerHTML = `<label class="annonce-depot">＋ ${remplacement ? (deja ? 'Choisir la photo de remplacement' : 'Choisir une ou deux photos de remplacement') : deja ? 'Ajouter ma 2e photo' : 'Choisir une ou deux photos'}<input type="file" accept="image/*" multiple data-ajout-medias></label>
    <ul class="annonce-apercu" data-ajout-liste></ul>
    <button type="button" class="po-btn" data-ajout-envoyer disabled>Envoyer</button>
    <p class="form-status" role="status" data-ajout-statut></p>`;
  const st = $('[data-ajout-statut]', box), bouton = $('[data-ajout-envoyer]', box);
  let choix = [], enCours = false;
  const bloquer = (oui) => { enCours = oui; box.querySelectorAll('button,input').forEach((el) => { el.disabled = oui; }); };
  const pret = () => choix.length > 0;
  const maj = () => { apercu($('[data-ajout-liste]', box), choix, (i) => { choix.splice(i, 1); maj(); }); bouton.disabled = !pret(); };
  $('[data-ajout-medias]', box).addEventListener('change', async (e) => {
    if (enCours) return;
    const l = [...e.target.files]; e.target.value = '';
    if (!l.length) return;
    bloquer(true); say(st, 'Préparation…');
    try {
      const nouveaux = await copier(l, 1600);
      const refus = nouveaux.map((f) => problemePhoto(f)).filter(Boolean);
      const bonnes = nouveaux.filter((f) => !problemePhoto(f));
      choix = [...choix, ...bonnes].slice(-manque);
      say(st, refus[0] || '', Boolean(refus.length));
    } catch { say(st, 'Ce fichier ne peut pas être lu par ton téléphone (il est peut-être abîmé ou pas encore téléchargé). Choisis-en un autre, ou refais la photo.', true); }
    finally { bloquer(false); maj(); }
  });
  bouton.addEventListener('click', async () => {
    if (enCours || !pret()) return;
    bloquer(true); say(st, 'Envoi en cours…');
    let token;
    try {
      token = await jetonActuel(source);
      const r = await api({ action: 'annonce_ajouter_medias', medias: choix.map((f) => ({ role: 'media', type: typeDe(f), size: f.size })) }, token);
      for (const [i, up] of (r.uploads || []).entries()) {
        await envoyerFichierPhoto(up, choix[i]);
      }
      const v = await api({ action: 'annonce_medias_verifier' }, token);
      if (v.photos < Math.min(2, deja + choix.length)) throw Object.assign(new Error('upload_incomplet'), { code: 'upload_incomplet' });
      say(st, v.photos < 2 ? '✓ Ta première photo est reçue. Tu peux maintenant ajouter la seconde.' : '✓ Tes photos sont enregistrées.');
      await apres(v);
    } catch (e) {
      const etat = await api({ action: 'annonce_medias_verifier' }, token).catch(() => null);
      say(st, raisonEchecPhotos(e), true); bouton.disabled = !pret();
      if (await prevenirLamiaPhotos(e, choix, token)) say(st, `${raisonEchecPhotos(e)} Lamia a été prévenue automatiquement, avec le modèle de ton téléphone.`, true);
      if (etat && etat.photos > deja) await apres({ ...etat, erreur: etat.photos >= 2 ? '' : 'Une photo est reçue. Choisis à nouveau la photo manquante pour terminer l’envoi.' });
    } finally { bloquer(false); bouton.disabled = !pret(); }
  });
}

export async function monterRemplacementPhoto(box, { token: source, photoId, apres = () => {}, annuler = () => {} }) {
  box.dataset.envoi = 'non';
  box.innerHTML = `<h3>Remplacer cette photo</h3><p>Choisis une nouvelle photo de toi, visage visible. Ta photo actuelle reste en place pendant l’envoi.</p><label class="annonce-depot">＋ Choisir la nouvelle photo<input type="file" accept="image/*" data-remplacement-fichier></label><ul class="annonce-apercu" data-remplacement-apercu></ul><button class="btn btn-ink" type="button" data-remplacement-envoyer disabled>Enregistrer la nouvelle photo</button><button class="link-button" type="button" data-remplacement-annuler>Annuler</button><p class="form-status" role="status" aria-live="polite" data-remplacement-statut></p>`;
  const input = $('[data-remplacement-fichier]', box), bouton = $('[data-remplacement-envoyer]', box), retour = $('[data-remplacement-annuler]', box), st = $('[data-remplacement-statut]', box);
  let photo = null, envoi = null;
  const maj = () => { apercu($('[data-remplacement-apercu]', box), photo ? [photo] : [], () => { photo = null; envoi = null; maj(); }); bouton.disabled = !photo; };
  input.addEventListener('change', async () => {
    const fichier = input.files[0]; input.value = ''; if (!fichier) return;
    box.dataset.envoi = 'oui'; box.querySelectorAll('button,input').forEach(el => { el.disabled = true; }); say(st, 'Préparation de ta photo…');
    try { const [copie] = await copier([fichier], 1600), refus = problemePhoto(copie); if (refus) { say(st, refus, true); return; } photo = copie; envoi = null; say(st, 'Ta nouvelle photo est prête. Tu peux l’enregistrer.'); }
    catch { say(st, 'Ce fichier ne peut pas être lu par ton téléphone. Choisis-en un autre, ou refais la photo.', true); }
    finally { box.dataset.envoi = 'non'; box.querySelectorAll('button,input').forEach(el => { el.disabled = false; }); maj(); }
  });
  retour.addEventListener('click', () => { box.innerHTML = ''; annuler(); });
  bouton.addEventListener('click', async () => {
    if (!photo || box.dataset.envoi === 'oui') return;
    box.dataset.envoi = 'oui'; box.querySelectorAll('button,input').forEach(el => { el.disabled = true; }); say(st, 'Envoi de la nouvelle photo…');
    let token;
    try {
      token = await jetonActuel(source);
      if (!envoi) envoi = { ...await api({ action: 'annonce_remplacer_photo', photo_id: photoId, type: typeDe(photo), size: photo.size }, token), envoye: false };
      if (!envoi.envoye) { await envoyerFichierPhoto(envoi.upload, photo); envoi.envoye = true; }
      const resultat = await api({ action: 'annonce_remplacer_photo_finir', remplacement: envoi.remplacement }, token);
      say(st, '✓ Ta photo a été remplacée.'); await apres(resultat);
    } catch (e) {
      if (e.code === 'photo_invalide') envoi = null;
      say(st, raisonEchecPhotos(e), true); await prevenirLamiaPhotos(e, [photo], token);
    } finally { box.dataset.envoi = 'non'; box.querySelectorAll('button,input').forEach(el => { el.disabled = false; }); bouton.disabled = !photo; }
  });
  input.focus();
}

// Parcours guidé du lien de fiche (confirmer → email → photos → mot de passe, Lamia 1er déc. 2026) :
// les photos sont choisies avant la création du compte, puis envoyées dès que le compte existe.
export async function preparerPhotos(liste) {
  const nouveaux = await copier([...liste], 1600);
  return { bonnes: nouveaux.filter((f) => !problemePhoto(f)), refus: nouveaux.map((f) => problemePhoto(f)).filter(Boolean) };
}
export const apercuPhotos = (ul, fichiers, retirer) => apercu(ul, fichiers, retirer);
export async function envoyerPhotosCompte(choix, token, options = {}) {
  const fiche = options.n && options.t ? { n: options.n, t: options.t, birth_date: options.birth_date } : {};
  const sessionActive = async () => {
    if (typeof options.verifierSession !== 'function') return token;
    const session = await options.verifierSession();
    return session?.access_token || token;
  };
  let jeton = await sessionActive();
  const r = await api({ action: 'annonce_ajouter_medias', ...fiche, medias: choix.map((f) => ({ role: 'media', type: typeDe(f), size: f.size })) }, jeton);
  await sessionActive();
  for (const [i, up] of (r.uploads || []).entries()) {
    await sessionActive();
    await envoyerFichierPhoto(up, choix[i]);
    await sessionActive();
  }
  jeton = await sessionActive();
  const v = await api({ action: 'annonce_medias_verifier', ...fiche }, jeton);
  await sessionActive();
  if (!v.medias_ok) throw Object.assign(new Error('upload_incomplet'), { code: 'upload_incomplet' });
  return true;
}
