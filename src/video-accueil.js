// Scène animée avec le live de Lamia composé localement ; aucune piste audio.
const bloc=document.querySelector('[data-video-accueil]');
if(bloc){
  const video=bloc.querySelector('video'),source=bloc.querySelector('source[data-src]'),bouton=bloc.querySelector('[data-video-pause]');
  const mouvement=matchMedia('(prefers-reduced-motion: reduce)'),connexion=navigator.connection;
  let pauseVoulue=false,erreur=false,version=0;
  const interdit=()=>mouvement.matches||connexion?.saveData===true;
  const afficher=()=>{bouton.textContent=video.paused?'Lire':'Pause';bouton.setAttribute('aria-label',video.paused?'Lire l’animation d’accueil':'Mettre l’animation d’accueil en pause');};
  async function synchroniser(){
    const demande=++version;
    if(interdit()||erreur){video.autoplay=false;video.pause();source.removeAttribute('src');video.load();bouton.hidden=true;return;}
    video.muted=true;video.defaultMuted=true;video.autoplay=!pauseVoulue;
    if(!source.hasAttribute('src')){source.src=source.dataset.src;video.load();}
    bouton.hidden=false;
    if(pauseVoulue)video.pause();
    else try{await video.play();}catch{/* Un refus d’autoplay laisse le bouton Lire disponible. */}
    if(pauseVoulue||(demande!==version&&interdit()))video.pause();
    afficher();
  }
  bouton.addEventListener('click',()=>{if(video.paused){pauseVoulue=false;synchroniser();}else{pauseVoulue=true;video.autoplay=false;video.pause();afficher();}});
  video.addEventListener('play',afficher);video.addEventListener('pause',afficher);
  video.addEventListener('error',()=>{if(erreur)return;erreur=true;synchroniser();});
  if(mouvement.addEventListener)mouvement.addEventListener('change',synchroniser);else mouvement.addListener?.(synchroniser);
  connexion?.addEventListener?.('change',synchroniser);
  synchroniser();
}
