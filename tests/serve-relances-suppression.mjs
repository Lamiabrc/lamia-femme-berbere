// Recette du vrai tableau de bord. Fiches fictives en mémoire, aucun accès à la production.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { handleAnnonces } from '../lib/annonces.mjs';
import { lireFiches } from './fake-fiches.mjs';

const root = resolve('.'), port = 4184;
const admin = { id: '10000000-0000-4000-8000-000000000001', email: 'admin@example.invalid', app_metadata: { role: 'admin' } };
const fiches = Array.from({ length: 21 }, (_, i) => ({ ref: 99001 + i, genre: 'femme', age: 30, ville: 'Ville fictive', pays: 'France', user_id: null, retire_at: null, effacement_at: null, bloque_at: null, visible: true }));
const contacts = fiches.map(f => ({ ref: f.ref, reseau: 'tiktok', pseudo: `recette${f.ref}` }));
const suppressions = [], appels = [];
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const read = async path => lireFiches(path, { fiches, contacts });
const patch = async (table, filtre, row) => {
  if (table === 'profils_outil') Object.assign(fiches.find(f => f.ref === Number(filtre.match(/ref=eq\.(\d+)/)?.[1])), row);
  return { ok: true };
};
const call = async (path, init) => {
  if (init.method !== 'DELETE') throw new Error('mutation_non_simulee');
  suppressions.push(path);
  const ref = Number(path.match(/ref=eq\.(\d+)/)?.[1]);
  if (path.includes('/profils_outil?')) {
    if (ref === 99019) return new Response(null, { status: 409 });
    const i = fiches.findIndex(f => f.ref === ref); if (i !== -1) fiches.splice(i, 1);
  }
  if (path.includes('/contacts_lamia?')) { const i = contacts.findIndex(f => f.ref === ref); if (i !== -1) contacts.splice(i, 1); }
  return new Response(null, { status: 204 });
};

createServer(async (req, res) => {
  const u = new URL(req.url, `http://127.0.0.1:${port}`);
  const send = (status, data, type = 'application/json') => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Content-Security-Policy': "connect-src 'self'; object-src 'none'; form-action 'self'" }); res.end(typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data)); };
  try {
    if (u.pathname === '/vendor/supabase.mjs') return send(200, `const session={access_token:'fixture',user:${JSON.stringify(admin)}}; export function createClient(){return {auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}}}`, 'text/javascript');
    if (u.pathname === '/recette-statuts') return send(200, { appels, suppressions, fiches: fiches.map(({ ref, user_id, retire_at, effacement_at }) => ({ ref, user_id, retire_at, effacement_at })) });
    if (u.pathname.startsWith('/api/')) {
      let raw = ''; for await (const p of req) raw += p; const b = JSON.parse(raw || '{}');
      if (b.action === 'dashboard') return send(503, { error: 'recette_hors_perimetre' });
      if (b.action === 'comptes_liste') return send(200, { ok: true, comptes: [], soirees: [] });
      if (b.action === 'annonce_a_faire') return send(200, { ok: true, a_faire: {} });
      if (['annonce_fiches_a_relancer', 'annonce_fiche_admin_supprimer'].includes(b.action)) {
        appels.push({ action: b.action, ref: b.ref, page: b.page, confirmation: b.confirmation, sans_compte: b.sans_compte });
        if (b.action === 'annonce_fiche_admin_supprimer' && b.ref === 99020) return send(503, { error: 'recette_panne' });
        if (b.action === 'annonce_fiche_admin_supprimer' && b.ref === 99018) fiches.find(f => f.ref === b.ref).user_id = 'compte-fictif-nouvellement-cree';
        const r = await handleAnnonces(b.action, b, { env: { SUPABASE_SERVICE_ROLE_KEY: 'recette' }, admin: true, user: admin, read, patch, call, insert: async () => { throw new Error('insertion_interdite'); }, now: () => new Date() });
        return send(r.status, await r.json());
      }
      return send(200, { ok: true, fiches: [], total: 0, profils: [], journal: [], recommandes: [], moderateurs: [], beta: [] });
    }
    if (u.pathname === '/tableau-de-bord' || u.pathname === '/') {
      const html = (await readFile(resolve(root, 'public/tableau-de-bord.html'), 'utf8')).replace('<body class="tdb">', '<body class="tdb"><aside style="padding:12px;background:#e7efff">RECETTE LOCALE · fiches fictives en mémoire · aucune suppression réelle</aside>');
      return send(200, html, mime['.html']);
    }
    const file = resolve(root, u.pathname.startsWith('/assets/') ? 'dist' : 'public', '.' + decodeURIComponent(u.pathname));
    if (!file.startsWith(root + sep)) return send(404, '');
    return send(200, await readFile(file), mime[extname(file)] || 'application/octet-stream');
  } catch (e) { return send(e.code === 'ENOENT' ? 404 : 500, { error: 'recette' }); }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/tableau-de-bord#comptes`));
