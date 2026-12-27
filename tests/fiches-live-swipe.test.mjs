import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAnnonces } from '../lib/annonces.mjs';

// Une petite base en mémoire qui comprend les filtres utilisés (eq, in, is.null, not.is.null, or, and).
function base(initial = {}, { valides = false } = {}) {
  const db = { annonces: [], profils_outil: [], annonce_interets: [], annonce_passes: [], blocages: [], discussions: [], propositions: [], platform_settings: [], scores_outil: [], ...initial };
  for (const [n, f] of (db.annonce_files || []).entries()) if (f.kind === 'photo' && !f.storage_path) f.storage_path = `${f.annonce_id}/photo-${n + 1}.jpg`;
  // Les scénarios de rencontre partent explicitement de membres validés par Lamia.
  // Les scénarios d'inscription gardent « valides:false » et testent l'attente réelle.
  if(valides) for(const f of db.profils_outil.filter(f=>f.user_id)) if(!db.annonces.some(a=>a.user_id===f.user_id)) db.annonces.push({id:`a-${f.user_id}`,ref:3000+db.annonces.length,user_id:f.user_id,email:`${f.user_id.slice(2)}@example.com`,status:'publiee',prenom:f.user_id.slice(2),genre:f.genre,birth_date:'1991-01-01',pays:f.pays,ville:f.ville,age_min:f.age_min,age_max:f.age_max,en_match:false,test:false,visible_anonyme:false,fiche_ref:f.ref,outil_id:f.outil_id,matching:{zoneGeo:f.secteur||''}});
  for(const a of db.annonces) if(a.status==='publiee') a.photos_moderation={...(a.photos_moderation||{}),reception_photos:{ids:db.annonce_files?db.annonce_files.filter(f=>f.annonce_id===a.id&&f.kind==='photo').map(f=>f.id):[1,2].map(n=>`${a.id}-photo-${n}`),verifie_at:'2026-11-01T10:00:00Z'}};
  let n = 1000;
  const cond = (ligne, c) => {
    const m = c.match(/^([a-z_]+)\.(not\.is|is|eq|neq|in|gte|lte)\.(.*)$/s);
    if (!m) return true;
    const [, k, op, v0] = m; const v = decodeURIComponent(v0); const x = ligne[k];
    if (op === 'eq') return String(x) === v;
    if (op === 'neq') return String(x) !== v;
    if (op === 'is') return x === null || x === undefined;
    if (op === 'not.is') return x !== null && x !== undefined;
    if (op === 'lte') return x != null && new Date(x) <= new Date(v);
    if (op === 'in') return v.replace(/[()"]/g, '').split(',').includes(String(x));
    return true;
  };
  const decouper = (s) => { const out = []; let d = 0, c = ''; for (const ch of s) { if (ch === '(') d += 1; if (ch === ')') d -= 1; if (ch === ',' && d === 0) { out.push(c); c = ''; } else c += ch; } if (c) out.push(c); return out; };
  const evalue = (ligne, c) => {
    if (c.startsWith('or(')) return decouper(c.slice(3, -1)).some((y) => evalue(ligne, y));
    if (c.startsWith('and(')) return decouper(c.slice(4, -1)).every((y) => evalue(ligne, y));
    return cond(ligne, c);
  };
  const filtrer = (table, qs) => {
    let lignes = db[table] || [];
    for (const part of qs.split('&')) {
      const i = part.indexOf('='); if (i < 0) continue;
      const k = part.slice(0, i), v = part.slice(i + 1);
      if (['select', 'order', 'limit', 'on_conflict'].includes(k)) continue;
      lignes = lignes.filter((l) => (k === 'or' ? evalue(l, `or${v}`) : cond(l, `${k}.${v}`)));
    }
    return lignes;
  };
  const coupe = (u) => { const m = u.match(/^\/rest\/v1\/([a-z_]+)\??(.*)$/); return m ? [m[1], m[2]] : [null, '']; };
  const read = async (u) => {
    if (u.includes('declarations_sincerite')) return [{ user_id: 'ok' }]; // bonne foi déjà déclarée, sauf test dédié
    if (u.includes('annonce_files?annonce_id=eq.') && u.includes('kind=in.')) return [{ kind: 'photo' }, { kind: 'photo' }];
    if (u.includes('/annonce_files?') && u.includes('kind=eq.photo') && u.includes('annonce_id=in.') && !db.annonce_files) return decodeURIComponent(u.match(/annonce_id=in\.\(([^)]*)\)/)[1]).split(',').flatMap((id) => [1,2].map(n => ({ id:`${id}-photo-${n}`,annonce_id:id,kind:'photo',storage_path:`${id}/photo-${n}.jpg`,mime:'image/jpeg' }))); // tout le monde a ses 2 photos distinctes, sauf test dédié
    const [t, qs] = coupe(u); if (!t) return [];
    let l = filtrer(t, qs);
    if (t === 'annonce_interets') l = l.map((i) => ({ ...i, annonces: db.annonces.find((a) => a.id === i.demandeur_id) }));
    const lim = qs.match(/limit=(\d+)/); return lim ? l.slice(0, Number(lim[1])) : l;
  };
  const insert = async (t, r) => {
    if (t === 'annonces' && r.fiche_ref && db.annonces.some((a) => a.fiche_ref === r.fiche_ref)) throw new Error('unique');
    if (t === 'annonce_interets' && db.annonce_interets.some((i) => i.demandeur_id === r.demandeur_id && i.cible_ref === r.cible_ref)) throw new Error('unique');
    n += 1; const ligne = { id: `id-${n}`, ...(t === 'annonces' ? { ref: n, en_match: false, test: false } : {}), ...(t === 'annonce_interets' ? { statut: 'a_traiter', reciproque: false, created_at: '2026-11-03T00:00:00Z' } : {}), ...r };
    (db[t] ||= []).push(ligne); return ligne;
  };
  const patch = async (t, f, v) => { for (const l of filtrer(t, f)) Object.assign(l, v); return { ok: true }; };
  const call = async (u, o = {}) => {
    if (u.startsWith('/rest/v1/annonce_interets?on_conflict=') && o.method === 'POST') {
      const row=JSON.parse(o.body);if(db.annonce_interets.some((i)=>i.demandeur_id===row.demandeur_id&&i.cible_ref===row.cible_ref))return Response.json([]);
      return Response.json([await insert('annonce_interets',row)]);
    }
    if (o.method === 'DELETE') { const [t, qs] = coupe(u); const sup = new Set(filtrer(t, qs)); db[t] = db[t].filter((l) => !sup.has(l)); return Response.json(o.headers?.Prefer === 'return=representation' ? [...sup] : []); }
    if (u.includes('/auth/v1/admin/users/')) return new Response(JSON.stringify({ id: u.split('/').pop(), email: 'x@example.com', user_metadata: {} }));
    if (o.method === 'POST' && u.includes('/platform_settings?on_conflict=key')) { const row = JSON.parse(o.body); db.platform_settings = [...db.platform_settings.filter((x) => x.key !== row.key), row]; return new Response('[]'); }
    return new Response('[]');
  };
  const alertes = [];
  const ctx = (user) => ({ env: { SUPABASE_SERVICE_ROLE_KEY: 'x' }, call, read, insert, patch, admin: false, user, ipHash: 'h', now: () => new Date('2026-11-03T12:00:00Z'), email: async () => true, alerter: async (x) => { alertes.push(x.titre); }, formuleDe: async () => 'decouverte' });
  return { db, ctx, alertes };
}
const FICHE = (ref, user_id, genre, extra = {}) => ({ ref, outil_id: `o-${ref}`, user_id, genre, age: 35, ville: 'Lyon', pays: 'France', visible: true, retire_at: null, confirme_at: '2026-11-01T00:00:00Z', profil: 'Sérieux', recherche: 'Sérieuse', updated_at: '2026-11-01', ...extra });
const UUID_NINA = '00000000-0000-4000-8000-000000000011';
const NINA = { id: 'u-nina', email: 'nina@example.com', user_metadata: { first_name: 'Nina' } };
const RACHID = { id: 'u-rachid', email: 'rachid@example.com', user_metadata: { first_name: 'Rachid' } };
const annonceNina = () => ({ id: 'a-nina', ref: 11, user_id: 'u-nina', email: 'nina@example.com', status: 'publiee', prenom: 'Nina', genre: 'femme', en_match: false, test: false, visible_anonyme: true, anonyme_ok: true, birth_date: '1990-01-01', pays: 'France', matching: { religion: 'islam', niveauEtudeCategorie: 'bac', situation: 'celibataire' }, age_min: 25, age_max: 60, profil: 'p', recherche: 'r' });
const lire = async (r) => ({ status: r.status, ...(await r.json()) });

test('cœur vers une fiche sans compte : une seule alerte à transmettre, même au second clic', async () => {
  for (const action of ['annonce_swipe', 'annonce_interet']) {
    const { db, ctx } = base({ annonces: [annonceNina()], profils_outil: [FICHE(100001, null, 'homme')] });
    const alertes = [], courriels = [];
    const c = { ...ctx(NINA), alerter: async (a) => { alertes.push(a); }, email: async (...args) => { courriels.push(args); return true; } };
    for (let n = 0; n < 2; n += 1) {
      const r = await lire(await handleAnnonces(action, { ref: 100001, choix: 'oui' }, c));
      assert.equal(r.status, 200, action);
    }
    assert.equal(db.annonce_interets.length, 1, action);
    const nouvelles = alertes.filter((a) => a.tag === 'match_a_relayer');
    assert.equal(nouvelles.length, 1, action);
    assert.equal(nouvelles[0].lien, '/tableau-de-bord/#matchs-a-relayer');
    assert.match(nouvelles[0].titre, /n° 11 → fiche n° 100001/);
    assert.equal(alertes.length, 1, 'pas de deuxième alerte générique pour la même demande');
    assert.equal(courriels.length, 0, 'aucun email vers une personne sans compte');
  }
});

test('fiche liée à un compte et non validée : aucun intérêt ni alerte de relai', async () => {
  const { db, ctx } = base({ annonces: [annonceNina()], profils_outil: [FICHE(100001, 'u-rachid', 'homme')] });
  const alertes = [];
  const r = await lire(await handleAnnonces('annonce_swipe', { ref: 100001, choix: 'oui' }, { ...ctx(NINA), alerter: async (a) => { alertes.push(a); } }));
  assert.equal(r.status, 403);
  assert.equal(db.annonce_interets.length, 0);
  assert.equal(alertes.filter((a) => a.tag === 'match_a_relayer').length, 0);
});

test('accord pour plusieurs matchs : un échec de sauvegarde ne confirme ni ne déclenche de mise en relation',async()=>{
  const {db,ctx}=base({annonces:[annonceNina()]});
  const c=ctx(NINA),appel=c.call;
  const r=await lire(await handleAnnonces('annonce_matchs_multiples',{choix:'oui'},{...c,call:async(u,o)=>u.includes('/platform_settings?on_conflict=key')?new Response('{}',{status:503}):appel(u,o)}));
  assert.equal(r.status,503);assert.equal(r.error,'preference_indisponible');
  assert.deepEqual(db.platform_settings,[]);assert.deepEqual(db.annonce_interets,[]);
});

test('fiche historique confirmée sans date exacte : lien pour compléter, aucune création approximative', async () => {
  const { db, ctx } = base({ profils_outil: [FICHE(100001, 'u-rachid', 'homme')] });
  const r = await lire(await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID)));
  assert.equal(r.status, 404); assert.equal(r.error, 'fiche_a_confirmer');
  assert.match(r.lien, /rencontres\/confirmer\/\?n=100001/);
  assert.equal(db.annonces.length, 0);
});

