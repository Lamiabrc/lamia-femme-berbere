import {liensResultats,chercherReseau,effacerRechercheReseau} from '/recherche-reseaux.js';
import { O, lib } from '/assets/matching-options.mjs';
import { champsCreation, lireCreation } from '/completer-profil.js';
import {pseudoDepuisTikTok,urlDepuisTikTok} from '/assets/liens-tiktok.mjs';
import { etapesFiche } from '/fiches-etapes.js';
import { creerCreationProfilCompte, comparerIdentitePreparee } from '/creation-profil-compte.mjs';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (x) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
// La confirmation historique porte sur les informations, jamais sur les photos.
export function etatFicheAdmin(f = {}) {
  const infosConfirmees = typeof f.infos_confirmees === 'boolean' ? f.infos_confirmees : f.confirmation === 'confirmee' || f.confirmee === true || Boolean(f.confirme_at);
  const infos = infosConfirmees ? 'Informations confirmées' : 'Informations à confirmer';
  const p = f.photos, nombre = Number.isInteger(p?.nombre) && p.nombre >= 0 ? p.nombre : null;
  const requises = Number.isInteger(p?.requises) && p.requises > 0 ? p.requises : 2;
  let libelle, photos;
  if (!p) {
    libelle = `${infos} · photos à vérifier`;
    photos = 'Les photos n’ont pas encore été vérifiées. Actualise la fiche.';
  } else if (p.etat === 'reception_a_verifier') {
    libelle = 'Réception des photos à vérifier';
    photos = 'La réception des photos n’a pas encore été vérifiée. Actualise la fiche.';
  } else if (p.etat === 'indisponibles' || nombre === null) {
    libelle = 'À vérifier · photos indisponibles';
    photos = 'Le nombre de photos n’a pas pu être vérifié. Réessaie avec Actualiser.';
  } else {
    photos = nombre === 0 ? 'Aucune photo reçue sur le site.' : `${nombre} photo${nombre > 1 ? 's' : ''} reçue${nombre > 1 ? 's' : ''} sur le site.`;
    if (p.etat === 'a_remplacer') libelle = 'À compléter · photos à remplacer';
    else if (nombre < requises) { const manque = requises - nombre; libelle = `À compléter · ${manque} photo${manque > 1 ? 's' : ''} manquante${manque > 1 ? 's' : ''}`; }
    else if (p.etat === 'a_verifier') libelle = 'Photos à valider';
    else if (p.etat !== 'validees') libelle = 'À vérifier · état des photos à actualiser';
    else if (f.profil_valide === true) libelle = 'Profil validé';
    else if ((f.a_completer || []).includes('compte')) libelle = 'À compléter · compte à créer';
    else if (!infosConfirmees) libelle = 'Informations à confirmer';
    else libelle = 'Profil à vérifier';
  }
  const retiree = f.retiree || f.confirmation === 'retiree';
  if (retiree) libelle = 'Retirée';
  return { libelle, infos, photos, classe: retiree ? 'retiree' : libelle === 'Profil validé' ? 'confirmee' : 'en_attente' };
}
const ERREURS = { forbidden: 'Connecte-toi avec ton compte administratrice.', genre_requis: 'Choisis femme ou homme.', age_invalide: 'Indique un âge entre 18 et 99 ans.', ages_recherches: 'Vérifie les âges recherchés : de 18 à 99 ans, du plus petit au plus grand.', annonce_incomplete: 'Complète le pays et les deux textes de l’annonce.', requete_deja_utilisee: 'Cette tentative a déjà créé une fiche avec un autre texte. Actualise la liste pour la retrouver.', not_found: 'Aucune fiche avec ce numéro.', not_configured: 'L’environnement de test n’est pas encore configuré.' };

