// Recette locale : données fictives, aucun appel à Supabase ou à un fournisseur email.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2'};
const uid='10000000-0000-4000-8000-000000000001';
export function creerServeurInscription({ root=resolve('.') }={}) {
 let confirmed=false, brouillon=null, prenom='Nina', email='nina@example.test', scenario='attente';
 return createServer(async(req,res)=>{
 const origine=`http://${req.headers.host || '127.0.0.1:4181'}`, u=new URL(req.url,origine);
 const send=(s,d,type='application/json')=>{res.writeHead(s,{'Content-Type':type,'Cache-Control':'no-store','Content-Security-Policy':"connect-src 'self'; object-src 'none'"});res.end(typeof d==='string'||Buffer.isBuffer(d)?d:JSON.stringify(d));};
 try{
  if(u.pathname==='/vendor/supabase.mjs')return send(200,`const confirme=${confirmed};let session=${confirmed?JSON.stringify({access_token:'fixture',user:{id:uid,email,email_confirmed_at:'2026-12-18T12:00:00Z',user_metadata:{first_name:prenom}}}):'null'};export function createClient(){return {auth:{getSession:async()=>({data:{session},error:null}),getUser:async()=>({data:{user:session?.user},error:null}),onAuthStateChange:f=>{queueMicrotask(()=>f('INITIAL_SESSION',session));return {data:{subscription:{unsubscribe(){}}}}},signInWithPassword:async()=>confirme?{data:{session},error:null}:{data:{session:null},error:{message:'Email non confirmé'}}}}}`,'text/javascript');
  if(u.pathname==='/recette-confirmer'){confirmed=true;res.writeHead(302,{Location:'/rencontres/#confier'});return res.end();}
  if(u.pathname==='/recette-recommencer'){confirmed=false;brouillon=null;scenario='attente';res.writeHead(302,{Location:'/rencontres/#confier'});return res.end();}
  if(u.pathname==='/recette-fin'){if(['attente','completer','en-ligne'].includes(u.searchParams.get('etat')))scenario=u.searchParams.get('etat');res.writeHead(302,{Location:'/rencontres/#confier'});return res.end();}
  if(u.pathname==='/recette-edition/')return send(200,`<!doctype html><html lang="fr"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Recette · profil fictif</title><link rel="stylesheet" href="/fonts/polices.css"><link rel="stylesheet" href="/assets/maison.css"><link rel="stylesheet" href="/assets/tayri.css"><body class="tayri-shell" data-tayri-univers="compte"><p>RECETTE LOCALE · profil fictif · aucune donnée de production</p><main style="max-width:720px;margin:auto"><div id="edition"></div></main><script type="module">import{monterFormulaire}from'/assets/annonces.js';await monterFormulaire(document.querySelector('#edition'),{existant:{prenom:'Nina',genre:'femme',birth_date:'1994-01-01',ville:'Ville fictive',pays:'France',profil:'Une présentation fictive.',recherche:'Une rencontre respectueuse.',matching:{inscriptionVersion:1,origineTags:['Kabyle (Algerie)'],zoneGeo:'France'},age_min:30,age_max:42},token:'fixture'});</script></body></html>`,'text/html');
  if(u.pathname.startsWith('/api/')){
   let raw='';for await(const p of req)raw+=p;if(raw.length>50000)return send(413,{});const b=JSON.parse(raw||'{}');
   if(b.action==='annonce_creer_compte'){prenom=b.prenom||'Nina';email=b.email||email;if(b.brouillon)brouillon={donnees:b.brouillon,etape:3,saved_at:new Date().toISOString()};return send(200,{ok:true,confirmation_requise:true,brouillon_id:uid});}
   if(b.action==='annonce_brouillon'){if(b.donnees)brouillon={donnees:b.donnees,etape:b.etape||3,saved_at:new Date().toISOString()};return send(200,{ok:true,brouillon});}
   if(b.action==='annonce_deposer'){if(!confirmed)return send(401,{error:'login_required'});return send(200,{ok:true,annonce_id:'fixture-id',token:'fixture-token',uploads:(b.medias||[]).map(f=>({url:`${origine}/recette-upload`,type:f.type}))});}
   if(b.action==='annonce_finaliser'){brouillon=null;return send(200,{ok:true,ref:9999,en_ligne:scenario==='en-ligne',statut:scenario==='en-ligne'?'publiee':'a_verifier',a_completer:scenario==='completer'?['religion','études','situation']:[]});}
   if(b.action==='annonces_publiques')return send(200,{ok:true,annonces:[]});
   if(b.action==='annonce_mon_profil')return send(200,{ok:true,profil:null});
   return send(200,{ok:true});
  }
  if(u.pathname==='/recette-upload'){for await(const _ of req){}return send(200,{ok:true});}
  let p=decodeURIComponent(u.pathname);if(p.endsWith('/'))p+='index.html';
  const prefix=p.startsWith('/docs/')?'':p.startsWith('/fonts/')||p.startsWith('/images/')?'public':'dist';
  const file=resolve(root,prefix,'.'+p);if(!file.startsWith(root+sep))return send(404,'');
  let d=await readFile(file);if(extname(file)==='.html')d=Buffer.from(d.toString().replace(/(<body[^>]*>)/i,'$1<aside style="padding:8px;background:#f2e2dc;color:#392b34">RECETTE LOCALE · données fictives · <a href="/recette-confirmer">Confirmer le compte fictif</a> · Fin : <a href="/recette-fin?etat=attente">attente de Lamia</a> / <a href="/recette-fin?etat=completer">éléments manquants</a> / <a href="/recette-fin?etat=en-ligne">en ligne</a></aside>'));
  return send(200,d,mime[extname(file)]||'application/octet-stream');
 }catch(e){return send(e.code==='ENOENT'?404:500,{error:e.code==='ENOENT'?'absent':'recette'});}
 });
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url))creerServeurInscription().listen(4181,'127.0.0.1',()=>console.log('http://127.0.0.1:4181/docs/phase1-maquettes.html'));
