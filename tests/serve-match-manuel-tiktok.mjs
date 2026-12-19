// Recette du vrai tableau de bord, sans build, compte réel, email, Push ni accès externe.
// node tests/serve-match-manuel-tiktok.mjs
// http://127.0.0.1:4193/tableau-de-bord/#profil-61997 puis saisir 169 dans « Le mettre en relation ».
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ageAu, sansContact, normLien } from '../lib/annonces.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const ORIGINE = 'http://127.0.0.1:4193';
const DATE = '2026-12-19T12:00:00.000Z';
const ID = (n, p = 1) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const admin = { id: ID(900), email: 'admin-recette@example.invalid', email_confirmed_at: DATE, user_metadata: { first_name: 'Admin fictive' }, app_metadata: { role: 'admin' } };
const session = { access_token: 'session-locale-fictive', expires_at: 4102444800, user: admin };
const compte = (n, genre) => ({ id: ID(n, 2), user_id: ID(n), ref: n, prenom: `Membre fictif ${n}`, genre, birth_date: '1991-01-01', age: 35,
  ville: 'Ville fictive', pays: 'France', status: 'publiee', test: false, email: `membre-${n}@example.invalid`, matching: { contactReseau: `https://www.tiktok.com/@membre.fictif.${n}`, zoneGeo: 'France' },
  profil: 'Personne fictive, calme et attentive, utilisée seulement pour cette recette locale.', recherche: 'Une relation sérieuse et respectueuse.', age_min: 25, age_max: 50, pause_at: null, bloque_at: null, photos_moderation: { etat: 'valide', dispense: true }, medias: [], nb_photos: 0 });
const fiche = (n, genre, absent) => ({ ref: n, outil_id: `recette-locale-${n}`, user_id: null, prenom: `Fiche fictive ${n}`, pseudo: absent ? null : `fiche.fictive.${n}`,
  lien_reseau: absent ? null : `https://www.tiktok.com/@fiche.fictive.${n}`, genre, age: 33, ville: 'Ville fictive', pays: 'France', secteur: 'France', situation: 'Célibataire', enfants: 'Non',
  profil: 'Profil fictif utilisé pour vérifier une présentation anonyme.', recherche: 'Une rencontre sérieuse, avec un accord libre de chaque personne.', age_min: 25, age_max: 50,
  matching: {}, visible: true, retire_at: null, retiree: false, effacement_at: null, bloque_at: null, pause_at: null, confirme_at: DATE, confirmee: true });
const traces = { appels: [], ouverturesExternesBloquees: [], ecritures: [], emails: 0, push: 0, reseauServeurBloque: 0 };
const discussionsSimulees = [];
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

