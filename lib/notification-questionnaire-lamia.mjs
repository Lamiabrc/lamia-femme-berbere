import { createHash, randomUUID } from 'node:crypto';
import { json, isAdmin } from './event-tickets.mjs';
import { envoyerPush } from './webpush.mjs';
import { etatAccompagnement, filtreMatching, QUESTIONNAIRE_VERSION } from './accompagnement-lamia.mjs';
import { choisirConversationAccompagnement } from './accompagnement-conversation.mjs';

export const MESSAGE_QUESTIONNAIRE_LAMIA = `Ta demande à Lamia est conservée. Le parcours évolue pour mieux comprendre ta recherche : tu peux compléter puis valider trois réponses sur tes besoins et tes attentes, les critères importants pour toi et pourquoi tu préfères l’aide de Lamia à une recherche seule dans le swipe.

Une quatrième réponse sur ton contexte et les difficultés rencontrées dans tes rencontres est facultative. Tu peux la laisser vide. Tes réponses restent privées : elles servent à Lamia pour comprendre tes attentes et préparer vos échanges.

Compléter ce questionnaire ne crée aucun achat et ne te demande pas de reprendre un abonnement. Ta demande et son suivi actuels sont conservés. Ton profil reste pris en compte par le matching automatique lorsqu’il est publié, disponible et éligible, même pendant l’attente gratuite.

Lamia passe les profils disponibles en revue pendant ses lives ou selon ses disponibilités. Cet accompagnement ne prévoit pas de rendez-vous individuel, de délai ou de nombre de propositions promis. Aucun match, aucune rencontre ni aucun résultat amoureux n’est garanti. Tu gardes le choix d’accepter ou de refuser chaque proposition.

Compléter mon questionnaire : https://lamia-femme-berbere.com/profils-par-lamia/#ma-demande`;
export const CAMPAGNE_QUESTIONNAIRE_LAMIA = Object.freeze({
  id: 'questionnaire-lamia-2026-12-v1', titre: 'Ta demande à Lamia évolue',
  texte: 'Ta demande est conservée. Complète trois réponses privées pour préciser tes attentes, tes critères et pourquoi tu souhaites l’aide de Lamia. Aucun achat demandé.',
  lien: '/profils-par-lamia/#ma-demande',
});
export const ACTIONS_NOTIFICATION_QUESTIONNAIRE = new Set(['lamia_questionnaire_apercu', 'lamia_questionnaire_notifier']);
const TABLE = 'notification_parcours_campagnes', JOURNAL = 'notification_parcours_envois';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHAMPS = 'id,ref,user_id,email,birth_date,status,pause_at,bloque_at,test,moderateur_at,submitted_at,matching';
const QUESTIONS = ['besoins', 'criteres', 'pourquoi_lamia', 'contexte'];
const hash = v => createHash('sha256').update(v).digest('hex');
const CONTENU = hash(MESSAGE_QUESTIONNAIRE_LAMIA);
const erreur = code => Object.assign(new Error(code), { code });
const mail = v => String(v || '').trim().toLowerCase();
const objet = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
const valeur = a => objet(a?.matching?.accompagnement_lamia);
const date = v => typeof v === 'string' && Number.isFinite(Date.parse(v));
const maintenant = ctx => ctx.now();
const ajouter = (comptes, cle) => { comptes[cle] = (comptes[cle] || 0) + 1; };
async function parallele(liste, fn, largeur = 6) {
  const out = new Array(liste.length); let prochain = 0;
  await Promise.all(Array.from({ length: Math.min(largeur, liste.length) }, async () => {
    while (prochain < liste.length) { const i = prochain++; out[i] = await fn(liste[i], i); }
  }));
  return out;
}

