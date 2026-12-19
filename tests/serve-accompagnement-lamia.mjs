// Recette du membre et du tableau de bord : identités, choix et propositions fictifs.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { actionAccompagnement, ACTIONS_ACCOMPAGNEMENT } from '../lib/accompagnement-lamia.mjs';

const root = resolve('.');
const ids = { femme: '10000000-0000-4000-8000-000000000001', homme: '10000000-0000-4000-8000-000000000002', admin: '10000000-0000-4000-8000-000000000003' };
const annonces = ['femme', 'homme'].map((genre, n) => ({ id: `20000000-0000-4000-8000-00000000000${n + 1}`, user_id: ids[genre], ref: 99980 + n, prenom: n ? 'Amine Recette' : 'Sara Recette', genre, birth_date: '1992-01-01', ville: 'Ville fictive', pays: 'France', email: `${genre}@example.invalid`, status: 'publiee', test: false, matching: { religion: 'Autre', situation: 'Célibataire', niveauEtudeCategorie: 'Bac' } }));
const propositions = [];
const fils = [], messages = [];
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const session = (role) => role === 'deconnecte' ? null : ({ access_token: `recette-${role}`, user: { id: ids[role], email: `${role}@example.invalid`, email_confirmed_at: '2026-01-01T10:00:00Z', user_metadata: { first_name: role === 'homme' ? 'Amine Recette' : 'Sara Recette' }, app_metadata: role === 'admin' ? { role: 'admin' } : {} } });
const lire = async (path) => {
  const u = new URL(path, 'http://fixture'), q = u.searchParams;
  const table = u.pathname.split('/').pop();
  let rows = (table === 'confidence_threads' ? fils : table === 'confidence_messages' ? messages : annonces).filter((a) => {
    if (q.get('id')?.startsWith('eq.') && a.id !== q.get('id').slice(3)) return false;
    for (const nom of ['email', 'channel', 'thread_id', 'author', 'ready']) if (q.get(nom)?.startsWith('eq.') && String(a[nom]) !== q.get(nom).slice(3)) return false;
    if (q.get('user_id')?.startsWith('eq.') && a.user_id !== q.get('user_id').slice(3)) return false;
    if (q.has('matching->accompagnement_lamia->>actif') && !a.matching.accompagnement_lamia?.actif) return false;
    if (q.has('matching->accompagnement_lamia->>statut') && a.matching.accompagnement_lamia?.statut !== q.get('matching->accompagnement_lamia->>statut').slice(3)) return false;
    if (q.get('matching')?.startsWith('eq.') && JSON.stringify(a.matching) !== q.get('matching').slice(3)) return false;
    return true;
  });
  const debut = Number(q.get('offset')) || 0;
  rows = rows.slice(debut, debut + (Number(q.get('limit')) || 100));
  return structuredClone(rows);
};
const call = async (path, opts) => {
  const u = new URL(path, 'http://fixture'), table = u.pathname.split('/').pop();
  const destination = table === 'confidence_threads' ? fils : table === 'confidence_messages' ? messages : annonces;
  if (opts.method === 'POST') {
    const row = JSON.parse(opts.body);
    if (destination.some((r) => r.id === row.id)) return Response.json([]);
    destination.push(row); return Response.json([row]);
  }
  const rows = await lire(path);
  if (opts.method !== 'PATCH') return Response.json(rows);
  const maj = JSON.parse(opts.body);
  for (const a of rows) Object.assign(destination.find((x) => x.id === a.id), maj);
  return Response.json(rows.map((a) => ({ ...a, ...maj })));
};

const server = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1:4192');
  const send = (status, data, type = 'application/json') => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Content-Security-Policy': "connect-src 'self'; object-src 'none'; form-action 'self'" }); res.end(typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data)); };
  try {
    if (u.pathname === '/vendor/supabase.mjs') return send(200, `export function createClient(){const choix=new URLSearchParams(location.search).get('recette');if(choix)sessionStorage.setItem('recette-membre',choix);const role=location.pathname.startsWith('/tableau-de-bord')?'admin':choix||sessionStorage.getItem('recette-membre')||'femme';const sessions=${JSON.stringify(Object.fromEntries(['femme','homme','admin','deconnecte'].map((r)=>[r,session(r)])))};return{auth:{getSession:async()=>({data:{session:sessions[role]}}),refreshSession:async()=>({data:{session:sessions[role]}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}}}`, mime['.js']);
    if (u.pathname === '/recette-etat') return send(200, { annonces, propositions, fils, messages });
    if (u.pathname.startsWith('/api/')) {
      let raw = ''; for await (const chunk of req) raw += chunk;
      const b = JSON.parse(raw || '{}');
      const role = req.headers.authorization?.replace('Bearer recette-', '') || 'deconnecte';
      if (ACTIONS_ACCOMPAGNEMENT.has(b.action)) {
        const result = await actionAccompagnement(b.action, b, { read: lire, call, user: session(role)?.user, admin: role === 'admin', now: () => new Date(), ageAu: () => 34 });
        return send(result.status, await result.json());
      }
      if (b.action === 'confidences_acces') return send(200, { ok: true, connecte: role !== 'deconnecte', abonne: false });
      if (b.action === 'mes_conversations') return send(200, { ok: true, abonne: false, threads: fils.filter((f) => f.email === session(role)?.user?.email).map((f) => ({ ...f, lamia_a_ecrit: true, unread_visitor: 0, messages: messages.filter((m) => m.thread_id === f.id).map((m) => ({ ...m, files: [] })) })) });
      if (b.action === 'annonce_proposer') {
        if (role !== 'admin') return send(403, { error: 'forbidden' });
        if (Number(b.cible) === 999) return send(503, { error: 'temporary_failure' });
        propositions.push({ pour: Number(b.pour), cible: Number(b.cible), message: b.message || '', live: false });
        return send(200, { ok: true });
      }
      if (b.action === 'dashboard') return send(503, { error: 'recette_dashboard_non_simule' });
      if (b.action === 'couple_suis_je') return send(200, { ok: true, en_couple: false, duo: false });
      return send(200, { ok: true, profils: [], fiches: [], total: 0, journal: [], demandes: [], couples: [], annonces: [], commandes: [], produits: [], commandes_count: 0 });
    }
    let path = decodeURIComponent(u.pathname);
    if (path === '/tableau-de-bord' || path === '/tableau-de-bord/') path = '/tableau-de-bord.html';
    else if (path.endsWith('/')) path += 'index.html';
    const file = resolve(root, 'dist', '.' + path);
    if (!file.startsWith(resolve(root, 'dist') + sep)) return send(404, '');
    let data = await readFile(file);
    if (extname(file) === '.html') data = Buffer.from(data.toString().replace(/(<body[^>]*>)/i, '$1<aside style="padding:8px;background:#fff0bd;color:#23304b">RECETTE LOCALE · aucune donnée de production · <a href="/profils-par-lamia/?recette=femme">Femme fictive</a> · <a href="/profils-par-lamia/?recette=homme">Homme fictif</a> · <a href="/profils-par-lamia/?recette=deconnecte">Déconnecté</a> · <a href="/tableau-de-bord/#profils-lamia">Admin fictive</a></aside>'));
    return send(200, data, mime[extname(file)] || 'application/octet-stream');
  } catch (e) { return send(e.code === 'ENOENT' ? 404 : 500, { error: 'recette_indisponible' }); }
});
server.listen(4192, '127.0.0.1', () => console.log('http://127.0.0.1:4192/profils-par-lamia/'));
process.once('SIGINT', () => server.close(() => process.exit(0)));
