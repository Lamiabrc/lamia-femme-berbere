import { randomUUID } from 'node:crypto';
import { json, isAdmin } from './event-tickets.mjs';
import { envoyerPush } from './webpush.mjs';

export const CAMPAGNE_PARCOURS = Object.freeze({
  id: 'parcours-tayri-2026-12-v1',
  titre: 'Choisis ton parcours sur TAYRI',
  texte: 'Swipe à ton rythme ou reçois les propositions de Lamia. À toi de choisir.',
  lien: '/rencontres/#parcours',
});
export const ACTIONS_NOTIFICATION_PARCOURS = new Set(['annonce_parcours_push_apercu', 'annonce_parcours_push_envoyer']);
const TABLE = 'notification_parcours_campagnes', JOURNAL = 'notification_parcours_envois';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const erreur = (code) => Object.assign(new Error(code), { code });
const mail = (s) => String(s || '').trim().toLowerCase();
const raisonRole = (u) => ['admin', 'moderateur', 'moderator'].includes(String(u.app_metadata?.role || '').toLowerCase());

// Ne renvoie que des données de ciblage ; aucun nom, email ou secret Push n'est exposé par les actions admin.
export function selectionnerDestinataires(subs, { comptes, annonces, fiches, offres, couples, maintenant = new Date() }) {
  const parCompte = new Map(comptes.map((u) => [u.id, u]));
  const duos = new Map();
  for (const m of couples) if (m.couples?.id && m.couple_id && m.user_id) {
    if (!duos.has(m.couple_id)) duos.set(m.couple_id, new Set());
    duos.get(m.couple_id).add(m.user_id);
  }
  const enCouple = new Set([...duos.values()].filter((m) => m.size === 2).flatMap((m) => [...m]));
  const moderateurs = new Set([...annonces, ...fiches].filter((a) => a.moderateur_at).map((a) => a.user_id));
  const tests = new Set(annonces.filter((a) => a.test).map((a) => a.user_id));
  const offresModeration = new Set(offres.filter((o) => o.raison === 'moderateur').map((o) => mail(o.email)));
  const retenus = [], exclus = {};
  for (const s of subs) {
    const u = parCompte.get(s.user_id);
    let motif = null;
    if (s.pour !== 'membre') motif = 'autre_scope';
    else if (!UUID.test(s.id) || !UUID.test(s.user_id) || !/^https:\/\//.test(s.endpoint || '') || !s.p256dh || !s.auth) motif = 'abonnement_incomplet';
    else if (!u || u.deleted_at || u.is_anonymous || (u.banned_until && new Date(u.banned_until) > maintenant) || (!u.email_confirmed_at && !u.phone_confirmed_at)) motif = 'compte_indisponible';
    else if (raisonRole(u) || moderateurs.has(u.id) || offresModeration.has(mail(u.email))) motif = 'administration_moderation';
    else if (tests.has(u.id) || u.app_metadata?.test === true || u.app_metadata?.role === 'test') motif = 'compte_test';
    else if (enCouple.has(u.id)) motif = 'couple_connu';
    else if (s.prefs?.actu === false || s.prefs?.actu === 'false') motif = 'actus_refusees';
    if (motif) exclus[motif] = (exclus[motif] || 0) + 1; else retenus.push(s);
  }
  return { retenus, exclus, appareils: retenus.length, comptes: new Set(retenus.map((s) => s.user_id)).size };
}

async function tout(read, path) {
  const rows = [];
  for (let offset = 0; offset < 100000; offset += 250) {
    const page = await read(`${path}&limit=250&offset=${offset}`);
    if (!Array.isArray(page)) throw erreur('lecture_indisponible');
    rows.push(...page);
    if (page.length < 250) return rows;
  }
  throw erreur('audience_trop_grande');
}
async function parallele(liste, fn, largeur = 6) {
  const out = new Array(liste.length); let prochain = 0;
  await Promise.all(Array.from({ length: Math.min(largeur, liste.length) }, async () => {
    while (prochain < liste.length) { const i = prochain++; out[i] = await fn(liste[i]); }
  }));
  return out;
}
async function audience({ read, call, now }, ids = null) {
  const filtre = ids ? `&id=in.(${ids.join(',')})` : '';
  const subs = await tout(read, `/rest/v1/push_subscriptions?pour=eq.membre${filtre}&select=id,user_id,pour,endpoint,p256dh,auth,prefs&order=id`);
  const users = [...new Set(subs.map((s) => s.user_id).filter((u) => UUID.test(u)))];
  if (!users.length) return { retenus: [], exclus: {}, appareils: 0, comptes: 0 };
  const comptes = (await parallele(users, async (id) => {
    const r = await call(`/auth/v1/admin/users/${id}`);
    if (r.status === 404) return null;
    if (!r.ok) throw erreur('identites_indisponibles');
    const u = await r.json();
    if (u.id !== id) throw erreur('identites_indisponibles');
    return u;
  })).filter(Boolean);
  const annonces = [], fiches = [];
  for (let n = 0; n < users.length; n += 100) {
    const liste = users.slice(n, n + 100).join(',');
    annonces.push(...await tout(read, `/rest/v1/annonces?user_id=in.(${liste})&select=user_id,test,moderateur_at&order=id`));
    fiches.push(...await tout(read, `/rest/v1/profils_outil?user_id=in.(${liste})&select=user_id,moderateur_at&order=ref`));
  }
  const [offres, couples] = await Promise.all([
    tout(read, '/rest/v1/formules_offertes?raison=eq.moderateur&select=email,raison&order=email'),
    tout(read, '/rest/v1/couple_membres?select=couple_id,user_id,couples!inner(id)&order=couple_id,user_id'),
  ]);
  return selectionnerDestinataires(subs, { comptes, annonces, fiches, offres, couples, maintenant: now() });
}
async function lireCampagne(read) {
  const [c] = await read(`/rest/v1/${TABLE}?id=eq.${CAMPAGNE_PARCOURS.id}&select=*`);
  if (c && (c.titre !== CAMPAGNE_PARCOURS.titre || c.texte !== CAMPAGNE_PARCOURS.texte || c.lien !== CAMPAGNE_PARCOURS.lien || !Array.isArray(c.audience))) throw erreur('campagne_incompatible');
  return c || null;
}
const lireJournal = (read) => tout(read, `/rest/v1/${JOURNAL}?campagne_id=eq.${CAMPAGNE_PARCOURS.id}&select=subscription_id,user_id,etat,tentatives,execution_id&order=subscription_id`);
export function bilanCampagne(campagne, journal) {
  const etats = Object.fromEntries(['acceptee', 'echec', 'expiree', 'ignoree', 'en_cours', 'incertaine'].map((e) => [e, 0]));
  for (const j of journal) if (Object.hasOwn(etats, j.etat)) etats[j.etat]++;
  const total = campagne?.audience?.length || 0;
  return { existe: Boolean(campagne), total, comptes: new Set((campagne?.audience || []).map((s) => s.user_id)).size, ...etats, a_traiter: Math.max(0, total - journal.length) };
}
async function clesExistantes(read) {
  const [k] = await read('/rest/v1/platform_settings?key=eq.vapid&select=value');
  return k?.value?.publicKey && k?.value?.privateJwk ? k.value : null;
}
async function enregistrerResultat(call, ligne, etat, now, statut = null, motif = null) {
  const r = await call(`/rest/v1/${JOURNAL}?campagne_id=eq.${CAMPAGNE_PARCOURS.id}&subscription_id=eq.${ligne.subscription_id}&etat=eq.en_cours&execution_id=eq.${ligne.execution_id}&select=subscription_id,etat`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ etat, termine_at: now().toISOString(), statut_http: statut, motif }),
  });
  if (!r.ok) throw erreur('journal_indisponible');
  const rows = await r.json();
  if (!Array.isArray(rows) || rows.length !== 1 || rows[0].etat !== etat) throw erreur('journal_indisponible');
}
async function reserver(call, cible, ancien, now) {
  const ligne = { campagne_id: CAMPAGNE_PARCOURS.id, subscription_id: cible.subscription_id, user_id: cible.user_id, etat: 'en_cours', tentatives: (ancien?.tentatives || 0) + 1, execution_id: randomUUID(), commence_at: now().toISOString(), termine_at: null, statut_http: null, motif: null };
  const r = await call(ancien
    ? `/rest/v1/${JOURNAL}?campagne_id=eq.${CAMPAGNE_PARCOURS.id}&subscription_id=eq.${cible.subscription_id}&etat=eq.echec&tentatives=eq.${ancien.tentatives}&select=*`
    : `/rest/v1/${JOURNAL}?on_conflict=campagne_id,subscription_id`, {
    method: ancien ? 'PATCH' : 'POST', headers: { Prefer: ancien ? 'return=representation' : 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify(ligne),
  });
  if (!r.ok) throw erreur('journal_indisponible');
  const rows = await r.json();
  if (!Array.isArray(rows) || rows.length > 1) throw erreur('journal_indisponible');
  if (!rows.length) return null; // Une autre requête possède déjà cet abonnement.
  if (rows[0].execution_id !== ligne.execution_id) throw erreur('journal_indisponible');
  return ligne;
}

export async function actionNotificationParcours(action, b, { read, call, now = () => new Date(), admin, user, fetcher = fetch, push = envoyerPush }) {
  if (!admin || !isAdmin(user)) return json({ error: 'forbidden' }, 403);
  try {
    let campagne = await lireCampagne(read);
    if (action === 'annonce_parcours_push_apercu') {
      const [a, journal, cles] = await Promise.all([audience({ read, call, now }), lireJournal(read), clesExistantes(read)]);
      return json({ ok: true, notification: CAMPAGNE_PARCOURS, audience: { appareils: a.appareils, comptes: a.comptes, exclus: a.exclus }, campagne: bilanCampagne(campagne, journal), push_configure: Boolean(cles), apercu_at: now().toISOString() });
    }
    if (action !== 'annonce_parcours_push_envoyer' || b.confirmer !== CAMPAGNE_PARCOURS.id || (b.reessayer !== undefined && typeof b.reessayer !== 'boolean')) return json({ error: 'bad_request' }, 400);
    const cles = await clesExistantes(read);
    if (!cles) return json({ error: 'push_non_configure' }, 503);
    if (!campagne) {
      const a = await audience({ read, call, now });
      if (!a.appareils) return json({ ok: true, notification: CAMPAGNE_PARCOURS, campagne: bilanCampagne(null, []), lot: 0 });
      const r = await call(`/rest/v1/${TABLE}?on_conflict=id`, { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify({ ...CAMPAGNE_PARCOURS, cree_par: user.id, audience: a.retenus.map((s) => ({ subscription_id: s.id, user_id: s.user_id })), created_at: now().toISOString() }) });
      if (!r.ok) throw erreur('journal_indisponible');
      campagne = await lireCampagne(read);
      if (!campagne) throw erreur('journal_indisponible');
    }
    const journal = await lireJournal(read), index = new Map(journal.map((j) => [j.subscription_id, j]));
    const candidats = campagne.audience.filter((s) => b.reessayer ? index.get(s.subscription_id)?.etat === 'echec' : !index.has(s.subscription_id)).slice(0, 8);
    if (candidats.length) {
      const a = await audience({ read, call, now }, candidats.map((s) => s.subscription_id));
      const courants = new Map(a.retenus.map((s) => [s.id, s]));
      for (const cible of candidats) {
        const ligne = await reserver(call, cible, index.get(cible.subscription_id), now);
        if (!ligne) continue;
        const s = courants.get(cible.subscription_id);
        if (!s || s.user_id !== cible.user_id) { await enregistrerResultat(call, ligne, 'ignoree', now, null, 'plus_eligible'); continue; }
        let resultat;
        try {
          resultat = await push({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, { title: CAMPAGNE_PARCOURS.titre, body: CAMPAGNE_PARCOURS.texte, url: CAMPAGNE_PARCOURS.lien, tag: CAMPAGNE_PARCOURS.id, icon: '/images/marque/notif-lfb-2.png' }, cles, { fetcher });
        } catch { await enregistrerResultat(call, ligne, 'incertaine', now, null, 'reponse_reseau_inconnue'); continue; }
        const statutConnu = Number.isInteger(resultat?.status) && resultat.status >= 100 && resultat.status <= 599;
        const etat = resultat?.ok === true ? 'acceptee' : resultat?.gone ? 'expiree' : statutConnu ? 'echec' : 'incertaine';
        await enregistrerResultat(call, ligne, etat, now, statutConnu ? resultat.status : null);
      }
    }
    return json({ ok: true, notification: CAMPAGNE_PARCOURS, campagne: bilanCampagne(campagne, await lireJournal(read)), lot: candidats.length });
  } catch (e) { return json({ error: ['campagne_incompatible', 'journal_indisponible', 'push_non_configure', 'identites_indisponibles', 'audience_trop_grande'].includes(e?.code) ? e.code : 'notification_indisponible' }, 503); }
}
