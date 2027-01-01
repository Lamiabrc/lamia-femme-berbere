// Composition du parcours court ; l'édition détaillée garde ses champs et ses données.
export function garantiesInscriptionHtml() {
  return '<p class="parcours-compte">Un seul compte TAYRI pour les rencontres, tes achats, tes soirées et ton espace de couple.</p><h3>Tu gardes la main sur tes informations</h3><p>Tu peux utiliser un pseudo. Ton e-mail et ton téléphone ne sont jamais publics. Ta photo n’est jamais publiée sans ton accord. Chaque profil est examiné par Lamia avant sa publication. Le badge « Identité vérifiée » apparaît seulement après un contrôle spécifique. Tu peux supprimer ton profil à tout moment depuis <a href="/mon-espace/">Mon espace</a>.</p><p><a href="/confidentialite/">Politique de confidentialité</a></p>';
}
const TARIFS_INSCRIPTION = '<p>Gratuit pour commencer. Passion : 9 €/mois.</p><p data-parcours-regle>Prestige : 22 €/mois pour les 20 premiers abonnés, puis 29 €/mois pour les nouveaux abonnés. Les premiers abonnés conservent leur tarif tant que leur abonnement reste actif.</p><p data-parcours-prix role="status">Le tarif Prestige disponible sera confirmé avant le paiement.</p><p>Paiement par carte, pas encore disponible depuis l’Algérie.</p><p>Avec Découverte : consultation des profils, 1 match en cours à la fois et 14 jours pour discuter. Les photos et certaines options sont payantes. <a href="/abonnement/">Voir les formules et leurs limites</a>.</p>';
export function composerInscription(form, { optionsOrigine, esc, libelle = v => v }) {
  form.classList.add('inscription-courte');
  const reste=document.createElement('div');reste.hidden=true;reste.dataset.inscriptionReste='';
  [...form.children].forEach(el=>reste.append(el));form.append(reste);
  // Inscription courte (Lamia, 1er janv. 2027) : étape 1 réduite à l'essentiel (pseudo, genre, naissance, ville et pays, situation,
  // personne recherchée). Région et origines se complètent juste après la création du compte. Étape 2 : tes 2 photos
  // avec le choix de partage juste après, ton e-mail, ton mot de passe et les deux accords obligatoires. Le reste se fait
  // ensuite avec « Compléter mon profil » dans Mon espace.
  const cartes=['Toi','Tes photos et ton compte'].map((titre,i)=>{
    const c=document.createElement('section');c.className='annonce-etape inscription-carte';
    c.innerHTML=`<h3 tabindex="-1"><span>${i+1}</span> ${titre}</h3><div class="inscription-champs"></div>`;form.append(c);return c;
  });
  const f=form.elements, grille=i=>cartes[i].querySelector('.inscription-champs');
  const prendre=(nom,i,selector='label')=>{const el=form.querySelector(`[name=${nom}]`)?.closest(selector);if(el){el.hidden=false;el.removeAttribute('data-plus-tard');grille(i).append(el);}return el;};
  const pseudo=prendre('prenom',0);pseudo.childNodes[0].textContent='Ton prénom ou ton pseudo ';pseudo.querySelector('small')?.remove();prendre('genre',0,'fieldset');
  const naissance=prendre('birth_date',0);naissance.classList.add('inscription-large');const prive=naissance.querySelector('small');if(prive)prive.textContent='(privée : seul ton âge s’affiche)';
  pseudo.classList.add('inscription-large');prendre('ville',0);prendre('pays',0);prendre('situation',0).classList.add('inscription-large');
  const cherche=document.createElement('p');cherche.className='annonce-sous inscription-large';cherche.textContent='Ce que je recherche';grille(0).append(cherche);prendre('age_min',0,'.annonce-ages');
  const zone=prendre('zoneGeo',0);zone.classList.add('inscription-large');zone.childNodes[0].textContent='Où doit vivre cette personne ? ';
  const ORDRE=["N'importe ou",'France','Europe','Canada','USA','Golfe','Autre que Algerie','Algerie'];[...f.zoneGeo.options].forEach(o=>{if(o.value&&!ORDRE.includes(o.value))o.remove();});ORDRE.forEach(v=>{const o=[...f.zoneGeo.options].find(x=>x.value===v);if(o){if(v==='Europe')o.textContent='Europe';f.zoneGeo.append(o);}});
  const mots=prendre('recherche',0);mots.classList.add('inscription-large');mots.childNodes[0].textContent='En une phrase ';mots.querySelector('small').textContent='(facultatif)';f.recherche.rows=2;f.recherche.placeholder='Mariage, valeurs, région…';
  const origine=document.createElement('label');origine.className='inscription-large';origine.innerHTML=`Ton origine<select name="origineCourte"><option value="">Choisis…</option>${optionsOrigine.map(v=>`<option value="${esc(v)}">${esc(libelle(v))}</option>`).join('')}</select>`;reste.append(origine);
  origine.addEventListener('change',()=>{form.querySelectorAll('[name=origineTags]').forEach(x=>x.checked=x.value===f.origineCourte.value);});
  const media=form.querySelector('[data-etape-medias]');[...media.children].filter(x=>x.tagName!=='H3').forEach(x=>grille(1).append(x));
  grille(1).querySelector('.annonce-aide').textContent='Deux photos récentes de toi, visage visible. Lamia les examine pour écarter les faux profils.';
  const cadenas=document.createElement('p');cadenas.className='inscription-large inscription-cadenas';cadenas.innerHTML='<svg class="ico" aria-hidden="true"><use href="/icones.svg#lock"/></svg><span>Jamais publiées. Visibles uniquement après votre accord mutuel.</span>';grille(1).prepend(cadenas);
  const partage=prendre('photo_partage',1);partage.classList.add('inscription-large','inscription-partage');
  partage.querySelector('span').innerHTML='Facultatif : quand j’ai un match, j’accepte que <strong>ma photo</strong> soit montrée à cette personne, et à elle seule. Jamais sur le site. Je peux changer d’avis dans Mon espace.';
  prendre('email',1).classList.add('inscription-large');const mdp=document.createElement('label');mdp.dataset.inscriptionMdp='';mdp.className='inscription-large';mdp.innerHTML='Ton mot de passe <small>8 caractères minimum</small><input name="inscription_password" type="password" minlength="8" maxlength="72" autocomplete="new-password">';grille(1).append(mdp);
  const connecte=form.querySelector('[data-connecte]');connecte.classList.add('inscription-large');grille(1).append(connecte);
  prendre('majeur',1).querySelector('span').innerHTML='J’ai 18 ans ou plus et j’accepte les <a href="/conditions-utilisation/" target="_blank" rel="noopener">Conditions d’utilisation</a>. J’ai pris connaissance de la <a href="/confidentialite/" target="_blank" rel="noopener">Politique de confidentialité</a>.';
  prendre('publication',1).querySelector('span').innerHTML='Je confie mon profil à Lamia pour examen et mise en relation. <a href="/confidentialite/" target="_blank" rel="noopener">Confidentialité</a>';
  const suite=document.createElement('p');suite.className='parcours-ensuite inscription-large';suite.textContent='Ensuite, tu complètes ton profil (origine, religion, famille, projet de vie) : c’est ce qui permet d’avoir des matchs.';cartes[1].append(suite);
  const btn=form.querySelector('.annonce-envoyer');btn.textContent='Créer mon profil';cartes[1].append(btn);
  form.append(form.querySelector('[data-annonce-statut]'));
  const note=document.createElement('details');note.className='inscription-confiance parcours-confiance';note.innerHTML='<summary>🔒 Tes informations sont protégées</summary>'+garantiesInscriptionHtml();form.prepend(note);
  document.dispatchEvent(new CustomEvent('tayri:parcours-monte'));
  return {cartes,origine:f.origineCourte,connexion(s){
    mdp.hidden=Boolean(s);f.email.readOnly=Boolean(s);connecte.hidden=!s;
    if(s){f.email.value=s.user.email;connecte.textContent='Ton compte est connecté. Il reste à envoyer ton profil à Lamia.';}
  }};
}