export function monterFichesAdmin({ appel, creation = null }) {
  const panel = document.querySelector('[data-panel="creer-profil"]');
  if (!panel) return { ouvrir() {} };
  const listePanel=document.querySelector('[data-panel="fiches"]');
  const $ = (s) => panel.querySelector(s)||listePanel?.querySelector(s), form = $('[data-fiche-admin]'), st = $('[data-fiche-statut]');
  let suite = null, charge = false, chargement = false, rechercheTikTok='',rechercheNom='',compteBrouillon=null;
  const direErreur = (e) => ERREURS[e.code] || 'La réponse n’est pas arrivée. Ton formulaire est conservé. Réessaie : un profil existant ne sera pas créé une seconde fois.';
  panel.querySelectorAll('[data-fiche-choix]').forEach((s) => {
    const liste = s.dataset.ficheChoix === 'etudes' ? [...O.etudeCategorie, ...Object.values(O.etudeDetail).flat()] : O[s.dataset.ficheChoix];
    s.innerHTML = '<option value="">Choisir</option>' + liste.map((x) => `<option value="${esc(x)}">${esc(lib(x))}</option>`).join('');
  });
  panel.querySelectorAll('[data-fiche-cases]').forEach((c) => { c.className = 'cp-cases'; c.innerHTML = O[c.dataset.ficheCases].map((x) => `<label><input type="checkbox" name="${c.dataset.ficheCases}" value="${esc(x)}"> ${esc(lib(x))}</label>`).join(''); });
  { const z = panel.querySelector('[data-fiche-plus]'), c = panel.querySelector('[data-fiche-plus-cherche]'); if (z) z.innerHTML = champsCreation('lui'); if (c) c.innerHTML = champsCreation('cherche'); }
  etapesFiche(form);
  if(creation){const identite=form.querySelector('[data-etape="0"] .aide');if(identite)identite.textContent='Tu peux préparer le genre, l’âge et le pays. Le genre et l’âge doivent correspondre aux informations du compte avant l’enregistrement. Le lien réseau reste privé.';const aide=form.querySelector('[data-etape="9"] .aide');if(aide)aide.textContent='Pas de prénom, de photo ni de contact dans l’annonce. Le profil attend les photos, les accords de la personne et ton examen avant sa publication.';}
  // Dès le lien renseigné, retrouver l'existant avant de remplir toutes les étapes.
  const champLien=form.elements.lien_reseau;
  champLien.closest('label').insertAdjacentHTML('afterend','<div data-fiche-verifier aria-live="polite"></div>');
  const verification=form.querySelector('[data-fiche-verifier]');
  champLien.addEventListener('change',()=>{const valeur=champLien.value.trim();if(valeur)chercherReseau(valeur,verification,appel);else effacerRechercheReseau(verification);});
  form.addEventListener('reset',()=>effacerRechercheReseau(verification));
  const corps = () => { const f = new FormData(form), p = Object.fromEntries(f); for (const k of Object.keys(p)) if (k.startsWith('m_')) delete p[k]; p.matching = lireCreation(form); p.origine = f.get('origine') ? [f.get('origine')] : []; p.caracteristiques = f.getAll('caracteristiques'); delete p.publier; return { profil: p }; };
  const apercu = () => {
    const p = corps().profil;
    $('[data-fiche-apercu-titre]').textContent = ({femme:'Une femme',homme:'Un homme'}[p.genre] || 'Son profil') + (p.age ? ` · ${p.age} ans` : '');
    $('[data-fiche-apercu-infos]').textContent = [p.pays && lib(p.pays), p.situation && lib(p.situation)].filter(Boolean).join(' · ');
    $('[data-fiche-apercu-profil]').textContent = p.profil || 'Son portrait apparaîtra ici.';
    $('[data-fiche-apercu-recherche]').textContent = p.recherche || 'Sa recherche apparaîtra ici.';
  };
  const preparer=e=>{if(creation&&['genre','age'].includes(e.target?.name))peindreCreation(piloteCreation.etat(),{actualiserListe:false});else apercu();};
  form.addEventListener('input', preparer); form.addEventListener('change', preparer);
  form.addEventListener('click',(e)=>{if(!e.target.closest('[data-creation-aller-compte]'))return;const sel=panel.querySelector('[data-creation-compte]');sel?.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(()=>sel?.focus(),400);});
  function peindreCreation(e,{actualiserListe=true}={}){
    const select=panel.querySelector('[data-creation-compte]'),aide=panel.querySelector('[data-creation-compte-statut]'),actions=panel.querySelector('[data-creation-compte-actions]');
    if(actualiserListe)select.innerHTML='<option value="">Choisir un compte existant</option>'+e.comptes.map(c=>`<option value="${esc(c.id)}">${esc(c.profil?.real_first_name||c.profil?.display_name||c.prenom||'Sans prénom')}${c.email?' · '+esc(c.email):''}</option>`).join('');
    select.value=e.selection?.id||'';select.disabled=['chargement','envoi'].includes(e.phase);
    panel.querySelector('[data-creation-comptes-actualiser]').disabled=['chargement','envoi'].includes(e.phase);
    const c=e.selection,identiteServeurChangee=e.erreur?.code==='identite_compte_differente'&&!e.erreur.local,identiteARevoir=['infos_compte','invalid_birth_date'].includes(e.erreur?.code)||identiteServeurChangee;
    const preparee=comparerIdentitePreparee({genre:form.elements.genre?.value,age:form.elements.age?.value},c),ecart=Boolean(c&&!c.manques.length&&!preparee.conforme);
    const pret=sansCompte()||Boolean(c&&!c.manques.length&&!c.existant&&!identiteARevoir&&preparee.conforme),bloque=Boolean(c?.existant)||['envoi','succes'].includes(e.phase);
    form.querySelectorAll('input,select,textarea,button').forEach(el=>{el.disabled=bloque||(el.type==='submit'&&(!pret||e.phase==='chargement'));});
    // Lamia, 27 déc. 2026 : à la dernière carte, le bouton grisé dit pourquoi et ramène au choix du compte (tout en haut de la page).
    const pourquoi=form.querySelector('[data-creation-pourquoi]');
    if(pourquoi){const raison=sansCompte()?'':e.phase==='chargement'?'Chargement des comptes…':!c?'Choisis d’abord le compte du membre : le profil est enregistré sur son compte.':c.existant?'Ce compte a déjà un profil : ouvre-le pour le compléter.':c.manques.length?`Il manque sur son compte : ${c.manques.join(', ')}. Corrige ses informations.`:identiteARevoir||!preparee.conforme?'Le genre ou l’âge préparé ne correspond pas à son compte.':'';
      pourquoi.hidden=pret||!raison||['envoi','succes'].includes(e.phase);pourquoi.innerHTML=raison?`${esc(raison)} <button type="button" class="link-button" data-creation-aller-compte>Choisir le compte ↑</button>`:'';}
    actions.innerHTML=c?.existant?`<button class="btn btn-line" type="button" data-creation-existant="${esc(c.existant)}">Ouvrir / compléter son profil existant</button>`:c&&(c.manques.length||identiteARevoir||ecart)?`<button class="btn btn-line" type="button" data-creation-corriger="${esc(c.id)}">Corriger ses informations</button>${ecart&&!identiteServeurChangee?'<button class="btn btn-line" type="button" data-creation-identite-compte>Utiliser le genre et l’âge du compte</button>':''}`:'';
    const genres={femme:'Femme',homme:'Homme'},comparaison=ecart?`Préparation : ${genres[preparee.genre]||'genre non renseigné'} · ${preparee.age===null?'âge non renseigné':preparee.age+' ans'}. Compte de ${c.nom} : ${genres[c.genre]} · ${c.age} ans. Corrige les informations du compte ou utilise explicitement son genre et son âge avant d’enregistrer.`:'';
    if(!sansCompte())aide.textContent=e.phase==='chargement'?'Tu peux préparer le profil pendant le chargement des comptes. Choisis ensuite le compte du membre pour l’enregistrer.':c?.existant?'Ce compte possède déjà un profil. Ouvre-le pour le compléter : aucun doublon ne sera créé.':c?.manques.length?`Tu peux préparer le profil. Pour l’enregistrer, complète ${c.manques.join(', ')} dans les informations de ce compte.`:identiteServeurChangee?'Les informations du compte ont changé. Actualise les comptes pour les comparer à ta préparation avant d’enregistrer.':ecart?comparaison:c?`${c.nom} · ${genres[c.genre]} · ${c.age} ans. Le genre et l’âge préparés correspondent à ce compte.`:e.phase==='erreur'?'Tu peux préparer le profil. La liste des comptes n’a pas pu être chargée : réessaie avec Actualiser les comptes avant d’enregistrer.':'Tu peux préparer le profil. Choisis ensuite le compte du membre pour l’enregistrer. Si la personne n’en a pas, elle doit créer son accès elle-même.';
    st.textContent=e.phase==='envoi'?'Création de son profil complet…':e.phase==='erreur'?e.erreur?.code==='identite_compte_differente'?(e.erreur.local?(preparee.conforme?'Le genre et l’âge préparés correspondent maintenant au compte.':'Le genre ou l’âge préparé ne correspond pas au compte choisi. Aucun profil n’a été créé.'):'Le compte a changé depuis sa lecture. Ta préparation est conservée. Actualise les comptes avant de recommencer.'):e.erreur?.code==='infos_compte'?'Les informations du compte doivent être complétées avant la création. Utilise « Corriger ses informations ».':e.erreur?.code==='invalid_birth_date'?'La date de naissance du compte doit donner entre 18 et 99 ans.':e.erreur?.code==='not_found'?'Ce compte n’a pas été retrouvé. Actualise les comptes avant de recommencer.':direErreur(e.erreur||{}):e.phase==='succes'?'Le profil est rattaché à ce compte. Ouvre-le pour consulter son état et ses photos.':'';
    if(e.resultat){const r=panel.querySelector('[data-fiche-resultat]');r.hidden=false;r.innerHTML=`<h2>${e.resultat.deja?'Profil existant retrouvé':'Profil créé'} · n° ${esc(e.resultat.ref)}</h2><p>Ouvre son profil pour le relire et compléter les photos. Aucune publication automatique n’a été effectuée.</p><div class="actions"><button class="btn btn-ink" type="button" data-creation-existant="${esc(e.resultat.ref)}">Ouvrir son profil</button><button class="btn btn-line" type="button" data-creation-photos="${esc(e.resultat.ref)}">Compléter / contrôler les photos</button></div>`;}
    if(!['envoi','succes'].includes(e.phase))apercu();
  }
  const sansCompte=()=>panel.querySelector('[data-creation-mode][value="live"]')?.checked===true;
  panel.addEventListener?.('change',(e)=>{if(!e.target.matches('[data-creation-mode]'))return;const bloc=panel.querySelector('[data-creation-compte-bloc]');const sel=panel.querySelector('[data-creation-compte]');if(bloc)bloc.hidden=sansCompte();if(sel)sel.required=!sansCompte();const act=panel.querySelector('[data-creation-comptes-actualiser]');if(act)act.closest('p').hidden=sansCompte();const aide=panel.querySelector('[data-creation-compte-statut]');if(aide&&sansCompte())aide.textContent='Remplis les cartes puis crée la fiche : tu reçois son lien à envoyer. La personne confirme ses informations, ajoute ses photos et crée son accès ; tu l’examines ensuite.';if(piloteCreation)peindreCreation(piloteCreation.etat(),{actualiserListe:false});});
  const piloteCreation=creation?creerCreationProfilCompte({session:creation.session,lister:creation.listerComptes,creer:appel,notifier:peindreCreation}):null;
  function choisirCompteCreation(id){
    if(!piloteCreation||piloteCreation.etat().phase==='envoi')return;
    const connu=piloteCreation.etat().comptes.some(c=>c.id===id);
    if(connu&&compteBrouillon&&compteBrouillon!==id)form.reset();
    panel.querySelector('[data-fiche-resultat]').hidden=true;piloteCreation.choisir(id);
    const selection=piloteCreation.etat().selection,c=selection?.compte?.profil||{};
    if(selection)compteBrouillon=selection.id;
    if(form.elements.genre&&!form.elements.genre.value)form.elements.genre.value=selection?.genre||'';
    if(form.elements.age&&String(form.elements.age.value).trim()==='')form.elements.age.value=selection?.age??'';
    if(form.elements.ville&&!form.elements.ville.value.trim())form.elements.ville.value=c.city||'';
    if(form.elements.pays&&!form.elements.pays.value)form.elements.pays.value=c.country||'';
    peindreCreation(piloteCreation.etat(),{actualiserListe:false});
  }
  if(piloteCreation){
    peindreCreation(piloteCreation.etat());
    panel.querySelector('[data-creation-compte]').addEventListener('change',e=>{
      choisirCompteCreation(e.target.value);
    });
    panel.querySelector('[data-creation-comptes-actualiser]').addEventListener('click',()=>piloteCreation.charger({forcer:true}));
    panel.addEventListener('click',e=>{
      const corriger=e.target.closest('[data-creation-corriger]'),existant=e.target.closest('[data-creation-existant]'),photos=e.target.closest('[data-creation-photos]');
      if(corriger)creation.ouvrirCompte(corriger.dataset.creationCorriger,{corriger:true});
      else if(e.target.closest('[data-creation-identite-compte]')){const c=piloteCreation.etat().selection;if(c&&!c.manques.length){form.elements.genre.value=c.genre;form.elements.age.value=c.age;peindreCreation(piloteCreation.etat(),{actualiserListe:false});}}
      else if(existant)creation.voirProfil(Number(existant.dataset.creationExistant));
      else if(photos)creation.voirProfil(Number(photos.dataset.creationPhotos),{photos:true});
    });
  }
  const annonceEtat=f=>f.confirmation==='retiree'?'Cette fiche est retirée. Aucun lien à envoyer.':f.en_pause?'Cette fiche est en pause.':f.visible?'Son annonce est visible anonymement.':'Son annonce est actuellement masquée. Le profil doit être complet avant sa validation.';
  const lienVue = (f) => { const etat = etatFicheAdmin(f); return `<h2>Fiche n° ${esc(f.ref)} · ${esc(etat.libelle)}</h2><p class="aide">${esc(etat.infos)} · ${esc(etat.photos)}</p><p><button class="btn" type="button" data-md-depuis="${esc(f.ref)}">Matcher maintenant</button> <button class="btn btn-line" type="button" data-voir-ref="${esc(f.ref)}">Voir sa fiche</button></p><p>${annonceEtat(f)}</p>${f.lien ? `<label>Son lien personnel<input type="text" readonly data-fiche-lien value="${esc(f.lien)}"></label><div class="actions"><button class="btn btn-ink" type="button" data-fiche-copier>Copier le lien</button> <button class="btn btn-line" type="button" data-fiche-message>Copier le message à envoyer</button></div><p class="aide">Envoie ce lien uniquement à la personne concernée. Elle peut vérifier sa fiche, la corriger et créer elle-même son compte.</p><p role="status" data-fiche-copie></p>` : ''}`; };
  const montrer = (f,dansListe=false) => {
    const r = (dansListe?listePanel:panel).querySelector('[data-fiche-resultat]'); r.innerHTML = lienVue(f)+(f.confirmation==='retiree'?'':`<p>${f.tiktok?`<a href="${esc(f.tiktok.lien)}" target="_blank" rel="noopener noreferrer">TikTok · @${esc(f.tiktok.pseudo)}</a>`:'Aucun lien TikTok affiché.'}</p><form data-fiche-tiktok><label>Lien TikTok ou @pseudo<input name="tiktok" maxlength="240" required value="${esc(f.tiktok?.lien||'')}" placeholder="https://www.tiktok.com/@pseudo"></label><button class="btn btn-line" type="submit">Enregistrer le lien TikTok</button><p role="status" data-tiktok-statut></p><p class="aide">Privé : visible uniquement dans ton administration.</p></form>`); r.hidden = false;
    r.dataset.ref = f.ref; r.scrollIntoView({behavior:'smooth',block:'start'});
  };
  for(const resultat of [panel,listePanel].filter(Boolean).map(p=>p.querySelector('[data-fiche-resultat]')))resultat.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-fiche-copier],[data-fiche-message]'); if (!b) return;
    const input = resultat.querySelector('[data-fiche-lien]'), statut = resultat.querySelector('[data-fiche-copie]');
    const texte = b.hasAttribute('data-fiche-message') ? `Bonjour ! J’ai préparé ta fiche TAYRI. Vérifie tes informations, corrige-les si besoin puis confirme ta fiche et crée ton accès : ${input.value}\nÀ bientôt, Lamia` : input.value;
    try { await navigator.clipboard.writeText(texte); statut.textContent = b.hasAttribute('data-fiche-message') ? 'Message copié. Tu peux l’envoyer à la personne.' : 'Lien copié.'; }
    catch { input.focus(); input.select(); statut.textContent = 'Sélectionne et copie le lien ci-dessus.'; }
  });
  for(const resultat of [panel,listePanel].filter(Boolean).map(p=>p.querySelector('[data-fiche-resultat]')))resultat.addEventListener('submit',async e=>{
    const f=e.target.closest('[data-fiche-tiktok]');if(!f)return;e.preventDefault();const st=f.querySelector('[data-tiktok-statut]'),btn=f.querySelector('button');
    const lien=urlDepuisTikTok(f.elements.tiktok.value);if(!lien){st.textContent='Colle le lien du profil TikTok ou son @pseudo, sans lien raccourci.';return;}
    btn.disabled=true;let enregistre=false;
    try{await appel({action:'annonce_admin_completer',ref:Number(resultat.dataset.ref),lien_reseau:lien});enregistre=true;const d=await appel({action:'annonce_lien_fiche_admin',ref:Number(resultat.dataset.ref)});const dansListe=resultat.closest('[data-panel]').dataset.panel==='fiches';montrer(d.fiche,dansListe);$('[data-fiches-statut]').textContent='Lien TikTok enregistré.';charge=false;if(dansListe)charger();}
    catch{st.textContent=enregistre?'Lien enregistré. Actualise la fiche pour l’afficher.':'Le lien n’a pas été enregistré. Réessaie.';}
    finally{btn.disabled=false;}
  });
  const ligne = (f) => { const etat = etatFicheAdmin(f); return `<li class="fiche-etat-${esc(etat.classe)}${f.compte?' fiche-avec-compte':''}"><div><strong>${f.pseudo ? esc(f.pseudo) + ' · ' : ''}n° ${esc(f.ref)} · ${f.genre === 'femme' ? 'Femme' : 'Homme'}${f.age?' · '+esc(f.age)+' ans':''}</strong><span>${esc([f.ville, f.pays && lib(f.pays)].filter(Boolean).join(' · '))}</span><small>${f.source_creation==='live'?'Fiche du live':'Fiche du site'} · ${esc(etat.libelle)}${f.en_pause?' · en pause':''}${f.visible ? ' · annonce visible' : ' · annonce masquée'}${f.compte ? ' · compte créé' : ' · sans compte'}</small><small>${esc(etat.infos)}</small>${f.tiktok?`<a href="${esc(f.tiktok.lien)}" target="_blank" rel="noopener noreferrer">TikTok · @${esc(f.tiktok.pseudo)}</a>`:''}</div><button type="button" class="btn btn-line" data-fiche-retrouver="${esc(f.ref)}" aria-label="${f.lien?'Retrouver le lien':'Voir l’état'} de la fiche n° ${esc(f.ref)}">${f.lien ? 'Voir le lien' : 'Voir l’état'}</button><span class="fiche-nettoyage" style="display:flex;flex-direction:column;gap:6px;align-items:flex-end">${f.visible?`<button type="button" class="btn btn-line" data-fiche-masquer="${esc(f.ref)}" aria-label="Supprimer l’annonce de la fiche n° ${esc(f.ref)}">Supprimer l’annonce</button>`:''}<button type="button" class="btn btn-line" style="color:#9b1c2e;border-color:#9b1c2e" data-fiche-supprimer="${esc(f.ref)}" aria-label="Supprimer le profil n° ${esc(f.ref)}">Supprimer le profil</button></span></li>`; };
  async function charger(plus = false) {
    if (chargement) return; chargement = true; $('[data-fiches-actualiser]').disabled = true; $('[data-fiches-suite]').disabled = true;
    $('[data-fiches-source]').disabled=true;
    $('[data-fiche-lien-chercher]').querySelectorAll('input,button').forEach(el=>el.disabled=true);
    try {
      const r = await appel({action:'annonce_fiches_admin',source_creation:$('[data-fiches-source]').value,statut:$('[data-fiches-statut-filtre]')?.value||'',...(rechercheNom?{nom:rechercheNom}:rechercheTikTok?{tiktok:rechercheTikTok}:{}), ...(plus && suite ? {avant:suite} : {})});
      if (!plus) $('[data-fiches-admin]').innerHTML = '';
      $('[data-fiches-admin]').insertAdjacentHTML('beforeend',r.fiches.map(ligne).join(''));
      suite = r.suivant; $('[data-fiches-suite]').hidden = !suite; charge = true;
      $('[data-fiches-statut]').textContent = r.contacts_disponibles===false?'Les fiches sont affichées, mais certains liens TikTok n’ont pas pu être chargés. Réessaie avec Actualiser.':!r.fiches.length && !plus ? 'Aucune fiche pour cette recherche et ces filtres.' : '';
      if (!r.fiches.length && !plus && rechercheNom && pseudoDepuisTikTok(rechercheNom)) { rechercheTikTok = rechercheNom; rechercheNom = ''; chargement = false; return await charger(); }
    } catch(e) { $('[data-fiches-statut]').textContent = ERREURS[e.code] || 'La liste ne s’affiche pas. Réessaie avec Actualiser.'; }
    finally { chargement = false; $('[data-fiches-actualiser]').disabled = false; $('[data-fiches-suite]').disabled = false; $('[data-fiches-source]').disabled=false;$('[data-fiche-lien-chercher]').querySelectorAll('input,button').forEach(el=>el.disabled=false); }
  }
  form.addEventListener('submit', async(e) => {
    e.preventDefault(); const btn = form.querySelector('[type="submit"]'); if (!piloteCreation||btn.disabled||!form.reportValidity()) return;
    // Fiche du live sans compte (Lamia, 27 déc. 2026) : la personne la confirme avec son lien, puis crée son accès.
    if (sansCompte()) {
      const st=form.querySelector('[data-fiche-statut]');btn.disabled=true;st.textContent='Création de la fiche…';
      try{const r=await appel({action:'annonce_fiche_admin_creer',requete_id:crypto.randomUUID(),profil:corps().profil,sans_compte:true});montrer(r.fiche);st.textContent=`Fiche n° ${r.fiche.ref} créée. Copie son lien et envoie-le à la personne : elle confirme ses informations et crée son accès.`;charge=false;}
      catch(err){st.textContent=err.code==='profil_existant'?'Une fiche existe déjà pour ce lien réseau : retrouve-la dans « Retrouver toutes les fiches ».':ERREURS[err.code]||'La fiche n’a pas pu être créée. Réessaie.';}
      finally{btn.disabled=false;}
      return;
    }
    const resultat=await piloteCreation.envoyer(corps().profil);
    if(resultat){charge=false;await creation.apresCreation?.(resultat);}
  });
  async function retrouver(ref) {
    const statut = $('[data-fiches-statut]'); statut.textContent = 'Recherche de la fiche…';
    try { const r = await appel({action:'annonce_lien_fiche_admin',ref:Number(ref)}); montrer(r.fiche,true); statut.textContent = r.contacts_disponibles===false?'Le lien TikTok du contact privé n’a pas pu être chargé. Réessaie avec Actualiser.':''; }
    catch(e) { statut.textContent = ERREURS[e.code] || 'Le lien n’a pas pu être chargé. Réessaie.'; }
  }
  $('[data-fiche-lien-chercher]').addEventListener('submit',(e)=>{e.preventDefault();const recherche=e.target.elements.recherche.value.trim();listePanel.querySelector('[data-fiche-resultat]').hidden=true;if(/^\d+$/.test(recherche)){rechercheTikTok='';$('[data-fiches-admin]').innerHTML='';$('[data-fiches-suite]').hidden=true;return retrouver(recherche);}if(!/[@/]|tiktok/i.test(recherche)&&recherche.length>=2){rechercheTikTok='';rechercheNom=recherche;return charger();}rechercheNom='';if(!pseudoDepuisTikTok(recherche)){$('[data-fiches-statut]').textContent='Indique un numéro de fiche, un lien de profil TikTok ou un @pseudo.';return;}rechercheTikTok=recherche;charger();});
  $('[data-fiches-reinitialiser]').addEventListener('click',()=>{rechercheTikTok='';rechercheNom='';$('[data-fiche-lien-chercher]').elements.recherche.value='';listePanel.querySelector('[data-fiche-resultat]').hidden=true;charger();});
  $('[data-fiches-admin]').addEventListener('click',(e)=>{const b=e.target.closest('[data-fiche-retrouver]');if(b)retrouver(b.dataset.ficheRetrouver);});
  // Nettoyage des profils injoignables, directement depuis la liste (1er déc. 2026).
  $('[data-fiches-admin]').addEventListener('click',async(e)=>{
    const m=e.target.closest('[data-fiche-masquer]'),d=e.target.closest('[data-fiche-supprimer]');const b=m||d;if(!b||b.disabled)return;
    const ref=Number(m?m.dataset.ficheMasquer:d.dataset.ficheSupprimer),li=b.closest('li'),statut=$('[data-fiches-statut]');
    if(m&&!confirm(`Supprimer l’annonce n° ${ref} ? Elle disparaît du site. La fiche reste dans ta base.`))return;
    if(d&&!confirm(`Supprimer définitivement le profil n° ${ref} ? Sa fiche, ses contacts et les demandes reçues seront effacés. C’est irréversible.`))return;
    b.disabled=true;statut.textContent=m?`Suppression de l’annonce n° ${ref}…`:`Suppression du profil n° ${ref}…`;
    try{
      const r=await appel(m?{action:'annonce_fiche_admin_masquer',ref}:{action:'annonce_fiche_admin_supprimer',ref,confirmation:'SUPPRIMER'});
      if(d){li.remove();statut.textContent=r.supprimee?`Profil n° ${ref} supprimé.`:`Profil n° ${ref} retiré et marqué effacé (il est encore relié à un ancien match).`;}
      else{statut.textContent=`Annonce n° ${ref} supprimée du site.`;b.remove();const s=li.querySelector('small');if(s)s.textContent=s.textContent.replace('annonce visible','annonce masquée');}
    }catch(err){b.disabled=false;statut.textContent='La suppression n’a pas marché. Réessaie dans un instant.';}
  });
  $('[data-fiches-actualiser]').addEventListener('click',()=>charger()); $('[data-fiches-suite]').addEventListener('click',()=>charger(true));
  for(const selecteur of ['[data-fiches-source]','[data-fiches-statut-filtre]'])$(selecteur).addEventListener('change',()=>charger());
  return {
    ouvrir:()=>{if(!charge)charger();},
    ouvrirCreation:async(id=null)=>{if(!piloteCreation)return;const identite=creation.session(),e=piloteCreation.etat();await piloteCreation.charger({forcer:e.comptes.length>0&&!['chargement','envoi'].includes(e.phase)});if(!identite||creation.session()!==identite)return;if(id)choisirCompteCreation(id);},
    effacer:()=>{compteBrouillon=null;piloteCreation?.effacer();form.reset();for(const p of[panel,listePanel].filter(Boolean)){const r=p.querySelector('[data-fiche-resultat]');if(r){r.hidden=true;r.innerHTML='';}}const l=$('[data-fiches-admin]');if(l)l.innerHTML='';charge=false;suite=null;rechercheTikTok='';},
  };
}