test('le profil interne n’apparaît jamais dans la liste des autres', async () => {
  const { ctx } = base({ annonces: [annonceNina()], profils_outil: [FICHE(100001, 'u-rachid', 'homme')] }, { valides:true });
  await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID));
  const r = await lire(await handleAnnonces('annonce_swipe_liste', {}, ctx(NINA)));
  assert.deepEqual(r.profils.map((p) => p.ref), [100001]);
});

test('fiche pas confirmée : on demande de confirmer, sans rien créer', async () => {
  const { db, ctx } = base({ profils_outil: [FICHE(100001, 'u-rachid', 'homme', { confirme_at: null })] });
  const r = await lire(await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID)));
  assert.equal(r.error, 'fiche_a_confirmer');
  assert.equal(db.annonces.length, 0);
});

test('fiche sans âge : message dédié, rien de créé', async () => {
  const { db, ctx } = base({ profils_outil: [FICHE(100001, 'u-rachid', 'homme', { age: null })] });
  assert.equal((await lire(await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID)))).error, 'fiche_a_confirmer');
  assert.equal(db.annonces.length, 0);
});

test('réciprocité : elle choisit sa fiche après qu’il l’a choisie', async () => {
  const { db, ctx } = base({ annonces: [annonceNina()], profils_outil: [FICHE(100001, 'u-rachid', 'homme')] }, { valides:true });
  await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID));
  let r = await lire(await handleAnnonces('annonce_swipe', { ref: 11, choix: 'oui' }, ctx(RACHID)));
  assert.equal(r.match, false);
  r = await lire(await handleAnnonces('annonce_swipe', { ref: 100001, choix: 'oui' }, ctx(NINA)));
  assert.equal(r.match, true);
  assert.equal(db.annonce_interets.every((i) => i.reciproque), true);
});

test('réciprocité : il la choisit après qu’elle a choisi sa fiche', async () => {
  const { db, ctx } = base({ annonces: [annonceNina()], profils_outil: [FICHE(100001, 'u-rachid', 'homme')] }, { valides:true });
  await handleAnnonces('annonce_swipe', { ref: 100001, choix: 'oui' }, ctx(NINA));
  await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID));
  const r = await lire(await handleAnnonces('annonce_swipe', { ref: 11, choix: 'oui' }, ctx(RACHID)));
  assert.equal(r.match, true);
  assert.equal(db.annonce_interets.filter((i) => i.reciproque).length, 2);
});

test('un seul match : engagé par sa fiche, il ne peut plus matcher ; le dématch le libère', async () => {
  const { db, ctx } = base({ annonces: [annonceNina()], profils_outil: [FICHE(100001, 'u-rachid', 'homme'), FICHE(100002, null, 'femme')] }, { valides:true });
  await handleAnnonces('annonce_swipe', { ref: 100001, choix: 'oui' }, ctx(NINA));
  await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID));
  await handleAnnonces('annonce_swipe', { ref: 11, choix: 'oui' }, ctx(RACHID)); // réciproque : mise en relation automatique
  const profil = db.annonces.find((a) => a.fiche_ref === 100001);
  assert.equal(db.annonce_interets.filter((i) => i.statut === 'mis_en_relation').length, 1);
  // Discussion ouverte mais personne n'a écrit : la place reste libre (Lamia, 4 déc. 2026).
  assert.equal(profil.en_match, false);
  // Premier échange réciproque : la place est prise.
  for (const d of db.discussions) d.engagee_at = '2026-12-04T18:00:00Z';
  profil.en_match = true; // ce que fait l'envoi du message qui engage la discussion
  const refus = await lire(await handleAnnonces('annonce_swipe', { ref: 100002, choix: 'oui' }, ctx(RACHID)));
  assert.equal(refus.error, 'limite_matchs');
  await handleAnnonces('annonce_dematcher', {}, ctx(RACHID));
  assert.equal(profil.en_match, false);
  assert.equal(db.annonces.find((a) => a.ref === 11).en_match, false);
  assert.equal(db.annonce_interets.filter((i) => i.statut === 'mis_en_relation').length, 0);
});

