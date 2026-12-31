// Paiement Google Play dans l'appli Android TAYRI (30 déc. 2026).
// L'appli Play (enveloppe PWABuilder / Trusted Web Activity) achète avec la Digital Goods API ; le serveur vérifie
// chaque achat auprès de Google (compte de service, variable GOOGLE_PLAY_SA_JSON), l'enregistre dans « abonnements »
// (source « play ») et l'accuse réception, sinon Google rembourse au bout de 3 jours.
// Sans la variable, rien ne s'active : l'appli Play reste sans offre, comme avant.
import { createSign } from 'node:crypto';
import { DATABASE_URL, json, serviceHeaders, userFromRequest } from './event-tickets.mjs';
import { alerterLamia } from './alerte-lamia.mjs';
import { formule, euros } from '../content/abonnements.mjs';

export const PAQUET_PLAY = 'com.lamiafemmeberbere.lfb';
export const SKUS_PLAY = ['passion', 'prestige'];
const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PAQUET_PLAY}/purchases`;

const db = (env, fetcher, path, init = {}) =>
  fetcher(`${DATABASE_URL}/rest/v1/${path}`, { ...init, headers: serviceHeaders(env, { 'Content-Type': 'application/json', ...(init.headers || {}) }), signal: AbortSignal.timeout(10000) });
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

// Lit la clé du compte de service, même collée avec des guillemets autour,
// en base64, ou avec de vrais retours à la ligne dans private_key.
export function lireCleService(env = process.env) {
  let brut = String(env.GOOGLE_PLAY_SA_JSON || '').trim();
  if (!brut) return { raison: 'absente' };
  if (/^['"`]/.test(brut) && brut.at(-1) === brut[0]) brut = brut.slice(1, -1).trim();
  if (!brut.startsWith('{')) { try { const d = Buffer.from(brut, 'base64').toString('utf8').trim(); if (d.startsWith('{')) brut = d; } catch { /* rien */ } }
  const debut = brut.indexOf('{'), fin = brut.lastIndexOf('}');
  if (debut < 0 || fin <= debut) return { raison: 'json_incomplet' };
  brut = brut.slice(debut, fin + 1);
  let c;
  try { c = JSON.parse(brut); } catch {
    try { c = JSON.parse(brut.replace(/"((?:[^"\\]|\\.)*)"/gs, (m) => m.replace(/\r?\n/g, '\\n'))); } catch { return { raison: 'json_invalide' }; }
  }
  if (!c?.client_email || !c?.private_key) return { raison: 'champs_manquants' };
  return { cle: { ...c, private_key: String(c.private_key).replace(/\\n/g, '\n') } };
}
export const playConfigure = (env = process.env) => Boolean(lireCleService(env).cle);

let jetonCache = null;
export async function jetonGoogle(env = process.env, fetcher = fetch, now = () => new Date()) {
  if (jetonCache && jetonCache.exp > now().getTime() + 60e3) return jetonCache.token;
  const c = lireCleService(env).cle;
  const iat = Math.floor(now().getTime() / 1000);
  const corps = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: c.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600 })}`;
  const signature = createSign('RSA-SHA256').update(corps).sign(c.private_key).toString('base64url');
  const r = await fetcher('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${corps}.${signature}` }), signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('google_auth');
  const d = await r.json();
  jetonCache = { token: d.access_token, exp: now().getTime() + (Number(d.expires_in) || 3600) * 1000 };
  return jetonCache.token;
}

