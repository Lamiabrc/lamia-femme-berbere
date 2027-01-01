// Abonnements « Trouve ton âme sœur » et achats à l'unité (mise en relation, speed dating).
// Le paiement passe par Stripe Checkout ; l'abonnement n'est enregistré qu'à la réception
// de la notification signée de Stripe (webhook), jamais sur simple retour du navigateur.
// Les prix sont relus dans content/abonnements.mjs : rien n'est repris du navigateur.

import { DATABASE_URL, json, serviceHeaders, userFromRequest, CGV_VERSION } from './event-tickets.mjs';
import { alerterLamia } from './alerte-lamia.mjs';
import { envoyerEmail } from './email-transactionnel.mjs';
import { actionPlay, lireCleService } from './play-billing.mjs';
import { randomBytes } from 'node:crypto';
import { refsCachees, refsDematchees } from './blocages.mjs';
import { formule, COUPLE, formuleCouple, unite, prixAnnuel, prixMensuel, euros, COACHINGS, prixCoaching } from '../content/abonnements.mjs';

export const KIND_ABONNEMENT = 'abonnement';
export const KIND_UNITE = 'achat_unite';
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const ACTIFS = ['actif', 'impaye'];

export const ESSAI_JOURS = 7;
const db = (env, fetcher, path, init = {}) =>
  fetcher(`${DATABASE_URL}/rest/v1/${path}`, { ...init, headers: serviceHeaders(env, { 'Content-Type': 'application/json', ...(init.headers || {}) }), signal: AbortSignal.timeout(10000) });
const lire = async (env, fetcher, path) => { const r = await db(env, fetcher, path); if (!r.ok) throw new Error('db_read'); return r.json(); };
// Le « _ » des adresses (samia_x@…) est gardé : en « ilike » il se reconnaît lui-même. L'enlever empêchait de retrouver l'abonnement (9 déc. 2026).
const emailFiltre = (email) => encodeURIComponent(String(email).toLowerCase().replace(/[%*,()]/g, ''));
// Chaque réinvitation achetée est un crédit unique. La lecture dédiée ne peut pas être
// masquée par les 50 anciens cadeaux/achats d'un membre ; une panne reste une erreur.
export const reinvitationPayanteActive = (env = process.env) => env.REINVITATION_PAYANTE_ACTIVE === 'true';
export const coeurAnimePayantActive = (env = process.env) => env.COEUR_ANIME_PAYANT_ACTIVE === 'true';
const lireReinvitations = (email, { env, fetcher }, select = 'id,quantite,utilisees') =>
  lire(env, fetcher, `achats_unite?email=ilike.${emailFiltre(email)}&type=eq.reinvitation&utilisees=eq.0&select=${select}&order=created_at.asc&limit=1000`);
// Les anciens cadeaux de plusieurs cœurs restent utilisables. Il faut donc parcourir
// les lots, et pas seulement les cinquante premières lignes toutes unités confondues.
async function lireCoeurs(email, { env, fetcher }) {
  const rows = [];
  for (let offset = 0; ; offset += 100) {
    const lot = await lire(env, fetcher, `achats_unite?email=ilike.${emailFiltre(email)}&type=eq.coeur_message&select=id,type,quantite,utilisees&order=created_at.asc&limit=100&offset=${offset}`);
    rows.push(...lot);
    if (lot.length < 100) return rows.filter((u) => !u.type || u.type === 'coeur_message');
  }
}

// Mémoire très courte (10 s) : la même personne déclenche plusieurs lectures de suite (3 requêtes chacune).
// Vidée à chaque écriture faite d'ici (achat, décompte, webhook). Inactive quand un faux `fetcher` est injecté (tests).
const MEMOIRE_MS = 10000;
const memoire = new Map();
export const viderEtatAbonnement = () => memoire.clear();

/** Abonnement en cours et achats à l'unité restants pour une adresse email. */
export async function etatAbonnement(email, { env = process.env, fetcher = fetch } = {}) {
  const cle = fetcher === globalThis.fetch ? String(email || '').toLowerCase() : '';
  const vu = cle && memoire.get(cle);
  if (vu && Date.now() - vu.t < MEMOIRE_MS) return structuredClone(vu.v);
  const v = await lireEtatAbonnement(email, { env, fetcher });
  if (cle) { if (memoire.size > 500) memoire.clear(); memoire.set(cle, { t: Date.now(), v }); }
  return structuredClone(v);
}
async function lireEtatAbonnement(email, { env, fetcher }) {
  const e = emailFiltre(email);
  const [abos, unites, offres, reinvitations, coeurs] = await Promise.all([
    lire(env, fetcher, `abonnements?email=ilike.${e}&select=formule,periode,statut,fin_periode,resiliation_prevue,created_at,source&order=created_at.desc&limit=5`).catch(() => []),
    lire(env, fetcher, `achats_unite?email=ilike.${e}&select=type,quantite,utilisees&limit=50`).catch(() => []),
    lire(env, fetcher, `formules_offertes?email=ilike.${e}&select=formule,raison&limit=1`).catch(() => []),
    lireReinvitations(email, { env, fetcher }),
    lireCoeurs(email, { env, fetcher }),
  ]);
  // Une formule offerte (modérateurs) vaut un abonnement, sans Stripe ; un vrai abonnement reste prioritaire.
  const offre = Array.isArray(offres) ? offres[0] : null;
  const abonnement = abos.find((a) => ACTIFS.includes(a.statut)) || (offre ? { formule: offre.formule, periode: 'offert', statut: 'offert', offert: true, raison: offre.raison, fin_periode: null, resiliation_prevue: false } : null);
  const restant = (t) => unites.filter((u) => u.type === t).reduce((n, u) => n + Math.max(0, u.quantite - u.utilisees), 0);
  const disponibles = reinvitations.filter((u) => !u.type || u.type === 'reinvitation').reduce((n, u) => n + Math.max(0, (Number(u.quantite) || 0) - (Number(u.utilisees) || 0)), 0);
  const coeursRestants = coeurs.reduce((n, u) => n + Math.max(0, (Number(u.quantite) || 0) - (Number(u.utilisees) || 0)), 0);
  return { abonnement, unites: { mise_en_relation: restant('mise_en_relation'), speed_dating: restant('speed_dating'), coaching: restant('coaching'), coaching_30: restant('coaching_30'), sauver_couple: restant('sauver_couple'), live_priorite: restant('live_priorite'), coeur_message: coeursRestants, reinvitation: disponibles } };
}