test('blocage : bloquer sa fiche vaut aussi pour son profil, dans les deux sens', async () => {
  const { db, ctx } = base({ annonces: [annonceNina()], profils_outil: [FICHE(100001, 'u-rachid', 'homme')] }, { valides:true });
  await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID));
  db.blocages.push({ auteur_user: 'u-nina', auteur_ref: 11, cible_ref: 100001, cible_user: 'u-rachid' });
  const n = await lire(await handleAnnonces('annonce_swipe_liste', {}, ctx(NINA)));
  assert.deepEqual(n.profils.map((p) => p.ref), []);
  const r = await lire(await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID)));
  assert.deepEqual(r.profils.map((p) => p.ref), []);
  const z = await lire(await handleAnnonces('annonce_swipe', { ref: 11, choix: 'oui' }, ctx(RACHID)));
  assert.equal(z.match, false);
  assert.equal(db.annonce_interets.length, 0);
});

test('retirer sa fiche retire aussi son profil interne', async () => {
  const { db, ctx } = base({ annonces: [{id:'a-rachid',ref:3000,user_id:'u-rachid',fiche_ref:100001,status:'a_verifier',birth_date:'1991-01-01'}], profils_outil: [FICHE(100001, 'u-rachid', 'homme')] });
  await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID));
  assert.equal(db.annonces[0].status, 'a_verifier');
  await db; const { jetonAnnonce } = await import('../lib/annonces.mjs');
  const t = jetonAnnonce({ SUPABASE_SERVICE_ROLE_KEY: 'x' }, 'outil-100001', 'confirmer');
  await handleAnnonces('annonce_retirer_outil', { n: 100001, t }, ctx(RACHID));
  assert.equal(db.annonces[0].status, 'retiree');
});

test('zone et âge : dans les deux sens, en cas de doute on garde', async () => {
  const { zoneAccepte, ageEtLieuOk } = await import('../content/matching-options.mjs');
  assert.equal(zoneAccepte('France · Marseille', 'France'), true);
  assert.equal(zoneAccepte('France', 'Algérie'), false);
  assert.equal(zoneAccepte('Algerie', 'Algérie'), true);
  assert.equal(zoneAccepte('Autre que Algerie', 'Algerie'), false);
  assert.equal(zoneAccepte('Autre que Algerie', 'Canada'), true);
  assert.equal(zoneAccepte('Europe', 'France'), true);
  assert.equal(zoneAccepte('Amerique', 'USA'), true);
  assert.equal(zoneAccepte("N'importe ou", 'Algerie'), true);
  assert.equal(zoneAccepte('Pas important · Tizi Ouzou', 'Canada'), true);
  assert.equal(zoneAccepte('', 'France'), true);
  assert.equal(zoneAccepte('France', ''), true);
  const moi = { age: 45, age_min: 30, age_max: 50, pays: 'France', secteur: 'France' };
  assert.equal(ageEtLieuOk(moi, { age: 35, age_min: 30, age_max: 50, pays: 'France', secteur: 'France' }), true);
  assert.equal(ageEtLieuOk(moi, { age: 35, age_min: 25, age_max: 35, pays: 'France', secteur: 'France' }), false, 'elle ne cherche pas mon âge');
  assert.equal(ageEtLieuOk(moi, { age: 25, pays: 'France', secteur: 'France' }), false, 'hors de ma tranche');
  assert.equal(ageEtLieuOk(moi, { age: 35, pays: 'Algerie', secteur: 'France' }), false, 'pas dans ma zone');
  assert.equal(ageEtLieuOk(moi, { age: 35, pays: 'France', secteur: 'Algerie' }), false, 'je ne suis pas dans sa zone');
  assert.equal(ageEtLieuOk(moi, { age: null, pays: '', secteur: '' }), true);
});

test('liste : mes critères d’âge et de lieu, ceux qui me cherchent aussi d’abord, puis les mieux notés, score de la fiche repris', async () => {
  const { db, ctx } = base({
    profils_outil: [FICHE(100001, 'u-rachid', 'homme', { secteur: 'France', age_min: 25, age_max: 40 }),
      FICHE(100002, null, 'femme', { age: 30, secteur: 'France · Lyon', pays: 'France' }),
      FICHE(100003, null, 'femme', { age: 31, secteur: 'France', pays: 'France' }),
      FICHE(100004, null, 'femme', { age: 30, secteur: 'France', pays: 'Algerie' }),
      FICHE(100005, null, 'femme', { age: 55, secteur: 'France', pays: 'France' }),
      FICHE(100006, null, 'femme', { age: 30, secteur: 'Canada', pays: 'France' })],
    scores_outil: [{ a_ref: 100001, b_ref: 100002, score: 40 }, { a_ref: 100003, b_ref: 100001, score: 90 }],
  }, { valides:true });
  const r = await lire(await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID)));
  // 100006 cherche au Canada et il vit en France : elle ne lui est plus proposée (barrière des critères).
  // Hors de mes critères à moi (pays, âge) : à la fin, marquées.
  assert.deepEqual(r.profils.map((p) => p.ref).slice(0, 2), [100003, 100002]);
  assert.ok(!r.profils.some((p) => p.ref === 100006));
  assert.deepEqual(r.profils.slice(2).map((p) => [p.ref, p.hors_criteres]).sort(), [[100004, true], [100005, true]]);
  assert.equal(db.annonces[0].matching.zoneGeo, 'France');
});

test('le swipe ne s’arrête jamais : les profils passés reviennent, jamais ceux déjà choisis ni bloqués', async () => {
  const { db, ctx } = base({ profils_outil: [FICHE(100001, 'u-rachid', 'homme'), FICHE(100002, null, 'femme'), FICHE(100003, null, 'femme'), FICHE(100004, null, 'femme')] }, { valides:true });
  await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID));
  await handleAnnonces('annonce_swipe', { ref: 100002, choix: 'non' }, ctx(RACHID));
  await handleAnnonces('annonce_swipe', { ref: 100003, choix: 'oui' }, ctx(RACHID));
  db.blocages.push({ auteur_user: 'u-rachid', auteur_ref: db.annonces[0].ref, cible_ref: 100004 });
  let r = await lire(await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID)));
  assert.deepEqual(r.profils.map((p) => [p.ref, p.revu]), [[100002, true]]);
  await handleAnnonces('annonce_swipe', { ref: 100002, choix: 'non' }, ctx(RACHID)); // repasser une seconde fois ne casse rien
  r = await lire(await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID)));
  assert.equal(r.profils.length, 1);
  const oui = await lire(await handleAnnonces('annonce_swipe', { ref: 100002, choix: 'oui' }, ctx(RACHID))); // seconde chance
  assert.equal(oui.ok, true);
  r = await lire(await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID)));
  assert.equal(r.profils.length, 0);
});

test('recommandation : posée sur la fiche, visible dans la liste, retirable', async () => {
  const { badgesProfil } = await import('../content/matching-options.mjs');
  assert.match(badgesProfil({ recommande: true }), /Recommandé par Lamia/);
  assert.match(badgesProfil({ piece_identite: true }), /pièce d’identité/);
  assert.equal(badgesProfil({}), '');
  const { db, ctx } = base({ profils_outil: [FICHE(100001, 'u-rachid', 'homme'), FICHE(100002, null, 'femme', { recommande_at: '2026-11-03' })] }, { valides:true });
  const r = await lire(await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID)));
  assert.equal(r.profils[0].recommande, true);
  const admin = { ...ctx({ id: 'adm', email: 'a@x.fr' }), admin: true };
  await handleAnnonces('annonce_recommander', { ref: db.annonces[0].ref, oui: true }, admin); // le profil interne renvoie vers sa fiche
  assert.ok(db.profils_outil[0].recommande_at);
  await handleAnnonces('annonce_recommander', { ref: 100001, oui: false }, admin);
  assert.equal(db.profils_outil[0].recommande_at, null);
  assert.equal((await handleAnnonces('annonce_recommander', { ref: 100001, oui: true }, ctx(RACHID))).status, 403);
});