function modeDepuis(url, referer) {
  const ref = new URL(referer || '/', ORIGINE);
  const demande = url.searchParams.get('recette') || ref.searchParams.get('recette') || 'mixte';
  return { mode: ['mixte', 'fiches', 'comptes', 'erreur'].includes(demande) ? demande : 'mixte', absent: (url.searchParams.get('reseau') || ref.searchParams.get('reseau')) === 'absent' };
}
function donnees(absent = false) {
  return { annonces: [compte(169, 'homme'), compte(170, 'femme')], profils_outil: [fiche(61997, 'femme', absent), fiche(61998, 'homme', false)], contacts_lamia: [], blocages: [], discussions: [] };
}
function lectureLocale(db) {
  const couper = (s) => { let profondeur = 0, morceau = ''; const out = []; for (const c of s) { if (c === '(') profondeur++; if (c === ')') profondeur--; if (c === ',' && !profondeur) { out.push(morceau); morceau = ''; } else morceau += c; } if (morceau) out.push(morceau); return out; };
  const condition = (row, t) => {
    if (t.startsWith('or(')) return couper(t.slice(3, -1)).some((c) => condition(row, c));
    if (t.startsWith('and(')) return couper(t.slice(4, -1)).every((c) => condition(row, c));
    const m = /^([a-z_]+)\.(not\.is|is|eq|neq|in|gte|lte)\.(.*)$/.exec(t);
    if (!m) throw new Error(`Filtre de recette à compléter : ${t}`);
    const [, k, op, v] = m, x = row[k];
    if (op === 'is') return v === 'null' ? x == null : String(x) === v;
    if (op === 'not.is') return x != null;
    if (op === 'in') return v.slice(1, -1).split(',').includes(String(x));
    if (op === 'eq') return String(x) === v;
    if (op === 'neq') return String(x) !== v;
    return op === 'gte' ? String(x) >= v : String(x) <= v;
  };
  return async (path) => {
    const u = new URL(path, ORIGINE), table = u.pathname.split('/').pop();
    if (!(table in db)) throw new Error(`Table non simulée : ${table}`);
    let rows = [...db[table]];
    for (const [k, v] of u.searchParams) {
      if (['select', 'order', 'limit', 'offset'].includes(k)) continue;
      rows = rows.filter((r) => condition(r, ['or', 'and'].includes(k) ? `${k}${v}` : `${k}.${v}`));
    }
    const debut = Number(u.searchParams.get('offset')) || 0, limite = Number(u.searchParams.get('limit')) || rows.length;
    return structuredClone(rows.slice(debut, debut + limite));
  };
}
function listeComptes(db) {
  return db.annonces.map((a) => ({ id: a.user_id, email: a.email, cree_le: DATE, vu_le: DATE, email_confirme: true, etat: 'valide', admin: false, sans_profil: false, inscriptions: [], annonces: [a], fiches: [],
    profil: { real_first_name: a.prenom, display_name: a.prenom, gender: a.genre, birth_date: a.birth_date, city: a.ville, country: a.pays, profile_status: 'active' } }));
}
function detail(db, b) {
  const a = b.user_id ? db.annonces.find((p) => p.user_id === b.user_id) : db.annonces.find((p) => p.ref === Number(b.ref));
  const f = db.profils_outil.find((p) => p.ref === Number(b.ref));
  if (!a && !f) return { error: 'not_found' };
  const commun = { ok: true, sans_compte: !a, annonces: a ? [a] : [], fiches: f ? [f] : [], choisi_par: [], journal: [], noms: {}, discussions: [], choix: [], cadeaux: [], produits: [],
    blocages: { fait: [], subi: [] }, signalements: { fait: [], subi: [] }, credits: { match: 0, speed_dating: 0, coaching: 0 }, formule: 'decouverte', formule_offerte: null };
  return !a ? commun : { ...commun, compte: { id: a.user_id, email: a.email, prenom: a.prenom, cree_le: DATE, vu_le: DATE, bloque: false, admin: false, derniere_action: DATE },
    activite: { swipes_oui: 0, swipes_non: 0, demandes: 0, recus: 0, en_cours: [], dematchs: 0, messages: 0, photos: 0, videos: 0 } };
}
const etatPilote = () => ({ ok: true, reglages: { actif: false, parPersonne: 3, scoreMin: 55 }, relations: [], propositions: [], en_attente: [], bloques: [] });

