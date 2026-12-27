// Audit HTTP public en lecture seule : pas de session, formulaire, paiement ou écriture réseau.
import {readdir,readFile,mkdir,writeFile} from 'node:fs/promises';
import {dirname,join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(dirname(fileURLToPath(import.meta.url))),dist=join(root,'dist');
const origine=new URL(process.argv[2]||'https://lamia-femme-berbere.com');
if(origine.protocol!=='https:'||origine.username||origine.password||origine.pathname!=='/'||origine.search||origine.hash)throw Error('Une origine HTTPS publique seule est requise');
const output=join(root,'docs/audit-site');
async function inventaire(dir){const out=[];for(const e of await readdir(dir,{withFileTypes:true})){if(e.isSymbolicLink())throw Error('Lien symbolique exclu');const f=join(dir,e.name);if(e.isDirectory())out.push(...await inventaire(f));else if(e.name.endsWith('.html'))out.push(f);}return out;}
const decode=s=>s.replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'");
const texte=s=>decode(s.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim());
const files=await inventaire(dist),ressources=new Set(),pages=[];
async function pool(items,fn){let n=0;await Promise.all(Array.from({length:4},async()=>{while(n<items.length){const i=n++;await fn(items[i]);}}));}
async function get(path,method='GET'){
 const debut=performance.now();try{const r=await fetch(new URL(path,origine),{method,signal:AbortSignal.timeout(20000),headers:{'Cache-Control':'no-cache'}});const contentType=r.headers.get('content-type')||'';const body=method==='GET'?await r.text():'';return{status:r.status,contentType,ms:Math.round(performance.now()-debut),body,url:r.url};}
 catch(e){return{status:0,ms:Math.round(performance.now()-debut),error:e.name,body:''};}
}
await pool(files,async file=>{
 const local=relative(dist,file).replaceAll('\\','/'),path='/'+local.replace(/(?:^|\/)index\.html$/,m=>m.startsWith('/')?'/':'');
 const r=await get(path),h=r.body;const expected404=path==='/404.html';
 for(const tag of h.matchAll(/<(?:script|link|img|source|video)\b[^>]*>/gi)){
  for(const a of tag[0].matchAll(/(?:src|href|poster)=["']([^"']+)["']/gi)){
   let u;try{u=new URL(decode(a[1]),r.url||new URL(path,origine));}catch{continue;}
   if(u.origin===origine.origin&&/^\/(?:assets|vendor|fonts|images|videos|og)\/[^?#]+\.(?:m?js|css|woff2?|svg|png|jpe?g|webp|mp4)$/i.test(u.pathname))ressources.add(u.pathname+u.search);
  }
 }
 pages.push({path,status:r.status,ok:r.status===200||(expected404&&r.status===404),type:r.contentType,ms:r.ms,title:texte((h.match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1]||''),h1:[...h.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map(m=>texte(m[1])),...(r.error?{error:r.error}:{})});
});
const assets=[];await pool([...ressources].sort(),async path=>{const r=await get(path,'HEAD');assets.push({path,status:r.status,type:r.contentType,ok:r.status===200,ms:r.ms,...(r.error?{error:r.error}:{})});});
pages.sort((a,b)=>a.path.localeCompare(b.path));assets.sort((a,b)=>a.path.localeCompare(b.path));
const rapport={date:new Date().toISOString(),origin:origine.origin,scope:'HTML générés et ressources publiques référencées. Aucun parcours authentifié ni paiement exécuté.',counts:{pages:pages.length,pagesOk:pages.filter(p=>p.ok).length,assets:assets.length,assetsOk:assets.filter(a=>a.ok).length},pages,assets};
await mkdir(output,{recursive:true});await writeFile(join(output,'http-public.json'),JSON.stringify(rapport,null,2)+'\n');
console.log(JSON.stringify({counts:rapport.counts,failures:[...pages,...assets].filter(x=>!x.ok),report:'docs/audit-site/http-public.json'}));
if([...pages,...assets].some(x=>!x.ok))process.exitCode=1;
