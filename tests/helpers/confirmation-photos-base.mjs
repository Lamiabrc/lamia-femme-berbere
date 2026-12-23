import assert from 'node:assert/strict';
import { handleAnnonces, jetonAnnonce } from '../../lib/annonces.mjs';

export const U_PHOTOS = '00000000-0000-4000-8000-000000000501';
export const A_PHOTOS = '00000000-0000-4000-8000-000000000601';
export const proprietairePhotos = { id: U_PHOTOS, email: 'photos-fixture@example.com', email_confirmed_at: '2026-12-19T10:00:00Z', user_metadata: { first_name: 'Membre fixture' } };
const split = (s) => { const out = []; let profondeur = 0, morceau = ''; for (const c of s) { if (c === '(') profondeur++; if (c === ')') profondeur--; if (c === ',' && !profondeur) { out.push(morceau); morceau = ''; } else morceau += c; } if (morceau) out.push(morceau); return out; };
function condition(row, s) {
  if (s.startsWith('and(')) return split(s.slice(4, -1)).every((c) => condition(row, c));
  if (s.startsWith('or(')) return split(s.slice(3, -1)).some((c) => condition(row, c));
  const m = s.match(/^([a-z_]+)\.(not\.is|is|eq|in|like)\.(.*)$/s);
  assert.ok(m, `filtre de fixture non géré : ${s}`);
  const [, cle, op, valeur] = m;
  if (op === 'in') return valeur.slice(1, -1).split(',').includes(String(row[cle]));
  if (op === 'is') return valeur === 'null' ? row[cle] == null : String(row[cle]) === valeur;
  if (op === 'not.is') return row[cle] != null;
  if (op === 'like') return String(row[cle] || '').startsWith(valeur.replace(/\*$/, ''));
  return (row[cle] && typeof row[cle] === 'object' ? JSON.stringify(row[cle]) : String(row[cle])) === valeur;
}
export function baseConfirmationPhotos(initial = {}) {
  const db = { profils_outil: [{ ref: 5012, outil_id: 'fiche-5012', user_id: U_PHOTOS, genre: 'homme', age: 38, ville: 'Rennes', pays: 'France', profil: 'Un projet de mariage sérieux.', recherche: 'Une personne respectueuse.', visible: true, confirme_at: null, retire_at: null }], annonces: [], annonce_files: [], member_profiles:[{user_id:U_PHOTOS,profile_status:'draft'}], ...initial };
  const stockage = new Map(), appels = [], ecritures = [];
  let sequence = 700;
  const selection = (table, qs) => {
    let rows = db[table] || [];
    for (const [k, v] of qs) if (!['select', 'order', 'limit', 'offset', 'on_conflict'].includes(k)) rows = rows.filter((r) => condition(r, ['or', 'and'].includes(k) ? `${k}${v}` : `${k}.${v}`));
    const offset = Number(qs.get('offset')) || 0, limit = Number(qs.get('limit')) || Infinity;
    return rows.slice(offset, offset + limit);
  };
  const read = async (path) => {
    appels.push({ path, lecture: true });
    const u = new URL(path, 'https://fixture.invalid'), table = u.pathname.split('/').at(-1);
    return selection(table, u.searchParams).map((r) => {
      const select = u.searchParams.get('select');
      return !select || select === '*' ? structuredClone(r) : Object.fromEntries(select.split(',').map((k) => [k, structuredClone(r[k])]));
    });
  };
  const patch = async (table, filtre, row) => {
    ecritures.push({ table, filtre, row });
    for (const r of selection(table, new URLSearchParams(filtre))) Object.assign(r, row);
    return { ok: true };
  };
  const insert = async (table, row) => {
    if (table === 'annonces' && db.annonces.some((a) => a.user_id === row.user_id)) throw Error('conflit de compte');
    sequence++;
    const ligne = { id: table === 'annonces' ? A_PHOTOS : `00000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`, ...(table === 'annonces' ? { ref: 601, test: false } : {}), created_at: '2026-12-19T12:00:00Z', ...row };
    (db[table] ||= []).push(ligne); ecritures.push({ table, row: ligne }); return structuredClone(ligne);
  };
  const call = async (path, opts = {}) => {
    appels.push({ path, ...opts });
    if (path === '/storage/v1/object/list/annonces') {
      const b = JSON.parse(opts.body);
      return Response.json([...stockage.entries()].filter(([p]) => p.startsWith(b.prefix) && (!b.search || p.slice(b.prefix.length).includes(b.search))).map(([p, metadata]) => ({ name: p.slice(b.prefix.length), metadata })).slice(0, b.limit || 100));
    }
    if (path.startsWith('/storage/v1/object/upload/sign/annonces/')) return Response.json({ url: path.replace('/storage/v1', '') + '?token=fixture' });
    if (path.startsWith('/auth/v1/admin/users/')) return Response.json({ ...proprietairePhotos, id: path.split('/').at(-1) });
    if(path.startsWith('/rest/v1/member_profiles?')&&opts.method==='POST'){const row=JSON.parse(opts.body);if(!db.member_profiles.some(p=>p.user_id===row.user_id))db.member_profiles.push({...row,profile_status:'draft'});return Response.json([]);}
    if(path.startsWith('/rest/v1/member_profiles?')&&!opts.method)return Response.json(await read(path));
    if (path.startsWith('/rest/v1/') && opts.method === 'PATCH') {
      const u = new URL(path, 'https://fixture.invalid'), table = u.pathname.split('/').at(-1), rows = selection(table, u.searchParams), row = JSON.parse(opts.body);
      ecritures.push({ table, row }); for (const r of rows) Object.assign(r, row);
      return Response.json(structuredClone(rows));
    }
    if (path.startsWith('/rest/v1/') && opts.method === 'DELETE') {
      const u = new URL(path, 'https://fixture.invalid'), table = u.pathname.split('/').at(-1), rows = new Set(selection(table, u.searchParams));
      ecritures.push({ table, suppression: [...rows] }); db[table] = (db[table] || []).filter((r) => !rows.has(r));
    }
    return Response.json([]);
  };
  const ctx = { env: { SUPABASE_SERVICE_ROLE_KEY: 'fixture' }, user: proprietairePhotos, admin: false, read, call, patch, insert, now: () => new Date('2026-12-19T12:00:00Z'), email: async () => true, alerter: async () => {} };
  const jeton = jetonAnnonce(ctx.env, 'outil-5012', 'confirmer');
  const run = async (action = 'annonce_fiche_outil', body = {}, extra = {}) => {
    const r = await handleAnnonces(action, { n: 5012, t: jeton, birth_date: '1988-01-01', ...body }, { ...ctx, ...extra });
    return { status: r.status, ...await r.json() };
  };
  const deposer = (path, metadata = {}) => stockage.set(path, { size: 10000, mimetype: 'image/jpeg', ...metadata });
  const ajouterPhotos = (nombre = 2, { presentes = nombre } = {}) => {
    for (let n = 1; n <= nombre; n++) {
      const path = `${A_PHOTOS}/photo-${n}.jpg`;
      db.annonce_files.push({ id: `photo-${n}`, annonce_id: A_PHOTOS, kind: 'photo', storage_path: path, mime: 'image/jpeg', position: n, created_at: '2026-12-19T12:00:00Z' });
      if (n <= presentes) deposer(path);
    }
  };
  return { db, ctx, jeton, run, read, call, patch, insert, stockage, appels, ecritures, deposer, ajouterPhotos };
}

export const annoncePhotos = (extra = {}) => ({ id: A_PHOTOS, ref: 601, user_id: U_PHOTOS, email: proprietairePhotos.email, prenom: 'Membre fixture', genre: 'homme', birth_date: '1988-01-01', ville: 'Rennes', pays: 'France', status: 'a_verifier', fiche_ref: 5012, outil_id: 'fiche-5012', profil: 'Un projet de mariage sérieux.', recherche: 'Une personne respectueuse.', matching: {}, test: false, ...extra });
