// Recette du vrai espace membre, exclusivement avec des données et un paiement fictifs.
// node tests/serve-coeurs-envoyes.mjs → http://127.0.0.1:4186/mon-espace/#coeurs-envoyes
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../dist/', import.meta.url));
const uid = '11111111-1111-4111-8111-111111111111', date = '2026-12-10T18:00:00Z';
const user = { id: uid, email: 'recette@example.invalid', user_metadata: { first_name: 'Recette' }, app_metadata: {} };
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const mondes = new Map();
function monde(nom) {
  if (!mondes.has(nom)) mondes.set(nom, {
    credits: nom === 'credit' ? 1 : 0, commandes: 0, envois: 0, confirme: false,
    interets: [
      { id: '00000000-0000-4000-8000-000000000001', cible_ref: 41, statut: 'a_traiter', reponse: null, annulable: true },
      { id: '00000000-0000-4000-8000-000000000002', cible_ref: 42, statut: 'en_reserve', reponse: 'oui', reciproque: true, annulable: false },
      { id: '00000000-0000-4000-8000-000000000003', cible_ref: 43, statut: 'pas_compatible', reponse: 'non', fin: 'autre', annulable: false, relancable: { inclus: nom === 'inclus', restantes: nom === 'inclus' ? 2 : 0 } },
      { id: '00000000-0000-4000-8000-000000000004', cible_ref: 44, statut: 'pas_compatible', fin: 'moi', annulable: false },
      { id: '00000000-0000-4000-8000-000000000005', cible_ref: 45, statut: 'mis_en_relation', reponse: 'oui', annulable: false, etat_affiche: { code: 'a_ouvrir', libelle: 'Mise en relation enregistrée · discussion non ouverte' } },
    ].map((i) => ({ created_at: date, updated_at: date, ...i })),
  });
  return mondes.get(nom);
}
const profil = (w, nom) => ({ ok: true, profil: { ref: 15, status: 'publiee', prenom: 'Recette', mon_genre: 'femme', genre: 'femme', pays: 'France', ville: 'Ville fictive', matching: {}, medias_ok: true, photos: 2, sincerite: true, a_completer: [], incomplet: [], interets: w.interets, reinvitations: w.credits, reinvitation_payante_active: nom !== 'inactif' && nom !== 'inclus', matchs_lies: [], choisi_par: { nombre: 0, refs: [], inclus: true }, suivi: {}, matchs: { actifs: 0, limite: 3, capacite: 3, formule: 'passion' } } });
const lectures = {
  annonce_interets_recus: { ok: true, interets: [{ id: '00000000-0000-4000-8000-000000000006', pour: 15, le: date, statut: 'a_traiter', reponse: null, message: 'Merci pour ta réponse. J’aimerais échanger, si tu le souhaites.', fiche: { ref: 46, genre: 'homme', age: 38, ville: 'Ville fictive', pays: 'France', profil: 'Un portrait de recette.', recherche: 'Une relation sérieuse.' } }] },
  annonce_discussions: { ok: true, discussions: [] }, annonce_propositions: { ok: true, propositions: [{ id: '00000000-0000-4000-8000-000000000007', le: date, reponse: null, message: 'Une proposition fictive de Lamia.', fiche: { ref: 47, genre: 'homme', age: 40, ville: 'Ville fictive', pays: 'France', profil: 'Un profil proposé pour la recette.', recherche: 'Une relation sérieuse.' } }] },
  annonce_avis_lamia: { ok: true, avis: [] }, annonce_mes_photos: { ok: true, photos: [] },
  annonce_mes_blocages: { ok: true, blocages: [] }, annonce_mes_fiches_outil: { ok: true, fiches: [] },
  annonce_beta_moi: { ok: true, invitation: null }, annonce_coaching: { ok: true, creneaux: [], prestations: [], prochaine: null },
};
createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1:4186'), origine = new URL(req.headers.referer || url, 'http://127.0.0.1:4186');
  const nom = url.searchParams.get('recette') || origine.searchParams.get('recette') || 'standard', w = monde(nom);
  const send = (code, data, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Content-Security-Policy': "connect-src 'self'; object-src 'none'; form-action 'self'" }); res.end(typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data)); };
  try {
    if (url.pathname === '/recette-etat') return send(200, w);
    if (url.pathname === '/recette-paiement/') return send(200, `<!doctype html><meta charset="utf-8"><title>Paiement fictif</title><h1>PAIEMENT FICTIF — aucun débit</h1><p>Une réinvitation : 3 €, mot facultatif inclus.</p><a href="/mon-espace/?recette=${encodeURIComponent(nom)}&reinvitation=1&paiement=ok&session_id=cs_test_reinvitation#coeurs-envoyes">Simuler un paiement réussi</a><p><a href="/mon-espace/?recette=${encodeURIComponent(nom)}&reinvitation=1&paiement=annule#coeurs-envoyes">Annuler le paiement fictif</a></p>`, mime['.html']);
    if (url.pathname === '/vendor/supabase.mjs') return send(200, `const session={access_token:'recette',user:${JSON.stringify(user)}};export function createClient(){return {from:()=>({select:()=>({neq:async()=>({data:[]})})}),auth:{getSession:async()=>({data:{session}}),onAuthStateChange:f=>{queueMicrotask(()=>f('INITIAL_SESSION',session));return {data:{subscription:{unsubscribe(){}}}}},updateUser:async()=>({}),signOut:async()=>({})}};}`, mime['.mjs']);
    if (url.pathname.startsWith('/api/')) {
      let raw = ''; for await (const chunk of req) raw += chunk; const b = JSON.parse(raw || '{}');
      if (url.pathname === '/api/mes-achats') return send(200, { orders: [], abonnement: { abonnement: { formule: 'passion', statut: 'actif' }, unites: { reinvitation: w.credits } } });
      if (b.action === 'annonce_espace') return send(200, { ok: true, reponses: Object.fromEntries(Object.entries(lectures).map(([k, body]) => [k, { status: 200, body }])) });
      if (b.action === 'annonce_mon_profil') return nom === 'erreur' ? send(503, { error: 'temporary_failure' }) : send(200, profil(w, nom));
      if (lectures[b.action]) return send(200, lectures[b.action]);
      if (b.action === 'annonce_interet_annuler') {
        const i = w.interets.find((x) => x.id === b.id);
        if (nom === 'concurrent' && i) Object.assign(i, { reponse: 'oui', reciproque: true, annulable: false });
        if (!i?.annulable) return send(409, { error: 'interet_non_annulable' });
        Object.assign(i, { statut: 'pas_compatible', fin: 'moi', annulable: false }); return send(200, { ok: true });
      }
      if (b.action === 'abonnement_payer') {
        if (b.unite !== 'reinvitation' || b.cgv_accepted !== true || b.ref !== 43) return send(400, { error: 'bad_request' });
        if (w.credits) return send(409, { error: 'reinvitation_disponible' });
        w.commandes++; return send(200, { ok: true, url: `/recette-paiement/?recette=${encodeURIComponent(nom)}` });
      }
      if (b.action === 'abonnement_confirmer') {
        if (nom === 'attente') return send(200, { ok: true, statut: 'en_attente' });
        if (!w.confirme) { w.credits++; w.confirme = true; }
        return send(200, { ok: true, statut: 'paye', type: 'reinvitation' });
      }
      if (b.action === 'annonce_relancer') {
        const i = w.interets.find((x) => x.cible_ref === Number(b.ref));
        if (!i?.relancable) return send(409, { error: 'interet_non_relancable' });
        if (b.message != null && (typeof b.message !== 'string' || b.message.length > 200)) return send(400, { error: 'message_vide' });
        if (!i.relancable.inclus && !w.credits) return send(402, { error: 'reinvitation_requise' });
        if (!i.relancable.inclus) w.credits--;
        Object.assign(i, { statut: 'a_traiter', reponse: null, fin: null, message: b.message.trim(), relancable: null, annulable: true }); w.envois++;
        return send(200, { ok: true, ref: b.ref, reinvitations: w.credits });
      }
      if (b.action === 'live_erreur') return send(200, { ok: true });
      return send(200, { ok: true, inscriptions: [], commandes: [], salons: [], demandes: [], liste: [] });
    }
    let chemin = decodeURIComponent(url.pathname); if (chemin.endsWith('/')) chemin += 'index.html';
    const file = resolve(root, '.' + chemin); if (!file.startsWith(root.endsWith(sep) ? root : root + sep)) return send(404, '');
    let contenu = await readFile(file);
    if (extname(file) === '.html') contenu = Buffer.from(contenu.toString().replace(/(<body[^>]*>)/i, '$1<aside style="padding:12px;background:#fff0bd;color:#23304b">RECETTE LOCALE · profils et paiement fictifs · aucun débit ni accès production</aside>'));
    send(200, contenu, mime[extname(file)] || 'application/octet-stream');
  } catch (e) { send(e.code === 'ENOENT' ? 404 : 500, { error: 'recette_erreur' }); }
}).listen(4186, '127.0.0.1', () => console.log('Recette : http://127.0.0.1:4186/mon-espace/#coeurs-envoyes (variantes ?recette=credit|inclus|inactif|concurrent|erreur|attente)'));