export function idMessageQuestionnaire(userId, threadId) {
  const h = hash(JSON.stringify([CAMPAGNE_QUESTIONNAIRE_LAMIA.id, userId, threadId]));
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
function majeur(a, t) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.birth_date || '') || !date(a.birth_date) || new Date(a.birth_date).toISOString().slice(0, 10) !== a.birth_date) return false;
  const an = t.getUTCFullYear() - 18, mois = t.getUTCMonth();
  const jour = Math.min(t.getUTCDate(), new Date(Date.UTC(an, mois + 1, 0)).getUTCDate());
  return a.birth_date <= new Date(Date.UTC(an, mois, jour)).toISOString().slice(0, 10);
}
export function motifProfilQuestionnaire(a, t = new Date()) {
  if (!UUID.test(a?.id || '') || !UUID.test(a?.user_id || '')) return 'compte_absent';
  if (!etatAccompagnement(a.matching).actif) return 'demande_retiree';
  if (!['a_verifier', 'publiee'].includes(a.status)) return 'statut_profil';
  if (a.test !== false) return 'compte_test';
  if (a.bloque_at || a.pause_at) return 'profil_indisponible';
  if (!majeur(a, t)) return 'majorite_non_confirmee';
  if (!['a_voir', 'en_cours'].includes(etatAccompagnement(a.matching).statut)) return 'demande_deja_traitee';
  if (valeur(a).decision === 'refuse') return 'accompagnement_refuse';
  if (a.moderateur_at) return 'administration_moderation';
  return null;
}
function motifCompte(a, u, t) {
  if (!u || u.id !== a.user_id || u.deleted_at || u.is_anonymous || !mail(u.email) || !(u.email_confirmed_at || u.confirmed_at)) return 'compte_indisponible';
  if (u.banned_until && (!date(u.banned_until) || Date.parse(u.banned_until) > t.getTime())) return 'compte_indisponible';
  if (u.app_metadata?.test === true || u.app_metadata?.role === 'test') return 'compte_test';
  if (['admin', 'moderateur', 'moderator'].includes(String(u.app_metadata?.role || '').toLowerCase())) return 'administration_moderation';
  if (mail(a.email) !== mail(u.email)) return 'identite_profil_incoherente';
  return null;
}
function questionnairePropre(q) {
  if (!q || typeof q !== 'object' || Array.isArray(q) || q.version !== QUESTIONNAIRE_VERSION || Object.keys(q).some(k => k !== 'version' && !QUESTIONS.includes(k))) return null;
  if (QUESTIONS.some(k => q[k] !== undefined && (typeof q[k] !== 'string' || q[k].length > 2000))) return null;
  return q;
}
async function lignes(ctx, path) {
  const r = await ctx.read(path);
  if (!Array.isArray(r)) throw erreur('lecture_indisponible');
  return r;
}
async function tout(ctx, path) {
  const rows = [];
  for (let offset = 0; offset < 100000; offset += 250) {
    const r = await lignes(ctx, `${path}&limit=250&offset=${offset}`);
    rows.push(...r); if (r.length < 250) return rows;
  }
  throw erreur('audience_trop_grande');
}
async function compte(ctx, id) {
  const r = await ctx.call(`/auth/v1/admin/users/${id}`);
  if (r?.status === 404) return null;
  if (!r?.ok) throw erreur('identites_indisponibles');
  const u = await r.json();
  if (u?.id !== id) throw erreur('identites_indisponibles');
  return u;
}
async function questionnaireValide(ctx, a) {
  const v = valeur(a); let q;
  if (v.questionnaire_id != null) {
    if (!UUID.test(String(v.questionnaire_id))) throw erreur('questionnaire_indisponible');
    const rows = await lignes(ctx, `/rest/v1/confidence_questionnaires?id=eq.${v.questionnaire_id}&owner_user_id=eq.${a.user_id}&select=id,owner_user_id,reponses`);
    if (rows.length !== 1 || rows[0].id !== v.questionnaire_id || rows[0].owner_user_id !== a.user_id || !(q = questionnairePropre(rows[0].reponses))) throw erreur('questionnaire_indisponible');
  } else q = questionnairePropre(v.questionnaire);
  return Boolean(q && QUESTIONS.slice(0, 3).every(k => typeof q[k] === 'string' && q[k].trim()) && date(v.questionnaire_valide_at) && (!v.questionnaire_id || v.questionnaire_valide_id === v.questionnaire_id));
}
async function estEnCouple(ctx, id) {
  const siens = await tout(ctx, `/rest/v1/couple_membres?user_id=eq.${id}&select=couple_id,couples!inner(id)&order=couple_id`);
  const ids = [...new Set(siens.filter(m => UUID.test(m.couple_id || '') && m.couples?.id === m.couple_id).map(m => m.couple_id))];
  if (!ids.length) return false;
  const membres = await tout(ctx, `/rest/v1/couple_membres?couple_id=in.(${ids.join(',')})&select=couple_id,user_id,couples!inner(id)&order=couple_id,user_id`);
  return ids.some(c => new Set(membres.filter(m => m.couple_id === c && m.couples?.id === c && UUID.test(m.user_id || '')).map(m => m.user_id)).size === 2);
}
async function admissible(ctx, a, attente = null) {
  let motif = motifProfilQuestionnaire(a, maintenant(ctx));
  if (motif) return { motif };
  if (attente && (a.user_id !== attente.user_id || a.id !== attente.annonce_id || etatAccompagnement(a.matching).demande_at !== attente.demande_at)) return { motif: 'demande_remplacee' };
  const u = await compte(ctx, a.user_id);
  motif = motifCompte(a, u, maintenant(ctx));
  if (motif) return { motif };
  if (await questionnaireValide(ctx, a)) return { motif: 'questionnaire_deja_valide' };
  if (await estEnCouple(ctx, u.id)) return { motif: 'couple_connu' };
  return { a, user: u };
}
const abonnee = s => UUID.test(s?.id || '') && s.pour === 'membre' && /^https:\/\//.test(s.endpoint || '') && !!s.p256dh && !!s.auth && s.prefs?.actu !== false && s.prefs?.actu !== 'false';
async function abonnements(ctx, id) { return tout(ctx, `/rest/v1/push_subscriptions?user_id=eq.${id}&pour=eq.membre&select=id,user_id,pour,endpoint,p256dh,auth,prefs&order=id`); }
async function audience(ctx) {
  const annonces = await tout(ctx, `/rest/v1/annonces?matching->accompagnement_lamia->>actif=eq.true&select=${CHAMPS}&order=id`);
  const retenus = [], exclus = {}, vus = new Set();
  const ids = [];
  for (const a of annonces) {
    if (!UUID.test(a.user_id || '')) { ajouter(exclus, 'compte_absent'); continue; }
    if (vus.has(a.user_id)) { ajouter(exclus, 'doublon_compte'); continue; }
    vus.add(a.user_id); ids.push(a.user_id);
  }
  const candidates = await parallele(ids, async userId => {
    const a = await profilCourant(ctx, userId);
    return { a, cible: a ? await admissible(ctx, a) : { motif: 'profil_courant_absent' } };
  });
  for (const { a, cible } of candidates) {
    if (cible.motif) { ajouter(exclus, cible.motif); continue; }
    const subs = await abonnements(ctx, a.user_id);
    for (const s of subs) if (!abonnee(s)) ajouter(exclus, s.prefs?.actu === false || s.prefs?.actu === 'false' ? 'actus_refusees_appareil' : 'abonnement_push_incomplet');
    retenus.push({ user_id: a.user_id, annonce_id: a.id, demande_at: etatAccompagnement(a.matching).demande_at, subscription_ids: [...new Set(subs.filter(s => s.user_id === a.user_id && abonnee(s)).map(s => s.id))], contenu_sha256: CONTENU });
  }
  return { retenus, exclus, comptes: retenus.length, appareils: retenus.reduce((n, c) => n + c.subscription_ids.length, 0), comptes_push: retenus.filter(c => c.subscription_ids.length).length, sans_push: retenus.filter(c => !c.subscription_ids.length).length };
}
function audiencePublique(a) { const { retenus, ...r } = a; return r; }
async function lireCampagne(ctx) {
  const rows = await lignes(ctx, `/rest/v1/${TABLE}?id=eq.${CAMPAGNE_QUESTIONNAIRE_LAMIA.id}&select=*`);
  if (rows.length > 1) throw erreur('campagne_incompatible');
  const c = rows[0];
  if (!c) return null;
  const ids = new Set();
  if (['id', 'titre', 'texte', 'lien'].some(k => c[k] !== CAMPAGNE_QUESTIONNAIRE_LAMIA[k]) || !Array.isArray(c.audience) || c.audience.some(e => !UUID.test(e.user_id || '') || !UUID.test(e.annonce_id || '') || ids.has(e.user_id) || !ids.add(e.user_id) || (e.demande_at !== null && !date(e.demande_at)) || e.contenu_sha256 !== CONTENU || !Array.isArray(e.subscription_ids) || new Set(e.subscription_ids).size !== e.subscription_ids.length || e.subscription_ids.some(id => !UUID.test(id)))) throw erreur('campagne_incompatible');
  return c;
}
async function journal(ctx) { return tout(ctx, `/rest/v1/${JOURNAL}?campagne_id=eq.${CAMPAGNE_QUESTIONNAIRE_LAMIA.id}&select=subscription_id,user_id,etat,tentatives,execution_id&order=subscription_id`); }
async function profil(ctx, cible) {
  const a = await profilCourant(ctx, cible.user_id);
  return a?.id === cible.annonce_id ? a : null;
}
async function profilCourant(ctx, userId) {
  const rows = await lignes(ctx, `/rest/v1/annonces?user_id=eq.${userId}&status=in.(a_verifier,publiee,refusee)&select=${CHAMPS}&order=submitted_at.desc&limit=1`);
  if (rows.length > 1) throw erreur('lecture_indisponible');
  return rows[0] || null;
}
const proprietaire = (t, u) => t?.owner_user_id === u.id && t.email === mail(u.email) && t.channel === 'conversation';
async function fil(ctx, id) {
  if (!UUID.test(id || '')) return null;
  const rows = await lignes(ctx, `/rest/v1/confidence_threads?id=eq.${id}&select=id,owner_user_id,email,channel,last_message_at,unread_visitor`);
  if (rows.length > 1) throw erreur('conversation_indisponible');
  return rows[0] || null;
}
async function lireMessage(ctx, userId, threadId) {
  const rows = await lignes(ctx, `/rest/v1/confidence_messages?id=eq.${idMessageQuestionnaire(userId, threadId)}&select=id,thread_id,author,body,ready,created_at`);
  if (rows.length > 1) throw erreur('message_indisponible');
  const m = rows[0];
  if (m && (m.thread_id !== threadId || m.author !== 'lamia' || m.body !== MESSAGE_QUESTIONNAIRE_LAMIA || typeof m.ready !== 'boolean' || !date(m.created_at))) throw erreur('campagne_incompatible');
  return m || null;
}
async function etatCible(ctx, cible, index, configure) {
  const a = await profil(ctx, cible);
  let m = null;
  if (a?.user_id === cible.user_id && UUID.test(valeur(a).conversation_id || '')) {
    const t = await fil(ctx, valeur(a).conversation_id);
    // Un message de campagne ne peut être reconnu sur un fil d'un autre compte.
    if (t && (t.owner_user_id != null && t.owner_user_id !== cible.user_id || t.channel !== 'conversation' || t.email !== mail(a.email))) throw erreur('proprietaire_conversation');
    // Un ancien fil déjà ancré au profil courant peut être revendiqué à l'envoi.
    // La prévisualisation ne le modifie pas et ne reconnaît aucun message avant
    // confirmation de son propriétaire.
    if (t?.owner_user_id === cible.user_id) m = await lireMessage(ctx, cible.user_id, t.id);
  }
  const courant = a ? await admissible(ctx, a, cible) : { motif: 'demande_retiree' };
  const inapp = m?.ready === true ? 'envoyes' : courant.motif ? 'ignores' : m ? 'incertains' : 'a_traiter';
  const subs = courant.motif ? [] : await abonnements(ctx, cible.user_id);
  const valides = new Map(subs.filter(s => s.user_id === cible.user_id && abonnee(s)).map(s => [s.id, s]));
  const push = cible.subscription_ids.map(id => {
    const j = index.get(id);
    if (j && j.user_id !== cible.user_id) throw erreur('journal_indisponible');
    return { id, etat: j?.etat || (courant.motif || !valides.has(id) || inapp === 'incertains' ? 'ignoree' : 'a_traiter'), s: valides.get(id) };
  });
  return { cible, a, courant, inapp, push, automatique: inapp === 'a_traiter' || (configure && inapp === 'envoyes' && push.some(p => p.etat === 'a_traiter')) };
}
async function bilan(ctx, campagne, configure) {
  const rows = await journal(ctx), index = new Map(rows.map(j => [j.subscription_id, j]));
  const etats = [];
  const inapp = { envoyes: 0, incertains: 0, ignores: 0, a_traiter: 0 };
  const push = { total: 0, acceptee: 0, echec: 0, expiree: 0, ignoree: 0, en_cours: 0, incertaine: 0, a_traiter: 0 };
  const calcules = await parallele(campagne?.audience || [], cible => etatCible(ctx, cible, index, configure));
  for (const e of calcules) {
    etats.push(e); inapp[e.inapp]++;
    for (const p of e.push) { if (!Object.hasOwn(push, p.etat) || p.etat === 'total') throw erreur('journal_indisponible'); push.total++; push[p.etat]++; }
  }
  return { etats, index, public: { existe: !!campagne, total: campagne?.audience.length || 0, inapp, push, a_traiter: etats.filter(e => e.automatique).length } };
}
function audienceDuBilan(etat) {
  const exclus = {}, admis = etat.etats.filter(e => { if (e.courant.motif) { ajouter(exclus, e.courant.motif); return false; } return true; });
  return { comptes: admis.length, appareils: admis.reduce((n, e) => n + e.push.filter(p => p.s).length, 0), comptes_push: admis.filter(e => e.push.some(p => p.s)).length, sans_push: admis.filter(e => !e.push.some(p => p.s)).length, exclus };
}
async function cles(ctx) {
  const rows = await lignes(ctx, '/rest/v1/platform_settings?key=eq.vapid&select=value');
  const k = rows[0]?.value; return k?.publicKey && k?.privateJwk ? k : null;
}
async function ancrerFil(ctx, cible, courant) {
  let { a, user } = courant;
  const actuel = await profil(ctx, cible);
  if (!actuel || motifProfilQuestionnaire(actuel, maintenant(ctx)) || JSON.stringify(actuel.matching) !== JSON.stringify(a.matching)) return null;
  const id = await choisirConversationAccompagnement({ user, preferree: valeur(a).conversation_id, autoriserAncien: a.user_id === user.id && UUID.test(valeur(a).conversation_id || ''), read: ctx.read, call: ctx.call });
  const matching = { ...objet(a.matching), accompagnement_lamia: { ...valeur(a), conversation_id: id } };
  const r = await ctx.call(`/rest/v1/annonces?id=eq.${a.id}&user_id=eq.${user.id}&status=in.(a_verifier,publiee)&pause_at=is.null&bloque_at=is.null&test=eq.false&${filtreMatching(a.matching)}&select=id,user_id,matching`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ matching }) });
  if (!r?.ok) throw erreur('ancrage_indisponible');
  const rows = await r.json();
  if (!Array.isArray(rows) || rows.length > 1) throw erreur('ancrage_indisponible');
  if (!rows.length) return null;
  if (rows[0].id !== a.id || rows[0].user_id !== user.id || rows[0].matching?.accompagnement_lamia?.conversation_id !== id) throw erreur('ancrage_indisponible');
  a = await profil(ctx, cible);
  courant = a ? await admissible(ctx, a, cible) : { motif: 'demande_retiree' };
  if (courant.motif || valeur(a).conversation_id !== id) return null;
  let t = await fil(ctx, id);
  if (t && !proprietaire(t, user)) throw erreur('proprietaire_conversation');
  if (!t) {
    const iso = maintenant(ctx).toISOString();
    const insertion = await ctx.call('/rest/v1/confidence_threads?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify({ id, owner_user_id: user.id, email: mail(user.email), name: String(user.user_metadata?.first_name || 'Membre TAYRI').slice(0, 80), channel: 'conversation', status: 'en_cours', unread_visitor: 0, created_at: iso, last_message_at: iso }) });
    if (!insertion?.ok) throw erreur('conversation_indisponible');
    t = await fil(ctx, id);
  }
  if (!t || !proprietaire(t, user)) throw erreur('proprietaire_conversation');
  return { thread: t, user };
}
async function messagePrive(ctx, cible) {
  const a = await profil(ctx, cible), courant = a ? await admissible(ctx, a, cible) : { motif: 'demande_retiree' };
  if (courant.motif) return;
  const ancre = await ancrerFil(ctx, cible, courant);
  if (!ancre) return;
  let { thread, user } = ancre;
  const id = idMessageQuestionnaire(user.id, thread.id);
  const ancien = await lireMessage(ctx, user.id, thread.id);
  if (ancien) return; // prêt = confirmé ; brouillon réservé = résultat à vérifier, jamais réincrémenté.
  const avant = await profil(ctx, cible);
  if (!avant || (await admissible(ctx, avant, cible)).motif || valeur(avant).conversation_id !== thread.id) return;
  thread = await fil(ctx, thread.id);
  if (!thread || !proprietaire(thread, user) || !Number.isSafeInteger(thread.unread_visitor) || thread.unread_visitor < 0 || !date(thread.last_message_at)) throw erreur('conversation_indisponible');
  const dernier = await profil(ctx, cible);
  if (!dernier || motifProfilQuestionnaire(dernier, maintenant(ctx)) || JSON.stringify(dernier.matching) !== JSON.stringify(avant.matching)) return;
  const iso = new Date(Math.max(maintenant(ctx).getTime(), Date.parse(thread.last_message_at) + 1)).toISOString();
  const ins = await ctx.call('/rest/v1/confidence_messages?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify({ id, thread_id: thread.id, author: 'lamia', body: MESSAGE_QUESTIONNAIRE_LAMIA, ready: false, created_at: iso }) });
  if (!ins?.ok) throw erreur('message_indisponible');
  const inserted = await ins.json();
  if (!Array.isArray(inserted) || inserted.length > 1) throw erreur('message_indisponible');
  if (!inserted.length) { await lireMessage(ctx, user.id, thread.id); return; }
  if (inserted[0].id !== id) throw erreur('message_indisponible');
  const revalide = await profil(ctx, cible);
  if (!revalide || (await admissible(ctx, revalide, cible)).motif || valeur(revalide).conversation_id !== thread.id) return;
  const maj = await ctx.call(`/rest/v1/confidence_threads?id=eq.${thread.id}&owner_user_id=eq.${user.id}&email=eq.${encodeURIComponent(mail(user.email))}&channel=eq.conversation&unread_visitor=eq.${thread.unread_visitor}&last_message_at=eq.${encodeURIComponent(thread.last_message_at)}&select=id,unread_visitor,last_message_at`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ unread_visitor: thread.unread_visitor + 1, last_message_at: iso }) });
  if (!maj?.ok) throw erreur('compteur_non_confirme');
  const confirme = await maj.json();
  if (!Array.isArray(confirme) || confirme.length !== 1 || confirme[0].id !== thread.id || confirme[0].unread_visitor !== thread.unread_visitor + 1 || !date(confirme[0].last_message_at) || !date(iso) || Date.parse(confirme[0].last_message_at) !== Date.parse(iso)) throw erreur('compteur_non_confirme');
  const publication = await ctx.call(`/rest/v1/confidence_messages?id=eq.${id}&thread_id=eq.${thread.id}&author=eq.lamia&ready=eq.false&select=id`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ ready: true }) });
  if (!publication?.ok) throw erreur('publication_non_confirmee');
  const message = await lireMessage(ctx, user.id, thread.id);
  if (!message?.ready) throw erreur('publication_non_confirmee');
}
async function reserverPush(ctx, cible, sid, ancien) {
  const ligne = { campagne_id: CAMPAGNE_QUESTIONNAIRE_LAMIA.id, subscription_id: sid, user_id: cible.user_id, etat: 'en_cours', tentatives: (ancien?.tentatives || 0) + 1, execution_id: randomUUID(), commence_at: maintenant(ctx).toISOString(), termine_at: null, statut_http: null, motif: null };
  const path = ancien ? `/rest/v1/${JOURNAL}?campagne_id=eq.${ligne.campagne_id}&subscription_id=eq.${sid}&etat=eq.echec&tentatives=eq.${ancien.tentatives}&select=*` : `/rest/v1/${JOURNAL}?on_conflict=campagne_id,subscription_id`;
  const r = await ctx.call(path, { method: ancien ? 'PATCH' : 'POST', headers: { Prefer: ancien ? 'return=representation' : 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify(ligne) });
  if (!r?.ok) throw erreur('journal_indisponible');
  const rows = await r.json();
  if (!Array.isArray(rows) || rows.length > 1 || rows.length && rows[0].execution_id !== ligne.execution_id) throw erreur('journal_indisponible');
  return rows.length ? ligne : null;
}
async function finirPush(ctx, ligne, etat, statut = null, motif = null) {
  const r = await ctx.call(`/rest/v1/${JOURNAL}?campagne_id=eq.${ligne.campagne_id}&subscription_id=eq.${ligne.subscription_id}&etat=eq.en_cours&execution_id=eq.${ligne.execution_id}&select=subscription_id,etat`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ etat, termine_at: maintenant(ctx).toISOString(), statut_http: statut, motif }) });
  if (!r?.ok) throw erreur('journal_indisponible');
  const rows = await r.json();
  if (!Array.isArray(rows) || rows.length !== 1 || rows[0].etat !== etat) throw erreur('journal_indisponible');
}
async function pushCompte(ctx, e, keys, reessayer) {
  for (const p of e.push.filter(p => reessayer ? p.etat === 'echec' : p.etat === 'a_traiter')) {
    const ancien = e.index?.get(p.id);
    const ligne = await reserverPush(ctx, e.cible, p.id, ancien);
    if (!ligne) continue;
    const a = await profil(ctx, e.cible), courant = a ? await admissible(ctx, a, e.cible) : { motif: 'demande_retiree' };
    const subs = courant.motif ? [] : await abonnements(ctx, e.cible.user_id);
    const s = subs.find(s => s.id === p.id && s.user_id === e.cible.user_id && abonnee(s));
    if (!s) { await finirPush(ctx, ligne, 'ignoree', null, 'plus_eligible'); continue; }
    const dernier = await profil(ctx, e.cible);
    if (!dernier || motifProfilQuestionnaire(dernier, maintenant(ctx)) || JSON.stringify(dernier.matching) !== JSON.stringify(a.matching)) { await finirPush(ctx, ligne, 'ignoree', null, 'demande_modifiee'); continue; }
    let r;
    try { r = await ctx.push({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, { title: CAMPAGNE_QUESTIONNAIRE_LAMIA.titre, body: CAMPAGNE_QUESTIONNAIRE_LAMIA.texte, url: CAMPAGNE_QUESTIONNAIRE_LAMIA.lien, tag: CAMPAGNE_QUESTIONNAIRE_LAMIA.id, icon: '/images/marque/notif-lfb-2.png' }, keys, { fetcher: ctx.fetcher }); }
    catch { await finirPush(ctx, ligne, 'incertaine', null, 'reponse_reseau_inconnue'); continue; }
    const status = Number.isInteger(r?.status) && r.status >= 100 && r.status <= 599 ? r.status : null;
    await finirPush(ctx, ligne, r?.ok === true ? 'acceptee' : r?.gone ? 'expiree' : status ? 'echec' : 'incertaine', status);
  }
}

export async function actionNotificationQuestionnaire(action, b, ctx) {
  if (!ctx.admin || !isAdmin(ctx.user)) return json({ error: 'forbidden' }, 403);
  ctx = { now: () => new Date(), fetcher: fetch, push: envoyerPush, ...ctx };
  try {
    if (!ACTIONS_NOTIFICATION_QUESTIONNAIRE.has(action)) return json({ error: 'bad_request' }, 400);
    const apercu = action === 'lamia_questionnaire_apercu';
    if (!apercu && (b.confirmer !== CAMPAGNE_QUESTIONNAIRE_LAMIA.id || b.reessayer !== undefined && typeof b.reessayer !== 'boolean')) return json({ error: 'bad_request' }, 400);
    let campagne = await lireCampagne(ctx);
    const a = campagne ? null : await audience(ctx), keys = await cles(ctx);
    if (!apercu && !campagne && a.comptes) {
      const r = await ctx.call(`/rest/v1/${TABLE}?on_conflict=id`, { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify({ ...CAMPAGNE_QUESTIONNAIRE_LAMIA, cree_par: ctx.user.id, audience: a.retenus, created_at: maintenant(ctx).toISOString() }) });
      if (!r?.ok) throw erreur('journal_indisponible');
      campagne = await lireCampagne(ctx); if (!campagne) throw erreur('journal_indisponible');
    }
    let etat = await bilan(ctx, campagne, !!keys), lot = 0;
    if (!apercu && campagne) {
      if (b.reessayer && !keys) return json({ error: 'push_non_configure' }, 503);
      const cibles = etat.etats.filter(e => b.reessayer ? e.inapp === 'envoyes' && !e.courant.motif && e.push.some(p => p.etat === 'echec') : e.automatique).slice(0, 4);
      await parallele(cibles, async e => {
        lot++;
        try { if (!b.reessayer && e.inapp === 'a_traiter') await messagePrive(ctx, e.cible); }
        catch (err) { if (!['compteur_non_confirme', 'publication_non_confirmee', 'message_indisponible'].includes(err?.code)) throw err; }
        const frais = await etatCible(ctx, e.cible, etat.index, !!keys);
        if (keys && frais.inapp === 'envoyes' && !frais.courant.motif) await pushCompte(ctx, { ...frais, index: etat.index }, keys, b.reessayer === true);
      }, 4);
      etat = await bilan(ctx, campagne, !!keys);
    }
    return json({ ok: true, notification: { ...CAMPAGNE_QUESTIONNAIRE_LAMIA, message_prive: MESSAGE_QUESTIONNAIRE_LAMIA }, audience: a ? audiencePublique(a) : audienceDuBilan(etat), campagne: etat.public, push_configure: !!keys, lot, apercu_at: maintenant(ctx).toISOString() });
  } catch (e) {
    const codes = ['campagne_incompatible', 'journal_indisponible', 'push_non_configure', 'identites_indisponibles', 'questionnaire_indisponible', 'proprietaire_conversation', 'audience_trop_grande', 'ancrage_indisponible'];
    return json({ error: codes.includes(e?.code) ? e.code : 'notification_indisponible' }, 503);
  }
}
