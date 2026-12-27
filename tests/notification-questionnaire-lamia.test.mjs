import test from 'node:test';
import assert from 'node:assert/strict';
import { actionNotificationQuestionnaire, CAMPAGNE_QUESTIONNAIRE_LAMIA as CAMPAGNE, MESSAGE_QUESTIONNAIRE_LAMIA as MESSAGE, idMessageQuestionnaire, motifProfilQuestionnaire } from '../lib/notification-questionnaire-lamia.mjs';
import { QUESTIONNAIRE_VERSION } from '../lib/accompagnement-lamia.mjs';
const id=(n,p=1)=>`${p}0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const ISO='2026-12-26T19:04:31.000Z';
const personne=n=>({id:id(n),email:`membre-${n}@example.invalid`,email_confirmed_at:ISO,app_metadata:{},user_metadata:{first_name:'Membre'}});
const annonce=n=>({id:id(n,3),ref:n,user_id:id(n),email:personne(n).email,birth_date:'1994-06-15',submitted_at:'2026-12-18T12:00:00.000Z',status:'publiee',test:false,pause_at:null,bloque_at:null,matching:{autre:{conserver:true},accompagnement_lamia:{actif:true,statut:'a_voir',demande_at:'2026-12-18T12:00:00.000Z',demande_version:0,decision:'en_attente',abonnement_historique:'inchangé'}}});
const sub=n=>({id:id(n,2),user_id:id(n),pour:'membre',endpoint:`https://push.invalid/${n}`,p256dh:'publique-fictive',auth:'secret-fictif',prefs:{actu:true}});
function monde(n=3){
  const db={annonces:Array.from({length:n},(_,i)=>annonce(i+1)),push_subscriptions:Array.from({length:n},(_,i)=>sub(i+1)),couple_membres:[],confidence_questionnaires:[],confidence_threads:[],confidence_messages:[],notification_parcours_campagnes:[],notification_parcours_envois:[],platform_settings:[{key:'vapid',value:{publicKey:'publique-fictive',privateJwk:{fictif:true}}}]};
  const comptes=new Map(Array.from({length:n},(_,i)=>[id(i+1),personne(i+1)]));
  const mutations=[],lectures=[],pushes=[];let avant=null,panne=null,reponsePush=async()=>({ok:true,status:201});
  const valeur=(r,k)=>k.split(/->>|->/).reduce((v,p)=>v?.[p],r);
  function selection(path){
    const u=new URL(path,'https://fictif.invalid'),table=u.pathname.split('/').pop();assert.ok(table in db,table);
    let rows=[...db[table]];
    for(const [k,v]of u.searchParams){
      if(['select','order','limit','offset','on_conflict'].includes(k))continue;
      const m=/^(eq|in|is)\.(.*)$/.exec(v);assert.ok(m,`${k}=${v}`);
      rows=rows.filter(r=>{const x=valeur(r,k);if(m[1]==='in')return m[2].slice(1,-1).split(',').includes(String(x));if(m[1]==='is')return m[2]==='null'&&x==null;return typeof x==='object'&&x!==null?JSON.stringify(x)===m[2]:String(x)===m[2];});
    }
    if(u.searchParams.get('order')==='submitted_at.desc')rows.sort((a,b)=>String(b.submitted_at||'').localeCompare(String(a.submitted_at||'')));
    const offset=Number(u.searchParams.get('offset'))||0,limit=Number(u.searchParams.get('limit'))||rows.length;
    return{u,table,rows:rows.slice(offset,offset+limit)};
  }
  const read=async path=>{lectures.push(path);if(panne&&path.includes(panne))throw new Error('lecture');return structuredClone(selection(path).rows);};
  const call=async(path,o={})=>{
    if(path.startsWith('/auth/v1/admin/users/')){const u=comptes.get(path.split('/').pop());return Response.json(u||{},{status:u?200:404});}
    assert.ok(['POST','PATCH'].includes(o.method),'pas de requête externe ni email');
    const body=JSON.parse(o.body);mutations.push([path,structuredClone(body)]);if(avant)await avant(path,o,body);
    const {u,table,rows}=selection(path);
    if(o.method==='POST'){
      const keys=(u.searchParams.get('on_conflict')||'id').split(',');
      if(db[table].some(r=>keys.every(k=>r[k]===body[k])))return Response.json([]);
      db[table].push(structuredClone(body));return Response.json([body]);
    }
    for(const r of rows)Object.assign(r,structuredClone(body));return Response.json(rows);
  };
  const ctx={read,call,admin:true,user:{id:id(999),app_metadata:{role:'admin'}},now:()=>new Date(ISO),fetcher:async()=>{throw new Error('aucun réseau réel');},push:async(s,m)=>{pushes.push([s.endpoint,structuredClone(m)]);return reponsePush(s);}};
  const agir=async(action,b={},contexte=ctx)=>{const r=await actionNotificationQuestionnaire(action,b,contexte);return{status:r.status,...await r.json()};};
  return{db,comptes,ctx,lectures,mutations,pushes,agir,apercu:()=>agir('lamia_questionnaire_apercu'),envoyer:(reessayer=false)=>agir('lamia_questionnaire_notifier',{confirmer:CAMPAGNE.id,reessayer}),avant:fn=>{avant=fn;},panne:fragment=>{panne=fragment;},reponsePush:fn=>{reponsePush=fn;}};
}
const valide=(m,n)=>{const a=m.db.annonces[n-1],qid=id(n,5);a.matching.accompagnement_lamia={...a.matching.accompagnement_lamia,questionnaire_id:qid,questionnaire_valide_id:qid,questionnaire_valide_at:ISO};m.db.confidence_questionnaires.push({id:qid,owner_user_id:a.user_id,reponses:{version:QUESTIONNAIRE_VERSION,besoins:'Mes besoins',criteres:'Mes critères',pourquoi_lamia:'Mon choix',contexte:''}});};

