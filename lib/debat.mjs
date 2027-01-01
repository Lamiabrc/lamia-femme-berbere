// Le débat de Lamia ce soir : un thème, un vote par personne, les résultats détaillés réservés aux membres.
// Aucun vote n'est relié à un nom : la base ne garde qu'une empreinte propre à chaque débat.
import { createHash, randomUUID } from 'node:crypto';
import { json } from './event-tickets.mjs';
import { VOTES } from '../content/debats.mjs';

export const CLE_DEBAT = 'debat_soir';
const CHOIX = VOTES.map(([id]) => id);
const MAX_PAR_RESEAU = 40; // une box ou un opérateur mobile partage son adresse entre plusieurs personnes
const DUREE_H = 30; // un débat oublié disparaît seul de l'accueil le lendemain
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const empreinte = (...x) => createHash('sha256').update(x.join('|')).digest('hex').slice(0, 40);

export function debatPublic(v, now = new Date()) {
  if (!v?.actif || !UUID.test(String(v.id)) || !v.question || !(now - new Date(v.debut) < DUREE_H * 3600e3)) return null;
  return { id: v.id, question: clean(v.question, 180), code: Number.isSafeInteger(v.code) && v.code > 0 ? v.code : null };
}
export async function lireDebat(read) {
  const [row] = await read(`/rest/v1/platform_settings?key=eq.${CLE_DEBAT}&select=value`);
  return row?.value || null;
}
export function resultats(lignes) {
  const n = Object.fromEntries(CHOIX.map((c) => [c, 0]));
  for (const l of lignes) if (Object.hasOwn(n, l.choix)) n[l.choix] += 1;
  const total = CHOIX.reduce((s, c) => s + n[c], 0);
  return { total, parts: CHOIX.map((c) => ({ choix: c, n: n[c], pct: total ? Math.round((n[c] * 100) / total) : 0 })) };
}

export async function handleDebat(action, b, { call, read, insert, user = null, admin = false, ipHash = '', now = () => new Date() }) {
  const brut = await lireDebat(read);
  const debat = debatPublic(brut, now());
  const votes = (id) => read(`/rest/v1/debat_votes?debat_id=eq.${id}&select=choix&limit=10000`);
  const sauver = async (value) => (await call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: CLE_DEBAT, value, updated_at: now().toISOString() }) })).ok;
  const parAppareil = debat && UUID.test(String(b.appareil)) ? empreinte(debat.id, 'appareil', b.appareil) : null;
  const votant = debat && (user ? empreinte(debat.id, 'membre', user.id) : parAppareil);
  const voteDe = async (v) => (v ? (await read(`/rest/v1/debat_votes?debat_id=eq.${debat.id}&votant=eq.${v}&select=choix`))[0]?.choix || null : null);

  if (action === 'debat_etat') {
    if (!debat) return json({ ok: true, debat: null });
    // Un vote donné avant de créer son compte compte toujours : on ne le redemande pas.
    const mien = (await voteDe(votant)) || (user ? await voteDe(parAppareil) : null);
    return json({ ok: true, debat, membre: Boolean(user), mon_vote: mien, resultats: user && mien ? resultats(await votes(debat.id)) : null });
  }
  if (action === 'debat_vote') {
    if (!debat || b.debat !== debat.id) return json({ error: 'debat_ferme' }, 409);
    if (!CHOIX.includes(b.choix) || !votant) return json({ error: 'bad_request' }, 400);
    const reseau = empreinte(debat.id, 'reseau', ipHash);
    if (!user) {
      const memes = await read(`/rest/v1/debat_votes?debat_id=eq.${debat.id}&reseau=eq.${reseau}&votant=neq.${votant}&select=votant&limit=${MAX_PAR_RESEAU}`);
      if (memes.length >= MAX_PAR_RESEAU) return json({ error: 'trop_de_votes' }, 429);
    }
    const r = await call('/rest/v1/debat_votes?on_conflict=debat_id,votant', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ debat_id: debat.id, votant, reseau, choix: b.choix }) });
    if (!r.ok) return json({ error: 'temporary_failure' }, 502);
    if (user && parAppareil) await call(`/rest/v1/debat_votes?debat_id=eq.${debat.id}&votant=eq.${parAppareil}`, { method: 'DELETE' });
    return json({ ok: true, mon_vote: b.choix, membre: Boolean(user), resultats: user ? resultats(await votes(debat.id)) : null });
  }
  if (action === 'debat_avis') {
    if (!user) return json({ error: 'login_required' }, 401);
    if (!debat || b.debat !== debat.id) return json({ error: 'debat_ferme' }, 409);
    const texte = clean(b.texte, 400);
    if (texte.length < 5) return json({ error: 'empty' }, 400);
    const deja = await read(`/rest/v1/debat_avis?debat_id=eq.${debat.id}&user_id=eq.${user.id}&select=id`);
    if (deja.length >= 2) return json({ error: 'trop_d_avis' }, 429);
    await insert('debat_avis', { debat_id: debat.id, user_id: user.id, texte });
    return json({ ok: true });
  }

  if (!admin) return json({ error: 'forbidden' }, 403);
  if (action === 'debat_admin_lire') {
    if (!debat) return json({ ok: true, debat: null });
    const [v, avis] = await Promise.all([votes(debat.id), read(`/rest/v1/debat_avis?debat_id=eq.${debat.id}&select=texte,created_at&order=created_at.desc&limit=100`)]);
    return json({ ok: true, debat, resultats: resultats(v), avis });
  }
  if (action === 'debat_admin_publier') {
    const question = clean(b.question, 180);
    if (question.length < 10) return json({ error: 'question_requise' }, 400);
    const ref = b.code === '' || b.code == null ? null : Number(String(b.code).replace(/^#?\s*(tayri[\s-]*)?/i, ''));
    if (ref !== null) {
      if (!Number.isSafeInteger(ref) || ref < 1) return json({ error: 'code_invalide' }, 400);
      // À l'écran du live : jamais un profil bloqué, en pause, de test ou qui a refusé l'affichage anonyme.
      const [a] = await read(`/rest/v1/annonces?ref=eq.${ref}&status=eq.publiee&select=test,bloque_at,pause_at,discret_at,anonyme_ok,visible_anonyme`);
      if (!a || a.test || a.bloque_at || a.pause_at || a.discret_at || a.anonyme_ok !== true || a.visible_anonyme !== true) return json({ error: 'code_indisponible' }, 409);
    }
    // Même question : on garde le débat et ses votes, seul le profil du soir change.
    const meme = debat && debat.question === question;
    const value = { actif: true, id: meme ? debat.id : randomUUID(), question, code: ref, debut: meme ? brut.debut : now().toISOString() };
    return (await sauver(value)) ? json({ ok: true, debat: debatPublic(value, now()) }) : json({ error: 'temporary_failure' }, 502);
  }
  if (action === 'debat_admin_fermer') return (await sauver({ ...(brut || {}), actif: false })) ? json({ ok: true }) : json({ error: 'temporary_failure' }, 502);
  return json({ error: 'unknown_action' }, 400);
}
