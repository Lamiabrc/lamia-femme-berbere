import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { ACTIONS, IMAGE_VERSION } from '../lib/partage.mjs';
import { PATH_APERCUS_ISOLES, creerUploadIsole, dimensionsJpeg } from '../build/preparer-apercus-publics-isoles.mjs';
const require=createRequire(import.meta.url),handler=require(join(PATH_APERCUS_ISOLES,'api/apercu.js'));
const host='tayri-apercus-validation-fixture.vercel.app',origin='https://'+host;
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
function request(url,{method='GET',environment=host,headers={}}={}){
  const previous=process.env.VERCEL_URL;process.env.VERCEL_URL=environment;const result={headers:{},statusCode:0};
  try{handler({method,url,headers},{setHeader:(key,value)=>{result.headers[key.toLowerCase()]=value;},set statusCode(code){result.statusCode=code;},end:body=>{result.body=body;}});}
  finally{if(previous===undefined)delete process.env.VERCEL_URL;else process.env.VERCEL_URL=previous;}return result;
}
test('dix actions : métadonnées validées, images HTTPS et aperçu canonique isolé',()=>{
  for(const[id,preset]of Object.entries(ACTIONS)){
    const r=request('/api/apercu?action='+id);assert.equal(r.statusCode,200);assert.equal(r.headers['content-type'],'text/html; charset=utf-8');
    assert.match(r.body,/<meta name="robots" content="noindex, follow">/);assert.ok(r.body.includes('<title>'+escape(preset.title)+'</title>'));
    assert.ok(r.body.includes('<meta property="og:description" content="'+escape(preset.description)+'">'));
    assert.ok(r.body.includes('<meta property="og:image" content="'+origin+'/og/'+preset.image+'.jpg?v='+IMAGE_VERSION+'">'));
    assert.ok(r.body.includes('<meta property="og:url" content="'+origin+'/api/apercu?action='+id+'">'));
    assert.ok(r.body.includes('<link rel="canonical" href="'+origin+'/api/apercu?action='+id+'">'));
    for(const[key,value]of[['og:image:width','1200'],['og:image:height','630'],['og:image:type','image/jpeg'],['twitter:card','summary_large_image']])assert.ok(r.body.includes('="'+key+'" content="'+value+'"'));
    assert.doesNotMatch(r.body,/<form\b|<input\b|<script\b|href=["'][^"']*(?:mon-espace|rencontres|compte)/i);
  }
});
test('paramètres privés et hôte de requête ne sont jamais reflétés',()=>{
  const privateValues={email:'secret-unique@example.invalid',code:'CODEPRIVEUNIQUE',token:'JETONPRIVEUNIQUE',nom:'NomPriveUnique',prenom:'PrenomPriveUnique',photo:'https://evil.invalid/photo-personnelle.jpg',message:'MessagePersonnelUnique',host:'evil.invalid'};
  for(const id of Object.keys(ACTIONS)){
    const r=request('/api/apercu?'+new URLSearchParams({action:id,...privateValues}),{headers:{host:'evil.invalid','x-forwarded-host':'evil.invalid','x-forwarded-proto':'http'}});
    assert.equal(r.statusCode,200);for(const value of Object.values(privateValues))assert.ok(!r.body.includes(value),id+': '+value);
    assert.ok(r.body.includes(origin+'/api/apercu?action='+id));
  }
  const absolue=request('https://evil.invalid/api/apercu?action=annonce&code=CODEPRIVEUNIQUE');
  assert.equal(absolue.statusCode,200);assert.doesNotMatch(absolue.body,/evil\.invalid|CODEPRIVEUNIQUE/);
});
test('l’origine doit être un hôte Vercel fourni par l’environnement, jamais une valeur libre',()=>{
  for(const environment of['','https://evil.invalid','evil.invalid','evil.vercel.app.evil.invalid','foo.vercel.app:443','foo.vercel.app/path','foo.vercel.app?x=1','foo.vercel.app\r\nX-Test: injected']){
    const r=request('/api/apercu?action=accueil',{environment});assert.equal(r.statusCode,503);assert.doesNotMatch(r.body,/evil|injected|https?:\/\//);
  }
});
test('action inconnue et méthodes d’écriture refusées sans effet',()=>{
  for(const action of['','__proto__','constructor','<script>alert(1)</script>','../../package.json'])assert.equal(request('/api/apercu?'+new URLSearchParams({action})).statusCode,404);
  for(const method of['POST','PUT','PATCH','DELETE','OPTIONS']){const r=request('/api/apercu?action=accueil',{method});assert.equal(r.statusCode,405);assert.equal(r.headers.allow,'GET');}
});
test('les onze images sont identiques aux sources et mesurent 1200 par 630',async()=>{
  const manifest=JSON.parse(await readFile(join(PATH_APERCUS_ISOLES,'manifest-integrite.json'),'utf8'));
  const images=manifest.files.filter(f=>f.file.startsWith('og/'));assert.equal(images.length,11);
  for(const image of images){const bytes=await readFile(join(PATH_APERCUS_ISOLES,image.file)),source=await readFile(new URL('../'+image.source,import.meta.url));assert.deepEqual(bytes,source,image.file);assert.deepEqual(dimensionsJpeg(bytes),{width:1200,height:630});assert.equal(createHash('sha256').update(bytes).digest('hex'),image.sha256);}
});
test('galerie limitée aux dix aperçus, robots autorisés et configuration sans site applicatif',async()=>{
  const index=await readFile(join(PATH_APERCUS_ISOLES,'index.html'),'utf8');
  assert.equal([...index.matchAll(/<img\b/g)].length,10);assert.equal([...index.matchAll(/href="\/api\/apercu\?action=/g)].length,10);
  assert.doesNotMatch(index,/<form\b|<script\b|<input\b|https?:\/\/|href=["'][^"']*(?:mon-espace|rencontres|compte)/i);
  assert.equal(await readFile(join(PATH_APERCUS_ISOLES,'robots.txt'),'utf8'),'User-agent: *\nAllow: /\n');
  assert.deepEqual(JSON.parse(await readFile(join(PATH_APERCUS_ISOLES,'vercel.json'),'utf8')),{version:2});
  const pkg=JSON.parse(await readFile(join(PATH_APERCUS_ISOLES,'package.json'),'utf8'));assert.equal(pkg.private,true);assert.equal(pkg.engines.node,'24.x');assert.equal(pkg.dependencies,undefined);assert.deepEqual(pkg.scripts,{});
  const api=await readFile(join(PATH_APERCUS_ISOLES,'api/apercu.js'),'utf8');assert.doesNotMatch(api,/\brequire\s*\(|\bfetch\s*\(|\bimport\s|SUPABASE|STRIPE|RESEND|BREVO/);
});
test('payload d’upload limité aux onze images, cinq fichiers et manifeste',async()=>{
  const upload=await creerUploadIsole();assert.equal(upload.length,17);
  assert.ok(upload.every(f=>Object.keys(f).sort().join(',')==='data,encoding,file'&&f.encoding==='base64'));
  assert.ok(upload.every(f=>/^(?:og\/(?:accueil|annonce|live|inscription|agence|boutique|couple|demande|histoire|404|tayri)\.jpg|api\/apercu\.js|index\.html|package\.json|robots\.txt|vercel\.json|manifest-integrite\.json)$/.test(f.file)));
  for(const item of upload)assert.deepEqual(Buffer.from(item.data,'base64'),await readFile(join(PATH_APERCUS_ISOLES,item.file)));
});
