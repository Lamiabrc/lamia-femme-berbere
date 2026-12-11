// Recette du vrai swipe : faux comptes, crédits et paiement, réseau limité à ce serveur.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../dist/', import.meta.url));
const uid = '11111111-1111-4111-8111-111111111111';
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const mondes = new Map();
const profiles = [41, 42, 43].map((ref) => ({ ref, genre: 'homme', age: 35, ville: 'Ville fictive', pays: 'France', profil: 'Un profil fictif pour vérifier le cœur animé.', recherche: 'Une relation sérieuse et respectueuse.', age_min: 25, age_max: 50, caracteristiques: [], mode_vie: [], cherche: {}, religion: 'Islam', piece_identite: false }));
const monde = (nom) => { if (!mondes.has(nom)) mondes.set(nom, { credits: nom === 'credit' ? 1 : 0, commandes: 0, envois: 0, confirme: false, envoyes: [], passes: [], panne: nom === 'panne' }); return mondes.get(nom); };
createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1:4187');
  const origine = new URL(req.headers.referer || url, url);
  const nom = url.searchParams.get('recette') || origine.searchParams.get('recette') || 'standard', w = monde(nom);
  const send = (code, data, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Content-Security-Policy': "connect-src 'self'; object-src 'none'; form-action 'self'" }); res.end(typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data)); };
  try {
    if (url.pathname === '/vendor/supabase.mjs') return send(200, `const session={access_token:'recette',user:{id:'${uid}',email:'recette@example.invalid',user_metadata:{first_name:'Recette'},app_metadata:{}}};export function createClient(){return {auth:{getSession:async()=>({data:{session}}),onAuthStateChange:f=>{queueMicrotask(()=>f('INITIAL_SESSION',session));return {data:{subscription:{unsubscribe(){}}}}}}};}`, mime['.mjs']);
    if (url.pathname === '/recette-etat') return send(200, w);
    if (url.pathname === '/paiement-fictif/') {
      const base = `/rencontres/swipe/?recette=${encodeURIComponent(nom)}&profil=${url.searchParams.get('profil') || 41}&coeuranime=1`;
      return send(200, `<!doctype html><meta charset="utf-8"><title>Paiement fictif</title><h1>PAIEMENT FICTIF — aucun débit</h1><p>Un cœur animé : 2 €, mot facultatif inclus.</p><p><a href="${base}&paiement=ok&session_id=cs_test_coeuranime">Simuler le paiement réussi</a></p><p><a href="${base}&paiement=annule">Annuler le paiement fictif</a></p>`, mime['.html']);
    }
    if (url.pathname.startsWith('/api/')) {
      let raw = ''; for await (const chunk of req) raw += chunk; const b = JSON.parse(raw || '{}');
      if (b.action === 'annonce_swipe_liste') return send(200, { ok: true, profils: profiles.filter((p) => !w.envoyes.some((i) => i.ref === p.ref) && !w.passes.includes(p.ref)), quota: {}, choisi: { nombre: 0, refs: [] }, matchs: { actifs: 0, limite: 1, formule: 'decouverte' }, formule: 'decouverte', algerie: false, sincerite: true, genre: 'homme', retour: 1, coeurs_message: w.credits, coeurs_payants: nom !== 'inactif', coeur_anime_achat_actif: nom !== 'inactif' });
      if (b.action === 'annonce_swipe_chercher') return send(200, { ok: true, profil: profiles.find((p) => p.ref === Number(b.ref)) });
      if (b.action === 'annonce_swipe') {
        if (w.panne) { w.panne = false; return send(503, { error: 'temporary_failure' }); }
        if (b.choix === 'non') { w.passes.push(b.ref); return send(200, { ok: true }); }
        if (w.envoyes.some((i) => i.ref === b.ref)) return send(200, { ok: true, deja: true, coeurs_message: w.credits, coeur_consomme: false });
        if (w.credits < 1) return send(402, { error: 'coeur_requis' });
        w.credits--; w.envois++; w.envoyes.push({ ref: b.ref, message: b.message || '' });
        return send(200, { ok: true, ref: b.ref, coeurs_message: w.credits, coeur_consomme: true, matchs: { actifs: 0, limite: 1 } });
      }
      if (b.action === 'abonnement_payer') {
        if (nom === 'inactif') return send(503, { error: 'paiement_indisponible' });
        if (b.unite !== 'coeur_anime' || b.cgv_accepted !== true || !profiles.some((p) => p.ref === Number(b.ref))) return send(400, { error: 'bad_request' });
        if (w.credits) return send(409, { error: 'coeur_disponible' });
        w.commandes++; return send(200, { ok: true, url: `/paiement-fictif/?recette=${encodeURIComponent(nom)}&profil=${Number(b.ref)}` });
      }
      if (b.action === 'abonnement_confirmer') {
        if (nom === 'attente') return send(200, { ok: true, statut: 'en_attente', type: 'coeur_anime' });
        if (!w.confirme) { w.confirme = true; w.credits++; }
        return send(200, { ok: true, statut: 'paye', type: 'coeur_anime' });
      }
      return send(200, { ok: true, orders: [], abonnement: { abonnement: null, unites: {} } });
    }
    let chemin = decodeURIComponent(url.pathname); if (chemin.endsWith('/')) chemin += 'index.html';
    const file = resolve(root, '.' + chemin); if (!file.startsWith(root.endsWith(sep) ? root : root + sep)) return send(404, '');
    let contenu = await readFile(file);
    if (extname(file) === '.html') contenu = Buffer.from(contenu.toString().replace(/(<body[^>]*>)/i, '$1<aside style="padding:12px;background:#fff0bd;color:#23304b">RECETTE LOCALE · faux profils et paiement fictif · aucun débit</aside>'));
    send(200, contenu, mime[extname(file)] || 'application/octet-stream');
  } catch (e) { send(e.code === 'ENOENT' ? 404 : 500, { error: 'recette_erreur' }); }
}).listen(4187, '127.0.0.1', () => console.log('Recette cœur animé : http://127.0.0.1:4187/rencontres/swipe/ (?recette=credit|panne|attente|inactif)'));
