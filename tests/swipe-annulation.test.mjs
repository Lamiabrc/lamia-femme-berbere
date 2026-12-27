import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAnnonces } from '../lib/annonces.mjs';

const uid = '10000000-0000-4000-8000-000000000001';
const autreUid = '10000000-0000-4000-8000-000000000002';
const aid = '20000000-0000-4000-8000-000000000001';
const autreAid = '20000000-0000-4000-8000-000000000002';
const iid = '30000000-0000-4000-8000-000000000001';
const date = '2026-12-16T12:00:00.000Z';
const passe = (ref = 31, created_at = date) => ({ id: `p-${ref}`, demandeur_id: aid, cible_ref: ref, created_at });
const coeur = (extra = {}) => ({ id: iid, demandeur_id: aid, cible_ref: 31, statut: 'a_traiter', reciproque: false, reponse: null, via: 'swipe', created_at: date, ...extra });
const decouper = (texte) => {
  let profondeur = 0, morceau = ''; const out = [];
  for (const c of texte) {
    if (c === '(') profondeur++;
    if (c === ')') profondeur--;
    if (c === ',' && !profondeur) { out.push(morceau); morceau = ''; } else morceau += c;
  }
  if (morceau) out.push(morceau);
  return out;
};

function monde({ passes = [passe()], interets = [], discussions = [], formule = 'decouverte' } = {}) {
  const db = {
    annonces: [{ id: aid, ref: 21, user_id: uid, email: 'membre@example.test', status: 'publiee' }, { id: autreAid, ref: 31, user_id: autreUid, status: 'publiee' }],
    profils_outil: [], annonce_passes: structuredClone(passes), annonce_interets: structuredClone(interets), discussions: structuredClone(discussions),
    abonnements: [], formules_offertes: [],
  };
  const lectures = [], ecritures = [];
  let panneLecture = () => false, panneDelete = null, avantDelete = null;
  const condition = (row, texte) => {
    if (texte.startsWith('or(')) return decouper(texte.slice(3, -1)).some((c) => condition(row, c));
    if (texte.startsWith('and(')) return decouper(texte.slice(4, -1)).every((c) => condition(row, c));
    const m = texte.match(/^([a-z_.]+)\.(is|eq|in|ilike)\.(.*)$/);
    assert.ok(m, `Filtre non géré dans la fausse base : ${texte}`);
    const [, k, op, valeur] = m;
    const v = k === 'annonces.ref' ? db.annonces.find((a) => a.id === row.demandeur_id)?.ref : row[k];
    if (op === 'is') return v == null;
    if (op === 'in') return valeur.slice(1, -1).split(',').includes(String(v));
    if (op === 'ilike') return String(v).toLowerCase() === valeur.toLowerCase();
    return String(v) === valeur;
  };
  const selection = (path) => {
    const u = new URL(path, 'https://fictif.invalid'), table = u.pathname.split('/').pop();
    assert.ok(table in db, `Table inattendue : ${table}`);
    let rows = [...db[table]];
    for (const [k, v] of u.searchParams) {
      if (['select', 'order', 'limit'].includes(k)) continue;
      rows = rows.filter((row) => condition(row, ['or', 'and'].includes(k) ? `${k}${v}` : `${k}.${v}`));
    }
    if (u.searchParams.get('order') === 'created_at.desc') rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    const limite = Number(u.searchParams.get('limit'));
    return { table, rows: limite ? rows.slice(0, limite) : rows };
  };
  const read = async (path) => {
    lectures.push(path);
    if (panneLecture(path)) throw new Error('lecture indisponible');
    return structuredClone(selection(path).rows);
  };
  const call = async (path, options) => {
    ecritures.push([path, options]);
    assert.equal(options.method, 'DELETE'); assert.equal(options.headers?.Prefer, 'return=representation');
    if (avantDelete) { const f = avantDelete; avantDelete = null; f(); }
    if (panneDelete === 'reseau') throw new Error('hors ligne');
    if (panneDelete === 'http') return Response.json({}, { status: 503 });
    if (panneDelete === 'vide') return Response.json([]);
    const { table, rows } = selection(path);
    db[table] = db[table].filter((r) => !rows.includes(r));
    return Response.json(rows);
  };
  const ctx = {
    env: {}, user: { id: uid, email: 'membre@example.test', app_metadata: {} }, admin: false,
    now: () => new Date(date), read, call, patch: async () => ({ ok: true }), formuleDe: async () => formule,
  };
  const annuler = async (ref = 31, contexte = ctx) => {
    const r = await handleAnnonces('annonce_swipe_annuler', { ref }, contexte);
    return { status: r.status, ...await r.json() };
  };
  return { db, ctx, lectures, ecritures, annuler, panneLecture: (f) => { panneLecture = f; }, panneDelete: (v) => { panneDelete = v; }, avantDelete: (f) => { avantDelete = f; } };
}

test('annulation serveur : un passe ou cœur en attente est confirmé après suppression réelle', async () => {
  for (const options of [{}, { passes: [], interets: [coeur()] }]) {
    const m = monde(options);
    assert.deepEqual(await m.annuler(), { status: 200, ok: true });
    assert.equal(m.db.annonce_passes.length, 0); assert.equal(m.db.annonce_interets.length, 0);
    assert.equal(m.ecritures.length, 1);
    assert.equal((await m.annuler()).error, 'swipe_non_annulable');
  }
});

test('annulation serveur : authentification et numéro strict avant toute lecture ou écriture', async () => {
  const m = monde();
  assert.equal((await m.annuler(31, { ...m.ctx, user: null })).status, 401);
  for (const ref of [0, -1, 1.5, '31&select=*']) assert.equal((await m.annuler(ref)).status, 400);
  assert.deepEqual(m.lectures, []); assert.deepEqual(m.ecritures, []);
});

