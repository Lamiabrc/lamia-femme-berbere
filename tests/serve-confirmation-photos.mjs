// Recette du vrai parcours, avec comptes et stockage entièrement fictifs.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { baseConfirmationPhotos, proprietairePhotos } from './helpers/confirmation-photos-base.mjs';

const port = Number(process.env.CONFIRMATION_PHOTOS_PORT) || 4194;
const root = resolve('.'), origine = `http://127.0.0.1:${port}`;
let recette = baseConfirmationPhotos(), panneUpload = false, mode = 'ancienne', compteCree = true, motDePasse = 'fixture-demo-2026', creations = 0, connexions = 0;
let utilisateur = { ...proprietairePhotos }, sessionCourante, actionsRecues = [];
recette.db.profils_outil[0].confirme_at = '2026-11-02T11:56:03Z';
const actions = new Set(['annonce_confirmer_infos_outil', 'annonce_fiche_outil', 'annonce_lier_fiche_outil', 'annonce_ajouter_medias', 'annonce_medias_verifier', 'annonce_confirmer_outil', 'annonce_modifier_outil', 'annonce_retirer_outil', 'annonce_effacer_outil']);
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json' };
const session = () => ({ access_token: 'fixture-photos', expires_at: Math.floor(Date.now() / 1000) + 3600, user: utilisateur });
sessionCourante = session();
const lien = () => `/rencontres/confirmer/?n=5012&t=${encodeURIComponent(recette.jeton)}`;
const send = (res, statut, body, type = 'application/json') => { res.writeHead(statut, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Content-Security-Policy': "connect-src 'self'; object-src 'none'; form-action 'self'" }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
const serveur = createServer(async (req, res) => {
  const u = new URL(req.url, origine);
  try {
    if (u.pathname === '/') { res.writeHead(302, { Location: lien() }); return res.end(); }
    if (u.pathname === '/vendor/supabase.mjs') return send(res, 200, `let session=${JSON.stringify(sessionCourante)};const ecouteurs=new Set();function publier(){for(const f of ecouteurs)f(session?'SIGNED_IN':'SIGNED_OUT',session)};export function createClient(){return {auth:{getSession:async()=>({data:{session},error:null}),getUser:async()=>({data:{user:session?.user||null},error:null}),refreshSession:async()=>({data:{session},error:null}),signInWithPassword:async(body)=>{const r=await fetch('/recette-connexion',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json();if(!r.ok)return {data:{session:null},error:d.error};session=d.session;try{localStorage.setItem('recette-confirmation-session',JSON.stringify(session))}catch{};publier();return {data:{session},error:null}},onAuthStateChange:(fn)=>{ecouteurs.add(fn);return {data:{subscription:{unsubscribe(){ecouteurs.delete(fn)}}}}}}}}`, 'text/javascript');
    if (u.pathname === '/recette-mode') {
      recette = baseConfirmationPhotos(); mode = u.searchParams.get('mode') || 'ancienne';
      utilisateur = { ...proprietairePhotos }; compteCree = !['nouveau', 'email'].includes(mode); motDePasse = 'fixture-demo-2026';
      creations = 0; connexions = 0; actionsRecues = [];
      if (['ancienne', 'panne'].includes(mode)) recette.db.profils_outil[0].confirme_at = '2026-11-02T11:56:03Z';
      if (!compteCree) recette.db.profils_outil[0].user_id = null;
      sessionCourante = ['nouveau', 'email', 'existant'].includes(mode) ? null : session();
      panneUpload = mode === 'panne';
      res.writeHead(302, { Location: lien() }); return res.end();
    }
    if (u.pathname === '/recette-connexion' && req.method === 'POST') {
      let texte = ''; for await (const chunk of req) texte += chunk; const b = JSON.parse(texte || '{}');
      if (!compteCree || b.email !== utilisateur.email || b.password !== motDePasse) return send(res, 400, { error: { code: 'invalid_credentials' } });
      if (!utilisateur.email_confirmed_at) return send(res, 400, { error: { code: 'email_not_confirmed' } });
      connexions++; sessionCourante = session(); return send(res, 200, { session: sessionCourante });
    }
    if (u.pathname === '/recette-confirmer-email') {
      if (!compteCree) return send(res, 409, { error: 'compte_fictif_absent' });
      utilisateur.email_confirmed_at = '2026-12-19T12:00:00Z'; sessionCourante = session();
      res.writeHead(302, { Location: lien() }); return res.end();
    }
    if (u.pathname === '/recette-etat') return send(res, 200, { confirme_at: recette.db.profils_outil[0].confirme_at, annonces: recette.db.annonces.map((a) => ({ status: a.status, fiche_ref: a.fiche_ref })), fichiers: recette.db.annonce_files.length, objets: recette.stockage.size, comptes_crees: creations, connexions, actions: actionsRecues, emails_reels: 0, push_reels: 0 });
    if (u.pathname === '/rencontres/swipe/' || u.pathname === '/mon-espace/') return send(res, 200, '<!doctype html><meta charset="utf-8"><h1>Recette : annonce activée</h1><p>La page de confirmation a terminé et redirigé ici.</p><p><a href="/recette-etat">Vérifier l’état fictif</a></p>', 'text/html');
    if (u.pathname === '/recette-upload' && req.method === 'PUT') {
      let taille = 0; for await (const chunk of req) taille += chunk.length;
      if (panneUpload) return send(res, 503, { error: 'panne_upload_fictive' });
      recette.deposer(u.searchParams.get('path'), { size: taille, mimetype: String(req.headers['content-type'] || 'image/jpeg') });
      return send(res, 200, { ok: true });
    }
    if (u.pathname.startsWith('/api/')) {
      let texte = ''; for await (const chunk of req) texte += chunk;
      const b = JSON.parse(texte || '{}');
      actionsRecues.push(b.action);
      if (b.action === 'annonce_creer_compte') {
        if (compteCree) return send(res, 409, { error: 'compte_existe' });
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email || '') || String(b.password || '').length < 8) return send(res, 400, { error: 'email_invalide' });
        compteCree = true; creations++; motDePasse = b.password; utilisateur = { ...proprietairePhotos, email: b.email, email_confirmed_at: mode === 'email' ? null : '2026-12-19T12:00:00Z' };
        return send(res, 200, { ok: true, ...(mode === 'email' ? { confirmation_requise: true } : {}) });
      }
      if (!actions.has(b.action)) return send(res, 503, { error: 'recette_hors_perimetre' });
      const d = await recette.run(b.action, b, { user: req.headers.authorization === 'Bearer fixture-photos' && sessionCourante ? utilisateur : null });
      if (d.uploads) d.uploads = d.uploads.map((up) => ({ ...up, url: `${origine}/recette-upload?path=${encodeURIComponent(up.path)}` }));
      return send(res, d.status, d);
    }
    const chemin = decodeURIComponent(u.pathname);
    let fichiers;
    if (chemin.startsWith('/assets/')) fichiers = [resolve(root, 'src', chemin.slice(8)), resolve(root, 'content', chemin.slice(8)), resolve(root, 'dist', `.${chemin}`)];
    else fichiers = [resolve(root, 'public', `.${chemin}`), resolve(root, 'dist', `.${chemin.endsWith('/') ? chemin + 'index.html' : chemin}`)];
    let contenu, fichier;
    for (const candidat of fichiers) {
      if (!candidat.startsWith(root + sep)) continue;
      try { contenu = await readFile(candidat); fichier = candidat; break; } catch (e) { if (!['ENOENT', 'EISDIR'].includes(e.code)) throw e; }
    }
    if (!contenu) return send(res, 404, 'Introuvable', 'text/plain');
    if (extname(fichier) === '.html') contenu = Buffer.from(contenu.toString().replace(/(<body[^>]*>)/i, `$1<aside style="padding:12px;background:#fff1be;color:#352917">RECETTE LOCALE · compte fictif · aucun email ni Push. <a href="/recette-mode?mode=ancienne">Ancienne fiche confirmée</a> · <a href="/recette-mode?mode=nouveau">Nouveau compte</a> · <a href="/recette-mode?mode=existant">Compte existant déconnecté (photos-fixture@example.com / fixture-demo-2026)</a> · <a href="/recette-mode?mode=email">Email à confirmer</a> · <a href="/recette-confirmer-email">Simuler le clic dans l’email</a> · <a href="/recette-mode?mode=panne">Échec d’envoi</a> · <a href="/recette-etat" target="_blank">État fictif</a></aside>`));
    return send(res, 200, contenu, mime[extname(fichier)] || 'application/octet-stream');
  } catch (e) { console.error(e.message); return send(res, 500, { error: 'recette_erreur' }); }
});
serveur.listen(port, '127.0.0.1', () => console.log(`${origine}${lien()}`));
process.once('SIGINT', () => serveur.close(() => process.exit(0)));
