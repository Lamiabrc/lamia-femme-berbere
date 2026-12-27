import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import vm from 'node:vm';

const build=await readFile(new URL('../build/build.mjs',import.meta.url),'utf8');
const espace=await readFile(new URL('../src/espace.js',import.meta.url),'utf8');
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
  const c=vm.createContext({localStorage:{setItem:(k,v)=>stockage.set(k,v)},document:{body:{classList:{toggle:(k,v)=>classes.set(k,v)}},querySelector:()=>hero,querySelectorAll:()=>images}});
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
