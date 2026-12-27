import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { CAMPAGNE_QUESTIONNAIRE_LAMIA, MESSAGE_QUESTIONNAIRE_LAMIA } from '../lib/notification-questionnaire-lamia.mjs';
const code=(await readFile(new URL('../public/notification-questionnaire-lamia-admin.js',import.meta.url),'utf8')).replace(/^export /gm,'');
const contexte=vm.createContext({});vm.runInContext(code,contexte);
const bilan=(extra={})=>({existe:true,total:3,inapp:{envoyes:0,incertains:0,ignores:0,a_traiter:3},push:{total:1,acceptee:0,echec:0,expiree:0,ignoree:0,en_cours:0,incertaine:0,a_traiter:1},a_traiter:3,...extra});
const apercu=(extra={})=>({ok:true,notification:{...CAMPAGNE_QUESTIONNAIRE_LAMIA,message_prive:MESSAGE_QUESTIONNAIRE_LAMIA},audience:{comptes:3,appareils:1,comptes_push:1,sans_push:2,exclus:{}},campagne:bilan({existe:false,total:0,a_traiter:0}),push_configure:true,...extra});
const differer=()=>{let resolve;const promise=new Promise(ok=>{resolve=ok;});return{promise,resolve};};
function ecran(appel){
  const elements=new Map(),attributs=new Map();let authCallback;
  for(const nom of ['apercu','envoi','reessayer','contenu','statut'])elements.set(`[data-notif-questionnaire-${nom}]`,{disabled:false,hidden:false,innerHTML:'',textContent:'',ecouteurs:new Map(),addEventListener(type,fn){this.ecouteurs.set(type,fn);}});
  const carte={querySelector:s=>elements.get(s),setAttribute:(k,v)=>attributs.set(k,v)};
  const ui=contexte.monterNotificationQuestionnaire({appel,racine:{querySelector:()=>carte},auth:{onAuthStateChange(fn){authCallback=fn;return{data:{subscription:{unsubscribe(){}}}};}}});
  const el=nom=>elements.get(`[data-notif-questionnaire-${nom}]`);
  return{ui,el,attributs,clic:nom=>el(nom).ecouteurs.get('click')(),auth:s=>authCallback('CHANGEMENT',s)};
}
test('UI : aucun appel automatique, aperçu indispensable, message complet et sans Push inclus',async()=>{
  const appels=[],e=ecran(async b=>{appels.push(b);return apercu();});
  assert.equal(appels.length,0);assert.equal(e.el('envoi').disabled,true);await e.clic('envoi');assert.equal(appels.length,0);
  await e.clic('apercu');assert.equal(appels[0].action,'lamia_questionnaire_apercu');assert.equal(e.el('envoi').disabled,false);
  assert.match(e.el('contenu').innerHTML,/Ta demande à Lamia évolue/);assert.match(e.el('contenu').innerHTML,/2 sans Push/);assert.match(e.el('contenu').innerHTML,/trois réponses/);assert.match(e.el('contenu').innerHTML,/quatrième réponse/);assert.match(e.el('contenu').innerHTML,/Aucun achat ni admission/);
});
test('UI : un clic envoie des lots bornés, doubles clics bloqués, compteurs distincts',async()=>{
  const attente=differer(),appels=[];let envois=0;
  const e=ecran(async b=>{appels.push(structuredClone(b));if(b.action==='lamia_questionnaire_apercu')return apercu();envois++;return envois===1?attente.promise:apercu({campagne:bilan({inapp:{envoyes:3,incertains:0,ignores:0,a_traiter:0},push:{total:1,acceptee:1,echec:0,expiree:0,ignoree:0,en_cours:0,incertaine:0,a_traiter:0},a_traiter:0}),lot:1});});
  await e.clic('apercu');const envoi=e.clic('envoi');await Promise.resolve();assert.equal(e.el('envoi').disabled,true);await e.clic('envoi');assert.equal(envois,1);
  attente.resolve(apercu({campagne:bilan({inapp:{envoyes:2,incertains:0,ignores:0,a_traiter:1},a_traiter:1}),lot:2}));await envoi;
  assert.equal(envois,2);assert.equal(e.el('envoi').disabled,true);assert.ok(appels.slice(1).every(b=>b.action==='lamia_questionnaire_notifier'&&b.confirmer===CAMPAGNE_QUESTIONNAIRE_LAMIA.id&&!b.reessayer));
  assert.match(e.el('contenu').innerHTML,/Messages privés :/);assert.match(e.el('contenu').innerHTML,/Push accepté ne prouve ni son affichage ni sa lecture/);
});
test('UI : panne Push ne bloque pas les messages privés, retry explicite un seul lot',async()=>{
  const appels=[],etat=bilan({inapp:{envoyes:3,incertains:0,ignores:0,a_traiter:0},push:{total:1,acceptee:0,echec:1,expiree:0,ignoree:0,en_cours:0,incertaine:0,a_traiter:0},a_traiter:0});
  const e=ecran(async b=>{appels.push(b);return apercu({campagne:etat,lot:1});});await e.clic('apercu');assert.equal(e.el('reessayer').hidden,false);await e.clic('reessayer');assert.equal(appels.length,2);assert.equal(appels[1].reessayer,true);
  const p=ecran(async()=>apercu({push_configure:false}));await p.clic('apercu');assert.equal(p.el('envoi').disabled,false);assert.equal(p.el('reessayer').disabled,true);assert.match(p.el('contenu').innerHTML,/messages privés peuvent être préparés/);
});
test('UI : une déconnexion annule le résultat tardif et empêche tout envoi',async()=>{
  const attente=differer(),e=ecran(()=>attente.promise);e.auth({user:{id:'administratrice',app_metadata:{role:'admin'}}});
  const demande=e.clic('apercu');e.auth(null);attente.resolve(apercu());await demande;
  assert.equal(e.el('contenu').innerHTML,'');assert.equal(e.el('envoi').disabled,true);assert.equal(e.el('reessayer').hidden,true);
});
test('UI : un résultat incertain et un lot sans progression ne sont pas bouclés',async()=>{
  const etat=bilan({inapp:{envoyes:2,incertains:1,ignores:0,a_traiter:0},push:{total:1,acceptee:1,echec:0,expiree:0,ignoree:0,en_cours:0,incertaine:0,a_traiter:0},a_traiter:0});
  let appels=0;const e=ecran(async b=>{appels++;return b.action==='lamia_questionnaire_apercu'?apercu():apercu({campagne:etat,lot:3});});
  await e.clic('apercu');await e.clic('envoi');assert.equal(appels,2);assert.equal(e.el('envoi').disabled,true);assert.match(e.el('contenu').innerHTML,/1 résultat\(s\) à vérifier/);
  let loops=0;const p=ecran(async()=>{loops++;return apercu({campagne:bilan(),lot:3});});await p.clic('apercu');await p.clic('envoi');assert.equal(loops,2);assert.match(p.el('statut').textContent,/n’a pas progressé/);
});