test('Passion : 3 matchs en cours ; finir l’un garde les autres et libère une place', async () => {
  const { db, ctx } = base({ annonces: [annonceNina()], profils_outil: [FICHE(100001, 'u-rachid', 'homme'), FICHE(100003, 'u-karim', 'homme'), FICHE(100005, 'u-yanis', 'homme'), FICHE(100004, null, 'homme')] }, { valides:true });
  const KARIM = { id: 'u-karim', email: 'karim@example.com', user_metadata: { first_name: 'Karim' } };
  const YANIS = { id: 'u-yanis', email: 'yanis@example.com', user_metadata: { first_name: 'Yanis' } };
  const passion = (u) => ({ ...ctx(u), formuleDe: async (mail) => (mail === NINA.email ? 'passion' : 'decouverte') });
  // Nina accepte que d'autres matchs s'ouvrent pendant sa discussion (son match le verra).
  await handleAnnonces('annonce_matchs_multiples', { choix: 'oui' }, passion(NINA));
  for (const ref of [100001, 100003, 100005]) await handleAnnonces('annonce_swipe', { ref, choix: 'oui' }, passion(NINA));
  for (const u of [RACHID, KARIM, YANIS]) { await handleAnnonces('annonce_swipe_liste', {}, passion(u)); await handleAnnonces('annonce_swipe', { ref: 11, choix: 'oui' }, passion(u)); }
  const nina = db.annonces.find((a) => a.ref === 11);
  assert.equal(db.annonce_interets.filter((i) => i.statut === 'mis_en_relation').length, 3);
  for (const d of db.discussions) d.engagee_at = '2026-12-04T18:00:00Z'; // ils se sont tous écrit
  assert.equal((await lire(await handleAnnonces('annonce_swipe', { ref: 100004, choix: 'oui' }, passion(NINA)))).error, 'limite_matchs');
  const { profil } = await lire(await handleAnnonces('annonce_mon_profil', {}, passion(NINA)));
  assert.equal(profil.matchs.limite, 3);
  assert.equal(profil.matchs_lies.length, 3);
  // Discussion ouverte : le dématch passe par elle, pour se dire au revoir.
  assert.equal((await lire(await handleAnnonces('annonce_dematcher', { ref: 100001 }, passion(NINA)))).error, 'dematch_dans_discussion');
  for (const d of db.discussions) d.close_raison = 'expiree';
  await handleAnnonces('annonce_dematcher', { ref: 100001 }, passion(NINA));
  assert.equal(db.annonce_interets.filter((i) => i.statut === 'mis_en_relation').length, 2);
  assert.equal(nina.en_match, false); // une place libre, les autres matchs continuent
  assert.deepEqual(db.annonce_interets.filter((i) => i.statut === 'mis_en_relation').map((i) => i.cible_ref).sort(), [100003, 100005]);
});
test('match offert en live : retiré (matchs illimités)', async () => {
  const { db, ctx } = base({ annonces: [annonceNina()] });
  const lamia = { ...ctx(NINA), admin: true };
  const a = db.annonces[0]; a.id = UUID_NINA;
  const r = await handleAnnonces('annonce_moderer', { annonce_id: UUID_NINA, decision: 'bonus_match' }, lamia);
  assert.equal(r.status, 410);
  assert.ok(!a.matchs_bonus);
});

test('swipe : les personnes qui ont un compte passent d’abord, même moins bien notées', async () => {
  const { ctx } = base({
    profils_outil: [FICHE(100001, 'u-rachid', 'homme'), FICHE(100002, null, 'femme'), FICHE(100003, 'u-sans', 'femme')],
    scores_outil: [{ a_ref: 100001, b_ref: 100002, score: 95 }, { a_ref: 100001, b_ref: 100003, score: 40 }],
  }, { valides:true });
  const r = await lire(await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID)));
  assert.deepEqual(r.profils.map((p) => p.ref), [100003, 100002]);
});


test('tableau de bord : profil complet avec photos, jamais la pièce d’identité', async () => {
  const { db, ctx } = base({ annonces: [{ id: 'a1', ref: 7, user_id: null, prenom: 'Nina', genre: 'femme', birth_date: '1990-01-01', profil: 'Je suis douce', matching: { profession: 'Infirmière' }, phone: '+33600000000', ip_hash: 'secret' }] });
  db.annonce_files = [{ annonce_id: 'a1', kind: 'photo', storage_path: 'p1', position: 1 }, { annonce_id: 'a1', kind: 'identite', storage_path: 'id1', position: 0 }];
  const c = ctx(null);
  c.admin = true;
  const lus = [];
  const lire0 = c.read;
  c.read = async (u) => {
    if (u.includes('annonce_files?annonce_id=in.')) { lus.push(u); return db.annonce_files.filter((f) => f.kind !== 'identite'); }
    return lire0(u);
  };
  const call0 = c.call;
  c.call = async (u, o) => (u.includes('/storage/v1/object/sign/') ? new Response(JSON.stringify(JSON.parse(o.body).paths.map((path) => ({ path, signedURL: `/signe/${path}` })))) : call0(u, o));
  const r = await lire(await handleAnnonces('annonce_profil_detail', { ref: 7 }, c));
  const a = r.annonces[0];
  assert.equal(a.profil, 'Je suis douce');
  assert.equal(a.phone, '+33600000000');
  assert.equal(a.medias.length, 1);
  assert.equal(a.ip_hash, undefined);
  assert.match(lus[0], /kind=in\.\(photo,video\)/);
  assert.doesNotMatch(JSON.stringify(a), /id1/);
});


// Cas du 9 nov. 2026 (n° 30 ↔ fiche n° 11556) : oui réciproque sur une fiche sortie de l'export, la personne ayant son annonce sur le site.
const casFicheMasquee = (extraRachid = {}) => base({
  annonces: [annonceNina(), { id: 'a-rachid', ref: 12, user_id: 'u-rachid', email: 'rachid@example.com', status: 'publiee', prenom: 'Rachid', genre: 'homme', en_match: false, test: false, fiche_ref: 100001, pays: 'France', matching: {}, ...extraRachid }],
  profils_outil: [FICHE(100001, 'u-rachid', 'homme', { visible: false })],
  annonce_interets: [{ id: 'i-1', demandeur_id: 'a-nina', cible_ref: 100001, statut: 'a_traiter', reciproque: true, reponse: 'oui', via: 'swipe', created_at: '2026-11-02T00:00:00Z' }],
});
const lancerPilote = (ctx) => handleAnnonces('annonce_pilote', { op: 'lancer' }, { ...ctx({ id: 'adm', email: 'a@x.fr' }), admin: true });

test('fiche masquée mais reliée à une annonce publiée : le oui réciproque est mis en relation', async () => {
  const { db, ctx } = casFicheMasquee();
  await lancerPilote(ctx);
  assert.equal(db.annonce_interets.find((i) => i.id === 'i-1').statut, 'mis_en_relation');
});

test('fiche masquée dont l’annonce est en pause : pas de mise en relation', async () => {
  const { db, ctx } = casFicheMasquee({ pause_at: '2026-11-03T10:00:00Z' });
  await lancerPilote(ctx);
  assert.equal(db.annonce_interets.find((i) => i.id === 'i-1').statut, 'a_traiter');
});

// Tableau de bord, Activité : Lamia met deux personnes en relation à la main (14 nov. 2026).
const matcherMain = (ctx, corps) => handleAnnonces('annonce_pilote', corps, { ...ctx({ id: 'adm', email: 'a@x.fr' }), admin: true });
const annonceKarim = (extra = {}) => ({ id: 'a-karim', ref: 12, user_id: 'u-karim', email: 'karim@example.com', status: 'publiee', prenom: 'Karim', genre: 'homme', en_match: false, test: false, pays: 'France', matching: {}, ...extra });