// État Google → statut du site.
export function lireAbonnementPlay(g, now = new Date()) {
  const ligne = (g?.lineItems || [])[0] || {};
  const fin = ligne.expiryTime ? new Date(ligne.expiryTime) : null;
  const etat = g?.subscriptionState || '';
  const statut = ['SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD'].includes(etat) ? 'actif'
    : etat === 'SUBSCRIPTION_STATE_CANCELED' && fin && fin > now ? 'actif'
    : ['SUBSCRIPTION_STATE_ON_HOLD', 'SUBSCRIPTION_STATE_PAUSED'].includes(etat) ? 'suspendu'
    : etat === 'SUBSCRIPTION_STATE_PENDING' ? 'en_attente' : 'resilie';
  return { sku: ligne.productId || null, statut, fin_periode: fin ? fin.toISOString() : null, resiliation_prevue: etat === 'SUBSCRIPTION_STATE_CANCELED', a_accuser: g?.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING', remplace: g?.linkedPurchaseToken || null };
}

async function lireGoogle(token, { env, fetcher, now }) {
  const r = await fetcher(`${API}/subscriptionsv2/tokens/${encodeURIComponent(token)}`, { headers: { Authorization: `Bearer ${await jetonGoogle(env, fetcher, now)}` }, signal: AbortSignal.timeout(10000) });
  if (r.status === 404 || r.status === 410) return null;
  if (!r.ok) throw new Error('google_lecture');
  return r.json();
}

/** Achat fait dans l'appli : vérifié chez Google, puis enregistré pour le compte connecté. */
export async function actionPlay(b, request, { env = process.env, fetcher = fetch, now = () => new Date() } = {}) {
  if (!playConfigure(env)) return json({ error: 'play_non_configure' }, 503);
  const user = await userFromRequest(request, { fetcher });
  if (!user?.email) return json({ error: 'login_required' }, 401);
  const sku = String(b.sku || ''), token = String(b.token || '');
  if (!SKUS_PLAY.includes(sku) || !/^[\w.\-:]{20,600}$/.test(token)) return json({ error: 'bad_request' }, 400);
  let g;
  try { g = await lireGoogle(token, { env, fetcher, now }); } catch { return json({ error: 'play_indisponible' }, 503); }
  if (!g) return json({ error: 'achat_inconnu' }, 404);
  const v = lireAbonnementPlay(g, now());
  if (v.sku !== sku) return json({ error: 'achat_incoherent' }, 409);
  const mail = user.email.toLowerCase();
  // Un même achat ne peut pas servir à deux comptes.
  const deja = await db(env, fetcher, `abonnements?play_token=eq.${encodeURIComponent(token)}&select=email&limit=1`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!deja) return json({ error: 'play_indisponible' }, 503);
  if (deja[0] && deja[0].email.toLowerCase() !== mail) return json({ error: 'achat_autre_compte' }, 409);
  const f = formule(sku);
  const ligne = { email: mail, user_id: user.id, nom: user.user_metadata?.first_name || null, formule: sku, periode: 'mois', statut: v.statut, fin_periode: v.fin_periode, resiliation_prevue: v.resiliation_prevue, prix_centimes: f?.mois || null, source: 'play', play_token: token, updated_at: now().toISOString() };
  const r = await db(env, fetcher, 'abonnements?on_conflict=play_token', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(ligne) });
  if (!r.ok) return json({ error: 'play_indisponible' }, 503);
  // Changement de formule dans Google Play : l'ancien achat est remplacé par le nouveau.
  if (v.remplace) await db(env, fetcher, `abonnements?play_token=eq.${encodeURIComponent(v.remplace)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ statut: 'resilie', updated_at: now().toISOString() }) }).catch(() => {});
  if (v.a_accuser) {
    await fetcher(`${API}/subscriptions/${encodeURIComponent(sku)}/tokens/${encodeURIComponent(token)}:acknowledge`, { method: 'POST', headers: { Authorization: `Bearer ${await jetonGoogle(env, fetcher, now)}`, 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(10000) }).catch(() => {});
    await alerterLamia({ titre: `Nouvel abonnement ${f?.nom || sku} (Google Play) · ${euros(f?.mois || 0)} par mois`, lignes: [mail], argent: false }, { env, fetcher }).catch(() => {});
  }
  return json({ ok: true, formule: sku, statut: v.statut });
}

/** Chaque jour : renouvellements, résiliations et fins d'abonnements Google Play. */
export async function synchroniserPlay({ env = process.env, fetcher = fetch, now = () => new Date() } = {}) {
  if (!playConfigure(env)) return { ok: true, play: 'non_configure' };
  const r = await db(env, fetcher, 'abonnements?source=eq.play&statut=in.(actif,suspendu,en_attente)&select=id,play_token,statut,fin_periode&limit=2000');
  if (!r.ok) return { ok: false };
  let maj = 0;
  for (const a of await r.json()) {
    let g; try { g = await lireGoogle(a.play_token, { env, fetcher, now }); } catch { continue; }
    const v = g ? lireAbonnementPlay(g, now()) : { statut: 'resilie', fin_periode: a.fin_periode, resiliation_prevue: false };
    if (v.statut === a.statut && v.fin_periode === a.fin_periode) continue;
    await db(env, fetcher, `abonnements?id=eq.${a.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ statut: v.statut, fin_periode: v.fin_periode, resiliation_prevue: Boolean(v.resiliation_prevue), updated_at: now().toISOString() }) }).catch(() => {});
    maj += 1;
  }
  return { ok: true, mis_a_jour: maj };
}