test('prévisualisation ciblée : filtres métier, déduplication et in-app sans téléphone',async()=>{
  const m=monde(10);m.db.push_subscriptions=[];
  m.db.annonces[1].status='brouillon';m.db.annonces[2].pause_at=ISO;m.db.annonces[3].matching.accompagnement_lamia.decision='refuse';
  m.db.annonces[4].matching.accompagnement_lamia.statut='propose';m.comptes.get(id(6)).app_metadata.role='admin';m.comptes.get(id(7)).email_confirmed_at=null;
  m.db.couple_membres=[8,90].map(n=>({couple_id:id(1,8),user_id:id(n),couples:{id:id(1,8)}}));valide(m,9);
  m.db.annonces.push({...structuredClone(m.db.annonces[0]),id:id(100,3),ref:100});
  const r=await m.apercu();assert.equal(r.status,200);assert.equal(r.audience.comptes,2);assert.equal(r.audience.sans_push,2);assert.equal(r.audience.appareils,0);
  assert.equal(r.audience.exclus.doublon_compte,1);assert.equal(r.audience.exclus.questionnaire_deja_valide,1);assert.equal(r.audience.exclus.couple_connu,1);
  assert.equal(m.mutations.length,0);assert.equal(m.pushes.length,0);assert.doesNotMatch(JSON.stringify(r),/membre-\d|secret-fictif|endpoint|privateJwk|owner_user_id/);
});
test('ciblage fermé : mineur, pause, compte supprimé/banni/test et refus historique exclus',async()=>{
  assert.equal(motifProfilQuestionnaire({...annonce(1),birth_date:'2010-01-01'},new Date(ISO)),'majorite_non_confirmee');
  const m=monde(5);m.comptes.delete(id(1));m.comptes.get(id(2)).banned_until='2027-01-01T00:00:00Z';m.comptes.get(id(3)).app_metadata.test=true;m.db.annonces[3].bloque_at=ISO;m.db.annonces[4].matching.accompagnement_lamia.actif=false;
  assert.equal((await m.apercu()).audience.comptes,0);
});
test('aucune notification sans vraie administratrice et confirmation de version exacte',async()=>{
  const m=monde();assert.equal((await m.agir('lamia_questionnaire_apercu',{}, {...m.ctx,admin:false})).status,403);
  assert.equal((await m.agir('lamia_questionnaire_apercu',{}, {...m.ctx,user:personne(1)})).status,403);
  assert.equal((await m.agir('lamia_questionnaire_notifier',{confirmer:'autre'})).status,400);assert.equal(m.mutations.length,0);
});
test('questionnaire privé : propriétaire et disponibilité vérifiés, panne sans écriture',async()=>{
  const m=monde(1);valide(m,1);m.db.confidence_questionnaires[0].owner_user_id=id(99);
  assert.equal((await m.envoyer()).error,'questionnaire_indisponible');assert.equal(m.mutations.length,0);
  const p=monde(1);p.db.annonces[0].matching.accompagnement_lamia.questionnaire_id=id(1,5);p.panne('confidence_questionnaires?');assert.equal((await p.envoyer()).status,503);assert.equal(p.mutations.length,0);
});
test('in-app pour tous, Push selon préférences, demandes et admission inchangées',async()=>{
  const m=monde(3);m.db.push_subscriptions[1].prefs.actu=false;m.db.push_subscriptions.pop();
  const avant=structuredClone(m.db.annonces.map(a=>a.matching));let r=await m.envoyer();
  assert.equal(r.status,200);assert.equal(r.campagne.inapp.envoyes,3);assert.equal(r.campagne.push.acceptee,1);assert.equal(r.campagne.a_traiter,0);
  assert.equal(m.db.confidence_messages.length,3);assert.ok(m.db.confidence_messages.every(x=>x.ready&&x.body===MESSAGE));assert.ok(m.db.confidence_threads.every(x=>x.owner_user_id&&x.unread_visitor===1));
  for(let i=0;i<3;i++){const a=m.db.annonces[i],v={...a.matching.accompagnement_lamia};delete v.conversation_id;assert.deepEqual(v,avant[i].accompagnement_lamia);assert.deepEqual(a.matching.autre,avant[i].autre);}
  assert.ok(MESSAGE.length<8000);assert.ok(CAMPAGNE.texte.length<=200);assert.doesNotMatch(MESSAGE,/engagement de sérieux est enregistré|admission existante/);
  assert.doesNotMatch(JSON.stringify(m.mutations),/achats_unite|abonnements|engagement_at|email_envoye/);
  await m.envoyer();await m.envoyer(true);assert.equal(m.db.confidence_messages.length,3);assert.equal(m.pushes.length,1);assert.ok(m.db.confidence_threads.every(x=>x.unread_visitor===1));
});
test('lots de quatre comptes et audience figée, même si un nouveau compte arrive',async()=>{
  const m=monde(6);let r=await m.envoyer();assert.equal(r.lot,4);assert.equal(r.campagne.inapp.envoyes,4);assert.equal(r.campagne.a_traiter,2);
  m.db.annonces.push(annonce(7));m.comptes.set(id(7),personne(7));m.db.push_subscriptions.push(sub(7));
  r=await m.envoyer();assert.equal(r.campagne.total,6);assert.equal(r.campagne.inapp.envoyes,6);assert.equal(m.db.confidence_messages.length,6);
});
test('deux envois concurrents ne doublent ni message privé, ni compteur, ni Push',async()=>{
  const m=monde(3);await Promise.all([m.envoyer(),m.envoyer()]);await m.envoyer();
  assert.equal(m.db.confidence_messages.length,3);assert.ok(m.db.confidence_threads.every(t=>t.unread_visitor===1));assert.equal(m.pushes.length,3);assert.equal(new Set(m.db.confidence_messages.map(x=>x.id)).size,3);
});
test('retrait concurrent au CAS d’ancrage : aucun fil, message ni Push',async()=>{
  const m=monde(1);m.avant(async(path,o)=>{if(o.method==='PATCH'&&path.startsWith('/rest/v1/annonces?'))m.db.annonces[0].matching.accompagnement_lamia.actif=false;});
  const r=await m.envoyer();assert.equal(r.status,200);assert.equal(r.campagne.inapp.ignores,1);assert.equal(m.db.confidence_threads.length,0);assert.equal(m.db.confidence_messages.length,0);assert.equal(m.pushes.length,0);
});
test('questionnaire devenu valide après figement : compte ignoré avant tout envoi',async()=>{
  const m=monde(5);await m.envoyer();valide(m,5);const r=await m.envoyer();assert.equal(r.campagne.inapp.envoyes,4);assert.equal(r.campagne.inapp.ignores,1);assert.equal(m.pushes.length,4);
});
test('email réutilisé : aucun rapprochement avec le fil d’un autre propriétaire',async()=>{
  const m=monde(1),tid=id(1,7);m.db.annonces[0].matching.accompagnement_lamia.conversation_id=tid;
  m.db.confidence_threads.push({id:tid,owner_user_id:id(99),email:personne(1).email,channel:'conversation',unread_visitor:0,last_message_at:ISO});
  assert.equal((await m.envoyer()).error,'proprietaire_conversation');assert.equal(m.db.confidence_messages.length,0);assert.equal(m.pushes.length,0);
  const p=monde(1);p.comptes.get(id(1)).email='nouvelle@example.invalid';assert.equal((await p.apercu()).audience.comptes,0);
});
test('échec du CAS compteur : résultat incertain, aucun faux succès ni réincrément automatique',async()=>{
  const m=monde(1);let unique=true;
  m.avant(async(path,o,b)=>{if(unique&&o.method==='PATCH'&&path.startsWith('/rest/v1/confidence_threads?')&&b.unread_visitor){unique=false;m.db.confidence_threads[0].last_message_at='2026-12-26T19:05:00.000Z';}});
  let r=await m.envoyer();assert.equal(r.campagne.inapp.envoyes,0);assert.equal(r.campagne.inapp.incertains,1);assert.equal(m.db.confidence_threads[0].unread_visitor,0);assert.equal(m.pushes.length,0);
  r=await m.envoyer();assert.equal(r.campagne.inapp.incertains,1);assert.equal(m.db.confidence_threads[0].unread_visitor,0);assert.equal(m.db.confidence_messages.length,1);
});
test('message privé sans configuration Push ; aucun email ni clé générée',async()=>{
  const m=monde(1);m.db.platform_settings=[];const r=await m.envoyer();assert.equal(r.status,200);assert.equal(r.push_configure,false);assert.equal(r.campagne.inapp.envoyes,1);assert.equal(m.pushes.length,0);assert.equal(m.db.platform_settings.length,0);
});
test('Push : succès conservés, retry explicite des seuls HTTP confirmés, incertains non rejoués',async()=>{
  const m=monde(3);m.reponsePush(async s=>{if(s.endpoint.endsWith('/1'))return{ok:false,status:503};if(s.endpoint.endsWith('/2'))throw new Error('réseau');return{ok:true,status:201};});
  let r=await m.envoyer();assert.equal(r.campagne.inapp.envoyes,3);assert.equal(r.campagne.push.echec,1);assert.equal(r.campagne.push.incertaine,1);assert.equal(r.campagne.push.acceptee,1);
  await m.envoyer();assert.equal(m.pushes.length,3);m.reponsePush(async()=>({ok:true,status:201}));r=await m.envoyer(true);assert.equal(m.pushes.length,4);assert.equal(r.campagne.push.acceptee,2);assert.equal(r.campagne.push.incertaine,1);assert.ok(m.db.confidence_threads.every(t=>t.unread_visitor===1));
});
test('contenu de message stable vérifié avant comptage et campagne incompatible refusée',async()=>{
  const m=monde(1);await m.envoyer();m.db.confidence_messages[0].body='Autre contenu';assert.equal((await m.apercu()).error,'campagne_incompatible');
  assert.equal(idMessageQuestionnaire(id(1),id(1,7)),idMessageQuestionnaire(id(1),id(1,7)));
});
test('profil courant avant filtrage : ne pas notifier un ancien actif quand le nouveau est retiré ou validé',async()=>{
  const m=monde(1),nouveau={...annonce(1),id:id(101,3),submitted_at:'2026-12-25T10:00:00.000Z',matching:{accompagnement_lamia:{actif:false}}};
  m.db.annonces.push(nouveau);assert.equal((await m.apercu()).audience.comptes,0);await m.envoyer();assert.equal(m.db.confidence_messages.length,0);
  const p=monde(1);p.db.annonces.push({...annonce(1),id:id(101,3),submitted_at:'2026-12-25T10:00:00.000Z'});valide(p,2);
  assert.equal((await p.apercu()).audience.comptes,0);assert.equal(p.mutations.length,0);
});
test('profil remplacé après audience figée : l’ancien destinataire devient ignoré',async()=>{
  const m=monde(5);await m.envoyer();m.db.annonces.push({...annonce(5),id:id(105,3),submitted_at:'2026-12-25T10:00:00.000Z',matching:{accompagnement_lamia:{actif:false}}});
  const r=await m.envoyer();assert.equal(r.campagne.inapp.envoyes,4);assert.equal(r.campagne.inapp.ignores,1);assert.equal(m.db.confidence_messages.length,4);
});
test('fil legacy owner NULL déjà ancré : aperçu sans mutation puis revendication OCC et un seul message',async()=>{
  const m=monde(1),tid=id(1,7);m.db.annonces[0].matching.accompagnement_lamia.conversation_id=tid;
  m.db.confidence_threads.push({id:tid,owner_user_id:null,email:personne(1).email,channel:'conversation',unread_visitor:2,last_message_at:'2026-12-20T00:00:00.000Z'});
  let r=await m.apercu();assert.equal(r.status,200);assert.equal(r.audience.comptes,1);assert.equal(m.mutations.length,0);
  r=await m.envoyer();assert.equal(r.status,200);assert.equal(r.campagne.inapp.envoyes,1);assert.equal(m.db.confidence_threads.length,1);assert.equal(m.db.confidence_threads[0].owner_user_id,id(1));assert.equal(m.db.confidence_threads[0].unread_visitor,3);
  await m.envoyer();assert.equal(m.db.confidence_messages.length,1);assert.equal(m.db.confidence_threads[0].unread_visitor,3);assert.equal(m.pushes.length,1);
  assert.ok(m.mutations.some(([path])=>path.includes('owner_user_id=is.null')));assert.ok(m.db.confidence_messages.every(x=>x.body===MESSAGE));
});
test('aucune reprise globale par email : un fil legacy non ancré reste inchangé',async()=>{
  const m=monde(1),tid=id(1,7);m.db.confidence_threads.push({id:tid,owner_user_id:null,email:personne(1).email,channel:'conversation',unread_visitor:0,last_message_at:ISO});
  const r=await m.envoyer();assert.equal(r.status,200);assert.equal(r.campagne.inapp.envoyes,1);assert.equal(m.db.confidence_threads.find(t=>t.id===tid).owner_user_id,null);assert.notEqual(m.db.confidence_messages[0].thread_id,tid);
});
test('retrait après réservation du message : brouillon non publié, aucun compteur ni Push',async()=>{
  const m=monde(1);m.avant(async(path,o)=>{if(o.method==='POST'&&path.startsWith('/rest/v1/confidence_messages?'))m.db.annonces[0].matching.accompagnement_lamia.actif=false;});
  const r=await m.envoyer();assert.equal(r.status,200);assert.equal(r.campagne.inapp.envoyes,0);assert.equal(r.campagne.inapp.ignores,1);assert.equal(m.db.confidence_threads[0].unread_visitor,0);assert.equal(m.db.confidence_messages[0].ready,false);assert.equal(m.pushes.length,0);
});
test('cohorte simulée de trente demandes legacy : trente messages, neuf Push, vingt-et-un sans téléphone',async()=>{
  const m=monde(30);m.db.push_subscriptions=m.db.push_subscriptions.slice(0,9);
  for(let n=1;n<=30;n++){const tid=id(n,7);m.db.annonces[n-1].matching.accompagnement_lamia.conversation_id=tid;m.db.confidence_threads.push({id:tid,owner_user_id:null,email:personne(n).email,channel:'conversation',unread_visitor:0,last_message_at:'2026-12-20T00:00:00.000Z'});}
  const apercu=await m.apercu();assert.equal(apercu.audience.comptes,30);assert.equal(apercu.audience.appareils,9);assert.equal(apercu.audience.sans_push,21);assert.equal(m.mutations.length,0);
  let r;for(let i=0;i<8;i++){r=await m.envoyer();assert.equal(r.status,200);assert.ok(r.lot<=4);}
  assert.equal(r.campagne.inapp.envoyes,30);assert.equal(r.campagne.push.acceptee,9);assert.equal(r.campagne.a_traiter,0);assert.equal(m.db.confidence_messages.length,30);assert.equal(m.pushes.length,9);assert.ok(m.db.confidence_threads.every(t=>t.unread_visitor===1&&t.owner_user_id));
});
test('PostgREST : le timestamp canonique +00:00 confirme le compteur et publie le message une seule fois',async()=>{
  const m=monde(1),call=m.ctx.call;
  m.ctx.call=async(path,o={})=>{
    const r=await call(path,o);
    if(o.method==='PATCH'&&path.startsWith('/rest/v1/confidence_threads?')&&JSON.parse(o.body).unread_visitor){
      const rows=await r.json();return Response.json(rows.map(x=>({...x,last_message_at:x.last_message_at.replace(/Z$/,'+00:00')})));
    }
    return r;
  };
  let r=await m.envoyer();assert.equal(r.status,200);assert.equal(r.campagne.inapp.envoyes,1);assert.equal(r.campagne.inapp.incertains,0);assert.equal(r.campagne.push.acceptee,1);assert.equal(m.db.confidence_messages[0].ready,true);assert.equal(m.db.confidence_threads[0].unread_visitor,1);
  await m.envoyer();assert.equal(m.db.confidence_messages.length,1);assert.equal(m.db.confidence_threads[0].unread_visitor,1);assert.equal(m.pushes.length,1);
});
test('confirmation du compteur : horodatage invalide/différent, mauvais id ou mauvais compte restent refusés',async()=>{
  for(const changer of [x=>({...x,last_message_at:'invalide'}),x=>({...x,last_message_at:'2026-12-27T00:00:00+00:00'}),x=>({...x,id:id(999,7)}),x=>({...x,unread_visitor:x.unread_visitor+1})]){
    const m=monde(1),call=m.ctx.call;
    m.ctx.call=async(path,o={})=>{const r=await call(path,o);if(o.method==='PATCH'&&path.startsWith('/rest/v1/confidence_threads?')&&JSON.parse(o.body).unread_visitor)return Response.json((await r.json()).map(changer));return r;};
    const r=await m.envoyer();assert.equal(r.status,200);assert.equal(r.campagne.inapp.envoyes,0);assert.equal(r.campagne.inapp.incertains,1);assert.equal(m.db.confidence_messages[0].ready,false);assert.equal(m.pushes.length,0);
  }
});
