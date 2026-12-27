// Aperçu local de présentation uniquement. Comptes fictifs, réseau externe interdit.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
const root=resolve(process.argv[2]||'.'),dist=resolve(root,'dist'),port=Number(process.argv[3]||42884);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.mp4':'video/mp4','.woff2':'font/woff2','.json':'application/json','.webmanifest':'application/manifest+json'};
const profils={femme:{ref:99980,mon_genre:'femme',mon_prenom:'Sara Recette'},homme:{ref:99981,mon_genre:'homme',mon_prenom:'Amine Recette'},admin:{ref:99982,mon_genre:'femme',mon_prenom:'Admin Recette'}};
function createClient(){
 const p=new URLSearchParams(location.search),role=['homme','admin'].includes(p.get('role'))?p.get('role'):'femme';
 const session={access_token:'audit-'+role,user:{id:'10000000-0000-4000-8000-00000000000'+({femme:1,homme:2,admin:3}[role]),email:role+'@example.invalid',email_confirmed_at:'2026-01-01',user_metadata:{first_name:{femme:'Sara Recette',homme:'Amine Recette',admin:'Admin Recette'}[role]},app_metadata:role==='admin'?{role:'admin'}:{}}};
 return{auth:{getSession:async()=>({data:{session}}),getUser:async()=>({data:{user:session.user}}),refreshSession:async()=>({data:{session}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},from(){const q={then:(oui)=>Promise.resolve({data:[],error:null}).then(oui),single:async()=>({data:null,error:null}),maybeSingle:async()=>({data:null,error:null})};for(const nom of['select','eq','neq','in','gte','gt','lte','lt','order','limit'])q[nom]=()=>q;return q;}};
}
const reponse=(action,role)=>{
 if(action==='annonce_mon_profil')return{ok:true,profil:{...profils[role],status:'publiee',test:true,photos:2,medias_ok:true,matching:{},matchs:{formule:'decouverte',limite:1,actifs:0},piece_identite:false}};
 if(action==='couple_suis_je')return{ok:true,en_couple:false,duo:false};
 if(action==='annonce_discussions')return{ok:true,discussions:[]};
 if(action==='annonce_mes_photos')return{ok:true,photos:[]};
 if(action==='annonce_interets_recus')return{ok:true,interets:[]};
 if(action==='annonce_mes_fiches_outil')return{ok:true,fiches:[]};
 if(action==='annonce_mes_blocages')return{ok:true,blocages:[]};
 if(action==='annonce_propositions')return{ok:true,propositions:[]};
 if(action==='annonce_coaching')return{ok:true,reservations:[],creneaux:[]};
 if(action==='annonce_beta_moi')return{ok:true,beta:false};
 if(action==='annonce_avis_lamia')return{ok:true,avis:[]};
 if(action==='mes_conversations')return{ok:true,threads:[],abonne:false};
 if(action==='accompagnement_moi')return{ok:true,profil:null};
 if(action==='salon_mes')return{ok:true,inscription:null};
 return{ok:true,profils:[],commandes:[],produits:[],fiches:[],total:0};
};
createServer(async(req,res)=>{
 const u=new URL(req.url,'http://127.0.0.1:'+port),send=(status,data,type='application/json')=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','Content-Security-Policy':"connect-src 'self'; object-src 'none'; form-action 'self'"});res.end(typeof data==='string'||Buffer.isBuffer(data)?data:JSON.stringify(data));};
 try{
  if(u.pathname==='/sw.js')return send(404,'Pas de service worker dans cet aperçu.','text/plain');
  if(u.pathname==='/vendor/supabase.mjs')return send(200,'export '+createClient.toString(),'text/javascript');
  if(u.pathname==='/api/mes-achats')return send(200,{orders:[],abonnement:null});
  if(u.pathname.startsWith('/api/')){
   let raw='';for await(const chunk of req)raw+=chunk;const b=JSON.parse(raw||'{}'),role=req.headers.authorization?.replace('Bearer audit-','')||'femme';
   if(b.action==='annonce_espace'){const actions=['annonce_coaching','annonce_beta_moi','annonce_mes_blocages','annonce_mes_fiches_outil','annonce_propositions','annonce_avis_lamia','annonce_interets_recus','annonce_discussions','annonce_mes_photos'];return send(200,{ok:true,reponses:Object.fromEntries(actions.map(a=>[a,{status:200,body:reponse(a,role)}]))});}
   return send(200,reponse(b.action,role));
  }
  let path=decodeURIComponent(u.pathname);if(path==='/tableau-de-bord'||path==='/tableau-de-bord/')path='/tableau-de-bord.html';else if(path.endsWith('/'))path+='index.html';
  const file=resolve(dist,'.'+path);if(!file.startsWith(dist+sep))return send(404,'');let data=await readFile(file);
  if(extname(file)==='.html')data=Buffer.from(data.toString().replace(/(<body[^>]*>)/i,'$1<aside style="background:#edf1f8;color:#1e2d4d;padding:8px;font:13px system-ui">APERÇU LOCAL · personnes fictives · aucune donnée de production</aside>'));
  return send(200,data,types[extname(file)]||'application/octet-stream');
 }catch(e){return send(e.code==='ENOENT'?404:500,{error:'apercu_local_indisponible'});}
}).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port+'/mon-espace/?role=femme'));