test('mise en relation à la main sans demande : la demande est créée et passe en relation', async () => {
  const { db, ctx } = base({ annonces: [annonceNina(), annonceKarim()] });
  const r = await lire(await matcherMain(ctx, { op: 'matcher', a: '11', b: '12' }));
  assert.equal(r.status, 200);
  assert.equal(r.fait, 'n° 11 ↔ n° 12');
  const i = db.annonce_interets.find((x) => x.cible_ref === 12);
  assert.equal(i.statut, 'mis_en_relation');
  assert.equal(i.via, 'lamia_main');
  assert.equal(r.statut.matchs.length, 1);
});

test('mise en relation à la main : elle passe même quand la formule est déjà pleine', async () => {
  const { db, ctx } = base({
    annonces: [annonceNina(), annonceKarim(), { ...annonceKarim({ id: 'a-autre', ref: 13, user_id: 'u-autre', email: 'autre@example.com', prenom: 'Autre' }) }],
    annonce_interets: [{ id: 'i-deja', demandeur_id: 'a-nina', cible_ref: 13, statut: 'mis_en_relation', reciproque: true, created_at: '2026-11-02T00:00:00Z' }],
  });
  const r = await lire(await matcherMain(ctx, { op: 'matcher', a: '12', b: '11' }));
  assert.equal(r.status, 200);
  assert.equal(db.annonce_interets.find((x) => x.demandeur_id === 'a-karim' && x.cible_ref === 11).statut, 'mis_en_relation');
});

test('mise en relation à la main : Lamia matche aussi un profil pas encore validé, mais pas un profil retiré', async () => {
  const { ctx } = base({ annonces: [annonceNina(), annonceKarim({ status: 'retiree' })] });
  const r = await lire(await matcherMain(ctx, { op: 'matcher', a: '11', b: '12' }));
  assert.equal(r.status, 409);
  assert.equal(r.error, 'pas_de_compte');
  const v = base({ annonces: [annonceNina(), annonceKarim({ status: 'a_verifier' })] });
  const ok = await lire(await matcherMain(v.ctx, { op: 'matcher', a: '11', b: '12' }));
  assert.equal(ok.ok, true);
});

test('mise en relation à la main : deux fiches sans compte sont refusées sans faux match hors appli', async () => {
  const { ctx, db } = base({ profils_outil: [FICHE(100001, null, 'homme'), FICHE(100002, null, 'femme')] });
  const r = await lire(await matcherMain(ctx, { op: 'matcher', a: '100001', b: '100002' }));
  assert.equal(r.status, 409); assert.equal(r.error, 'pas_de_compte');
  assert.equal(r.hors_appli, undefined); assert.equal(db.annonce_interets.length, 0); assert.equal(db.discussions.length, 0);
});

test('nouveau match manuel prioritaire sur un email récent, puis aucun renvoi au second clic', async () => {
  const { db, ctx } = base({ annonces: [annonceNina(), annonceKarim()], alertes_membres: [
    { id: 'recent-n', user_id: 'u-nina', email_envoye: true, created_at: '2026-11-03T11:30:00Z' },
    { id: 'recent-k', user_id: 'u-karim', email_envoye: true, created_at: '2026-11-03T11:30:00Z' },
  ] });
  const mails = [], evenements = [], c = { ...ctx({ id: 'adm' }), admin: true, email: async (mail,_titre,_html,_texte,_essentiel,options) => { mails.push(mail); evenements.push(options?.evenement); return true; } };
  const matcher = () => handleAnnonces('annonce_pilote', { op: 'matcher', a: '11', b: '12' }, c).then(lire);
  const r = await matcher();
  assert.equal(r.status, 200); assert.equal(r.discussion.cree, true);
  assert.equal(r.notifications.length, 2); assert.ok(r.notifications.every(n => n.notifications === 0 && n.email_envoye));
  assert.equal(mails.length, 2);
  assert.deepEqual(evenements,[`match:${r.discussion.id}`,`match:${r.discussion.id}`]);
  const encore = await matcher();
  assert.equal(encore.status, 200); assert.equal(encore.discussion.cree, false);
  assert.deepEqual(encore.notifications, []); assert.equal(mails.length, 2); assert.equal(db.discussions.length, 1);
  const inverse = await lire(await handleAnnonces('annonce_pilote', { op: 'matcher', a: '12', b: '11' }, c));
  assert.equal(inverse.discussion.id, r.discussion.id); assert.equal(inverse.discussion.cree, false);
  assert.equal(mails.length, 2); assert.equal(db.discussions.length, 1); assert.equal(db.annonce_interets.length, 1);
});

test('ancienne relation fermée : une RPC indisponible ne confirme ni nouveau chat ni notification', async () => {
  const { db, ctx } = base({ annonces: [annonceNina(), annonceKarim()],
    annonce_interets: [{ id: 'ancien', demandeur_id: 'a-nina', cible_ref: 12, statut: 'mis_en_relation' }],
    discussions: [{ id: 'ancien-chat', interet_id: 'ancien', a_user: 'u-nina', b_user: 'u-karim', a_ref: 11, b_ref: 12,
      ferme_at: '2026-11-02', close_raison: 'dematch', dematch_at: '2026-11-02' }],
  });
  let mails = 0;
  const r = await lire(await handleAnnonces('annonce_pilote', { op: 'matcher', a: '11', b: '12' }, {
    ...ctx({ id: 'adm' }), admin: true, email: async () => { mails++; return true; },
  }));
  assert.equal(r.status, 409); assert.equal(r.error, 'discussion_indisponible');
  assert.match(r.message, /n’a pas pu être confirmée/); assert.equal(mails, 0);
  assert.equal(db.discussions.length, 1); assert.equal(db.discussions[0].close_raison, 'dematch');
  assert.equal((db.alertes_membres || []).length, 0);
});

test('première ouverture refusée : intérêt conservé à traiter et aucun email promettant un match', async () => {
  const { db, ctx } = base({ annonces: [annonceNina(), annonceKarim()] });
  const c = ctx({ id: 'adm' }); let mails = 0;
  const r = await lire(await handleAnnonces('annonce_pilote', { op: 'matcher', a: '11', b: '12' }, {
    ...c, admin: true, insert: async (table, row) => { if (table === 'discussions') throw Error('indisponible'); return c.insert(table, row); },
    email: async () => { mails++; return true; },
  }));
  assert.equal(r.status, 409); assert.equal(r.error, 'discussion_indisponible');
  assert.equal(db.annonce_interets[0].statut, 'a_traiter'); assert.equal(mails, 0);
});

test('ancien statut en relation : un rematch non forcé doit encore respecter la capacité réelle', async () => {
  const { ctx } = base({ annonces: [annonceNina(), annonceKarim()],
    annonce_interets: [{ id: UUID_NINA, demandeur_id: 'a-nina', cible_ref: 12, statut: 'mis_en_relation' }],
    discussions: [
      { id: 'ancienne', interet_id: UUID_NINA, a_user: 'u-nina', b_user: 'u-karim', a_ref: 11, b_ref: 12,
        ferme_at: '2026-11-02', close_raison: 'dematch' },
      { id: 'autre', interet_id: 'autre', a_user: 'u-nina', b_user: 'u-autre', a_ref: 11, b_ref: 99,
        ferme_at: '2026-11-10', dematch_at: null, close_raison: null },
    ],
  });
  const r = await lire(await handleAnnonces('match_demande_statut', { id: UUID_NINA, statut: 'mis_en_relation' }, { ...ctx({ id: 'adm' }), admin: true }));
  assert.equal(r.status, 409); assert.equal(r.error, 'deja_en_match');
});

