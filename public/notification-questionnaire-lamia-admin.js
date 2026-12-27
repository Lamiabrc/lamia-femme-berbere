const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const ERREURS = {
  forbidden: 'Reconnecte-toi avec ton compte administratrice.',
  questionnaire_indisponible: 'Les questionnaires n’ont pas pu être vérifiés. Aucun nouveau lot n’est autorisé.',
  proprietaire_conversation: 'Le propriétaire d’une conversation doit être vérifié avant de continuer.',
  campagne_incompatible: 'Le contenu ou l’audience enregistrés ne correspondent pas à cette campagne. Aucun nouvel envoi.',
  journal_indisponible: 'Le résultat n’a pas pu être confirmé dans le journal. Actualise avant de continuer.',
  push_non_configure: 'La configuration Push est indisponible. Les messages privés déjà confirmés sont conservés.',
};
export function rendreBilanQuestionnaire(c) {
  if (!c?.existe) return '<p>Cette campagne n’a pas encore commencé.</p>';
  const i=c.inapp, p=c.push;
  return `<p>Audience figée : <strong>${esc(c.total)} comptes</strong>.</p><ul><li>Messages privés : <strong>${esc(i.envoyes)} confirmé(s)</strong>, ${esc(i.a_traiter)} à préparer, ${esc(i.ignores)} devenu(s) non admissible(s), ${esc(i.incertains)} résultat(s) à vérifier.</li><li>Push : ${esc(p.acceptee)} accepté(s) par le service, ${esc(p.a_traiter)} à traiter, ${esc(p.echec)} échec(s) confirmé(s), ${esc(p.expiree)} expiré(s), ${esc(p.ignoree)} ignoré(s), ${esc(p.en_cours)} en cours, ${esc(p.incertaine)} incertain(s).</li></ul><p class="aide">Un Push accepté ne prouve ni son affichage ni sa lecture. Les messages privés et Push incertains ne sont pas renvoyés automatiquement. Aucun email.</p>`;
}
export function monterNotificationQuestionnaire({ appel, racine=document, auth=null }) {
  const carte=racine.querySelector('[data-notification-questionnaire]');
  if (!carte) return { effacer(){} };
  const $=s=>carte.querySelector(s);
  let apercu=null, occupe=false, generation=0, compte;
  const dire=t=>{ $('[data-notif-questionnaire-statut]').textContent=t; };
  const regler=()=>{
    carte.setAttribute('aria-busy',String(occupe));
    $('[data-notif-questionnaire-apercu]').disabled=occupe;
    $('[data-notif-questionnaire-envoi]').disabled=occupe||!apercu||!(apercu.campagne.existe?apercu.campagne.a_traiter:apercu.audience.comptes);
    $('[data-notif-questionnaire-reessayer]').hidden=!(apercu?.campagne?.push?.echec>0);
    $('[data-notif-questionnaire-reessayer]').disabled=occupe||!apercu?.push_configure;
  };
  function afficher(){
    const n=apercu.notification,a=apercu.audience;
    $('[data-notif-questionnaire-contenu]').innerHTML=`<h3>${esc(n.titre)}</h3><p>${esc(n.texte)}</p><p><a href="${esc(n.lien)}" target="_blank" rel="noopener">Vérifier le lien vers le questionnaire</a></p><details><summary>Lire le message privé complet</summary><p style="white-space:pre-line">${esc(n.message_prive)}</p></details><p>Admissibles actuellement : <strong>${esc(a.comptes)} comptes</strong>, dont ${esc(a.comptes_push)} avec Push autorisé (${esc(a.appareils)} appareils) et ${esc(a.sans_push)} sans Push. Le message privé est prévu dans les deux cas.</p><p class="aide">Demandes existantes à traiter seulement, comptes réels confirmés, questionnaires déjà validés et couples connus exclus. Les refus d’actualités sont respectés pour le Push. Aucun achat ni admission n’est modifié.</p>${Object.keys(a.exclus||{}).length?`<p class="aide">Exclusions : ${Object.entries(a.exclus).map(([k,v])=>`${esc(k)} : ${esc(v)}`).join(' · ')}</p>`:''}${!apercu.push_configure?'<p class="aide">Push indisponible : les messages privés peuvent être préparés ; les Push ne partiront pas.</p>':''}${rendreBilanQuestionnaire(apercu.campagne)}`;
    regler();
  }
  const valide=r=>r?.ok===true&&r.notification?.id&&typeof r.notification.message_prive==='string'&&r.audience&&r.campagne?.inapp&&r.campagne?.push;
  async function charger(){
    if(occupe)return;const g=++generation;occupe=true;regler();dire('Vérification des demandes, comptes et questionnaires…');
    try{const r=await appel({action:'lamia_questionnaire_apercu'});if(g!==generation)return;if(!valide(r))throw new Error('apercu');apercu=r;afficher();dire('Prévisualisation prête. Aucun message envoyé.');}
    catch(e){if(g===generation){apercu=null;dire(ERREURS[e.code]||'La prévisualisation est indisponible. Aucun nouvel envoi lancé.');}}
    finally{if(g===generation){occupe=false;regler();}}
  }
  async function envoyer(reessayer=false){
    if(occupe||!apercu||reessayer&&!apercu.push_configure)return;
    const g=++generation;occupe=true;regler();
    try{
      do{
        const avant=JSON.stringify(apercu.campagne);dire(reessayer?'Reprise d’un lot d’échecs Push confirmés…':'Messages privés et Push en cours, par lots de quatre comptes maximum…');
        const r=await appel({action:'lamia_questionnaire_notifier',confirmer:apercu.notification.id,reessayer});
        if(g!==generation)return;if(!valide(r))throw new Error('envoi');apercu=r;afficher();
        if(reessayer||!r.lot||!r.campagne.a_traiter)break;
        if(avant===JSON.stringify(r.campagne)){dire('Ce lot n’a pas progressé. Actualise la prévisualisation avant de réessayer.');return;}
      }while(g===generation);
      dire('Journal actualisé. Consulte les messages privés confirmés, les Push et les résultats à vérifier.');
    }catch(e){if(g===generation)dire(ERREURS[e.code]||'Le résultat du lot n’est pas confirmé. Actualise la prévisualisation ; aucun renvoi automatique de ce lot.');}
    finally{if(g===generation){occupe=false;regler();}}
  }
  function effacer(){generation++;apercu=null;occupe=false;$('[data-notif-questionnaire-contenu]').innerHTML='';dire('');regler();}
  const abonnement=auth?.onAuthStateChange?.((_event,s)=>{
    const nouveau=s?.user?.app_metadata?.role==='admin'?s.user.id:null;
    if(nouveau!==compte){compte=nouveau;effacer();}
  });
  $('[data-notif-questionnaire-apercu]').addEventListener('click',charger);
  $('[data-notif-questionnaire-envoi]').addEventListener('click',()=>envoyer());
  $('[data-notif-questionnaire-reessayer]').addEventListener('click',()=>envoyer(true));
  regler();
  return {charger,effacer,detruire(){effacer();abonnement?.data?.subscription?.unsubscribe?.();}};
}
