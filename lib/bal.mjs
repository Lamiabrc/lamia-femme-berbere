// La salle du Bal masqué : grand salon, tête-à-tête tournants et souhaits de fin de bal.
//
// Vidéo : Daily (clé DAILY_API_KEY, uniquement côté serveur).
// État du bal : une ligne privée platform_settings « bal_state », écrite seulement par Lamia (admin).
// Participants : ils entrent avec leur email et leur date de naissance ; le serveur vérifie
// leur inscription et leur remet un laissez-passer signé (HMAC), valable pour la soirée.
// Souhaits : une ligne platform_settings par personne (« bal_wish:<uid> »), donc pas de conflit d'écriture.

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { DATABASE_URL, json, serviceHeaders, userFromRequest, isAdmin } from './event-tickets.mjs';
import { outilsDemasque, reciproques, etatCouple, pairKey } from './demasque.mjs';
import { alerterLamia } from './alerte-lamia.mjs';
import { envoyerPush } from './webpush.mjs';
import { lectureFiable } from './supabase-lecture.mjs';
import { envoyerEmail, emailConfigure } from './email-transactionnel.mjs';
import { compatibles } from './salons.mjs';

const DAILY = 'https://api.daily.co/v1';
const PROD_STATE_KEY = 'bal_state';
const keySafe = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
function stateKey(env) {
  if (env.BAL_STATE_KEY) return clean(env.BAL_STATE_KEY, 100);
  if (env.VERCEL_ENV === 'preview') return `bal_state_preview:${keySafe(env.VERCEL_GIT_COMMIT_REF || 'default')}`;
  return PROD_STATE_KEY;
}
function demasquePrefix(env) {
  return env.VERCEL_ENV === 'preview' ? 'bal_demasque_preview' : 'bal_demasque';
}
function wishPrefix(env) {
  return env.VERCEL_ENV === 'preview' ? 'bal_wish_preview' : 'bal_wish';
}
const UUID = /^[0-9a-f-]{36}$/i;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

// ------------------------------------------------------------------ outils

function secret(env) {
  const base = env.BAL_SECRET || env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || '';
  return createHmac('sha256', 'bal-masque').update(base).digest();
}
const b64 = (buf) => Buffer.from(buf).toString('base64url');

export function signPass(env, payload) {
  const body = b64(JSON.stringify(payload));
  return `${body}.${b64(createHmac('sha256', secret(env)).update(body).digest())}`;
}
export function readPass(env, token, now = Date.now()) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig || body.length > 2000) return null;
  const want = createHmac('sha256', secret(env)).update(body).digest();
  const got = Buffer.from(sig, 'base64url');
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    return p.exp > now ? p : null;
  } catch { return null; }
}

