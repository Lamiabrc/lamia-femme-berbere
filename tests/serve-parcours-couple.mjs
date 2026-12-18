// Recette du vrai écran couple : uniquement des personnages et réponses fictifs.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';

const root = resolve('dist');
const exemple = JSON.parse((await readFile('src/couple-demo.js', 'utf8')).match(/export const DEMO = ([\s\S]*);\s*$/)[1]);
const uid = '11111111-1111-4111-8111-111111111111';
let reponses = 0, lectures = 0, connecte = true;
const session = () => connecte ? { access_token: 'recette-locale', user: { id: uid, email: 'sara@example.invalid', user_metadata: { first_name: 'Sara' }, app_metadata: {} } } : null;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json' };
const etat = () => {
  const c = structuredClone(exemple.couple);
  c.code = 'FICTIF';
  if (reponses) c.meteo.lui.derniere = { ...c.meteo.lui.derniere, humeur: 5, mot: 'Au top', note: `Réponse fictive du partenaire n° ${reponses}` };
  return { ok: true, ...exemple.consts, couple: c };
};
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1:4189');
  const send = (code, data, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Content-Security-Policy': "connect-src 'self'; object-src 'none'; form-action 'self'" }); res.end(typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data)); };
  try {
    if (url.pathname === '/recette-session') return send(200, { data: { session: session() } });
    if (url.pathname === '/vendor/supabase.mjs') return send(200, `export function createClient(){return {auth:{getSession:async()=>{const r=await fetch('/recette-session');return r.json()},onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}}}`, types['.mjs']);
    if (url.pathname === '/recette-partenaire' && req.method === 'POST') { reponses++; res.writeHead(303, { Location: '/recette-controle/' }); return res.end(); }
    if (url.pathname === '/recette-deconnexion' && req.method === 'POST') { connecte = false; res.writeHead(303, { Location: '/recette-controle/' }); return res.end(); }
    if (url.pathname === '/recette-controle/') return send(200, `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Contrôle du partenaire fictif</title><h1>Recette locale du couple</h1><p>Aucun compte réel, aucun message externe.</p><p>Réponses simulées : ${reponses}. Lectures de l’espace : ${lectures}. Session fictive : ${connecte ? 'ouverte' : 'fermée'}.</p><form method="post" action="/recette-partenaire"><button>Simuler une réponse du partenaire</button></form><form method="post" action="/recette-deconnexion"><button>Fermer la session fictive</button></form><p><a href="/notre-couple/">Ouvrir l’espace fictif</a></p></html>`, types['.html']);
    if (url.pathname.startsWith('/api/')) {
      let raw = ''; for await (const chunk of req) raw += chunk;
      const b = JSON.parse(raw || '{}');
      if (b.action === 'couple_suis_je') return send(200, { ok: true, en_couple: connecte, duo: connecte });
      if (!connecte) return send(401, { error: 'login_required' });
      if (b.action === 'couple_etat') { lectures++; return send(200, etat()); }
      if (b.action?.startsWith('couple_')) return send(200, etat());
      return send(200, { ok: true, orders: [], abonnement: { abonnement: null, unites: {} } });
    }
    let path = decodeURIComponent(url.pathname); if (path.endsWith('/')) path += 'index.html';
    const file = resolve(root, '.' + path); if (!file.startsWith(root + sep)) return send(404, '');
    let data = await readFile(file);
    if (extname(file) === '.html') data = Buffer.from(data.toString().replace(/(<body[^>]*>)/i, '$1<aside style="padding:8px;background:#fff0bd;color:#23304b">RECETTE LOCALE · couple fictif · <a href="/recette-controle/" target="_blank">Contrôle du partenaire</a></aside>'));
    return send(200, data, types[extname(file)] || 'application/octet-stream');
  } catch (e) { return send(e.code === 'ENOENT' ? 404 : 500, { error: 'recette_indisponible' }); }
});
server.listen(4189, '127.0.0.1', () => console.log('Couple fictif : http://127.0.0.1:4189/notre-couple/'));
process.once('SIGINT', () => server.close(() => process.exit(0)));
