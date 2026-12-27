const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function comparerIdentitePreparee(profil,cible){
  const genre=['femme','homme'].includes(profil?.genre)?profil.genre:null;
  const valeur=String(profil?.age??'').trim(),nombre=valeur===''?NaN:Number(valeur);
  const age=Number.isSafeInteger(nombre)&&nombre>=18&&nombre<=99?nombre:null;
  const champs=[];
  if(!genre||genre!==cible?.genre)champs.push('genre');
  if(age===null||age!==cible?.age)champs.push('age');
  return{conforme:Boolean(cible)&&!champs.length,champs,genre,age};
}

export function etatCompteCreation(compte, maintenant=new Date()) {
  if(!compte||!UUID.test(String(compte.id||'')))return null;
  const p=compte.profil||{},nom=p.real_first_name||p.display_name||compte.prenom||'';
  let age=null;
  if(/^\d{4}-\d{2}-\d{2}$/.test(p.birth_date||'')){
    const b=new Date(`${p.birth_date}T12:00:00Z`);
    if(Number.isFinite(b.getTime())&&b.toISOString().slice(0,10)===p.birth_date){
      age=maintenant.getUTCFullYear()-b.getUTCFullYear();
      if(maintenant.getUTCMonth()<b.getUTCMonth()||(maintenant.getUTCMonth()===b.getUTCMonth()&&maintenant.getUTCDate()<b.getUTCDate()))age--;
    }
  }
  const manques=[];
  if(!nom.trim())manques.push('son prénom');
  if(!['femme','homme'].includes(p.gender))manques.push('son genre');
  if(age===null||age<18||age>99)manques.push('sa date de naissance (18 ans minimum)');
  const existant=[...(compte.annonces||[]),...(compte.fiches||[])].find(a=>Number.isSafeInteger(Number(a.ref))&&Number(a.ref)>0);
  return{id:compte.id,nom,genre:p.gender||'',age,manques,existant:existant?Number(existant.ref):null,compte};
}

// Aucun brouillon, compte ou résultat d'une ancienne session n'est réutilisé.
export function creerCreationProfilCompte({session,lister,creer,notifier=()=>{}}){
  let generation=0,vol=null,envoi=null,etat={phase:'initial',comptes:[],selection:null,resultat:null,erreur:null};
  const publier=()=>notifier(etat);
  function effacer(){generation++;vol=null;envoi=null;etat={phase:'initial',comptes:[],selection:null,resultat:null,erreur:null};publier();}
  function charger({forcer=false}={}){
    const identite=session();if(!identite)return Promise.resolve(null);
    if(forcer){generation++;vol=null;}
    if(vol)return vol;
    if(etat.comptes.length&&!forcer)return Promise.resolve(etat.comptes);
    const g=generation;etat={...etat,phase:'chargement',erreur:null};publier();
    let demande;
    demande=Promise.resolve().then(()=>lister({forcer})).then(comptes=>{
      if(g!==generation||session()!==identite)return null;
      if(!Array.isArray(comptes))throw new Error('comptes_indisponibles');
      const propres=[...new Map(comptes.filter(c=>UUID.test(String(c.id||''))).map(c=>[c.id,c])).values()];
      const selection=etat.selection?etatCompteCreation(propres.find(c=>c.id===etat.selection.id)):null;
      etat={...etat,phase:'pret',comptes:propres,selection,erreur:null};publier();return propres;
    }).catch(erreur=>{if(g===generation&&session()===identite){etat={...etat,phase:'erreur',erreur};publier();}return null;}).finally(()=>{if(vol===demande)vol=null;});
    vol=demande;return demande;
  }
  function choisir(id){
    if(envoi)return false;
    etat={...etat,selection:etatCompteCreation(etat.comptes.find(c=>c.id===id)),resultat:null,erreur:null,phase:'pret'};publier();return Boolean(etat.selection);
  }
  function envoyer(profil){
    if(envoi)return envoi;
    const cible=etat.selection,identite=session();
    if(!identite||!cible||cible.manques.length||cible.existant)return Promise.resolve(null);
    const preparee=comparerIdentitePreparee(profil,cible);
    if(!preparee.conforme){etat={...etat,phase:'erreur',erreur:Object.assign(new Error('identite_compte_differente'),{code:'identite_compte_differente',champs:preparee.champs,local:true})};publier();return Promise.resolve(null);}
    const g=generation,{genre,age,publier:publication,user_id,...corps}=profil;
    etat={...etat,phase:'envoi',erreur:null};publier();
    let demande;
    demande=Promise.resolve().then(()=>creer({action:'annonce_admin_creer_pour_compte',user_id:cible.id,profil:corps,identite_preparee:{genre:preparee.genre,age:preparee.age}})).then(r=>{
      if(g!==generation||session()!==identite)return null;
      if(r?.ok!==true||!Number.isSafeInteger(Number(r.ref))||Number(r.ref)<=0)throw new Error('reponse_incomplete');
      etat={...etat,phase:'succes',resultat:{ref:Number(r.ref),deja:r.deja===true},selection:{...cible,existant:Number(r.ref)},erreur:null};publier();return etat.resultat;
    }).catch(erreur=>{if(g===generation&&session()===identite){etat={...etat,phase:'erreur',erreur};publier();}return null;}).finally(()=>{if(envoi===demande)envoi=null;});
    envoi=demande;return demande;
  }
  return{charger,choisir,envoyer,effacer,etat:()=>etat};
}