async function repondreApi(b, db, contexte) {
  traces.appels.push({ action: b.action || null, op: b.op || null, a: b.a ?? null, b: b.b ?? null, ref: b.ref ?? null });
  if (b.action === 'comptes_liste') return { ok: true, comptes: listeComptes(db), soirees: [] };
  if (b.action === 'annonce_profil_detail') return detail(db, b);
  if (b.action === 'match_direct_message_tiktok') {
    if (contexte.mode === 'erreur') return Response.json({ error: 'temporary_failure' }, { status: 503 });
    // Vraie production du message ; seules les lectures sont remplacées par les tables fictives ci-dessus.
    const { actionMessageManuelTiktok } = await import('../lib/match-manuel-tiktok.mjs');
    return actionMessageManuelTiktok(b, { admin: true, user: admin, read: lectureLocale(db), ageAu, sansContact, normLien,
      now: () => new Date(DATE), lienFiche: (ref) => `https://lamia-femme-berbere.com/rencontres/confirmer/?n=${ref}&t=recette-fictive-sans-validite` });
  }
  if (b.action === 'outil_matcher' || (b.action === 'annonce_pilote' && b.op === 'matcher')) {
    const a = Number(b.a), c = Number(b.b), refs = [...db.annonces, ...db.profils_outil];
    if (!refs.some((p) => p.ref === a) || !refs.some((p) => p.ref === c)) return Response.json({ error: 'profil_absent' }, { status: 404 });
    if (![a, c].every((r) => db.annonces.some((p) => p.ref === r && p.user_id))) return Response.json({ error: 'pas_de_compte', relais_possible: true, a, b: c, message: 'Aucune discussion ouverte : un compte manque. Prépare les propositions à transmettre sur TikTok.' }, { status: 409 });
    if (!discussionsSimulees.some((d) => d.a === a && d.b === c)) discussionsSimulees.push({ a, b: c, simulation: true });
    return { ...etatPilote(), fait: `n° ${a} ↔ n° ${c} (simulation locale)`, discussion: ID(1, 3), notifications: [], notifies: [] };
  }
  if (b.action === 'match_direct_liste') return { ok: true, profils: [...db.annonces, ...db.profils_outil].map((p) => ({ ...p, compte: Boolean(p.user_id) })) };
  if (b.action === 'match_direct_compatibles') {
    const ref = Number(b.ref), profils = [...db.annonces, ...db.profils_outil], cible = profils.find((p) => p.ref === ref);
    if (!cible) return Response.json({ error: 'not_found' }, { status: 404 });
    const autre = profils.find((p) => p.ref === (ref === 61997 ? 169 : ref === 169 ? 61997 : ref === 61998 ? 61997 : 169));
    const ligne = (p) => ({ ref: p.ref, prenom: p.prenom || p.pseudo, sexe: p.genre, age: p.age, ville: p.ville, pays: p.pays,
      score: 88, payant: false, placesPleines: false, deja: null, manques: [], raisons: ['Compatibilité fictive pour tester les boutons'], reserves: [], blocages: [],
      controles: { age: { etat: 'ok' }, secteur: { etat: 'ok' } } });
    return { ok: true, cible: ligne(cible), compatibles: autre ? [ligne(autre)] : [], unCritere: [], refusent: [], horsRegles: [], ecartes: [], total: profils.length - 1 };
  }
  if (b.action === 'live_outil_membre') {
    const ref = Number(b.ref), p = [...db.annonces, ...db.profils_outil].find((v) => v.ref === ref);
    if (!p) return Response.json({ error: 'not_found' }, { status: 404 });
    return { ok: true, membre: { ref, prenom: p.prenom || p.pseudo, genre: p.genre, age: p.age, ville: p.ville, pays: p.pays, profil: 'validé (recette)', pause: false, bloque: false, compte: Boolean(p.user_id), joignable: Boolean(p.user_id), telephones: 0, formule: 'decouverte', erreurs: [], demandes: { bloquees: [], fiches_sans_compte: [], envoyees: 0 } } };
  }
  if (b.action === 'annonce_photos_miniatures') return { ok: true, photos: {} };
  if (b.action === 'annonce_journal') return { ok: true, journal: [], non_lus: 0, categories: [] };
  if (b.action === 'annonce_matchs_a_relayer') return { ok: true, demandes: [], total: 0, total_a_transmettre: 0, total_filtres: 0, offset: 0, limite: 20 };
  if (b.action === 'annonce_fiches_admin') return { ok: true, fiches: db.profils_outil.map((f) => ({ ...f, confirmation: 'confirmee', compte: false })), total: 2 };
  if (b.action === 'annonce_pilote') return etatPilote();
  if (b.action === 'live_erreur') return { ok: true };
  return Response.json({ error: 'recette_hors_perimetre' }, { status: 503 });
}

