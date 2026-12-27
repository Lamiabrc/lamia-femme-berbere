import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import vm from 'node:vm';

const build=await readFile(new URL('../build/build.mjs',import.meta.url),'utf8');
const espace=await readFile(new URL('../src/espace.js',import.meta.url),'utf8');
const maison=await readFile(new URL('../src/maison.js',import.meta.url),'utf8');
const contexte=vm.createContext({});
vm.runInContext(build.slice(build.indexOf('function enTeteCelib('),build.indexOf('const CHOIX_RENCONTRES')),contexte);
const onglets=['decouvrir','matchs','discussions','lives','profil'];

test('Mon espace retrouve le bandeau et les cinq onglets, avec les liens et compteurs existants',()=>{
  const html=contexte.enTeteCelib('coeurs',true);
  assert.match(html,/<img data-tayri-hero src="\/images\/celib\/hero-femme.webp"/);
  assert.match(html,/<p class="tayri-hero" data-vue-home>/);
  assert.equal((html.match(/data-tayri-img=/g)||[]).length,5);
  for(const image of onglets)assert.ok(html.includes(`data-tayri-img="${image}"`));
  for(const href of['/rencontres/swipe/','#coeurs-envoyes','#discussion','/salon/','#mon-profil'])assert.ok(html.includes(`href="${href}"`));
  assert.equal((html.match(/aria-current="page"/g)||[]).length,1);
  for(const nom of['coeurs','discussion','profil'])assert.ok(html.includes(`data-app-badge="${nom}" hidden`));
});

test('le changement de genre utilise de nouveau les médias réellement présents',async()=>{
  const hero={src:''},images=onglets.map(nom=>({src:'',dataset:{tayriImg:nom}})),classes=new Map(),stockage=new Map();
  const c=vm.createContext({localStorage:{setItem:(k,v)=>stockage.set(k,v)},document:{body:{classList:{toggle:(k,v)=>classes.set(k,v),contains:()=>false}},querySelector:()=>hero,querySelectorAll:()=>images}});
  vm.runInContext(espace.slice(espace.indexOf('function themeCelib('),espace.indexOf('{ let g = null')),c);
  for(const genre of['homme','femme']){
    c.themeCelib(genre);
    assert.equal(hero.src,`/images/celib/hero-${genre}.webp`);
    assert.equal(classes.get(`tayri-${genre}`),true);assert.equal(stockage.get('lfb-mon-genre'),genre);
    for(let i=0;i<images.length;i++)assert.equal(images[i].src,`/images/celib/onglet-${onglets[i]}-${genre}.webp`);
    for(const src of[hero.src,...images.map(i=>i.src)])assert.ok((await stat(new URL('../public'+src,import.meta.url))).size>0);
  }
});

test('la restauration ne modifie pas le gabarit du swipe ni ses destinations',()=>{
  const html=contexte.enTeteCelib('decouvrir');
  assert.doesNotMatch(html,/data-tayri-hero|data-tayri-img/);
  assert.match(html,/<h1>Découvrir les profils<\/h1>/);
  assert.ok(html.includes('href="/mon-espace/#coeurs-envoyes"'));
  assert.ok(html.includes('href="/mon-espace/#discussion"'));
  assert.equal((html.match(/realisme-icone/g)||[]).length,5);
});

test('les deux synchronisations gardent le bandeau de l’admin en duo et respectent le parcours couple des membres',()=>{
  const debut=espace.indexOf('  const couple = lireCouple(',espace.indexOf('async function render()'));
  const rendu=espace.slice(debut,espace.indexOf('\n  if (session && !recovering',debut));
  const debutMenu=maison.indexOf('    const montrer = (v, duo = false) =>');
  const menu=maison.slice(debutMenu,maison.indexOf('    const depuisCache =',debutMenu));
  for(const{role,duo,cache}of[{role:'admin',duo:true,cache:false},{role:'membre',duo:true,cache:true},{role:'membre',duo:false,cache:false},{role:'admin',duo:false,cache:false}]){
    const session={user:{id:'compte-recette',app_metadata:{role}}},tete={hidden:!cache},liens=[{hidden:true},{hidden:true}];
    const c=vm.createContext({session,lireCouple:()=>({duo}),document:{querySelector:()=>tete},sessionLocale:()=>session,liens,duo});
    vm.runInContext(rendu,c);assert.equal(tete.hidden,cache,`render : ${role}, duo=${duo}`);
    tete.hidden=!cache;
    vm.runInContext(menu+'\nmontrer(true, duo);',c);assert.equal(tete.hidden,cache,`menuCouple : ${role}, duo=${duo}`);
    assert.ok(liens.every(l=>l.hidden===false),'le lien Notre couple reste visible pour un espace existant');
  }
});

test('la charte suit la personne : rose par défaut, bleu pour un homme, couple à part',async()=>{
  const css=await readFile(new URL('../src/charte-lamia.css',import.meta.url),'utf8');
  for(const u of['charte-homme','charte-couple'])assert.match(css,new RegExp(`body\\.tayri-shell\\.${u} \\{`));
  assert.match(build,/'accueil-immersif\.css','charte-lamia\.css'\]/,'la charte est chargée en dernier');
  assert.match(build,/charte-couple'.*charte-homme'.*charte-femme'/s);
  const hommes=new Map();const c=vm.createContext({localStorage:{setItem(){}},document:{body:{classList:{toggle:(k,v)=>hommes.set(k,v),contains:()=>false}},querySelector:()=>null,querySelectorAll:()=>[]}});
  vm.runInContext(espace.slice(espace.indexOf('function themeCelib('),espace.indexOf('{ let g = null')),c);
  c.themeCelib('homme');assert.equal(hommes.get('charte-homme'),true);assert.equal(hommes.get('charte-femme'),false);
});
