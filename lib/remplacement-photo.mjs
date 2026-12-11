import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { DATABASE_URL, json } from './event-tickets.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif' };
const DUREE = 30 * 60e3;

// Aucun fichier actif n'est ajouté avant réception. Le jeton lie le remplacement
// au compte, à l'ancienne photo et à un seul fichier, pour résister aux doubles clics.
export async function remplacerPhoto(action, b, { user, env, profil, medias, verifierMedias, call, now, apres }) {
  if (!user) return json({ error: 'login_required' }, 401);
  const a = await profil();
  if (!a) return json({ error: 'pas_de_profil' }, 404);
  if (a.bloque_at || !['publiee', 'a_verifier', 'brouillon'].includes(a.status)) return json({ error: 'profil_inactif' }, 409);
  if (a.user_id && a.user_id !== user.id) return json({ error: 'forbidden' }, 403);
  const secret = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY;
  if (!secret) return json({ error: 'temporary_failure' }, 502);
  const signature = (p) => createHmac('sha256', secret).update(`photo-remplacement|${p}`).digest('base64url');
  const photos = (await medias(a)).filter((f) => f.kind === 'photo');
  if (action === 'annonce_remplacer_photo') {
    const ancienne = UUID.test(String(b.photo_id)) && photos.find((f) => f.id === b.photo_id);
    if (!ancienne) return json({ error: 'photo_invalide' }, 403);
    const { files, error } = verifierMedias([{ type: b.type, size: b.size }], { optionnel: true });
    if (error) return json({ error }, 400);
    const f = files[0];
    if (!f || f.kind !== 'photo' || !EXT[f.mime]) return json({ error: 'file_type' }, 400);
    const id = randomUUID(), path = `${a.id}/photo-${id}.${EXT[f.mime]}`;
    const r = await call(`/storage/v1/object/upload/sign/annonces/${path}`, { method: 'POST', body: '{}' });
    if (!r.ok) return json({ error: 'upload_failed' }, 502);
    const { url } = await r.json();
    const p = Buffer.from(JSON.stringify({ user: user.id, annonce: a.id, ancienne: ancienne.id, avant: ancienne.storage_path,
      id, path, mime: f.mime, size: f.size, position: ancienne.position, expiration: now().getTime() + DUREE })).toString('base64url');
    return json({ ok: true, upload: { url: `${DATABASE_URL}/storage/v1${url}`, type: f.mime, path }, remplacement: `${p}.${signature(p)}` });
  }
  let t;
  try {
    if (typeof b.remplacement !== 'string' || b.remplacement.length > 3000) throw new Error();
    const [p, s, extra] = b.remplacement.split('.'), sig = Buffer.from(s || ''), attendu = Buffer.from(signature(p));
    if (extra || sig.length !== attendu.length || !timingSafeEqual(sig, attendu)) throw new Error();
    t = JSON.parse(Buffer.from(p, 'base64url').toString());
    if (t.user !== user.id || t.annonce !== a.id || !Number.isFinite(t.expiration) || t.expiration < now().getTime()) throw new Error();
  } catch { return json({ error: 'photo_invalide' }, 403); }
  const finir = async () => {
    const r = await apres(a);
    if (!r.ok) return r;
    return json({ ...await r.json(), remplacee: true });
  };
  if (photos.some((f) => f.id === t.id && f.storage_path === t.path)) return finir();
  if (!photos.some((f) => f.id === t.ancienne && f.storage_path === t.avant)) return json({ error: 'photo_obsolete' }, 409);
  const r = await call('/storage/v1/object/list/annonces', { method: 'POST', body: JSON.stringify({ prefix: `${a.id}/`, search: t.path.split('/')[1], limit: 100 }) });
  if (!r.ok || !(await r.json()).some((o) => `${a.id}/${o.name}` === t.path)) return json({ error: 'upload_failed' }, 502);
  const maj = await call(`/rest/v1/annonce_files?annonce_id=eq.${a.id}&kind=eq.photo&id=eq.${t.ancienne}&storage_path=eq.${encodeURIComponent(t.avant)}`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ id: t.id, storage_path: t.path, mime: t.mime, size_bytes: t.size, created_at: now().toISOString() }),
  });
  if (!maj.ok) return json({ error: 'temporary_failure' }, 502);
  if (!(await maj.json()).length) {
    // Deux réponses du même envoi peuvent se croiser : la relecture distingue
    // le succès déjà enregistré d'un autre remplacement devenu prioritaire.
    if (!(await medias(a)).some((f) => f.id === t.id && f.storage_path === t.path)) return json({ error: 'photo_obsolete' }, 409);
  }
  // Le nouveau fichier est actif. Une panne de nettoyage ne doit pas annuler l'envoi.
  await call('/storage/v1/object/annonces', { method: 'DELETE', body: JSON.stringify({ prefixes: [t.avant] }) }).catch(() => {});
  return finir();
}