function securiteNavigateur(mode, absent) {
  return `<aside style="position:relative;z-index:10000;background:#fff0bd;padding:9px;color:#23304b;font:14px system-ui" data-recette-bandeau>
    <strong>RECETTE LOCALE · aucune donnée réelle · aucun email ni Push.</strong>
    <span> Cas : ${mode}${absent ? ' · TikTok de 61997 absent' : ''}. Pour le test principal : saisir 169 dans le formulaire Matcher de la fiche 61997.</span>
    <nav><a href="/tableau-de-bord/?recette=mixte#profil-61997">61997 + membre169</a> · <a href="/tableau-de-bord/?recette=mixte&reseau=absent#profil-61997">TikTok manquant</a> · <a href="/tableau-de-bord/?recette=fiches#profil-61997">Deux fiches : 61997 +61998</a> · <a href="/tableau-de-bord/?recette=comptes#profil-169">Deux comptes : 169 +170</a> · <a href="/tableau-de-bord/?recette=erreur#profil-61997">Erreur de lecture</a> · <a href="/recette-etat" target="_blank">Compteurs locaux</a></nav><output data-recette-externe></output></aside>
    <script>
      const fetchLocal=window.fetch.bind(window);window.fetch=(input,init)=>{const u=new URL(typeof input==='string'?input:input.url,location.href);return u.origin===location.origin?fetchLocal(input,init):Promise.reject(new Error('Réseau externe interdit pendant la recette'));};
      function bloquerExterne(url){const u=new URL(url,location.href);document.querySelector('[data-recette-externe]').textContent='Ouverture externe empêchée : '+u.href;fetchLocal('/recette-trace',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:u.href})}).catch(()=>{});}
      document.addEventListener('click',e=>{const a=e.target.closest('a[href]');if(a&&new URL(a.href,location.href).origin!==location.origin){e.preventDefault();bloquerExterne(a.href);}},true);
      const ouvrirLocal=window.open.bind(window);window.open=(url,...args)=>{if(url&&new URL(url,location.href).origin!==location.origin){bloquerExterne(url);return null;}return ouvrirLocal(url,...args);};
    </script>`;
}
async function fichierLocal(path) {
  const bases = path.startsWith('/assets/') ? ['src', 'content', 'dist/assets'] : ['public', 'dist'];
  const nom = path.startsWith('/assets/') ? path.slice('/assets/'.length) : path.replace(/^\//, '');
  for (const base of bases) {
    const dossier = resolve(ROOT, base), file = resolve(dossier, nom), rel = relative(dossier, file);
    if (!rel || rel.startsWith('..') || isAbsolute(rel)) continue;
    try { return { data: await readFile(file), file }; } catch (e) { if (e.code !== 'ENOENT' && e.code !== 'EISDIR') throw e; }
  }
  throw Object.assign(new Error('absent'), { code: 'ENOENT' });
}

export function creerServeurMatchManuelTiktok() {
  return createServer(async (req, res) => {
    const u = new URL(req.url, ORIGINE), contexte = modeDepuis(u, req.headers.referer), db = donnees(contexte.absent);
    const send = (status, data, type = 'application/json; charset=utf-8') => {
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'self'; connect-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; object-src 'none'; form-action 'self'; frame-src 'none'; worker-src 'none'; base-uri 'none'" });
      res.end(typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data));
    };
    try {
      if (u.pathname === '/vendor/supabase.mjs') return send(200, `const session=${JSON.stringify(session)};export function createClient(){return{auth:{getSession:async()=>({data:{session},error:null}),refreshSession:async()=>({data:{session},error:null}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>({error:null})}}}`, mime['.js']);
      if (u.pathname === '/recette-etat') return send(200, { ...traces, discussionsSimulees });
      if (u.pathname === '/recette-trace') { let raw = ''; for await (const c of req) raw += c; traces.ouverturesExternesBloquees.push(JSON.parse(raw || '{}').url || ''); return send(200, { ok: true }); }
      if (u.pathname.startsWith('/api/')) {
        let raw = ''; for await (const c of req) raw += c;
        const body = raw ? JSON.parse(raw) : { action: u.searchParams.get('action') };
        const r = await repondreApi(body, db, contexte);
        if (r instanceof Response) return send(r.status, await r.json());
        return send(r.error ? 404 : 200, r);
      }
      let path = decodeURIComponent(u.pathname);
      if (path === '/' || /^\/tableau-de-bord\/?$/.test(path)) path = '/tableau-de-bord.html';
      else if (path.endsWith('/')) path += 'index.html';
      const { data: contenu, file } = await fichierLocal(path);
      let data = contenu;
      if (extname(file) === '.html') data = Buffer.from(contenu.toString().replace(/(<body[^>]*>)/i, `$1${securiteNavigateur(contexte.mode, contexte.absent)}`));
      return send(200, data, mime[extname(file)] || 'application/octet-stream');
    } catch (e) { return send(e.code === 'ENOENT' ? 404 : 500, { error: 'recette_indisponible', detail: e.message }); }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const fetchInitial = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const u = new URL(typeof input === 'string' ? input : input.url);
    if (u.origin === ORIGINE) return fetchInitial(input, init);
    traces.reseauServeurBloque++; throw new Error('Réseau externe interdit dans cette recette');
  };
  const serveur = creerServeurMatchManuelTiktok();
  serveur.listen(4193, '127.0.0.1', () => console.log(`${ORIGINE}/tableau-de-bord/#profil-61997`));
  process.once('SIGINT', () => serveur.close(() => process.exit(0)));
}
