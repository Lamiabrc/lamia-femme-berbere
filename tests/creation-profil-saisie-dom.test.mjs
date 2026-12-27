import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { creerCreationProfilCompte, comparerIdentitePreparee } from '../public/creation-profil-compte.mjs';

const source=(await readFile(new URL('../public/fiches-admin.js',import.meta.url),'utf8')).replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const compte=(id=A,extra={})=>({id,prenom:'Membre de recette',profil:{real_first_name:'Membre de recette',gender:'femme',birth_date:'1990-01-01',city:'Ville du compte',country:'France'},annonces:[],fiches:[],...extra});
const differe=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return{promise,resolve};};
function element(extra={}){
  return{value:'',name:'',type:'',disabled:false,hidden:false,textContent:'',innerHTML:'',dataset:{},listeners:new Map(),
    addEventListener(type,fn){this.listeners.set(type,[...(this.listeners.get(type)||[]),fn]);},
    fire(type,event={}){return Promise.all((this.listeners.get(type)||[]).map(fn=>fn({target:this,preventDefault(){},...event})));},
    querySelectorAll(){return[];},insertAdjacentHTML(){},scrollIntoView(){},closest(){return this;},...extra};
}
function ecran({lister,creer}={}){
  let comptes=[compte(),compte(B)],session='admin-recette';const appels=[];
  const commun=new Map(),liste=new Map(),dans=(m,s)=>{if(!m.has(s))m.set(s,element());return m.get(s);};
  const champs=Object.fromEntries(['lien_reseau','genre','age','pays','ville','profil','recherche'].map(name=>[name,element({name,type:name==='genre'||name==='pays'?'select-one':'text'})]));
  const submit=element({type:'submit'}),suivant=element({type:'button'}),precedent=element({type:'button'}),controls=[...Object.values(champs),submit,suivant,precedent];
  const form=element({elements:champs,resets:0,reportValidity:()=>true,
    querySelector:s=>s==='[type="submit"]'?submit:dans(commun,s),querySelectorAll:()=>controls,
    reset(){this.resets++;for(const c of controls)c.value='';void this.fire('reset');}});
  commun.set('[data-fiche-admin]',form);
  const panel=element({querySelector:s=>s==='[data-fiche-plus]'||s==='[data-fiche-plus-cherche]'?null:dans(commun,s)}),listePanel=element({querySelector:s=>dans(liste,s)});
  class DonneesFormulaire{
    constructor(){this.valeurs=Object.values(champs).filter(c=>!c.disabled).map(c=>[c.name,c.value]);}
    [Symbol.iterator](){return this.valeurs[Symbol.iterator]();}get(n){return this.valeurs.find(([k])=>k===n)?.[1]??null;}getAll(n){return this.valeurs.filter(([k])=>k===n).map(([,v])=>v);}
  }
  const contexte=vm.createContext({document:{querySelector:s=>s==='[data-panel="creer-profil"]'?panel:listePanel},FormData:DonneesFormulaire,
    creerCreationProfilCompte,comparerIdentitePreparee,etapesFiche(){},effacerRechercheReseau(){},chercherReseau(){},lireCreation:()=>({}),O:{},lib:x=>x});
  vm.runInContext(source,contexte);
  const ui=contexte.monterFichesAdmin({appel:async b=>{appels.push(b);return creer?creer(b):{ok:true,ref:321};},creation:{
    session:()=>session,listerComptes:()=>lister?lister():comptes,ouvrirCompte(){},voirProfil(){},apresCreation(){}}});
  const select=dans(commun,'[data-creation-compte]');
  return{ui,champs,submit,suivant,precedent,form,appels,select,aide:dans(commun,'[data-creation-compte-statut]'),actions:dans(commun,'[data-creation-compte-actions]'),titre:dans(commun,'[data-fiche-apercu-titre]'),
    choisir:async id=>{select.value=id;await select.fire('change');},cliquer:selector=>panel.fire('click',{target:{closest:s=>s===selector?{dataset:{}}:null}}),comptes:v=>{comptes=v;},logout:()=>{session=null;ui.effacer();}};
}

test('DOM : saisie et navigation possibles sans compte et pendant le chargement, enregistrement bloqué',async()=>{
  const lecture=differe(),e=ecran({lister:()=>lecture.promise});
  for(const name of['profil','recherche','ville','pays','genre','age'])assert.equal(e.champs[name].disabled,false,name);
  assert.equal(e.suivant.disabled,false);assert.equal(e.precedent.disabled,false);
  assert.equal(e.submit.disabled,true);
  assert.match(e.aide.textContent,/Tu peux préparer le profil/);
  e.champs.profil.value='Texte préparé avant le compte';
  await e.form.fire('submit');assert.equal(e.appels.length,0);
  const ouverture=e.ui.ouvrirCreation();
  assert.equal(e.champs.profil.disabled,false);assert.equal(e.suivant.disabled,false);assert.equal(e.submit.disabled,true);
  lecture.resolve([compte()]);await ouverture;
  assert.equal(e.champs.profil.value,'Texte préparé avant le compte');
});