// Brouillon privé sur cet appareil, supprimé au bout de 7 jours. Jamais de mot de passe.
const DB='tayri-inscription', STORE='brouillons';
const ouvrir=()=>new Promise((ok,non)=>{
  const r=indexedDB.open(DB,1);let termine=false;
  const echec=e=>{if(termine)return;termine=true;clearTimeout(attente);non(e||new Error('Stockage local indisponible'));};
  const attente=setTimeout(()=>echec(new Error('Le stockage local ne répond pas')),8000);
  r.onupgradeneeded=()=>r.result.createObjectStore(STORE);
  r.onsuccess=()=>{if(termine){r.result.close();return;}termine=true;clearTimeout(attente);ok(r.result);};
  r.onerror=()=>echec(r.error);r.onblocked=()=>echec(new Error('Le stockage local est bloqué'));
});
export async function brouillonLocal(cle, valeur) {
  const db=await ouvrir();
  try{return await new Promise((ok,non)=>{
    const t=db.transaction(STORE,valeur===undefined?'readonly':'readwrite'),s=t.objectStore(STORE);
    const r=valeur===undefined?s.get(cle):valeur===null?s.delete(cle):s.put(valeur,cle);
    let resultat;r.onsuccess=()=>resultat=r.result;t.oncomplete=()=>ok(resultat);t.onerror=()=>non(t.error);t.onabort=()=>non(t.error);
  });}finally{db.close();}
}
export const perime=(b, maintenant=Date.now())=>!b||!Number.isFinite(b.savedAt)||maintenant-b.savedAt>=7*86400e3;
const ACCORDS_BROUILLON=new Set(['majeur','publication','identite_ok','anonyme_ok','photo_partage']);
export const champBrouillon=el=>Boolean(el?.name)&&!['file','password','hidden'].includes(el.type)&&!['zz_site','email'].includes(el.name)&&!ACCORDS_BROUILLON.has(el.name);
export function valeursBrouillon(form){
  const v={};for(const el of form.elements){
    if(!champBrouillon(el)||el.closest('[data-inscription-reste]'))continue;
    if(['checkbox','radio'].includes(el.type)){if(el.checked)v[el.name]=el.type==='radio'?el.value:true;}
    else v[el.name]=el.value;
  }return v;
}
// Les anciens brouillons peuvent contenir des accords : ne jamais les rétablir.
export function restaurerValeursBrouillon(form, valeurs={}) {
  for(const el of form.elements){
    if(ACCORDS_BROUILLON.has(el.name)){el.checked=false;continue;}
    if(el.type==='password'){el.value='';continue;}
    if(!champBrouillon(el)||!Object.hasOwn(valeurs,el.name))continue;
    const v=valeurs[el.name];
    if(el.type==='radio')el.checked=el.value===v;
    else if(el.type==='checkbox')el.checked=v===true||(Array.isArray(v)&&v.includes(el.value));
    else el.value=v??'';
  }
}