test('où en est un profil : ses matchs en cours et les oui réciproques en attente', async () => {
  const { ctx } = base({
    annonces: [annonceNina(), annonceKarim()],
    discussions: [{ id: 'd-1', interet_id: 'i-1', a_user: 'u-nina', b_user: 'u-karim', a_ref: 11, b_ref: 12, ferme_at: '2026-12-01T00:00:00Z' }],
    annonce_interets: [
      { id: 'i-1', demandeur_id: 'a-nina', cible_ref: 12, statut: 'mis_en_relation', reciproque: true, created_at: '2026-11-02T00:00:00Z' },
      { id: 'i-2', demandeur_id: 'a-karim', cible_ref: 100009, statut: 'a_traiter', reciproque: true, created_at: '2026-11-02T00:00:00Z' },
    ],
  });
  const r = await lire(await matcherMain(ctx, { op: 'statut', ref: '12' }));
  assert.deepEqual(r.statut.matchs.map((m) => m.avec), [11]);
  assert.deepEqual(r.statut.reciproques.map((m) => m.avec), [100009]);
  assert.equal(r.statut.profil, 'validé');
});

test('voir le profil de son match : oui en relation, non sinon', async () => {
  const annonceKarim2 = { id: 'a-karim', ref: 12, user_id: 'u-karim', email: 'karim@example.com', status: 'publiee', prenom: 'Karim', genre: 'homme', en_match: true, test: false, pays: 'France', matching: {}, profil: 'Je suis calme.', recherche: 'Une femme sérieuse.' };
  const { ctx } = base({ annonces: [annonceNina(), annonceKarim2], annonce_interets: [{ id: 'i-1', demandeur_id: 'a-nina', cible_ref: 12, statut: 'mis_en_relation', reciproque: true, created_at: '2026-11-02T00:00:00Z' }] });
  const vu = await lire(await handleAnnonces('annonce_fiche_match', { ref: 12 }, ctx({ id: 'u-nina', email: 'nina@example.com', email_confirmed_at: '2026' })));
  assert.equal(vu.status, 200);
  assert.equal(vu.fiche.ref, 12);
  assert.equal(vu.fiche.prenom, undefined);
  assert.equal(vu.fiche.recommande, false); // match fait par le swipe, pas par Lamia
  const autreSens = await lire(await handleAnnonces('annonce_fiche_match', { ref: 11 }, ctx({ id: 'u-karim', email: 'karim@example.com', email_confirmed_at: '2026' })));
  assert.equal(autreSens.status, 200);
  const pasLui = await lire(await handleAnnonces('annonce_fiche_match', { ref: 99 }, ctx({ id: 'u-nina', email: 'nina@example.com', email_confirmed_at: '2026' })));
  assert.equal(pasLui.status, 403);
});

// Paires bloquées (15 nov. 2026) : les deux personnes sont prévenues, une seule fois par raison.
test('paire bloquée : les deux sont prévenus une fois, avec la raison', async () => {
  const karim = { id: 'a-karim', ref: 12, user_id: 'u-karim', email: 'karim@example.com', status: 'publiee', prenom: 'Karim', genre: 'homme', en_match: false, test: false, pays: 'France', matching: {} };
  const { db, ctx } = base({
    annonces: [{ ...annonceNina(), en_match: true }, karim],
    annonce_interets: [{ id: 'i-b', demandeur_id: 'a-karim', cible_ref: 11, statut: 'a_traiter', reciproque: true, created_at: '2026-11-02T00:00:00Z' }],
    platform_settings: [{ key: 'pilote', value: { actif: true } }],
  });
  const lancer = () => handleAnnonces('annonce_pilote', { op: 'lancer' }, { ...ctx({ id: 'adm', email: 'a@x.fr' }), admin: true });
  await lancer();
  assert.equal(db.annonce_interets.find((x) => x.id === 'i-b').bloque_alerte, 'plein:11');
  const nos = () => (db.alertes_membres || []).filter((x) => /dit oui aussi|réciproque, mais/.test(x.titre));
  assert.equal(nos().length, 2);
  assert.ok(nos().some((x) => /Nina/.test(x.titre)) && nos().some((x) => /Karim/.test(x.titre)));
  await lancer();
  assert.equal(nos().length, 2);
});

// Miroir outil ↔ site (15 nov. 2026) : archivé ou supprimé dans l'outil = retiré du site (le compte reste) ; un doublon est relié.
test('profil validé sans ses 2 photos : remis en attente et prévenu, revalidable dès les photos ; les profils créés en live aussi (16 nov. 2026)', async () => {
  const { db, ctx } = base({
    annonces: [{ id: 'a-x', ref: 40, user_id: 'u-x', email: 'x@example.com', status: 'publiee', prenom: 'Xa', genre: 'femme', test: false },
      { id: 'a-y', ref: 41, user_id: 'u-y', email: 'y@example.com', status: 'publiee', prenom: 'Yo', genre: 'homme', test: false },
      { id: 'a-f', ref: 42, user_id: 'u-f', email: 'f@example.com', status: 'publiee', prenom: 'Fi', genre: 'homme', test: false, fiche_ref: 100009 }],
    annonce_files: [{ id: 'p1', annonce_id: 'a-y', kind: 'photo' }, { id: 'p2', annonce_id: 'a-y', kind: 'photo' }, { id: 'p3', annonce_id: 'a-x', kind: 'photo' }],
  });
  await lancerPilote(ctx);
  assert.deepEqual(db.annonces.map((a) => [a.ref, a.status]), [[40, 'a_verifier'], [41, 'publiee'], [42, 'a_verifier']]);
});

test('fiche liée sans 2 photos : invisible ; deux photos et validation humaine ouvrent sa visibilité', async () => {
  const { db, ctx } = base({
    profils_outil: [FICHE(100001, 'u-rachid', 'homme'), FICHE(100002, 'u-lina', 'femme'), FICHE(100003, null, 'femme')],
    annonces: [{ id: 'a-lina', ref: 20, user_id: 'u-lina', email: 'lina@example.com', status: 'publiee', prenom: 'Lina', genre: 'femme', en_match: false, test: false, fiche_ref: 100002 }],
    annonce_files: [{ id: 'p1', annonce_id: 'a-lina', kind: 'photo' }],
  }, { valides:true });
  let r = await lire(await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID)));
  const att = () => Object.fromEntries(r.profils.map((p) => [p.ref, p.attente_validation]));
  assert.deepEqual(att(), { 100003: true });
  db.annonce_files.push({ id: 'p2', annonce_id: 'a-lina', kind: 'photo', storage_path:'a-lina/photo-2.jpg' });
  db.annonces.find(a=>a.id==='a-lina').photos_moderation.reception_photos.ids.push('p2');
  db.annonces.find(a=>a.id==='a-lina').status='publiee'; // validation humaine explicite de la fixture
  r = await lire(await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID)));
  assert.deepEqual(att(), { 100002: false, 100003: true });
});

test('revenir en arrière dans le swipe : Découverte seulement le dernier profil', async () => {
  const { db, ctx } = base({
    profils_outil: [FICHE(100001, 'u-rachid', 'homme')],
    annonces: [{...annonceNina(), id:'a-rachid',ref:3000,user_id:'u-rachid',email:RACHID.email,genre:'homme',fiche_ref:100001}, { ...annonceNina(), id: 'a-cible-30', ref: 30, user_id: 'u-cible-30', status: 'publiee', test: false }, { ...annonceNina(), id: 'a-cible-31', ref: 31, user_id: 'u-cible-31', status: 'publiee', test: false }],
    annonce_passes: [{ demandeur_id: 'a-rachid', cible_ref: 31, created_at: '2026-11-16T09:00:00Z' }, { demandeur_id: 'a-rachid', cible_ref: 30, created_at: '2026-11-16T08:00:00Z' }], // la base les rend du plus récent au plus ancien
  });
  await lire(await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID))); // crée son profil interne
  const id = db.annonces.find((a) => a.user_id === 'u-rachid').id;
  db.annonce_passes.forEach((p) => { p.demandeur_id = id; });
  assert.equal((await handleAnnonces('annonce_swipe_annuler', { ref: 30 }, ctx(RACHID))).status, 403);
  assert.equal((await handleAnnonces('annonce_swipe_annuler', { ref: 31 }, ctx(RACHID))).status, 200);
});