test('DOM : premier choix et même compte préservent les textes, ville et pays ; un autre compte réinitialise',async()=>{
  const e=ecran();e.champs.profil.value='Présentation préparée';e.champs.recherche.value='Recherche préparée';e.champs.ville.value='Ville saisie';e.champs.pays.value='Belgique';
  await e.ui.ouvrirCreation();await e.choisir(A);
  assert.equal(e.form.resets,0);assert.equal(e.champs.profil.value,'Présentation préparée');assert.equal(e.champs.recherche.value,'Recherche préparée');assert.equal(e.champs.ville.value,'Ville saisie');assert.equal(e.champs.pays.value,'Belgique');assert.equal(e.submit.disabled,false);
  await e.choisir(A);await e.ui.ouvrirCreation(A);
  assert.equal(e.form.resets,0);assert.equal(e.champs.profil.value,'Présentation préparée');assert.equal(e.champs.ville.value,'Ville saisie');
  await e.choisir('');await e.choisir(B);
  assert.equal(e.form.resets,1);assert.equal(e.champs.profil.value,'');assert.equal(e.champs.recherche.value,'');assert.equal(e.champs.ville.value,'Ville du compte');assert.equal(e.champs.pays.value,'France');
});

test('DOM : compte incomplet permet la préparation ; profil existant garde les champs et la création bloqués',async()=>{
  const e=ecran();e.comptes([compte(A,{prenom:'',profil:{}}),compte(B,{annonces:[{ref:789}]})]);
  await e.ui.ouvrirCreation();await e.choisir(A);
  assert.equal(e.champs.profil.disabled,false);assert.equal(e.suivant.disabled,false);assert.equal(e.submit.disabled,true);
  await e.form.fire('submit');assert.equal(e.appels.length,0);
  await e.choisir(B);assert.equal(e.champs.profil.disabled,true);assert.equal(e.suivant.disabled,true);assert.equal(e.submit.disabled,true);
  await e.form.fire('submit');assert.equal(e.appels.length,0);
});

test('DOM : envoi et succès verrouillent la saisie ; déconnexion efface le texte préparé',async()=>{
  const envoi=differe(),e=ecran({creer:()=>envoi.promise});
  await e.ui.ouvrirCreation();await e.choisir(A);e.champs.profil.value='Présentation de recette';e.champs.recherche.value='Recherche de recette';
  const soumission=e.form.fire('submit');await Promise.resolve();
  assert.equal(e.champs.profil.disabled,true);assert.equal(e.suivant.disabled,true);assert.equal(e.submit.disabled,true);
  envoi.resolve({ok:true,ref:321});await soumission;
  assert.equal(e.appels.length,1);assert.equal(e.appels[0].user_id,A);assert.equal(e.appels[0].profil.profil,'Présentation de recette');assert.equal(e.champs.profil.disabled,true);
  e.logout();assert.equal(e.champs.profil.value,'');assert.equal(e.champs.recherche.value,'');assert.equal(e.select.value,'');assert.equal(e.submit.disabled,true);
});

test('DOM : genre, âge et pays préparés restent saisis ; un écart bloque sans POST et l’utilisation du compte est explicite',async()=>{
  const e=ecran();e.champs.genre.value='homme';e.champs.age.value='44';e.champs.pays.value='Belgique';e.champs.profil.value='Texte conservé';
  await e.ui.ouvrirCreation();await e.choisir(A);
  assert.equal(e.champs.genre.value,'homme');assert.equal(e.champs.age.value,'44');assert.equal(e.champs.pays.value,'Belgique');assert.equal(e.submit.disabled,true);
  assert.match(e.aide.textContent,/Préparation : Homme · 44 ans/);assert.match(e.aide.textContent,/Compte de/);assert.match(e.actions.innerHTML,/Utiliser le genre et l’âge du compte|Corriger ses informations/);
  assert.equal(e.titre.textContent,'Un homme · 44 ans');
  await e.form.fire('submit');assert.equal(e.appels.length,0);
  await e.cliquer('[data-creation-identite-compte]');
  assert.equal(e.champs.genre.value,'femme');assert.equal(Number(e.champs.age.value),new Date().getUTCFullYear()-1990);assert.equal(e.champs.pays.value,'Belgique');assert.equal(e.champs.profil.value,'Texte conservé');assert.equal(e.submit.disabled,false);
  await e.form.fire('submit');assert.equal(e.appels.length,1);assert.equal(e.appels[0].profil.pays,'Belgique');assert.equal(e.appels[0].identite_preparee.genre,'femme');assert.equal('genre' in e.appels[0].profil,false);assert.equal('age' in e.appels[0].profil,false);
});

test('DOM : comparaison actualisée à la frappe sans repeindre les comptes ; retour de correction conserve les trois valeurs',async()=>{
  const e=ecran();await e.ui.ouvrirCreation();await e.choisir(A);
  let html=e.select.innerHTML,repeintures=0;Object.defineProperty(e.select,'innerHTML',{get:()=>html,set:v=>{repeintures++;html=v;}});
  e.champs.genre.value='homme';e.champs.age.value='40';e.champs.pays.value='Belgique';
  await e.form.fire('input',{target:e.champs.age});
  assert.equal(repeintures,0);assert.equal(e.submit.disabled,true);assert.equal(e.champs.genre.value,'homme');assert.equal(e.champs.age.value,'40');assert.equal(e.champs.pays.value,'Belgique');assert.equal(e.titre.textContent,'Un homme · 40 ans');
  const annee=new Date().getUTCFullYear()-40;e.comptes([compte(A,{profil:{real_first_name:'Membre de recette',gender:'homme',birth_date:`${annee}-01-01`,country:'France',city:'Ville modifiée'}})]);
  await e.ui.ouvrirCreation(A);
  assert.equal(e.form.resets,0);assert.equal(e.champs.genre.value,'homme');assert.equal(e.champs.age.value,'40');assert.equal(e.champs.pays.value,'Belgique');assert.equal(e.submit.disabled,false);
});
