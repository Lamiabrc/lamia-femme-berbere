import test from 'node:test';
import assert from 'node:assert/strict';
import { actionNotificationParcours, selectionnerDestinataires, CAMPAGNE_PARCOURS } from '../lib/notification-parcours.mjs';

const id = (n, prefixe = 1) => `${prefixe}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const date = '2026-12-19T20:00:00.000Z';
const user = (n, extra = {}) => ({ id: id(n), email: `membre-${n}@example.test`, email_confirmed_at: date, app_metadata: {}, ...extra });
const sub = (n, extra = {}) => ({ id: id(n, 2), user_id: id(n), pour: 'membre', endpoint: `https://push.invalid/${n}`, p256dh: 'cle-publique-fictive', auth: 'secret-push-fictif', prefs: { actu: true }, ...extra });
const admin = { id: id(999), app_metadata: { role: 'admin' } };

function monde(nombre = 3) {
  const db = {
    push_subscriptions: Array.from({ length: nombre }, (_, i) => sub(i + 1)),
    annonces: [], profils_outil: [], formules_offertes: [], couple_membres: [],
    platform_settings: [{ key: 'vapid', value: { publicKey: 'configuration-fictive', privateJwk: { fictif: true } } }],
    notification_parcours_campagnes: [], notification_parcours_envois: [],
  };
  const comptes = new Map(Array.from({ length: nombre }, (_, i) => [id(i + 1), user(i + 1)]));
  const pushes = [], mutations = [], lectures = [];
  let reponsePush = async () => ({ ok: true, status: 201 }), journalEnPanne = false, lectureEnPanne = null;
  function selection(path) {
    const u = new URL(path, 'https://fictif.invalid'), table = u.pathname.split('/').pop();
    assert.ok(table in db, table);
    let rows = [...db[table]];
    for (const [k, v] of u.searchParams) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(k)) continue;
      const m = /^(eq|in)\.(.*)$/.exec(v); assert.ok(m, v);
      rows = rows.filter((r) => m[1] === 'eq' ? String(r[k]) === m[2] : m[2].slice(1, -1).split(',').includes(String(r[k])));
    }
    const offset = Number(u.searchParams.get('offset')) || 0, limite = Number(u.searchParams.get('limit')) || rows.length;
    return { table, rows: rows.slice(offset, offset + limite) };
  }
  const read = async (path) => {
    lectures.push(path);
    if (lectureEnPanne && path.includes(lectureEnPanne)) throw new Error('lecture indisponible');
    return structuredClone(selection(path).rows);
  };
  const call = async (path, options = {}) => {
    if (path.startsWith('/auth/v1/admin/users/')) {
      const u = comptes.get(path.split('/').pop()); return Response.json(u || {}, { status: u ? 200 : 404 });
    }
    mutations.push([path, structuredClone(options)]);
    const { table, rows } = selection(path), body = JSON.parse(options.body);
    if (options.method === 'POST') {
      const existe = table === 'notification_parcours_campagnes'
        ? db[table].some((r) => r.id === body.id)
        : db[table].some((r) => r.campagne_id === body.campagne_id && r.subscription_id === body.subscription_id);
      if (existe) return Response.json([]);
      db[table].push(structuredClone(body)); return Response.json([body]);
    }
    assert.equal(options.method, 'PATCH');
    if (journalEnPanne && body.etat === 'acceptee') return Response.json({}, { status: 503 });
    for (const row of rows) Object.assign(row, structuredClone(body));
    return Response.json(rows);
  };
  const ctx = { read, call, now: () => new Date(date), user: admin, admin: true,
    push: async (s, message, _cles, _options) => { pushes.push([s.endpoint, message]); return reponsePush(s); } };
  const agir = async (action, b = {}, contexte = ctx) => {
    const r = await actionNotificationParcours(action, b, contexte); return { status: r.status, ...await r.json() };
  };
  const envoyer = (reessayer = false) => agir('annonce_parcours_push_envoyer', { confirmer: CAMPAGNE_PARCOURS.id, reessayer });
  return { db, comptes, ctx, pushes, mutations, lectures, agir, envoyer,
    reponsePush: (fn) => { reponsePush = fn; }, panneJournal: () => { journalEnPanne = true; }, panneLecture: (t) => { lectureEnPanne = t; } };
}

test('ciblage : opt-in actualités respecté, profils administrateurs/modérateurs/tests et couples exclus', () => {
  const comptes = Array.from({ length: 10 }, (_, i) => user(i + 1));
  comptes[1].app_metadata.role = 'admin'; comptes[4].is_anonymous = true;
  const subs = comptes.map((_u, i) => sub(i + 1)); subs[5].prefs.actu = false;
  const contexte = { comptes, annonces: [{ user_id: id(3), moderateur_at: date }, { user_id: id(4), test: true }], fiches: [], offres: [],
    couples: [7, 8].map((n) => ({ couple_id: id(1, 3), user_id: id(n), couples: { id: id(1, 3) } })) };
  const a = selectionnerDestinataires(subs, contexte);
  assert.deepEqual(a.retenus.map((s) => s.user_id), [id(1), id(9), id(10)]);
  assert.equal(a.exclus.administration_moderation, 2); assert.equal(a.exclus.compte_test, 1);
  assert.equal(a.exclus.compte_indisponible, 1); assert.equal(a.exclus.actus_refusees, 1); assert.equal(a.exclus.couple_connu, 2);
  const orphelin = selectionnerDestinataires([sub(7)], { ...contexte, couples: [{ couple_id: id(2, 3), user_id: id(7), couples: { id: id(2, 3) } }] });
  assert.equal(orphelin.appareils, 1, 'un espace seul ne prouve pas un couple');
});