test('formule prise pendant un match : pas d’autre match sans l’accord de la personne (réclamation du 16 nov. 2026)', async () => {
  const { db, ctx } = base({ annonces: [annonceNina()], profils_outil: [FICHE(100001, 'u-rachid', 'homme'), FICHE(100003, 'u-karim', 'homme')] }, { valides:true });
  const KARIM = { id: 'u-karim', email: 'karim@example.com', user_metadata: { first_name: 'Karim' } };
  const passion = (u) => ({ ...ctx(u), formuleDe: async (mail) => (mail === NINA.email ? 'passion' : 'decouverte') });
  for (const ref of [100001, 100003]) await handleAnnonces('annonce_swipe', { ref, choix: 'oui' }, passion(NINA));
  await handleAnnonces('annonce_swipe_liste', {}, passion(RACHID)); await handleAnnonces('annonce_swipe', { ref: 11, choix: 'oui' }, passion(RACHID));
  for (const d of db.discussions) d.engagee_at = '2026-12-04T18:00:00Z'; // Nina et Rachid se sont écrit
  await handleAnnonces('annonce_swipe_liste', {}, passion(KARIM)); await handleAnnonces('annonce_swipe', { ref: 11, choix: 'oui' }, passion(KARIM));
  // Une seule mise en relation : la deuxième attend l'accord de Nina.
  assert.equal(db.annonce_interets.filter((i) => i.statut === 'mis_en_relation').length, 1);
  const { profil } = await lire(await handleAnnonces('annonce_mon_profil', {}, passion(NINA)));
  assert.equal(profil.matchs.places_en_attente, true);
  // « Pas pendant le premier échange » : rien avant 24 h.
  await handleAnnonces('annonce_matchs_multiples', { choix: '24h' }, passion(NINA));
  const r = await lire(await handleAnnonces('annonce_mon_profil', {}, passion(NINA)));
  assert.equal(r.profil.matchs.choix_multiples, '24h');
  assert.equal(r.profil.matchs.limite, 1);
});

test('dématch en cours (48 h d’au revoir) : pas de nouveau match sans l’accord, même avec l’offre gratuite (17 nov. 2026)', async () => {
  const { db, ctx } = base({ annonces: [annonceNina()] });
  db.discussions = [{ id: 'd1', a_user: NINA.id, b_user: 'u-x', ouverte_at: '2026-11-10T10:00:00Z', ferme_at: '2099-01-01T00:00:00Z', dematch_at: '2026-11-16T10:00:00Z', close_raison: null }];
  let { profil } = await lire(await handleAnnonces('annonce_mon_profil', {}, ctx(NINA)));
  assert.equal(profil.matchs.places_en_attente, true);
  assert.equal(profil.matchs.limite, 0);
  assert.equal(profil.matchs.capacite, 1); // l'offre reste à une place ; seul le consentement bloque l'ouverture
  await handleAnnonces('annonce_matchs_multiples', { choix: 'oui' }, ctx(NINA));
  ({ profil } = await lire(await handleAnnonces('annonce_mon_profil', {}, ctx(NINA))));
  assert.equal(profil.matchs.limite, 1);
});

test('affichage Passion : capacité trois, cinq intérêts en attente et un au revoir, sans changer la limite de consentement', async()=>{
  const {ctx}=base({annonces:[annonceNina()],annonce_interets:Array.from({length:5},(_,i)=>({id:'p'+i,demandeur_id:'a-nina',cible_ref:100020+i,statut:'a_traiter',reciproque:true})),
    discussions:[{id:'d1',interet_id:'ancien',a_user:NINA.id,b_user:'u-x',a_ref:11,b_ref:20,ouverte_at:'2026-11-01T00:00:00Z',ferme_at:'2026-11-05T00:00:00Z',dematch_at:'2026-11-03T00:00:00Z',close_raison:null}]});
  const {profil}=await lire(await handleAnnonces('annonce_mon_profil',{}, {...ctx(NINA),formuleDe:async()=> 'passion'}));
  assert.equal(profil.matchs.limite,0);assert.equal(profil.matchs.capacite,3);assert.equal(profil.matchs.actifs,0);assert.equal(profil.matchs.en_attente,5);assert.equal(profil.matchs.au_revoir_nombre,1);
});

test('qui t’a choisi ne repropose ni les réponses déjà données, ni les réciproques, ni les profils retirés', async()=>{
  const autres=[30,31,32,33].map((ref)=>({...annonceNina(),id:'a-'+ref,ref,user_id:'u-'+ref,status:ref===33?'retiree':'publiee'}));
  const {ctx}=base({annonces:[annonceNina(),...autres],annonce_interets:[
    {id:'oui',demandeur_id:'a-30',cible_ref:11,statut:'a_traiter',reponse:'oui',reciproque:true},
    {id:'reciproque',demandeur_id:'a-31',cible_ref:11,statut:'a_traiter',reponse:null,reciproque:true},
    {id:'a-repondre',demandeur_id:'a-32',cible_ref:11,statut:'a_traiter',reponse:null,reciproque:false},
    {id:'retiree',demandeur_id:'a-33',cible_ref:11,statut:'a_traiter',reponse:null,reciproque:false}]});
  const {profil}=await lire(await handleAnnonces('annonce_mon_profil',{}, {...ctx(NINA),formuleDe:async()=> 'passion'}));
  assert.deepEqual(profil.choisi_par.refs,[32]);assert.equal(profil.choisi_par.nombre,1);
});

test('passage de l’heure : un « plus de place » périmé est levé, et l’action tourne sans erreur (17 nov. 2026)', async () => {
  const { db, ctx } = base({ annonces: [{ ...annonceNina(), en_match: true }] });
  const r = await handleAnnonces('annonce_matchs_cron', {}, { ...ctx(null), cron: true });
  assert.equal(r.status, 200);
  const j = await lire(r);
  assert.equal(j.ok, true);
  assert.equal(db.annonces[0].en_match, false);
  assert.equal((await handleAnnonces('annonce_matchs_cron', {}, ctx(NINA))).status, 403);
});

test('au revoir en cours puis nouveau match de la même paire : le passage ne défait pas le nouveau match (17 nov. 2026)', async () => {
  const A = { id: 'a-101', ref: 101, user_id: 'u-a', email: 'a@example.com', status: 'publiee', prenom: 'A', genre: 'homme', en_match: true, test: false };
  const B = { id: 'a-98', ref: 98, user_id: 'u-b', email: 'b@example.com', status: 'publiee', prenom: 'B', genre: 'femme', en_match: true, test: false };
  const { db, ctx } = base({
    annonces: [A, B],
    annonce_interets: [
      { id: 'i-ancien', demandeur_id: 'a-98', cible_ref: 101, statut: 'dematche', reciproque: true, created_at: '2026-11-10T00:00:00Z' },
      { id: 'i-nouveau', demandeur_id: 'a-101', cible_ref: 98, statut: 'mis_en_relation', reciproque: true, created_at: '2026-11-02T00:00:00Z' },
    ],
    discussions: [
      { id: 'd-ancienne', interet_id: 'i-ancien', a_user: 'u-b', b_user: 'u-a', a_ref: 98, b_ref: 101, ouverte_at: '2026-11-01T00:00:00Z', ferme_at: '2026-11-04T00:00:00Z', dematch_at: '2026-11-02T00:00:00Z', dematch_par: 'b', dematch_rappel_at: '2026-11-02T10:00:00Z', close_raison: null },
      { id: 'd-nouvelle', interet_id: 'i-nouveau', a_user: 'u-a', b_user: 'u-b', a_ref: 101, b_ref: 98, ouverte_at: '2026-11-03T04:00:00Z', ferme_at: '2026-11-10T04:00:00Z', dematch_at: null, close_raison: null },
    ],
  });
  const r = await handleAnnonces('annonce_matchs_cron', {}, { ...ctx(null), cron: true });
  assert.equal(r.status, 200);
  assert.equal(db.annonce_interets.find((i) => i.id === 'i-nouveau').statut, 'mis_en_relation', 'le nouveau match continue');
  assert.equal(db.discussions.find((d) => d.id === 'd-nouvelle').close_raison, null, 'la nouvelle discussion reste ouverte');
});