/** Ce match est-il bien en cours pour ce compte, et a-t-il accepté de transmettre une photo qui existe ? */
export async function photoVendable(user, ref, { env = process.env, fetcher = fetch } = {}) {
  const [cible] = await lire(env, fetcher, `annonces?ref=eq.${ref}&select=id,ref,photo_partage`);
  if (!cible?.photo_partage) return false;
  const [annonces, fiches] = await Promise.all([lire(env, fetcher, `annonces?user_id=eq.${user.id}&select=id,ref`), lire(env, fetcher, `profils_outil?user_id=eq.${user.id}&select=ref`)]);
  const ids = annonces.map((a) => a.id), refs = [...annonces.map((a) => a.ref), ...fiches.map((f) => f.ref)];
  const demandes = ids.length ? await lire(env, fetcher, `annonce_interets?demandeur_id=in.(${ids.join(',')})&cible_ref=eq.${ref}&statut=eq.mis_en_relation&select=id&limit=1`) : [];
  const recues = refs.length ? await lire(env, fetcher, `annonce_interets?demandeur_id=eq.${cible.id}&cible_ref=in.(${refs.join(',')})&statut=eq.mis_en_relation&select=id&limit=1`) : [];
  if (!demandes.length && !recues.length) return false;
  return (await lire(env, fetcher, `annonce_files?annonce_id=eq.${cible.id}&kind=eq.photo&select=id&limit=1`)).length > 0;
}
/** Décompte un achat à l'unité (le plus ancien d'abord). Renvoie son identifiant, ou null s'il n'en reste plus. */
export async function consommerUnite(email, type, { env = process.env, fetcher = fetch } = {}) {
  viderEtatAbonnement();
  const achats = type === 'reinvitation' ? await lireReinvitations(email, { env, fetcher }) : type === 'coeur_message' ? await lireCoeurs(email, { env, fetcher }) : await lire(env, fetcher, `achats_unite?email=ilike.${emailFiltre(email)}&type=eq.${type}&select=id,quantite,utilisees&order=created_at.asc&limit=50`);
  const u = achats.find((x) => x.utilisees < x.quantite);
  if (!u) return null;
  const r = await db(env, fetcher, `achats_unite?id=eq.${encodeURIComponent(u.id)}&email=ilike.${emailFiltre(email)}&type=eq.${encodeURIComponent(type)}&utilisees=eq.${u.utilisees}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ utilisees: u.utilisees + 1 }) });
  return r.ok && (await r.json()).length ? u.id : null;
}
/** Rend un achat à l'unité décompté (visio annulée à temps). */
export async function rendreUnite(id, { env = process.env, fetcher = fetch, email, type } = {}) {
  viderEtatAbonnement();
  const filtre = `id=eq.${encodeURIComponent(id)}${email ? `&email=ilike.${emailFiltre(email)}` : ''}${type ? `&type=eq.${encodeURIComponent(type)}` : ''}`;
  const [u] = await lire(env, fetcher, `achats_unite?${filtre}&select=utilisees`);
  if (!u || u.utilisees < 1) return false;
  const r = await db(env, fetcher, `achats_unite?${filtre}&utilisees=eq.${u.utilisees}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ utilisees: u.utilisees - 1 }) });
  return r.ok && (await r.json()).length > 0;
}
/** Un match acheté à l'unité est décompté quand la mise en relation se fait. */
export async function consommerMatchAchete(email, ctx = {}) {
  return Boolean(await consommerUnite(email, 'mise_en_relation', ctx));
}
/** Avant d'ouvrir le paiement d'un service lié au compte : peut-il vraiment être rendu ? */
async function serviceVendable(u, b, user, { env, fetcher }) {
  if (u.id === 'reinvitation' || u.id === 'coeur_anime') {
    const ref = Number(b.ref);
    if (!Number.isSafeInteger(ref) || ref <= 0) return { error: 'bad_request', status: 400 };
    const read = (path) => lire(env, fetcher, path.replace(/^\/rest\/v1\//, ''));
    const [a] = await lire(env, fetcher, `annonces?user_id=eq.${user.id}&status=eq.publiee&select=id,ref,user_id,status,pause_at,bloque_at,test&order=submitted_at.desc&limit=1`);
    if (!a || a.pause_at || a.bloque_at) return { error: 'profil_requis' };
    const [i] = await lire(env, fetcher, `annonce_interets?demandeur_id=eq.${a.id}&cible_ref=eq.${ref}&select=id,statut,reponse,reciproque,relances,annule_motif&limit=1`);
    if (u.id === 'reinvitation' && (!i || i.statut !== 'pas_compatible' || i.reponse !== 'non' || i.reciproque || (i.annule_motif && i.annule_motif !== 'A répondu « pas pour moi »'))) return { error: 'interet_non_relancable' };
    if (u.id === 'coeur_anime' && i?.statut === 'pas_compatible' && i.reponse === 'non') return { error: 'reinvitation_requise' };
    if (u.id === 'coeur_anime' && i && ['a_traiter', 'en_reserve', 'mis_en_relation'].includes(i.statut)) return { error: 'interet_deja_actif' };
    let cible;
    if (ref < 5001) [cible] = await lire(env, fetcher, `annonces?ref=eq.${ref}&select=ref,user_id,status,pause_at,bloque_at,test,photos_refusees_at,photos_moderation&limit=1`);
    else {
      const [f] = await lire(env, fetcher, `profils_outil?ref=eq.${ref}&select=ref,user_id,visible,retire_at,pause_at&limit=1`);
      if (!f?.user_id || !f.visible || f.retire_at || f.pause_at) return { error: 'profil_indisponible' };
      [cible] = await lire(env, fetcher, `annonces?user_id=eq.${f.user_id}&select=ref,user_id,status,pause_at,bloque_at,test,photos_refusees_at,photos_moderation&order=submitted_at.desc&limit=1`);
    }
    if (!cible?.user_id || cible.user_id === user.id || cible.status !== 'publiee' || cible.pause_at || cible.bloque_at || cible.photos_refusees_at || cible.photos_moderation?.etat === 'suspendu' || Boolean(cible.test) !== Boolean(a.test)) return { error: 'profil_indisponible' };
    const [annonces, fiches, cibleAnnonces, cibleFiches] = await Promise.all([
      lire(env, fetcher, `annonces?user_id=eq.${user.id}&select=id,ref`), lire(env, fetcher, `profils_outil?user_id=eq.${user.id}&select=ref`),
      lire(env, fetcher, `annonces?user_id=eq.${cible.user_id}&select=id,ref`), lire(env, fetcher, `profils_outil?user_id=eq.${cible.user_id}&select=ref`),
    ]);
    const refs = [...new Set([a.ref, ...annonces.map((x) => x.ref), ...fiches.map((x) => x.ref)].filter(Boolean))];
    const refsCible = [...new Set([ref, cible.ref, ...cibleAnnonces.map((x) => x.ref), ...cibleFiches.map((x) => x.ref)].filter(Boolean))];
    let panne;
    const strictRead = async (path) => { try { return await read(path); } catch (e) { panne = e; throw e; } };
    const [caches, dematches] = await Promise.all([refsCachees({ read: strictRead }, refs), refsDematchees({ read: strictRead }, refs)]);
    if (panne) throw panne;
    if (refsCible.some((r) => refs.includes(r) || caches.has(r) || dematches.has(r))) return { error: 'profil_indisponible' };
    const ids = [...new Set([a.id, ...annonces.map((x) => x.id)].filter(Boolean))];
    const cids = [...new Set(cibleAnnonces.map((x) => x.id).filter(Boolean))];
    const [sortants, recus] = await Promise.all([
      lire(env, fetcher, `annonce_interets?demandeur_id=in.(${ids.join(',')})&cible_ref=in.(${refsCible.join(',')})&select=id,statut,reponse,reciproque`),
      cids.length ? lire(env, fetcher, `annonce_interets?demandeur_id=in.(${cids.join(',')})&cible_ref=in.(${refs.join(',')})&select=id,statut,reponse,reciproque`) : [],
    ]);
    if ([...sortants, ...recus].some((x) => x.id !== i?.id && ['a_traiter', 'en_reserve', 'mis_en_relation'].includes(x.statut))) return { error: 'interet_deja_actif' };
    const mail = emailFiltre(user.email);
    const [abos, offres, credits] = await Promise.all([
      lire(env, fetcher, `abonnements?email=ilike.${mail}&statut=in.(actif,impaye)&select=formule&order=created_at.desc&limit=1`),
      lire(env, fetcher, `formules_offertes?email=ilike.${mail}&select=formule&limit=1`),
      u.id === 'reinvitation' ? lireReinvitations(user.email, { env, fetcher }) : lireCoeurs(user.email, { env, fetcher }),
    ]);
    const f = formule(user.app_metadata?.role === 'admin' ? 'prestige' : abos[0]?.formule || offres[0]?.formule);
    if (u.id === 'reinvitation' && (Number(i.relances) || 0) < (f?.relancesRefus || 0)) return { error: 'deja_inclus' };
    if (credits.some((c) => Number(c.quantite) > Number(c.utilisees || 0))) return { error: u.id === 'reinvitation' ? 'reinvitation_disponible' : 'coeur_disponible' };
    return { cible: String(ref), metadata: i ? { interet_id: i.id } : {}, detail: `profil n° ${ref}` };
  }
  if (u.id === 'photo_match') {
    const ref = Number.parseInt(b.ref, 10);
    if (!Number.isInteger(ref) || ref <= 0) return { error: 'bad_request', status: 400 };
    return (await photoVendable(user, ref, { env, fetcher })) ? { cible: String(ref), metadata: { photo_ref: String(ref) }, detail: `profil n° ${ref}` } : { error: 'photo_indisponible' };
  }
  if (u.id === 'match_lamia') {
    const ref = Number.parseInt(b.ref, 10);
    if (!Number.isInteger(ref) || ref <= 0) return { error: 'bad_request', status: 400 };
    // Il faut un profil en ligne pour demander, et la personne choisie doit être en ligne aussi.
    const [moi, fiche] = await Promise.all([lire(env, fetcher, `annonces?user_id=eq.${user.id}&status=eq.publiee&select=ref&limit=1`), lire(env, fetcher, `profils_outil?user_id=eq.${user.id}&visible=eq.true&select=ref&limit=1`)]);
    const monRef = moi[0]?.ref || fiche[0]?.ref;
    if (!monRef) return { error: 'profil_requis' };
    if (monRef === ref) return { error: 'bad_request', status: 400 };
    const [cA, cF] = await Promise.all([lire(env, fetcher, `annonces?ref=eq.${ref}&status=eq.publiee&select=ref&limit=1`), lire(env, fetcher, `profils_outil?ref=eq.${ref}&visible=eq.true&retire_at=is.null&select=ref&limit=1`)]);
    if (!cA.length && !cF.length) return { error: 'profil_indisponible' };
    return { cible: String(ref), metadata: { demandeur_ref: String(monRef) }, detail: `profil n° ${monRef} avec le profil n° ${ref}` };
  }
  if (u.id === 'prolonger_discussion') {
    const id = clean(b.id, 40);
    if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: 'bad_request', status: 400 };
    const [d] = await lire(env, fetcher, `discussions?id=eq.${id}&or=(a_user.eq.${user.id},b_user.eq.${user.id})&select=id,close_raison,a_numero,b_numero`);
    if (!d || d.close_raison) return { error: 'discussion_fermee' };
    return { cible: d.id, detail: `${u.jours} jours de plus` };
  }
  if (u.id === 'inviter_lamia') {
    const id = clean(b.id, 40);
    if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: 'bad_request', status: 400 };
    const [d] = await lire(env, fetcher, `discussions?id=eq.${id}&or=(a_user.eq.${user.id},b_user.eq.${user.id})&select=id,close_raison,dematch_at,lamia_invitee_at`);
    if (!d || d.close_raison || d.dematch_at) return { error: 'discussion_fermee' };
    if (d.lamia_invitee_at) return { error: 'deja_inclus' };
    return { cible: d.id, detail: 'Lamia rejoint votre discussion' };
  }
  if (u.id === 'profil_avant') {
    const [a, f] = await Promise.all([lire(env, fetcher, `annonces?user_id=eq.${user.id}&status=eq.publiee&select=id&limit=1`), lire(env, fetcher, `profils_outil?user_id=eq.${user.id}&visible=eq.true&select=ref&limit=1`)]);
    return a.length || f.length ? { detail: `${u.jours} jours` } : { error: 'profil_requis' };
  }
  if (u.id === 'live_priorite' || u.id === 'live_photo') {
    const [a, f] = await Promise.all([lire(env, fetcher, `annonces?user_id=eq.${user.id}&status=eq.publiee&select=ref&limit=1`), lire(env, fetcher, `profils_outil?user_id=eq.${user.id}&visible=eq.true&select=ref&limit=1`)]);
    const ref = a[0]?.ref || f[0]?.ref;
    return ref ? { cible: String(ref), detail: `profil n° ${ref}` } : { error: 'profil_requis' };
  }
  if (u.id === 'coeur_message') {
    const [a, f] = await Promise.all([lire(env, fetcher, `annonces?user_id=eq.${user.id}&status=eq.publiee&select=id&limit=1`), lire(env, fetcher, `profils_outil?user_id=eq.${user.id}&visible=eq.true&select=ref&limit=1`)]);
    return a.length || f.length ? { detail: `${u.lot || 1} cœurs` } : { error: 'profil_requis' };
  }
  if (u.id === 'ecrin') {
    const { abonnement: x } = await etatAbonnement(user.email, { env, fetcher });
    if (['passion', 'prestige'].includes(x?.formule) && ['actif', 'offert'].includes(x.statut)) return { error: 'deja_inclus' };
    return { detail: '7 jours' };
  }
  if (u.id === 'mini') {
    const { abonnement: x } = await etatAbonnement(user.email, { env, fetcher });
    if (['passion', 'prestige'].includes(x?.formule) && ['actif', 'offert'].includes(x.statut)) return { error: 'deja_inclus' };
    const [a, f] = await Promise.all([lire(env, fetcher, `annonces?user_id=eq.${user.id}&status=eq.publiee&select=id&limit=1`), lire(env, fetcher, `profils_outil?user_id=eq.${user.id}&visible=eq.true&select=ref&limit=1`)]);
    return a.length || f.length ? { detail: '7 jours' } : { error: 'profil_requis' };
  }
  if (u.id === 'qui_choisi') {
    const { abonnement: x } = await etatAbonnement(user.email, { env, fetcher });
    return ['passion', 'prestige'].includes(x?.formule) && ['actif', 'offert'].includes(x.statut) ? { error: 'deja_inclus' } : { detail: `${u.heures} heures` };
  }
  return { error: 'bad_request', status: 400 };
}
/** Le service payé est rendu tout de suite : discussion prolongée, profil mis en avant. */
async function rendreService(u, m, t, { env, fetcher }) {
  const plusTard = (d, jours) => new Date(Math.max(d ? new Date(d).getTime() : 0, t.getTime()) + jours * 86400e3).toISOString();
  const ecrire = async (chemin, valeur) => { const r = await db(env, fetcher, chemin, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(valeur) }); if (!r.ok) throw new Error('service_non_rendu'); };
  if (u.id === 'prolonger_discussion') {
    const [d] = await lire(env, fetcher, `discussions?id=eq.${encodeURIComponent(m.cible)}&select=id,ferme_at,close_raison`);
    if (d && !d.close_raison) await ecrire(`discussions?id=eq.${d.id}`, { ferme_at: plusTard(d.ferme_at, u.jours), rappel_at: null });
  }
  if (u.id === 'inviter_lamia') {
    const [d] = await lire(env, fetcher, `discussions?id=eq.${encodeURIComponent(m.cible)}&select=id,ferme_at,close_raison,lamia_invitee_at,a_ref,b_ref`);
    if (d && !d.lamia_invitee_at) {
      await ecrire(`discussions?id=eq.${d.id}`, { lamia_invitee_at: t.toISOString() });
      const r = await db(env, fetcher, 'discussion_messages', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ discussion_id: d.id, auteur: null, role: 'lamia', auteur_nom: 'Lamia', texte: 'Lamia a été invitée dans votre discussion. Elle vous lit et vous répond bientôt, avec bienveillance, comme une wali.' }) });
      if (!r.ok) throw new Error('service_non_rendu');
      await alerte('Invitée dans une discussion', [`Profils n° ${d.a_ref} et n° ${d.b_ref} : on t'invite dans leur discussion (20 €).`, 'Tableau de bord → Activité → Discussions où tu es invitée.'], { env, fetcher }).catch(() => {});
    }
  }
  if (u.id === 'profil_avant' && m.user_id) {
    const [a, f] = await Promise.all([lire(env, fetcher, `annonces?user_id=eq.${m.user_id}&select=avant_jusqu_a`), lire(env, fetcher, `profils_outil?user_id=eq.${m.user_id}&select=avant_jusqu_a`)]);
    const fin = plusTard([...a, ...f].map((x) => x.avant_jusqu_a).filter(Boolean).sort().pop(), u.jours);
    await ecrire(`annonces?user_id=eq.${m.user_id}`, { avant_jusqu_a: fin });
    await ecrire(`profils_outil?user_id=eq.${m.user_id}`, { avant_jusqu_a: fin });
  }
}

