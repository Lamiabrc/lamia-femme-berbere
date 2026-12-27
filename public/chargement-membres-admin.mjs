// Lectures de la console : partagées en vol, annulées au changement de compte.
export function creerLectureProtegee({ session, lire, appliquer, attendre=()=>{}, erreur=()=>{} }) {
  let generation=0, vol=null;
  function reinitialiser(){generation++;vol?.controle.abort();vol=null;}
  function charger({forcer=false}={}){
    const compte=session();if(!compte)return Promise.resolve(null);
    if(forcer)reinitialiser();
    if(vol?.compte===compte)return vol.promesse;
    const g=generation,controle=new AbortController();attendre();
    const actuel=()=>generation===g&&session()===compte&&!controle.signal.aborted;
    const operation={compte,controle,promesse:null};
    operation.promesse=Promise.resolve().then(()=>lire(controle.signal)).then(r=>{if(!actuel())return null;appliquer(r);return r;}).catch(e=>{if(actuel())erreur(e);return null;}).finally(()=>{if(vol===operation)vol=null;});
    vol=operation;return operation.promesse;
  }
  return{charger,reinitialiser};
}

export function creerCacheMiniatures({session,appel,notifier=()=>{},horloge=()=>Date.now(),delaiLent=12000,ttl=50*60e3,programmer=setTimeout,annuler=clearTimeout}){
  const cache=new Map(),vols=new Map(),controles=new Set();let generation=0,sequence=0;
  const refsPropres=refs=>[...new Set(refs.map(Number).filter(n=>Number.isSafeInteger(n)&&n>0&&n<5001))];
  const etat=ref=>cache.get(Number(ref))||{phase:'initial',tour:0,url:null};
  function stopper(e){if(e?.timer)annuler(e.timer);}
  function lent(ref,e){stopper(e);e.timer=programmer(()=>{if(cache.get(ref)!==e)return;e.phase='lente';e.timer=null;notifier([ref]);},delaiLent);}
  function invalider(refs){for(const ref of refsPropres(refs)){stopper(cache.get(ref));cache.delete(ref);vols.delete(ref);}sequence++;notifier(refsPropres(refs));}
  function reinitialiser(){generation++;sequence++;for(const e of cache.values())stopper(e);for(const c of controles)c.abort();controles.clear();cache.clear();vols.clear();}
  function charger(refs,{forcer=false}={}){
    const compte=session();if(!compte)return Promise.resolve();
    const propres=refsPropres(refs);
    if(propres.length>24)return Promise.all(Array.from({length:Math.ceil(propres.length/24)},(_,i)=>charger(propres.slice(i*24,(i+1)*24),{forcer})));
    if(forcer)invalider(propres);
    const demandes=[],attentes=new Set();
    for(const ref of propres){
      if(vols.has(ref)){attentes.add(vols.get(ref));continue;}
      const ancien=cache.get(ref);
      if(!forcer&&ancien&&(!ancien.expire||ancien.expire>horloge()))continue;
      stopper(ancien);const e={phase:'chargement',tour:++sequence,url:null,expire:null,timer:null};cache.set(ref,e);lent(ref,e);demandes.push({ref,e});
    }
    if(!demandes.length)return Promise.all([...attentes]);
    notifier(demandes.map(x=>x.ref));
    const g=generation,controle=new AbortController();controles.add(controle);
    const valide=()=>g===generation&&session()===compte&&!controle.signal.aborted;
    let promesse;
    promesse=Promise.resolve().then(()=>appel(demandes.map(x=>x.ref),controle.signal)).then(r=>{
      if(!valide())return;
      if(r?.ok!==true||!r.photos||typeof r.photos!=='object'||Array.isArray(r.photos))throw new Error('miniatures_indisponibles');
      for(const{ref,e}of demandes){if(cache.get(ref)!==e)continue;stopper(e);const url=r.photos[ref];if(url!=null&&(typeof url!=='string'||!/^https:\/\//.test(url)))throw new Error('miniatures_indisponibles');e.url=url||null;e.phase=url?'image':'sans_apercu';e.expire=horloge()+ttl;e.timer=null;}
    }).catch(()=>{
      if(!valide())return;
      for(const{ref,e}of demandes){if(cache.get(ref)!==e)continue;stopper(e);e.phase='erreur';e.url=null;e.expire=null;e.timer=null;}
    }).finally(()=>{
      controles.delete(controle);for(const{ref}of demandes)if(vols.get(ref)===promesse)vols.delete(ref);
      if(valide())notifier(demandes.map(x=>x.ref));
    });
    for(const{ref}of demandes)vols.set(ref,promesse);
    attentes.add(promesse);return Promise.all([...attentes]);
  }
  function commencerImage(ref,tour){const e=cache.get(Number(ref));if(!session()||!e||e.tour!==tour||!e.url||e.phase==='prete')return;e.phase='chargement_image';lent(Number(ref),e);}
  function imageFinie(ref,tour,ok){const e=cache.get(Number(ref));if(!session()||!e||e.tour!==tour)return;stopper(e);e.timer=null;e.phase=ok?'prete':'erreur';notifier([Number(ref)]);}
  return{charger,etat,invalider,reinitialiser,commencerImage,imageChargee:(r,t)=>imageFinie(r,t,true),imageEchouee:(r,t)=>imageFinie(r,t,false)};
}

export const besoinSyntheseAdmin=onglet=>!['comptes','profils-lamia','creer-profil'].includes(onglet);
