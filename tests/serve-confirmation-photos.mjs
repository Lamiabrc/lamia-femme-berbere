// Recette du vrai parcours, avec comptes et stockage entièrement fictifs.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { baseConfirmationPhotos, proprietairePhotos } from './helpers/confirmation-photos-base.mjs';

const root = resolve('.'), origine = 'http://127.0.0.1:4194';
let recette = baseConfirmationPhotos(), panneUpload = false;
recette.db.profils_outil[0].confirme_at = '2026-11-02T11:56:03Z';
const actions = new Set(['annonce_fiche_outil', 'annonce_lier_fiche_outil', 'annonce_ajouter_medias', 'annonce_medias_verifier', 'annonce_confirmer_outil', 'annonce_modifier_outil', 'annonce_retirer_outil', 'annonce_effacer_outil']);
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json' };
const session = { access_token: 'fixture-photos', expires_at: Math.floor(Date.now() / 1000) + 3600, user: proprietairePhotos };
const lien = () => `/rencontres/confirmer/?n=5012&t=${encodeURIComponent(recette.jeton)}`;
const send = (res, statut, body, type = 'application/json') => { res.writeHead(statut, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Content-Security-Policy': "connect-src 'self'; object-src 'none'; form-action 'self'" }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
const serveur = createServer(async (req, res) => {
  const u = new URL(req.url, origine);
  try {
    if (u.pathname === '/') { res.writeHead(302, { Location: lien() }); return res.end(); }
    if (u.pathname === '/vendor/supabase.mjs') return send(res, 200, `const session=${JSON.stringify(session)};export function createClient(){return {auth:{getSession:async()=>({data:{session},error:null}),getUser:async()=>({data:{user:session.user},error:null}),refreshSession:async()=>({data:{session},error:null}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}}}`, 'text/javascript');
    if (u.pathname === '/recette-mode') {
      recette = baseConfirmationPhotos();
      if (u.searchParams.get('mode') !== 'nouvelle') recette.db.profils_outil[0].confirme_at = '2026-11-02T11:56:03Z';
      panneUpload = u.searchParams.get('mode') === 'panne';
      res.writeHead(302, { Location: lien() }); return res.end();
    }
    if (u.pathname === '/recette-etat') return send(res, 200, { confirme_at: recette.db.profils_outil[0].confirme_at, annonces: recette.db.annonces.map((a) => ({ status: a.status, fiche_ref: a.fiche_ref })), fichiers: recette.db.annonce_files.length, objets: recette.stockage.size, emails: 0, push: 0 });
    if (u.pathname === '/recette-upload' && req.method === 'PUT') {
      let taille = 0; for await (const chunk of req) taille += chunk.length;
      if (panneUpload) return send(res, 503, { error: 'panne_upload_fictive' });
      recette.deposer(u.searchParams.get('path'), { size: taille, mimetype: String(req.headers['content-type'] || 'image/jpeg') });
      return send(res, 200, { ok: true });
    }
    if (u.pathname.startsWith('/api/')) {
      let texte = ''; for await (const chunk of req) texte += chunk;
      const b = JSON.parse(texte || '{}');
      if (!actions.has(b.action)) return send(res, 503, { error: 'recette_hors_perimetre' });
      const d = await recette.run(b.action, b, { user: req.headers.authorization === 'Bearer fixture-photos' ? proprietairePhotos : null });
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
    if (extname(fichier) === '.html') contenu = Buffer.from(contenu.toString().replace(/(<body[^>]*>)/i, `$1<aside style="padding:12px;background:#fff1be;color:#352917">RECETTE LOCALE · compte fictif · aucun email ni Push. <a href="/recette-mode?mode=ancienne">Ancienne fiche confirmée</a> · <a href="/recette-mode?mode=nouvelle">Nouvelle confirmation</a> · <a href="/recette-mode?mode=panne">Échec d’envoi</a> · <a href="/recette-etat" target="_blank">État fictif</a></aside>`));
    return send(res, 200, contenu, mime[extname(fichier)] || 'application/octet-stream');
  } catch (e) { console.error(e.message); return send(res, 500, { error: 'recette_erreur' }); }
});
serveur.listen(4194, '127.0.0.1', () => console.log(`${origine}${lien()}`));
process.once('SIGINT', () => serveur.close(() => process.exit(0)));