test('discussion arrivée au bout de sa durée sans dématch : le match se termine et chacun retrouve sa place (29 nov. 2026)', async () => {
  const A = { id: 'a-53', ref: 53, user_id: 'u-a', email: 'a@example.com', status: 'publiee', prenom: 'A', genre: 'homme', en_match: true, test: false };
  const B = { id: 'a-54', ref: 54, user_id: 'u-b', email: 'b@example.com', status: 'publiee', prenom: 'B', genre: 'femme', en_match: true, test: false };
  const { db, ctx } = base({
    annonces: [A, B],
    annonce_interets: [{ id: 'i-fini', demandeur_id: 'a-53', cible_ref: 54, statut: 'mis_en_relation', reciproque: true, created_at: '2026-10-20T00:00:00Z', updated_at: '2026-10-21T00:00:00Z' }],
    discussions: [{ id: 'd-finie', interet_id: 'i-fini', a_user: 'u-a', b_user: 'u-b', a_ref: 53, b_ref: 54, ouverte_at: '2026-10-21T00:00:00Z', ferme_at: '2026-10-28T00:00:00Z', dematch_at: null, close_raison: null }],
  });
  const r = await handleAnnonces('annonce_matchs_cron', {}, { ...ctx(null), cron: true });
  assert.equal(r.status, 200);
  assert.equal((await lire(r)).expirees, 1);
  assert.equal(db.discussions[0].close_raison, 'expiree');
  assert.equal(db.annonce_interets[0].statut, 'dematche');
  assert.deepEqual(db.annonces.map((a) => a.en_match), [false, false], 'les deux réapparaissent dans le swipe');
});

test('au revoir en cours : une demande restée « en relation » sans nouvelle discussion est bien terminée', async () => {
  const A = { id: 'a-101', ref: 101, user_id: 'u-a', email: 'a@example.com', status: 'publiee', prenom: 'A', genre: 'homme', en_match: true, test: false };
  const B = { id: 'a-98', ref: 98, user_id: 'u-b', email: 'b@example.com', status: 'publiee', prenom: 'B', genre: 'femme', en_match: true, test: false };
  const { db, ctx } = base({
    annonces: [A, B],
    annonce_interets: [
      { id: 'i-1', demandeur_id: 'a-98', cible_ref: 101, statut: 'mis_en_relation', reciproque: true, created_at: '2026-11-01T00:00:00Z' },
      { id: 'i-2', demandeur_id: 'a-101', cible_ref: 98, statut: 'mis_en_relation', reciproque: true, created_at: '2026-11-01T00:00:00Z' },
    ],
    discussions: [{ id: 'd-1', interet_id: 'i-1', a_user: 'u-b', b_user: 'u-a', a_ref: 98, b_ref: 101, ouverte_at: '2026-11-01T00:00:00Z', ferme_at: '2026-11-04T00:00:00Z', dematch_at: '2026-11-02T00:00:00Z', dematch_par: 'b', dematch_rappel_at: '2026-11-02T10:00:00Z', close_raison: null }],
  });
  await handleAnnonces('annonce_matchs_cron', {}, { ...ctx(null), cron: true });
  assert.deepEqual(db.annonce_interets.map((i) => i.statut), ['dematche', 'dematche']);
});

test('ancien au revoir déjà lu par le cron : le rematch du même intérêt reste actif', async () => {
  const { db, ctx } = base({ annonces: [annonceNina(), annonceKarim()],
    annonce_interets: [{ id: 'meme-interet', demandeur_id: 'a-nina', cible_ref: 12, statut: 'mis_en_relation', updated_at: '2026-11-03T11:00:00Z' }],
    discussions: [
      { id: 'ancienne', interet_id: null, interet_origine_id: 'meme-interet', a_user: 'u-nina', b_user: 'u-karim', a_ref: 11, b_ref: 12,
        ouverte_at: '2026-11-01', ferme_at: '2026-11-02', dematch_at: '2026-11-02', close_raison: null },
      { id: 'nouvelle', interet_id: 'meme-interet', a_user: 'u-nina', b_user: 'u-karim', a_ref: 11, b_ref: 12,
        ouverte_at: '2026-11-03T11:00:00Z', ferme_at: '2026-11-10', dematch_at: null, close_raison: null },
    ],
  });
  const c = ctx(null), read = c.read;
  await handleAnnonces('annonce_matchs_cron', {}, { ...c, cron: true, read: async path => {
    const rows = await read(path);
    // Lecture commencée avant le commit du rematch : ancienne valeur du lien dans le résultat du passage.
    return path.includes('/discussions?dematch_at=not.is.null') ? rows.map(d => ({ ...d, interet_id: 'meme-interet' })) : rows;
  } });
  assert.equal(db.annonce_interets[0].statut, 'mis_en_relation');
  assert.equal(db.discussions[1].close_raison, null);
});

test('règle du 4 déc. 2026 : un match silencieux ne bloque pas la place ; le premier échange réciproque la prend', async () => {
  const { db, ctx } = base({ annonces: [annonceNina()], profils_outil: [FICHE(100001, 'u-rachid', 'homme'), FICHE(100002, null, 'femme')] }, { valides:true });
  await handleAnnonces('annonce_swipe', { ref: 100001, choix: 'oui' }, ctx(NINA));
  await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID));
  await handleAnnonces('annonce_swipe', { ref: 11, choix: 'oui' }, ctx(RACHID));
  assert.equal(db.discussions.length, 1);
  // Personne n'a écrit : Rachid peut encore envoyer un cœur.
  const ok = await lire(await handleAnnonces('annonce_swipe', { ref: 100002, choix: 'oui' }, ctx(RACHID)));
  assert.notEqual(ok.error, 'limite_matchs');
});

test('Prestige mode discret : invisible dans le swipe, sauf pour la personne qu’elle a choisie ; ses cœurs passent en tête', async () => {
  const nina = { ...annonceNina(), discret_at: '2026-11-02T00:00:00Z', matching: { religion: 'islam', niveauEtudeCategorie: 'bac', situation: 'celibataire' }, situation: 'celibataire', age_min: 25, age_max: 50 };
  const { db, ctx } = base({ annonces: [nina], profils_outil: [FICHE(100001, 'u-rachid', 'homme')], abonnements: [{ email: 'nina@example.com', formule: 'prestige', statut: 'actif' }] }, { valides: true });
  const avant = await lire(await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID)));
  assert.equal(avant.status, 200);
  assert.ok(!avant.profils.some((p) => p.ref === 11));
  const rachid = db.annonces.find((a) => a.user_id === 'u-rachid');
  db.annonce_interets.push({ id: 'i-1', demandeur_id: 'a-nina', cible_ref: rachid.ref, statut: 'a_traiter', reciproque: false, reponse: null });
  const apres = await lire(await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID)));
  assert.equal(apres.profils[0]?.ref, 11);
  // Plus Prestige : le mode discret ne compte plus.
  db.abonnements = [];
  db.annonce_interets = [];
  const fin = await lire(await handleAnnonces('annonce_swipe_liste', {}, ctx(RACHID)));
  assert.ok(fin.profils.some((p) => p.ref === 11));
});

test('profil incomplet : swipe possible, mais pas de cœur tant que présentation et essentiel manquent', async () => {
  const nina = { ...annonceNina(), profil: '', recherche: '', matching: {} };
  const { ctx } = base({ annonces: [nina], profils_outil: [FICHE(100001, 'u-rachid', 'homme')] }, { valides: true });
  const r = await lire(await handleAnnonces('annonce_swipe', { ref: 100001, choix: 'oui' }, ctx(NINA)));
  assert.equal(r.error, 'profil_incomplet');
  assert.ok(r.manques.includes('présentation') && r.manques.includes('religion'));
  const non = await lire(await handleAnnonces('annonce_swipe', { ref: 100001, choix: 'non' }, ctx(NINA)));
  assert.equal(non.ok, true);
});
