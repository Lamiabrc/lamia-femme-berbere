// Recette du membre et du tableau de bord : identités, choix et propositions fictifs.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { actionAccompagnement, ACTIONS_ACCOMPAGNEMENT } from '../lib/accompagnement-lamia.mjs';

const root = resolve('.');
const ids = { femme: '10000000-0000-4000-8000-000000000001', homme: '10000000-0000-4000-8000-000000000002', admin: '10000000-0000-4000-8000-000000000003' };
const annonces = ['femme', 'homme'].map((genre, n) => ({ id: `20000000-0000-4000-8000-00000000000${n + 1}`, user_id: ids[genre], ref: 99980 + n, prenom: n ? 'Amine Recette' : 'Sara Recette', genre, birth_date: '1992-01-01', ville: 'Ville fictive', pays: 'France', email: `${genre}@example.invalid`, status: 'publiee', test: false, matching: { religion: 'Autre', situation: 'Célibataire', niveauEtudeCategorie: 'Bac' } }));
const abonnements = [{ id: '30000000-0000-4000-8000-000000000001', email: 'homme@example.invalid', formule: 'passion', periode: 'mois', statut: 'actif', fin_periode: '2099-01-01T00:00:00Z', created_at: '2026-12-01T00:00:00Z' }];
const propositions = [];
const fils = [], messages = [], questionnaires = [];
const photosValidees = new Set();
const port = Number(process.argv[2]) || 4192;
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.json': 'application/json' };
const session = (role) => role === 'deconnecte' ? null : ({ access_token: `recette-${role}`, user: { id: ids[role], email: `${role}@example.invalid`, email_confirmed_at: '2026-01-01T10:00:00Z', user_metadata: { first_name: role === 'homme' ? 'Amine Recette' : 'Sara Recette' }, app_metadata: role === 'admin' ? { role: 'admin' } : {} } });
const lire = async (path) => {
  const u = new URL(path, 'http://fixture'), q = u.searchParams;
  const table = u.pathname.split('/').pop();
  const tables = { confidence_threads: fils, confidence_messages: messages, confidence_questionnaires: questionnaires, annonces, abonnements, formules_offertes: [] };
  let rows = (tables[table] || []).filter((a) => {
    if (q.get('id')?.startsWith('eq.') && a.id !== q.get('id').slice(3)) return false;
    for (const nom of ['email', 'channel', 'thread_id', 'author', 'ready', 'owner_user_id']) if (q.get(nom)?.startsWith('eq.') && String(a[nom]) !== q.get(nom).slice(3)) return false;
    if (q.get('user_id')?.startsWith('eq.') && a.user_id !== q.get('user_id').slice(3)) return false;
    if (q.get('email')?.startsWith('ilike.') && String(a.email).toLowerCase() !== q.get('email').slice(6).toLowerCase()) return false;
    if (q.get('statut')?.startsWith('eq.') && a.statut !== q.get('statut').slice(3)) return false;
    if (q.has('matching->accompagnement_lamia->>actif') && !a.matching.accompagnement_lamia?.actif) return false;
    const filtreStatut = q.get('matching->accompagnement_lamia->>statut');
    if (filtreStatut?.startsWith('eq.') && a.matching.accompagnement_lamia?.statut !== filtreStatut.slice(3)) return false;
    if (filtreStatut?.startsWith('in.(') && !filtreStatut.slice(4, -1).split(',').includes(a.matching.accompagnement_lamia?.statut)) return false;
    if (q.has('matching->accompagnement_lamia->>decision') && a.matching.accompagnement_lamia?.decision !== q.get('matching->accompagnement_lamia->>decision').slice(3)) return false;
    if (q.get('matching')?.startsWith('eq.') && JSON.stringify(a.matching) !== q.get('matching').slice(3)) return false;
    return true;
  });
  const debut = Number(q.get('offset')) || 0;
  rows = rows.slice(debut, debut + (Number(q.get('limit')) || 100));
  return structuredClone(rows);
};
const call = async (path, opts = {}) => {
  if (path.startsWith('/auth/v1/admin/users/')) {
    const role = Object.keys(ids).find((r) => ids[r] === path.split('/').pop());
    return role ? Response.json(session(role).user) : Response.json({ error: 'absent' }, { status: 404 });
  }
  const u = new URL(path, 'http://fixture'), table = u.pathname.split('/').pop();
  const destination = table === 'confidence_threads' ? fils : table === 'confidence_messages' ? messages : table === 'confidence_questionnaires' ? questionnaires : annonces;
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
    if (u.pathname === '/sw.js') return send(404, 'Service worker désactivé pour la recette.', 'text/plain');
    if (u.pathname === '/recette-photo.svg') return send(200, `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="640" viewBox="0 0 480 640"><rect width="480" height="640" fill="#eee5d9"/><text x="240" y="300" text-anchor="middle" fill="#674e45" font-size="25" font-family="sans-serif">PHOTO DE RECETTE ${u.searchParams.get('n') === '2' ? '2' : '1'}</text><text x="240" y="345" text-anchor="middle" fill="#674e45" font-size="18" font-family="sans-serif">Aucun membre représenté</text></svg>`, 'image/svg+xml');
    if (u.pathname === '/vendor/supabase.mjs') return send(200, `export function createClient(){const choix=new URLSearchParams(location.search).get('recette');if(choix)sessionStorage.setItem('recette-membre',choix);const role=(location.pathname.startsWith('/tableau-de-bord')||location.pathname.startsWith('/confidences-lamia'))?'admin':choix||sessionStorage.getItem('recette-membre')||'femme';const sessions=${JSON.stringify(Object.fromEntries(['femme','homme','admin','deconnecte'].map((r)=>[r,session(r)])))};return{auth:{getSession:async()=>({data:{session:sessions[role]}}),refreshSession:async()=>({data:{session:sessions[role]}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}}}`, mime['.js']);
    if (u.pathname === '/recette-etat') return send(200, { annonces, propositions, fils, messages, abonnements });
    if (u.pathname.startsWith('/api/')) {
      let raw = ''; for await (const chunk of req) raw += chunk;
      const b = JSON.parse(raw || '{}');
      const role = req.headers.authorization?.replace('Bearer recette-', '') || 'deconnecte';
      if (ACTIONS_ACCOMPAGNEMENT.has(b.action)) {
        const result = await actionAccompagnement(b.action, b, { read: lire, call, user: session(role)?.user, admin: role === 'admin', now: () => new Date(), ageAu: () => 34 });
        return send(result.status, await result.json());
      }
      if (b.action === 'confidences_acces') return send(200, { ok: true, connecte: role !== 'deconnecte', abonne: false });
      if (b.action === 'lamia_liste') return send(200, { ok: true, threads: fils.map((f) => ({ ...f, unread_lamia: 0, apercu: 'Demande de recette locale' })), non_lus: 0 });
      if (b.action === 'lamia_fil') {
        const f = fils.find((x) => x.id === b.thread_id), a = annonces.find((x) => x.email === f?.email);
        return f ? send(200, { ok: true, thread: { ...f, profil: { ref: a.ref, user_id: a.user_id, photos: 2 }, messages: messages.filter((m) => m.thread_id === f.id).map((m) => ({ ...m, files: [] })) } }) : send(404, { error: 'not_found' });
      }
      if (b.action === 'mes_conversations') return send(200, { ok: true, abonne: false, threads: fils.filter((f) => f.email === session(role)?.user?.email && (!f.owner_user_id || f.owner_user_id === session(role)?.user?.id)).map((f) => ({ ...f, lamia_a_ecrit: true, unread_visitor: 0, messages: messages.filter((m) => m.thread_id === f.id).map((m) => ({ ...m, files: [] })) })) });
      if (b.action === 'annonce_proposer') {
        if (role !== 'admin') return send(403, { error: 'forbidden' });
        if (Number(b.cible) === 999) return send(503, { error: 'temporary_failure' });
        propositions.push({ pour: Number(b.pour), cible: Number(b.cible), message: b.message || '', live: false });
        return send(200, { ok: true });
      }
      if (b.action === 'dashboard') return send(200, { ok: true, ventes: { total_cents: 0, nombre: 0, payees: 0, orders: [], app: { total: 0, mois: 0, abonnes: 1, par_mois: 900, par_type: [], lignes: [], a_livrer: [] } }, inscrits: { total: 0, nouveaux_7j: 0, salons: [] }, alertes: { nouvelles: 0, recentes: [] }, visites: null });
      if (b.action === 'comptes_liste') return send(200, { ok: true, comptes: [] });
      if (b.action === 'annonce_a_faire') return send(200, { ok: true, a_faire: { a_valider: photosValidees.has(99980) ? [] : [{ ref: 99980, prenom: 'Sara Recette' }], signalements: [], securite: [], confidences: 0, commandes: 0, fiches_refs: [], soirees: [], agence: 0, coachings: [] } });
      if (b.action === 'annonce_photos_a_valider') return send(200, { ok: true, profils: photosValidees.has(99980) ? [] : [{ ref: 99980, prenom: 'Sara Recette', genre: 'femme', ville: 'Ville fictive', photos: [1, 2].map((n) => ({ id: `recette-photo-${n}`, position: n, mime: 'image/png', url: `/recette-photo.svg?n=${n}` })) }] });
      if (b.action === 'annonce_photos_valider') { photosValidees.add(Number(b.ref)); return send(200, { ok: true }); }
      if (b.action === 'annonce_profil_detail') {
        const a = annonces.find((p) => p.ref === Number(b.ref)) || annonces[0];
        return send(200, { ok: true, sans_compte: true, compte: {}, annonces: [{ ...a, age: 34, medias: [1, 2].map((n) => ({ id: `recette-photo-${n}`, kind: 'photo', position: n, url: `/recette-photo.svg?n=${n}` })), nb_photos: 2, profil: 'Dossier de recette isolé, sans membre réel.', recherche: 'Critères de démonstration.' }], fiches: [], journal: [], choisi_par: [] });
      }
      if (b.action === 'couple_suis_je') return send(200, { ok: true, en_couple: false, duo: false });
      return send(200, { ok: true, profils: [], fiches: [], total: 0, journal: [], demandes: [], couples: [], annonces: [], commandes: [], produits: [], commandes_count: 0 });
    }
    let path = decodeURIComponent(u.pathname);
    if (path === '/tableau-de-bord' || path === '/tableau-de-bord/') path = '/tableau-de-bord.html';
    else if (path.endsWith('/')) path += 'index.html';
    const base = path.startsWith('/docs/') ? root : resolve(root, 'dist');
    const file = resolve(base, '.' + path);
    if (!file.startsWith(base + sep)) return send(404, '');
    let data = await readFile(file);
    if (extname(file) === '.html') {
      const bandeau = u.pathname === '/' ? '<aside aria-label="Prévisualisation locale" style="position:fixed;right:10px;bottom:76px;z-index:10000;padding:5px 8px;border:1px solid #cbd3df;border-radius:4px;background:#ffffffed;color:#1e2d4d;font:10px/1.3 system-ui;pointer-events:none">PRÉVISUALISATION LOCALE</aside>' : '<aside style="padding:8px;background:#fff0bd;color:#23304b">RECETTE LOCALE · aucune donnée de production · <a href="/profils-par-lamia/?recette=femme">Femme fictive</a> · <a href="/profils-par-lamia/?recette=homme">Homme fictif</a> · <a href="/profils-par-lamia/?recette=deconnecte">Déconnecté</a> · <a href="/tableau-de-bord/#profils-lamia">Admin fictive</a></aside>';
      data = Buffer.from(data.toString().replace(/(<body[^>]*>)/i, '$1' + bandeau));
    }
    return send(200, data, mime[extname(file)] || 'application/octet-stream');
  } catch (e) { return send(e.code === 'ENOENT' ? 404 : 500, { error: 'recette_indisponible' }); }
});
server.listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/profils-par-lamia/`));
process.once('SIGINT', () => server.close(() => process.exit(0)));