test('prévisualisation : texte/lien fixes et compteurs, aucune écriture ni secret exposé', async () => {
  const m = monde(); m.db.push_subscriptions[2].prefs.actu = false;
  const r = await m.agir('annonce_parcours_push_apercu');
  assert.equal(r.status, 200); assert.equal(r.audience.appareils, 2); assert.equal(r.audience.comptes, 2);
  assert.deepEqual(r.notification, CAMPAGNE_PARCOURS); assert.equal(r.campagne.existe, false);
  assert.equal(m.mutations.length, 0); assert.equal(m.pushes.length, 0);
  assert.doesNotMatch(JSON.stringify(r), /secret-push|cle-publique|endpoint|privateJwk|membre-\d/);
});

test('autorisation et confirmation : aucune mutation sans vraie administratrice et identifiant exact', async () => {
  const m = monde();
  for (const c of [{ ...m.ctx, admin: false }, { ...m.ctx, user: user(1) }]) assert.equal((await m.agir('annonce_parcours_push_apercu', {}, c)).status, 403);
  assert.equal((await m.agir('annonce_parcours_push_envoyer', { confirmer: 'autre' })).status, 400);
  assert.equal(m.mutations.length, 0); assert.equal(m.pushes.length, 0);
});

test('campagne : lots bornés, audience figée et succès jamais renvoyés au retry', async () => {
  const m = monde(10);
  let r = await m.envoyer(); assert.equal(r.campagne.acceptee, 8); assert.equal(r.campagne.a_traiter, 2);
  m.db.push_subscriptions[8].prefs.actu = false;
  r = await m.envoyer(); assert.equal(r.campagne.acceptee, 9); assert.equal(r.campagne.ignoree, 1); assert.equal(r.campagne.a_traiter, 0);
  m.db.push_subscriptions.push(sub(11)); m.comptes.set(id(11), user(11));
  await m.envoyer(); await m.envoyer(true);
  assert.equal(m.pushes.length, 9); assert.equal(m.db.notification_parcours_campagnes[0].audience.length, 10);
  for (const [_endpoint, message] of m.pushes) { assert.equal(message.tag, CAMPAGNE_PARCOURS.id); assert.equal(message.url, '/rencontres/#parcours'); }
});

test('deux envois concurrents revendiquent chaque abonnement une seule fois', async () => {
  const m = monde(); await Promise.all([m.envoyer(), m.envoyer()]);
  assert.equal(m.pushes.length, 3); assert.equal(new Set(m.pushes.map((p) => p[0])).size, 3);
  assert.equal(m.db.notification_parcours_envois.filter((r) => r.etat === 'acceptee').length, 3);
});

test('une panne HTTP confirmée peut être reprise sans réenvoyer les succès', async () => {
  const m = monde(); m.reponsePush(async (s) => s.endpoint.endsWith('/1') ? { ok: false, status: 503 } : { ok: true, status: 201 });
  let r = await m.envoyer(); assert.equal(r.campagne.echec, 1); assert.equal(r.campagne.acceptee, 2);
  await m.envoyer(); assert.equal(m.pushes.length, 3);
  m.reponsePush(async () => ({ ok: true, status: 201 })); r = await m.envoyer(true);
  assert.equal(r.campagne.acceptee, 3); assert.equal(m.pushes.length, 4);
  assert.equal(m.db.notification_parcours_envois.find((j) => j.subscription_id === id(1, 2)).tentatives, 2);
});

test('résultat réseau incertain et endpoint expiré ne sont jamais repris automatiquement', async () => {
  const m = monde(); m.reponsePush(async (s) => {
    if (s.endpoint.endsWith('/1')) throw new Error('timeout après envoi possible');
    return { ok: false, gone: true, status: 410 };
  });
  const r = await m.envoyer(); assert.equal(r.campagne.incertaine, 1); assert.equal(r.campagne.expiree, 2);
  await m.envoyer(true); await m.envoyer(); assert.equal(m.pushes.length, 3);
});

test('une acceptation sans confirmation durable du journal reste bloquée pour empêcher un doublon', async () => {
  const m = monde(1); m.panneJournal();
  assert.equal((await m.envoyer()).status, 503); assert.equal(m.pushes.length, 1);
  assert.equal(m.db.notification_parcours_envois[0].etat, 'en_cours');
  await m.envoyer(); await m.envoyer(true); assert.equal(m.pushes.length, 1);
});

test('configuration ou vérification indisponible refuse sans produire de nouvelle clé ou notification', async () => {
  const m = monde(); m.db.platform_settings = [];
  assert.equal((await m.envoyer()).error, 'push_non_configure'); assert.equal(m.mutations.length, 0); assert.equal(m.pushes.length, 0);
  const panne = monde(); panne.panneLecture('/couple_membres?');
  assert.equal((await panne.envoyer()).status, 503); assert.equal(panne.mutations.length, 0); assert.equal(panne.pushes.length, 0);
});