test('annulation serveur : les limites Découverte et Passion restent actives après restauration', async () => {
  for (const [formule, status] of [['decouverte', 403], ['passion', 200], ['prestige', 200]]) {
    const m = monde({ formule, passes: [passe(31, '2026-12-15T12:00:00.000Z'), passe(32)] });
    const r = await m.annuler(); assert.equal(r.status, status, formule);
    if (status === 403) { assert.equal(r.error, 'retour_limite'); assert.equal(m.ecritures.length, 0); }
  }
});

test('annulation serveur : formule, quota et état indisponibles refusent sans mutation', async () => {
  const panneFormule = monde();
  assert.equal((await panneFormule.annuler(31, { ...panneFormule.ctx, formuleDe: async () => { throw new Error('panne formule'); } })).status, 503);
  assert.equal(panneFormule.ecritures.length, 0);
  for (const panne of [
    (p) => p.startsWith(`/rest/v1/annonces?user_id=eq.${uid}&`),
    (p) => p.includes('/profils_outil?'),
    (p) => p.includes('/annonce_passes?') && p.includes('order='),
    (p) => p.includes('/annonce_interets?') && p.includes('order='),
    (p) => p.includes('/discussions?'),
  ]) {
    const m = monde(); let interceptee = false;
    m.panneLecture(p => { const refusee = panne(p); interceptee ||= refusee; return refusee; });
    assert.equal((await m.annuler()).status, 503); assert.equal(m.ecritures.length, 0); assert.equal(m.db.annonce_passes.length, 1);
    assert.equal(interceptee, true, 'la panne doit intercepter une lecture réellement exécutée');
  }
  for (const table of ['abonnements', 'formules_offertes']) {
    const m = monde(); m.panneLecture((p) => p.includes(`/${table}?`));
    assert.equal((await m.annuler(31, { ...m.ctx, formuleDe: null })).status, 503); assert.equal(m.ecritures.length, 0);
  }
});

test('annulation serveur : lecture stricte de la formule active, offerte ou Découverte', async () => {
  for (const type of ['abonnement', 'offre', 'aucun']) {
    const m = monde({ passes: [passe(31, '2026-12-15T12:00:00.000Z'), passe(32)] });
    if (type === 'abonnement') m.db.abonnements.push({ email: m.ctx.user.email, statut: 'actif', formule: 'passion' });
    if (type === 'offre') m.db.formules_offertes.push({ email: m.ctx.user.email, formule: 'prestige' });
    assert.equal((await m.annuler(31, { ...m.ctx, formuleDe: null })).status, type === 'aucun' ? 403 : 200);
  }
});

test('annulation serveur : intérêt traité, répondu, réciproque ou créé hors swipe conservé', async () => {
  for (const interet of [
    ...['en_reserve', 'mis_en_relation', 'dematche', 'pas_compatible'].map((statut) => coeur({ statut })),
    coeur({ reponse: 'oui' }), coeur({ reponse: 'non' }), coeur({ reciproque: true }), coeur({ via: 'bouton' }),
  ]) {
    const m = monde({ interets: [interet] });
    assert.equal((await m.annuler()).error, 'swipe_non_annulable'); assert.equal(m.ecritures.length, 0);
    assert.deepEqual(m.db.annonce_interets, [interet]);
  }
});

test('annulation serveur : un accord reçu ou une discussion de la même paire bloque aussi via les fiches liées', async () => {
  for (const origine of ['recu', 'discussion']) {
    const m = monde();
    m.db.profils_outil.push({ ref: 100021, user_id: uid }, { ref: 100031, user_id: autreUid });
    if (origine === 'recu') m.db.annonce_interets.push(coeur({ demandeur_id: autreAid, cible_ref: 100021, reciproque: true, reponse: 'oui' }));
    else m.db.discussions.push({ id: 'd1', a_ref: 100031, b_ref: 100021, close_raison: 'dematch' });
    assert.equal((await m.annuler()).error, 'swipe_non_annulable'); assert.equal(m.ecritures.length, 0);
  }
});

test('annulation serveur : une réponse ou mise en relation concurrente gagne le DELETE conditionnel', async () => {
  for (const changement of [{ reponse: 'oui' }, { reciproque: true }, { statut: 'mis_en_relation' }]) {
    const m = monde({ passes: [], interets: [coeur()] });
    m.avantDelete(() => Object.assign(m.db.annonce_interets[0], changement));
    assert.equal((await m.annuler()).error, 'swipe_non_annulable'); assert.equal(m.db.annonce_interets.length, 1);
    assert.ok(m.ecritures[0][0].includes('reponse=is.null')); assert.ok(m.ecritures[0][0].includes('reciproque=eq.false'));
  }
  const m = monde(); m.avantDelete(() => { m.db.annonce_passes[0].created_at = '2026-12-16T13:00:00.000Z'; });
  assert.equal((await m.annuler()).error, 'swipe_non_annulable'); assert.equal(m.db.annonce_passes.length, 1);
});

test('annulation serveur : aucune confirmation si DELETE refusé, vide, en panne ou suivi d’un match simultané', async () => {
  for (const [panne, status] of [['reseau', 503], ['http', 503], ['vide', 409]]) {
    const m = monde(); m.panneDelete(panne);
    assert.equal((await m.annuler()).status, status); assert.equal(m.db.annonce_passes.length, 1);
  }
  const m = monde();
  m.avantDelete(() => { m.db.discussions.push({ id: 'd1', a_ref: 21, b_ref: 31 }); });
  assert.equal((await m.annuler()).error, 'swipe_non_annulable');
  assert.equal(m.db.discussions.length, 1);
});