function db(env, fetcher) {
  return (path, init = {}) => lectureFiable(`${DATABASE_URL}${path}`, { ...init, headers: serviceHeaders(env, init.headers) }, { fetcher, timeoutMs:10000, contexte:'bal' });
}
export function daily(env, fetcher) {
  return async (path, init = {}) => {
    const res = await fetcher(`${DAILY}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${env.DAILY_API_KEY}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
      signal: AbortSignal.timeout(10000),
    });
    return res;
  };
}

async function loadState(call, stateStorageKey) {
  const r = await call(`/rest/v1/platform_settings?key=eq.${encodeURIComponent(stateStorageKey)}&select=value`);
  if (!r.ok) throw new Error('state_read_failed');
  return (await r.json())[0]?.value || null;
}
async function saveState(call, state, stateStorageKey) {
  const r = await call('/rest/v1/platform_settings?on_conflict=key', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ key: stateStorageKey, value: state, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error('state_write_failed');
}

export async function ensureRoom(api, name, { exp, max }) {
  const full = { name, privacy: 'private', properties: { exp, max_participants: max, enable_chat: false, eject_at_room_exp: true, enable_prejoin_ui: false } };
  let r = await api('/rooms', { method: 'POST', body: JSON.stringify(full) });
  if (r.ok) return r.json();

  // Certains domaines Daily refusent une option de confort alors que la création
  // d'une room privée standard reste parfaitement valide. On réessaie avec le
  // noyau minimal nécessaire au Bal, sans relâcher la confidentialité.
  const firstStatus = r.status;
  const firstBody = await r.text().catch(() => '');
  if (r.status === 400) {
    const minimal = { name, privacy: 'private', properties: { exp, eject_at_room_exp: true } };
    r = await api('/rooms', { method: 'POST', body: JSON.stringify(minimal) });
    if (r.ok) return r.json();
  }

  const again = await api(`/rooms/${encodeURIComponent(name)}`);
  if (again.ok) return again.json();

  let detail = '';
  try {
    const raw = firstBody || await r.text();
    const parsed = JSON.parse(raw);
    detail = String(parsed?.error || parsed?.message || parsed?.info || '').replace(/[^a-zA-Z0-9 _.,:;()\/-]/g, '').slice(0, 180);
  } catch {}
  throw new Error(`room_failed_${firstStatus}${detail ? ':' + detail : ''}`);
}

export async function meetingToken(api, props) {
  const r = await api('/meeting-tokens', { method: 'POST', body: JSON.stringify({ properties: props }) });
  if (!r.ok) throw new Error(`token_failed_${r.status}`);
  return (await r.json()).token;
}

// Les inscrits de la soirée (tous salons), avec prénom et genre.
async function roster(call, eventIds) {
  const ids = eventIds.filter((x) => UUID.test(x));
  if (!ids.length) return [];
  const r = await call(`/rest/v1/event_registrations?event_id=in.(${ids.join(',')})&attendance_status=neq.cancelled&select=user_id,event_id,tranche,accepte_autre`);
  const regs = r.ok ? await r.json() : [];
  if (!regs.length) return [];
  const uids = regs.map((x) => x.user_id).join(',');
  const p = await call(`/rest/v1/member_profiles?user_id=in.(${uids})&select=user_id,real_first_name,display_name,gender`);
  const prof = new Map((p.ok ? await p.json() : []).map((x) => [x.user_id, x]));
  // Les secteurs de chacun : la soirée mélangée réunit plusieurs secteurs (Lamia, 8 déc. 2026).
  const si = await call(`/rest/v1/salon_inscriptions?user_id=in.(${uids})&statut=in.(convoque,place,terminee)&select=user_id,secteurs,updated_at&order=updated_at.desc`).catch(() => null);
  const secteurs = new Map();
  for (const x of (si?.ok ? await si.json() : [])) if (!secteurs.has(x.user_id)) secteurs.set(x.user_id, x.secteurs || null);
  return regs.map((x) => {
    const pr = prof.get(x.user_id) || {};
    return { uid: x.user_id, ev: x.event_id, name: pr.real_first_name || pr.display_name || 'Masque', gender: pr.gender || null, tranche: x.tranche || null, secteurs: secteurs.get(x.user_id) || null, accepte_autre: Boolean(x.accepte_autre) };
  });
}

// ------------------------------------------------------------------ les tours de tête-à-tête

// Dans chaque salon, on forme des paires femme-homme qui ne se sont pas encore rencontrées.
// Un tour interrompu moins d'une minute après son lancement ne compte pas : ces personnes pourront encore se rencontrer.
export function annulerTourCourt(state, t) {
  if (state?.phase !== 'tour' || !state.round || !state.last_pairs?.length) return false;
  const dernier = (state.rounds || []).find((r) => r.round === state.round);
  if (!dernier || t - Date.parse(dernier.at) > 60e3) return false;
  const annules = new Set(state.last_pairs);
  state.history = (state.history || []).filter((k) => !annules.has(k));
  for (const [uid, liste] of Object.entries(state.met || {})) state.met[uid] = liste.filter((m) => m.round !== state.round);
  dernier.annule = true;
  state.last_pairs = [];
  return true;
}

// Hors de sa catégorie (autre tranche d'âge ou autre secteur), deux personnes ne se rencontrent que si les deux sont ouvertes.
export { compatibles };

export function pairRound(present, metPairs, rand = Math.random, { melanger = false } = {}) {
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const key = (a, b) => [a, b].sort().join('|');
  const met = new Set(metPairs);
  const pairs = [], waiting = [];
  const bySalon = new Map();
  for (const p of present) { if (!bySalon.has(p.ev)) bySalon.set(p.ev, []); bySalon.get(p.ev).push(p); }
  for (const people of bySalon.values()) {
    const women = shuffle(people.filter((p) => p.gender === 'femme'));
    const men = shuffle(people.filter((p) => p.gender === 'homme'));
    const used = new Set();
    // Les personnes qui ont le moins de choix passent en premier.
    const [few, many] = women.length <= men.length ? [women, men] : [men, women];
    for (const a of few) {
      const b = many.find((m) => !used.has(m.uid) && !met.has(key(a.uid, m.uid)) && compatibles(a, m));
      if (b) { used.add(b.uid); pairs.push([a, b]); } else waiting.push(a);
    }
    for (const m of many) if (!used.has(m.uid)) waiting.push(m);
    for (const p of people) if (p.gender !== 'femme' && p.gender !== 'homme') waiting.push(p);
  }
  // Personne en face dans son salon : Lamia peut mélanger les salons pour que personne n'attende.
  if (melanger && waiting.length > 1) {
    const reste = waiting.splice(0);
    const women = shuffle(reste.filter((p) => p.gender === 'femme')), men = shuffle(reste.filter((p) => p.gender === 'homme'));
    const used = new Set();
    const [few, many] = women.length <= men.length ? [women, men] : [men, women];
    for (const a of few) {
      const b = many.find((m) => !used.has(m.uid) && !met.has(key(a.uid, m.uid)) && compatibles(a, m));
      if (b) { used.add(b.uid); pairs.push([a, b]); } else waiting.push(a);
    }
    for (const m of many) if (!used.has(m.uid)) waiting.push(m);
    for (const p of reste) if (p.gender !== 'femme' && p.gender !== 'homme') waiting.push(p);
  }
  return { pairs, waiting };
}

// ------------------------------------------------------------------ prévenir un membre (démasquage)
async function prevenirMembre(uid, { titre, texte, lien = '/mon-espace/#demasquage' }, { call, env, fetcher }) {
  const read = async (path) => { const r = await call(path).catch(() => null); return r?.ok ? r.json() : []; };
  try {
    const subs = await read(`/rest/v1/push_subscriptions?user_id=eq.${uid}&pour=eq.membre&select=id,endpoint,p256dh,auth`);
    const [k] = subs.length ? await read('/rest/v1/platform_settings?key=eq.vapid&select=value') : [];
    if (k?.value?.publicKey) for (const sub of subs) await envoyerPush({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, { title: titre, body: texte, url: lien, tag: `demasque-${Date.now()}`, icon: '/images/marque/notif-lfb-2.png' }, k.value).catch(() => null);
  } catch { /* notification facultative */ }
  try {
    if (!emailConfigure(env) || env.EMAILS_TOUS !== '1') return;
    const u = await fetcher(`${DATABASE_URL}/auth/v1/admin/users/${uid}`, { headers: serviceHeaders(env), signal: AbortSignal.timeout(8000) });
    const to = u.ok ? (await u.json()).email : null;
    if (!to) return;
    const from = env.RESEND_FROM || 'Lamia Femme Berbère <onboarding@resend.dev>';
    const html = `<div style="font-family:Georgia,serif;color:#3b2f33;max-width:560px"><h2 style="font-weight:normal;color:#9c6b78">${titre.replace(/[<>&]/g, '')}</h2><p>${texte.replace(/[<>&]/g, '')}</p><p><a href="https://lamia-femme-berbere.com${lien}">Ouvrir mon espace</a></p><p style="font-size:13px">Ton choix reste privé : seule Lamia sait qui vous êtes.</p></div>`;
    await envoyerEmail({ from, to, subject: titre, html, text: `${titre}\n\n${texte}\nhttps://lamia-femme-berbere.com${lien}`, notification:true }, { env, fetcher });
  } catch { /* email facultatif */ }
}

// Après une réponse : si les deux ont dit oui, Lamia et les deux personnes sont prévenues.
async function apresReponse(v, { call, env, fetcher, now }) {
  if (etatCouple(v.rep, v.a.uid, v.b.uid) !== 'confirme') return;
  const attendre = (p) => Promise.race([p, new Promise((r) => setTimeout(r, 7000))]).catch(() => {});
  await attendre(alerterLamia({ titre: `Démasquage confirmé : ${v.a.name} et ${v.b.name}`, lignes: ['Les deux se sont choisis au bal et veulent se démasquer : fais la mise en relation.'], lien: '/admin-bal.html', tag: 'reciproque' }, { env, fetcher, now }));
  for (const [moi, autre] of [[v.a, v.b], [v.b, v.a]]) {
    await attendre(prevenirMembre(moi.uid, { titre: 'C’est confirmé, vous vous démasquez !', texte: `${autre.name} souhaite aussi te revoir et se démasquer. Lamia va vous mettre en relation très vite.` }, { call, env, fetcher }));
  }
}

// ------------------------------------------------------------------ point d'entrée

export async function handleBal(request, { env = process.env, fetcher = fetch, now = () => new Date() } = {}) {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (!(env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY)) return json({ error: 'not_configured' }, 503);
  let b;
  try { b = await request.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const action = clean(b?.action, 20);
  const call = db(env, fetcher);
  const api = daily(env, fetcher);
  const stateStorageKey = stateKey(env);
  const wishesKeyPrefix = wishPrefix(env);
  const t = now().getTime();

  // ---------------------------------------------------------------- participants
  if (action === 'enter') {
    const email = clean(b.email, 254).toLowerCase();
    const birth = clean(b.birth_date, 10);
    if (!EMAIL.test(email) || !/^\d{4}-\d{2}-\d{2}$/.test(birth)) return json({ error: 'bad_request' }, 400);
    const state = await loadState(call, stateStorageKey);
    if (!state?.open) return json({ error: 'bal_closed' }, 409);
    // Retrouver le compte sans envoyer d'email (le lien de récupération n'est pas transmis).
    const link = await call('/auth/v1/admin/generate_link', { method: 'POST', body: JSON.stringify({ type: 'recovery', email }) });
    if (!link.ok) return json({ error: 'not_registered' }, 404);
    const data = await link.json();
    const uid = (data.user || data).id;
    if (!UUID.test(uid || '')) return json({ error: 'not_registered' }, 404);
    const ids = Object.keys(state.soiree.events);
    const reg = await call(`/rest/v1/event_registrations?user_id=eq.${uid}&event_id=in.(${ids.join(',')})&attendance_status=neq.cancelled&select=event_id`);
    const mine = reg.ok ? (await reg.json())[0] : null;
    if (!mine) return json({ error: 'not_registered' }, 404);
    const pr = await call(`/rest/v1/member_profiles?user_id=eq.${uid}&select=real_first_name,display_name,gender,birth_date`);
    const prof = (pr.ok ? (await pr.json())[0] : null) || {};
    if (prof.birth_date && prof.birth_date !== birth) return json({ error: 'not_registered' }, 404); // même réponse : on ne révèle rien
    const name = prof.real_first_name || prof.display_name || 'Masque';
    // Une seule connexion par personne : la nouvelle entrée remplace l'ancienne (autre onglet ou autre appareil).
    const c = randomBytes(6).toString('hex');
    await call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: `bal_connexion:${state.session}:${uid}`, value: { c, at: now().toISOString() } }) });
    const pass = signPass(env, { uid, ev: mine.event_id, name, g: prof.gender || null, s: state.session, c, exp: t + 8 * 3600e3 });
    return json({ pass, name, salon: state.soiree.events[mine.event_id] || null });
  }

  const demasques = outilsDemasque({ call, prefixeSouhaits: wishesKeyPrefix, prefixeDemasque: demasquePrefix(env) });

  // ---------------------------------------------------------------- démasquage depuis « Mon espace »
  if (action === 'mes_demasquages' || action === 'demasque_repondre') {
    const user = await userFromRequest(request, { fetcher });
    if (!user?.id) return json({ error: 'login_required' }, 401);
    const couples = await demasques.mesCouples(user.id);
    if (action === 'mes_demasquages') {
      return json({ couples: couples.map((c) => ({ session: c.session, autre: c.autre, etat: c.etat, ma_reponse: c.ma_reponse })) });
    }
    const c = couples.find((x) => x.session === clean(b.session, 20) && x.autre.uid === clean(b.autre, 36));
    if (!c) return json({ error: 'introuvable' }, 404);
    if (c.ma_reponse !== null) return json({ ok: true, etat: c.etat });
    const v = await demasques.enregistrer(c.session, c.couple, user.id, b.oui === true, now());
    await apresReponse(v, { call, env, fetcher, now });
    return json({ ok: true, etat: etatCouple(v.rep, v.a.uid, v.b.uid) === 'confirme' ? 'confirme' : b.oui === true ? 'attente' : 'pas_cette_fois' });
  }

  if (action === 'state' || action === 'join' || action === 'wish' || action === 'demasque') {
    const pass = readPass(env, b.pass, t);
    if (!pass) return json({ error: 'pass_invalid' }, 401);
    const state = await loadState(call, stateStorageKey);
    if (!state?.open || state.session !== pass.s) return json({ error: 'bal_closed' }, 409);
    if (pass.c) {
      const cr = await call(`/rest/v1/platform_settings?key=eq.${encodeURIComponent(`bal_connexion:${state.session}:${pass.uid}`)}&select=value`).catch(() => null);
      const [cx] = cr?.ok ? await cr.json() : [];
      if (cx?.value?.c && cx.value.c !== pass.c) return json({ error: 'autre_connexion' }, 409);
    }
    const a = state.assign?.[pass.uid];
    const inTat = state.phase === 'tour' && a && Date.parse(a.ends_at) > t;
    const where = inTat ? 'tat' : state.phase === 'tour' && !a ? 'attente' : 'grand';
    const key = inTat ? `tat:${a.room}` : `grand:${state.grand.name}`;

    if (action === 'state') {
      return json({
        phase: state.phase, round: state.round || 0, where, key,
        ends_at: inTat ? a.ends_at : state.phase === 'tour' ? state.ends_at : null,
        partner: inTat ? a.partner : null,
        demasque: Boolean(inTat && a.demasque),
        // Tour du démasquage : les deux se sont choisis ; chacun confirme s'il veut être mis en relation.
        reciproque: Boolean(inTat && a.reciproque),
        ma_reponse: inTat && a.reciproque ? (await demasques.reponses(state.session)).get(`${demasquePrefix(env)}:${state.session}:${pairKey(pass.uid, a.partner_uid)}`)?.rep?.[pass.uid] ?? null : null,
        salon: state.soiree?.events?.[pass.ev] || null,
        planb: state.planb || null,
        // Le carnet de bal : les cavaliers déjà rencontrés (prénom et tour), visible toute la soirée.
        met: state.met?.[pass.uid] || [],
        server_time: now().toISOString(),
      });
    }

    if (action === 'join') {
      if (!env.DAILY_API_KEY) return json({ error: 'video_not_configured' }, 503);
      const room = inTat ? { name: a.room, url: a.url } : state.grand;
      const exp = Math.floor((inTat ? Date.parse(a.ends_at) + 60e3 : t + 6 * 3600e3) / 1000);
      // Salon d'attente : on arrive caméra et micro éteints ; ils ne s'allument que pendant les tête-à-têtes.
      const token = await meetingToken(api, { room_name: room.name, user_id: pass.uid, user_name: pass.name, exp, eject_at_token_exp: inTat, is_owner: false, enable_screenshare: false, ...(inTat ? {} : { start_video_off: true, start_audio_off: true }) });
      return json({ url: room.url, token, key });
    }

    // Réponse au tour du démasquage, pendant le tête-à-tête.
    if (action === 'demasque') {
      if (!inTat || !a.reciproque) return json({ error: 'pas_de_demasquage' }, 409);
      const couple = reciproques(await demasques.souhaits(state.session)).find((c) => pairKey(c.a.uid, c.b.uid) === pairKey(pass.uid, a.partner_uid));
      if (!couple) return json({ error: 'pas_de_demasquage' }, 409);
      const v = await demasques.enregistrer(state.session, couple, pass.uid, b.oui === true, now());
      await apresReponse(v, { call, env, fetcher, now });
      return json({ ok: true });
    }

    // Souhaits de fin de bal : uniquement parmi les personnes rencontrées.
    const metIds = new Set((state.met?.[pass.uid] || []).map((m) => m.uid));
    const q = b.avis && typeof b.avis === 'object' ? b.avis : {};
    const pick = (v, allowed) => (allowed.includes(v) ? v : null);
    const avis = { aime: pick(q.aime, ['oui', 'moyen', 'non']), reviendrait: pick(q.reviendrait, ['oui', 'peut-etre', 'non']), paierait: pick(q.paierait, ['oui', 'peut-etre', 'non']) };
    const wished = (Array.isArray(b.wished) ? b.wished : []).filter((x) => metIds.has(x)).slice(0, 50);
    const r = await call('/rest/v1/platform_settings?on_conflict=key', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ key: `${wishesKeyPrefix}:${state.session}:${pass.uid}`, value: { uid: pass.uid, name: pass.name, ev: pass.ev, wished, message: clean(b.message, 500) || null, avis, at: now().toISOString() } }),
    });
    if (!r.ok) throw new Error('wish_failed');
    // Nouveau souhait réciproque : les deux sont prévenus (une seule fois) qu'une question les attend.
    try {
      const tous = await demasques.souhaits(state.session);
      const deja = await demasques.reponses(state.session);
      for (const c of reciproques(tous).filter((x) => x.a.uid === pass.uid || x.b.uid === pass.uid)) {
        const k = `${demasquePrefix(env)}:${state.session}:${pairKey(c.a.uid, c.b.uid)}`;
        if (deja.has(k)) continue;
        await call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({ key: k, value: { session: state.session, a: c.a, b: c.b, ev: c.ev, rep: {}, maj: now().toISOString() }, updated_at: now().toISOString() }) });
        for (const [moi, autre] of [[c.a, c.b], [c.b, c.a]]) {
          await Promise.race([prevenirMembre(moi.uid, { titre: 'Un souhait réciproque !', texte: `${autre.name} souhaite aussi te revoir. Veux-tu te démasquer ? Réponds dans ton espace : ton choix reste privé.` }, { call, env, fetcher }), new Promise((res) => setTimeout(res, 7000))]).catch(() => {});
        }
      }
    } catch { /* l'envoi du carnet ne doit jamais échouer pour ça */ }
    return json({ ok: true, count: wished.length });
  }

  // ---------------------------------------------------------------- Lamia, maîtresse du bal
  const user = await userFromRequest(request, { fetcher });
  if (!isAdmin(user)) return json({ error: 'forbidden' }, 403);
  if (!env.DAILY_API_KEY && !['admin_state', 'bilan'].includes(action)) return json({ error: 'video_not_configured' }, 503);

  // Bilan du bal : ce que le test nous apprend.
  async function bilan(st) {
    if (!st) return { bilan: null };
    const everyone = await roster(call, Object.keys(st.soiree?.events || {}));
    const seen = new Set(st.seen || []);
    const salons = Object.entries(st.soiree?.events || {}).map(([id, label]) => {
      const ins = everyone.filter((p) => p.ev === id), pres = ins.filter((p) => seen.has(p.uid));
      return { label, inscrits: ins.length, presents: pres.length, femmes: pres.filter((p) => p.gender === 'femme').length, hommes: pres.filter((p) => p.gender === 'homme').length };
    }).filter((x) => x.inscrits);
    // Provenance des inscrits (réseau d'arrivée, enregistré à l'inscription).
    const sources = {};
    const u = await fetcher(`${DATABASE_URL}/auth/v1/admin/users?per_page=1000`, { headers: serviceHeaders(env), signal: AbortSignal.timeout(10000) }).catch(() => null);
    if (u?.ok) {
      const ids = new Set(everyone.map((p) => p.uid));
      for (const usr of (await u.json()).users || []) if (ids.has(usr.id)) { const k = usr.user_metadata?.source_inscription || 'inconnue'; sources[k] = (sources[k] || 0) + 1; }
    }
    const w = await call(`/rest/v1/platform_settings?key=like.${encodeURIComponent(wishesKeyPrefix + ':' + st.session + ':*')}&select=value`);
    const wishes = w.ok ? (await w.json()).map((x) => x.value) : [];
    const wants = new Map(wishes.map((x) => [x.uid, new Set(x.wished || [])]));
    let reciproques = 0;
    for (const x of wishes) for (const o of x.wished || []) if (x.uid < o && wants.get(o)?.has(x.uid)) reciproques++;
    const avis = { aime: {}, reviendrait: {}, paierait: {} };
    for (const x of wishes) for (const k of Object.keys(avis)) { const v = x.avis?.[k]; if (v) avis[k][v] = (avis[k][v] || 0) + 1; }
    const r = await call(`/rest/v1/safety_reports?created_at=gte.${encodeURIComponent(st.opened_at || '1970-01-01')}&select=id`, { headers: { Prefer: 'count=exact', Range: '0-0' } }).catch(() => null);
    const incidents = Number((r?.headers?.get?.('content-range') || '*/0').split('/')[1]) || 0;
    return { bilan: {
      soiree: st.soiree?.title, ouvert_le: st.opened_at || null, fini_le: st.fin_at || null,
      inscrits: everyone.length, presents: seen.size, jusqu_a_la_fin: st.fin_presents ?? null,
      tours: st.rounds || [], tete_a_tete: (st.rounds || []).reduce((t, x) => t + x.pairs, 0),
      salons, sources, souhaits: wishes.length, reciproques, avis, messages: wishes.filter((x) => x.message).map((x) => x.message).slice(0, 50), incidents,
    } };
  }
  let state = await loadState(call, stateStorageKey);

  if (action === 'open') {
    const eventId = clean(b.event_id, 36);
    if (!UUID.test(eventId)) return json({ error: 'bad_request' }, 400);
    const er = await call(`/rest/v1/speed_dating_events?id=eq.${eventId}&select=title,starts_at`);
    const [ev] = er.ok ? await er.json() : [];
    if (!ev) return json({ error: 'event_unavailable' }, 404);
    const sib = await call(`/rest/v1/speed_dating_events?title=eq.${encodeURIComponent(ev.title)}&starts_at=eq.${encodeURIComponent(ev.starts_at)}&select=id,audience`);
    const events = Object.fromEntries((sib.ok ? await sib.json() : []).map((x) => [x.id, x.audience || 'Salon unique']));
    const session = randomBytes(3).toString('hex');
    const grand = await ensureRoom(api, `bal-${session}-grand`, { exp: Math.floor(t / 1000) + 8 * 3600, max: 200 });
    state = { open: true, session, phase: 'accueil', soiree: { title: ev.title, starts_at: ev.starts_at, events }, grand: { name: grand.name, url: grand.url }, round: 0, ends_at: null, assign: {}, met: {}, history: [], opened_at: now().toISOString() };
    await saveState(call, state, stateStorageKey);
  } else if (action === 'round') {
    if (!state?.open) return json({ error: 'bal_closed' }, 409);
    // Un tour est encore en cours : on demande confirmation (évite les tours lancés en double par erreur).
    if (state.phase === 'tour' && state.ends_at && Date.parse(state.ends_at) > t && !b.forcer) return json({ error: 'tour_en_cours', ends_at: state.ends_at }, 409);
    annulerTourCourt(state, t);
    const minutes = Math.min(15, Math.max(2, Number(b.minutes) || 6));
    const pres = await api('/presence');
    const rooms = pres.ok ? await pres.json() : {};
    const here = new Set();
    for (const [name, list] of Object.entries(rooms)) if (name.startsWith(`bal-${state.session}-`)) for (const p of list) if (p.userId) here.add(p.userId);
    const everyone = await roster(call, Object.keys(state.soiree.events));
    const present = everyone.filter((p) => here.has(p.uid));
    let pairs, waiting;
    const tourReciproque = Boolean(b.reciproques);
    if (tourReciproque) {
      const ici = new Map(present.map((p) => [p.uid, p]));
      const deja = new Set();
      pairs = [];
      for (const c of reciproques(await demasques.souhaits(state.session))) {
        const x = ici.get(c.a.uid), y = ici.get(c.b.uid);
        if (x && y && !deja.has(x.uid) && !deja.has(y.uid)) { pairs.push([x, y]); deja.add(x.uid); deja.add(y.uid); }
      }
      waiting = present.filter((p) => !deja.has(p.uid));
    } else {
      // Deux personnes dont l'une a bloqué l'autre ne se retrouvent jamais face à face.
      const ids = present.map((p) => p.uid).filter(Boolean);
      const rb = ids.length ? await call(`/rest/v1/blocages?auteur_user=in.(${ids.join(',')})&cible_user=in.(${ids.join(',')})&select=auteur_user,cible_user`).catch(() => null) : null;
      const bloques = rb?.ok ? (await rb.json()).map((x) => [x.auteur_user, x.cible_user].sort().join('|')) : [];
      ({ pairs, waiting } = pairRound(present, [...(state.history || []), ...bloques], Math.random, { melanger: b.melanger !== false }));
    }
    const round = (state.round || 0) + 1;
    const ends = new Date(t + minutes * 60e3 + 15e3).toISOString(); // 15 s pour rejoindre la salle
    const assign = {};
    let i = 0;
    for (const [x, y] of pairs) {
      i++;
      const room = await ensureRoom(api, `bal-${state.session}-r${round}-${String(i).padStart(2, '0')}`, { exp: Math.floor(Date.parse(ends) / 1000) + 120, max: 3 });
      const demasque = Boolean(b.demasque) || tourReciproque;
      assign[x.uid] = { room: room.name, url: room.url, partner: y.name, partner_uid: y.uid, ends_at: ends, demasque, reciproque: tourReciproque };
      assign[y.uid] = { room: room.name, url: room.url, partner: x.name, partner_uid: x.uid, ends_at: ends, demasque, reciproque: tourReciproque };
      if (tourReciproque) continue; // ils se sont déjà rencontrés : pas de nouvelle ligne au carnet
      state.history = [...(state.history || []), [x.uid, y.uid].sort().join('|')];
      state.met[x.uid] = [...(state.met[x.uid] || []), { uid: y.uid, name: y.name, round }];
      state.met[y.uid] = [...(state.met[y.uid] || []), { uid: x.uid, name: x.name, round }];
    }
    // Journal du bal pour le bilan : présents à chaque tour, tête-à-tête formés, personnes vues.
    state.rounds = [...(state.rounds || []), { round, at: now().toISOString(), minutes, presents: present.length, pairs: pairs.length, attente: waiting.length, demasque: Boolean(b.demasque) || tourReciproque, reciproque: tourReciproque }];
    state.seen = [...new Set([...(state.seen || []), ...present.map((p) => p.uid)])];
    state.last_pairs = pairs.map(([x, y]) => [x.uid, y.uid].sort().join('|'));
    Object.assign(state, { phase: 'tour', round, ends_at: ends, assign, last_round: { pairs: pairs.length, waiting: waiting.map((w) => w.name), presents: present.length, raison: pairs.length ? null : tourReciproque ? 'Aucun couple réciproque n’est connecté en même temps.' : present.length < 2 ? 'Moins de 2 personnes sont connectées au bal.' : 'Les personnes présentes ne peuvent pas être mises ensemble (même genre, ou déjà rencontrées).' } });
    await saveState(call, state, stateStorageKey);
  } else if (action === 'grand' || action === 'fin') {
    if (!state?.open) return json({ error: 'bal_closed' }, 409);
    annulerTourCourt(state, t);
    if (action === 'fin') {
      // Photo des présents à la fin du bal, pour le bilan.
      const pres = await api('/presence').catch(() => null);
      const rooms = pres?.ok ? await pres.json() : {};
      const here = new Set();
      for (const [name, list] of Object.entries(rooms)) if (name.startsWith(`bal-${state.session}-`)) for (const p of list) if (p.userId) here.add(p.userId);
      state.fin_presents = here.size;
      state.seen = [...new Set([...(state.seen || []), ...here])];
      state.fin_at = now().toISOString();
    }
    Object.assign(state, { phase: action === 'fin' ? 'fin' : 'accueil', assign: {}, ends_at: null });
    await saveState(call, state, stateStorageKey);
  } else if (action === 'planb') {
    if (!state?.open) return json({ error: 'bal_closed' }, 409);
    const url = clean(b.url, 300);
    if (url && !/^https:\/\/(meet\.google\.com|([\w-]+\.)?zoom\.us|meet\.jit\.si)\//.test(url)) return json({ error: 'bad_planb' }, 400);
    state.planb = url || null;
    await saveState(call, state, stateStorageKey);
  } else if (action === 'close') {
    if (state) { state.open = false; state.phase = 'ferme'; await saveState(call, state, stateStorageKey); }
  } else if (action === 'admin_join') {
    if (!state?.open) return json({ error: 'bal_closed' }, 409);
    const name = clean(b.room, 60) || state.grand.name;
    if (!name.startsWith(`bal-${state.session}-`)) return json({ error: 'bad_request' }, 400);
    const room = name === state.grand.name ? state.grand : Object.values(state.assign).find((x) => x.room === name);
    if (!room) return json({ error: 'bad_request' }, 400);
    // Visite d'un tête-à-tête : Lamia entre caméra et micro coupés, elle les allume si elle veut parler.
    // Au grand salon aussi : Lamia arrive caméra et micro coupés, elle les allume si elle veut faire une annonce.
    const visite = { start_video_off: true, start_audio_off: true };
    const token = await meetingToken(api, { room_name: name, user_id: user.id, user_name: 'Lamia', is_owner: true, exp: Math.floor(t / 1000) + 6 * 3600, ...visite });
    return json({ url: `${room.url}?t=${encodeURIComponent(token)}` });
  } else if (action === 'bilan') {
    return json(await bilan(state));
  } else if (action !== 'admin_state') {
    return json({ error: 'bad_request' }, 400);
  }

  // Vue d'ensemble pour Lamia
  if (!state) return json({ state: null, video: Boolean(env.DAILY_API_KEY) });
  let present = [];
  if (state.open && env.DAILY_API_KEY) {
    const pres = await api('/presence').catch(() => null);
    const rooms = pres?.ok ? await pres.json() : {};
    for (const [name, list] of Object.entries(rooms)) if (name.startsWith(`bal-${state.session}-`)) for (const p of list) present.push({ uid: p.userId, name: p.userName, room: name });
  }
  const everyone = await roster(call, Object.keys(state.soiree?.events || {}));
  const salons = Object.entries(state.soiree?.events || {}).map(([id, label]) => {
    const inscrits = everyone.filter((p) => p.ev === id);
    const ici = inscrits.filter((p) => present.some((x) => x.uid === p.uid));
    return { id, label, inscrits: inscrits.length, presents: ici.length, femmes: ici.filter((p) => p.gender === 'femme').length, hommes: ici.filter((p) => p.gender === 'homme').length };
  });
  // Souhaits et réciprocités
  let wishes = [];
  if (state.session) {
    const w = await call(`/rest/v1/platform_settings?key=like.${encodeURIComponent(wishesKeyPrefix + ':' + state.session + ':*')}&select=value`);
    wishes = w.ok ? (await w.json()).map((x) => x.value) : [];
  }
  const wantsOf = new Map(wishes.map((w) => [w.uid, new Set(w.wished)]));
  const names = new Map(everyone.map((p) => [p.uid, p.name]));
  const mutual = [];
  for (const w of wishes) for (const other of w.wished) if (w.uid < other && wantsOf.get(other)?.has(w.uid)) mutual.push([{ uid: w.uid, name: names.get(w.uid) }, { uid: other, name: names.get(other) }]);
  const emailOf = async (uid) => {
    const r = await fetcher(`${DATABASE_URL}/auth/v1/admin/users/${uid}`, { headers: serviceHeaders(env), signal: AbortSignal.timeout(8000) }).catch(() => null);
    return r?.ok ? (await r.json()).email || null : null;
  };
  for (const pair of mutual.slice(0, 60)) for (const p of pair) p.email = await emailOf(p.uid);
  if (state.session) {
    const rep = await demasques.reponses(state.session);
    for (const pair of mutual) {
      const r = rep.get(`${demasquePrefix(env)}:${state.session}:${pairKey(pair[0].uid, pair[1].uid)}`)?.rep || {};
      const etat = etatCouple(r, pair[0].uid, pair[1].uid);
      pair[0].demasque = { etat, reponse: r[pair[0].uid] ?? null };
      pair[1].demasque = { etat, reponse: r[pair[1].uid] ?? null };
    }
  }
  const parSalle = new Map();
  for (const x of Object.values(state.assign || {})) {
    const e = parSalle.get(x.room) || { room: x.room, noms: [] };
    if (x.partner) e.noms.push(x.partner);
    parSalle.set(x.room, e);
  }
  const tat = [...parSalle.values()];
  return json({
    video: Boolean(env.DAILY_API_KEY),
    state: { open: state.open, phase: state.phase, round: state.round, ends_at: state.ends_at, soiree: state.soiree, last_round: state.last_round || null, planb: state.planb || null },
    salons, present: new Set(present.map((x) => x.uid).filter(Boolean)).size, tat, mutual, wishes_count: wishes.length,
    // Tous les souhaits, réciproques ou non : qui a coché qui, son mot et son avis (pour Lamia seulement).
    souhaits: wishes.map((w) => ({ nom: w.name || names.get(w.uid) || 'Masque', salon: state.soiree?.events?.[w.ev] || '', choix: (w.wished || []).map((u) => ({ nom: names.get(u) || 'Masque', reciproque: Boolean(wantsOf.get(u)?.has(w.uid)) })), rencontres: (state.met?.[w.uid] || []).length, message: w.message || '', avis: w.avis || {}, le: w.at || null })).sort((a, b) => a.nom.localeCompare(b.nom)),
  });
}