/** Actions publiques : ouvrir le paiement d'une formule ou d'un achat à l'unité, gérer son abonnement. */
export async function actionAbonnement(b, request, { env = process.env, fetcher = fetch, stripe = null, now = () => new Date() } = {}) {
  const origin = new URL(request.url).origin;
  // Achat fait dans l'appli Google Play (30 déc. 2026) : vérifié chez Google, sans Stripe.
  if (b.action === 'abonnement_play') return actionPlay(b, request, { env, fetcher, now });
  // L'appli ne montre les offres Google Play que si le serveur sait vérifier les achats (sinon Google rembourserait au bout de 3 jours).
  if (b.action === 'abonnement_play_statut') { const k = lireCleService(env); return json({ ok: true, actif: Boolean(k.cle), ...(k.cle ? {} : { raison: k.raison }) }); }

  // Passion ou Prestige qui devient l'abonnement Couple (Lamia, 16 nov. 2026), seulement si l'abonné·e l'accepte (ce clic).
  // Le nouveau prix s'applique à la prochaine échéance, sans frais tout de suite. Les abonnements à l'année passent par Lamia.
  // Passion → Couple Amour, Prestige → Couple Prestige (Lamia, 16 nov. 2026), seulement si l'abonné·e l'accepte (ce clic).
  // Le premier mois en couple reste au prix qu'il ou elle payait (remise unique de la différence) ; ensuite le prix Couple.
  // Les abonnements à l'année passent par Lamia.
  if (b.action === 'abonnement_vers_couple') {
    if (!stripe) return json({ error: 'paiement_indisponible' }, 503);
    const user = await userFromRequest(request, { fetcher });
    if (!user?.email) return json({ error: 'login_required' }, 401);
    if (b.accord !== true) return json({ error: 'accord_requis' }, 400);
    const [a] = await lire(env, fetcher, `abonnements?email=ilike.${emailFiltre(user.email)}&formule=in.(passion,prestige)&statut=in.(actif,impaye)&stripe_subscription_id=not.is.null&select=id,formule,periode,prix_centimes,stripe_subscription_id&order=created_at.desc&limit=1`).catch(() => []);
    if (!a) return json({ error: 'aucun_abonnement' }, 404);
    if (a.periode !== 'mois') return json({ error: 'annuel' }, 409);
    const cible = formuleCouple(a.formule === 'prestige' ? 'couple_prestige' : 'couple');
    const sub = await stripe.subscriptions.retrieve(a.stripe_subscription_id);
    const item = sub?.items?.data?.[0];
    if (!item) return json({ error: 'aucun_abonnement' }, 404);
    const cle = `stripe_produit_${cible.id}_${cible.mois}`; // un produit Stripe par prix : le nom suit la grille du 12 déc. 2026
    const [r] = await lire(env, fetcher, `platform_settings?key=eq.${cle}&select=value`).catch(() => []);
    let produit = r?.value?.id;
    if (!produit) {
      produit = (await stripe.products.create({ name: `Abonnement ${cible.nom} · Notre couple` })).id;
      await db(env, fetcher, 'platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: cle, value: { id: produit }, updated_at: now().toISOString() }) }).catch(() => {});
    }
    const ancien = Number(a.prix_centimes) || item.price?.unit_amount || 0;
    const remise = Math.max(0, cible.mois - ancien);
    const coupon = remise > 0 ? (await stripe.coupons.create({ amount_off: remise, currency: 'eur', duration: 'once', name: 'Premier mois en couple au même prix' })).id : null;
    await stripe.subscriptions.update(sub.id, {
      items: [{ id: item.id, price_data: { currency: 'eur', product: produit, unit_amount: cible.mois, recurring: { interval: 'month' } } }],
      proration_behavior: 'none',
      ...(coupon ? { discounts: [{ coupon }] } : {}),
      metadata: { ...(sub.metadata || {}), formule: cible.id },
    });
    viderEtatAbonnement();
    await db(env, fetcher, `abonnements?id=eq.${a.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ formule: cible.id, prix_centimes: cible.mois, updated_at: now().toISOString() }) });
    await alerte(`Abonnement passé en ${cible.nom}`, [`${user.email} : ${a.formule === 'prestige' ? 'Prestige' : 'Passion'} → ${cible.nom} (${euros(cible.mois)} par mois ; le premier mois reste à ${euros(ancien)}).`], { env, fetcher }, true).catch(() => {});
    return json({ ok: true, formule: cible.id });
  }

  if (b.action === 'abonnement_gerer') {
    if (!stripe) return json({ error: 'paiement_indisponible' }, 503);
    const user = await userFromRequest(request, { fetcher });
    if (!user?.email) return json({ error: 'login_required' }, 401);
    const [a] = await lire(env, fetcher, `abonnements?email=ilike.${emailFiltre(user.email)}&stripe_customer_id=not.is.null&select=stripe_customer_id&order=created_at.desc&limit=1`).catch(() => []);
    if (!a) return json({ error: 'aucun_abonnement' }, 404);
    const ouvrir = (configuration) => stripe.billingPortal.sessions.create({ customer: a.stripe_customer_id, return_url: `${origin}/mon-espace/`, locale: 'fr', ...(configuration ? { configuration } : {}) });
    let s;
    try { s = await ouvrir(); }
    catch {
      // Première fois : le portail client de Stripe n'est pas encore configuré.
      const conf = await stripe.billingPortal.configurations.create({
        business_profile: { headline: 'La Maison Lamia Femme Berbère', privacy_policy_url: `${origin}/confidentialite/`, terms_of_service_url: `${origin}/cgv/` },
        features: { subscription_cancel: { enabled: true, mode: 'at_period_end' }, payment_method_update: { enabled: true }, invoice_history: { enabled: true } },
      });
      s = await ouvrir(conf.id);
    }
    return json({ ok: true, url: s.url });
  }

  // Retour de paiement : on relit la session chez Stripe (filet de sécurité si la notification n'arrive pas).
  if (b.action === 'abonnement_confirmer') {
    if (!stripe) return json({ error: 'paiement_indisponible' }, 503);
    const id = clean(b.session_id, 200);
    if (!/^cs_(live|test)_[\w]+$/.test(id)) return json({ error: 'bad_request' }, 400);
    const session = await stripe.checkout.sessions.retrieve(id);
    const m = session?.metadata || {};
    if (![KIND_ABONNEMENT, KIND_UNITE].includes(m.kind)) return json({ error: 'not_found' }, 404);
    if (m.kind === KIND_UNITE && ['reinvitation', 'coeur_anime'].includes(m.type)) {
      const user = await userFromRequest(request, { fetcher });
      if (!user?.id || user.id !== m.user_id || String(user.email || '').toLowerCase() !== String(m.email || '').toLowerCase()) return json({ error: 'forbidden' }, 403);
    }
    if (session.livemode !== /^(sk|rk)_live_/.test(env.STRIPE_SECRET_KEY || '')) return json({ error: 'wrong_mode' }, 400);
    if (session.status !== 'complete' || !['paid', 'no_payment_required'].includes(session.payment_status)) return json({ ok: true, statut: 'en_attente' });
    await traiterEvenementAbonnement({ type: 'checkout.session.completed', data: { object: session } }, { env, fetcher, now });
    if (m.kind === KIND_ABONNEMENT && session.subscription) {
      const sub = typeof session.subscription === 'string' ? await stripe.subscriptions.retrieve(session.subscription) : session.subscription;
      await traiterEvenementAbonnement({ type: 'customer.subscription.updated', data: { object: sub } }, { env, fetcher, now });
    }
    const f = formule(m.formule), u = unite(m.type);
    return json({ ok: true, statut: 'paye', kind: m.kind, type: m.type || null, nom: f?.nom || formuleCouple(m.formule)?.nom || u?.nom || '', periode: m.periode || null, quantite: m.quantite || null });
  }

  // Places restantes au prix de lancement : une place prise le reste, même après une résiliation.
  const placesPrises = async (f) => (await lire(env, fetcher, `abonnements?formule=eq.${f.id}&statut=neq.en_attente&select=id&limit=${f.lancement.places + 1}`)).length;
  if (b.action === 'abonnement_places') {
    const f = formule('prestige');
    let pris;
    try { pris = await placesPrises(f); } catch { return json({ error: 'temporary_failure' }, 502); }
    return json({ ok: true, restantes: Math.max(0, f.lancement.places - pris), places: f.lancement.places, prix: prixMensuel(f, pris), prix_an: prixAnnuel(f, pris), prix_normal: f.mois });
  }
  if (b.action !== 'abonnement_payer') return json({ error: 'bad_request' }, 400);
  if (env.CHECKOUT_ENABLED !== 'true' || !stripe || !env.STRIPE_SECRET_KEY) return json({ error: 'paiement_indisponible' }, 503);
  if (b.cgv_accepted !== true) return json({ error: 'cgv_required' }, 400);
  // Les services liés au compte : réservés au membre connecté, et vérifiés avant de faire payer.
  if (unite(b.unite)?.depuisEspace) {
    const u = unite(b.unite);
    if (u.horsVente) return json({ error: 'formule_inconnue' }, 400);
    // L'interface et un appel direct restent fermés jusqu'à l'activation explicite
    // de cette nouvelle offre ; ce verrou ne touche jamais les droits déjà payés.
    if (u.id === 'reinvitation' && !reinvitationPayanteActive(env)) return json({ error: 'reinvitation_indisponible' }, 503);
    if (u.id === 'coeur_anime' && !coeurAnimePayantActive(env)) return json({ error: 'coeur_anime_indisponible' }, 503);
    const user = await userFromRequest(request, { fetcher });
    if (!user?.email) return json({ error: 'login_required' }, 401);
    let v;
    try { v = await serviceVendable(u, b, user, { env, fetcher }); } catch { return json({ error: 'paiement_indisponible' }, 503); }
    if (v.error) return json({ error: v.error }, v.status || 409);
    const mail = user.email.toLowerCase();
    const metadata = { cgv_version: CGV_VERSION, cgv_accepted_at: now().toISOString(), email: mail, nom: clean(b.nom, 120) || mail, kind: KIND_UNITE, type: u.id, quantite: String(u.lot || 1), user_id: user.id, ...(v.cible ? { cible: v.cible } : {}), ...(v.metadata || {}) };
    const session = await stripe.checkout.sessions.create({
      mode: 'payment', locale: 'fr', customer_email: mail,
      ...(['reinvitation', 'coeur_anime'].includes(u.id) ? { ui_mode: 'hosted', integration_identifier: `tayri_${u.id}_${Array.from(randomBytes(8), (n) => String.fromCharCode(97 + n % 26)).join('')}` } : {}),
      line_items: [{ quantity: 1, price_data: { currency: 'eur', unit_amount: u.prix, product_data: { name: `${u.nom} · ${v.detail || ''}`.replace(/ · $/, '') } } }],
      metadata, payment_intent_data: { metadata, description: `${u.nom}${v.detail ? ` (${v.detail})` : ''}` },
      success_url: u.id === 'reinvitation' ? `${origin}/mon-espace/?reinvitation=1&paiement=ok&session_id={CHECKOUT_SESSION_ID}#coeurs-envoyes` : u.id === 'coeur_anime' ? `${origin}/rencontres/swipe/?coeuranime=1&paiement=ok&session_id={CHECKOUT_SESSION_ID}&profil=${v.cible}` : `${origin}/abonnement/merci/?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: u.id === 'coeur_anime' ? `${origin}/rencontres/swipe/?coeuranime=1&paiement=annule&profil=${v.cible}` : `${origin}/mon-espace/${u.id === 'reinvitation' ? '?reinvitation=1&paiement=annule#coeurs-envoyes' : ''}`,
    });
    return json({ ok: true, url: session.url });
  }

  // Essai Passion de 7 jours (30 déc. 2026) : une seule fois par personne (aucun abonnement passé sur cet email),
  // carte demandée, prélèvement de Passion au 8e jour sauf résiliation avant. Membre connecté seulement.
  if (b.essai === true) {
    const user = await userFromRequest(request, { fetcher });
    if (!user?.email) return json({ error: 'login_required' }, 401);
    const mail = user.email.toLowerCase();
    const r = await db(env, fetcher, `abonnements?email=ilike.${emailFiltre(mail)}&select=id&limit=1`).catch(() => null);
    if (!r?.ok) return json({ error: 'paiement_indisponible' }, 503);
    if ((await r.json().catch(() => [])).length) return json({ error: 'essai_deja_utilise' }, 409);
    const f = formule('passion');
    const metadata = { cgv_version: CGV_VERSION, cgv_accepted_at: now().toISOString(), email: mail, nom: clean(b.nom, 120) || clean(user.user_metadata?.first_name, 120) || mail, kind: KIND_ABONNEMENT, formule: f.id, periode: 'mois', prix_centimes: String(f.mois), essai: String(ESSAI_JOURS), user_id: user.id };
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription', locale: 'fr', customer_email: mail, payment_method_collection: 'always',
      line_items: [{ quantity: 1, price_data: { currency: 'eur', unit_amount: f.mois, recurring: { interval: 'month' }, product_data: { name: `Abonnement ${f.nom} · Trouve ton âme sœur` } } }],
      metadata, subscription_data: { trial_period_days: ESSAI_JOURS, metadata, description: `Abonnement ${f.nom} (mensuel) · ${ESSAI_JOURS} jours offerts` },
      custom_text: { submit: { message: `${ESSAI_JOURS} jours offerts, puis ${euros(f.mois)} par mois. Tu peux résilier à tout moment avant la fin de l’essai depuis Mon espace : rien ne sera prélevé.` } },
      success_url: `${origin}/abonnement/merci/?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/rencontres/swipe/?paiement=annule`,
    });
    return json({ ok: true, url: session.url });
  }

  const email = clean(b.email, 254).toLowerCase();
  const nom = clean(b.nom, 120);
  if (nom.length < 2 || !EMAIL.test(email)) return json({ error: 'invalid_contact' }, 400);
  const base = { cgv_version: CGV_VERSION, cgv_accepted_at: now().toISOString(), email, nom };

  const f = formule(b.formule) || formuleCouple(b.formule);
  if (f && f.mois > 0) {
    const periode = b.periode === 'an' ? 'an' : 'mois';
    const { abonnement } = await etatAbonnement(email, { env, fetcher });
    if (abonnement && (!formuleCouple(f.id) || formuleCouple(abonnement.formule))) return json({ error: 'deja_abonne', formule: abonnement.formule }, 409);
    // Le prix est toujours décidé ici. Sans le nombre de places, on ne risque pas de se tromper de prix : on arrête.
    let pris = 0;
    if (f.lancement) { try { pris = await placesPrises(f); } catch { return json({ error: 'paiement_indisponible' }, 503); } }
    const montant = periode === 'an' ? prixAnnuel(f, pris) : prixMensuel(f, pris);
    // Refuser un tarif différent de celui confirmé à l'écran.
    if (b.prix_attendu !== undefined && (!Number.isInteger(b.prix_attendu) || b.prix_attendu !== montant)) {
      return json({ error: 'prix_modifie', prix: montant, periode }, 409);
    }
    const metadata = { ...base, kind: KIND_ABONNEMENT, formule: f.id, periode, prix_centimes: String(montant) };
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription', locale: 'fr', customer_email: email, allow_promotion_codes: true,
      line_items: [{ quantity: 1, price_data: { currency: 'eur', unit_amount: montant, recurring: { interval: periode === 'an' ? 'year' : 'month' }, product_data: { name: formuleCouple(f.id) ? `Abonnement ${f.nom} · Notre couple` : `Abonnement ${f.nom} · Trouve ton âme sœur`, description: f.avantages.join(' · ').slice(0, 300) } } }],
      metadata, subscription_data: { metadata, description: `Abonnement ${f.nom} (${periode === 'an' ? 'annuel' : 'mensuel'})` },
      success_url: `${origin}/abonnement/merci/?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: formuleCouple(f.id) ? `${origin}/notre-couple/?paiement=annule` : `${origin}/abonnement/?paiement=annule`,
    });
    return json({ ok: true, url: session.url });
  }

  const u = unite(b.unite);
  if (u && !u.depuisEspace) {
    if (u.horsVente) return json({ error: 'formule_inconnue' }, 400);
    const quantite = Math.max(1, Math.min(Number.parseInt(b.quantite, 10) || 1, 5));
    // Prestige : -20 % sur le love coaching, pour l'abonné·e (le prix est décidé ici, jamais par le navigateur).
    let prix = u.prix;
    if (COACHINGS.includes(u.id)) {
      const { abonnement: ab } = await etatAbonnement(email, { env, fetcher }).catch(() => ({}));
      if (['actif', 'offert'].includes(ab?.statut)) prix = prixCoaching(u, formule(ab.formule) || formuleCouple(ab.formule)); // Prestige ou Union : -20 %
    }
    const metadata = { ...base, kind: KIND_UNITE, type: u.id, quantite: String(quantite) };
    const session = await stripe.checkout.sessions.create({
      mode: 'payment', locale: 'fr', customer_email: email,
      line_items: [{ quantity: quantite, price_data: { currency: 'eur', unit_amount: prix, product_data: { name: `${u.nom}${prix < u.prix ? ' · -20 % abonné·e' : ''} · La Maison Lamia Femme Berbère` } } }],
      metadata, payment_intent_data: { metadata, description: `${quantite} × ${u.nom}` },
      success_url: `${origin}/abonnement/merci/?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: u.couple ? `${origin}/notre-couple/?onglet=planning&paiement=annule` : `${origin}/abonnement/?paiement=annule`,
    });
    return json({ ok: true, url: session.url });
  }
  return json({ error: 'formule_inconnue' }, 400);
}

