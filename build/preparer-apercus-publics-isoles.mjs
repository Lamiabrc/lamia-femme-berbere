// Galerie et cartes de partage isolées : aucun build du site, réseau ou déploiement.
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACTIONS, IMAGE_VERSION, SITE_NAME } from '../lib/partage.mjs';
const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const PATH_APERCUS_ISOLES=join(ROOT,'docs/livraison-1/apercus-publics-isoles');
const IMAGES=[...new Set([...Object.values(ACTIONS).map(a=>a.image),'tayri'])].sort();
const FILES=['api/apercu.js','index.html','package.json','robots.txt','vercel.json',...IMAGES.map(id=>`og/${id}.jpg`)].sort();
const MANIFEST='manifest-integrite.json';
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
function escapeHtml(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);}
function vercelOrigin(){
  const host=String(process.env.VERCEL_URL||'').trim().toLowerCase();
  // Seulement la variable fournie par Vercel : jamais Host, X-Forwarded-Host ou paramètre.
  if(host.length>253||!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+vercel\.app$/.test(host))return null;
  return 'https://'+host;
}
function apiApercu(req,res){
  res.setHeader('X-Robots-Tag','noindex, follow');res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Cache-Control','public, max-age=0, s-maxage=300');
  if(req.method!=='GET'){res.statusCode=405;res.setHeader('Allow','GET');res.setHeader('Content-Type','text/plain; charset=utf-8');return res.end('Méthode non autorisée.');}
  const origin=vercelOrigin();
  if(!origin){res.statusCode=503;res.setHeader('Content-Type','text/plain; charset=utf-8');return res.end('Aperçu indisponible : origine de publication non configurée.');}
  let action;try{action=new URL(String(req.url||'/api/apercu'),'https://request.invalid').searchParams.get('action');}catch{action=null;}
  if(!Object.hasOwn(ACTIONS,action||'')){res.statusCode=404;res.setHeader('Content-Type','text/plain; charset=utf-8');return res.end('Aperçu introuvable.');}
  const preset=ACTIONS[action],canonical=origin+'/api/apercu?action='+encodeURIComponent(action),image=origin+'/og/'+preset.image+'.jpg?v='+IMAGE_VERSION;
  const tag=(kind,key,value)=>'<meta '+kind+'="'+key+'" content="'+escapeHtml(value)+'">';
  const html='<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    +'<meta name="robots" content="noindex, follow"><title>'+escapeHtml(preset.title)+'</title>'
    +tag('name','description',preset.description)+'<link rel="canonical" href="'+escapeHtml(canonical)+'">'
    +tag('property','og:title',preset.title)+tag('property','og:description',preset.description)
    +tag('property','og:type','website')+tag('property','og:site_name',SITE_NAME)+tag('property','og:locale','fr_FR')
    +tag('property','og:url',canonical)+tag('property','og:image',image)+tag('property','og:image:secure_url',image)
    +tag('property','og:image:type','image/jpeg')+tag('property','og:image:width','1200')+tag('property','og:image:height','630')
    +tag('property','og:image:alt',preset.text)+tag('name','twitter:card','summary_large_image')
    +tag('name','twitter:title',preset.title)+tag('name','twitter:description',preset.description)
    +tag('name','twitter:image',image)+tag('name','twitter:image:alt',preset.text)
    +'<style>body{margin:0;padding:24px;background:#fffaf3;color:#4c1325;font:17px/1.5 system-ui,sans-serif}main{max-width:1200px;margin:auto}img{display:block;width:100%;height:auto}a{color:#7a1f35}p{margin:16px 0}</style>'
    +'</head><body><main><img src="'+escapeHtml(image)+'" width="1200" height="630" alt="'+escapeHtml(preset.text)+'">'
    +'<p>Aperçu de partage isolé. Cette page ne permet aucune inscription, réservation ou mise en relation.</p><p><a href="/">Voir les dix visuels</a></p></main></body></html>';
  res.statusCode=200;res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(html);
}
export function dimensionsJpeg(bytes){
  if(bytes.readUInt16BE(0)!==0xffd8)throw new Error('Signature JPEG attendue');let offset=2;
  while(offset+8<bytes.length){while(bytes[offset]===0xff)offset++;const marker=bytes[offset++];if(marker===0xd9||marker===0xda)break;const length=bytes.readUInt16BE(offset);if([0xc0,0xc1,0xc2].includes(marker))return{width:bytes.readUInt16BE(offset+5),height:bytes.readUInt16BE(offset+3)};offset+=length;}
  throw new Error('Dimensions JPEG introuvables');
}
async function liste(root,prefix=''){
  const result=[];for(const entry of await readdir(join(root,prefix),{withFileTypes:true})){const file=prefix?prefix+'/'+entry.name:entry.name;if(entry.isSymbolicLink())throw new Error('Lien symbolique exclu : '+file);if(entry.isDirectory())result.push(...await liste(root,file));else if(entry.isFile())result.push(file);}return result.sort();
}
export async function preparerApercusIsoles(){
  if(Object.keys(ACTIONS).length!==10||IMAGES.length!==11)throw new Error('Dix actions et onze images attendues');
  await mkdir(join(PATH_APERCUS_ISOLES,'api'),{recursive:true});await mkdir(join(PATH_APERCUS_ISOLES,'og'),{recursive:true});
  for(const image of IMAGES){const source=join(ROOT,'public/og',image+'.jpg'),d=dimensionsJpeg(await readFile(source));if(d.width!==1200||d.height!==630)throw new Error('Dimensions incorrectes : '+image);await copyFile(source,join(PATH_APERCUS_ISOLES,'og',image+'.jpg'));}
  const handler="'use strict';\n// Textes publics validés extraits de lib/partage.mjs ; aucune donnée membre.\n"
    +'const ACTIONS=Object.freeze('+JSON.stringify(ACTIONS,null,2)+');\nconst IMAGE_VERSION='+JSON.stringify(IMAGE_VERSION)+';\nconst SITE_NAME='+JSON.stringify(SITE_NAME)+';\n'
    +escapeHtml.toString()+'\n'+vercelOrigin.toString()+'\nmodule.exports='+apiApercu.toString()+';\n';
  await writeFile(join(PATH_APERCUS_ISOLES,'api/apercu.js'),handler);
  const articles=Object.entries(ACTIONS).map(([id,a])=>'<article><a href="/api/apercu?action='+encodeURIComponent(id)+'"><img src="/og/'+a.image+'.jpg?v='+IMAGE_VERSION+'" width="1200" height="630" alt="'+escapeHtml(a.text)+'"><h2>'+escapeHtml(a.text)+'</h2></a></article>').join('\n');
  await writeFile(join(PATH_APERCUS_ISOLES,'index.html'),'<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, follow"><title>TAYRI — dix aperçus de partage</title><style>body{margin:0;background:#fffaf3;color:#4c1325;font:17px/1.5 system-ui,sans-serif}main{max-width:1280px;margin:auto;padding:28px}h1{color:#7a1f35}p{max-width:940px}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:22px}article{border:1px solid #bc9149;border-radius:12px;overflow:hidden;background:#fff}a{display:block;color:#7a1f35;text-decoration:none}a:focus-visible{outline:4px solid #bc9149;outline-offset:3px}img{width:100%;height:auto;display:block}h2{font-size:18px;padding:0 18px}@media(max-width:760px){.grid{grid-template-columns:1fr}main{padding:18px}}</style></head><body><main><h1>TAYRI — dix aperçus de partage</h1><p>Galerie isolée des images de partage. Chaque visuel ouvre son aperçu avec les métadonnées correspondantes. Cette galerie ne permet aucune inscription, réservation ou mise en relation.</p><div class="grid">'+articles+'</div></main></body></html>\n');
  await writeFile(join(PATH_APERCUS_ISOLES,'robots.txt'),'User-agent: *\nAllow: /\n');
  await writeFile(join(PATH_APERCUS_ISOLES,'vercel.json'),JSON.stringify({version:2},null,2)+'\n');
  await writeFile(join(PATH_APERCUS_ISOLES,'package.json'),JSON.stringify({name:'tayri-apercus-publics-isoles',version:'1.0.0',private:true,type:'commonjs',engines:{node:'24.x'},scripts:{}},null,2)+'\n');
  const files=[];for(const file of FILES){const bytes=await readFile(join(PATH_APERCUS_ISOLES,file));files.push({file,bytes:bytes.length,sha256:sha256(bytes),...(file.startsWith('og/')?{source:'public/'+file,...dimensionsJpeg(bytes)}:{})});}
  const manifest={generatedAt:new Date().toISOString(),scope:'Galerie et métadonnées des images uniquement. Aucun site applicatif, compte, formulaire, secret, base de données ou email.',imageVersion:IMAGE_VERSION,metadataSource:'lib/partage.mjs — ACTIONS',metadataSha256:sha256(Buffer.from(JSON.stringify(ACTIONS))),selfHashExcluded:true,files,upload:{schema:[{file:'chemin/relatif',data:'base64',encoding:'base64'}],fileCount:FILES.length+1,files:[...FILES,MANIFEST].sort()}};
  await writeFile(join(PATH_APERCUS_ISOLES,MANIFEST),JSON.stringify(manifest,null,2)+'\n');
  if(JSON.stringify(await liste(PATH_APERCUS_ISOLES))!==JSON.stringify(manifest.upload.files))throw new Error('Fichiers inattendus ; aucune suppression automatique');
  return{directory:PATH_APERCUS_ISOLES,files:manifest.upload.files.length,images:IMAGES.length,actions:Object.keys(ACTIONS).length,imageVersion:IMAGE_VERSION};
}
export async function creerUploadIsole(){
  const manifest=JSON.parse(await readFile(join(PATH_APERCUS_ISOLES,MANIFEST),'utf8'));
  if(manifest.metadataSha256!==sha256(Buffer.from(JSON.stringify(ACTIONS)))||manifest.imageVersion!==IMAGE_VERSION)throw new Error('Métadonnées modifiées : régénérer le dossier isolé');
  if(JSON.stringify(manifest.files.map(f=>f.file).sort())!==JSON.stringify(FILES))throw new Error('Liste de fichiers isolés non conforme');
  const expected=[...FILES,MANIFEST].sort();if(JSON.stringify(await liste(PATH_APERCUS_ISOLES))!==JSON.stringify(expected))throw new Error('Fichier supplémentaire ou absent');
  const upload=[];for(const file of expected){const bytes=await readFile(join(PATH_APERCUS_ISOLES,file)),preuve=manifest.files.find(f=>f.file===file);if(preuve&&(preuve.bytes!==bytes.length||preuve.sha256!==sha256(bytes)))throw new Error('Intégrité incorrecte : '+file);upload.push({file,data:bytes.toString('base64'),encoding:'base64'});}return upload;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const option=process.argv.indexOf('--upload');if(option>=0){const target=process.argv[option+1];if(!target)throw new Error('Chemin de sortie requis après --upload');const output=resolve(target);if(output===PATH_APERCUS_ISOLES||output.startsWith(PATH_APERCUS_ISOLES+'\\')||output.startsWith(PATH_APERCUS_ISOLES+'/'))throw new Error('Le payload doit rester hors du dossier publié');const files=await creerUploadIsole();await writeFile(output,JSON.stringify(files));console.log(JSON.stringify({output,files:files.length,schema:'[{file,data,encoding:"base64"}]',published:false}));}
  else console.log(JSON.stringify({...await preparerApercusIsoles(),published:false},null,2));
}
