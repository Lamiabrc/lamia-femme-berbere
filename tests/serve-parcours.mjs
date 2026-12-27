// Serveur de recette isolé : aucune écriture ni connexion à la production.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(fileURLToPath(new URL('../', import.meta.url))), appels = [];
const port = Number(process.argv[2]) || 42873;
const inventaire = JSON.parse(await readFile(resolve(root, 'docs/livraison-1/apercus-publics-autorises.json'), 'utf8'));
const mime = { '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.mp4':'video/mp4','.webm':'video/webm','.woff2':'font/woff2','.json':'application/json' };
const serveur = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1:42873');
  const send = (status, data, type='application/json') => { res.writeHead(status, { 'Content-Type':type, 'Cache-Control':'no-store', 'Content-Security-Policy':"connect-src 'self'; object-src 'none'; frame-src 'none'" }); res.end(typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data)); };
  try {
    // Garder la recette indépendante des anciens caches et des versions de production.
    if (u.pathname === '/sw.js') return send(404, 'Service worker désactivé pour la recette locale.', 'text/plain');
    if (u.pathname === '/vendor/supabase.mjs') return send(200, `export function createClient(){return {auth:{getSession:async()=>({data:{session:null},error:null}),getUser:async()=>({data:{user:null},error:null}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signInWithPassword:async()=>({data:{session:null},error:{message:'Recette locale : connexion réelle désactivée'}})}}}`, mime['.mjs']);
    if (u.pathname === '/recette/appels') return send(200, { appels });
    if (u.pathname.startsWith('/api/')) {
      let raw=''; for await (const p of req) raw+=p;
      const b=JSON.parse(raw || '{}'); appels.push({ action:b.action, methode:req.method });
      if (b.action === 'annonces_apercus') return send(200, { ok:true, annonces:inventaire.annonces, totaux:inventaire.totaux });
      if (b.action === 'abonnement_places') return send(200, { ok:true, restantes:16, places:20, prix:2200, prix_an:22000, prix_normal:2900 });
      if (b.action === 'annonce_mon_profil') return send(200, { ok:true, profil:null });
      if (b.action === 'agence_decouverte') return send(200, { ok:true });
      if (b.action === 'annonce_deposer' || b.action === 'annonce_creer_compte' || b.action === 'abonnement_payer') return send(403, { error:'recette_sans_envoi_reel' });
      return send(200, { ok:true, annonces:[], events:[] });
    }
    let path=decodeURIComponent(u.pathname); if (path.endsWith('/')) path+='index.html';
    const file=resolve(root, path.startsWith('/docs/') ? '' : 'dist', '.'+path);
    if (!file.startsWith(root+sep)) return send(404, 'Absent', 'text/plain');
    let data=await readFile(file);
    if (extname(file)==='.html') data=Buffer.from(data.toString('utf8').replace(/(<body[^>]*>)/i, '$1<aside class="recette-bandeau" style="padding:8px 16px;background:#fff0ce;color:#392b34;font:13px system-ui">APERÇU LOCAL · aucune publication · formulaires isolés · annonces publiques anonymisées du 23 décembre</aside>'));
    send(200, data, mime[extname(file)] || 'application/octet-stream');
  } catch (e) { send(e.code==='ENOENT'?404:500, { error:e.code==='ENOENT'?'absent':'recette' }); }
});
serveur.listen(port,'127.0.0.1',()=>console.log(`Recette isolée : http://127.0.0.1:${port}/`));