const STATUTS = { active: 'actif', trialing: 'actif', past_due: 'impaye', unpaid: 'impaye', canceled: 'resilie', incomplete: 'en_attente', incomplete_expired: 'resilie', paused: 'suspendu' };
const finPeriode = (sub) => { const t = sub?.items?.data?.[0]?.current_period_end || sub?.current_period_end; return t ? new Date(t * 1000).toISOString() : undefined; };

/** Notification signée de Stripe → enregistrement de l'abonnement ou de l'achat (rejouable sans doublon). */
export async function traiterEvenementAbonnement(event, { env = process.env, fetcher = fetch, now = () => new Date() } = {}) {
  viderEtatAbonnement();
  const o = event.data.object;
  const m = o.metadata || {};
  const patch = (filtre, valeur) => db(env, fetcher, `abonnements?${filtre}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ ...valeur, updated_at: now().toISOString() }) });

  if ((event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') && m.kind === KIND_ABONNEMENT) {
    if (!o.subscription) return { status: 'ignored' };
    const f = formule(m.formule) || formuleCouple(m.formule);
    const ligne = { email: (o.customer_details?.email || o.customer_email || m.email || '').toLowerCase(), nom: m.nom || o.customer_details?.name || null, formule: f?.id || 'passion', periode: m.periode === 'an' ? 'an' : 'mois', statut: 'actif', prix_centimes: Number(m.prix_centimes) || null, stripe_customer_id: typeof o.customer === 'string' ? o.customer : o.customer?.id || null, stripe_subscription_id: typeof o.subscription === 'string' ? o.subscription : o.subscription.id, updated_at: now().toISOString() };
    const r = await db(env, fetcher, 'abonnements?on_conflict=stripe_subscription_id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify(ligne) });
    if (!r.ok) throw new Error('abonnement_non_enregistre');
    const nouveau = (await r.json()).length > 0;
    if (nouveau) await alerte(`${m.essai ? `Essai gratuit ${m.essai} jours · ` : ''}Nouvel abonnement ${f?.nom || ''} · ${euros(Number(m.prix_centimes) || (ligne.periode === 'an' ? prixAnnuel(f) : f.mois))}${ligne.periode === 'an' ? ' par an' : ' par mois'}`, [`${ligne.nom || ''} · ${ligne.email}`], { env, fetcher }, !m.essai);
    return { status: nouveau ? 'created' : 'duplicate' };
  }
  if ((event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') && m.kind === KIND_UNITE) {
    if (o.payment_status !== 'paid') return { status: 'unpaid' };
    const u = unite(m.type);
    if (!u) return { status: 'ignored' };
    // Une réinvitation vaut exactement un crédit à 3 €, avec ou sans mot.
    // Le webhook reste capable de créditer un paiement antérieur si la vente est refermée.
    if (['reinvitation', 'coeur_anime'].includes(u.id) && (o.amount_total !== u.prix || String(o.currency || '').toLowerCase() !== 'eur' || !m.user_id || !EMAIL.test(m.email || '') || String(m.quantite) !== '1')) throw new Error('achat_incoherent');
    const ligne = { email: (o.customer_details?.email || o.customer_email || m.email || '').toLowerCase(), nom: m.nom || null, type: u.id, quantite: Math.max(1, Math.min(Number.parseInt(m.quantite, 10) || 1, 5)), stripe_session_id: o.id };
    // La photo : l'heure commence au paiement, pour le compte qui a acheté et pour ce match seulement.
    ligne.montant_centimes = Number.isInteger(o.amount_total) ? o.amount_total : u.prix * ligne.quantite;
    if (m.cible) ligne.cible = String(m.cible);
    if (u.id === 'reinvitation') Object.assign(ligne, { email: String(m.email).toLowerCase(), quantite: 1, utilisees: 0 });
    if (u.id === 'coeur_anime') Object.assign(ligne, { type: 'coeur_message', email: String(m.email).toLowerCase(), quantite: 1, utilisees: 0 });
    if (u.id === 'match_lamia' && m.demandeur_ref) ligne.demandeur_ref = String(m.demandeur_ref);
    const finAcces = new Date(now().getTime() + (u.heures || (u.jours || 0) * 24) * 3600e3).toISOString();
    if (u.id === 'qui_choisi' || u.id === 'profil_avant' || u.id === 'mini' || u.id === 'ecrin') Object.assign(ligne, { email: String(m.email || ligne.email).toLowerCase(), acces_jusqu_a: finAcces, utilisees: 1 });
    if (u.id === 'prolonger_discussion' || u.id === 'inviter_lamia') Object.assign(ligne, { email: String(m.email || ligne.email).toLowerCase(), utilisees: 1 });
    if (u.id === 'photo_match') Object.assign(ligne, { email: String(m.email || ligne.email).toLowerCase(), photo_ref: Number.parseInt(m.photo_ref, 10) || null, photo_jusqu_a: new Date(now().getTime() + u.heures * 3600e3).toISOString(), utilisees: 1 });
    const r = await db(env, fetcher, 'achats_unite?on_conflict=stripe_session_id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify(ligne) });
    if (!r.ok) throw new Error('achat_non_enregistre');
    const nouveau = (await r.json()).length > 0;
    // La Mini : son cœur avec message arrive comme un crédit (une seule fois, même si Stripe renvoie la notification).
    if (u.id === 'mini') {
      const c = await db(env, fetcher, 'achats_unite?on_conflict=stripe_session_id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({ email: ligne.email, type: 'coeur_message', quantite: 1, utilisees: 0, montant_centimes: 0, stripe_session_id: `${o.id}-mini-coeur` }) });
      if (!c.ok) throw new Error('achat_non_enregistre');
    }
    // Le service n'est rendu qu'une fois, même si Stripe renvoie la notification ; s'il échoue, le prochain envoi le refera.
    if (u.id === 'prolonger_discussion' || u.id === 'profil_avant' || u.id === 'inviter_lamia') {
      const c = await db(env, fetcher, `achats_unite?stripe_session_id=eq.${encodeURIComponent(o.id)}&applique_at=is.null`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ applique_at: now().toISOString() }) });
      if (!c.ok) throw new Error('achat_non_enregistre');
      if ((await c.json()).length) {
        try { await rendreService(u, m, now(), { env, fetcher }); }
        catch (e) { await db(env, fetcher, `achats_unite?stripe_session_id=eq.${encodeURIComponent(o.id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ applique_at: null }) }); throw e; }
      }
    }
    if (nouveau) await alerte(`Achat · ${ligne.quantite} × ${u.nom.toLowerCase()} · ${euros(ligne.montant_centimes)}`, [`${ligne.nom || ''} · ${ligne.email}`, ...(u.id === 'match_lamia' ? [`Mise en relation demandée : n° ${m.demandeur_ref || '?'} avec n° ${m.cible || '?'}. À faire depuis « Un membre par son numéro ».`] : []), ...(u.id === 'live_priorite' || u.id === 'live_photo' ? [`À présenter en priorité au prochain live${u.id === 'live_photo' ? ', avec sa photo' : ', sans photo'} : profil n° ${m.cible || '?'}.`] : ['coaching', 'coaching_30', 'sauver_couple'].includes(u.id) ? ['La personne choisit son créneau dans Mon espace.', 'Pense à ouvrir un créneau de cette durée si besoin.'] : [])], { env, fetcher }, true);
    return { status: 'recorded' };
  }
  // Fin d'essai dans 3 jours (Stripe prévient 3 jours avant) : la personne reçoit un rappel clair, une seule fois.
  if (event.type === 'customer.subscription.trial_will_end') {
    const mail = String(m.email || '').toLowerCase();
    if (!EMAIL.test(mail) || o.status !== 'trialing') return { status: 'ignored' };
    const fin = o.trial_end ? new Date(o.trial_end * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }) : 'bientôt';
    const prix = euros(Number(m.prix_centimes) || formule('passion').mois);
    const titre = `Ton essai Passion se termine le ${fin}`;
    const texte = `Bonjour, ton essai gratuit de la formule Passion sur TAYRI se termine le ${fin}. Ensuite, ${prix} par mois seront prélevés. Si tu ne veux pas continuer, résilie avant cette date dans Mon espace (« Me désabonner ou changer ») : rien ne sera prélevé.`;
    const r = await envoyerEmail({ to: mail, subject: titre, text: `${texte}\nhttps://lamia-femme-berbere.com/mon-espace/`, html: `<div style="font-family:Georgia,serif;color:#3b2f33;max-width:560px"><h2 style="font-weight:normal;color:#9c6b78">${titre}</h2><p>${texte}</p><p><a href="https://lamia-femme-berbere.com/mon-espace/">Mon espace</a></p></div>`, cle: `essai-fin-${o.id}` }, { env, fetcher }).catch(() => ({ ok: false }));
    return { status: r?.ok ? 'rappel_envoye' : 'rappel_non_envoye' };
  }
  if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
    const statut = event.type === 'customer.subscription.deleted' ? 'resilie' : STATUTS[o.status] || 'actif';
    // Une notification « en retard » arrivée après l'arrêt ne rend pas l'abonnement.
    await patch(`stripe_subscription_id=eq.${encodeURIComponent(o.id)}${statut === 'impaye' ? '&statut=neq.resilie' : ''}`, { statut, resiliation_prevue: Boolean(o.cancel_at_period_end), ...(finPeriode(o) ? { fin_periode: finPeriode(o) } : {}) });
    if (event.type === 'customer.subscription.deleted') {
      // Qui part, et avec quelle formule (pas un bout de numéro Stripe illisible).
      const r = await db(env, fetcher, `abonnements?stripe_subscription_id=eq.${encodeURIComponent(o.id)}&select=nom,email,formule,periode,created_at&limit=1`).catch(() => null);
      const [a] = r?.ok ? await r.json().catch(() => []) : [];
      const f = a && (formule(a.formule) || formuleCouple(a.formule));
      await alerte(`Abonnement terminé${a?.nom ? ` · ${a.nom}` : ''}`, a ? [`${f?.nom || a.formule} ${a.periode === 'annee' ? 'annuel' : 'mensuel'}, commencé le ${new Date(a.created_at).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })}`, `${a.email} · résilié à la fin de la période payée`] : [`Abonnement ${o.id.slice(-6)} résilié`], { env, fetcher });
    }
    return { status: statut };
  }
  if (event.type === 'invoice.paid' || event.type === 'invoice.payment_failed') {
    const sub = o.subscription || o.parent?.subscription_details?.subscription;
    if (!sub) return { status: 'ignored' };
    const fin = o.lines?.data?.[0]?.period?.end;
    // Ce qui est réellement encaissé, échéance par échéance, pour l'onglet Ventes.
    if (event.type === 'invoice.paid' && o.amount_paid > 0) {
      const e = await db(env, fetcher, 'encaissements?on_conflict=stripe_invoice_id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({ stripe_invoice_id: o.id, stripe_subscription_id: typeof sub === 'string' ? sub : sub.id, email: String(o.customer_email || '').toLowerCase() || null, montant_centimes: o.amount_paid, paye_at: new Date((o.status_transitions?.paid_at || o.created || Math.floor(now().getTime() / 1000)) * 1000).toISOString() }) });
      if (!e.ok) throw new Error('encaissement_non_enregistre');
      // Renouvellement encaissé : Lamia est prévenue (le premier paiement l'est déjà par « Nouvel abonnement »).
      if (o.billing_reason === 'subscription_cycle') await alerte(`Encaissement · ${euros(o.amount_paid)}`, [`Renouvellement d’abonnement${o.customer_email ? ` · ${String(o.customer_email).toLowerCase()}` : ''}`], { env, fetcher }, true);
    }
    const subId = typeof sub === 'string' ? sub : sub.id;
    // Renouvellement refusé (Lamia, 28 déc. 2026) : pas de relance. L'abonnement s'arrête tout de suite, avec ses avantages ;
    // Stripe ne retente plus la carte. Le premier paiement raté d'une souscription reste géré par le paiement lui-même.
    if (event.type === 'invoice.payment_failed' && o.billing_reason !== 'subscription_create') {
      if (env.STRIPE_SECRET_KEY) {
        const r = await fetcher(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(subId)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}` } }).catch(() => null);
        // Déjà résilié chez Stripe : rien de plus à faire. Autre échec : Stripe renverra la notification.
        if (!r?.ok && r?.status !== 404) throw new Error('resiliation_impossible');
      }
      await patch(`stripe_subscription_id=eq.${encodeURIComponent(subId)}`, { statut: 'resilie', resiliation_prevue: false });
      return { status: 'resilie' };
    }
    await patch(`stripe_subscription_id=eq.${encodeURIComponent(subId)}`, { statut: event.type === 'invoice.paid' ? 'actif' : 'impaye', ...(fin ? { fin_periode: new Date(fin * 1000).toISOString() } : {}) });
    return { status: 'updated' };
  }
  return { status: 'ignored' };
}

// argent : true quand de l'argent arrive (seul cas où Lamia reçoit aussi un email).
async function alerte(titre, lignes, { env, fetcher }, argent = false) {
  try { await Promise.race([alerterLamia({ titre, lignes, lien: '/confidences-lamia/#annonces', tag: 'abonnement', argent }, { env, fetcher }), new Promise((r) => setTimeout(r, 7000))]); } catch { /* l'alerte ne bloque jamais */ }
}

/** Pour l'espace de Lamia : abonnés et achats à l'unité. */
export async function abonnesPourLamia({ env = process.env, fetcher = fetch } = {}) {
  const [abonnes, unites] = await Promise.all([
    lire(env, fetcher, 'abonnements?select=email,nom,formule,periode,statut,fin_periode,resiliation_prevue,created_at&order=created_at.desc&limit=300').catch(() => []),
    lire(env, fetcher, 'achats_unite?select=id,email,nom,type,quantite,utilisees,created_at&order=created_at.desc&limit=300').catch(() => []),
  ]);
  // Le numéro de profil de chacun, pour ouvrir sa fiche depuis la liste (8 déc. 2026).
  const mails = [...new Set([...abonnes, ...unites].map((x) => String(x.email || '').toLowerCase()).filter((m) => m && !/[",()]/.test(m)))];
  const refs = new Map();
  for (let i = 0; i < mails.length; i += 80) {
    const lot = mails.slice(i, i + 80).map((m) => `"${m}"`).join(',');
    const rows = await lire(env, fetcher, `annonces?email=in.(${encodeURIComponent(lot)})&select=email,ref&order=ref.asc`).catch(() => []);
    for (const r of rows) { const k = String(r.email).toLowerCase(); if (!refs.has(k)) refs.set(k, r.ref); }
  }
  const avecRef = (x) => ({ ...x, ref: refs.get(String(x.email || '').toLowerCase()) || null });
  return { abonnes: abonnes.map(avecRef), unites: unites.map(avecRef) };
}
/** Lamia décompte une mise en relation ou une place de speed dating achetée à l'unité. */
export async function utiliserUnite(id, { env = process.env, fetcher = fetch } = {}) {
  viderEtatAbonnement();
  const [u] = await lire(env, fetcher, `achats_unite?id=eq.${encodeURIComponent(id)}&select=quantite,utilisees`);
  if (!u || u.utilisees >= u.quantite) return false;
  const r = await db(env, fetcher, `achats_unite?id=eq.${encodeURIComponent(id)}&utilisees=eq.${u.utilisees}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ utilisees: u.utilisees + 1 }) });
  return r.ok;
}
