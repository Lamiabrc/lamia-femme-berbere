// Annonces de rencontre déposées par la communauté (Patio, Confidences).
// Les annonces ne sont JAMAIS publiées : elles arrivent chez Lamia, qui les vérifie et les passe dans son outil
// de matching. La personne reçoit seulement le nombre de profils compatibles, sans savoir lesquels.
// La photo de la pièce d'identité (numéro caché par la main) ne sert qu'à la vérification :
// elle n'est jamais montrée sur le site et elle est supprimée dès que Lamia publie ou refuse l'annonce.
// Passe par /api/confidences (actions « annonce_* ») pour rester dans la limite des fonctions Vercel.

import { ageDepuisNaissance, verifierNaissance } from '../public/majorite.mjs';
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { DATABASE_URL, json, isAdmin } from './event-tickets.mjs';
import { envoyerPush, genererClesVapid } from './webpush.mjs';
import { enCacheHorodate } from './cache.mjs';
import { abonnesPourLamia, utiliserUnite, etatAbonnement, consommerMatchAchete, consommerUnite, rendreUnite } from './abonnements.mjs';
import { formule as formuleAbo, PRESTIGE_SANS_LIMITE_AVANT } from '../content/abonnements.mjs';
import { refsCachees, refsDematchees, blocageEntre, actionBlocage } from './blocages.mjs';
import { suiviDematchs, photosOk, HEURES_AU_REVOIR } from './discussions.mjs';
import { daily, ensureRoom, meetingToken } from './bal.mjs';
import { ouvrirCoupleDuo } from './couple.mjs';
import { actionModeration, ACTIONS_MODERATION, offrirSiModerateur } from './moderateurs.mjs';
import { ageEtLieuOk, dansMesCriteres, O, choixPropres, versOutil, telephoneNormal, fichePotentiel, potentiel, phrasesDifference, texteCredible, accepteParSesCriteres } from '../content/matching-options.mjs';
import { CATEGORIES_ALERTE, notifsPropres, journaliser } from './alerte-lamia.mjs';
import { adresse, accord, adresser, aDesTrous } from './adresse.mjs';
import { actionSalons } from './salons.mjs';
import { actionCoaching, rappelsCoaching } from './coaching.mjs';
import { compterMatchs, ouvrirDiscussion, fermerDiscussion, actionDiscussion, discussionsPourLamia, rappelsDiscussions, demanderOuEnEtes, relancerMuettes, lamiaEcrit } from './discussions.mjs';
import { actionFichesAdmin, PREFIXE_FICHE_SITE } from './fiches-admin.mjs';
import { profilDepuisAnnonce, profilDepuisFiche, compatiblesDe, controlesPaire, prioriserParcoursLamia, manques as manquesDe } from './matching-direct.mjs';
import { compterMatchsAffiches, etatRelation } from '../content/etat-matchs.mjs';
import { gracePhotos, correctionPhotosEnCours, avisPhotos } from '../content/moderation-photos.mjs';
import { modererPhotos, retirerPhotos, constaterRemplacement, validerPhotos, photosNonVues, suspendreEnRetard } from './moderation-photos.mjs';
import { ACTIONS_ACCOMPAGNEMENT, actionAccompagnement, etatAccompagnement, decisionAccompagnement, accompagnementAccepte, filtreMatching } from './accompagnement-lamia.mjs';
import { PHOTOS_VUES_AVANT } from './comptes.mjs';
import { creerInteretUnique } from './interets-notification.mjs';
import { lienInteret, notificationInteret } from '../content/interets-notification.mjs';
import { nettoyerBrouillon } from '../content/inscription-courte.mjs';
import { reprendreRencontres } from './pause-rencontres.mjs';
import { LIEN_MATCHS_A_RELAYER, CLE_MATCH_RELAYE, ficheSansCompteActive, demandeActiveARelayer, demandeurActif, presenterDemandeARelayer } from './matchs-a-relayer.mjs';
import { remplacerPhoto } from './remplacement-photo.mjs';
import { etatsConfirmationFiches, enregistrerReceptionPhotos } from './confirmation-photos.mjs';
import { lireApercusPublics } from './apercus-publics.mjs';

const BUCKET = 'annonces';
const SITE = 'https://lamia-femme-berbere.com';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>"]{1,64}@[^\s@<>"]{1,180}\.[a-z]{2,24}$/i;
const alertesVuesA = new Map();
function vuRecemment(id, maintenant) {
  const t = maintenant.getTime(), avant = alertesVuesA.get(id);
  if (avant && t - avant < 60000) return true;
  if (alertesVuesA.size > 2000) alertesVuesA.clear();
  alertesVuesA.set(id, t);
  return false;
}
export const TYPES_ANNONCE = {
  'image/jpeg': ['image', 12], 'image/png': ['image', 12], 'image/webp': ['image', 12], 'image/heic': ['image', 12], 'image/heif': ['image', 12],
  'video/mp4': ['video', 50], 'video/quicktime': ['video', 50], 'video/webm': ['video', 50],
  'application/pdf': ['pdf', 12],
};
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'application/pdf': 'pdf' };
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
const salutDe = (a) => adresse(a?.genre, a?.prenom);
const baseType = (t) => String(t || '').split(';')[0].trim().toLowerCase();

// Retire d'un texte public tout moyen de contact : liens, @pseudos, emails, numéros de téléphone.
// Ce que Lamia peut offrir, avec où le retrouver.
const CADEAUX = { mise_en_relation: ['une place de match en plus', '/rencontres/swipe/'], speed_dating: ['une soirée de speed dating', '/mon-espace/#speed-dating'], coaching: ['une visio de coaching', '/mon-espace/#coaching'], coaching_30: ['un coaching de 30 minutes', '/mon-espace/#coaching'], sauver_couple: ['une séance Sauver mon couple', '/mon-espace/#coaching'] };
export function sansContact(t) {
  return String(t || '')
    .replace(/https?:\/\/\S+|www\.\S+|\b[\w.-]+\.(com|fr|net|org|dz|be|ca|me|io|tv|app|link)\b\S*/gi, '…')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '…')
    .replace(/@[\w.]{2,}/g, '…')
    .replace(/(\+|00)?\d[\d\s.\-()]{7,}\d/g, '…')
    .replace(/\b(snap(chat)?|insta(gram)?|tiktok|facebook|fb|whats ?app|telegram|messenger|t[ée]l[ée]phone|num[ée]ro|appelle[sz]?-moi)\b\s*:?\s*\S*/gi, '…');
}

export const ageAu = ageDepuisNaissance;

// Médias annoncés : 1 ou 2 photos, ou 1 vidéo ; et obligatoirement la photo de la pièce d'identité.
// Lien de réseau social ramené à « réseau:pseudo » (TikTok, Instagram, Facebook) ; un @pseudo seul compte comme TikTok.
// Comparé par empreinte pour retrouver un profil ; en clair seulement dans contacts_lamia, réservé à Lamia (accord du 5 novembre 2026).
export function normLien(s) {
  const t = String(s || '').trim().toLowerCase();
  const net = (n, p) => `${n}:${String(p).replace(/\.+$/, '')}`;
  let m;
  if ((m = t.match(/tiktok\.com\/@([\w.]{2,30})/))) return net('tiktok', m[1]);
  if ((m = t.match(/instagram\.com\/([\w.]{2,30})/))) return net('instagram', m[1]);
  if ((m = t.match(/(?:facebook|fb)\.com\/(?:profile\.php\?id=)?([\w.]{2,60})/))) return net('facebook', m[1]);
  if ((m = t.match(/^@?([\w.]{2,30})$/))) return net('tiktok', m[1]);
  return '';
}
export const empreinteLien = (n) => createHash('sha256').update(`lfb-lien:${n}`).digest('hex');
// Le lien qui ouvre la bonne personne dans l'application du réseau. Un numéro passe par WhatsApp, avec le message déjà rempli.
// Relance d'une fiche du live sans compte : les matchs l'attendent, il manque son email et 2 photos (Lamia, 26 nov. 2026).
const messageFicheLive = (lien) => `Salam ! C’est Lamia. Ta fiche créée pendant le live est prête sur TAYRI, et des matchs t’attendent 💌 Pour les voir, il me manque juste ton email et 2 photos récentes de toi. Ça prend 1 minute ici : ${lien}\nSi tu es déjà en couple, dis-le-moi et je retire ta fiche. Merci pour ton soutien, pour moi et mes idées 🥰`;
export function lienContact(contact, telephone, message = '') {
  const n = normLien(contact);
  if (n) {
    const i = n.indexOf(':'), reseau = n.slice(0, i), pseudo = n.slice(i + 1);
    if (reseau === 'tiktok') return { reseau: 'TikTok', lien: `https://www.tiktok.com/@${pseudo}` };
    if (reseau === 'instagram') return { reseau: 'Instagram', lien: `https://www.instagram.com/${pseudo}/` };
    if (reseau === 'facebook') return { reseau: 'Facebook', lien: /^\d+$/.test(pseudo) ? `https://www.facebook.com/profile.php?id=${pseudo}` : `https://www.facebook.com/${pseudo}` };
  }
  const chiffres = String(telephone || '').replace(/\D/g, '');
  if (chiffres.length >= 8) return { reseau: 'WhatsApp', lien: `https://wa.me/${chiffres}?text=${encodeURIComponent(message)}` };
  return { reseau: '', lien: '' };
}
export const pseudoTikTok = (s) => (normLien(s).startsWith('tiktok:') ? normLien(s).slice(7) : '');

// Règle de Lamia : deux photos de soi. Une vidéo ne compte pas (trop facile à contourner). Sans cela, on ne swipe pas et on ne répond pas.
export const mediasSuffisants = (files) => files.filter((f) => f.kind === 'photo').length >= 2;
// Ce qu'il reste à faire pour que le profil soit complet (espace membre + bandeau rouge du swipe).
export function listeACompleter(a, medias) {
  const l = [];
  if (a.test) return l;
  if (correctionPhotosEnCours(a)) { /* La demande précise est affichée dans la rubrique Photos. */ }
  else if (a.photos_refusees_at) l.push('photos_refusees');
  else if (!gracePhotos(a) && medias && !mediasSuffisants(medias)) l.push('photos');
  if (!a.fiche_ref) {
    if (!EMAIL.test(String(a.email || '')) || /\.invalid$/.test(a.email)) l.push('email');
    if (!String(a.profil || '').trim() || !String(a.recherche || '').trim()) l.push('textes');
    if (essentielManquant(a).length) l.push('essentiel');
  }
  return l;
}

export function verifierMedias(list, { optionnel = false } = {}) {
  if (!Array.isArray(list)) return optionnel ? { files: [] } : { error: 'medias_requis' };
  const out = [];
  for (const f of list.slice(0, 4)) {
    const role = f?.role === 'identite' ? 'identite' : 'media';
    const mime = baseType(f?.type);
    const t = TYPES_ANNONCE[mime];
    if (!t) return { error: 'file_type' };
    if (role === 'media' && t[0] === 'pdf') return { error: 'file_type' };
    if (t[0] === 'video') return { error: 'file_type' };
    const size = Math.round(Number(f?.size));
    if (!(size > 0) || size > t[1] * 1024 * 1024) return { error: 'file_size' };
    out.push({ kind: role === 'identite' ? 'identite' : t[0] === 'video' ? 'video' : 'photo', mime, size });
  }
  const photos = out.filter((f) => f.kind === 'photo').length, videos = out.filter((f) => f.kind === 'video').length, ids = out.filter((f) => f.kind === 'identite').length;
  if (ids > 1) return { error: 'identite_trop' }; // facultative : elle renforce le profil
  if (videos > 1 || photos > 2 || (videos && photos)) return { error: 'medias_trop' };
  if (!mediasSuffisants(out) && !optionnel) return { error: 'medias_requis' };
  return { files: out };
}

const signe = (env, id, usage) => createHmac('sha256', `${env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY}|annonces|${usage}`).update(id).digest('base64url');
export const jetonAnnonce = (env, id, usage = 'retrait') => signe(env, id, usage);
export function jetonAnnonceValide(env, id, token, usage = 'retrait') {
  const a = Buffer.from(String(token || '')), b = Buffer.from(signe(env, id, usage));
  return a.length === b.length && timingSafeEqual(a, b);
}

// Profils de l'outil de matching publiés anonymement par Lamia (n° 5001 et plus).
const REF_OUTIL = 5001;
// Une seule rencontre à la fois avec Découverte (Lamia, 27 déc. 2026).
const UNE_SEULE_RENCONTRE = 'Avec la formule Découverte, tu ne discutes qu’avec cette personne, sauf si l’un de vous met fin au match. Pour plusieurs discussions à la fois : Passion (3) ou Prestige (6), sur lamia-femme-berbere.com/abonnement/.';
const MESSAGE_UNE_RENCONTRE = 'Une seule rencontre à la fois : avec la formule Découverte, dès que vous vous répondez, cette discussion devient votre seule rencontre en cours, sauf si l’un de vous met fin au match. Pour ouvrir plusieurs discussions en même temps : formule Passion (3 à la fois) ou Prestige (6), dans « Formules » (lamia-femme-berbere.com/abonnement/).';

export async function lireCompteAuthReel(id, { call }) {
  if (!id) return null;
  const r = await call(`/auth/v1/admin/users/${encodeURIComponent(id)}`);
  if (r?.status === 404) return null;
  if (!r?.ok) throw new Error('lecture_comptes_indisponible');
  const u = await r.json();
  if (!u || u.id !== id) throw new Error('lecture_comptes_indisponible');
  return u;
}

// Préflight des imports : les identifiants de compte ou références fournis par
// l'outil ne prouvent jamais la propriété. Seuls les liens déjà présents sur le
// serveur et un compte Auth réellement existant autorisent un upsert public.
export async function verifierFichesImportAvecCompte(rows, { read, call }) {
  const tout = async (base) => {
    const resultat = [];
    for (let offset = 0; ; offset += 500) {
      const lot = await read(`${base}&order=ref&limit=500&offset=${offset}`);
      if (!Array.isArray(lot)) throw new Error('lecture_comptes_indisponible');
      resultat.push(...lot); if (lot.length < 500) return resultat;
    }
  };
  const [fiches, annonces] = await Promise.all([
    tout('/rest/v1/profils_outil?select=ref,outil_id,user_id'),
    tout('/rest/v1/annonces?status=in.(a_verifier,publiee)&user_id=not.is.null&select=ref,fiche_ref,outil_id,user_id,status'),
  ]);
  const comptes = new Map();
  const compte = (id) => {
    if (!comptes.has(id)) comptes.set(id, lireCompteAuthReel(id, { call }));
    return comptes.get(id);
  };
  const frequences = new Map();
  for (const r of rows) frequences.set(r.outil_id, (frequences.get(r.outil_id) || 0) + 1);
  const resultats = [];
  for (let i = 0; i < rows.length; i += 10) resultats.push(...await Promise.all(rows.slice(i, i + 10).map(async (r) => {
    if (!r.outil_id || frequences.get(r.outil_id) !== 1) return { outil_id: r.outil_id || null, motif: 'identifiant_ambigu' };
    const site = /^site-annonce-(\d+)$/.exec(r.outil_id);
    const existantes = fiches.filter(f => f.outil_id === r.outil_id);
    if (existantes.length > 1) return { outil_id: r.outil_id, motif: 'identifiant_ambigu' };
    const liees = annonces.filter(a => a.user_id && ['a_verifier', 'publiee'].includes(a.status) && (site ? a.ref === Number(site[1]) : a.outil_id === r.outil_id || (existantes[0]?.ref && a.fiche_ref === existantes[0].ref)));
    const ids = [...new Set([...(site ? [] : existantes.map(f => f.user_id)), ...liees.map(a => a.user_id)].filter(Boolean))];
    const reels = (await Promise.all(ids.map(async id => await compte(id) ? id : null))).filter(Boolean);
    if (reels.length !== 1) return { outil_id: r.outil_id, motif: reels.length ? 'comptes_ambigus' : 'compte_requis' };
    const { ref, user_id, ...publique } = r;
    return { ligne: { ...publique, user_id: reels[0] } };
  })));
  return { recus: rows.length, acceptes: resultats.filter(r => r.ligne).map(r => r.ligne), ignores: resultats.filter(r => !r.ligne) };
}
// Match en direct : « refuse » seulement tant que la personne est en match ; « libre » = peut être proposée ; « pas_demande » / « accepte » pour l'information de Lamia.
const matchLiveEtat = (p) => (p.placesPleines && p.matchLiveOk === false ? 'refuse' : p.matchLiveOk === true ? 'accepte' : p.placesPleines ? 'pas_demande' : 'libre');
// Seconde chance des formules Passion et Prestige : nombre de renvois possibles après un « pas pour moi ».
// Pourquoi une demande n'a pas abouti, pour l'afficher clairement à la personne qui l'a envoyée.
// Le motif écrit par Lamia reste privé, et un blocage ne se distingue pas d'un profil parti.
// L'essentiel d'un profil (retour d'une membre, 15 nov. 2026) : religion, niveau d'études, situation et âge recherché.
// Sans eux, on ne peut pas savoir si ça colle : le profil n'est pas proposé dans le swipe tant qu'il n'est pas complété.
export function essentielManquant(a) {
  if (!a || a.fiche_ref || a.outil_id) return []; // fiches du live : Lamia les connaît déjà
  const m = a.matching || {};
  if (m.inscriptionVersion === 1) return [!(a.age_min && a.age_max) && 'âge recherché', !m.zoneGeo && 'secteur recherché'].filter(Boolean);
  if (a.matching === undefined || !Object.keys(m).length) return []; // anciens profils sans questionnaire : pas bloqués ici
  return [!String(m.religion || '').trim() && 'religion', !String(m.niveauEtudeCategorie || m.niveauEtudeDetail || '').trim() && 'études', !String(m.situation || a.situation || '').trim() && 'situation', !(a.age_min && a.age_max) && 'âge recherché'].filter(Boolean);
}
// Pour envoyer un cœur ou dire oui (Lamia, 8 déc. 2026) : un profil du site doit être complet — sa présentation,
// ce qu'il recherche, religion, études, situation et âge recherché. Les fiches du live et les comptes de test restent à part.
export function incompletPourMatcher(a) {
  if (!a || a.test || a.fiche_ref || a.outil_id) return [];
  const m = a.matching || {};
  return [
    !String(a.profil || '').trim() && 'présentation',
    !String(a.recherche || '').trim() && 'ce que tu recherches',
    !String(m.religion || '').trim() && 'religion',
    !String(m.niveauEtudeCategorie || m.niveauEtudeDetail || '').trim() && 'études',
    !String(m.situation || a.situation || '').trim() && 'situation',
    !(a.age_min && a.age_max) && 'âge recherché',
    m.inscriptionVersion === 1 && !m.origineTags?.length && 'origine',
  ].filter(Boolean);
}
export function finDemande(i) {
  if (i.statut !== 'pas_compatible') return null;
  if (i.annule_motif === 'demandeur') return 'moi';
  if (i.avis_ok_demandeur === false) return 'moi';
  if (i.reponse === 'non' || i.avis_ok_cible === false) return 'autre';
  return i.annule_motif ? 'lamia' : 'indispo';
}
const interetAnnulable = (i) => i.statut === 'a_traiter' && !i.reciproque && !i.reponse;
const refusReinvitable = (i) => i.statut === 'pas_compatible' && i.reponse === 'non' && !i.reciproque && (!i.annule_motif || i.annule_motif === 'A répondu « pas pour moi »');
function interetsSansDoublons(liste, personne, discussions, maintenant) {
  const retenus = new Map();
  const rang = (i) => {
    if (i.statut === 'mis_en_relation' && !['termine', 'au_revoir'].includes(etatRelation(i, discussions, maintenant).code)) return 4;
    if (['a_traiter', 'en_reserve'].includes(i.statut) && i.reponse !== 'non') return i.reciproque || i.reponse === 'oui' ? 3 : 2;
    return 1;
  };
  const date = (i) => Math.max(0, ...[i.message_at, i.repondu_at, i.updated_at, i.created_at].map((t) => new Date(t || 0).getTime() || 0));
  for (const i of liste) {
    const cle = personne(i), ancien = retenus.get(cle);
    if (!ancien || rang(i) > rang(ancien) || (rang(i) === rang(ancien) && date(i) > date(ancien))) retenus.set(cle, i);
  }
  return [...retenus.values()].sort((a,b) => date(b)-date(a));
}
const STATUTS_DEMANDE = ['a_traiter', 'mis_en_relation', 'pas_compatible', 'dematche', 'en_reserve'];
const tableau = (v, n = 12) => (Array.isArray(v) ? v : []).map((x) => clean(x, 60)).filter(Boolean).slice(0, n);
const entier = (v, min, max) => { const n = Number.parseInt(v, 10); return n >= min && n <= max ? n : null; };

// Algérie : nombre d'amis inscrits avec son lien pour débloquer l'échange de numéros.
const PARRAINAGES_NUMERO = 2;

export async function handleAnnonces(action, b, { env, call, read, insert, patch, admin, user = null, ipHash, now, email, alerter, formuleDe = null, cron = false, abonnementDe = etatAbonnement, consommerCredit = consommerUnite, rendreCredit = rendreUnite }) {
  if (action === 'annonces_apercus') {
    try { return json(await lireApercusPublics({ read, now })); }
    catch { return json({ error: 'apercus_indisponibles' }, 503); }
  }
  if (ACTIONS_ACCOMPAGNEMENT.has(action)) return actionAccompagnement(action, b, { read, call, user, admin, now, ageAu });
  const brouillonServeur = env.INSCRIPTION_BROUILLON_SERVEUR === '1';
  async function sauverBrouillon(uid, donnees, etape) {
    const r = await call('/rest/v1/inscription_brouillons?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: uid, donnees: nettoyerBrouillon(donnees), etape: Math.min(3, Math.max(1, Number(etape) || 1)), saved_at: now().toISOString(), expires_at: new Date(now().getTime() + 7 * 86400e3).toISOString() }) }).catch(() => null);
    return Boolean(r?.ok);
  }
  if (action === 'annonce_brouillon') {
    if (!user?.id || !user?.email) return json({ error: 'login_required' }, 401);
    if (!brouillonServeur) return json({ ok: true, brouillon: null, local_seulement: true });
    if (b.donnees) return await sauverBrouillon(user.id, b.donnees, b.etape) ? json({ ok: true }) : json({ error: 'brouillon_indisponible' }, 503);
    const [d] = await read(`/rest/v1/inscription_brouillons?user_id=eq.${user.id}&expires_at=gt.${encodeURIComponent(now().toISOString())}&select=donnees,etape,saved_at&limit=1`);
    return json({ ok: true, brouillon: d ? { donnees: nettoyerBrouillon(d.donnees), etape: d.etape, saved_at: d.saved_at } : null });
  }
  if (action === 'annonce_brouillon_supprimer') {
    if (!user?.id || !user?.email) return json({ error: 'login_required' }, 401);
    if (!brouillonServeur) return json({ ok: true, local_seulement: true });
    const r = await call(`/rest/v1/inscription_brouillons?user_id=eq.${user.id}`, { method: 'DELETE' }).catch(() => null);
    return r?.ok ? json({ ok: true }) : json({ error: 'brouillon_indisponible' }, 503);
  }
  if (action === 'annonce_photos_moderer') return modererPhotos(b, { admin, user, read, call, now, prevenir: prevenirMembre });
  if (action === 'annonce_photos_valider') return validerPhotos(b, { admin, user, read, call, now });
  // Photos à valider : les membres qui ont mis de nouvelles photos depuis ton dernier « Photos OK ».
  if (action === 'annonce_photos_a_valider') {
    if (!admin || !isAdmin(user)) return json({ error: 'forbidden' }, 403);
    try {
      const recentes = await lirePhotosAdmin(`/rest/v1/annonce_files?kind=eq.photo&created_at=gt.${encodeURIComponent(PHOTOS_VUES_AVANT)}&select=annonce_id&limit=1000`);
      const ids = [...new Set(recentes.map((f) => f.annonce_id))];
      const liste = [];
      for (let i = 0; i < ids.length; i += 60) liste.push(...await lirePhotosAdmin(`/rest/v1/annonces?id=in.(${ids.slice(i, i + 60).join(',')})&test=eq.false&bloque_at=is.null&status=in.(publiee,a_verifier)&select=id,ref,prenom,genre,ville,photos_moderation,photos_refusees_at,created_at`));
      const attente = liste.filter((a) => !['avertissement', 'suspendu'].includes(a.photos_moderation?.etat)).slice(0, 40);
      if (!attente.length) return json({ ok: true, profils: [], total: 0 });
      const fichiers = await lirePhotosAdmin(`/rest/v1/annonce_files?annonce_id=in.(${attente.map((a) => a.id).join(',')})&kind=eq.photo&select=id,annonce_id,kind,storage_path,position,created_at,mime`);
      const groupes = new Map(attente.map((a) => [a.id, []]));
      for (const f of fichiers) groupes.get(f.annonce_id)?.push(f);
      const eligibles = attente.map((a) => { const files = groupes.get(a.id), vues = photosNonVues(a, files); return { a, files, vues }; }).filter(({ files, vues }) => vues.length && files.length >= 2);
      const urls = await liensLecture(eligibles.flatMap(({ files }) => files), 3600, { strict: true });
      const out = eligibles.map(({ a, files, vues }) => ({ ref: a.ref, prenom: a.prenom || null, ville: a.ville || null, genre: a.genre || null, depuis: vues.map((f) => f.created_at).sort()[0], photos: files.sort((x, y) => x.position - y.position).map((f) => ({ id: f.id, position: f.position, mime: f.mime || '', url: urls[f.storage_path] || null })).filter((f) => f.url) }));
      out.sort((x, y) => String(x.depuis).localeCompare(String(y.depuis)));
      return json({ ok: true, profils: out, total: out.length });
    } catch { return json({ error: 'photos_indisponibles' }, 503); }
  }
  // Formule de la personne connectée (Découverte si aucun abonnement actif) ; Lamia (admin) a tout, pour tester.
  // « Une place de match en plus » (5 €, Lamia 15 nov. 2026) : +1 match en cours pendant 30 jours, par achat (ou cadeau de Lamia).
  const placesCache = new Map();
  const placesEnPlus = (mail) => {
    const e = String(mail || '').toLowerCase().replace(/[%*,()]/g, '');
    if (!e) return Promise.resolve(0);
    if (!placesCache.has(e)) {
      const depuis = encodeURIComponent(new Date(now().getTime() - 30 * 86400e3).toISOString());
      placesCache.set(e, read(`/rest/v1/achats_unite?email=ilike.${encodeURIComponent(e)}&type=eq.mise_en_relation&created_at=gte.${depuis}&select=quantite`).then((l) => (Array.isArray(l) ? l : []).reduce((n, x) => n + (Number(x.quantite) || 0), 0), () => 0));
    }
    return placesCache.get(e);
  };
  const avecPlaces = async (f, mail) => { const n = await placesEnPlus(mail); return n ? { ...f, matchs: (f.matchs || 1) + n } : f; };
  // Prestige (Lamia, 15 nov. 2026) : chaque mois, sans intervention, 3 cœurs avec message et 7 jours de profil mis en avant ; Passion, 1 cœur avec message (15 nov. 2026).
  // Accordés une fois par mois, à la première visite du swipe ; notés comme cadeaux (« offert-prestige- »), jamais comme ventes.
  const avantagesDuMois = async (f) => {
    if (!user?.id || !user.email || user.app_metadata?.role === 'admin' || !(f?.coeursMois || f?.avantJours)) return;
    const mois = now().toISOString().slice(0, 7), mail = String(user.email).toLowerCase();
    if (f.id !== 'decouverte' && f.coeursMois) await insert('achats_unite', { email: mail, type: 'coeur_message', quantite: f.coeursMois, utilisees: 0, montant_centimes: 0, stripe_session_id: `offert-prestige-coeurs-${mois}-${user.id}` }).catch(() => null);
    if (f.avantJours) {
      const [x, y] = await Promise.all([read(`/rest/v1/annonces?user_id=eq.${user.id}&select=avant_jusqu_a`).catch(() => []), read(`/rest/v1/profils_outil?user_id=eq.${user.id}&select=avant_jusqu_a`).catch(() => [])]);
      const deja = [...x, ...y].map((r) => r.avant_jusqu_a).filter(Boolean).sort().pop();
      // Prestige (8 déc. 2026) : en avant tout le mois, renouvelé chaque mois tant que l'abonnement court (sans cumul).
      const fin = new Date(Math.max(deja ? new Date(deja).getTime() : 0, now().getTime() + f.avantJours * 86400e3)).toISOString();
      const ok = await insert('achats_unite', { email: mail, type: 'profil_avant', quantite: 1, utilisees: 1, montant_centimes: 0, acces_jusqu_a: fin, stripe_session_id: `offert-prestige-avant${f.avantJours}-${mois}-${user.id}` }).catch(() => null);
      if (ok) { await patch('annonces', `user_id=eq.${user.id}`, { avant_jusqu_a: fin }).catch(() => {}); await patch('profils_outil', `user_id=eq.${user.id}`, { avant_jusqu_a: fin }).catch(() => {}); }
    }
  };
  // Réclamation du 16 nov. 2026 : prendre une formule ne doit pas ouvrir d'autres matchs dans le dos du match en cours.
  // Tant que la personne est en discussion, ses places en plus attendent son accord : « oui » (son match le verra),
  // « 24h » (pas pendant le premier échange : seulement 24 h après le début de la discussion), ou « non » (elle reste avec son match).
  let choixMultiplesCache = null;
  let discussionsAffichees = null;
  const lireDiscussionsEtat = (uid) => read(`/rest/v1/discussions?or=(a_user.eq.${uid},b_user.eq.${uid})&select=id,interet_id,a_user,b_user,a_ref,b_ref,ouverte_at,ferme_at,dematch_at,close_raison,engagee_at`);
  const choixMultiples = async () => (choixMultiplesCache ??= (await read('/rest/v1/platform_settings?key=eq.matchs_multiples&select=value').catch(() => []))[0]?.value || {});
  const avecConsentement = async (f, uid) => {
    f = { ...f, capacite: f.matchs };
    if (!uid) return f;
    // Une discussion encore ouverte compte aussi pendant les 48 h d'au revoir après un dématch (Lamia, 17 nov. 2026) :
    // avant d'ouvrir un nouveau match, on demande à la personne si elle est d'accord, même avec l'offre gratuite.
    const ds = await lireDiscussionsEtat(uid).catch(() => null);
    if (uid === user?.id) discussionsAffichees = ds;
    // Une discussion silencieuse (personne ne s'est encore répondu) ne compte pas (Lamia, 4 déc. 2026).
    const ouvertes = (ds || []).filter((d) => !d.close_raison && new Date(d.ferme_at) > now() && (d.engagee_at || d.dematch_at));
    const enCours = ouvertes.filter((d) => !d.dematch_at);
    if (!ouvertes.length || (!(enCours.length < ouvertes.length) && (f?.matchs || 1) <= 1)) return f;
    const c = (await choixMultiples())[uid];
    const debut = Math.min(...ouvertes.map((d) => new Date(d.ouverte_at || 0).getTime()));
    if (c?.choix === 'oui' || (c?.choix === '24h' && now().getTime() - debut >= 86400e3)) return f;
    return { ...f, matchs: Math.min(f?.matchs || 1, Math.max(enCours.length, ouvertes.length > enCours.length ? enCours.length : 1)), places_en_attente: true, au_revoir: ouvertes.length > enCours.length, choix_multiples: c?.choix || null };
  };
  const maFormule = async () => {
    if (user?.app_metadata?.role === 'admin') return formuleAbo('prestige');
    const id = formuleDe ? await formuleDe(user.email) : (await etatAbonnement(user.email, { env }).catch(() => ({}))).abonnement?.formule;
    return avecConsentement(await avecPlaces(formuleAbo(id) || formuleAbo('decouverte'), user.email), user?.id);
  };
  // Minuit à Paris, pour les quotas du jour.
  const minuitParis = () => { const d = now(); const decal = new Date(d.toLocaleString('en-US', { timeZone: 'Europe/Paris' })) - new Date(d.toLocaleString('en-US', { timeZone: 'UTC' })); const p = new Date(d.getTime() + decal); p.setUTCHours(0, 0, 0, 0); return new Date(p.getTime() - decal).toISOString(); };
  const swipesDuJour = async (a) => { const t = encodeURIComponent(minuitParis()); const [x, y] = await Promise.all([read(`/rest/v1/annonce_interets?demandeur_id=eq.${a.id}&via=eq.swipe&created_at=gte.${t}&select=id`).catch(() => []), read(`/rest/v1/annonce_passes?demandeur_id=eq.${a.id}&created_at=gte.${t}&select=id`).catch(() => [])]); return x.length + y.length; };
  // Matchs en cours = intérêts réciproques pas encore clos (en attente de Lamia ou mis en relation).
  // Matchs qui occupent une place : seulement ceux où les deux se sont écrit (règle de Lamia, 4 déc. 2026).
  // Un cœur sans réponse, un match réciproque pas encore ouvert, une discussion silencieuse : rien de bloqué.
  const matchsEnCours = async (a) => {
    const m = await matchsEnCoursParPersonne().catch(() => null);
    if (!m) return a.en_match ? 1 : 0;
    const n = Math.max(m.deRef(a.ref), a.user_id ? m.deCompte(a.user_id) : 0);
    // « en_match » resté à vrai alors que rien n'est engagé : on le recalcule au lieu de bloquer la personne.
    if (!n && a.en_match && a.id) await recalculerEnMatch(a).catch(() => {});
    return n;
  };
  // Règle (document de règles, 17 nov. 2026) : matchs en cours en même temps selon la formule (Découverte 1, Passion 3, Prestige 10).
  const limiteMatchs = (f) => f?.matchs ?? 1; // 0 = places en attente de l'accord de la personne
  // La formule d'un profil quelconque (l'autre personne d'un match, par exemple).
  const formuleDeProfil = async (x) => {
    const mail = x?.email || (x?.user_id ? (await compteDe(x.user_id).catch(() => null))?.email : null);
    if (!mail) return formuleAbo('decouverte');
    const id = formuleDe ? await formuleDe(mail) : (await etatAbonnement(mail, { env }).catch(() => ({}))).abonnement?.formule;
    return avecConsentement(await avecPlaces(formuleAbo(id) || formuleAbo('decouverte'), mail), x?.user_id);
  };
  // Durée de discussion : 14 jours pour tous (28 nov. 2026), sauf les abonnés Prestige d'avant le 29 nov., qui gardent « sans limite ».
  const dureeDiscussion = async (x) => {
    const f = await formuleDeProfil(x);
    if (f.id !== 'prestige') return f.discussionJours ?? 14;
    const mail = x?.email || (x?.user_id ? (await compteDe(x.user_id).catch(() => null))?.email : null);
    const ab = mail ? (await etatAbonnement(mail, { env }).catch(() => ({}))).abonnement : null;
    return ab?.created_at && new Date(ab.created_at) < new Date(PRESTIGE_SANS_LIMITE_AVANT) ? null : f.discussionJours ?? 14;
  };
  // en_match veut dire « plus de place » : le profil ne peut plus matcher et sort des profils anonymes. Renvoie true si c'est le cas.
  const recalculerEnMatch = async (x) => {
    if (!x?.id) return false;
    const [p] = await read(`/rest/v1/annonces?id=eq.${x.id}&select=id,ref,email,user_id,en_match`).catch(() => []);
    if (!p) return false;
    const m = await matchsEnCoursParPersonne().catch(() => null);
    if (!m) return Boolean(p.en_match);
    const plein = Math.max(m.deRef(p.ref), p.user_id ? m.deCompte(p.user_id) : 0) >= limiteMatchs(await formuleDeProfil(p));
    if (plein !== Boolean(p.en_match)) await patch('annonces', `id=eq.${p.id}`, { en_match: plein });
    return plein;
  };
  // Profils qui m'ont choisi·e et que je n'ai pas encore traités.
  // Une même personne peut avoir une annonce et une fiche du live : ses références comptent ensemble.
  const refsDe = async (a) => {
    const fiches = a?.user_id ? await read(`/rest/v1/profils_outil?user_id=eq.${a.user_id}&select=ref`).catch(() => []) : [];
    return [...new Set([a.ref, a.fiche_ref, ...fiches.map((f) => f.ref)].filter(Boolean))];
  };
  // « Voir qui m'a choisi·e » acheté à l'unité : valable 24 heures. Renvoie sa date de fin, ou null.
  // « Découvre ton match » (ex-Mini, 8 déc. 2026) : 7 jours de photo du match et d'échange de numéro, sans abonnement.
  const passMini = async () => {
    if (!user?.email) return false;
    const [x] = await read(`/rest/v1/achats_unite?email=ilike.${encodeURIComponent(user.email.toLowerCase().replace(/[%*,()]/g, ''))}&type=eq.mini&acces_jusqu_a=gte.${encodeURIComponent(now().toISOString())}&annule_at=is.null&select=acces_jusqu_a&limit=1`).catch(() => []);
    return Boolean(x);
  };
  const passQuiChoisi = async () => {
    if (!user?.email) return null;
    const [x] = await read(`/rest/v1/achats_unite?email=ilike.${encodeURIComponent(user.email.toLowerCase().replace(/[%*,()]/g, ''))}&type=eq.qui_choisi&acces_jusqu_a=gte.${encodeURIComponent(now().toISOString())}&select=acces_jusqu_a&order=acces_jusqu_a.desc&limit=1`).catch(() => []);
    return x?.acces_jusqu_a || null;
  };
  // L'appli ne s'occupe que des profils actifs (Lamia, 1er déc. 2026) : venus dans les 14 derniers jours
  // (connexion, swipe, réponse, message, alerte lue). Les autres restent dans la base et reviennent dès leur retour.
  // Fiches du live sans compte : gérées par Lamia en live, pas concernées. Si la lecture échoue, on ne cache personne.
  let _actifs;
  const usersActifs = async () => {
    if (_actifs === undefined) { const l = await read('/rest/v1/rpc/membres_actifs?jours=14').catch(() => null); _actifs = Array.isArray(l) && l.length ? new Set(l.map((x) => x.user_id)) : null; }
    return _actifs;
  };
  const refsInactives = async () => {
    const act = await usersActifs(); if (!act) return new Set();
    const [ann, fi] = await Promise.all([
      read('/rest/v1/annonces?status=in.(publiee,a_verifier)&user_id=not.is.null&select=ref,user_id&limit=5000').catch(() => []),
      read('/rest/v1/profils_outil?user_id=not.is.null&retire_at=is.null&select=ref,user_id&limit=5000').catch(() => []),
    ]);
    return new Set([...ann, ...fi].filter((x) => !act.has(x.user_id)).map((x) => x.ref));
  };
  const refsExclues = async (refs, lecture = read) => { const [c, d] = await Promise.all([refsCachees({ read: lecture }, refs), refsDematchees({ read: lecture }, refs)]); return new Set([...c, ...d]); };
  const quiMaChoisi = async (a) => {
    const miennes = await refsDe(a);
    const refs = [...new Set((await read(`/rest/v1/annonce_interets?cible_ref=in.(${miennes.join(',')})&statut=eq.a_traiter&reponse=is.null&select=demandeur_id,reponse,reciproque,annonces!inner(ref,status)`).catch(() => []))
      .filter((x) => !x.reponse && !x.reciproque && ['a_verifier', 'publiee'].includes(x.annonces?.status)).map((x) => x.annonces?.ref).filter(Boolean))];
    if (!refs.length) return refs;
    const caches = await refsExclues(miennes), dormants = await refsInactives();
    return refs.filter((r) => !caches.has(r) && !dormants.has(r));
  };
  // Fiches de l'outil : toutes affichées (sauf celles que la personne a retirées), avec la mention « confirmé » ou « en attente de confirmation ».
  // Fiche du live sans compte, ou dont le compte n'a pas encore ses 2 photos : toujours proposée, mais marquée
  // « Annonce du live · en attente de validation du profil » (Lamia, 15 nov. 2026).
  const comptesValides = async (fiches) => {
    const etats = await etatsConfirmationFiches(fiches, { read });
    return new Set(fiches.filter((f) => etats.get(f.ref)?.profil_valide).map((f) => f.user_id));
  };
  const cohortesParCompte = async (ids) => {
    const cohortes = new Map(), uniques = [...new Set(ids.filter(Boolean))];
    for (let i = 0; i < uniques.length; i += 100) {
      const rows = await read(`/rest/v1/annonces?user_id=in.(${uniques.slice(i, i + 100).join(',')})&status=in.(a_verifier,publiee,refusee)&select=user_id,test,submitted_at&order=submitted_at.desc`);
      if (!Array.isArray(rows)) throw new Error('cohorte_indisponible');
      for (const a of rows) if (!cohortes.has(a.user_id)) cohortes.set(a.user_id, a.test === true);
    }
    return cohortes;
  };
  const memeCohorte = async (a, ref) => {
    if (ref >= REF_OUTIL) {
      // Les fiches du live ne constituent pas une population de démonstration.
      if (a.test === true) return false;
      const rows = await read(`/rest/v1/profils_outil?ref=eq.${ref}&select=ref,user_id&limit=1`);
      if (!Array.isArray(rows)) throw new Error('cohorte_indisponible');
      if (!rows.length) return false;
      const uid = rows[0].user_id;
      return !uid || (await cohortesParCompte([uid])).get(uid) !== true;
    }
    const rows = await read(`/rest/v1/annonces?ref=eq.${ref}&select=ref,test,user_id&limit=1`);
    if (!Array.isArray(rows)) throw new Error('cohorte_indisponible');
    if (!rows.length) return false;
    const cible = rows[0], uid = cible.user_id;
    const test = uid ? ((await cohortesParCompte([uid])).get(uid) ?? (cible.test === true)) : cible?.test === true;
    return (a.test === true) === test;
  };
  const gardeCohorte = async (a, ref) => {
    try { return await memeCohorte(a, ref) ? null : json({ error: 'profil_indisponible' }, 404); }
    catch { return json({ error: 'temporary_failure' }, 503); }
  };
  // La base ne renvoie jamais plus de 1000 lignes d'un coup (réglage Supabase), même avec « limit=20000 ».
  // Pour lire une table entière, on lit page par page (17 nov. 2026 : 13 527 « non » du swipe, seuls 1000 étaient lus,
  // et des profils déjà refusés étaient reproposés). Le chemin doit contenir un « order » pour que les pages se suivent.
  const lireTout = async (chemin, max = 100000) => {
    const out = [];
    for (let o = 0; o < max; o += 1000) {
      const l = await read(`${chemin}&limit=1000&offset=${o}`);
      out.push(...l);
      if (l.length < 1000) break;
    }
    return out;
  };
  // Statuts visibles (Lamia, 1er déc. 2026) : « VIP » = formule payée en cours, « Ami » = formule offerte. Remplace le badge modérateur.
  let _statuts;
  // Essai Passion 7 jours (30 déc. 2026) : Découverte, hors Algérie, jamais abonné·e avec cet email.
  const essaiPassionPossible = async (f, a, u) => {
    if (f?.id !== 'decouverte' || !u?.email || a?.test || enAlgerie(a)) return false;
    const r = await read(`/rest/v1/abonnements?email=ilike.${encodeURIComponent(String(u.email).toLowerCase().replace(/[%*,()]/g, ''))}&select=id&limit=1`).catch(() => null);
    return Array.isArray(r) && r.length === 0;
  };
  const statutsParUser = async () => {
    if (_statuts) return _statuts;
    const [abos, offs, ann] = await Promise.all([
      read('/rest/v1/abonnements?statut=eq.actif&select=email,formule&limit=5000').catch(() => []),
      read('/rest/v1/formules_offertes?select=email&limit=5000').catch(() => []),
      read('/rest/v1/annonces?user_id=not.is.null&select=user_id,email&limit=5000').catch(() => []),
    ]);
    const prestige = new Set(abos.filter((x) => x.formule === 'prestige').map((x) => String(x.email || '').toLowerCase()));
    const vip = new Set(abos.map((x) => String(x.email || '').toLowerCase())), ami = new Set(offs.map((x) => String(x.email || '').toLowerCase()));
    _statuts = new Map();
    for (const a of ann) { const e = String(a.email || '').toLowerCase(); const st = prestige.has(e) ? 'prestige' : vip.has(e) ? 'vip' : ami.has(e) ? 'ami' : ''; if (st && !['vip', 'prestige'].includes(_statuts.get(a.user_id))) _statuts.set(a.user_id, st); }
    return _statuts;
  };
  // Lieux privés par profil, pour filtrer sans exposer la ville (29 déc. 2026).
  const LIEUX = new Map();
  const sansAccentLieu = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const lieuOk = (ref, filtre, inconnus) => {
    const l = LIEUX.get(ref) || {};
    for (const k of ['ville', 'region', 'origine']) {
      const voulu = sansAccentLieu(filtre?.[k]); if (!voulu) continue;
      const v = sansAccentLieu(l[k]);
      if (!v) { if (!inconnus) return false; continue; }
      if (!v.includes(voulu)) return false;
    }
    return true;
  };
  const profilsOutilPublics = async () => { const fiches = await read('/rest/v1/profils_outil?visible=eq.true&retire_at=is.null&pause_at=is.null&select=user_id,ref,genre,age,ville,village,pays,secteur,situation,enfants,etudes,origine,caracteristiques,profil,recherche,age_min,age_max,religion,pratique,religion_recherche,pratique_recherche,mode_vie,metier,confirme_at,recommande_at,moderateur_at,avant_jusqu_a&order=updated_at.desc&limit=2000').catch(() => []);
    const valides = await comptesValides(fiches).catch(() => new Set());
    const cohortes = await cohortesParCompte(fiches.map(f => f.user_id));
    const statuts = await statutsParUser();
    for (const f of fiches) LIEUX.set(f.ref, { ville: f.ville || '', region: '', origine: f.village || '' });
    return fiches.filter(f => (!f.user_id || valides.has(f.user_id)) && cohortes.get(f.user_id) !== true).map(({ user_id: u, confirme_at: c, recommande_at: r, moderateur_at: mo, avant_jusqu_a: av, religion_recherche: rr, pratique_recherche: pr, ...p }) => ({ ...p, cherche: { religion: rr && !/^pas important$/i.test(rr) ? rr : '', pratique: pr && !/^pas important$/i.test(pr) ? pr : '' }, outil: true, confirme: Boolean(c && u && valides.has(u)), recommande: Boolean(r), moderateur: false, statut: (u && statuts.get(u)) || '', en_avant: Boolean(av && new Date(av) > now()), profil: sansContact(p.profil), recherche: sansContact(p.recherche), attente_validation: !(u && valides.has(u)) })); };
  // Scores de l'outil de Lamia (même algorithme que pendant le live), dans un sens ou dans l'autre.
  async function scoresOutil(paires) {
    const refs = [...new Set(paires.flat())].filter((r) => r > 0);
    if (!refs.length) return () => null;
    const rows = await lireTout(`/rest/v1/scores_outil?a_ref=in.(${refs.join(',')})&b_ref=in.(${refs.join(',')})&select=a_ref,b_ref,score,niveau&order=a_ref,b_ref`).catch(() => []);
    const m = new Map(rows.map((r) => [`${r.a_ref}-${r.b_ref}`, r]));
    return (x, y) => m.get(`${x}-${y}`) || m.get(`${y}-${x}`) || null;
  }
  // Règle de Lamia : 1 match offert (3 pour un profil créé en live) — depuis le 10 nov. 2026, Découverte n'a plus de total : 1 match à la fois, plus 1 en live toutes les 2 semaines ; depuis le 14 nov. 2026, matchs illimités pour tout le monde : seules les places « en cours » changent selon la formule (1, 2, 5) ; 5 € le match à l'unité.
  // En Algérie, le paiement en ligne n'est pas possible : d'autres matchs passent toujours par le live.
  const enAlgerie = (x) => /alg/i.test(String(x?.pays || ''));
  async function lecteurQuotas() {
    const rel = await read('/rest/v1/annonce_interets?statut=in.(mis_en_relation,dematche)&select=cible_ref,updated_at,annonces!inner(ref)&limit=5000').catch(() => []);
    const debutMois = new Date(Date.UTC(now().getUTCFullYear(), now().getUTCMonth(), 1)).toISOString();
    return async (x, formuleConnue = null) => {
      const miens = rel.filter((i) => i.annonces?.ref === x.ref || i.cible_ref === x.ref);
      const offerts = 1; // Plus de matchs offerts en live (17 nov. 2026)
      if (miens.length < offerts) return { ok: true };
      const mail = x.email || (x.user_id ? (await compteDe(x.user_id))?.email : null);
      const etat = !formuleConnue && mail && !formuleDe ? await etatAbonnement(mail, { env }).catch(() => ({})) : {};
      const f = formuleConnue || formuleAbo(formuleDe && mail ? await formuleDe(mail) : etat.abonnement?.formule) || formuleAbo('decouverte');
      // Règle de Lamia (10 nov. 2026) : en Découverte, les matchs gratuits sont illimités mais un seul à la fois (la limite « en cours » s'applique).
      if (f.mois === 0) return { ok: true };
      if (f.mois > 0 && (f.mises === null || miens.filter((i) => String(i.updated_at || '') >= debutMois).length < f.mises)) return { ok: true };
      if (etat.unites?.mise_en_relation > 0) return { ok: true, via: 'unite', mail };
      return { ok: false, formule: f.id };
    };
  }
  // Match offert en live : 1 toutes les 2 semaines par personne (son profil et sa fiche comptent ensemble). Renvoie la date du prochain, ou null.
  const dateFr = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' });
  async function prochainMatchLive(x) {
    const dates = [x.match_live_at];
    if (x.user_id) for (const t of ['annonces', 'profils_outil']) for (const l of await read(`/rest/v1/${t}?user_id=eq.${x.user_id}&select=match_live_at`).catch(() => [])) dates.push(l.match_live_at);
    const dernier = Math.max(0, ...dates.filter(Boolean).map((d) => new Date(d).getTime()));
    const suivant = dernier + 14 * 86400e3;
    return dernier && suivant > now().getTime() ? new Date(suivant).toISOString() : null;
  }
  // Les matchs en cours de chacun : les mises en relation pas encore terminées.
  // Pour l'écran des discussions (rechargé toutes les 20 s par chaque membre connecté), le compte de tous les matchs du site
  // est gardé 60 s en mémoire : il ne sert qu'à la ligne « a aussi N autres matchs » (économie de la base, 17 nov. 2026).
  const matchsPourDiscussions = () => {
    if (!globalThis.process?.env?.VERCEL) return matchsEnCoursParPersonne();
    const c = globalThis.__lfbMatchsCache;
    if (c && Date.now() - c.t < 60e3) return c.p;
    const p = matchsEnCoursParPersonne();
    globalThis.__lfbMatchsCache = { t: Date.now(), p };
    p.catch(() => { globalThis.__lfbMatchsCache = null; });
    return p;
  };
  async function matchsEnCoursParPersonne() {
    const tous = await read('/rest/v1/annonce_interets?statut=eq.mis_en_relation&select=id,cible_ref,annonces!inner(ref,user_id)&limit=3000');
    // Règle de Lamia (4 déc. 2026) : un match ne prend une place qu'au premier échange réciproque de messages.
    // Discussion ouverte mais silencieuse = place libre. Mise en relation sans discussion dans l'appli (live, fiche sans compte) = place prise.
    const libres = new Set((await read('/rest/v1/discussions?engagee_at=is.null&or=(close_raison.is.null,close_raison.eq.doublon)&dematch_at=is.null&select=interet_id&limit=5000').catch(() => [])).map((d) => d.interet_id));
    const rel = tous.filter((i) => !libres.has(i.id));
    const compteDe = new Map(rel.filter((i) => i.annonces?.user_id).map((i) => [i.annonces.ref, i.annonces.user_id]));
    const cibles = [...new Set(rel.map((i) => i.cible_ref))];
    if (cibles.length) {
      const [aa, ff] = await Promise.all([read(`/rest/v1/annonces?ref=in.(${cibles.join(',')})&select=ref,user_id`).catch(() => []), read(`/rest/v1/profils_outil?ref=in.(${cibles.join(',')})&select=ref,user_id`).catch(() => [])]);
      for (const x of [...aa, ...ff]) if (x.user_id) compteDe.set(x.ref, x.user_id);
    }
    return compterMatchs(rel.map((i) => ({ id: i.id, a: i.annonces?.ref, b: i.cible_ref })), compteDe);
  }
  // Prévenir un membre : notification sur ses téléphones (s'il les a activées dans Mon espace) et email.
  // Le genre et le prénom de la personne, pour lui dire « A gma Rachid » ou « A weltma Werda ».
  async function quiEst(userId) {
    if (!userId) return {};
    const [a] = await read(`/rest/v1/annonces?user_id=eq.${userId}&select=genre,prenom&limit=1`).catch(() => []);
    if (a?.genre) return { genre: a.genre, prenom: a.prenom };
    const [f] = await read(`/rest/v1/profils_outil?user_id=eq.${userId}&select=genre&limit=1`).catch(() => []);
    const u = await compteDe(userId).catch(() => null);
    return { genre: f?.genre || null, prenom: u?.user_metadata?.first_name || '' };
  }
  async function pousserMembre(userId, { titre, texte, lien = '/mon-espace/', tag = 'membre' }) {
    if (!userId) return 0;
    if (aDesTrous(titre) || aDesTrous(texte)) {
      const qui = await quiEst(userId);
      titre = adresser(titre, qui); texte = adresser(texte, qui);
    }
    const subs = await read(`/rest/v1/push_subscriptions?user_id=eq.${userId}&pour=eq.membre&select=id,endpoint,p256dh,auth`).catch(() => []);
    if (!subs.length) return 0;
    const [k] = await read('/rest/v1/platform_settings?key=eq.vapid&select=value').catch(() => []);
    let keys = k?.value;
    if (!keys?.publicKey || !keys?.privateJwk) { keys = genererClesVapid(); await call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: 'vapid', value: keys, updated_at: now().toISOString() }) }).catch(() => {}); }
    let n = 0;
    for (const s of subs) {
      const r = await envoyerPush({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, { title: titre, body: texte, url: lien, tag: `${tag}-${Date.now()}`, icon: '/images/marque/notif-lfb-2.png' }, keys).catch(() => ({ ok: false }));
      if (r.ok) n += 1;
      if (r.gone) call(`/rest/v1/push_subscriptions?id=eq.${s.id}`, { method: 'DELETE' }).catch(() => {});
    }
    return n;
  }
  async function prevenirMembre(m, { titre, texte, bouton = 'Voir mon espace', lien = '/mon-espace/', pied = 'Ton identité et celle de l’autre personne restent secrètes.', manuel = false, prioritaire = false, evenement = null }) {
    if (!m) return;
    const trouve = m.genre && m.prenom ? {} : await quiEst(m.user_id);
    const qui = { genre: m.genre || trouve.genre, prenom: m.prenom || trouve.prenom };
    titre = adresser(titre, qui); texte = adresser(texte, qui);
    const notifications = await pousserMembre(m.user_id, { titre, texte, lien }).catch(() => 0);
    // 21 nov. 2026 : quota Resend du mois atteint et membres excédés (jusqu'à 15 mails en 7 jours pour une personne).
    // Règle : si la notification est arrivée sur un téléphone, pas d'email ; sinon, au plus un email par personne et par 24 h.
    let emailOk = false, peutMailer = manuel || Number(notifications) === 0;
    // Une nouvelle discussion décidée manuellement est prioritaire sur le récapitulatif quotidien.
    // Elle reste soumise au budget global et ne déclenche pas d'email si le push a abouti.
    if (!manuel && !prioritaire && peutMailer && (m.user_id || m.email)) {
      const filtre = m.user_id ? `user_id=eq.${m.user_id}` : `email=eq.${encodeURIComponent(String(m.email).toLowerCase())}`;
      const depuis = encodeURIComponent(new Date(now().getTime() - 24 * 3600e3).toISOString());
      const deja = await read(`/rest/v1/alertes_membres?${filtre}&email_envoye=eq.true&created_at=gte.${depuis}&select=id&limit=1`).catch(() => null);
      if (!deja) peutMailer = false;
      if (deja?.length) peutMailer = false;
    }
    if (peutMailer && m.email && !String(m.email).endsWith('.invalid')) emailOk = await email(m.email, titre,
      `<div style="font-family:Georgia,serif;color:#3b2f33;max-width:560px"><h2 style="font-weight:normal;color:#9c6b78">${esc(titre)}</h2><p>${esc(texte)}</p><p><a href="https://lamia-femme-berbere.com${lien}">${esc(bouton)}</a></p><p style="font-size:13px">${esc(pied)}</p></div>`,
      `${titre}\n\n${texte}\nhttps://lamia-femme-berbere.com${lien}`, false, {evenement:prioritaire ? evenement : null}).then((ok) => ok !== false, () => false);
    // Journal : Lamia voit dans son tableau de bord qui a été prévenu, par quel canal, et s'il a ouvert son espace depuis.
    await insert('alertes_membres', { user_id: m.user_id || null, email: m.email ? String(m.email).toLowerCase() : null, prenom: qui.prenom || null, titre: String(titre).slice(0, 200), lien, notifications: Number(notifications) || 0, email_envoye: emailOk }).catch(() => {});
    return { ref: m.ref || null, notifications: Number(notifications) || 0, email_envoye: emailOk };
  }
  // Fin d'un match : les choix gardés en réserve repassent « à traiter » s'ils sont toujours disponibles ; Lamia voit le meilleur potentiel.
  async function reactiverReserve(a) {
    if (!a?.id) return;
    const res = await read(`/rest/v1/annonce_interets?demandeur_id=eq.${a.id}&statut=eq.en_reserve&select=id,cible_ref`).catch(() => []);
    if (!res.length) return;
    const refsSite = res.map((x) => x.cible_ref).filter((r) => r < REF_OUTIL), refsOutil = res.map((x) => x.cible_ref).filter((r) => r >= REF_OUTIL);
    const site = refsSite.length ? await read(`/rest/v1/annonces?ref=in.(${refsSite.join(',')})&select=ref,status,en_match,birth_date,pays,matching,age_min,age_max`).catch(() => []) : [];
    const outil = refsOutil.length ? await read(`/rest/v1/profils_outil?ref=in.(${refsOutil.join(',')})&select=ref,visible,retire_at,user_id,lien_reseau,age,age_min,age_max,pays,religion,pratique,religion_recherche,pratique_recherche,enfants,situation,origine,mode_vie,etudes`).catch(() => []) : [];
    // Joignable seulement (Lamia, 1er déc. 2026) : une fiche sans aucun contact, ou reliée à un compte sans ses 2 photos, n'est pas proposée.
    const contactsOutil = refsOutil.length ? new Set((await read(`/rest/v1/contacts_lamia?ref=in.(${refsOutil.join(',')})&select=ref`).catch(() => [])).map((c) => c.ref)) : new Set();
    const joignable = async (o) => Boolean(String(o.lien_reseau || '').trim() || contactsOutil.has(o.ref) || o.user_id) && (!o.user_id || await photosOk(read, o.user_id));
    const [moi] = await read(`/rest/v1/annonces?id=eq.${a.id}&select=id,ref,prenom,genre,email,user_id,birth_date,pays,matching,age_min,age_max`).catch(() => []);
    if (!moi) return;
    const A = fichePotentiel(moi, { age: ageAu(moi.birth_date, now()) });
    const dispo = [];
    for (const x of res) {
      const c = site.find((y) => y.ref === x.cible_ref), o = outil.find((y) => y.ref === x.cible_ref);
      const ok = c ? c.status === 'publiee' && !c.en_match : o ? o.visible && !o.retire_at && await joignable(o) : false;
      if (!ok) { if (!c && !o) await patch('annonce_interets', `id=eq.${x.id}`, { statut: 'pas_compatible', updated_at: now().toISOString() }).catch(() => {}); continue; }
      await patch('annonce_interets', `id=eq.${x.id}`, { statut: 'a_traiter', updated_at: now().toISOString() }).catch(() => {});
      dispo.push({ ref: x.cible_ref, score: (await scoresOutil([[moi.ref, x.cible_ref]]))(moi.ref, x.cible_ref)?.score ?? potentiel(A, c ? fichePotentiel(c, { age: ageAu(c.birth_date, now()) }) : fichePotentiel(o, { outil: true })).score });
    }
    if (!dispo.length) return;
    dispo.sort((x, y) => y.score - x.score);
    await alerter({ titre: `Match terminé · n° ${moi.ref} : ${dispo.length} choix en réserve à reprendre`, lignes: [`Meilleur potentiel disponible : n° ${dispo[0].ref} (${dispo[0].score}/100)`, dispo.length > 1 ? `Aussi : ${dispo.slice(1, 4).map((d) => `n° ${d.ref} (${d.score})`).join(', ')}` : '', 'Ils se matchent tout seuls dès qu’une place se libère ; tu peux aussi le matcher toi-même depuis sa fiche.'].filter(Boolean), lien: `/tableau-de-bord/#profil-${moi.ref}`, tag: 'reserve' }).catch(() => {});
    await prevenirMembre(moi, { titre: `{A}, tes autres choix reprennent`, texte: `Ton match est terminé. ${dispo.length > 1 ? `Tes ${dispo.length} autres choix gardés en réserve sont` : 'Ton autre choix gardé en réserve est'} toujours disponible${dispo.length > 1 ? 's' : ''} : Lamia les étudie de nouveau pour te proposer le meilleur.` });
  }
  // Match actif : tant qu'il dure, les deux profils ne peuvent plus matcher (ni apparaître dans les profils anonymes).
  // force : mise en relation décidée par Lamia elle-même, elle passe avant la limite de matchs de la formule.
  const uneSeulePlace = async (m) => Boolean(m) && limiteMatchs(await formuleDeProfil(m).catch(() => ({ matchs: 1 }))) <= 1;
  const appliquerStatut = async (interetId, statut, { force = false } = {}) => {
    const [d] = await read(`/rest/v1/annonce_interets?id=eq.${interetId}&select=cible_ref,statut,annonces!inner(id,ref,status,prenom,genre,email,user_id,live_declare,matchs_bonus)`).catch(() => []);
    if (!d) return { error: 'not_found' };
    if (statut === 'mis_en_relation' && d.annonces?.status !== 'publiee') return { error: 'profil_non_verifie' };
    const matchsADebiter = [];
    let dejaOuverte = false;
    if (statut === 'mis_en_relation' && !force && d.statut === 'mis_en_relation') {
      const ds = await read(`/rest/v1/discussions?interet_id=eq.${interetId}&select=ferme_at,dematch_at,close_raison,signalee_at`);
      dejaOuverte = ds.some(x => !x.dematch_at && !x.close_raison && !x.signalee_at && new Date(x.ferme_at) > now());
    }
    // Personne ne dépasse le nombre de matchs en cours de sa formule.
    if (statut === 'mis_en_relation' && !dejaOuverte && !force) {
      const m = await matchsEnCoursParPersonne().catch(() => null);
      // Par compte aussi : une personne peut être engagée par son annonce ou par sa fiche du live.
      const uCible = d.cible_ref >= REF_OUTIL ? (await read(`/rest/v1/profils_outil?ref=eq.${d.cible_ref}&select=user_id`).catch(() => []))[0]?.user_id : null;
      const [cMail] = d.cible_ref < REF_OUTIL ? await read(`/rest/v1/annonces?ref=eq.${d.cible_ref}&select=ref,email,user_id,live_declare,matchs_bonus`).catch(() => []) : [];
      const autre = cMail || { ref: d.cible_ref, user_id: uCible || null, fiche: true };
      const nb = (ref, u) => (m ? Math.max(m.deRef(ref), u ? m.deCompte(u) : 0) : 0);
      if (nb(d.annonces.ref, d.annonces.user_id) >= limiteMatchs(await formuleDeProfil(d.annonces)) || nb(d.cible_ref, autre.user_id) >= limiteMatchs(await formuleDeProfil(autre))) return { error: 'deja_en_match' };
      // Photos d'abord (Lamia, 15 déc. 2026) : un membre avec un compte (souvent une fiche du live confirmée) qui n'a pas
      // ses 2 photos n'ouvre pas de discussion. Il est prévenu une fois ; le cœur reste « à traiter » et le passage
      // de chaque heure ouvre la discussion dès que les photos sont là. Lamia peut toujours forcer le match.
      const sansPhotos = [];
      for (const x of [d.annonces, d.cible_ref >= REF_OUTIL ? await annonceDeFiche(d.cible_ref).catch(() => null) : (cMail?.user_id ? (await read(`/rest/v1/annonces?ref=eq.${d.cible_ref}&select=id,ref,prenom,genre,email,user_id,test,photos_refusees_at,photos_moderation`).catch(() => []))[0] : null)]) {
        if (!x?.user_id || x.test) continue;
        const [plein] = await read(`/rest/v1/annonces?id=eq.${x.id}&select=id,ref,prenom,genre,email,user_id,test,photos_refusees_at,photos_moderation`).catch(() => []);
        if (!plein || plein.test || gracePhotos(plein)) continue;
        const fichiers = await read(`/rest/v1/annonce_files?annonce_id=eq.${x.id}&kind=in.(photo,video)&select=id,kind`).catch(() => null);
        if (Array.isArray(fichiers) && (plein.photos_refusees_at || !mediasSuffisants(fichiers))) sansPhotos.push(plein);
      }
      if (sansPhotos.length) {
        const [reg] = await read('/rest/v1/platform_settings?key=eq.attente_photos&select=value').catch(() => []);
        const deja = reg?.value || {};
        let change = false;
        for (const x of sansPhotos) {
          const cle = `${interetId}:${x.ref}`;
          if (deja[cle]) continue;
          deja[cle] = now().toISOString(); change = true;
          await prevenirMembre(x, { titre: '{A}, ton match a accepté ta demande 💞', texte: 'Pour ouvrir votre discussion, valide ton compte en ajoutant 2 photos de toi. Dès qu’elles sont là, la discussion s’ouvre toute seule.', bouton: 'Ajouter mes 2 photos', lien: '/mon-espace/#modifier' }).catch(() => {});
        }
        if (change) await call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: 'attente_photos', value: deja }) }).catch(() => {});
        return { error: 'photos_manquantes', refs: sansPhotos.map((x) => x.ref) };
      }
      // Un match acheté à l'unité est décompté maintenant, une seule fois.
      const quota = await lecteurQuotas();
      for (const x of [d.annonces, autre]) { const q = await quota(x).catch(() => ({})); if (q.via === 'unite') matchsADebiter.push(q.mail); }
    }
    let ouverture = null, joursDiscussion = 7;
    const notificationsMatch = [];
    if (statut === 'mis_en_relation') {
      const [c] = d.cible_ref < REF_OUTIL ? await read(`/rest/v1/annonces?ref=eq.${d.cible_ref}&select=id,ref,prenom,genre,email,user_id`) : [];
      const cible = c || (d.cible_ref >= REF_OUTIL ? await compteParRef(d.cible_ref) : null);
      const durees = await Promise.all([d.annonces, cible].map(x => x ? dureeDiscussion(x).catch(() => 14) : 14));
      joursDiscussion = durees.includes(null) ? null : Math.max(14, ...durees.filter(Number.isFinite));
      ouverture = await ouvrirDiscussion({ read, insert, call, now }, { interetId, a: d.annonces, b: cible, jours: joursDiscussion }).catch(() => null);
      // Deux comptes existants : une ouverture échouée n'est jamais annoncée comme un match réussi.
      if (d.annonces?.user_id && cible?.user_id && !ouverture?.id) return { error: 'discussion_indisponible' };
    }
    const sauvegarde = await patch('annonce_interets', `id=eq.${interetId}`, { statut, updated_at: now().toISOString() });
    if (sauvegarde?.ok === false) return { error: 'temporary_failure' };
    if (ouverture?.cree || (!ouverture && d.statut !== 'mis_en_relation')) for (const mail of matchsADebiter) await consommerMatchAchete(mail, { env }).catch(() => {});
    if (statut === 'mis_en_relation' || statut === 'dematche') {
      const actif = statut === 'mis_en_relation';
      const [c] = d.cible_ref < REF_OUTIL ? await read(`/rest/v1/annonces?ref=eq.${d.cible_ref}&select=id,ref,prenom,genre,email,user_id`).catch(() => []) : [];
      // Fiche du live : si la personne swipe aussi, son profil est engagé (ou libéré) en même temps que sa fiche.
      const profilDeFiche = await annonceDeFiche(d.cible_ref);
      // Le profil n'est plus proposé quand toutes ses places sont prises : ses autres choix passent alors en réserve (ils reviennent si un match casse).
      const concernes = [d.annonces, c, profilDeFiche].filter(Boolean);
      const pleins = new Map();
      for (const m of concernes) pleins.set(m.id, await recalculerEnMatch(m));
      if (actif) for (const m of concernes.filter((x) => pleins.get(x.id))) await patch('annonce_interets', `demandeur_id=eq.${m.id}&statut=eq.a_traiter&id=neq.${interetId}`, { statut: 'en_reserve', updated_at: now().toISOString() }).catch(() => {});
      const cFiche = actif && !c && d.cible_ref >= REF_OUTIL ? await compteParRef(d.cible_ref).catch(() => null) : null;
      if (actif) {
        // Discussion dans l'application, si les deux ont un compte : sa durée suit la meilleure formule des deux
        // (Découverte 7 jours, Passion 14, Prestige sans limite — Lamia, 15 nov. 2026).
        const disc = ouverture, jours = joursDiscussion;
        // Une seule rencontre à la fois (Lamia, 27 déc. 2026) : dit dès l'ouverture, avec les formules qui en ouvrent plusieurs.
        if (disc?.cree && (await uneSeulePlace(d.annonces) || await uneSeulePlace(c || cFiche))) await insert('discussion_messages', { discussion_id: disc.id, auteur: null, texte: MESSAGE_UNE_RENCONTRE }).catch(() => {});
        // Une réponse perdue ou un double clic ne renvoie pas l'annonce d'un même chat.
        if (disc ? disc.cree : d.statut !== 'mis_en_relation') for (const m of [d.annonces, c, cFiche].filter(Boolean)) notificationsMatch.push(await prevenirMembre(m, disc
          ? { titre: `{A}, Lamia t’a trouvé un match !`, texte: `Lamia a choisi pour toi la personne avec le meilleur potentiel. Une discussion privée${jours ? ` de ${jours} jours` : ''} s’ouvre dans ton espace : faites connaissance, puis échangez vos numéros quand vous êtes prêts.` + (await uneSeulePlace(m) ? ` ${UNE_SEULE_RENCONTRE}` : ''), bouton: 'Ouvrir la discussion', lien: '/mon-espace/#discussion', prioritaire: force && admin && disc.cree, evenement:`match:${disc.id}` }
          : { titre: `{A}, Lamia t’a trouvé un match !`, texte: 'Lamia a choisi pour toi la personne avec le meilleur potentiel. Elle te contacte très vite pour vous mettre en relation.' }));
      } else { await fermerDiscussion({ patch, now }, interetId); await reactiverReserve(d.annonces).catch(() => {}); if (c) await reactiverReserve(c).catch(() => {}); if (profilDeFiche) await reactiverReserve(profilDeFiche).catch(() => {}); }
    }
    return { ok: true, discussion: ouverture ? { id: ouverture.id, cree: ouverture.cree } : null, notifications: notificationsMatch };
  };
  // Le profil (annonce) de la personne qui possède cette fiche du live, s'il existe.
  async function annonceDeFiche(ref) {
    if (ref < REF_OUTIL) return null;
    const [f] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&select=user_id`).catch(() => []);
    if (!f?.user_id) return null;
    const [c] = await read(`/rest/v1/annonces?user_id=eq.${f.user_id}&status=in.(a_verifier,publiee)&select=id,ref,prenom,genre,status,email,user_id,en_match,pause_at,interet_notifie_at,fiche_ref&limit=1`).catch(() => []);
    return c || null;
  }
  // Sans « refs » : tous les matchs de la personne. Avec « refs » : seulement le match avec ces profils.
  const finirMatch = async (a, { refs = null } = {}) => {
    const enCours = (await read(`/rest/v1/annonce_interets?demandeur_id=eq.${a.id}&statut=eq.mis_en_relation&select=id,cible_ref`).catch(() => [])).filter((i) => !refs || refs.includes(i.cible_ref));
    const idsAutres = refs ? (await read(`/rest/v1/annonces?ref=in.(${refs.join(',')})&select=id`).catch(() => [])).map((x) => x.id) : null;
    for (const i of [...enCours]) await fermerDiscussion({ patch, now }, i.id);
    for (const i of enCours) await patch('annonce_interets', `id=eq.${i.id}`, { statut: 'dematche', updated_at: now().toISOString() });
    const visant = (await read(`/rest/v1/annonce_interets?cible_ref=in.(${(await refsDe(a)).join(',')})&statut=eq.mis_en_relation&select=id,demandeur_id`).catch(() => [])).filter((i) => !idsAutres || idsAutres.includes(i.demandeur_id));
    for (const i of visant) await fermerDiscussion({ patch, now }, i.id);
    for (const i of visant) await patch('annonce_interets', `id=eq.${i.id}`, { statut: 'dematche', updated_at: now().toISOString() });
    // Chacun retrouve une place : on recalcule, et ses choix gardés en réserve reviennent.
    if (!refs) await patch('annonces', `id=eq.${a.id}`, { en_match: false });
    else await recalculerEnMatch(a);
    await reactiverReserve(a).catch(() => {});
    for (const i of enCours) { const [c] = i.cible_ref < REF_OUTIL ? await read(`/rest/v1/annonces?ref=eq.${i.cible_ref}&select=id`).catch(() => []) : [await annonceDeFiche(i.cible_ref)]; if (c) { await recalculerEnMatch(c); await reactiverReserve(c).catch(() => {}); } }
    for (const i of visant) { await recalculerEnMatch({ id: i.demandeur_id }); await reactiverReserve({ id: i.demandeur_id }).catch(() => {}); }
  };
  const outilParRef = async (refs) => { const r = [...new Set(refs.filter((x) => x >= REF_OUTIL))]; return r.length ? read(`/rest/v1/profils_outil?ref=in.(${r.join(',')})&select=ref,outil_id,user_id,genre,age,pays`).catch(() => []) : []; };
  async function lirePhotosAdmin(path) {
    const rows = await read(path);
    if (!Array.isArray(rows)) throw new Error('photos_lecture_invalide');
    return rows;
  }
  async function liensLecture(files, duree = 3600, { strict = false } = {}) {
    if (!files.length) return {};
    const r = await call(`/storage/v1/object/sign/${BUCKET}`, { method: 'POST', body: JSON.stringify({ expiresIn: duree, paths: files.map((f) => f.storage_path) }) });
    if (!r.ok) { if (strict) throw new Error('photos_signature_indisponible'); return {}; }
    const lignes = await r.json();
    if (strict && (!Array.isArray(lignes) || files.some((f) => !lignes.some((x) => x.path === f.storage_path && typeof x.signedURL === 'string' && x.signedURL)))) throw new Error('photos_signature_incomplete');
    return Object.fromEntries(lignes.filter((x) => x.signedURL).map((x) => [x.path, `${DATABASE_URL}/storage/v1${x.signedURL}`]));
  }
  async function effacer(files) {
    if (!files.length) return;
    await call(`/storage/v1/object/${BUCKET}`, { method: 'DELETE', body: JSON.stringify({ prefixes: files.map((f) => f.storage_path) }) });
    await call(`/rest/v1/annonce_files?id=in.(${files.map((f) => f.id).join(',')})`, { method: 'DELETE' });
  }
  const publique = (a, files, urls) => ({
    ref: a.ref, prenom: a.prenom, genre: a.genre, age: ageAu(a.birth_date, now()), ville: a.ville, pays: a.pays, situation: a.situation,
    profil: a.profil, recherche: a.recherche, age_min: a.age_min, age_max: a.age_max, published_at: a.published_at,
    origine: a.matching?.origineTags || [], caracteristiques: a.matching?.caracteristiques || [],
    medias: files.filter((f) => f.kind !== 'identite').sort((x, y) => x.position - y.position).map((f) => ({ kind: f.kind, mime: f.mime, url: urls[f.storage_path] || null })),
  });

  // ---------------------------------------------------------------- création de compte par le site
  // Le lien de confirmation est envoyé par l'email du site, sans utiliser le quota d'envoi de Supabase.
  // L'adresse reste non confirmée tant que son propriétaire n'a pas ouvert ce lien.
  // Garde-fou : 5 comptes au plus par heure depuis une même connexion.
  // Le prénom donné à l'inscription ou dans l'annonce va aussi dans la fiche du compte (member_profiles), sans écraser ce qui y est déjà.
  const noterPrenom = async (userId, prenom) => {
    const p = clean(prenom, 60);
    if (!userId || !p) return;
    await call('/rest/v1/member_profiles?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({ user_id: userId, real_first_name: p }) }).catch(() => {});
    await call(`/rest/v1/member_profiles?user_id=eq.${userId}&or=(real_first_name.is.null,real_first_name.eq.)`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ real_first_name: p }) }).catch(() => {});
  };
  // Ce que la personne a déjà donné dans son profil (genre, âge, ville, pays) va aussi dans la fiche de son compte,
  // sans rien écraser : Lamia le voit dans son tableau et le site ne le redemande pas (soirées, espace).
  const noterCompte = async (userId, a, { actif = false } = {}) => {
    if (!userId || !a) return;
    await call('/rest/v1/member_profiles?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({ user_id: userId }) }).catch(() => {});
    const r = await call(`/rest/v1/member_profiles?user_id=eq.${userId}&select=real_first_name,gender,birth_date,city,country,profile_status`).catch(() => null);
    const [mp] = r?.ok ? await r.json().catch(() => []) : [];
    if (!mp) return;
    const voulu = { real_first_name: clean(a.prenom, 60), gender: ['femme', 'homme'].includes(a.genre) ? a.genre : '', birth_date: a.birth_date || '', city: clean(a.ville, 80), country: clean(a.pays, 80) };
    const maj = Object.fromEntries(Object.entries(voulu).filter(([k, v]) => v && !mp[k]));
    if (actif && mp.profile_status === 'draft') maj.profile_status = 'active';
    if (Object.keys(maj).length) await call(`/rest/v1/member_profiles?user_id=eq.${userId}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(maj) }).catch(() => {});
  };
  if (action === 'annonce_creer_compte') {
    if (b.source === 'mon-espace' && b.majeur !== true) return json({ error: 'adulthood_required' }, 400);
    const naissance = verifierNaissance(b.birth_date, now());
    if (!naissance.ok) return json({ error: naissance.error }, 400);
    if (b.source === 'mon-espace' && b.conditions !== true) return json({ error: 'terms_required' }, 400);
    const mail = String(b.email || '').trim().toLowerCase();
    const mdp = String(b.password || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail) || mail.length > 200) return json({ error: 'email_invalide' }, 400);
    if (mdp.length < 8 || mdp.length > 72) return json({ error: 'mot_de_passe' }, 400);
    const depuis = encodeURIComponent(new Date(now().getTime() - 3600e3).toISOString());
    let recents;
    try { recents = await read(`/rest/v1/creations_compte?ip_hash=eq.${ipHash}&created_at=gte.${depuis}&select=id&limit=6`); }
    catch { return json({ error: 'compte_impossible' }, 503); }
    if (recents.length >= 5) return json({ error: 'trop_de_demandes' }, 429);
    // Compter aussi les tentatives échouées ; sans journalisation, ne pas envoyer de lien.
    try { await insert('creations_compte', { ip_hash: ipHash }); }
    catch { return json({ error: 'compte_impossible' }, 503); }
    let redirect = `${SITE}/mon-espace/`;
    try {
      const retour = new URL(String(b.retour || '/mon-espace/'), SITE);
      if (retour.origin === SITE) redirect = retour.href;
    } catch { /* destination par défaut */ }
    const r = await call('/auth/v1/admin/generate_link', { method: 'POST', body: JSON.stringify({ type: 'signup', email: mail, password: mdp, redirect_to: redirect, data: { first_name: clean(b.prenom, 60), source: clean(b.source, 40) || 'site', birth_date: b.birth_date } }) });
    if (!r.ok) {
      const e = await r.json().catch(() => ({}));
      // Supabase renvoie { code: 422, error_code: 'weak_password' } : lire error_code d'abord (bug du 26-28 nov. 2026).
      const code = e.error_code || e.code;
      if (code === 'weak_password') return json({ error: 'mot_de_passe' }, 400);
      if (['email_exists', 'user_already_exists'].includes(code)) return json({ error: 'compte_existe' }, 409);
      return json({ error: r.status === 429 ? 'trop_de_demandes' : 'compte_impossible' }, r.status === 429 ? 429 : 502);
    }
    const cree = await r.json().catch(() => ({}));
    const lien = cree.action_link || cree.properties?.action_link;
    if (!lien) return json({ error: 'envoi_impossible' }, 502);
    await noterPrenom(cree?.user?.id || cree?.id, b.prenom);
    // Transition explicitement activée après vérification de la délivrabilité. Avant cela,
    // conserver la décision de Lamia du 25 novembre, sans bloquer les comptes sur le quota email.
    // Cette confirmation technique n'est PAS une preuve d'adresse : a_reconfirmer reste vrai.
    const uid = cree?.user?.id || cree?.id;
    if (brouillonServeur && b.brouillon && uid && !(await sauverBrouillon(uid, b.brouillon, 3))) return json({ error: 'brouillon_indisponible' }, 503);
    if (env.INSCRIPTION_EMAIL_VERIFIE !== '1') {
      const maj = uid ? await call(`/auth/v1/admin/users/${uid}`, { method: 'PUT', body: JSON.stringify({ email_confirm: true, user_metadata: { first_name: clean(b.prenom,60), source: clean(b.source,40)||'site', birth_date:b.birth_date, a_reconfirmer:true } }) }).catch(()=>null) : null;
      return maj?.ok ? json({ok:true,a_reconfirmer:true,...(b.brouillon?{brouillon_id:uid}:{})}) : json({error:'compte_impossible'},502);
    }
    const ok = await email(mail, 'Confirme ton adresse pour continuer sur TAYRI',
      `<div style="font-family:Arial,sans-serif;color:#23304b;max-width:560px"><h1>Bienvenue sur TAYRI</h1><p>Confirme ton adresse pour continuer ton inscription.</p><p><a href="${esc(lien)}" style="display:inline-block;padding:16px 24px;background:#273b80;color:white;border-radius:12px">Confirmer mon adresse</a></p><p>Tu n’as rien demandé ? Ignore cet email.</p></div>`,
      `Bienvenue sur TAYRI ! Confirme ton adresse pour continuer ton inscription :\n${lien}\n\nTu n’as rien demandé ? Ignore cet email.`, true).catch(() => false);
    return ok ? json({ ok: true, confirmation_requise: true, ...(b.brouillon ? { brouillon_id: uid } : {}) }) : json({ error: 'envoi_impossible', confirmation_requise: true, ...(b.brouillon ? { brouillon_id: uid } : {}) }, 502);
  }

  // ---------------------------------------------------------------- lien de connexion par email (sans mot de passe)
  // Envoyé par l'email du site (Resend), pas par celui de l'authentification, limité à quelques emails par heure pour tout le site.
  // Garde-fous : 3 liens par heure pour une même adresse, 8 par heure depuis une même connexion.
  if (action === 'annonce_lien_connexion') {
    const mail = String(b.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail) || mail.length > 200) return json({ error: 'email_invalide' }, 400);
    const h = createHash('sha256').update(`lfb-connexion:${mail}`).digest('hex');
    const depuis = encodeURIComponent(new Date(now().getTime() - 3600e3).toISOString());
    const [parMail, parIp] = await Promise.all([
      read(`/rest/v1/liens_connexion?email_hash=eq.${h}&created_at=gte.${depuis}&select=id&limit=4`).catch(() => []),
      read(`/rest/v1/liens_connexion?ip_hash=eq.${ipHash}&created_at=gte.${depuis}&select=id&limit=9`).catch(() => []),
    ]);
    if (parMail.length >= 3 || parIp.length >= 8) return json({ error: 'trop_de_demandes' }, 429);
    const retours = { espace: '/mon-espace/', confidences: '/confidences/#conversation', swipe: '/rencontres/swipe/', rencontres: '/rencontres/#confier' };
    const redirect = `${SITE}${['en', 'ar', 'kab'].includes(b.langue) ? `/${b.langue}` : b.en ? '/en' : ''}${retours[b.retour] || '/mon-espace/'}`;
    // Pas de compte avec cet email : on ne crée rien, on le dit (le formulaire propose de créer l'espace).
    const ex = await call('/rest/v1/rpc/compte_existe', { method: 'POST', body: JSON.stringify({ p_email: mail }) }).catch(() => null);
    if (!ex?.ok) return json({ error: 'temporary_failure' }, 503);
    const existe = await ex.json().catch(() => null);
    if (existe === false) return json({ ok: true, existe: false });
    if (existe !== true) return json({ error: 'temporary_failure' }, 503);
    const r = await call('/auth/v1/admin/generate_link', { method: 'POST', body: JSON.stringify({ type: 'magiclink', email: mail, redirect_to: redirect }) });
    if (!r.ok) return json({ ok: true, existe: false });
    const d = await r.json().catch(() => ({}));
    const lien = d.action_link || d.properties?.action_link;
    if (!lien) return json({ error: 'envoi_impossible' }, 502);
    await insert('liens_connexion', { ip_hash: ipHash, email_hash: h }).catch(() => {});
    const prenom = d.user_metadata?.first_name || d.user?.user_metadata?.first_name || '';
    const ok = await email(mail, 'Ton lien pour te connecter à la Maison Lamia Femme Berbère',
      `<div style="font-family:Georgia,serif;color:#3b2f33;max-width:560px"><h2 style="font-weight:normal;color:#8a1024">Bonjour${prenom ? ` ${esc(prenom)}` : ''} !</h2><p>Clique sur ce bouton pour entrer dans ton espace, sans mot de passe :</p><p><a href="${esc(lien)}" style="display:inline-block;padding:12px 22px;background:#8a1024;color:#fff;border-radius:999px;text-decoration:none">Me connecter</a></p><p style="font-size:13px">Ce lien marche une seule fois et pendant une heure. Une fois connecté·e, tu peux choisir un nouveau mot de passe dans ton espace.</p><p style="font-size:13px">Tu n’as rien demandé ? Ignore simplement cet email.</p></div>`,
      `Bonjour${prenom ? ` ${prenom}` : ''} !\n\nPour entrer dans ton espace sans mot de passe, ouvre ce lien (valable une heure, une seule fois) :\n${lien}\n\nTu n’as rien demandé ? Ignore cet email.`, true).catch(() => false);
    return ok ? json({ ok: true, existe: true }) : json({ error: 'envoi_impossible' }, 502);
  }

  // ---------------------------------------------------------------- dépôt (sans compte)
  if (action === 'annonce_deposer') {
    if (clean(b.website, 200)) return json({ ok: true, annonce_id: null, uploads: [] });
    if (b.majeur !== true || b.publication !== true) return json({ error: 'consent_required' }, 400);
    // « Profil créé en live avec Lamia » : formulaire allégé, la fiche existe déjà dans son outil.
    const live = b.live === true;
    const avecPiece = (Array.isArray(b.medias) ? b.medias : []).some((f) => f?.role === 'identite');
    if (avecPiece && b.identite_ok !== true) return json({ error: 'consent_required' }, 400);
    const prenom = clean(b.prenom, 60), ville = clean(b.ville, 80), pays = clean(b.pays, 60);
    const mail = clean(b.email, 254).toLowerCase();
    const profil = clean(b.profil, 1500), recherche = clean(b.recherche, 1500);
    const genre = b.genre === 'homme' ? 'homme' : b.genre === 'femme' ? 'femme' : null;
    // Une date saisie est obligatoire ; un âge ne prouve pas le jour des 18 ans.
    const naissance = verifierNaissance(b.birth_date, now());
    if (!naissance.ok) return json({ error: naissance.error }, 400);
    const birth = b.birth_date, age = naissance.age;
    if (!prenom) return json({ error: 'missing_name' }, 400);
    if (!genre) return json({ error: 'missing_genre' }, 400);
    if (age === null || age > 99) return json({ error: 'invalid_birth_date' }, 400);
    if (age < 18) return json({ error: 'mineur' }, 400);
    // Inscription en 2 étapes (29 déc. 2026) : ville et pays se complètent ensuite dans « Compléter mon profil ».
    if (!live && b.inscription_version !== 2 && (!ville || !O.pays.includes(pays))) return json({ error: 'missing_lieu' }, 400);
    if (pays && !O.pays.includes(pays)) return json({ error: 'missing_lieu' }, 400);
    const matching = choixPropres(b.matching || {});
    // Ville, région et région d'origine obligatoires dans l'inscription en 2 étapes (29 déc. 2026).
    if (!live && b.inscription_version === 2 && (!ville || clean(b.matching?.regionResidence, 80).length < 2 || clean(b.matching?.villageOrigine, 80).length < 2)) return json({ error: 'lieux_requis' }, 400);
    if ([1, 2, 3].includes(b.inscription_version)) {
      // Aucun refus implicite pour les critères qui seront demandés plus tard.
      for (const k of Object.keys(matching)) if (!Object.hasOwn(b.matching || {}, k)) delete matching[k];
      matching.inscriptionVersion = 1;
    }
    if (live && clean(b.tiktok_live, 200)) matching.tiktokLive = clean(b.tiktok_live, 200);
    // L'email du compte suffit pour joindre la personne. Le lien de réseau social est facultatif ;
    // si elle choisit de donner un numéro de téléphone à la place, il doit être valide.
    const tel = b.sans_reseau === true ? telephoneNormal(b.telephone) : '';
    if (b.sans_reseau === true) { delete matching.contactReseau; if (!tel) return json({ error: 'telephone_invalide' }, 400); }
    // Version 3 (1er janv. 2027) : l'origine se complète juste après l'inscription, avant le premier match.
    if (b.inscription_version !== 3 && !matching.origineTags.length) return json({ error: 'origine_requise' }, 400);
    if (!EMAIL.test(mail)) return json({ error: 'invalid_email' }, 400);
    // Les deux textes se complètent plus tard : vides à l'inscription, c'est permis ; commencés, 20 caractères au moins.
    if (!live && [profil, recherche].some((t) => t && t.length < 20)) return json({ error: 'textes_courts' }, 400);
    if (!texteCredible(profil) || !texteCredible(recherche)) return json({ error: 'textes_illisibles' }, 400);
    const { files, error } = verifierMedias(b.medias);
    if (error) return json({ error }, 400);
    // Chaque profil est lié à un compte (pour pouvoir le modifier) : connecté, ou compte créé avec cet email.
    // Compte obligatoire AVANT le formulaire : il faut être connecté(e), et le profil prend l'email du compte.
    if (!user?.email) return json({ error: 'compte_requis' }, 401);
    if (String(user.email).toLowerCase() !== mail) return json({ error: 'compte_autre_email' }, 400);
    const dejaLa = await read(`/rest/v1/annonces?email=eq.${encodeURIComponent(mail)}&status=in.(a_verifier,publiee)&select=id&limit=1`).catch(() => []);
    if (dejaLa.length) return json({ error: 'deja_profil' }, 409);
    // Le même lien de réseau social a déjà servi à un profil du site : pas de doublon.
    const lienH = normLien(matching.contactReseau) ? empreinteLien(normLien(matching.contactReseau)) : null;
    if (lienH) { const [d] = await read(`/rest/v1/annonces?lien_h=eq.${lienH}&status=in.(a_verifier,publiee)&select=id&limit=1`).catch(() => []); if (d) return json({ error: 'deja_profil_lien' }, 409); }
    // Le profil existe-t-il déjà dans l'outil de Lamia (créé en live ou en message privé) ? Recherche par empreinte des liens.
    let outilId = null;
    const empreintes = [...new Set([b.tiktok_live, matching.contactReseau].map(normLien).filter(Boolean).map(empreinteLien))];
    if (empreintes.length) { const [t] = await read(`/rest/v1/outil_tiktok?h=in.(${empreintes.join(',')})&select=outil_id&limit=1`).catch(() => []); outilId = t?.outil_id || null; }
    const since = encodeURIComponent(new Date(now().getTime() - 86400e3).toISOString());
    const recentes = await read(`/rest/v1/annonces?ip_hash=eq.${ipHash}&created_at=gte.${since}&select=id&limit=4`).catch(() => []);
    if (recentes.length >= 3) return json({ error: 'rate_limited' }, 429);
    const amin = Number.parseInt(b.age_min, 10), amax = Number.parseInt(b.age_max, 10);
    if (b.inscription_version === 1 && (!(amin >= 18 && amin <= amax && amax <= 99) || !matching.zoneGeo || recherche.length < 20)) return json({ error: 'recherche_incomplete' }, 400);
    if (Number.parseInt(b.interet_ref, 10) > 0) matching.interetSouhaite = Number.parseInt(b.interet_ref, 10);
    let annonce;
    try { annonce = await insert('annonces', {
      prenom, genre, birth_date: birth, ville: ville || '', pays: pays || '', email: mail, phone: tel || null, user_id: user.id, live_declare: live, outil_id: outilId, lien_h: lienH,
      situation: matching.situation || null, matching, profil, recherche,
      age_min: amin >= 18 && amin <= 99 ? amin : null, age_max: amax >= 18 && amax <= 99 ? amax : null, ip_hash: ipHash,
      anonyme_ok: b.anonyme_ok === true, photo_partage: b.photo_partage === true, photo_partage_at: b.photo_partage === true ? now().toISOString() : null,
    }); } catch { return json({ error: 'enregistrement' }, 500); }
    // Le souhait est conservé pour Lamia ; aucun intérêt ni email à autrui avant validation humaine.
    const uploads = [];
    let n = 0;
    for (const f of files) {
      n += 1;
      const path = `${annonce.id}/${f.kind}-${n}.${EXT[f.mime]}`;
      const r = await call(`/storage/v1/object/upload/sign/${BUCKET}/${path}`, { method: 'POST', body: '{}' });
      if (!r.ok) throw new Error(`sign ${r.status}`);
      const { url } = await r.json();
      await insert('annonce_files', { annonce_id: annonce.id, kind: f.kind, storage_path: path, mime: f.mime, size_bytes: f.size, position: n });
      uploads.push({ url: `${DATABASE_URL}/storage/v1${url}`, type: f.mime });
    }
    await noterPrenom(user.id, prenom);
    await noterCompte(user.id, annonce).catch(() => {});
    return json({ ok: true, annonce_id: annonce.id, token: jetonAnnonce(env, annonce.id, 'envoi'), uploads });
  }

  if (action === 'annonce_finaliser') {
    const id = clean(b.annonce_id, 40);
    if (!UUID.test(id) || !jetonAnnonceValide(env, id, b.token, 'envoi')) return json({ error: 'forbidden' }, 403);
    const [a] = await read(`/rest/v1/annonces?id=eq.${id}&select=*`);
    if (!a) return json({ error: 'not_found' }, 404);
    if (a.status !== 'brouillon') {
      let aCompleter = [];
      if (a.status === 'a_verifier' && !a.test) {
        const medias = await read(`/rest/v1/annonce_files?annonce_id=eq.${id}&select=id,kind,storage_path`);
        aCompleter = correctionPhotosEnCours(a) ? ['photos signalées à remplacer'] : [...manquesProfil(a, medias), ...incompletPourMatcher(a)];
      }
      return json({ ok: true, deja: true, ref: a.ref, statut: a.status, en_ligne: a.status === 'publiee' && !a.pause_at && !a.bloque_at && a.photos_moderation?.etat !== 'suspendu', a_completer: aCompleter });
    }
    const files = await read(`/rest/v1/annonce_files?annonce_id=eq.${id}&select=id,kind,storage_path`);
    const r = await call(`/storage/v1/object/list/${BUCKET}`, { method: 'POST', body: JSON.stringify({ prefix: `${id}/`, limit: 20 }) });
    const presents = new Set(r.ok ? (await r.json()).map((o) => `${id}/${o.name}`) : []);
    const manquants = files.filter((f) => !presents.has(f.storage_path));
    if (manquants.length) return json({ error: 'upload_failed' }, 400);
    await patch('annonces', `id=eq.${id}`, { status: 'a_verifier', submitted_at: now().toISOString() });
    if (brouillonServeur && a.user_id) await call(`/rest/v1/inscription_brouillons?user_id=eq.${a.user_id}`, { method: 'DELETE' }).catch(() => {});
    const auto = await diagnostiquerDossier({ ...a, status: 'a_verifier' }, files).catch(() => ({ valide: false, manques: [] }));
    // Email de bienvenue à jour (Lamia, 14 déc. 2026) : plus d'« outil de matching » ni de lien de retrait ;
    // il dit si le profil est déjà en ligne dans l'appli ou ce qu'il reste à faire.
    const idPiece = files.some((f) => f.kind === 'identite') ? '<p>Ta pièce d’identité n’est jamais montrée aux autres membres : elle est supprimée dès la vérification faite.</p>' : '';
    const enLigne = auto.valide === true;
    const corps = enLigne
      ? `<p>Ton profil n° ${a.ref} est en ligne dans l’application TAYRI. Tu peux dès maintenant découvrir les profils et envoyer tes cœurs : quand c’est réciproque, votre discussion s’ouvre.</p><p><a href="${SITE}/rencontres/swipe/" style="display:inline-block;background:#3b2f6b;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none">Découvrir les profils</a></p>`
      : `<p>Ton profil n° ${a.ref} est bien arrivé. Lamia l’examine avant sa publication dans TAYRI.</p><p>Pour aller plus vite, vérifie que ton profil est complet (2 photos, ce que tu recherches, ta situation) : <a href="${SITE}/mon-espace/#completer">Compléter mon profil</a></p>`;
    await email(a.email, enLigne ? `Ton profil n° ${a.ref} est en ligne sur TAYRI` : `Ton profil n° ${a.ref} est bien arrivé chez Lamia`,
      `<div style="font-family:Georgia,serif;color:#3b2f33;max-width:560px"><h2 style="font-weight:normal;color:#9c6b78">Merci ${esc(salutDe(a))} !</h2>${corps}${idPiece}<p style="font-size:13px">Ton espace : ${SITE}/mon-espace/ — tu peux y modifier ton profil, le mettre en pause ou supprimer ton compte et toutes tes données quand tu veux.</p></div>`,
      `Merci ${salutDe(a)} !\n\n${enLigne ? `Ton profil n° ${a.ref} est en ligne dans l’application TAYRI. Découvre les profils : ${SITE}/rencontres/swipe/` : `Ton profil n° ${a.ref} est bien arrivé. Lamia l’examine avant sa publication dans TAYRI. Complète-le ici : ${SITE}/mon-espace/#completer`}\n\nTon espace (modifier, mettre en pause, supprimer ton compte) : ${SITE}/mon-espace/`).catch(() => false);
    const demandes = await read(`/rest/v1/annonce_interets?demandeur_id=eq.${id}&select=cible_ref`).catch(() => []);
    await alerter({ titre: demandes.length ? `Match demandé · n° ${a.ref} → n° ${demandes.map((d) => d.cible_ref).join(', ')}` : `Nouveau profil · n° ${a.ref} : vérifie ses photos`, lignes: [auto.manques.length ? `À vérifier : ${auto.manques.join(', ')}` : '', `${a.prenom}, ${a.genre === 'femme' ? 'une femme' : 'un homme'} de ${ageAu(a.birth_date, now())} ans${a.ville ? `, ${a.ville}` : ''}${a.pays ? ` (${a.pays})` : ''}`, a.live_declare ? (a.outil_id ? 'Profil créé en live : fiche retrouvée dans ton outil (3 mises en relation offertes)' : 'Dit avoir créé son profil en live : fiche pas retrouvée, vérifie son pseudo TikTok') : a.outil_id ? 'Ce profil existe déjà dans ton outil (même lien de réseau social) : il y est relié' : '', demandes.length ? `Intéressé(e) par le profil n° ${demandes.map((d) => d.cible_ref).join(', ')}` : '', 'Dans ton espace Confidences, onglet Annonces'].filter(Boolean), lien: '/confidences-lamia/#annonces', tag: 'annonce' }).catch(() => {});
    return json({ ok: true, ref: a.ref, en_ligne: enLigne, statut: enLigne ? 'publiee' : 'a_verifier', a_completer: auto.manques });
  }

  // ---------------------------------------------------------------- annonces publiées (lecture publique)
  // Profils anonymes du Patio : ni prénom, ni photo, ni ville, ni contact. Seulement ceux que Lamia a choisi d'afficher.
  if (action === 'annonces_publiques') {
    // Même liste pour tous les visiteurs : gardée 2 minutes en mémoire (208 échecs 502 en 24 h le 17 nov. 2026, base saturée).
    const enLigne = Boolean(globalThis.process?.env?.VERCEL);
    if (!enLigne) return json({ ok: true, annonces: await listePublique() });
    const c = globalThis.__lfbPubliques;
    if (c && Date.now() - c.t < 120e3) return json({ ok: true, annonces: await c.p });
    const p = listePublique();
    globalThis.__lfbPubliques = { t: Date.now(), p };
    try { return json({ ok: true, annonces: await p }); } catch (err) { globalThis.__lfbPubliques = c && Date.now() - c.t < 600e3 ? c : null; if (c) return json({ ok: true, annonces: await c.p }); throw err; }
  }
  // Profils de test (Lamia) : jamais montrés au public, seulement à un profil de test.
  // Les critères recherchés, affichés sur la carte du swipe (Lamia, 16 nov. 2026). « Pas important » et les cases non cochées ne s'affichent pas.
  // Déclarées en « function » (hissées) : la liste publique est servie plus haut dans le fichier (panne du 16 au 17 nov. 2026).
  function utile(v) { return v && !/^pas important$/i.test(String(v)) ? String(v) : ''; }
  function chercheDe(m = {}) { return ({ religion: utile(m?.religionRecherche), pratique: utile(m?.pratiqueRecherche), etudes: utile(m?.etudesRecherche), origines: (m?.origineRechercheTags || []).slice(0, 6), kabyle: m?.kabyleUniquement === true, enfants: m?.accepteEnfants === true, divorce: m?.accepteDivorce === true, veuf: m?.accepteVeuf === true }); }
  async function listePublique({ tests = false, voitDiscrets = null } = {}) {
    // Photos refusées (profil suspendu) : jamais dans le swipe, même si le statut est resté « publiée » (29 nov. 2026).
    const list = await read(`/rest/v1/annonces?status=eq.publiee&visible_anonyme=eq.true&anonyme_ok=eq.true&en_match=eq.false&pause_at=is.null&photos_refusees_at=is.null&test=eq.${tests}&select=discret_at,ref,genre,birth_date,ville,pays,situation,matching,profil,recherche,age_min,age_max,published_at,identite_verifiee_at,recommande_at,moderateur_at,avant_jusqu_a,fiche_ref,outil_id,user_id&order=published_at.desc&limit=500`);
    const cohortes = await cohortesParCompte(list.map(a => a.user_id));
    // Une ancienne référence ne conserve pas l'ancienne cohorte de son compte.
    const courants = list.filter(a => !a.user_id || (cohortes.get(a.user_id) ?? (a.test === true)) === tests);
    const statuts = await statutsParUser();
    // Mode discret (Prestige, 8 déc. 2026) : montré seulement aux personnes que ce membre a choisies (voitDiscrets),
    // et seulement tant qu'il est abonné Prestige. Sa fiche du live, s'il en a une, suit la même règle.
    const discrets = courants.filter((a) => a.discret_at && a.user_id && statuts.get(a.user_id) === 'prestige' && !voitDiscrets?.has(a.ref));
    const cachesDiscrets = new Set(discrets.flatMap((a) => [a.ref, a.fiche_ref].filter(Boolean)));
    const secteurDe = (m) => sansContact(clean([m?.zoneGeo, m?.paysRechercheDetail, m?.regionRechercheDetail].filter(Boolean).join(' · '), 120));
    // Lieux (29 déc. 2026) : ville, région et région d'origine servent au filtre côté serveur ; la ville n'est jamais envoyée.
    for (const a of courants) LIEUX.set(a.ref, { ville: a.ville || '', region: a.matching?.regionResidence || '', origine: a.matching?.villageOrigine || '' });
    // Pas proposé tant que l'essentiel manque (religion, études, situation, âge recherché).
    return courants.filter((a) => !essentielManquant(a).length).map((a) => ({
      ref: a.ref, recommande: Boolean(a.recommande_at), moderateur: false, statut: (a.user_id && statuts.get(a.user_id)) || '', en_avant: Boolean(a.avant_jusqu_a && new Date(a.avant_jusqu_a) > now()), genre: a.genre, age: ageAu(a.birth_date, now()), pays: a.pays, situation: a.situation,
      enfants: a.matching?.enfants || '', etudes: a.matching?.niveauEtudeCategorie || '', origine: a.matching?.origineTags || [],
      caracteristiques: a.matching?.caracteristiques || [], profil: sansContact(a.profil), recherche: sansContact(a.recherche), age_min: a.age_min, age_max: a.age_max, piece_identite: Boolean(a.identite_verifiee_at),
      religion: a.matching?.religion || '', pratique: a.matching?.pratique || '', religion_texte: sansContact(a.matching?.religionTexte || ''), metier: sansContact(clean(a.matching?.profession, 80)) || '', mode_vie: a.matching?.hygieneVie || [], autres: sansContact(a.matching?.autresModeVie || ''), secteur: secteurDe(a.matching) || null,
      cherche: chercheDe(a.matching),
    })).filter((p) => !cachesDiscrets.has(p.ref)).concat(tests ? [] : (await profilsOutilPublics()).filter((p) => !cachesDiscrets.has(p.ref)));
  }

  // ---------------------------------------------------------------- retrait par la personne (lien reçu par email)
  if (action === 'annonce_retirer') {
    const id = clean(b.annonce_id, 40);
    if (!UUID.test(id) || !jetonAnnonceValide(env, id, b.token)) return json({ error: 'forbidden' }, 403);
    const files = await read(`/rest/v1/annonce_files?annonce_id=eq.${id}&select=id,storage_path`);
    await effacer(files);
    await patch('annonces', `id=eq.${id}`, { status: 'retiree', visible_anonyme: false, email: 'retiree@annonce.invalid', phone: null, profil: 'Annonce retirée par son autrice ou son auteur.', recherche: 'Annonce retirée par son autrice ou son auteur.' });
    return json({ ok: true });
  }

  // ---------------------------------------------------------------- mon profil (personne connectée)
  // Une seule fois par annonce : « ton annonce est publiée, n° X » et, sans accord, la demande d'accord.
  const notifierParutions = async () => {
    const champs = 'select=id,ref,user_id,email,genre,prenom,fiche_ref,outil_id,anonyme_ok';
    const parues = await read(`/rest/v1/annonces?status=eq.publiee&visible_anonyme=eq.true&test=eq.false&parue_notifiee_at=is.null&${champs}&limit=50`).catch(() => []);
    for (const a of parues) {
      await patch('annonces', `id=eq.${a.id}`, { parue_notifiee_at: now().toISOString() });
      await prevenirMembre(a, { titre: `{A}, ton annonce n° ${a.ref} est publiée`, texte: `Ton annonce n° ${a.ref} est visible sur le site, de façon anonyme : sans prénom, photo, ville ni contact. Tu peux la modifier quand tu veux avec « Modifier mon annonce ».`, bouton: 'Voir mon espace' }).catch(() => {});
    }
    const sans = await read(`/rest/v1/annonces?status=eq.publiee&anonyme_ok=eq.false&test=eq.false&accord_demande_at=is.null&bloque_at=is.null&${champs}&limit=50`).catch(() => []);
    let demandes = 0;
    for (const a of sans) {
      const fiche = a.user_id ? (await read(`/rest/v1/profils_outil?user_id=eq.${a.user_id}&visible=eq.true&select=ref&limit=1`).catch(() => [])).length > 0 : false;
      await patch('annonces', `id=eq.${a.id}`, { accord_demande_at: now().toISOString() });
      if (fiche || a.fiche_ref || a.outil_id) continue; // une fiche la représente déjà
      await prevenirMembre(a, { titre: `{A}, veux-tu que ton annonce soit visible ?`, texte: `Ton profil n° ${a.ref} est validé, mais il n’est pas affiché : tu n’as pas donné ton accord. Si tu veux qu’il apparaisse de façon anonyme (sans prénom, photo, ville ni contact), réponds dans ton espace. Sans réponse, il reste masqué.`, bouton: 'Répondre', lien: '/mon-espace/#affichage' }).catch(() => {});
      demandes += 1;
    }
    return { parues: parues.length, demandes };
  };
  // Comptes créés sans annonce : une seule relance, annulée si la personne a créé son annonce entre-temps.
  const relancerComptes = async () => {
    const liste = await read('/rest/v1/relances_compte?envoyee_at=is.null&select=user_id,email,prenom&limit=60').catch(() => []);
    let envoyees = 0;
    for (const r of liste) {
      await patch('relances_compte', `user_id=eq.${r.user_id}`, { envoyee_at: now().toISOString() });
      const [a] = await read(`/rest/v1/annonces?or=(user_id.eq.${r.user_id},email.eq.${encodeURIComponent(String(r.email).toLowerCase())})&status=in.(a_verifier,publiee)&select=ref&limit=1`).catch(() => []);
      const [f] = await read(`/rest/v1/profils_outil?user_id=eq.${r.user_id}&select=ref&limit=1`).catch(() => []);
      if (a || f) continue;
      await prevenirMembre({ user_id: r.user_id, email: r.email, prenom: r.prenom }, { titre: '{A}, ton annonce t’attend', texte: 'Ton compte TAYRI est créé, mais tu n’as pas encore d’annonce. Crée-la en quelques minutes : c’est elle qui te permet de swiper et de recevoir des propositions. Elle reste anonyme, sans prénom, photo, ville ni contact.', bouton: 'Créer une annonce', lien: '/rencontres/#confier', pied: 'Si tu n’en veux pas, ne fais rien : tu ne recevras pas d’autre rappel.' }).catch(() => {});
      envoyees += 1;
    }
    return envoyees;
  };
  const monProfil = async ({ strict = false } = {}) => {
    if (!user?.id || !user?.email) return null;
    try {
      // L'identifiant de compte prime toujours sur l'email, qui peut avoir été
      // réutilisé après un ancien compte. Un profil déjà lié n'est jamais repris.
      const [propre] = await read(`/rest/v1/annonces?user_id=eq.${user.id}&status=in.(a_verifier,publiee,refusee)&select=*&order=submitted_at.desc&limit=1`);
      if (propre) return propre.user_id === user.id ? propre : null;
      if (!user.email_confirmed_at && !user.confirmed_at) return null;
      const mail = String(user.email).trim().toLowerCase(), e = encodeURIComponent(mail);
      const [ancien] = await read(`/rest/v1/annonces?user_id=is.null&email=eq.${e}&status=in.(a_verifier,publiee,refusee)&select=*&order=submitted_at.desc&limit=1`);
      if (!ancien || ancien.user_id != null || String(ancien.email || '').trim().toLowerCase() !== mail) return null;
      const r = await call(`/rest/v1/annonces?id=eq.${ancien.id}&user_id=is.null&email=eq.${e}&select=*`, {
        method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ user_id: user.id }),
      });
      if (!r?.ok) throw new Error('profil_indisponible');
      const rows = await r.json();
      if (!Array.isArray(rows) || rows.length !== 1 || rows[0].id !== ancien.id || rows[0].user_id !== user.id) throw new Error('proprietaire_profil_non_confirme');
      return rows[0];
    } catch (e) { if (strict) throw e; return null; }
  };
  const soldeReinvitations = async () => {
    const n = Number((await abonnementDe(user.email, { env })).unites?.reinvitation);
    return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  };
  // Ces contrôles précèdent tout débit. Une panne de lecture ne vaut jamais permission de recontacter.
  const contextesReinvitations = new Map();
  const contexteReinvitation = (a) => {
    if (!contextesReinvitations.has(a.id)) contextesReinvitations.set(a.id, (async () => {
      let panne = null;
      const strictRead = async (path) => { try { return await read(path); } catch (e) { panne = e; throw e; } };
      const fiches = await strictRead(`/rest/v1/profils_outil?user_id=eq.${a.user_id}&select=ref`);
      const refs = [...new Set([a.ref, a.fiche_ref, ...fiches.map((f) => f.ref)].filter(Boolean))];
      const [caches, dematches] = await Promise.all([refsCachees({ read: strictRead }, refs), refsDematchees({ read: strictRead }, refs)]);
      if (panne) throw panne;
      return { refs, exclus: new Set([...caches, ...dematches]) };
    })());
    return contextesReinvitations.get(a.id);
  };
  const cibleReinvitationActive = (a, cible) => Boolean(cible?.user_id && cible.status === 'publiee' && !cible.pause_at && !cible.bloque_at && !cible.photos_refusees_at && cible.photos_moderation?.etat !== 'suspendu' && Boolean(cible.test) === Boolean(a.test) && cible.user_id !== user.id);
  const cibleReinvitation = async (a, ref) => {
    if (!(await memeCohorte(a, ref))) return null;
    const contexte = await contexteReinvitation(a);
    if (contexte.refs.includes(ref) || contexte.exclus.has(ref)) return null;
    let cible;
    if (ref < REF_OUTIL) {
      [cible] = await read(`/rest/v1/annonces?ref=eq.${ref}&select=id,ref,user_id,status,pause_at,bloque_at,test,prenom,genre,email,photos_refusees_at,photos_moderation`);
    } else {
      const [fiche] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&select=ref,user_id,visible,retire_at,pause_at,genre`);
      if (!fiche?.visible || fiche.retire_at || fiche.pause_at || !fiche.user_id) return null;
      [cible] = await read(`/rest/v1/annonces?user_id=eq.${fiche.user_id}&select=id,ref,user_id,status,pause_at,bloque_at,test,prenom,genre,email,photos_refusees_at,photos_moderation&order=submitted_at.desc&limit=1`);
    }
    return cibleReinvitationActive(a, cible) ? cible : null;
  };
  // L'historique peut contenir des centaines de refus : disponibilité en lots, contrôles complets lors de l'envoi.
  const refsReinvitables = async (a, interets) => {
    const out = new Set();
    if (a.user_id !== user.id || a.status !== 'publiee' || a.pause_at || a.bloque_at) return out;
    const candidats = [...new Set(interets.filter(refusReinvitable).map((i) => i.cible_ref))];
    if (!candidats.length) return out;
    const contexte = await contexteReinvitation(a);
    const refs = candidats.filter((r) => !contexte.refs.includes(r) && !contexte.exclus.has(r));
    const lireLots = async (ids, chemin) => {
      const lots = [];
      for (let i = 0; i < ids.length; i += 100) lots.push(read(chemin(ids.slice(i, i + 100).join(','))));
      return (await Promise.all(lots)).flat();
    };
    const champs = 'ref,user_id,status,pause_at,bloque_at,test,photos_refusees_at,photos_moderation';
    const [annonces, fiches] = await Promise.all([
      lireLots(refs.filter((r) => r < REF_OUTIL), (liste) => `/rest/v1/annonces?ref=in.(${liste})&select=${champs}`),
      lireLots(refs.filter((r) => r >= REF_OUTIL), (liste) => `/rest/v1/profils_outil?ref=in.(${liste})&select=ref,user_id,visible,retire_at,pause_at`),
    ]);
    for (const c of annonces) if (cibleReinvitationActive(a, c)) out.add(c.ref);
    const actives = fiches.filter((f) => f.visible && !f.retire_at && !f.pause_at && f.user_id);
    const comptes = await lireLots([...new Set(actives.map((f) => f.user_id))], (liste) => `/rest/v1/annonces?user_id=in.(${liste})&select=${champs}`);
    const users = new Set(comptes.filter((c) => cibleReinvitationActive(a, c)).map((c) => c.user_id));
    for (const f of actives) if (users.has(f.user_id)) out.add(f.ref);
    return out;
  };
  const identitesInterets = async (references) => {
    const refs = [...new Set(references.filter((r) => Number.isSafeInteger(r) && r > 0))], out = new Map();
    const requetes = [];
    for (const [table, numeros] of [['annonces', refs.filter((r) => r < REF_OUTIL)], ['profils_outil', refs.filter((r) => r >= REF_OUTIL)]]) {
      for (let n=0;n<numeros.length;n+=100) requetes.push(read(`/rest/v1/${table}?ref=in.(${numeros.slice(n,n+100).join(',')})&select=ref,user_id`));
    }
    for (const row of (await Promise.all(requetes)).flat()) if (row.user_id) out.set(row.ref, row.user_id);
    return out;
  };
  const familleInteret = async (ref) => {
    const identites = await identitesInterets([ref]), uid = identites.get(ref);
    if (!uid) return [ref];
    const [ann, fiches] = await Promise.all([read(`/rest/v1/annonces?user_id=eq.${uid}&select=ref`), read(`/rest/v1/profils_outil?user_id=eq.${uid}&select=ref`)]);
    return [...new Set([ref,...ann.map((x)=>x.ref),...fiches.map((x)=>x.ref)])];
  };
  // Une fiche qui ne contient qu'un âge ne crée jamais de date approximative.
  // Son propriétaire renseigne sa date dans le parcours signé de confirmation.
  const profilOuFicheLive = () => monProfil();
  async function creerProfilDepuisFiche(f, naissance) {
    if (!verifierNaissance(naissance, now()).ok) return null;
    const t = now();
    // La finale contrôle le compte, la date et les 2 photos avant l’activation.
    await insert('annonces', {
      status: 'a_verifier', prenom: clean(user.user_metadata?.first_name, 60) || 'Membre', genre: f.genre,
      birth_date: naissance, ville: clean(f.ville, 80), pays: clean(f.pays, 60),
      profil: sansContact(clean(f.profil, 1500)), recherche: sansContact(clean(f.recherche, 1500)),
      age_min: f.age_min >= 18 && f.age_min <= 99 ? f.age_min : null, age_max: f.age_max >= 18 && f.age_max <= 99 ? f.age_max : null,
      email: String(user.email).toLowerCase(), user_id: user.id, outil_id: f.outil_id, fiche_ref: f.ref,
      live_declare: true, anonyme_ok: true, visible_anonyme: false, situation: clean(f.situation, 40) || null,
      submitted_at: t.toISOString(), published_at: null,
      matching: { religion: f.religion || '', pratique: f.pratique || '', religionRecherche: f.religion_recherche || '', pratiqueRecherche: f.pratique_recherche || '', enfants: f.enfants || '', origineTags: f.origine || [], caracteristiques: f.caracteristiques || [], hygieneVie: f.mode_vie || [], niveauEtudeCategorie: f.etudes || '', zoneGeo: f.secteur || '' },
    }).catch(() => null); // deux onglets en même temps : l'index unique refuse le second, et la relecture trouve le premier
    const [a] = await read(`/rest/v1/annonces?user_id=eq.${user.id}&status=in.(a_verifier,publiee)&select=*&order=submitted_at.desc&limit=1`);
    return a || null;
  }
  // Le lien de la fiche autorise seulement le dépôt des photos de son propriétaire.
  // Il ne confirme pas la fiche et ne publie jamais son profil de rencontre.
  async function profilPourPhotosFiche() {
    if (b.n == null && b.t == null) return { profil: await profilOuFicheLive(), parcoursFiche: false };
    if (!user?.id) return { erreur: json({ error: 'login_required' }, 401) };
    if (!user.email_confirmed_at && !user.confirmed_at) return { erreur: json({ error: 'email_non_confirme' }, 403) };
    const naissance = verifierNaissance(b.birth_date, now());
    if (!naissance.ok) return { erreur: json({ error: naissance.error }, 400) };
    const ref = Number(b.n);
    if (!Number.isSafeInteger(ref) || ref < REF_OUTIL || !jetonAnnonceValide(env, `outil-${ref}`, b.t, 'confirmer')) return { erreur: json({ error: 'lien_invalide' }, 403) };
    try {
      const [f] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&select=*&limit=1`);
      if (!f || f.retire_at || f.effacement_at || f.bloque_at || f.pause_at) return { erreur: json({ error: 'fiche_retiree' }, 409) };
      if (f.user_id !== user.id) return { erreur: json({ error: 'deja_liee' }, 409) };
      let [a] = await read(`/rest/v1/annonces?user_id=eq.${user.id}&select=*&order=submitted_at.desc&limit=1`);
      if (!a) {
        if (!['femme', 'homme'].includes(f.genre)) return { erreur: json({ error: 'fiche_incomplete' }, 409) };
        a = await creerProfilDepuisFiche(f, b.birth_date);
      }
      if (a?.user_id !== user.id || a.bloque_at || !['a_verifier', 'publiee'].includes(a.status)) return { erreur: json({ error: 'profil_inactif' }, 409) };
      if (a.fiche_ref && Number(a.fiche_ref) !== ref || a.outil_id && a.outil_id !== f.outil_id) return { erreur: json({ error: 'fiche_deja_associee' }, 409) };
      if (a.status === 'a_verifier' && !a.fiche_ref) {
        // Marqueur durable : le cron ne doit pas republier automatiquement ce parcours.
        // Une ancienne association ne peut jamais être remplacée par ce formulaire.
        const association = await patch('annonces', `id=eq.${a.id}&user_id=eq.${user.id}&status=eq.a_verifier&fiche_ref=is.null&outil_id=${a.outil_id ? `eq.${encodeURIComponent(a.outil_id)}` : 'is.null'}`, { fiche_ref: ref, ...(f.outil_id ? { outil_id: f.outil_id } : {}) });
        if (association?.ok === false) return { erreur: json({ error: 'temporary_failure' }, 503) };
        const [associee] = await read(`/rest/v1/annonces?id=eq.${a.id}&select=*&limit=1`);
        if (associee?.user_id !== user.id || Number(associee.fiche_ref) !== ref || associee.outil_id && associee.outil_id !== f.outil_id) return { erreur: json({ error: 'fiche_deja_associee' }, 409) };
        a = associee;
      }
      if (a.birth_date !== b.birth_date) {
        const r = await call(`/rest/v1/annonces?id=eq.${a.id}&user_id=eq.${user.id}&birth_date=${a.birth_date ? `eq.${a.birth_date}` : 'is.null'}&status=in.(a_verifier,publiee)`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ birth_date: b.birth_date }) });
        if (!r?.ok) return { erreur: json({ error: 'temporary_failure' }, 503) };
        const rows = await r.json();
        if (!Array.isArray(rows) || !rows.some(x => x.id === a.id && x.user_id === user.id && x.birth_date === b.birth_date)) return { erreur: json({ error: 'preference_concurrente' }, 409) };
        a = rows.find(x => x.id === a.id);
      }
      return { profil: a, parcoursFiche: true };
    } catch { return { erreur: json({ error: 'temporary_failure' }, 503) }; }
  }
  // Profil désigné par Lamia (numéro de l'annonce), pour lui ajouter des photos à la place de la personne.
  const profilParRef = async (ref) => {
    const n = Number(ref);
    if (!Number.isSafeInteger(n) || n <= 0) return null;
    const [a] = await read(`/rest/v1/annonces?ref=eq.${n}&select=*&limit=1`).catch(() => []);
    return a || null;
  };
  const mesMedias = async (a) => read(`/rest/v1/annonce_files?annonce_id=eq.${a.id}&kind=in.(photo,video)&select=id,kind,storage_path,position,mime,created_at`);
  // En cas de panne de lecture, on ne bloque personne.
  const manqueMedias = async (a) => { if (a.test || gracePhotos(a)) return false; if (a.photos_refusees_at) return true; try { return !mediasSuffisants(await mesMedias(a)); } catch { return false; } };
  if (action === 'annonce_remplacer_photo' || action === 'annonce_remplacer_photo_finir') {
    return remplacerPhoto(action, b, { user, env, profil: () => monProfil({ strict: true }), medias: mesMedias, verifierMedias, call, now,
      apres: (a) => verifierPhotosRecues(a, false, true) });
  }
  // Le membre peut retirer les seules photos signalées, puis envoyer leurs remplaçantes.
  if (action === 'annonce_photo_retirer') {
    if (!user) return json({ error: 'login_required' }, 401);
    const a = await monProfil();
    if (!a || !UUID.test(String(b.photo_id)) || !correctionPhotosEnCours(a) || !a.photos_moderation.terminee_at || !a.photos_moderation.photos.some((p) => p.id === b.photo_id)) return json({ error: 'photo_invalide' }, 403);
    const files = (await mesMedias(a)).filter((f) => f.kind === 'photo' && f.id === b.photo_id);
    try { await retirerPhotos(a, files, call); } catch { return json({ error: 'photo_suppression' }, 502); }
    return json({ ok: true });
  }
  // Photo illisible (format iPhone HEIC que le navigateur ne sait pas afficher) : la personne la retire elle-même pour en envoyer une autre.
  // « Changer cette photo » (9 déc. 2026) : chacun peut retirer une de ses photos pour en envoyer une autre
  // (avant, seules les photos illisibles ou refusées pouvaient être remplacées).
  if (action === 'annonce_photo_illisible' || action === 'annonce_photo_changer') {
    if (!user) return json({ error: 'login_required' }, 401);
    const a = await monProfil();
    if (!a || !UUID.test(String(b.photo_id))) return json({ error: 'photo_invalide' }, 403);
    const files = (await mesMedias(a)).filter((f) => f.kind === 'photo' && f.id === b.photo_id && (action === 'annonce_photo_changer' || /^image\/hei[cf]$/.test(f.mime || '')));
    if (!files.length) return json({ error: 'photo_invalide' }, 403);
    try { await retirerPhotos(a, files, call); } catch { return json({ error: 'photo_suppression' }, 502); }
    return json({ ok: true });
  }
  // Ajouter ses photos depuis son espace, ou juste après avoir confirmé sa fiche du live.
  // Lamia peut aussi les ajouter à la place de la personne (photos reçues sur TikTok ou Facebook) : même règles, par numéro de profil.
  if (action === 'annonce_ajouter_medias' || action === 'annonce_admin_ajouter_medias') {
    const parLamia = action === 'annonce_admin_ajouter_medias';
    if (parLamia ? !(admin && isAdmin(user)) : false) return json({ error: 'forbidden' }, 403);
    if (!parLamia && !user) return json({ error: 'login_required' }, 401);
    const contexte = parLamia ? { profil: await profilParRef(b.ref) } : await profilPourPhotosFiche();
    if (contexte.erreur) return contexte.erreur;
    const a = contexte.profil;
    if (!a) return json({ error: 'pas_de_profil' }, 404);
    if (parLamia && (a.status === 'retiree' || a.bloque_at)) return json({ error: 'profil_inactif' }, 409);
    const deja = (await mesMedias(a)).filter((f) => f.kind === 'photo');
    if (mediasSuffisants(deja)) return json({ ok: true, deja: true, uploads: [] });
    const { files, error } = verifierMedias(b.medias, { optionnel: true });
    if (error) return json({ error }, 400);
    const nouveaux = files.filter((f) => f.kind !== 'identite');
    if (!nouveaux.length || deja.length + nouveaux.length > 2) return json({ error: 'medias_requis', deja: deja.length }, 400);
    const uploads = [], t = now().getTime();
    const occupees = new Set(deja.map((f) => f.position));
    for (const f of nouveaux) {
      const n = [1, 2].find((p) => !occupees.has(p)); occupees.add(n);
      const path = `${a.id}/${f.kind}-${t}-${n}.${EXT[f.mime]}`;
      const r = await call(`/storage/v1/object/upload/sign/${BUCKET}/${path}`, { method: 'POST', body: '{}' });
      if (!r.ok) throw new Error(`sign ${r.status}`);
      const { url } = await r.json();
      await insert('annonce_files', { annonce_id: a.id, kind: f.kind, storage_path: path, mime: f.mime, size_bytes: f.size, position: n });
      uploads.push({ url: `${DATABASE_URL}/storage/v1${url}`, type: f.mime, path });
    }
    return json({ ok: true, uploads });
  }
  // Remplacer une photo à la place de la personne (reçue sur TikTok/Facebook) : on garde l'ancienne tant que la nouvelle n'est pas bien arrivée.
  if (action === 'annonce_admin_remplacer_photo') {
    if (!(admin && isAdmin(user))) return json({ error: 'forbidden' }, 403);
    const a = await profilParRef(b.ref);
    if (!a) return json({ error: 'pas_de_profil' }, 404);
    if (a.status === 'retiree' || a.bloque_at) return json({ error: 'profil_inactif' }, 409);
    const photos = (await mesMedias(a).catch(() => [])).filter((f) => f.kind === 'photo');
    const ancienne = photos.find((f) => f.id === b.photo_id);
    if (!ancienne) return json({ error: 'photo_invalide' }, 400);
    const { files, error } = verifierMedias([{ role: 'media', type: b.type, size: b.size }], { optionnel: true });
    if (error) return json({ error }, 400);
    const f = files[0];
    if (!f || f.kind !== 'photo') return json({ error: 'file_type' }, 400);
    const path = `${a.id}/photo-${now().getTime()}-${ancienne.position}.${EXT[f.mime]}`;
    const r = await call(`/storage/v1/object/upload/sign/${BUCKET}/${path}`, { method: 'POST', body: '{}' });
    if (!r.ok) throw new Error(`sign ${r.status}`);
    const { url } = await r.json();
    await insert('annonce_files', { annonce_id: a.id, kind: 'photo', storage_path: path, mime: f.mime, size_bytes: f.size, position: ancienne.position });
    return json({ ok: true, upload: { url: `${DATABASE_URL}/storage/v1${url}`, type: f.mime, path } });
  }
  if (action === 'annonce_admin_remplacer_photo_finir') {
    if (!(admin && isAdmin(user))) return json({ error: 'forbidden' }, 403);
    const a = await profilParRef(b.ref);
    if (!a) return json({ error: 'pas_de_profil' }, 404);
    const photos = (await mesMedias(a).catch(() => [])).filter((f) => f.kind === 'photo');
    const ancienne = photos.find((f) => f.id === b.photo_id);
    if (!ancienne) return json({ ok: true, deja: true });
    const r = await call(`/storage/v1/object/list/${BUCKET}`, { method: 'POST', body: JSON.stringify({ prefix: `${a.id}/`, limit: 50 }) });
    if (!r.ok) return json({ error: 'upload_failed' }, 502);
    const presents = new Set((await r.json()).map((o) => `${a.id}/${o.name}`));
    const autres = photos.filter((f) => f.id !== ancienne.id && f.position === ancienne.position);
    const arrivee = autres.find((f) => presents.has(f.storage_path));
    // Envoi perdu : on oublie la ligne vide et on garde l'ancienne photo.
    for (const f of autres.filter((x) => !presents.has(x.storage_path))) await call(`/rest/v1/annonce_files?id=eq.${f.id}`, { method: 'DELETE' }).catch(() => {});
    if (!arrivee) return json({ error: 'upload_failed' }, 502);
    await retirerPhotos(a, [ancienne], call);
    await journaliser({ titre: `Photo remplacée par Lamia · profil n° ${a.ref}`, categorie: 'profil', lignes: [`Photo ${ancienne.position} remplacée (reçue par message).`] }, { call, read }).catch(() => {});
    return json({ ok: true, remplacee: true });
  }
  if (action === 'annonce_admin_reprendre') return reprendreRencontres(b, { admin, user, read, call, refOutil: REF_OUTIL,
    journal: (ref) => journaliser({ titre: `Reprise des rencontres par Lamia · n° ${ref}`, categorie: 'profil', lignes: ['Pause levée explicitement depuis la fiche. La validation et les décisions de modération sont conservées.'] }, { call, read }).catch(() => {}) });
  // Valider un profil à la main, même s'il manque des photos ou des infos (décision de Lamia, 25 nov. 2026) :
  // le profil est publié, la suspension photo est levée, et il n'est plus bloqué faute de photos (« dispense »).
  if (action === 'annonce_admin_valider') {
    if (!(admin && isAdmin(user))) return json({ error: 'forbidden' }, 403);
    const a = await profilParRef(b.ref);
    if (!a) return json({ error: 'pas_de_profil' }, 404);
    if (a.bloque_at || ['retiree', 'refusee'].includes(a.status)) return json({ error: 'profil_inactif' }, 409);
    if (a.fiche_ref) {
      const controle = (await etatsConfirmationFiches([{ ref: a.fiche_ref, user_id: a.user_id }], { read, call, effectif: true, enregistrer: true, now, annonceId: a.id })).get(a.fiche_ref);
      if (controle.photos.nombre === null) return json({ error: 'temporary_failure', photos: controle.photos }, 503);
      if (controle.photos.nombre < 2) return json({ error: 'photos_requises', photos: controle.photos }, 409);
      const [preuve] = await read(`/rest/v1/annonces?id=eq.${a.id}&select=photos_moderation&limit=1`);
      if (!preuve) return json({ error: 'temporary_failure' }, 503);
      a.photos_moderation = preuve.photos_moderation;
    }
    const files = await read(`/rest/v1/annonce_files?annonce_id=eq.${a.id}&select=id,kind,storage_path`).catch(() => []);
    const photosManquent = !a.test && (!mediasSuffisants(files) || Boolean(a.photos_refusees_at));
    const manques = [...new Set([...(a.test ? [] : manquesProfil(a, files)), ...(listeACompleter(a, null).filter((k) => k === 'essentiel' || (k === 'textes' && a.matching?.inscriptionVersion !== 1)).map((k) => (k === 'textes' ? 'présentation' : 'infos du profil')))])];
    if (manques.length && b.forcer !== true) return json({ error: 'manques', manques }, 409);
    const t = now().toISOString(), m = a.photos_moderation || {};
    const row = {};
    if (a.photos_refusees_at) row.photos_refusees_at = null;
    if (photosManquent || correctionPhotosEnCours(a)) row.photos_moderation = { ...m, etat: 'valide', valide_at: t, terminee_at: m.terminee_at || t, retraits: [], dispense: photosManquent ? true : m.dispense === true };
    if (Object.keys(row).length) await patch('annonces', `id=eq.${a.id}`, row);
    await validerProfil({ ...a, ...row }, files, 'Validé à la main.', { identiteVerifiee: b.identite_verifiee === true });
    await journaliser({ titre: `Profil n° ${a.ref} validé à la main`, categorie: 'profil', lignes: [manques.length ? `Validé malgré : ${manques.join(', ')}.` : 'Validé.'] }, { call, read }).catch(() => {});
    return json({ ok: true, status: 'publiee', en_pause: Boolean(a.pause_at), pause_at: a.pause_at || null, manques });
  }
  // Rapport automatique quand l'envoi des photos échoue (23 nov. 2026, Lamia) : cause, modèle de téléphone, fichiers. Pas de photo, pas de nom de fichier.
  if (action === 'annonce_probleme_photos') {
    if (!user) return json({ error: 'login_required' }, 401);
    if (vuRecemment(`probleme:${user.id}`, now())) return json({ ok: true, deja: true });
    const a = await monProfil().catch(() => null);
    const fichiers = (Array.isArray(b.fichiers) ? b.fichiers : []).slice(0, 2).map((f) => `${clean(f?.type, 40) || 'type inconnu'}, ${Math.round(Number(f?.size) / 1024) || 0} Ko`);
    await journaliser({ titre: `Photos qui ne passent pas · ${a?.prenom || 'Un membre'}${a ? ` (n° ${a.ref})` : ''}`, categorie: 'probleme',
      lignes: [`Cause : ${clean(b.code, 60) || 'inconnue'}${b.etape ? ` (étape : ${clean(b.etape, 30)})` : ''}`, `Téléphone : ${clean(b.appareil, 200) || 'non communiqué'}`, `Navigateur : ${clean(b.navigateur, 160) || 'non communiqué'}`, `Fichiers : ${fichiers.join(' ; ') || 'aucun'}`, `Écran : ${clean(b.ecran, 30) || '?'}`] }, { call, read }).catch(() => {});
    return json({ ok: true });
  }
  // Ses propres photos, pour se rassurer (15 nov. 2026) : liens privés de 10 minutes, jamais la pièce d'identité.
  if (action === 'annonce_mes_photos') {
    if (!user) return json({ error: 'login_required' }, 401);
    const a = await monProfil();
    if (!a) return json({ ok: true, photos: [] });
    const files = (await mesMedias(a).catch(() => [])).filter((f) => f.kind === 'photo').sort((x, y) => x.position - y.position);
    const urls = await liensLecture(files, 600);
    return json({ ok: true, photos: files.map((f) => urls[f.storage_path]).filter(Boolean), medias: files.map((f) => ({ id: f.id, position: f.position, mime: f.mime, url: urls[f.storage_path] })).filter((f) => f.url), partage: Boolean(a.photo_partage) });
  }
  // Les fichiers annoncés sont-ils bien arrivés ? Ceux qui manquent sont oubliés, pour pouvoir réessayer.
  if (action === 'annonce_medias_verifier' || action === 'annonce_admin_medias_verifier') {
    const parLamia = action === 'annonce_admin_medias_verifier';
    if (parLamia ? !(admin && isAdmin(user)) : false) return json({ error: 'forbidden' }, 403);
    if (!parLamia && !user) return json({ error: 'login_required' }, 401);
    const contexte = parLamia ? { profil: await profilParRef(b.ref) } : await profilPourPhotosFiche();
    if (contexte.erreur) return contexte.erreur;
    const a = contexte.profil;
    if (!a) return json({ error: 'pas_de_profil' }, 404);
    return verifierPhotosRecues(a, parLamia, false, { parcoursFiche: contexte.parcoursFiche });
  }
  async function verifierPhotosRecues(a, parLamia = false, remplacement = false, { parcoursFiche = false } = {}) {
    // Lamia est déjà devant l'écran : pas d'alerte pour ce qu'elle vient de faire elle-même.
    const prevenirLamia = parLamia || parcoursFiche ? async () => {} : alerter;
    const liste = await mesMedias(a);
    // Vérifier chaque chemin exact : les anciens essais d'envoi peuvent remplir
    // une page Storage et ne doivent jamais faire disparaître une photo active.
    const verifications = await Promise.all(liste.map(async (f) => {
      const r = await call(`/storage/v1/object/list/${BUCKET}`, { method: 'POST', body: JSON.stringify({ prefix: `${a.id}/`, search: f.storage_path.split('/')[1], limit: 100 }) });
      if (!r.ok) return null;
      return (await r.json()).some((o) => `${a.id}/${o.name}` === f.storage_path && (f.kind !== 'photo' || Number(o.metadata?.size) > 0 && /^image\//i.test(String(o.metadata?.mimetype || f.mime || ''))));
    }));
    if (verifications.some((v) => v === null)) return json({ error: 'upload_failed' }, 502);
    const presents = new Set(liste.filter((_, i) => verifications[i]).map((f) => f.storage_path));
    const manquants = liste.filter((f) => !presents.has(f.storage_path));
    for (const f of manquants) await call(`/rest/v1/annonce_files?id=eq.${f.id}`, { method: 'DELETE' }).catch(() => {});
    const restants = liste.filter((f) => presents.has(f.storage_path));
    try { await enregistrerReceptionPhotos(a, restants.map((f) => ({ ...f, annonce_id: a.id })), { call, read, now }); }
    catch { return json({ error: 'temporary_failure' }, 503); }
    const ok = mediasSuffisants(restants);
    // Les nouvelles photos sont reçues ; seule Lamia peut republier un profil en attente.
    if (ok && correctionPhotosEnCours(a)) {
      const corrige = await constaterRemplacement(a, restants, { call, now });
      if (corrige) {
        if (!parcoursFiche && corrige.status === 'a_verifier' && !corrige.photos_refusees_at && !corrige.bloque_at) await diagnostiquerDossier(corrige, restants).catch(() => {});
        await prevenirLamia({ titre: `Profil n° ${a.ref} : photos remplacées`, lignes: ['Les photos signalées ont été remplacées. La restriction liée à ce contrôle est levée automatiquement.'], lien: `/tableau-de-bord#profil-${a.ref}`, tag: 'annonce' }).catch(() => {});
      }
    }
    else if (ok && a.photos_refusees_at && restants.filter((f) => f.kind === 'photo').every((f) => Date.parse(f.created_at) > Date.parse(a.photos_refusees_at))) {
      await patch('annonces', `id=eq.${a.id}`, { photos_refusees_at: null }).catch(() => {});
      if (!parcoursFiche) await diagnostiquerDossier({ ...a, photos_refusees_at: null, status: 'a_verifier' }, restants).catch(() => {});
      await prevenirLamia({ titre: `Profil n° ${a.ref} : nouvelles photos envoyées`, lignes: ['Ses photos avaient été refusées : il en a envoyé 2 nouvelles, son compte n’est plus suspendu. Jette un œil quand tu peux.'], lien: `/tableau-de-bord#profil-${a.ref}`, tag: 'annonce' }).catch(() => {});
    }
    // Dossier en attente : mettre à jour le diagnostic sans publication automatique.
    else if (!parcoursFiche && ok && a.status === 'a_verifier') await diagnostiquerDossier(a, restants).catch(() => {});
    if (ok && manquants.length === 0) await prevenirLamia({ titre: `Profil n° ${a.ref} : ${remplacement ? 'photo remplacée' : 'photos ajoutées'}`, lignes: [remplacement ? 'La personne a remplacé une photo depuis son espace.' : 'La personne a ajouté ses photos depuis son espace.'], lien: `/confidences-lamia/#annonce-${a.ref}`, tag: 'annonce' }).catch(() => {});
    return json({ ok: true, medias_ok: ok, photos: restants.filter((f) => f.kind === 'photo').length });
  }
  if (action === 'annonce_alertes') {
    if (!admin) return json({ error: 'forbidden' }, 403);
    const l = await read('/rest/v1/alertes_membres?select=id,prenom,email,titre,lien,notifications,email_envoye,vu_at,created_at&order=created_at.desc&limit=40').catch(() => null);
    // Les cadeaux de Lamia pas encore utilisés, pour pouvoir relancer la personne.
    const dons = await read('/rest/v1/achats_unite?stripe_session_id=like.offert-*&stripe_session_id=not.like.offert-prestige-*&select=id,email,nom,type,quantite,utilisees,created_at&order=created_at.desc&limit=40').catch(() => []);
    return json({ ok: true, actif: Array.isArray(l), alertes: l || [], cadeaux: dons.filter((x) => x.utilisees < x.quantite).map((x) => ({ id: x.id, prenom: x.nom, email: x.email, quoi: CADEAUX[x.type]?.[0] || x.type, le: x.created_at })) });
  }
  if (action === 'annonce_cadeau_relancer') {
    if (!admin) return json({ error: 'forbidden' }, 403);
    const id = String(b.id || '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'bad_request' }, 400);
    const [x] = await read(`/rest/v1/achats_unite?id=eq.${id}&stripe_session_id=like.offert-*&select=id,email,nom,type,quantite,utilisees`).catch(() => []);
    if (!x || !(x.utilisees < x.quantite)) return json({ error: 'not_found' }, 404);
    const [a] = await read(`/rest/v1/annonces?email=ilike.${encodeURIComponent(String(x.email).replace(/[%*,()]/g, ''))}&user_id=not.is.null&select=user_id,genre,prenom&order=created_at.desc&limit=1`).catch(() => []);
    const [quoi, lien] = CADEAUX[x.type] || ['un cadeau', '/mon-espace/'];
    await prevenirMembre({ user_id: a?.user_id || null, email: x.email, genre: a?.genre, prenom: a?.prenom || x.nom || '' }, { titre: `{A}, Lamia t’a offert ${quoi}`, texte: 'Il t’attend dans ton espace : choisis ton créneau quand tu veux.', bouton: 'Voir mon cadeau', lien, manuel: true });
    return json({ ok: true });
  }
  // Dernière visite (29 déc. 2026) : notée au plus une fois par heure, à l'ouverture de Mon espace ou de Découvrir.
  const noterVisite = () => user?.id ? patch('annonces', `user_id=eq.${user.id}&or=(vu_at.is.null,vu_at.lt.${new Date(now().getTime() - 3600e3).toISOString()})`, { vu_at: now().toISOString() }).catch(() => {}) : null;
  if (action === 'annonce_mon_profil') {
    await noterVisite();
    if (!user) return json({ error: 'login_required' }, 401);
    // Le membre ouvre son espace : ses alertes en attente passent « vues ».
    // (Pas quand une autre page demande seulement « a-t-il déjà un profil ? ».)
    // Au plus une fois par minute et par personne : la page se rouvre sans cesse et ce marquage coûtait ~3 000 requêtes par jour pour rien.
    if (!b.discret && !vuRecemment(user.id, now())) await patch('alertes_membres', `user_id=eq.${user.id}&vu_at=is.null`, { vu_at: now().toISOString() }).catch(() => {});
    const a = await monProfil();
    if (!a) return json({ ok: true, profil: null });
    const interets = await read(`/rest/v1/annonce_interets?demandeur_id=eq.${a.id}&select=*&order=created_at.desc`).catch(() => []);
    const reinvitations = await soldeReinvitations().catch(() => 0);
    const relancesIncluses = (await maFormule().catch(() => null))?.relancesRefus || 0;
    const recus = await read(`/rest/v1/annonce_interets?cible_ref=in.(${(await refsDe(a)).join(',')})&statut=in.(mis_en_relation,a_traiter,en_reserve)&select=id,statut,reciproque,reponse,updated_at,annonces!inner(ref,user_id)`).catch(() => []);
    // Mises en relation faites (demandées par la personne ou reçues), au total et depuis le 1er du mois.
    const faites = [...interets.filter((i) => i.statut === 'mis_en_relation' || i.statut === 'dematche'), ...recus.filter((i) => i.statut === 'mis_en_relation')];
    const debutMois = new Date(Date.UTC(now().getUTCFullYear(), now().getUTCMonth(), 1)).toISOString();
    const suivi = { mises_total: faites.length, mises_mois: faites.filter((i) => (i.updated_at || i.created_at || '') >= debutMois).length };
    // Matchs en cours : pour chacun, la photo si la formule l'inclut (Passion, Prestige) ou si elle a été achetée pour 1 h, et si le match a accepté de la transmettre.
    await recalculerEnMatch(a).catch(() => {});
    const fChoix = await maFormule(), inclusPhoto = Boolean(fChoix.photoMatch) || await passMini();
    const [dem, rec] = await Promise.all([
      read(`/rest/v1/annonce_interets?demandeur_id=eq.${a.id}&statut=eq.mis_en_relation&select=id,cible_ref`).catch(() => []),
      read(`/rest/v1/annonce_interets?cible_ref=in.(${(await refsDe(a)).join(',')})&statut=eq.mis_en_relation&select=id,demandeur_id`).catch(() => []),
    ]);
    const achatsPhoto = user.email ? await read(`/rest/v1/achats_unite?email=ilike.${encodeURIComponent(user.email.toLowerCase().replace(/[%*,()]/g, ''))}&type=eq.photo_match&photo_jusqu_a=gte.${encodeURIComponent(now().toISOString())}&select=photo_ref,photo_jusqu_a`).catch(() => []) : [];
    const lignesMatch = [...dem.map((i) => ({ id: i.id, filtre: i.cible_ref < REF_OUTIL ? `ref=eq.${i.cible_ref}` : null, ref: i.cible_ref })), ...rec.map((i) => ({ id: i.id, filtre: `id=eq.${i.demandeur_id}`, ref: null }))];
    const matchsLies = [];
    for (const l of lignesMatch) {
      if (discussionsAffichees !== null && !etatRelation({ id: l.id, statut: 'mis_en_relation' }, discussionsAffichees, now()).actif) continue;
      const [m] = l.filtre ? await read(`/rest/v1/annonces?${l.filtre}&select=id,ref,photo_partage`).catch(() => []) : [];
      const ref = m?.ref ?? l.ref;
      if (ref === null || ref === undefined || matchsLies.some((x) => x.ref === ref)) continue;
      const v = { inclus: inclusPhoto, ref, url: null, accepte: m ? Boolean(m.photo_partage) : null, achetable: false, jusqu_a: null };
      if (m?.photo_partage) {
        const [f] = await read(`/rest/v1/annonce_files?annonce_id=eq.${m.id}&kind=eq.photo&select=storage_path&order=position.asc&limit=1`).catch(() => []);
        const achat = achatsPhoto.find((x) => x.photo_ref === ref);
        v.jusqu_a = achat?.photo_jusqu_a || null;
        v.achetable = Boolean(f && !inclusPhoto && !achat);
        if (f && (inclusPhoto || achat)) {
          const secondes = inclusPhoto ? 1800 : Math.max(60, Math.min(1800, Math.ceil((new Date(achat.photo_jusqu_a) - now()) / 1000)));
          v.url = (await liensLecture([f], secondes))[f.storage_path] || null;
        }
      }
      matchsLies.push(v);
    }
    const choisiPar = await quiMaChoisi(a);
    const passChoix = fChoix.quiMaChoisi ? null : await passQuiChoisi();
    const [avant] = await read(`/rest/v1/annonces?id=eq.${a.id}&select=avant_jusqu_a`).catch(() => []);
    if (discussionsAffichees === null && admin) discussionsAffichees = await lireDiscussionsEtat(user.id).catch(() => null);
    const affichageMatchs = compterMatchsAffiches({ sortants: interets, recus, discussions: discussionsAffichees || [], discussionsConfirmees: discussionsAffichees !== null, moi: user.id, refs: await refsDe(a), maintenant: now() });
    const etatMatchs = { ...affichageMatchs, limite: limiteMatchs(fChoix, a), capacite: fChoix.capacite ?? fChoix.matchs, formule: fChoix.id, places_en_attente: Boolean(fChoix.places_en_attente), au_revoir: Boolean(fChoix.au_revoir), choix_multiples: fChoix.choix_multiples || null };
    const medias = await mesMedias(a).catch(() => null);
    // Demandes en attente vers une fiche du live dont la personne n'a pas encore de compte : elle ne peut pas répondre pour l'instant.
    const sansCompte = new Set((await outilParRef(interets.filter((i) => i.statut === 'a_traiter').map((i) => i.cible_ref)).catch(() => [])).filter((o) => !o.user_id).map((o) => o.ref));
    // Ce qu'il reste à faire pour que le profil soit complet : dit clairement à la personne, avec le geste pour le régler.
    const premiereOccasion=choisiPar.length>0 || recus.length>0 || etatMatchs.actifs>0 || interets.some(i=>i.reciproque || ['mis_en_relation','dematche'].includes(i.statut));
    const aCompleter = listeACompleter(a, medias).filter(k=>k!=='textes' || a.matching?.inscriptionVersion!==1 || premiereOccasion);
    const identites = await identitesInterets(interets.map((i)=>i.cible_ref)).catch(()=>new Map());
    const interetsUniques = interetsSansDoublons(interets,(i)=>identites.get(i.cible_ref) || `ref:${i.cible_ref}`,discussionsAffichees,now());
    const disponiblesPourReinviter = await refsReinvitables(a, interetsUniques).catch(() => new Set());
    const interetsEnvoyes = interetsUniques.map((i) => ({
      id: i.id, cible_ref: i.cible_ref, statut: i.statut, etat_affiche: i.statut === 'mis_en_relation' && discussionsAffichees !== null ? etatRelation(i, discussionsAffichees, now()) : null,
      reciproque: Boolean(i.reciproque), reponse: i.reponse || null, fin: finDemande(i), date: i.updated_at || i.created_at,
      created_at: i.created_at || null, updated_at: i.updated_at || null, repondu_at: i.repondu_at || null, message: i.message || null, message_at: i.message_at || null, coeur_anime: Boolean(i.message_at),
      sans_compte: i.statut === 'a_traiter' && sansCompte.has(i.cible_ref), annulable: a.user_id === user.id && interetAnnulable(i),
      relancable: refusReinvitable(i) && disponiblesPourReinviter.has(i.cible_ref) ? { inclus: (Number(i.relances) || 0) < relancesIncluses, restantes: Math.max(0, relancesIncluses - (Number(i.relances) || 0)) } : null,
    }));
    const essaiPassion = await essaiPassionPossible(fChoix, a, user).catch(() => false);
    // Parrainage pour tous (31 déc. 2026) : code = n° de profil, 7 jours offerts tous les 2 amis inscrits.
    const parrainage = a.user_id === user.id && a.ref && !a.test ? { code: a.ref, filleuls: (await read(`/rest/v1/parrainages?parrain_user_id=eq.${user.id}&select=filleul_user_id&limit=200`).catch(() => [])).length, par_recompense: 2 } : null;
    return json({ ok: true, profil: { essai_passion: essaiPassion, parrainage, lieux: { ville: a.ville || '', region: a.matching?.regionResidence || '', origine: a.matching?.villageOrigine || '' }, mon_genre: ['homme', 'femme'].includes(a.genre) ? a.genre : null, en_pause: Boolean(a.pause_at), discret: Boolean(a.discret_at), incomplet: a.status === 'publiee' ? incompletPourMatcher(a) : [], demander_affichage: a.status === 'publiee' && !a.anonyme_ok && !a.fiche_ref && !a.outil_id && !a.pause_at, test: Boolean(a.test), medias_ok: !medias || a.test || gracePhotos(a) ? true : mediasSuffisants(medias), photos: medias ? medias.filter((f) => f.kind === 'photo').length : 0, photos_disponibles: medias !== null, fiche_live: Boolean(a.fiche_ref), photo_match: matchsLies[0] || null, matchs_lies: matchsLies, matchs: etatMatchs, en_avant_jusqu_a: avant?.avant_jusqu_a && new Date(avant.avant_jusqu_a) > now() ? avant.avant_jusqu_a : null, choisi_par: { nombre: choisiPar.length, refs: fChoix.quiMaChoisi || passChoix ? choisiPar : [], jusqu_a: passChoix, inclus: Boolean(fChoix.quiMaChoisi || passChoix) },
      ref: a.ref, status: a.status, accompagnement_lamia: etatAccompagnement(a.matching), prenom: a.prenom, telephone: a.phone || '', sans_reseau: !a.matching?.contactReseau && Boolean(a.phone), genre: a.genre, birth_date: a.birth_date, ville: a.ville, pays: a.pays, profil: a.profil, recherche: a.recherche,
      age_min: a.age_min, age_max: a.age_max, matching: Object.fromEntries(Object.entries(a.matching || {}).filter(([k]) => k !== 'accompagnement_lamia')), anonyme_ok: a.anonyme_ok, visible_anonyme: a.visible_anonyme, live_declare: a.live_declare, outil_lie: Boolean(a.outil_id), en_match: a.en_match, compte: Boolean(a.user_id), modifiee_at: a.modifiee_at,
      piece_identite: Boolean(a.identite_verifiee_at), live: a.live_declare, live_retrouve: Boolean(a.outil_id), offertes: 1, algerie: enAlgerie(a),
      sincerite: await sincere(), a_completer: aCompleter, invisible: a.status === 'a_verifier', photos_moderation: avisPhotos(a, medias || []),
      en_match: a.en_match, nb_compatibles: a.nb_compatibles, interets: interetsEnvoyes, reinvitations, reinvitation_payante_active: env?.REINVITATION_PAYANTE_ACTIVE === 'true', suivi, photo_partage: Boolean(a.photo_partage),
    } });
  }
  // Réponse à « veux-tu que ton annonce soit visible anonymement ? »
  // Pause : l'annonce et les fiches de la personne deviennent invisibles, sans rien effacer. Elle reprend quand elle veut.
  // Le choix de la personne pour ses places en plus pendant un match (16 nov. 2026).
  if (action === 'annonce_pause') {
    if (!user) return json({ error: 'login_required' }, 401);
    const a = await monProfil();
    const [fiche] = await read(`/rest/v1/profils_outil?user_id=eq.${user.id}&retire_at=is.null&select=ref&limit=1`).catch(() => []);
    if (!a && !fiche) return json({ error: 'pas_de_profil' }, 404);
    const pause_at = b.pause === false ? null : now().toISOString();
    if (a) await patch('annonces', `id=eq.${a.id}`, { pause_at });
    if (fiche) await patch('profils_outil', `user_id=eq.${user.id}`, { pause_at });
    // Pour Lamia : qui fait une pause, et surtout qui a trouvé quelqu'un.
    if (pause_at) {
      const qui = `${a?.prenom || 'Un membre'}${a ? ` (n° ${a.ref})` : fiche ? ` (fiche n° ${fiche.ref})` : ''}`;
      const couple = b.raison === 'couple';
      await journaliser({ titre: couple ? `💍 ${qui} a trouvé quelqu’un` : `Pause dans les rencontres · ${qui}`, lignes: [couple ? 'Son profil est en pause : la personne garde l’appli (live, coaching de couple, boutique, t’écrire).' : 'Besoin de souffler : profil invisible, la personne garde l’appli et peut t’écrire.'], lien: '/tableau-de-bord#activite', categorie: couple ? 'reciproque' : 'retrait' }, { call, read }).catch(() => {});
    }
    return json({ ok: true, en_pause: Boolean(pause_at) });
  }
  if (action === 'annonce_discret') {
    if (!user) return json({ error: 'login_required' }, 401);
    const a = await monProfil();
    if (!a) return json({ error: 'pas_de_profil' }, 404);
    if (b.oui === true && (await maFormule()).id !== 'prestige') return json({ error: 'prestige_requis' }, 403);
    const discret_at = b.oui === true ? now().toISOString() : null;
    await patch('annonces', `id=eq.${a.id}`, { discret_at });
    return json({ ok: true, discret: Boolean(discret_at) });
  }
  if (action === 'annonce_affichage_accord') {
    if (!user) return json({ error: 'login_required' }, 401);
    const a = await monProfil();
    if (!a) return json({ error: 'pas_de_profil' }, 404);
    if (b.oui !== true) { await patch('annonces', `id=eq.${a.id}`, { accord_demande_at: a.accord_demande_at || now().toISOString(), visible_anonyme: false, anonyme_ok: false }); return json({ ok: true, visible: false }); }
    const ficheVisible = (await read(`/rest/v1/profils_outil?user_id=eq.${user.id}&visible=eq.true&select=ref&limit=1`).catch(() => [])).length > 0;
    const visible = a.status === 'publiee' && !a.fiche_ref && !a.outil_id && !ficheVisible;
    // Il vient de voir sa réponse à l'écran : pas besoin de le prévenir encore.
    await patch('annonces', `id=eq.${a.id}`, { anonyme_ok: true, ...(visible ? { visible_anonyme: true, parue_notifiee_at: now().toISOString() } : {}) });
    return json({ ok: true, visible, ref: a.ref });
  }
  if (action === 'annonce_modifier') {
    if (!user) return json({ error: 'login_required' }, 401);
    const a = await monProfil();
    if (!a) return json({ error: 'not_found' }, 404);
    const prenom = clean(b.prenom, 60) || a.prenom, ville = clean(b.ville, 80), pays = clean(b.pays, 60);
    if (pays && !O.pays.includes(pays)) return json({ error: 'missing_lieu' }, 400);
    const matching = { ...(a.matching || {}), ...choixPropres({ ...(a.matching || {}), ...(b.matching || {}) }) };
    for(const k of ['accepteDivorce','accepteVeuf','accepteEnfants','acceptePlusieursEnfants','kabyleUniquement','refuseDivorce','refuseVeuf','accepteUnEnfant']) {
      if((Object.hasOwn(b.matching||{},k) && b.matching[k]===null) || (!Object.hasOwn(a.matching||{},k) && !Object.hasOwn(b.matching||{},k))) delete matching[k];
    }
    let tel = '';
    if (b.sans_reseau === true) { delete matching.contactReseau; tel = telephoneNormal(b.telephone); if (!tel) return json({ error: 'telephone_invalide' }, 400); }
    const amin = Number.parseInt(b.age_min, 10), amax = Number.parseInt(b.age_max, 10);
    // Date de naissance : la personne peut la corriger elle-même (majeure obligatoirement). Lamia voit l'ancien et le nouvel âge.
    let naissance = null;
    if (b.birth_date !== undefined && b.birth_date !== null && b.birth_date !== '' && b.birth_date !== a.birth_date) {
      const age = /^\d{4}-\d{2}-\d{2}$/.test(String(b.birth_date)) ? ageAu(b.birth_date, now()) : null;
      if (age === null || age > 99) return json({ error: 'invalid_birth_date' }, 400);
      if (age < 18) return json({ error: 'mineur' }, 400);
      naissance = { date: b.birth_date, age, avant: a.birth_date ? ageAu(a.birth_date, now()) : null };
    }
    // Correction du genre (mauvais clic à l'inscription) : possible, et Lamia est prévenue.
    const genre = b.genre === 'femme' || b.genre === 'homme' ? b.genre : a.genre;
    if (genre !== a.genre) await journaliser({ titre: `Profil n° ${a.ref} : genre corrigé par la personne`, lignes: [`${a.genre === 'femme' ? 'Femme' : 'Homme'} → ${genre === 'femme' ? 'femme' : 'homme'}. Ses cœurs déjà envoyés ne changent pas.`], lien: '/tableau-de-bord#activite', categorie: 'profil' }, { call, read }).catch(() => {});
    const enregistre = await patch('annonces', `id=eq.${a.id}&${filtreMatching(a.matching)}`, {
      genre,
      ...(naissance ? { birth_date: naissance.date } : {}),
      prenom, ville: ville || a.ville, pays: pays || a.pays, profil: clean(b.profil, 1500) || a.profil, recherche: clean(b.recherche, 1500) || a.recherche, matching, situation: matching.situation || a.situation, phone: tel || null,
      age_min: amin >= 18 && amin <= 99 ? amin : a.age_min, age_max: amax >= 18 && amax <= 99 ? amax : a.age_max, anonyme_ok: b.anonyme_ok === true, photo_partage: b.photo_partage === true, ...(b.photo_partage === true && !a.photo_partage ? { photo_partage_at: now().toISOString() } : {}),
      ...(b.anonyme_ok === true ? {} : { visible_anonyme: false }), modifiee_at: now().toISOString(), user_id: user.id,
    });
    if (enregistre?.ok === false) return json({ error: 'temporary_failure' }, 503);
    const [maj] = await read(`/rest/v1/annonces?id=eq.${a.id}&select=*`).catch(() => []);
    if (!maj || !isDeepStrictEqual(maj.matching, matching)) return json({ error: 'preference_concurrente' }, 409);
    // Sa fiche venue de l'outil (celle que les autres voient) reprend la correction tout de suite.
    if (maj && !maj.fiche_ref) await fichesSuiventProfil(user.id, maj).catch(() => {});
    // Profil complété : la file de vérification humaine est mise à jour.
    if (a.status === 'a_verifier' && maj) await diagnostiquerDossier(maj).catch(() => {});
    return json({ ok: true });
  }
  // Ville, région et région d'origine : obligatoires pour tous (Lamia, 29 déc. 2026). Mise à jour ciblée, sans toucher au reste du profil.
  if (action === 'annonce_lieux') {
    if (!user) return json({ error: 'login_required' }, 401);
    const a = await monProfil();
    if (!a) return json({ error: 'not_found' }, 404);
    const ville = sansContact(clean(b.ville, 80)), region = sansContact(clean(b.region, 80)), origine = sansContact(clean(b.origine, 80));
    if ([ville, region, origine].some((v) => !v || v.length < 2)) return json({ error: 'lieux_requis' }, 400);
    const matching = { ...(a.matching || {}), regionResidence: region, villageOrigine: origine };
    const ok = await patch('annonces', `id=eq.${a.id}&${filtreMatching(a.matching)}`, { ville, matching, modifiee_at: now().toISOString() });
    if (ok?.ok === false) return json({ error: 'temporary_failure' }, 503);
    const [maj] = await read(`/rest/v1/annonces?id=eq.${a.id}&select=*`).catch(() => []);
    if (!maj || maj.matching?.regionResidence !== region) return json({ error: 'preference_concurrente' }, 409);
    if (!maj.fiche_ref) await fichesSuiventProfil(user.id, maj).catch(() => {});
    return json({ ok: true });
  }
  // Consentement photo, changé depuis « Mon espace ».
  if (action === 'annonce_photo_partage') {
    if (!user) return json({ error: 'login_required' }, 401);
    const a = await monProfil();
    if (!a) return json({ error: 'not_found' }, 404);
    const oui = b.photo_partage === true;
    await patch('annonces', `id=eq.${a.id}`, { photo_partage: oui, photo_partage_at: oui ? now().toISOString() : null, modifiee_at: now().toISOString() });
    await alerter({ titre: `Profil n° ${a.ref} : photo ${oui ? 'transmissible' : 'à NE PAS transmettre'} à son match`, lignes: [`${a.prenom} a changé son choix depuis son espace.`], lien: '/confidences-lamia/#annonces', tag: 'annonce' }).catch(() => {});
    return json({ ok: true, photo_partage: oui });
  }
  // Intérêt noté ; si l'autre personne (profil du site) a déjà choisi ce profil aussi : intérêt réciproque, Lamia est alertée.
  // Prévenir par email la personne choisie, sans jamais dire qui l'a choisie.
  // Filtrer les répétitions puis utiliser les canaux et le budget commun :
  // un intérêt réciproque ne contourne pas le plafond des emails facultatifs.
  async function prevenirChoisi(c, reciproque, table = 'annonces', interetId = null) {
    if (!c?.email) return;
    if (!reciproque && c.interet_notifie_at && now() - new Date(c.interet_notifie_at) < 12 * 3600e3) return;
    if (!reciproque) await patch(table, table === 'annonces' ? `id=eq.${c.id}` : `ref=eq.${c.ref}`, { interet_notifie_at: now().toISOString() }).catch(() => {});
    const trouve = c.genre && c.prenom ? {} : await quiEst(c.user_id);
    const genre = c.genre || trouve.genre;
    const moiCible = { genre, prenom: c.prenom || trouve.prenom };
    const titre = adresser(reciproque ? '{A}, c’est réciproque !' : '{A}, quelqu’un s’intéresse à toi', moiCible);
    const corps = reciproque
      ? `Une personne que tu as choisie t’a choisi${accord(genre)} aussi. Ton intérêt est enregistré. La mise en relation dépend de la validation et de la disponibilité de vos deux profils : retrouve son état dans ton espace.`
      : 'Une personne vient de dire que ton profil l’intéresse. Ouvre le lien pour retrouver cet intérêt et son état actuel, puis répondre si la fiche est toujours disponible.';
    const chemin = lienInteret(interetId);
    const uid = c.user_id || (table === 'annonces' && c.id ? (await read(`/rest/v1/annonces?id=eq.${c.id}&select=user_id`).catch(() => []))[0]?.user_id : null);
    await prevenirMembre({...c,user_id:uid}, {titre,texte:corps,lien:chemin,bouton:reciproque?'Voir mon espace':'Voir sa fiche et répondre',pied:'Ton identité et celle de l’autre personne restent secrètes : seule Lamia sait qui vous êtes.'}).catch(() => {});
  }
  // Réponse à une demande d'accord : oui = mise en relation (les deux sont prévenus), non = pas compatible et ses autres choix reviennent.
  async function conclureAccord(i, reponse, { parLamia = false } = {}) {
    const d = i.annonces;
    if (reponse === 'oui') {
      const r = await appliquerStatut(i.id, 'mis_en_relation');
      await alerter({ titre: r.error ? `Accord reçu · n° ${i.cible_ref} accepte n° ${d.ref}` : `Match fait · n° ${d.ref} ↔ n° ${i.cible_ref}`, lignes: [r.error ? `La mise en relation n’a pas pu se faire toute seule (${r.error === 'profil_non_verifie' ? 'profil pas encore validé' : r.error}) : fais-la dans ton outil.` : `${parLamia ? 'Tu as noté son accord' : 'La personne a dit oui dans son espace'} : ${d.prenom} et elle sont prévenus. Le duo arrive dans ton outil à la prochaine récupération.`], lien: '/confidences-lamia/#annonces', tag: 'reciproque' }).catch(() => {});
      return { match: !r.error };
    }
    await patch('annonce_interets', `id=eq.${i.id}`, { statut: 'pas_compatible', updated_at: now().toISOString() });
    await reactiverReserve({ id: d.id }).catch(() => {});
    await alerter({ titre: `Refus · n° ${i.cible_ref} a dit non à n° ${d.ref}`, lignes: [`${d.prenom} le voit dans ses demandes. Ses autres choix restent à traiter.`], lien: '/confidences-lamia/#annonces', tag: 'proposition' }).catch(() => {});
    return { match: false };
  }
  // Réponse à « d'accord quand même ? » (critère pas respecté). Oui : si l'autre a déjà dit oui, le match se fait ; sinon Lamia continue (demander l'accord de l'autre).
  async function conclureAvis(i, reponse, { parLamia = false } = {}) {
    const d = i.annonces, qui = i.avis_qui === 'demandeur' ? `n° ${d.ref}` : `n° ${i.cible_ref}`;
    const ok = i.avis_qui === 'demandeur' ? { avis_ok_demandeur: reponse === 'oui' } : { avis_ok_cible: reponse === 'oui' };
    await patch('annonce_interets', `id=eq.${i.id}`, { avis_reponse: reponse, avis_repondu_at: now().toISOString(), ...ok, ...(i.avis_qui === 'cible' && reponse === 'oui' ? { reponse: 'oui', reciproque: true, repondu_at: now().toISOString() } : {}) });
    if (reponse === 'oui') {
      const maj = { ...i, ...ok };
      // L'autre personne a aussi un critère pas respecté : on lui demande à son tour.
      const cotes = await cotesAvis(d.ref, i.cible_ref);
      const reste = avisManquants(maj, cotes);
      if (reste.length) { await demanderAvisAuto(maj, reste[0], cotes[reste[0]]).catch(() => false); return { match: false, reste: 'avis' }; }
      const lAutreVeut = i.avis_qui === 'cible' || i.reciproque || i.reponse === 'oui';
      if (lAutreVeut) { const faits = await miseEnRelationAuto().catch(() => []); return { match: faits.length > 0 }; }
      await journaliser({ titre: `${qui} accepte la différence · n° ${d.ref} → n° ${i.cible_ref}`, lignes: [`${parLamia ? 'Tu as noté son accord' : 'La personne a dit oui dans son espace'}. Il reste l’accord de l’autre personne.`], lien: '/tableau-de-bord#activite', categorie: 'proposition' }, { call, read }).catch(() => {});
      return { match: false, reste: 'accord' };
    }
    await patch('annonce_interets', `id=eq.${i.id}`, { statut: 'pas_compatible', annule_motif: 'Différence refusée par la personne', updated_at: now().toISOString() });
    await reactiverReserve({ id: d.id }).catch(() => {});
    await journaliser({ titre: `Refus · ${qui} n’accepte pas la différence (n° ${d.ref} → n° ${i.cible_ref})`, lignes: ['La demande est annulée. Celle ou celui qui l’a envoyée le voit dans ses demandes.'], lien: '/tableau-de-bord#activite', categorie: 'proposition' }, { call, read }).catch(() => {});
    return { match: false };
  }
  async function compteParRef(ref) {
    if (ref < REF_OUTIL) { const [a] = await read(`/rest/v1/annonces?ref=eq.${ref}&status=in.(a_verifier,publiee)&select=id,ref,prenom,genre,email,user_id`).catch(() => []); return a?.user_id ? a : null; }
    const [o] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&user_id=not.is.null&select=ref,user_id,genre`).catch(() => []);
    if (!o) return null;
    const u = await compteDe(o.user_id);
    return u ? { ref, user_id: o.user_id, genre: o.genre, email: u.email, prenom: u.user_metadata?.first_name || '' } : null;
  }
  async function compteDe(id, { strict = false } = {}) {
    const r = await call(`/auth/v1/admin/users/${id}`).catch((err) => { if (strict) throw err; return null; });
    if (strict && r && !r.ok && r.status !== 404) throw new Error('Lecture du compte temporairement indisponible');
    return r?.ok ? r.json().catch(() => null) : null;
  }
  // ================================================================ pilote automatique
  // Lamia ne valide plus chaque action : le site envoie les meilleurs matchs (scores de son outil) aux deux personnes,
  // et dès que les deux disent oui, il les met en relation tout seul (discussion de 7 jours, puis numéros).
  // Lamia regarde la cartographie, règle le pilote (nombre de profils, note minimum) et peut annuler un match.
  const PILOTE_DEFAUT = { actif: true, parPersonne: 3, scoreMin: 55 };
  async function reglagesPilote() {
    const [r] = await read('/rest/v1/platform_settings?key=eq.pilote_auto&select=value').catch(() => []);
    const v = r?.value || {};
    return { actif: v.actif !== false, parPersonne: Math.min(10, Math.max(1, Number(v.parPersonne) || PILOTE_DEFAUT.parPersonne)), scoreMin: Math.min(100, Math.max(0, Number(v.scoreMin ?? PILOTE_DEFAUT.scoreMin))), dernier: v.dernier || null };
  }
  async function noterPilote(maj) {
    const actuel = await reglagesPilote();
    const { dernier, ...reste } = { ...actuel, ...maj };
    await call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: 'pilote_auto', value: { ...reste, dernier }, updated_at: now().toISOString() }) }).catch(() => {});
  }
  // Propositions retirées par Lamia (2 déc. 2026) : la paire est notée pour que le pilote ne la renvoie jamais.
  const clePaire = (x, y) => (Number(x) < Number(y) ? `${x}-${y}` : `${y}-${x}`);
  async function pairesRetirees() {
    const [r] = await read('/rest/v1/platform_settings?key=eq.propositions_retirees&select=value').catch(() => []);
    return new Set(Array.isArray(r?.value) ? r.value : []);
  }
  async function noterRetrait(x, y) {
    const deja = await pairesRetirees();
    deja.add(clePaire(x, y));
    await call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: 'propositions_retirees', value: [...deja].slice(-2000), updated_at: now().toISOString() }) }).catch(() => {});
  }
  // La personne visée est-elle libre (validée, visible, pas déjà en match) ?
  async function refLibre(ref) {
    if (ref < REF_OUTIL) { const [c] = await read(`/rest/v1/annonces?ref=eq.${ref}&select=status,en_match,test,pause_at`).catch(() => []); return Boolean(c && c.status === 'publiee' && !c.en_match && !c.pause_at); }
    const [o] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&select=visible,retire_at,pause_at`).catch(() => []);
    if (!o || o.retire_at || o.pause_at) return false;
    const liee = await annonceDeFiche(ref);
    // Une fiche masquée (plus dans l'export de l'outil) reste libre si la personne a son annonce publiée sur le site :
    // sinon ses « oui » réciproques restent bloqués pour toujours et l'autre personne reste à 1 / 1.
    if (o.visible === false && !(liee?.status === 'publiee' && !liee.pause_at)) return false;
    if (liee?.en_match) return false;
    const enCours = await read(`/rest/v1/annonce_interets?cible_ref=eq.${ref}&statut=eq.mis_en_relation&select=id&limit=6`).catch(() => []);
    if (!enCours.length) return true;
    const [fo] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&select=user_id`).catch(() => []);
    return enCours.length < limiteMatchs(await formuleDeProfil({ user_id: fo?.user_id }));
  }
  // ---- Profils incomplets : jamais validés à la main. La personne reçoit ce qui manque ; après réception, Lamia vérifie le profil.
  // 23 nov. 2026 : sans déclaration de sincérité, un « oui » était refusé avec un faux message de connexion. Une seule invitation par semaine, 40 par passage.
  async function inviterSincerite() {
    const attente = await read('/rest/v1/annonce_interets?reponse=is.null&statut=in.(a_traiter,en_reserve)&select=cible_ref&limit=5000').catch(() => []);
    if (!attente.length) return 0;
    const parRef = new Map(); for (const i of attente) parRef.set(i.cible_ref, (parRef.get(i.cible_ref) || 0) + 1);
    const refs = [...parRef.keys()], parUser = new Map();
    for (let k = 0; k < refs.length; k += 100) {
      const lot = refs.slice(k, k + 100), site = lot.filter((r) => r < REF_OUTIL), outil = lot.filter((r) => r >= REF_OUTIL);
      const [as, os] = await Promise.all([
        site.length ? read(`/rest/v1/annonces?ref=in.(${site.join(',')})&test=eq.false&user_id=not.is.null&select=ref,user_id,email,prenom,genre`).catch(() => []) : [],
        outil.length ? read(`/rest/v1/profils_outil?ref=in.(${outil.join(',')})&retire_at=is.null&user_id=not.is.null&select=ref,user_id`).catch(() => []) : [],
      ]);
      for (const x of [...as, ...os]) { const u = parUser.get(x.user_id) || { user_id: x.user_id, n: 0 }; u.n += parRef.get(x.ref) || 0; if (x.email) { u.email = x.email; u.prenom = x.prenom; u.genre = x.genre; } parUser.set(x.user_id, u); }
    }
    const signees = new Set((await read('/rest/v1/declarations_sincerite?select=user_id&limit=5000').catch(() => [])).map((d) => d.user_id));
    const depuis = encodeURIComponent(new Date(now().getTime() - 7 * 864e5).toISOString());
    const deja = new Set((await read(`/rest/v1/alertes_membres?titre=ilike.*déclaration de sincérité*&created_at=gte.${depuis}&select=user_id&limit=2000`).catch(() => [])).map((x) => x.user_id));
    let envoyes = 0;
    for (const u of parUser.values()) {
      if (envoyes >= 40) break;
      if (signees.has(u.user_id) || deja.has(u.user_id)) continue;
      if (!u.email) u.email = (await compteDe(u.user_id).catch(() => null))?.email;
      await prevenirMembre(u, { titre: '{A}, signe ta déclaration de sincérité pour répondre', texte: `${u.n > 1 ? `${u.n} personnes attendent` : 'Une personne attend'} ta réponse. Pour pouvoir dire « ça m’intéresse aussi », signe d’abord ta déclaration de sincérité : c’est une case à cocher dans ton profil, ça prend dix secondes.`, bouton: 'Signer ma déclaration', lien: '/mon-espace/#sincerite' });
      envoyes++;
    }
    return envoyes;
  }
  async function relancerIncomplets({ force = false } = {}) {
    const list = await read('/rest/v1/annonces?status=eq.a_verifier&test=eq.false&select=*').catch(() => []);
    let relances = await inviterSincerite().catch(() => 0);
    for (const a of list) {
      if (correctionPhotosEnCours(a)) continue;
      const f = await read(`/rest/v1/annonce_files?annonce_id=eq.${a.id}&select=id,kind,storage_path`).catch(() => []);
      const manques = manquesProfil(a, f);
      if (!manques.length) continue;
      if (!force && a.relance_manques_at && now() - new Date(a.relance_manques_at) < 3 * 86400e3) continue;
      const liste = manques.map((m) => (m === '2 photos' ? 'deux photos de toi' : m === 'email valide' ? 'une adresse email valide' : m)).join(', ');
      await prevenirMembre(a, { titre: `${a.prenom ? `${a.prenom}, ` : ''}il manque presque rien à ton profil`, texte: `Pour que ton profil n° ${a.ref} soit validé, il manque : ${liste}. Ajoute-le dans ton espace (bouton « Modifier mon profil ») : Lamia pourra ensuite examiner ton profil avant sa publication. Le badge « Identité vérifiée » est attribué seulement après un contrôle spécifique par Lamia ; le simple envoi d’une pièce ne suffit pas. La pièce reste privée et est supprimée après ce contrôle.`, bouton: 'Compléter mon profil', lien: '/mon-espace/#mon-profil' }).catch(() => {});
      await patch('annonces', `id=eq.${a.id}`, { relance_manques_at: now().toISOString() }).catch(() => {});
      relances++;
    }
    // Profils validés à qui il manque l'essentiel (religion, études, situation, âge recherché) : invisibles dans le swipe.
    // Rappel tous les 7 jours, 40 par passage, avec la liste précise de ce qui manque.
    { const ess = (await read('/rest/v1/annonces?status=eq.publiee&test=eq.false&user_id=not.is.null&pause_at=is.null&fiche_ref=is.null&outil_id=is.null&select=id,ref,prenom,genre,email,user_id,matching,situation,age_min,age_max,relance_manques_at&limit=1000').catch(() => []))
        .filter((a) => essentielManquant(a).length && (force || !a.relance_manques_at || now() - new Date(a.relance_manques_at) >= 7 * 86400e3)).slice(0, 40);
      for (const a of ess) {
        const quoi = essentielManquant(a);
        await prevenirMembre(a, { titre: `${a.prenom ? `${a.prenom}, ` : ''}complète l’essentiel de ton profil`, texte: `Il manque à ton profil n° ${a.ref} : ${quoi.join(', ')}. Sans ces informations, ton profil n’est plus proposé dans le swipe : c’est pour éviter les matchs qui ne collent pas. Ça prend une minute dans « Modifier mon profil ».`, bouton: 'Compléter mon profil', lien: '/mon-espace/#a-completer' }).catch(() => {});
        await patch('annonces', `id=eq.${a.id}`, { relance_manques_at: now().toISOString() }).catch(() => {});
        relances++;
      } }
    // Profils validés mais sans leurs 2 photos : ils ne peuvent ni swiper ni répondre. Rappel tous les 7 jours, 40 par passage.
    const publies = await read('/rest/v1/annonces?status=eq.publiee&test=eq.false&user_id=not.is.null&pause_at=is.null&select=id,ref,prenom,genre,email,user_id,relance_manques_at,photos_moderation&limit=1000').catch(() => []);
    const aRevoir = publies.filter((a) => !correctionPhotosEnCours(a) && (force || !a.relance_manques_at || now() - new Date(a.relance_manques_at) >= 7 * 86400e3));
    const avecPhotos = aRevoir.length ? await read(`/rest/v1/annonce_files?annonce_id=in.(${aRevoir.map((a) => a.id).join(',')})&kind=eq.photo&select=annonce_id&limit=5000`).catch(() => null) : [];
    if (avecPhotos) {
      const nb = new Map(); for (const f of avecPhotos) nb.set(f.annonce_id, (nb.get(f.annonce_id) || 0) + 1);
      let envois = 0;
      for (const a of aRevoir) {
        if ((nb.get(a.id) || 0) >= 2) continue;
        await prevenirMembre(a, { titre: `${a.prenom ? `${a.prenom}, ` : ''}ajoute tes 2 photos pour swiper`, texte: `Ton profil n° ${a.ref} est presque prêt : il te manque tes 2 photos. Sans elles, tu ne peux ni swiper ni répondre aux personnes qui te choisissent. Elles ne sont jamais publiées : seule la personne avec qui tu matches peut les voir, si tu l’acceptes. Ouvre ton espace : tout est expliqué en haut de la page.`, bouton: 'Ajouter mes photos', lien: '/mon-espace/#a-completer' }).catch(() => {});
        await patch('annonces', `id=eq.${a.id}`, { relance_manques_at: now().toISOString() }).catch(() => {});
        relances++; envois++;
        if (envois >= 40) break;
      }
    }
    return relances;
  }
  // ---- Un critère d'une des deux personnes n'est pas respecté (secteur, âge…) : le site lui demande tout seul
  //      si elle accepte la différence (et l'invite à mettre son profil à jour). Sans réponse oui, pas de mise en relation.
  const CRITERES = [[/secteur/i, 'secteur'], [/^age|âge/i, 'age'], [/situation matrimoniale|marie/i, 'situation'], [/religion/i, 'religion'], [/enfant/i, 'enfants'], [/taille/i, 'taille'], [/etude|éducation|education|diplom/i, 'etudes'], [/fum|tabac|alcool|hygien/i, 'mode de vie'], [/administrative|papiers/i, 'papiers']];
  function criteresDe(blocages) {
    const out = [], vus = new Set();
    for (const bl of blocages || []) {
      if (/non confirm|profil source|non valide/i.test(bl)) continue; // donnée manquante, pas un critère refusé
      const c = CRITERES.find(([re]) => re.test(bl));
      if (!c) continue;
      const cote = /en retour/i.test(bl) ? 'b' : 'a', k = `${cote}${c[1]}`;
      if (!vus.has(k)) { vus.add(k); out.push({ cote, critere: c[1] }); }
    }
    return out;
  }
  // Côtés (demandeur / cible) dont un critère n'est pas respecté, pour la demande demandeurRef → cibleRef.
  async function cotesAvis(demandeurRef, cibleRef, lignes = null) {
    const rows = lignes || await read(`/rest/v1/scores_outil?or=(and(a_ref.eq.${demandeurRef},b_ref.eq.${cibleRef}),and(a_ref.eq.${cibleRef},b_ref.eq.${demandeurRef}))&select=a_ref,b_ref,blocages`).catch(() => []);
    const row = rows.find((r) => r.a_ref === demandeurRef && r.b_ref === cibleRef) || rows.find((r) => r.a_ref === cibleRef && r.b_ref === demandeurRef);
    if (!row?.blocages?.length) return {};
    const sens = row.a_ref === demandeurRef;
    const res = {};
    for (const c of criteresDe(row.blocages)) { const qui = (c.cote === 'a') === sens ? 'demandeur' : 'cible'; (res[qui] ||= []).push(c.critere); }
    return res;
  }
  // Décision de Lamia (13 nov. 2026) : plus de question « tu acceptes la différence ? ». Ce sont des adultes :
  // la différence est indiquée en rouge sur le profil quand ils reçoivent la demande, et elle ne bloque jamais un match.
  const avisManquants = () => [];
  // Les différences à signaler à « pourRef » quand on lui montre le profil « autreRef » (phrases prêtes à afficher).
  async function differencesPour(pourRef, autreRef, fiche) {
    const rows = await read(`/rest/v1/scores_outil?or=(and(a_ref.eq.${pourRef},b_ref.eq.${autreRef}),and(a_ref.eq.${autreRef},b_ref.eq.${pourRef}))&select=a_ref,b_ref,blocages`).catch(() => []);
    const row = rows.find((r) => r.a_ref === pourRef && r.b_ref === autreRef) || rows[0];
    if (!row?.blocages?.length) return [];
    const cote = row.a_ref === pourRef ? 'a' : 'b';
    return phrasesDifference(criteresDe(row.blocages).filter((c) => c.cote === cote).map((c) => c.critere), fiche || {});
  }
  async function questionAvis(criteres, moiRef, autreRef) {
    const autre = await ficheParRef(autreRef).catch(() => null);
    return phrasesDifference(criteres, autre || {}).join(' ');
  }
  async function demanderAvisAuto(i, qui, criteres) {
    const d = i.annonces;
    const m = qui === 'demandeur' ? (d.user_id ? d : null) : await compteParRef(i.cible_ref).catch(() => null);
    if (!m) return false; // pas de compte : Lamia passe par WhatsApp
    const question = await questionAvis(criteres, qui === 'demandeur' ? d.ref : i.cible_ref, qui === 'demandeur' ? i.cible_ref : d.ref);
    await patch('annonce_interets', `id=eq.${i.id}`, { avis_qui: qui, avis_question: question, avis_demande_at: now().toISOString(), avis_reponse: null, avis_repondu_at: null });
    await prevenirMembre(m, { titre: `${m.prenom ? `${m.prenom}, ` : ''}un profil t’intéresse… avec une différence`, texte: `Ce profil ne correspond pas à ce que tu as demandé : ${question} Tu acceptes quand même ? Réponds oui ou non dans ton espace.`, bouton: 'Répondre', lien: '/mon-espace/#interets' }).catch(() => {});
    return true;
  }
  async function avisAuto() {
    return 0; // la question sur la différence n'est plus posée
    // eslint-disable-next-line no-unreachable
    const liste = await read('/rest/v1/annonce_interets?statut=eq.a_traiter&select=id,cible_ref,reciproque,reponse,avis_qui,avis_demande_at,avis_reponse,avis_ok_demandeur,avis_ok_cible,annonces!inner(id,ref,prenom,email,user_id,status)&order=created_at.asc&limit=400').catch(() => []);
    if (!liste.length) return 0;
    const refs = [...new Set(liste.flatMap((i) => [i.annonces.ref, i.cible_ref]))];
    const lignes = await read(`/rest/v1/scores_outil?a_ref=in.(${refs.join(',')})&b_ref=in.(${refs.join(',')})&blocages=not.is.null&select=a_ref,b_ref,blocages&limit=20000`).catch(() => []);
    let n = 0;
    // D'abord les couples qui se sont choisis (ou dont l'autre a dit oui) : ce sont eux qui attendent un match.
    // Leur ligne de score est lue une par une : la lecture groupée ci-dessus est tronquée quand il y a beaucoup de demandes,
    // et ces couples restaient alors bloqués sans que la question soit jamais posée.
    const prioritaires = await read('/rest/v1/annonce_interets?statut=eq.a_traiter&or=(reciproque.eq.true,reponse.eq.oui)&select=id,cible_ref,reciproque,reponse,avis_qui,avis_demande_at,avis_reponse,avis_ok_demandeur,avis_ok_cible,annonces!inner(id,ref,prenom,email,user_id,status)&order=created_at.desc&limit=300').catch(() => []);
    const faits = new Set();
    // Un couple réciproque a deux demandes (une dans chaque sens) : la question n'est posée qu'une fois par couple.
    const cle = (i) => [i.annonces.ref, i.cible_ref].sort((x, y) => x - y).join('-');
    const couplesVus = new Set(prioritaires.filter((i) => i.avis_demande_at).map(cle));
    for (const i of prioritaires) {
      faits.add(i.id);
      if (i.avis_demande_at && !i.avis_reponse) continue;
      if (!i.avis_demande_at && couplesVus.has(cle(i))) continue;
      couplesVus.add(cle(i));
      const cotes = await cotesAvis(i.annonces.ref, i.cible_ref).catch(() => ({}));
      const manque = avisManquants(i, cotes);
      if (!manque.length) continue;
      const qui = manque.includes('demandeur') ? 'demandeur' : 'cible';
      if (await demanderAvisAuto(i, qui, cotes[qui])) n++;
      if (n >= 60) return n;
    }
    for (const i of liste) {
      if (faits.has(i.id)) continue;
      if (i.avis_demande_at && !i.avis_reponse) continue; // déjà en attente de réponse
      const cotes = await cotesAvis(i.annonces.ref, i.cible_ref, lignes);
      const manque = avisManquants(i, cotes);
      if (!manque.length) continue;
      const qui = manque.includes('demandeur') ? 'demandeur' : 'cible';
      if (await demanderAvisAuto(i, qui, cotes[qui])) n++;
      if (n >= 60) break;
    }
    return n;
  }

  // 1. Les deux ont dit oui : mise en relation tout de suite (les deux sont prévenus, la discussion s'ouvre).
  // Deux « oui » = un match (règle de Lamia). Passage toutes les heures (17 nov. 2026 : 29 paires attendaient) :
  // 1) les au revoir terminés libèrent les deux personnes ; 2) les indicateurs « plus de place » périmés sont recalculés ;
  // 3) les matchs qui peuvent s'ouvrir s'ouvrent ; 4) la personne dont l'accord manque est prévenue une fois.
  async function passageMatchs() {
    const dematchs = await suiviDematchs({ read, patch, now, pousserMembre, terminerDematch, libererMatch }).catch(() => null);
    // Discussion arrivée au bout de sa durée sans dématch : le match se termine et chacun retrouve sa place.
    // Sans ça, la personne restait « pleine » pour toujours, cachée du swipe (21 profils le 29 nov. 2026).
    let expirees = 0;
    const finies = await read(`/rest/v1/discussions?close_raison=is.null&dematch_at=is.null&ferme_at=lt.${encodeURIComponent(now().toISOString())}&select=id,interet_id,a_user,b_user,a_ref,b_ref,ferme_at,dematch_at&limit=500`).catch(() => []);
    for (const d of finies.filter((x) => x.ferme_at && new Date(x.ferme_at) <= now() && !x.dematch_at)) {
      await libererMatch(d).catch(() => {});
      await patch('discussions', `id=eq.${d.id}&close_raison=is.null&dematch_at=is.null`, { close_raison: 'expiree' }).catch(() => {});
      expirees += 1;
    }
    const m = await matchsEnCoursParPersonne().catch(() => null);
    let recalcules = 0;
    if (m) {
      for (const p of await read('/rest/v1/annonces?en_match=eq.true&status=eq.publiee&select=id,ref,email,user_id,en_match&limit=500').catch(() => [])) {
        const plein = Math.max(m.deRef(p.ref), p.user_id ? m.deCompte(p.user_id) : 0) >= limiteMatchs(await formuleDeProfil(p));
        if (!plein) { await patch('annonces', `id=eq.${p.id}`, { en_match: false }).catch(() => {}); recalcules += 1; }
      }
    }
    const reg = await reglagesPilote();
    const ouverts = reg.actif ? await miseEnRelationAuto().catch(() => []) : [];
    const accords = await demanderAccords(m).catch(() => 0);
    return { dematchs, expirees, recalcules, ouverts, accords };
  }
  // La personne a déjà un match (ou est dans ses 48 h d'au revoir) et sa formule lui laisse de la place : il faut son accord.
  async function attendSonAccord(p, m) {
    if (!p?.user_id) return false;
    const mail = p.email || (await compteDe(p.user_id))?.email;
    if (!mail) return false;
    const id = formuleDe ? await formuleDe(mail) : (await etatAbonnement(mail, { env }).catch(() => ({}))).abonnement?.formule;
    const f0 = await avecPlaces(formuleAbo(id) || formuleAbo('decouverte'), mail);
    const f1 = await avecConsentement(f0, p.user_id);
    if (!f1.places_en_attente || f1.choix_multiples === 'non') return false;
    const n = m ? Math.max(m.deRef(p.ref), m.deCompte(p.user_id)) : 0;
    return n < limiteMatchs(f0) && n >= limiteMatchs(f1);
  }
  async function demanderAccords(m) {
    const paires = await read('/rest/v1/annonce_interets?statut=eq.a_traiter&reciproque=eq.true&reponse=eq.oui&select=id,cible_ref,annonces!inner(id,ref,email,user_id,genre,prenom,status)&limit=200').catch(() => []);
    if (!paires.length) return 0;
    const [r] = await read('/rest/v1/platform_settings?key=eq.accords_demandes&select=value').catch(() => []);
    const deja = new Set(r?.value || []);
    let n = 0;
    const prevenus = new Set(); // une seule notification par personne et par passage, même si plusieurs matchs l'attendent
    for (const i of paires) {
      if ((await refsExclues([i.annonces?.ref])).has(Number(i.cible_ref))) continue;
      const cible = i.cible_ref < REF_OUTIL ? (await read(`/rest/v1/annonces?ref=eq.${i.cible_ref}&select=id,ref,email,user_id,genre,prenom,status`).catch(() => []))[0] : await annonceDeFiche(i.cible_ref).catch(() => null);
      for (const p of [i.annonces, cible]) {
        if (!p?.user_id || deja.has(`${i.id}:${p.user_id}`)) continue;
        if (prevenus.has(p.user_id)) { deja.add(`${i.id}:${p.user_id}`); continue; }
        if (!(await attendSonAccord(p, m))) continue;
        prevenus.add(p.user_id);
        await prevenirMembre(p, { titre: '{A}, un nouveau match t’attend', texte: 'Vous vous êtes choisis tous les deux. Tu es encore en discussion : veux-tu ouvrir ce nouveau match maintenant ? Sinon, il s’ouvrira à la fin de ta discussion.', bouton: 'Ouvrir mon nouveau match', lien: '/mon-espace/#multiples' }).catch(() => {});
        deja.add(`${i.id}:${p.user_id}`); n += 1;
      }
    }
    if (n) await call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: 'accords_demandes', value: [...deja].slice(-1000), updated_at: now().toISOString() }) }).catch(() => {});
    return n;
  }
  async function miseEnRelationAuto() {
    const reg = await reglagesPilote();
    if (!reg.actif) return [];
    const liste = await read('/rest/v1/annonce_interets?statut=eq.a_traiter&or=(reciproque.eq.true,reponse.eq.oui)&select=id,cible_ref,created_at,avis_ok_demandeur,avis_ok_cible,annonces!inner(id,pause_at,ref,prenom,status,en_match,test,email,pays,user_id,matching,situation,age_min,age_max,fiche_ref,outil_id,live_declare,matchs_bonus)&order=created_at.asc&limit=200').catch(() => []);
    const pris = new Set(), faits = [];
    const quota = await lecteurQuotas();
    for (const i of liste) {
      const a = i.annonces;
      if (!a || a.status !== 'publiee' || a.en_match || a.pause_at || pris.has(a.ref) || pris.has(i.cible_ref)) continue;
      if (!(await refLibre(i.cible_ref))) continue;
      // Un couple déjà dématché (ou bloqué, signalé) ne se rematche jamais tout seul (Lamia, 13 déc. 2026) :
      // de vieux cœurs restés « à traiter » rouvraient la discussion chaque heure (~2 par jour depuis fin novembre).
      if ((await refsExclues([a.ref])).has(Number(i.cible_ref))) { await patch('annonce_interets', `id=eq.${i.id}&statut=eq.a_traiter`, { statut: 'dematche' }).catch(() => {}); continue; }
      // Plus d'attente ni de question (Lamia, 16 nov. 2026) : deux « oui » font un match ; les différences s'affichent en rouge.
      // Un critère pas respecté : on attend que la personne concernée ait accepté la différence.
      if (avisManquants(i, await cotesAvis(a.ref, i.cible_ref)).length) continue;
      // Plus de match disponible d'un côté ou de l'autre : la demande attend (live ou formule).
      if (!(await quota(a)).ok) continue;
      const [ca] = i.cible_ref < REF_OUTIL ? await read(`/rest/v1/annonces?ref=eq.${i.cible_ref}&select=ref,email,pays,user_id,live_declare,matchs_bonus`).catch(() => []) : await read(`/rest/v1/profils_outil?ref=eq.${i.cible_ref}&select=ref,user_id,pays,matchs_bonus`).then((l) => l.map((x) => ({ ...x, fiche: true }))).catch(() => []);
      if (ca && !(await quota(ca)).ok) continue;
      const r = await appliquerStatut(i.id, 'mis_en_relation').catch(() => ({ error: 'erreur' }));
      if (r.error) continue;
      pris.add(a.ref); pris.add(i.cible_ref);
      faits.push(`n° ${a.ref} ↔ n° ${i.cible_ref}`);
    }
    return faits;
  }
  // Les deux ont dit oui à des propositions croisées : on enregistre l'accord comme un intérêt réciproque.
  async function accordCroise(pourRef, cibleRef) {
    const [x, y] = pourRef < REF_OUTIL ? [pourRef, cibleRef] : cibleRef < REF_OUTIL ? [cibleRef, pourRef] : [null, null];
    if (!x) return false;
    const [a] = await read(`/rest/v1/annonces?ref=eq.${x}&select=id`).catch(() => []);
    if (!a) return false;
    const [deja] = await read(`/rest/v1/annonce_interets?demandeur_id=eq.${a.id}&cible_ref=eq.${y}&select=id`).catch(() => []);
    if (deja) await patch('annonce_interets', `id=eq.${deja.id}`, { reciproque: true, reponse: 'oui', repondu_at: now().toISOString() });
    else await insert('annonce_interets', { demandeur_id: a.id, cible_ref: y, via: 'lamia', reciproque: true, reponse: 'oui', repondu_at: now().toISOString() });
    if (y < REF_OUTIL) { const [c] = await read(`/rest/v1/annonces?ref=eq.${y}&select=id`).catch(() => []); if (c) await patch('annonce_interets', `demandeur_id=eq.${c.id}&cible_ref=eq.${x}`, { reciproque: true }).catch(() => {}); }
    return true;
  }
  // 2. Envoi en masse : pour chaque personne qui a un compte, les meilleurs profils (note de l'outil, sans blocage),
  //    proposés dans les deux sens. Une seule notification par personne.
  async function proposerEnMasse({ parPersonne, scoreMin } = {}) {
    const reg = await reglagesPilote();
    const N = parPersonne || reg.parPersonne, min = scoreMin ?? reg.scoreMin;
    const site = await read('/rest/v1/annonces?status=eq.publiee&test=eq.false&en_match=eq.false&pause_at=is.null&user_id=not.is.null&select=id,ref,prenom,genre,email,user_id,pays,live_declare,matchs_bonus').catch(() => []);
    const fiches = await read('/rest/v1/profils_outil?user_id=not.is.null&retire_at=is.null&pause_at=is.null&visible=eq.true&select=ref,user_id,pays,matchs_bonus').catch(() => []);
    const occupees = new Map();
    for (const x of await read('/rest/v1/annonce_interets?statut=eq.mis_en_relation&select=cible_ref').catch(() => [])) occupees.set(x.cible_ref, (occupees.get(x.cible_ref) || 0) + 1);
    const fichesLibres = [];
    for (const f of fiches) if (!occupees.has(f.ref) || occupees.get(f.ref) < limiteMatchs(await formuleDeProfil(f))) fichesLibres.push(f);
    const membres = new Map([...site.map((a) => [a.ref, a]), ...fichesLibres.map((f) => [f.ref, f])]);
    { const act = await usersActifs(); if (act) for (const [ref, m] of [...membres]) if (!act.has(m.user_id)) membres.delete(ref); }
    // Pas de nouvelle proposition à qui n'a plus de match disponible.
    const quota = await lecteurQuotas();
    for (const [ref, m] of [...membres]) if (!(await quota({ ...m, fiche: !m.id }).catch(() => ({ ok: true }))).ok) membres.delete(ref);
    const refs = [...membres.keys()];
    if (refs.length < 2) return { propositions: 0, personnes: 0 };
    const scores = await read(`/rest/v1/scores_outil?a_ref=in.(${refs.join(',')})&b_ref=in.(${refs.join(',')})&score=gte.${min}&or=(bloque.is.null,bloque.eq.false)&select=a_ref,b_ref,score&order=score.desc&limit=5000`).catch(() => []);
    const cle = (x, y) => (x < y ? `${x}-${y}` : `${y}-${x}`);
    const deja = new Set();
    for (const p of await read('/rest/v1/propositions?select=pour_ref,cible_ref&limit=20000').catch(() => [])) deja.add(cle(p.pour_ref, p.cible_ref));
    const idVersRef = new Map(site.map((a) => [a.id, a.ref]));
    const toutesAnnonces = await read('/rest/v1/annonces?select=id,ref&limit=5000').catch(() => []);
    for (const a of toutesAnnonces) idVersRef.set(a.id, a.ref);
    for (const i of await lireTout('/rest/v1/annonce_interets?select=demandeur_id,cible_ref&order=id').catch(() => [])) { const r = idVersRef.get(i.demandeur_id); if (r) deja.add(cle(r, i.cible_ref)); }
    for (const p of await lireTout('/rest/v1/annonce_passes?select=demandeur_id,cible_ref&order=id').catch(() => [])) { const r = idVersRef.get(p.demandeur_id); if (r) deja.add(cle(r, p.cible_ref)); }
    // Jamais reproposer un couple déjà dématché, bloqué ou signalé (1er déc. 2026).
    for (const d of await lireTout('/rest/v1/discussions?or=(dematch_at.not.is.null,close_raison.in.(dematch,bloque,signalee))&select=a_ref,b_ref&order=id').catch(() => [])) deja.add(cle(d.a_ref, d.b_ref));
    // Jamais reproposer une proposition que Lamia a retirée.
    for (const k of await pairesRetirees()) deja.add(k);
    // Propositions encore sans réponse (moins de 10 jours) : on n'en ajoute pas au-delà du nombre réglé.
    const enAttente = new Map();
    const depuis = encodeURIComponent(new Date(now().getTime() - 10 * 86400e3).toISOString());
    for (const p of await read(`/rest/v1/propositions?reponse=is.null&created_at=gte.${depuis}&select=pour_ref&limit=5000`).catch(() => [])) enAttente.set(p.pour_ref, (enAttente.get(p.pour_ref) || 0) + 1);
    const nouvelles = [], touches = new Set();
    for (const s of scores) {
      const k = cle(s.a_ref, s.b_ref);
      if (deja.has(k)) continue;
      if ((enAttente.get(s.a_ref) || 0) >= N || (enAttente.get(s.b_ref) || 0) >= N) continue;
      deja.add(k);
      nouvelles.push({ pour_ref: s.a_ref, cible_ref: s.b_ref, potentiel: s.score, auto: true }, { pour_ref: s.b_ref, cible_ref: s.a_ref, potentiel: s.score, auto: true });
      enAttente.set(s.a_ref, (enAttente.get(s.a_ref) || 0) + 1); enAttente.set(s.b_ref, (enAttente.get(s.b_ref) || 0) + 1);
      touches.add(s.a_ref); touches.add(s.b_ref);
    }
    for (let i = 0; i < nouvelles.length; i += 500) await call('/rest/v1/propositions?on_conflict=pour_ref,cible_ref', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify(nouvelles.slice(i, i + 500)) });
    for (const ref of touches) {
      const m = membres.get(ref);
      const membre = ref < REF_OUTIL ? m : await compteParRef(ref).catch(() => null);
      const n = nouvelles.filter((x) => x.pour_ref === ref).length;
      await prevenirMembre(membre, { titre: `{A}, TAYRI te propose ${n > 1 ? `${n} profils` : 'un profil'}`, texte: 'Voici des profils qui te correspondent. Découvre leurs fiches (anonymes) dans ton espace et dis oui ou non : si l’autre personne dit oui aussi, vous êtes mis en relation tout de suite.', bouton: 'Voir mes propositions', lien: '/mon-espace/#propositions' }).catch(() => {});
    }
    return { propositions: nouvelles.length, personnes: touches.size };
  }
  // Paires bloquées (les deux ont dit oui mais pas mises en relation) : on prévient les deux personnes, une fois par raison.
  //  · plein : l'un a déjà son match en cours (sa formule est pleine) ; il peut terminer ce match ou changer de formule.
  //  · pause : l'un a mis les rencontres en pause ; il peut reprendre.
  //  · retire : l'un n'est plus là ; la demande se ferme (« plus disponible » chez l'autre).
  async function alerterBloques() {
    const liste = await read('/rest/v1/annonce_interets?statut=eq.a_traiter&or=(reciproque.eq.true,reponse.eq.oui)&select=id,cible_ref,bloque_alerte,annonces!inner(id,ref,prenom,genre,email,user_id,status,en_match,pause_at,test)&order=created_at.asc&limit=300').catch(() => []);
    let n = 0;
    for (const i of liste) {
      const a = i.annonces;
      if (!a || a.test) continue;
      // L'autre côté : profil du site ou fiche du live.
      let c = null, cRetire = false, cPause = false, cPlein = false;
      if (i.cible_ref < REF_OUTIL) {
        [c] = await read(`/rest/v1/annonces?ref=eq.${i.cible_ref}&select=ref,prenom,genre,email,user_id,status,en_match,pause_at`).catch(() => []);
        cRetire = !c || c.status !== 'publiee'; cPause = Boolean(c?.pause_at); cPlein = Boolean(c?.en_match);
      } else {
        const [o] = await read(`/rest/v1/profils_outil?ref=eq.${i.cible_ref}&select=ref,user_id,retire_at,pause_at,effacement_at`).catch(() => []);
        c = o ? { ref: o.ref, user_id: o.user_id } : null;
        cRetire = !o || Boolean(o.retire_at || o.effacement_at); cPause = Boolean(o?.pause_at);
        cPlein = !cRetire && !cPause && !(await refLibre(i.cible_ref));
      }
      const aRetire = a.status !== 'publiee', aPause = Boolean(a.pause_at), aPlein = Boolean(a.en_match);
      const raison = aRetire || cRetire ? 'retire' : aPause ? `pause:${a.ref}` : cPause ? `pause:${i.cible_ref}` : aPlein ? `plein:${a.ref}` : cPlein ? `plein:${i.cible_ref}` : '';
      if (!raison || raison === i.bloque_alerte) continue;
      const [type, quiRef] = raison.split(':');
      const bloque = Number(quiRef) === a.ref ? a : c, libre = Number(quiRef) === a.ref ? c : a;
      const refAutreDe = (m) => (m === a ? i.cible_ref : a.ref);
      if (type === 'retire') {
        // Celui qui reste apprend simplement que la personne n'est plus disponible.
        const reste = aRetire ? (cRetire ? null : c) : a;
        await patch('annonce_interets', `id=eq.${i.id}`, { statut: 'pas_compatible', bloque_alerte: raison, bloque_alerte_at: now().toISOString() }).catch(() => {});
        if (reste?.user_id || reste?.email) await prevenirMembre(reste, { titre: '{A}, une demande s’est fermée', texte: `Le profil n° ${refAutreDe(reste)} n’est plus disponible sur TAYRI. Ton profil reste visible : d’autres belles rencontres t’attendent dans le swipe.`, bouton: 'Aller au swipe', lien: '/rencontres/swipe/' }).catch(() => {});
        n += 1; continue;
      }
      if (type === 'pause') {
        if (bloque?.user_id || bloque?.email) await prevenirMembre(bloque, { titre: '{A}, quelqu’un t’a dit oui aussi', texte: `Le profil n° ${refAutreDe(bloque)} et toi, vous vous êtes choisis. Comme tes rencontres sont en pause, votre mise en relation attend. Reprends les rencontres dans ton espace pour qu’elle s’ouvre.`, bouton: 'Reprendre les rencontres' }).catch(() => {});
        if (libre?.user_id || libre?.email) await prevenirMembre(libre, { titre: '{A}, c’est réciproque, mais il faut patienter', texte: `Le profil n° ${refAutreDe(libre)} t’a dit oui aussi. Cette personne a mis ses rencontres en pause : vous serez mis en relation dès son retour. Rien à faire de ton côté.` }).catch(() => {});
      } else {
        if (bloque?.user_id || bloque?.email) await prevenirMembre(bloque, { titre: '{A}, quelqu’un t’a dit oui aussi', texte: `Le profil n° ${refAutreDe(bloque)} et toi, vous vous êtes choisis. Tu as déjà autant de matchs en cours que ta formule le permet : votre mise en relation attend. Termine un match en cours, ou choisis une formule avec plus de matchs en même temps pour l’ouvrir tout de suite.`, bouton: 'Voir les formules', lien: '/abonnement/' }).catch(() => {});
        if (libre?.user_id || libre?.email) await prevenirMembre(libre, { titre: '{A}, c’est réciproque, mais il faut patienter', texte: `Le profil n° ${refAutreDe(libre)} t’a dit oui aussi. Cette personne termine un autre échange : vous serez mis en relation dès qu’elle sera libre. Rien à faire de ton côté.` }).catch(() => {});
      }
      await patch('annonce_interets', `id=eq.${i.id}`, { bloque_alerte: raison, bloque_alerte_at: now().toISOString() }).catch(() => {});
      n += 1;
    }
    return n;
  }
  // Un profil validé sans ses 2 photos n'est pas normal (Lamia, 15 nov. 2026) : il repasse « à vérifier » (invisible),
  // la personne est prévenue une fois, et Lamia le vérifie après réception de ses photos.
  async function suspendreSansPhotos() {
    // Les profils créés pendant le live (reliés à une fiche) aussi : sans leurs 2 photos sur le site, ils ne sont pas validés (16 nov. 2026).
    const pub = await read('/rest/v1/annonces?status=eq.publiee&test=eq.false&select=*&limit=2000').catch(() => []);
    if (!pub.length) return 0;
    const n = new Map();
    for (let i = 0; i < pub.length; i += 150) {
      const ids = pub.slice(i, i + 150).map((a) => a.id).join(',');
      const photos = await read(`/rest/v1/annonce_files?kind=eq.photo&annonce_id=in.(${ids})&select=annonce_id`).catch(() => null);
      if (!photos) return 0; // Une panne ne signifie jamais que les membres n'ont plus de photos.
      for (const f of photos) n.set(f.annonce_id, (n.get(f.annonce_id) || 0) + 1);
    }
    const sans = pub.filter((a) => !correctionPhotosEnCours(a) && (n.get(a.id) || 0) < 2);
    for (const a of sans) {
      await patch('annonces', `id=eq.${a.id}`, { status: 'a_verifier' });
      await prevenirMembre(a, { titre: '{A}, ajoute tes 2 photos', texte: `Ton profil n° ${a.ref} n’est plus visible pour l’instant : il manque tes 2 photos (des vraies photos de toi, deux photos différentes). Ajoute-les depuis ton espace : ton profil est revalidé tout de suite. Elles ne sont jamais publiées.`, bouton: 'Ajouter mes photos', lien: '/mon-espace/#photos' }).catch(() => {});
    }
    if (sans.length) await journaliser({ titre: `${sans.length} profil${sans.length > 1 ? 's' : ''} sans photos remis en attente`, lignes: [`N° ${sans.map((a) => a.ref).join(', ')} : invisibles jusqu’à réception de leurs 2 photos et validation de Lamia.`], categorie: 'profil' }, { call, read }).catch(() => {});
    return sans.length;
  }
  // Nettoyage du 17 nov. 2026 (document de règles validé par Lamia), fait une seule fois au passage de 18 h :
  // les 12 profils suspendus sans photos sont prévenus, et les profils validés à qui il manque l'essentiel sont invités à compléter (sans blocage).
  const ESSENTIELS = [['profession', 'ton métier'], ['niveauEtudeCategorie', 'ton niveau d’études'], ['religion', 'ta religion'], ['villageOrigine', 'ton village d’origine']];
  const manquesEssentiels = (a) => {
    const m = a.matching || {};
    const l = ESSENTIELS.filter(([k]) => !String(m[k] || '').trim()).map(([, t]) => t);
    if (!(Array.isArray(m.origineTags) && m.origineTags.length)) l.push('ton origine');
    return l;
  };
  async function nettoyageRegles17nov() {
    const [fait] = await read('/rest/v1/platform_settings?key=eq.nettoyage_regles_17nov&select=value').catch(() => [null]);
    if (fait !== undefined) return 0;
    await call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: 'nettoyage_regles_17nov', value: { le: now().toISOString() } }) });
    let n = 0;
    const suspendus = await read('/rest/v1/annonces?ref=in.(71,92,95,103,129,149,168,174,180,198,215,271)&status=eq.a_verifier&select=*').catch(() => []);
    for (const a of suspendus) {
      await prevenirMembre(a, { titre: '{A}, ajoute tes 2 photos', texte: `Ton profil n° ${a.ref} n’est plus visible pour l’instant : il manque tes 2 photos. Ajoute-les depuis ton espace : ton profil est revalidé tout de suite. Elles ne sont jamais publiées.`, bouton: 'Ajouter mes photos', lien: '/mon-espace/#photos' }).catch(() => {});
      n += 1;
    }
    const valides = await read('/rest/v1/annonces?status=eq.publiee&test=eq.false&select=*&limit=2000').catch(() => []);
    for (const a of valides) {
      const m = manquesEssentiels(a);
      if (!m.length) continue;
      await prevenirMembre(a, { titre: '{A}, complète ton profil', texte: `La personne que tu choisis va le voir. Il manque : ${m.join(', ')}. Une minute suffit.`, bouton: 'Compléter mon profil', lien: '/mon-espace/#modifier' }).catch(() => {});
      n += 1;
    }
    await journaliser({ titre: 'Nettoyage des règles (17 nov.)', lignes: [`${suspendus.length} profils sans photos prévenus, ${n - suspendus.length} profils invités à compléter.`], categorie: 'profil' }, { call, read }).catch(() => {});
    return n;
  }
  async function piloteAuto({ proposer = false, reglages = {} } = {}) {
    await suspendreSansPhotos().catch(() => 0);
    await suspendreEnRetard({ read, call, now, prevenir: prevenirMembre }).catch(() => 0);
    const reg = await reglagesPilote();
    if (!reg.actif && !proposer) return { actif: false };
    const avis = await avisAuto().catch(() => 0);
    const relances = proposer ? await relancerIncomplets().catch(() => 0) : 0;
    const relations = await miseEnRelationAuto();
    const bloques = await alerterBloques().catch(() => 0);
    const envoi = proposer ? await proposerEnMasse(reglages) : { propositions: 0, personnes: 0 };
    const dernier = { le: now().toISOString(), relations: relations.length, propositions: envoi.propositions, personnes: envoi.personnes, avis, relances, bloques };
    if (relations.length || envoi.propositions || proposer) await noterPilote({ dernier });
    return { actif: reg.actif, relations, avis, relances, bloques, ...envoi };
  }

  async function noterInteret(a, ref, via = 'bouton', envoi = {}) {
    if (a.status !== 'publiee') return null;
    // Un numéro deviné ne permet pas de choisir un profil en attente, même avec 2 photos.
    let cibleValidee = null;
    if (ref < REF_OUTIL) {
      [cibleValidee] = await read(`/rest/v1/annonces?ref=eq.${ref}&status=eq.publiee&select=id,ref,prenom,genre,status,email,user_id,interet_notifie_at`).catch(() => []);
      if (cibleValidee?.status !== 'publiee') return null;
    } else {
      const [fiche] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&visible=eq.true&retire_at=is.null&select=ref,user_id`).catch(() => []);
      if (!fiche || (fiche.user_id && !(await comptesValides([fiche])).has(fiche.user_id))) return null;
    }
    if (!(await memeCohorte(a, ref))) return null;
    if (await blocageEntre({ read }, a.ref, ref)) return false; // sans rien dire : la personne bloquée ne doit pas le savoir
    const miennes = await refsDe(a);
    if (miennes.includes(ref)) return false; // sa propre fiche
    const cree = await creerInteretUnique(call, { demandeur_id: a.id, cible_ref: ref, via, ...envoi.donnees });
    envoi.cree = Boolean(cree);
    if (!cree) {
      const [deja] = await read(`/rest/v1/annonce_interets?demandeur_id=eq.${a.id}&cible_ref=eq.${ref}&select=statut,reciproque,reponse`);
      return Boolean(deja && ['a_traiter','en_reserve','mis_en_relation'].includes(deja.statut) && deja.reciproque);
    }
    // L'insert unique ci-dessus est le garde-fou contre les alertes au second clic.
    // On relit la cible : une fiche devenue liée à un compte n'a plus à être relayée.
    if (ref >= REF_OUTIL && !a.test) {
      const [fiche] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&select=ref,user_id,visible,retire_at,effacement_at,bloque_at,pause_at`).catch(() => []);
      envoi.a_relayer = ficheSansCompteActive(fiche);
      if (envoi.a_relayer) await alerter({
        titre: `Demande à transmettre · n° ${a.ref} → fiche n° ${ref}`,
        lignes: [`La fiche n° ${ref} n’a pas de compte pour voir cette demande.`, 'Ouvre les demandes à transmettre : le profil anonyme du demandeur et le TikTok du destinataire sont prêts.'],
        lien: LIEN_MATCHS_A_RELAYER,
        tag: 'match_a_relayer',
      }).catch(() => {});
    }
    // La personne visée a une fiche du live et swipe aussi : elle a peut-être déjà choisi celle-ci.
    const profilCible = await annonceDeFiche(ref);
    const retourFiche = profilCible ? (await read(`/rest/v1/annonce_interets?demandeur_id=eq.${profilCible.id}&cible_ref=in.(${miennes.join(',')})&statut=in.(a_traiter,en_reserve,mis_en_relation)&select=id,statut,reponse`).catch(() => [])).find((i) => i.reponse !== 'non') : null;
    if (ref >= REF_OUTIL && !retourFiche) {
      // Fiche de l'outil reliée à un compte : la personne est prévenue par email (sans savoir qui).
      const [f] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&user_id=not.is.null&select=ref,user_id,genre,interet_notifie_at`).catch(() => []);
      if (f) { const u = await compteDe(f.user_id); if (u?.email) await prevenirChoisi({ ref: f.ref, user_id: f.user_id, genre: f.genre, email: u.email, prenom: u.user_metadata?.first_name || '', interet_notifie_at: f.interet_notifie_at }, false, 'profils_outil', cree.id); }
      return false;
    }
    const c = retourFiche ? profilCible : cibleValidee;
    if (!c) return false;
    const retour = retourFiche || (await read(`/rest/v1/annonce_interets?demandeur_id=eq.${c.id}&cible_ref=in.(${miennes.join(',')})&statut=in.(a_traiter,en_reserve,mis_en_relation)&select=id,statut,reponse`).catch(() => [])).find((i) => i.reponse !== 'non');
    if (!retour) { await prevenirChoisi(c, false, 'annonces', cree.id); return false; }
    await prevenirChoisi(c, true, 'annonces', cree.id);
    await prevenirChoisi(a, true, 'annonces', retour.id);
    await patch('annonce_interets', `id=eq.${retour.id}`, { reciproque: true }).catch(() => {});
    await patch('annonce_interets', `demandeur_id=eq.${a.id}&cible_ref=eq.${ref}`, { reciproque: true }).catch(() => {});
    // Pilote automatique : mise en relation tout de suite si les deux profils sont validés et libres.
    const faits = await miseEnRelationAuto().catch(() => []);
    if (!faits.length) await alerter({ titre: `Intérêt réciproque · n° ${a.ref} ↔ n° ${c.ref}`, lignes: [`${a.prenom} (n° ${a.ref}) et ${c.prenom} (n° ${c.ref}) se sont choisis l’un l’autre.`, [a, c].every((x) => x.status === 'publiee') ? 'Les deux profils sont publiés.' : 'Un des deux profils n’est pas encore vérifié : la mise en relation se fera dès qu’il sera validé.'], lien: '/tableau-de-bord#activite', tag: 'reciproque' }).catch(() => {});
    return true;
  }
  // Swipe : profils de l'autre genre, pas encore vus (ni choisis ni passés).
  // Le genre du membre connecté (son annonce, sinon sa fiche du live), pour ouvrir les profils sur l'autre genre.
  // Test Google Play : un membre sur Android demande à être testeur (son accord, son adresse de compte).
  if (action === 'testeur_play') {
    if (!user?.email) return json({ error: 'login_required' }, 401);
    const deja = (await read(`/rest/v1/testeurs_play?user_id=eq.${user.id}&select=user_id`).catch(() => [])).length > 0;
    await call('/rest/v1/testeurs_play?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: user.id, email: String(user.email).toLowerCase(), appli_installee: b.installee === true }) });
    // Lamia est prévenue de chaque nouveau « Oui » ; elle le retrouve dans Confidences > Testeurs Play.
    if (!deja && alerter) {
      const [a] = await read(`/rest/v1/annonces?user_id=eq.${user.id}&select=ref,prenom&limit=1`).catch(() => []);
      await alerter({ titre: `Nouveau testeur Google Play${a?.prenom ? ` : ${a.prenom}` : ''}`, lignes: [a?.ref ? `Profil ${a.ref} · ${String(user.email).toLowerCase()}` : String(user.email).toLowerCase(), 'Il sera ajouté à la liste Google Play demain matin, puis recevra le lien dans sa conversation.'], lien: '/confidences-lamia/#testeurs', tag: 'testeur' }).catch(() => {});
    }
    return json({ ok: true });
  }
  if (action === 'mon_genre') {
    if (!user) return json({ error: 'login_required' }, 401);
    const [a] = await read(`/rest/v1/annonces?user_id=eq.${user.id}&select=genre&order=created_at.desc&limit=1`).catch(() => []);
    const [o] = a ? [] : await read(`/rest/v1/profils_outil?user_id=eq.${user.id}&retire_at=is.null&select=genre&limit=1`).catch(() => []);
    return json({ ok: true, genre: a?.genre || o?.genre || null });
  }
  // Recherche directe d'une référence annoncée en live : indépendante des filtres
  // de découverte, mais jamais des retraits, blocages et contrôles de confidentialité.
  if (action === 'annonce_swipe_chercher') {
    if (!user) return json({ error: 'login_required' }, 401);
    const a = await profilOuFicheLive();
    if (!a) return json({ error: 'pas_de_profil' }, 404);
    const ref = Number(b.ref);
    if (!Number.isSafeInteger(ref) || ref <= 0) return json({ error: 'bad_request' }, 400);
    const mes = await refsDe(a);
    if (mes.includes(ref) || (await refsExclues(mes)).has(ref)) return json({ error: 'profil_indisponible' }, 404);
    const autres = a.test ? await listePublique({ tests: true }) : await listePublique();
    const p = autres.find((x) => Number(x.ref) === ref && x.genre === (a.genre === 'femme' ? 'homme' : 'femme'));
    if (!p) return json({ error: 'profil_indisponible' }, 404);
    const moi = { age: ageAu(a.birth_date, now()), age_min: a.age_min, age_max: a.age_max, pays: a.pays, secteur: a.matching?.zoneGeo || '' };
    return json({ ok: true, profil: { ...p, hors_criteres: !accepteParSesCriteres(p, moi) || !dansMesCriteres(moi, p) } });
  }
  if (action === 'annonce_swipe_liste') {
    if (!user) return json({ error: 'login_required' }, 401);
    await noterVisite();
    const a = await profilOuFicheLive();
    if (!a) {
      // Fiche créée en live pas encore confirmée, ou incomplète : ne pas lui demander de refaire un profil.
      const [fiche] = await read(`/rest/v1/profils_outil?user_id=eq.${user.id}&retire_at=is.null&select=ref,confirme_at&limit=1`).catch(() => []);
      if (!fiche) {
        // Modérateur sans annonce : il lit les annonces, mais sans profil il ne swipe pas et ne matche pas.
        const [off] = await read(`/rest/v1/formules_offertes?email=eq.${encodeURIComponent(String(user.email || '').toLowerCase())}&raison=eq.moderateur&select=email`).catch(() => []);
        if (off) return json({ error: 'moderateur_sans_annonce' }, 404);
      }
      // Fiche à confirmer : on donne directement son lien, pour la confirmer en un geste.
      return json({ error: !fiche ? 'pas_de_profil' : 'fiche_a_confirmer', lien: fiche ? `https://lamia-femme-berbere.com/rencontres/confirmer/?n=${fiche.ref}&t=${jetonAnnonce(env, `outil-${fiche.ref}`, 'confirmer')}` : undefined }, 404);
    }
    if (a.pause_at) return json({ error: 'annonce_en_pause' }, 409);
    if (await manqueMedias(a)) return json({ error: 'photos_requises' }, 403);
    const [deja, passes] = await Promise.all([
      read(`/rest/v1/annonce_interets?demandeur_id=eq.${a.id}&select=cible_ref`).catch(() => []),
      read(`/rest/v1/annonce_passes?demandeur_id=eq.${a.id}&select=cible_ref`).catch(() => []),
    ]);
    // Jamais proposés : soi-même, les profils déjà choisis et les blocages. Les profils passés reviennent en fin de pile.
    const vus = new Set([a.ref, ...deja.map((x) => x.cible_ref), ...(await refsDe(a)), ...(await refsExclues(await refsDe(a)))]);
    const dejaPasses = new Set(passes.map((x) => x.cible_ref));
    const autre = a.genre === 'femme' ? 'homme' : 'femme';
    // Un compte de test ne voit que les profils de test : il ne doit jamais déranger un vrai membre.
    const dormants = a.test ? new Set() : await refsInactives();
    const choisi = await quiMaChoisi(a);
    let profils = (await listePublique({ tests: Boolean(a.test), voitDiscrets: new Set(choisi) })).filter((p) => p.genre === autre && !vus.has(p.ref) && !dormants.has(p.ref));
    const f = await maFormule(), faits = await swipesDuJour(a);
    const voitChoix = Boolean(f.quiMaChoisi || (await passQuiChoisi()));
    const moi = { age: ageAu(a.birth_date, now()), age_min: a.age_min, age_max: a.age_max, pays: a.pays, secteur: a.matching?.zoneGeo || '' };
    // Barrière : les profils qui cherchent un autre âge (à 7 ans près) ou une autre zone que la mienne ne me sont pas proposés, sauf s'ils m'ont choisi·e.
    { const mOntChoisi = new Set(choisi); profils = profils.filter((p) => mOntChoisi.has(p.ref) || accepteParSesCriteres(p, moi)); }
    // Les plus compatibles d'abord : ceux qui me cherchent aussi, puis le score de l'outil de Lamia (celui de la fiche du live aussi), sinon le potentiel calculé ici.
    { const refs = await refsDe(a);
      const so = await read(`/rest/v1/scores_outil?or=(a_ref.in.(${refs.join(',')}),b_ref.in.(${refs.join(',')}))&select=a_ref,b_ref,score&order=score.desc&limit=3000`).catch(() => []);
      const sc = new Map();
      for (const r of so) { const k = refs.includes(r.a_ref) ? r.b_ref : r.a_ref; if (!sc.has(k)) sc.set(k, r.score); }
      const A = fichePotentiel(a, { age: moi.age });
      const noter = (p) => { try { return sc.get(p.ref) ?? potentiel(A, fichePotentiel(p, { outil: true })).score; } catch { return -1; } };
            // D'abord les personnes qui ont un compte : elles seules peuvent répondre tout de suite.
      const [ca, cf] = await Promise.all([read('/rest/v1/annonces?user_id=not.is.null&select=ref,user_id&limit=5000').catch(() => []), read('/rest/v1/profils_outil?user_id=not.is.null&select=ref,user_id&limit=5000').catch(() => [])]);
      const avecCompte = new Set([...ca, ...cf].map((x) => x.ref));
      // Déjà en match en formule Découverte (29 déc. 2026) : la personne ne discute qu'avec son match, sa réponse risque de tarder.
      // Ces profils passent après les autres, avec un mot sur la carte et à l'envoi du cœur.
      const compteDeRef = new Map([...ca, ...cf].map((x) => [Number(x.ref), x.user_id]));
      const [rel, fermees] = await Promise.all([
        read('/rest/v1/annonce_interets?statut=eq.mis_en_relation&select=id,cible_ref,annonces!inner(ref)&limit=3000').catch(() => []),
        read('/rest/v1/discussions?or=(dematch_at.not.is.null,and(close_raison.not.is.null,close_raison.neq.doublon))&select=interet_id&limit=5000').catch(() => []),
      ]);
      const closes = new Set(fermees.map((d) => d.interet_id));
      const comptesEnMatch = new Set(rel.filter((i) => !closes.has(i.id)).flatMap((i) => [i.cible_ref, i.annonces?.ref]).map((r) => compteDeRef.get(Number(r)) || `ref-${r}`));
      const st = await statutsParUser();
      const occupe = (p) => { const u = compteDeRef.get(Number(p.ref)) || `ref-${p.ref}`; return comptesEnMatch.has(u) && !st.get(u); };
      // Puis les personnes venues ces 14 derniers jours (vraie dernière visite, 29 déc. 2026) : elles répondent vraiment.
      const vr = await read(`/rest/v1/annonces?vu_at=gte.${new Date(now().getTime() - 14 * 864e5).toISOString()}&select=ref,fiche_ref&limit=5000`).catch(() => []);
      const recents = new Set(vr.flatMap((x) => [x.ref, x.fiche_ref]).filter(Boolean).map(Number));
      profils = profils.map((p) => (occupe(p) ? { ...p, deja_en_match: true } : p)).map((p, i) => ({ p, i, c: avecCompte.has(p.ref) ? 1 : 0, l: p.deja_en_match ? 0 : 1, r: recents.has(Number(p.ref)) ? 1 : 0, m: ageEtLieuOk(moi, p) ? 1 : 0, s: noter(p) })).sort((x, y) => y.c - x.c || y.l - x.l || y.r - x.r || y.m - x.m || y.s - x.s || x.i - y.i).map((x) => x.p);
      // Le swipe ne s'arrête jamais. D'abord les profils jamais vus dans ses critères (âge et localisation), puis ceux hors critères,
      // puis les profils déjà passés, dans un ordre mélangé pour que chaque tour soit différent.
      const c = new Set(voitChoix ? choisi : []);
      const danslesCriteres = (p) => c.has(p.ref) || dansMesCriteres(moi, p);
      const melange = (l) => { const m = [...l]; for (let i = m.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [m[i], m[j]] = [m[j], m[i]]; } return m; };
      const jamaisVus = profils.filter((p) => !dejaPasses.has(p.ref)), revus = profils.filter((p) => dejaPasses.has(p.ref));
      const marquer = (l, extra) => l.map((p) => ({ ...p, ...extra }));
      profils = [
        ...jamaisVus.filter(danslesCriteres),
        ...marquer(jamaisVus.filter((p) => !danslesCriteres(p)), { hors_criteres: true }),
        ...marquer(melange(revus.filter(danslesCriteres)), { revu: true }),
        ...marquer(melange(revus.filter((p) => !danslesCriteres(p))), { revu: true, hors_criteres: true }),
      ]; }
    // Profils mis en avant (service payant) : d'abord, parmi les profils jamais vus qui correspondent aux critères.
    { const av = (p) => p.en_avant && !p.revu && !p.hors_criteres; profils = [...profils.filter(av), ...profils.filter((p) => !av(p))]; }
    // « Qui m'a choisi·e » (Passion, Prestige, ou acheté pour 24 heures) : ces profils passent en tête, marqués. Sinon : seulement leur nombre.
    if (voitChoix) { const c = new Set(choisi); profils = [...profils.filter((p) => c.has(p.ref)).map((p) => ({ ...p, ta_choisi: true })), ...profils.filter((p) => !c.has(p.ref))]; }
    // Cœurs prioritaires (Prestige, 8 déc. 2026) : le profil d'un abonné Prestige qui m'a choisi·e passe en tête de ma pile,
    // même si je ne vois pas « qui m'a choisi·e ». Les cœurs avec message restent au-dessus.
    { const st = await statutsParUser();
      const recus = await read(`/rest/v1/annonce_interets?cible_ref=in.(${(await refsDe(a)).join(',')})&statut=eq.a_traiter&reponse=is.null&select=annonces!inner(ref,user_id)&limit=200`).catch(() => []);
      const prio = new Set(recus.filter((x) => x.annonces?.user_id && st.get(x.annonces.user_id) === 'prestige').map((x) => x.annonces.ref));
      if (prio.size) profils = [...profils.filter((p) => prio.has(p.ref)), ...profils.filter((p) => !prio.has(p.ref))]; }
    // Cœurs avec message : payés par l'autre, ils passent en tête pour tout le monde, la phrase affichée.
    { const coeurs = await read(`/rest/v1/annonce_interets?cible_ref=in.(${(await refsDe(a)).join(',')})&or=(message.not.is.null,message_at.not.is.null)&statut=eq.a_traiter&select=message,message_at,annonces!inner(ref)&order=message_at.desc&limit=50`).catch(() => []);
      const mots = new Map(coeurs.filter((c) => c.annonces?.ref).map((c) => [c.annonces.ref, c.message]));
      if (mots.size) profils = [...profils.filter((p) => mots.has(p.ref)).map((p) => ({ ...p, ta_choisi: true, coeur_message: mots.get(p.ref) })), ...profils.filter((p) => !mots.has(p.ref))]; }
    await avantagesDuMois(f).catch(() => {});
    const credits = user.email ? (await etatAbonnement(user.email, { env }).catch(() => ({}))).unites?.coeur_message || 0 : 0;
    // Filtre par ville, région ou région d'origine (Lamia, 29 déc. 2026), appliqué ici pour ne jamais envoyer les villes.
    if (b.lieu && typeof b.lieu === 'object' && ['ville', 'region', 'origine'].some((k) => clean(b.lieu[k], 80))) {
      const filtre = { ville: clean(b.lieu.ville, 80), region: clean(b.lieu.region, 80), origine: clean(b.lieu.origine, 80) };
      profils = profils.filter((p) => lieuOk(p.ref, filtre, b.lieu.inconnus === true));
    }
    const restants = f.swipesJour ? Math.max(0, f.swipesJour - faits) : null;
    const matchs = { actifs: await matchsEnCours(a), limite: limiteMatchs(f, a), formule: f.id };
    const mc = a.matching || {};
    const criteres = { age_min: a.age_min || null, age_max: a.age_max || null, religion: mc.religionRecherche && mc.religionRecherche !== 'Pas important' ? mc.religionRecherche : '', pratique: mc.pratiqueRecherche && mc.pratiqueRecherche !== 'Pas important' ? mc.pratiqueRecherche : '' };
    return json({ ok: true, mes_lieux: a.test || a.fiche_ref || !a.user_id ? null : { ville: a.ville || '', region: a.matching?.regionResidence || '', origine: a.matching?.villageOrigine || '' }, mode_test: a.test === true, ma_ref: a.ref, sincerite: await sincere(), retour: f.retourSwipe ?? null, invisible: a.status === 'a_verifier', a_completer: a.status === 'a_verifier' ? listeACompleter(a, await mesMedias(a).catch(() => null)) : [], profils, criteres, adresse: adresse(a.genre, a.prenom || user.user_metadata?.first_name), genre: autre, formule: f.id, algerie: enAlgerie(a), quota: { limite: f.swipesJour, restants }, choisi: { nombre: choisi.length, refs: voitChoix ? choisi : [] }, essai_passion: await essaiPassionPossible(f, a, user), matchs, coeurs_message: credits, coeurs_payants: f.id === 'decouverte' && env?.COEUR_ANIME_PAYANT_ACTIVE === 'true', coeur_anime_achat_actif: env?.COEUR_ANIME_PAYANT_ACTIVE === 'true' });
  }
  if (action === 'annonce_swipe') {
    if (!user) return json({ error: 'login_required' }, 401);
    const a = await profilOuFicheLive();
    if (!a) return json({ error: 'pas_de_profil' }, 404);
    if (a.status !== 'publiee') return json({ error: 'profil_non_verifie' }, 403);
    const ref = Number.parseInt(b.ref, 10);
    if (!(ref > 0) || ref === a.ref || !['oui', 'non'].includes(b.choix)) return json({ error: 'bad_request' }, 400);
    const f = await maFormule();
    if (b.choix === 'oui' && a.bloque_at) return json({error:'profil_non_verifie'},403);
    if (b.choix === 'oui' && a.pause_at) return json({ error: 'annonce_en_pause' }, 409);
    if (b.choix === 'oui' && await manqueMedias(a)) return json({ error: 'photos_requises' }, 403);
    if (b.choix === 'oui' && incompletPourMatcher(a).length) return json({ error: 'profil_incomplet', manques: incompletPourMatcher(a) }, 403);
    if (b.choix === 'non') { const refus = await gardeCohorte(a, ref); if (refus) return refus; await insert('annonce_passes', { demandeur_id: a.id, cible_ref: ref }).catch(() => {}); return json({ ok: true }); }
    if (!(await sincere())) return json({ error: 'sincerite_requise' }, 403);
    { const refus = await gardeCohorte(a, ref); if (refus) return refus; }
    { const [ancien] = await read(`/rest/v1/annonce_interets?demandeur_id=eq.${a.id}&cible_ref=eq.${ref}&select=statut,reponse`);
      if (ancien?.statut === 'pas_compatible' && ancien.reponse === 'non') return json({ error: 'reinvitation_requise' }, 402); }
    if ((await refsDematchees({ read }, await refsDe(a))).has(ref)) return json({ error: 'profil_indisponible' }, 404);
    if (await horsDeSesCriteres(a, ref)) return json({ error: 'hors_de_ses_criteres' }, 409);
    const actifs = await matchsEnCours(a), limite = limiteMatchs(f, a);
    if (actifs >= limite) return json({ error: 'limite_matchs', actifs, limite, formule: f.id }, 409);
    { const q = await (await lecteurQuotas())(a, user?.app_metadata?.role === 'admin' ? f : null); if (!q.ok) return json({ error: 'quota_matchs', formule: q.formule, algerie: enAlgerie(a) }, 409); }
    const texte = String(b.message ?? '').trim();
    if (texte.length > 200) return json({error:'message_trop_long'},400);
    const mot = texte ? sansContact(clean(texte,200)) || null : null;
    const payant = f.id === 'decouverte' && env?.COEUR_ANIME_PAYANT_ACTIVE === 'true';
    const animeDemande = payant || b.coeur_anime === true;
    let credit = null, cibleRef = ref;
    const envoi = { donnees: { message: mot } };
    if (animeDemande) {
      try {
        const cible = await cibleReinvitation(a,ref);
        if (!cible) return json({error:'profil_indisponible'},404);
        const refsLiees = await familleInteret(ref);
        const anciens = await read(`/rest/v1/annonce_interets?demandeur_id=eq.${a.id}&cible_ref=in.(${refsLiees.join(',')})&select=*`);
        if (anciens.length) {
          const ancien = interetsSansDoublons(anciens,()=>cible.user_id,null,now())[0];
          if (ancien.statut === 'pas_compatible' && ancien.reponse === 'non') return json({error:'reinvitation_requise'},402);
          if (['a_traiter','en_reserve','mis_en_relation'].includes(ancien.statut)) return json({ok:true,deja:true,coeur_consomme:false,match:Boolean(ancien.reciproque),ref});
          return json({error:'interet_termine'},409);
        }
        const propres = (await contexteReinvitation(a)).refs;
        const recus = await read(`/rest/v1/annonce_interets?demandeur_id=eq.${cible.id}&cible_ref=in.(${propres.join(',')})&statut=in.(a_traiter,en_reserve)&select=id,reponse`);
        // Répondre à un cœur reçu reste gratuit, même depuis le swipe.
        const reponseGratuite = recus.some((i)=>i.reponse !== 'non');
        cibleRef = cible.ref || ref;
        if (!reponseGratuite) {
          credit = await consommerCredit(user.email,'coeur_message',{env});
          if (!credit) return json({error:'coeur_requis'},402);
          envoi.donnees.message_at = now().toISOString();
        }
      } catch { return json({error:'temporary_failure'},503); }
    }
    let match;
    try { match = await noterInteret(a,cibleRef,'swipe',envoi); }
    catch {
      if (!envoi.cree) { if (credit) await rendreCredit(credit,{env,email:user.email,type:'coeur_message'}).catch(()=>false); return json({error:'temporary_failure'},503); }
      match = false; // L'intérêt est bien enregistré : une notification en échec ne provoque pas un second débit.
    }
    if (!envoi.cree && credit) { await rendreCredit(credit,{env,email:user.email,type:'coeur_message'}).catch(()=>false); credit = null; }
    if (match === null) return json({error:'profil_non_verifie'},403);
    const coeurs = Number((await abonnementDe(user.email,{env}).catch(()=>({}))).unites?.coeur_message) || 0;
    return json({ok:true,match,ref,deja:envoi.cree === false,coeur_consomme:Boolean(credit),coeurs_message:coeurs,matchs:{actifs:actifs+(match?1:0),limite}});
  }
  // Déclaration de bonne foi : sans elle, pas de cœur ni de « oui ». Si la lecture échoue, on ne bloque personne.
  async function sincere() { return Boolean(user && (await read(`/rest/v1/declarations_sincerite?user_id=eq.${user.id}&select=user_id`).catch(() => [{}]))[0]); }
  if (action === 'annonce_sincerite') {
    if (!user) return json({ error: 'login_required' }, 401);
    if (b.accepte !== true) return json({ error: 'consent_required' }, 400);
    await call('/rest/v1/declarations_sincerite?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({ user_id: user.id, accepte_at: now().toISOString(), langue: ['fr', 'en', 'ar', 'kab'].includes(b.langue) ? b.langue : 'fr' }) });
    return json({ ok: true });
  }
  // Barrière des critères : on n'envoie pas de cœur à quelqu'un qui cherche un autre âge (à 7 ans près) ou une autre zone.
  // Sauf si cette personne m'a déjà choisi·e : là, c'est elle qui a fait le premier pas.
  async function horsDeSesCriteres(a, ref) {
    let lui = null;
    if (ref < REF_OUTIL) { const [c] = await read(`/rest/v1/annonces?ref=eq.${ref}&select=age_min,age_max,matching`).catch(() => []); if (c) lui = { age_min: c.age_min, age_max: c.age_max, secteur: c.matching?.zoneGeo || '' }; }
    else { const [o] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&select=age_min,age_max,secteur`).catch(() => []); lui = o || null; }
    if (!lui) return false;
    if (accepteParSesCriteres(lui, { age: a.age ?? ageAu(a.birth_date, now()), pays: a.pays })) return false;
    return !(await quiMaChoisi(a).catch(() => [])).includes(ref);
  }
  // Retirer un cœur encore en attente garde son historique et ne contourne jamais un accord déjà reçu.
  if (action === 'annonce_interet_annuler') {
    if (!user) return json({ error: 'login_required' }, 401);
    const id = String(b.id || '');
    if (!UUID.test(id)) return json({ error: 'bad_request' }, 400);
    try {
      const [i] = await read(`/rest/v1/annonce_interets?id=eq.${id}&select=id,demandeur_id,cible_ref,statut,reciproque,reponse,annule_motif,annonces!inner(user_id)`);
      if (!i || i.annonces?.user_id !== user.id) return json({ error: 'not_found' }, 404);
      const refs = await familleInteret(i.cible_ref), query = `demandeur_id=eq.${i.demandeur_id}&cible_ref=in.(${refs.join(',')})`;
      const lies = await read(`/rest/v1/annonce_interets?${query}&select=*`);
      const discussions = lies.some(x=>x.statut==='mis_en_relation') ? await lireDiscussionsEtat(user.id) : [];
      const encoreActif = (x) => ['a_traiter','en_reserve'].includes(x.statut) || (x.statut==='mis_en_relation' && !['termine','au_revoir'].includes(etatRelation(x,discussions,now()).code));
      const actifs = lies.filter(encoreActif);
      if (actifs.some((x)=>!interetAnnulable(x))) return json({error:'interet_non_annulable'},409);
      if (!actifs.length) return i.statut === 'pas_compatible' && i.annule_motif === 'demandeur' ? json({ok:true,deja:true}) : json({error:'interet_non_annulable'},409);
      const r = await call(`/rest/v1/annonce_interets?${query}&statut=eq.a_traiter&reciproque=eq.false&reponse=is.null`, {
        method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({statut:'pas_compatible',annule_motif:'demandeur',updated_at:now().toISOString()}),
      });
      if (!r.ok) return json({error:'temporary_failure'},503);
      if (!(await r.json()).length) return json({error:'interet_non_annulable'},409);
      const restants = await read(`/rest/v1/annonce_interets?${query}&statut=in.(a_traiter,en_reserve,mis_en_relation)&select=id,statut`);
      if (restants.some(encoreActif)) return json({error:'interet_non_annulable'},409);
      return json({ok:true});
    } catch { return json({ error: 'temporary_failure' }, 503); }
  }
  // Une réinvitation avec un nouveau message utilise son propre crédit ; chaque tentative exige un nouveau refus.
  if (action === 'annonce_relancer') {
    if (!user?.email) return json({ error: 'login_required' }, 401);
    const ref = Number(b.ref), texte = String(b.message ?? '').trim();
    if (!Number.isSafeInteger(ref) || ref <= 0) return json({ error: 'bad_request' }, 400);
    if (texte.length > 200) return json({ error: 'message_trop_long' }, 400);
    const mot = texte ? sansContact(clean(texte,200)) || null : null;
    let credit = null;
    const restituer = async () => {
      if (!credit) return true;
      const id = credit; credit = null;
      return rendreCredit(id, { env, email: user.email, type: 'reinvitation' }).catch(() => false);
    };
    try {
      // Le propriétaire vient exclusivement de la session, jamais d'un email ou d'un id transmis par le client.
      const [a] = await read(`/rest/v1/annonces?user_id=eq.${user.id}&select=*&order=submitted_at.desc&limit=1`);
      if (!a || a.user_id !== user.id) return json({ error: 'pas_de_profil' }, 404);
      if (a.status !== 'publiee' || a.bloque_at || a.photos_refusees_at) return json({ error: 'profil_non_verifie' }, 403);
      if (a.pause_at) return json({ error: 'annonce_en_pause' }, 409);
      const [i] = await read(`/rest/v1/annonce_interets?demandeur_id=eq.${a.id}&cible_ref=eq.${ref}&select=*`);
      if (!i || !refusReinvitable(i)) return json({ error: 'interet_non_relancable' }, 409);
      const cible = await cibleReinvitation(a, ref);
      if (!cible) return json({ error: 'profil_indisponible' }, 404);
      const refsLiees = await familleInteret(ref);
      const liens = await read(`/rest/v1/annonce_interets?demandeur_id=eq.${a.id}&cible_ref=in.(${refsLiees.join(',')})&select=*`);
      const dsLiees = liens.some(x=>x.statut==='mis_en_relation') ? await lireDiscussionsEtat(user.id) : [];
      const actuel = interetsSansDoublons(liens,()=>cible.user_id,dsLiees,now())[0];
      if (!actuel || actuel.id !== i.id || !refusReinvitable(actuel)) return json({error:'interet_non_relancable'},409);
      if (!(await sincere())) return json({ error: 'sincerite_requise' }, 403);
      if (await horsDeSesCriteres(a, ref)) return json({ error: 'hors_de_ses_criteres' }, 409);
      const relances = Number(i.relances) || 0, t = now().toISOString();
      const incluses = Number((await maFormule()).relancesRefus) || 0, inclus = relances < incluses;
      if (!inclus) {
        credit = await consommerCredit(user.email, 'reinvitation', { env });
        if (!credit) return json({ error: 'reinvitation_requise' }, 402);
      }
      const r = await call(`/rest/v1/annonce_interets?id=eq.${i.id}&demandeur_id=eq.${a.id}&statut=eq.pas_compatible&reponse=eq.non&reciproque=eq.false&relances=eq.${relances}`, {
        method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({
          statut: 'a_traiter', reponse: null, repondu_at: null, reciproque: false, annule_motif: null, relances: relances + 1,
          message: mot, message_at: t, updated_at: t, accord_demande_at: null,
          avis_qui: null, avis_question: null, avis_demande_at: null, avis_reponse: null, avis_repondu_at: null, avis_ok_demandeur: null, avis_ok_cible: null,
          bloque_alerte: null, bloque_alerte_at: null,
        }),
      });
      if (!r.ok) { const rendu = await restituer(); return json({ error: 'temporary_failure', credit_restitue: rendu }, 503); }
      if (!(await r.json()).length) { const rendu = await restituer(); return json({ error: 'interet_non_relancable', credit_restitue: rendu }, 409); }
      credit = null;
      // L'INSERT dédupliqué ne peut pas notifier une ligne réouverte : seule la requête gagnante arrive ici.
      await prevenirMembre(cible, { titre: '{A}, une nouvelle invitation t’attend', texte: `Une personne qui t’avait envoyé un cœur souhaite te réinviter${mot ? ' avec un nouveau message' : ''}. Tu peux lire son invitation et choisir librement de répondre ou non.`, bouton: 'Lire l’invitation', lien: lienInteret(i.id) }).catch(() => {});
      return json({ ok: true, ref, inclus, restantes: Math.max(0, incluses - relances - 1), reinvitations: await soldeReinvitations().catch(() => 0) });
    } catch { const rendu = await restituer(); return json({ error: 'temporary_failure', credit_restitue: rendu }, 503); }
  }
  // Revenir sur le dernier swipe (tant que Lamia ne l'a pas traité et que ce n'est pas devenu un match).
  if (action === 'annonce_swipe_annuler') {
    if (!user?.id || !user?.email) return json({ error: 'login_required' }, 401);
    const ref = Number(b.ref);
    if (!Number.isSafeInteger(ref) || ref <= 0) return json({ error: 'bad_request' }, 400);
    try {
      const a = await monProfil({ strict: true });
      if (!a) return json({ error: 'pas_de_profil' }, 404);
      { const refus = await gardeCohorte(a, ref); if (refus) return refus; }
      // Le retour ne dépend ni des places de match ni du consentement à plusieurs matchs.
      // Ici la formule est lue strictement : une panne ne doit pas devenir « sans limite ».
      let formule = 'prestige';
      if (user.app_metadata?.role !== 'admin') {
        if (formuleDe) formule = await formuleDe(user.email);
        else {
          const e = encodeURIComponent(user.email.toLowerCase().replace(/[%*,()]/g, ''));
          const [abos, offres] = await Promise.all([
            read(`/rest/v1/abonnements?email=ilike.${e}&select=formule,statut&order=created_at.desc&limit=5`),
            read(`/rest/v1/formules_offertes?email=ilike.${e}&select=formule&limit=1`),
          ]);
          formule = abos.find((abo) => ['actif', 'impaye'].includes(abo.statut))?.formule || offres[0]?.formule;
        }
      }
      const max = (formuleAbo(formule) || formuleAbo('decouverte')).retourSwipe;
      if (max !== null && (!Number.isSafeInteger(max) || max <= 0)) throw new Error('formule_indisponible');
      const [propres, cibles] = await Promise.all([familleInteret(a.ref), familleInteret(ref)]);
      const query = `demandeur_id=eq.${a.id}&cible_ref=in.(${cibles.join(',')})`;
      const queryPasse = `demandeur_id=eq.${a.id}&cible_ref=eq.${ref}`;
      const lireEtat = async () => {
        const [sortants, recus, discussions] = await Promise.all([
          read(`/rest/v1/annonce_interets?${query}&select=id,cible_ref,statut,reciproque,reponse,via,created_at`),
          read(`/rest/v1/annonce_interets?cible_ref=in.(${propres.join(',')})&annonces.ref=in.(${cibles.join(',')})&select=id,statut,reciproque,reponse,annonces!inner(ref)`),
          read(`/rest/v1/discussions?or=(and(a_ref.in.(${propres.join(',')}),b_ref.in.(${cibles.join(',')})),and(a_ref.in.(${cibles.join(',')}),b_ref.in.(${propres.join(',')})))&select=id&limit=1`),
        ]);
        return { sortants, bloque: discussions.length > 0 || sortants.some((i) => !interetAnnulable(i) || i.via !== 'swipe') || recus.some((i) => !interetAnnulable(i)) };
      };
      const [etat, passes] = await Promise.all([lireEtat(), read(`/rest/v1/annonce_passes?${queryPasse}&select=id,created_at`)]);
      if (etat.bloque || (!etat.sortants.length && !passes.length)) return json({ error: 'swipe_non_annulable' }, 409);
      // Découverte : le dernier profil ; Passion : dix ; Prestige : sans limite.
      if (max !== null) {
        const [passesRecents, coeursRecents] = await Promise.all([
          read(`/rest/v1/annonce_passes?demandeur_id=eq.${a.id}&select=cible_ref,created_at&order=created_at.desc&limit=${max}`),
          read(`/rest/v1/annonce_interets?demandeur_id=eq.${a.id}&via=eq.swipe&select=cible_ref,created_at&order=created_at.desc&limit=${max}`),
        ]);
        const derniers = [...passesRecents, ...coeursRecents].sort((x, y) => String(y.created_at).localeCompare(String(x.created_at))).slice(0, max);
        if (!derniers.some((i) => cibles.includes(Number(i.cible_ref)))) return json({ error: 'retour_limite', max }, 403);
      }
      // Le filtre conditionnel donne priorité à une réponse ou mise en relation simultanée.
      for (const i of etat.sortants) {
        const r = await call(`/rest/v1/annonce_interets?id=eq.${i.id}&${query}&via=eq.swipe&statut=eq.a_traiter&reciproque=eq.false&reponse=is.null&select=id`, { method: 'DELETE', headers: { Prefer: 'return=representation' } });
        if (!r.ok) throw new Error('annulation_indisponible');
        if ((await r.json()).length !== 1) return json({ error: 'swipe_non_annulable' }, 409);
      }
      for (const p of passes) {
        const r = await call(`/rest/v1/annonce_passes?${queryPasse}&created_at=eq.${encodeURIComponent(p.created_at)}&select=id`, { method: 'DELETE', headers: { Prefer: 'return=representation' } });
        if (!r.ok) throw new Error('annulation_indisponible');
        if ((await r.json()).length !== 1) return json({ error: 'swipe_non_annulable' }, 409);
      }
      const [apres, passesRestants] = await Promise.all([lireEtat(), read(`/rest/v1/annonce_passes?${queryPasse}&select=id`)]);
      if (apres.bloque || apres.sortants.length || passesRestants.length) return json({ error: 'swipe_non_annulable' }, 409);
      return json({ ok: true });
    } catch { return json({ error: 'temporary_failure' }, 503); }
  }
  if (action === 'annonce_push_cle') {
    const [k] = await read('/rest/v1/platform_settings?key=eq.vapid&select=value').catch(() => []);
    let keys = k?.value;
    if (!keys?.publicKey) { keys = genererClesVapid(); await call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: 'vapid', value: keys, updated_at: now().toISOString() }) }); }
    return json({ ok: true, publicKey: keys.publicKey });
  }
  if (action === 'annonce_push_abonner') {
    if (!user) return json({ error: 'login_required' }, 401);
    const sub = b.subscription || {}, endpoint = clean(sub.endpoint, 1000);
    if (!/^https:\/\//.test(endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) return json({ error: 'bad_request' }, 400);
    await call('/rest/v1/push_subscriptions?on_conflict=endpoint', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: user.id, endpoint, p256dh: clean(sub.keys.p256dh, 200), auth: clean(sub.keys.auth, 100), label: user.app_metadata?.role === 'admin' ? 'Lamia · téléphone' : 'membre', pour: user.app_metadata?.role === 'admin' ? 'lamia' : 'membre' }) });
    if (b.tester) await pousserMembre(user.id, { titre: 'Notifications activées', texte: '{A}, tu seras prévenu{e} ici dès qu’une personne s’intéresse à toi ou qu’un match t’attend.' });
    return json({ ok: true });
  }
  if (action === 'annonce_push_desabonner') {
    if (!user) return json({ error: 'login_required' }, 401);
    await call(`/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(clean(b.endpoint, 1000))}&user_id=eq.${user.id}&pour=eq.membre`, { method: 'DELETE' });
    return json({ ok: true });
  }
  // « Ce profil m'intéresse » quand on a déjà un profil : pas de nouveau formulaire.
  if (action === 'annonce_interet') {
    if (env?.COEUR_ANIME_PAYANT_ACTIVE === 'true' || b.coeur_anime === true || b.message != null) return handleAnnonces('annonce_swipe',{...b,choix:'oui'},{env,call,read,insert,patch,admin,user,ipHash,now,email,alerter,formuleDe,cron,abonnementDe,consommerCredit,rendreCredit});
    if (!user) return json({ error: 'login_required' }, 401);
    const a = await profilOuFicheLive();
    if (!a) return json({ error: 'pas_de_profil' }, 404);
    if (a.status !== 'publiee') return json({ error: 'profil_non_verifie' }, 403);
    const ref = Number.parseInt(b.ref, 10);
    if (!(ref > 0) || ref === a.ref) return json({ error: 'bad_request' }, 400);
    if (a.pause_at) return json({ error: 'annonce_en_pause' }, 409);
    if (await manqueMedias(a)) return json({ error: 'photos_requises' }, 403);
    if (!(await sincere())) return json({ error: 'sincerite_requise' }, 403);
    { const refus = await gardeCohorte(a, ref); if (refus) return refus; }
    { const f = await maFormule(), actifs = await matchsEnCours(a), limite = limiteMatchs(f, a); if (actifs >= limite) return json({ error: 'limite_matchs', actifs, limite, formule: f.id }, 409); const q = await (await lecteurQuotas())(a, user?.app_metadata?.role === 'admin' ? f : null); if (!q.ok) return json({ error: 'quota_matchs', formule: q.formule, algerie: enAlgerie(a) }, 409); }
    if ((await refsDematchees({ read }, await refsDe(a))).has(ref)) return json({ error: 'profil_indisponible' }, 404);
    if (await horsDeSesCriteres(a, ref)) return json({ error: 'hors_de_ses_criteres' }, 409);
    const envoi = {};
    const match = await noterInteret(a, ref, 'bouton', envoi);
    if (match === null) return json({ error: 'profil_non_verifie' }, 403);
    if (match) return json({ ok: true, match: true });
    if (envoi.cree && !envoi.a_relayer) await alerter({ titre: `Match demandé · n° ${a.ref} → n° ${ref}`, lignes: [`${a.prenom} s’intéresse au profil n° ${ref}`, a.status === 'publiee' ? 'Profil déjà vérifié' : 'Profil pas encore vérifié'], lien: '/confidences-lamia/#annonces', tag: 'annonce' }).catch(() => {});
    return json({ ok: true });
  }
  // Mettre fin à un match en cours : la personne peut de nouveau matcher.
  if (action === 'annonce_dematcher') {
    if (!user) return json({ error: 'login_required' }, 401);
    const a = await monProfil();
    if (!a) return json({ ok: true });
    const avec = Number.parseInt(b.ref, 10);
    if (!Number.isInteger(avec) && !a.en_match) return json({ ok: true });
    // Une discussion est ouverte : le dématch passe par elle, pour se dire au revoir.
    if (Number.isInteger(avec)) {
      const ouvertes = await read(`/rest/v1/discussions?or=(a_user.eq.${user.id},b_user.eq.${user.id})&close_raison=is.null&select=id,a_ref,b_ref,ferme_at&limit=10`).catch(() => []);
      if (ouvertes.some((d) => [d.a_ref, d.b_ref].includes(avec) && new Date(d.ferme_at) > now())) return json({ error: 'dematch_dans_discussion' }, 409);
    }
    await finirMatch(a, Number.isInteger(avec) && avec > 0 ? { refs: [avec] } : {});
    await alerter({ titre: `Dématch · profil n° ${a.ref}`, lignes: [`${a.prenom} a mis fin à un match en cours depuis son espace${Number.isInteger(avec) ? ` (avec le n° ${avec})` : ''}.`, 'Son profil a de nouveau une place pour matcher.'], lien: '/confidences-lamia/#annonces', tag: 'annonce' }).catch(() => {});
    return json({ ok: true });
  }

  // ---------------------------------------------------------------- liaison avec l'outil de matching (sur l'ordinateur de Lamia)
  // L'outil s'identifie avec une clé secrète générée par Lamia dans son espace ; seule son empreinte est gardée ici.
  // Validation d'un profil par Lamia (depuis son espace ou depuis son outil) : pièce d'identité effacée, email à la personne.
  async function validerProfil(a, files, note = null, { identiteVerifiee = false } = {}) {
      if (!(admin && isAdmin(user))) return false;
      const id = a.id;
      // L'examen du profil et le contrôle de l'identité sont deux décisions distinctes.
      // La seule présence d'une pièce ne prouve pas qu'elle a été contrôlée.
      const controlePiece = identiteVerifiee && files.some((f) => f.kind === 'identite');
      const avecPiece = controlePiece || Boolean(a.identite_verifiee_at);
      // Validé et d'accord pour l'affichage anonyme : l'annonce paraît tout de suite, sauf si une fiche la représente déjà.
      const ficheVisible = a.user_id ? (await read(`/rest/v1/profils_outil?user_id=eq.${a.user_id}&visible=eq.true&select=ref&limit=1`).catch(() => [])).length > 0 : false;
      const afficher = a.anonyme_ok === true && !a.test && !a.fiche_ref && !a.outil_id && !ficheVisible;
      const t = now().toISOString();
      const r = await patch('annonces', `id=eq.${id}`, { status: 'publiee', ...(afficher ? { visible_anonyme: true } : {}), published_at: a.published_at || t, photos_moderation: { ...(a.photos_moderation || {}), examen_profil: { at: t, par: 'lamia' }, ...(['avertissement', 'suspendu'].includes(a.photos_moderation?.etat) ? {} : { etat: 'valide', valide_at: t, revision: randomUUID() }) }, identite_verifiee_at: avecPiece ? a.identite_verifiee_at || t : null, note_lamia: note ?? a.note_lamia ?? null });
      if (r?.ok === false) throw Error('publication indisponible');
      if (controlePiece) await effacer(files.filter((f) => f.kind === 'identite'));
      // Une fiche préparée peut déjà avoir reçu le consentement de son propriétaire.
      // La rendre visible ici exige l'examen humain, jamais la seule réception des photos.
      if (a.fiche_ref && a.user_id) {
        const [fiche] = await read(`/rest/v1/profils_outil?ref=eq.${a.fiche_ref}&select=user_id,outil_id,confirme_at,retire_at,effacement_at,bloque_at,pause_at&limit=1`);
        if (fiche?.user_id === a.user_id && fiche.outil_id?.startsWith(PREFIXE_FICHE_SITE) && fiche.confirme_at && !fiche.retire_at && !fiche.effacement_at && !fiche.bloque_at && !fiche.pause_at) {
          const visible = await patch('profils_outil', `ref=eq.${a.fiche_ref}&user_id=eq.${a.user_id}&confirme_at=not.is.null&retire_at=is.null&effacement_at=is.null&bloque_at=is.null&pause_at=is.null`, { visible: true });
          if (visible?.ok === false) throw Error('visibilite indisponible');
        }
      }
      // Aucun état de compte ni message de succès avant la publication confirmée.
      if (a.user_id && !a.test) await noterCompte(a.user_id, a, { actif: true }).catch(() => {});
      if (a.status !== 'publiee') await email(a.email, `Ton profil n° ${a.ref} est validé par Lamia`,
        `<div style="font-family:Georgia,serif;color:#3b2f33;max-width:560px"><h2 style="font-weight:normal;color:#9c6b78">Bonne nouvelle ${esc(salutDe(a))} !</h2><p>Lamia a examiné ton profil.${controlePiece ? ' Elle a aussi contrôlé ton identité ; ta pièce d’identité a été supprimée.' : ''}</p><p>Tu peux retrouver ton profil et découvrir les rencontres dans Mon espace. Seule ton annonce anonyme peut être affichée publiquement, avec ton accord ; tes photos et coordonnées restent privées.</p></div>`,
        `Bonne nouvelle ${salutDe(a)} ! Lamia a examiné ton profil.${controlePiece ? ' Elle a aussi contrôlé ton identité ; ta pièce d’identité a été supprimée.' : ''} Retrouve ton profil dans Mon espace. Seule ton annonce anonyme peut être affichée avec ton accord ; tes photos et coordonnées restent privées.`).catch(() => false);
      return true;
  }
  // Contrôle de complétude pour la file de Lamia. Il ne donne aucun droit de publication.
  function manquesProfil(a, files) {
    const m = [];
    // 2 photos obligatoires pour être validé (Lamia, 15 nov. 2026).
    if (!mediasSuffisants(files) || a.photos_refusees_at) m.push('2 photos');
    if (!EMAIL.test(String(a.email || '')) || /\.invalid$/.test(a.email)) m.push('email valide');
    return m;
  }
  async function diagnostiquerDossier(a, files = null, { confirmationFiche = false } = {}) {
    if (a.status !== 'a_verifier' || a.test) return { valide: false, manques: [] };
    if (a.fiche_ref && !confirmationFiche) return { valide: false, manques: ['confirmation finale de la fiche'] };
    if (correctionPhotosEnCours(a)) return { valide: false, manques: ['photos signalées à remplacer'] };
    const f = files || await read(`/rest/v1/annonce_files?annonce_id=eq.${a.id}&select=id,kind,storage_path`).catch(() => []);
    // La complétude prépare la file de Lamia ; elle ne permet aucune publication.
    const manques = [...manquesProfil(a, f), ...incompletPourMatcher(a)];
    if (manques.length) return { valide: false, manques };
    return { valide: false, examen_en_attente: true, manques: [] };
  }
  // Diagnostic des dossiers en attente, sans aucune activation, y compris depuis le cron.
  async function diagnostiquerEnAttente() {
    const list = await read('/rest/v1/annonces?status=eq.a_verifier&test=eq.false&select=*').catch(() => []);
    if(!list.length)return {};
    const files=await read(`/rest/v1/annonce_files?annonce_id=in.(${list.map(a=>a.id).join(',')})&select=annonce_id,id,kind,storage_path`).catch(()=>[]);
    const groupes=new Map();for(const f of files){if(!groupes.has(f.annonce_id))groupes.set(f.annonce_id,[]);groupes.get(f.annonce_id).push(f);}
    const manques = {};
    for (const a of list) { const r = await diagnostiquerDossier(a,groupes.get(a.id)||[]).catch(() => ({ valide: false, manques: [] })); if (!r.valide) manques[a.ref] = r.manques; }
    return manques;
  }
  // URGENCE : Quick Pair / Cœur Direct sont déconnectés du site.
  // Leurs anciennes clés ne peuvent plus modifier les comptes, fiches ou matchs.
  // Les opérations réservées à Lamia dans l'interface du site restent accessibles à l'admin.
  const cleOk = async () => false; // Anciennes liaisons PC désactivées : aucun accès aux données membres.
  // ---------------------------------------------------------------- miroir outil ↔ site (Lamia, 15 nov. 2026)
  // « Les fiches de l'outil ont un miroir sur le site, sans doublon ; un profil supprimé dans l'un l'est dans l'autre. »
  // L'outil envoie à chaque récupération : actifs (toutes ses fiches non archivées, y compris les profils du site et leurs alias)
  // et supprimes (profils archivés ou effacés chez lui depuis la mise en route du miroir). Archiver = supprimer (choix de Lamia).
  // Sur le site, une personne retirée garde son compte (boutique, coaching, live) : seul son profil de rencontre sort, elle est prévenue.
  async function retirerProfilRencontre(a, motif) {
    const t = now().toISOString();
    const files = await read(`/rest/v1/annonce_files?annonce_id=eq.${a.id}&kind=in.(photo,video,identite)&select=id,kind,storage_path`).catch(() => []);
    await effacer(files).catch(() => {});
    await finirMatch(a).catch(() => {});
    await patch('annonce_interets', `demandeur_id=eq.${a.id}&statut=in.(a_traiter,en_reserve)`, { statut: 'pas_compatible', updated_at: t }).catch(() => {});
    await patch('annonce_interets', `cible_ref=eq.${a.ref}&statut=in.(a_traiter,en_reserve)`, { statut: 'pas_compatible', updated_at: t }).catch(() => {});
    await patch('annonces', `id=eq.${a.id}`, { status: 'retiree', visible_anonyme: false, en_match: false, note_lamia: motif });
    if (!a.test) await prevenirMembre(a, { titre: '{A}, ton profil de rencontre est retiré', texte: `Ton profil n° ${a.ref} n’est plus proposé dans les rencontres. Ton compte reste actif : tu gardes l’accès à la boutique, au coaching, aux lives et à tes messages avec Lamia. Pour revenir dans les rencontres, écris à Lamia.`, bouton: 'Mon espace', lien: '/mon-espace/', pied: '' }).catch(() => {});
  }
  async function appliquerMiroir(b) {
    if (!Array.isArray(b.actifs)) return null; // ancienne version de l'outil : rien
    const actifsBruts = b.actifs.map((x) => clean(x, 80)).filter(Boolean);
    const supprimesBruts = (Array.isArray(b.supprimes) ? b.supprimes : []).map((x) => clean(x, 80)).filter(Boolean);
    const fichesBrutes = await read('/rest/v1/profils_outil?retire_at=is.null&select=ref,outil_id,user_id');
    if (!Array.isArray(fichesBrutes)) throw new Error('lecture_comptes_indisponible');
    const ids = [...new Set([...fichesBrutes.map(f => f.outil_id), ...actifsBruts, ...supprimesBruts].filter(Boolean))];
    const admission = await verifierFichesImportAvecCompte(ids.map(outil_id => ({ outil_id })), { read, call });
    const autorises = new Set(admission.acceptes.map(r => r.outil_id));
    const actifs = new Set(actifsBruts.filter(id => autorises.has(id))), supprimes = new Set(supprimesBruts.filter(id => autorises.has(id)));
    const fiches = fichesBrutes.filter(f => autorises.has(f.outil_id));
    // Sécurité : si l'outil semble vide ou abîmé (moins de la moitié des fiches connues), on ne touche à rien.
    if (actifs.size < fiches.length * 0.5) return { refuse: true, raison: `l’outil n’envoie que ${actifs.size} fiches pour ${fiches.length} sur le site` };
    // Seulement ce que Lamia archive ou supprime à partir de maintenant (l'outil n'envoie que les archives récentes) : rien d'ancien n'est touché d'un coup.
    const parties = fiches.filter((f) => supprimes.has(f.outil_id) && !actifs.has(f.outil_id));
    if (parties.length > Math.max(60, fiches.length * 0.3)) return { refuse: true, raison: `${parties.length} fiches sortiraient d’un coup` };
    const t = now().toISOString();
    const partiesIds = new Set(parties.map((f) => f.outil_id));
    if (parties.length) for (let i = 0; i < parties.length; i += 100) await patch('profils_outil', `ref=in.(${parties.slice(i, i + 100).map((f) => f.ref).join(',')})`, { retire_at: t, visible: false });
    // Les comptes : retirés seulement si plus rien ne les représente dans l'outil.
    const restent = new Set(fiches.filter((f) => !partiesIds.has(f.outil_id) && f.user_id).map((f) => f.user_id));
    const refsSupprimees = [...supprimes].map((x) => /^site-annonce-(\d+)$/.exec(x)?.[1]).filter(Boolean).map(Number);
    const usersPartis = [...new Set(parties.map((f) => f.user_id).filter(Boolean))].filter((u) => !restent.has(u));
    const candidats = [
      ...(refsSupprimees.length ? await read(`/rest/v1/annonces?ref=in.(${refsSupprimees.join(',')})&status=in.(a_verifier,publiee)&select=*`).catch(() => []) : []),
      ...(usersPartis.length ? await read(`/rest/v1/annonces?user_id=in.(${usersPartis.join(',')})&status=in.(a_verifier,publiee)&select=*`).catch(() => []) : []),
      ...(partiesIds.size ? await read(`/rest/v1/annonces?outil_id=in.(${[...partiesIds].map((x) => `"${x}"`).join(',')})&status=in.(a_verifier,publiee)&select=*`).catch(() => []) : []),
    ];
    const vus = new Set(); let retires = 0;
    for (const a of candidats) {
      if (vus.has(a.id)) continue; vus.add(a.id);
      // Encore présent dans l'outil sous son numéro du site, ou par une autre fiche : on garde.
      if (actifs.has(`site-annonce-${a.ref}`) && !supprimes.has(`site-annonce-${a.ref}`)) continue;
      if (a.outil_id && actifs.has(a.outil_id) && !supprimes.has(a.outil_id)) continue;
      if (a.user_id && restent.has(a.user_id)) continue;
      await retirerProfilRencontre(a, 'Retiré de l’outil de Lamia (supprimé ou archivé).');
      retires += 1;
    }
    // Doublons : un compte qui a son profil du site ET une fiche de l'outil n'est qu'une personne. L'annonce suit la fiche.
    const sansLien = await read('/rest/v1/annonces?outil_id=is.null&fiche_ref=is.null&user_id=not.is.null&status=in.(a_verifier,publiee)&select=id,user_id').catch(() => []);
    const ficheDe = new Map();
    for (const f of fiches) if (f.user_id && !partiesIds.has(f.outil_id)) ficheDe.set(f.user_id, ficheDe.has(f.user_id) ? null : f.outil_id);
    let relies = 0;
    for (const a of sansLien) { const o = ficheDe.get(a.user_id); if (o) { await patch('annonces', `id=eq.${a.id}`, { outil_id: o }).catch(() => {}); relies += 1; } }
    if (parties.length || retires || relies) await journaliser({ titre: 'Miroir outil ↔ site', lignes: [parties.length ? `${parties.length} fiche(s) retirée(s) du site (supprimées ou archivées dans l’outil).` : '', retires ? `${retires} profil(s) de rencontre retiré(s), comptes gardés, personnes prévenues.` : '', relies ? `${relies} doublon(s) relié(s) : profil du site et fiche de l’outil ne font plus qu’un.` : ''].filter(Boolean), lien: '/tableau-de-bord#activite', categorie: 'profil' }, { call, read }).catch(() => {});
    return { fiches_retirees: parties.length, profils_retires: retires, doublons_relies: relies };
  }
  if (action === 'outil_synchro') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    let miroir;
    try { miroir = await appliquerMiroir(b); }
    catch { return json({ error: 'temporary_failure', motif: 'lecture_comptes_indisponible' }, 503); }
    await diagnostiquerEnAttente().catch(() => ({}));
    await avisAuto().catch(() => 0);
    await miseEnRelationAuto().catch(() => []);
    // Les profils à vérifier arrivent aussi dans l'outil, pour que Lamia teste leur potentiel avant de valider (sans pièce d'identité).
    const list = await read('/rest/v1/annonces?status=in.(a_verifier,publiee)&test=eq.false&select=*&order=submitted_at.desc&limit=500');
    const ids = list.map((a) => a.id);
    const files = ids.length ? await read(`/rest/v1/annonce_files?annonce_id=in.(${ids.join(',')})&kind=neq.identite&select=annonce_id,kind,mime,storage_path,position`) : [];
    const urls = await liensLecture(files, 3600);
    const interets = ids.length ? await read(`/rest/v1/annonce_interets?select=id,demandeur_id,cible_ref,statut,created_at,reciproque,via,reponse,accord_demande_at,avis_qui,avis_demande_at,avis_reponse,avis_ok_demandeur,avis_ok_cible,annule_motif&order=created_at.desc&limit=500`) : [];
    const profiles = list.map((a) => {
      const f = files.filter((x) => x.annonce_id === a.id).sort((x, y) => x.position - y.position);
      const photo = f.find((x) => x.kind === 'photo');
      return { ...versOutil({ ...a, age: ageAu(a.birth_date, now()), medias: f.map((x) => ({ kind: x.kind })), interets: interets.filter((i) => i.demandeur_id === a.id).map((i) => i.cible_ref) }), photoUrl: photo ? urls[photo.storage_path] || '' : '', outilLie: a.outil_id || '', siteModifieLe: ['v2', a.status, a.modifiee_at || a.published_at || a.submitted_at || ''].join('|'), live: a.live_declare, enMatch: a.en_match, aVerifier: a.status === 'a_verifier', ref: a.ref };
    });
    const refDe = Object.fromEntries(list.map((a) => [a.id, a.ref]));
    const fichesCibles = await (async () => { const r = [...new Set(interets.map((i) => i.cible_ref).filter((x) => x >= REF_OUTIL))]; return r.length ? read(`/rest/v1/profils_outil?ref=in.(${r.join(',')})&select=ref,outil_id,confirme_at,retire_at,user_id`).catch(() => []) : []; })();
    const outil = Object.fromEntries(fichesCibles.map((p) => [p.ref, p.outil_id]));
    // Pour Lamia : la personne choisie est-elle validée sur le site, et a-t-elle un compte (prévenue par le site) ou faut-il passer par WhatsApp ?
    const etatCible = (ref) => {
      if (ref < REF_OUTIL) { const a = list.find((x) => x.ref === ref); return a ? { cible_etat: a.status === 'publiee' ? 'valide' : 'a_verifier', cible_compte: Boolean(a.user_id) } : { cible_etat: 'absent', cible_compte: false }; }
      const f = fichesCibles.find((x) => x.ref === ref);
      return f ? { cible_etat: f.retire_at ? 'retiree' : f.confirme_at ? 'confirmee' : 'en_attente', cible_compte: Boolean(f.user_id) } : { cible_etat: 'absent', cible_compte: false };
    };
    const demandes = interets.filter((i) => refDe[i.demandeur_id]).map((i) => ({ id: i.id, demandeur: `site-annonce-${refDe[i.demandeur_id]}`, cible: outil[i.cible_ref] || `site-annonce-${i.cible_ref}`, statut: i.statut, created_at: i.created_at, reciproque: Boolean(i.reciproque), via: i.via || '', reponse: i.reponse || null, accord_demande_at: i.accord_demande_at || null, avis_qui: i.avis_qui || null, avis_demande_at: i.avis_demande_at || null, avis_reponse: i.avis_reponse || null, avis_ok_demandeur: Boolean(i.avis_ok_demandeur), avis_ok_cible: Boolean(i.avis_ok_cible), annule_motif: i.annule_motif || null, demandeur_ref: refDe[i.demandeur_id], cible_ref: i.cible_ref, verifie: list.find((a) => a.id === i.demandeur_id)?.status === 'publiee', demandeur_compte: Boolean(list.find((a) => a.id === i.demandeur_id)?.user_id), ...etatCible(i.cible_ref) }));
    if (ids.length) await patch('annonces', `id=in.(${ids.join(',')})&exportee_at=is.null`, { exportee_at: now().toISOString() });
    const enAttente = await read('/rest/v1/annonces?status=eq.a_verifier&select=ref').catch(() => []);
    // Réponses des personnes à qui Lamia a envoyé leur fiche : confirmée, à modifier, refusée (retirée) ou effacement demandé.
    const reps = await read('/rest/v1/profils_outil?select=outil_id,confirme_at,retire_at,modif_at,modif_demandee,effacement_at,effacement_fait_at,corrections').catch(() => []);
    const confirmations = {}, modifications = {}, corrections = {};
    for (const x of reps) {
      if (x.effacement_fait_at) continue;
      confirmations[x.outil_id] = x.effacement_at ? 'effacement' : x.retire_at ? 'retiree' : x.confirme_at ? 'confirmee' : x.modif_at ? 'a_modifier' : 'en_attente';
      if (x.modif_at && !x.confirme_at && !x.retire_at) modifications[x.outil_id] = x.modif_demandee || '';
      if (x.corrections && Object.keys(x.corrections).length && !x.retire_at) corrections[x.outil_id] = x.corrections;
    }
    // Miroir : les profils retirés ou supprimés sur le site sortent aussi de l'outil (Archives / clos).
    const retiresSite = (await read('/rest/v1/annonces?status=in.(retiree,refusee)&exportee_at=not.is.null&test=eq.false&select=ref&limit=2000').catch(() => [])).map((x) => `site-annonce-${x.ref}`);
    return json({ ok: true, profiles, demandes, a_verifier: enAttente.map((x) => x.ref), confirmations, modifications, corrections, retires_site: retiresSite, miroir });
  }
  // L'outil a supprimé les fiches refusées : on efface aussi leur contenu sur le site (seul le numéro reste, pour qu'elles ne reviennent pas).
  if (action === 'outil_efface') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    const ids = (Array.isArray(b.ids) ? b.ids : []).map((x) => clean(x, 80)).filter((x) => /^[\w:.-]+$/.test(x)).slice(0, 200);
    if (!ids.length) return json({ ok: true, effaces: 0 });
    // Supprimée dans l'outil (souvent une fiche refusée) : pas forcément à la demande de la personne (2 déc. 2026).
    await patch('profils_outil', `outil_id=in.(${ids.map((x) => `"${x}"`).join(',')})&retire_at=not.is.null`, { effacement_fait_at: now().toISOString(), visible: false, profil: 'Fiche supprimée de l’outil de Lamia.', recherche: 'Fiche supprimée de l’outil de Lamia.', ville: null, village: null, secteur: null, caracteristiques: [], origine: [], etudes: null, modif_demandee: null, user_id: null });
    return json({ ok: true, effaces: ids.length });
  }
  // ---------------------------------------------------------------- confirmation des fiches de l'outil par les personnes
  // Lamia envoie à chaque personne saisie en live un lien personnel (n° de fiche + jeton signé).
  // La fiche est affichée « en attente de confirmation » jusqu'à ce que la personne confirme ; « ne plus apparaître » la masque définitivement.
  const jetonFiche = (ref) => jetonAnnonce(env, `outil-${ref}`, 'confirmer');
  const lienFiche = (ref) => `https://lamia-femme-berbere.com/rencontres/confirmer/?n=${ref}&t=${jetonFiche(ref)}`;
  // Relier sa fiche de l'outil à son compte (depuis son lien personnel), puis la suivre dans « Mon espace ».
  if (action === 'annonce_lier_fiche_outil') {
    if (!user) return json({ error: 'login_required' }, 401);
    if (!user.email_confirmed_at && !user.confirmed_at) return json({ error: 'email_non_confirme' }, 403);
    const ref = Number.parseInt(b.n, 10);
    if (!(ref >= REF_OUTIL) || !jetonAnnonceValide(env, `outil-${ref}`, b.t, 'confirmer')) return json({ error: 'lien_invalide' }, 403);
    let f;
    try { [f] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&select=ref,user_id,retire_at,effacement_at,bloque_at,pause_at,outil_id`); }
    catch { return json({ error: 'temporary_failure' }, 503); }
    if (!f) return json({ error: 'lien_invalide' }, 404);
    if (f.retire_at || f.effacement_at || f.bloque_at || f.pause_at) return json({ error: 'fiche_retiree' }, 409);
    if (f.user_id && f.user_id !== user.id) return json({ error: 'deja_liee' }, 409);
    if (!f.user_id) {
      const duSite = f.outil_id?.startsWith(PREFIXE_FICHE_SITE);
      if (duSite && f.retire_at) return json({ error: 'fiche_retiree' }, 400);
      const liaison = await patch('profils_outil', `ref=eq.${ref}&user_id=is.null&retire_at=is.null&effacement_at=is.null`, { user_id: user.id });
      if (liaison?.ok === false) return json({ error: 'temporary_failure' }, 502);
      const [liee] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&select=user_id&limit=1`);
      if (liee?.user_id !== user.id) return json({ error: 'deja_liee' }, 409);
      await offrirSiModerateur({ read, call, insert }, ref, user.email).catch(() => {});
      await alerter({ titre: `Fiche n° ${ref} reliée à un compte`, lignes: [`La personne a créé son accès (${user.email}) : elle suit sa fiche et les intérêts reçus dans son espace.`], lien: '/confidences-lamia/#annonces', tag: 'annonce' }).catch(() => {});
    }
    return json({ ok: true, ref });
  }
  // Intérêts reçus : la personne choisie voit la fiche ANONYME de celle qui s'intéresse à elle (comme dans les profils du site)
  // et répond oui (c'est réciproque : Lamia est prévenue) ou non. Jamais de prénom, de photo ni de contact.
  const ficheAnonymeDe = (a) => ({ ref: a.ref, genre: a.genre, age: ageAu(a.birth_date, now()), ville: a.ville, pays: a.pays, situation: a.situation, profil: sansContact(a.profil || ''), recherche: sansContact(a.recherche || ''), age_min: a.age_min, age_max: a.age_max, origine: a.matching?.origineTags || [], caracteristiques: a.matching?.caracteristiques || [], religion: a.matching?.religion || '', pratique: a.matching?.pratique || '', enfants: a.matching?.enfants || '', metier: sansContact(clean(a.matching?.profession, 80)) || '', secteur: sansContact(clean([a.matching?.zoneGeo, a.matching?.paysRechercheDetail, a.matching?.regionRechercheDetail].filter(Boolean).join(' · '), 120)) || null });
  const mesRefs = async ({ strict = false } = {}) => {
    const a = await monProfil({ strict });
    const lecture = read(`/rest/v1/profils_outil?user_id=eq.${user.id}&select=ref`);
    const fiches = await (strict ? lecture : lecture.catch(() => []));
    return [...(a ? [a.ref] : []), ...fiches.map((f) => f.ref)];
  };
  // Fiche anonyme d'un profil (du site ou de l'outil), pour les propositions de Lamia.
  async function ficheParRef(ref) {
    if (ref < REF_OUTIL) { const [a] = await read(`/rest/v1/annonces?ref=eq.${ref}&select=ref,genre,birth_date,ville,pays,situation,profil,recherche,age_min,age_max,matching,status`).catch(() => []); return a ? ficheAnonymeDe(a) : null; }
    const [o] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&select=ref,genre,age,ville,village,pays,secteur,situation,profil,recherche,age_min,age_max,origine,caracteristiques`).catch(() => []);
    return o ? { ...o, profil: sansContact(o.profil || ''), recherche: sansContact(o.recherche || '') } : null;
  }
  // Le profil anonyme de son match (signalé par des membres le 15 nov. 2026 : une fois en relation, on ne pouvait plus le relire).
  // Seulement pour les deux personnes en relation : jamais de prénom, de photo ni de contact.
  if (action === 'annonce_fiche_match') {
    if (!user) return json({ error: 'login_required' }, 401);
    const ref = Number.parseInt(b.ref, 10);
    if (!(ref > 0)) return json({ error: 'bad_request' }, 400);
    const a = await monProfil();
    const refs = await mesRefs();
    if (!refs.length) return json({ error: 'not_found' }, 404);
    const sens1 = a ? await read(`/rest/v1/annonce_interets?demandeur_id=eq.${a.id}&cible_ref=eq.${ref}&statut=eq.mis_en_relation&select=id,via&limit=1`).catch(() => []) : [];
    const [autre] = ref < REF_OUTIL ? await read(`/rest/v1/annonces?ref=eq.${ref}&select=id`).catch(() => []) : [];
    const sens2 = autre ? await read(`/rest/v1/annonce_interets?demandeur_id=eq.${autre.id}&cible_ref=in.(${refs.join(',')})&statut=eq.mis_en_relation&select=id,via&limit=1`).catch(() => []) : [];
    if (!sens1.length && !sens2.length) return json({ error: 'pas_en_relation' }, 403);
    const fiche = await ficheCompleteParRef(ref);
    // « Recommandé par Lamia » : seulement quand c'est Lamia qui a fait ce match à la main (tableau de bord).
    // (Les propositions automatiques de l'algorithme gardent via « lamia » : elles ne comptent pas.)
    if (fiche) fiche.recommande = [...sens1, ...sens2].some((x) => x.via === 'lamia_main');
    return fiche ? json({ ok: true, fiche }) : json({ error: 'not_found' }, 404);
  }
  // Niveau 2 : le profil complet, montré seulement à son match. Tout sauf ce qui identifie ou permet de contacter
  // (prénom, photos, date de naissance exacte, email, téléphone, réseaux, pièce d'identité).
  async function ficheCompleteParRef(ref) {
    const t = (v, n = 400) => sansContact(clean(v ?? '', n)) || '';
    const liste = (v) => (Array.isArray(v) ? v.filter(Boolean).map((x) => clean(x, 80)) : []);
    if (ref < REF_OUTIL) {
      const [a] = await read(`/rest/v1/annonces?ref=eq.${ref}&select=ref,genre,birth_date,ville,pays,situation,profil,recherche,age_min,age_max,matching,identite_verifiee_at,recommande_at`).catch(() => []);
      if (!a) return null;
      const m = a.matching || {};
      return {
        ref: a.ref, genre: a.genre, age: ageAu(a.birth_date, now()), ville: t(a.ville, 80), pays: t(a.pays, 80), verifie: Boolean(a.identite_verifiee_at), recommande: Boolean(a.recommande_at),
        profil: t(a.profil, 2000), recherche: t(a.recherche, 2000), age_min: a.age_min, age_max: a.age_max,
        situation: t(m.situation || a.situation, 60), enfants: t(m.enfants, 20), nb_enfants: Number(m.nbEnfants) || 0, age_enfants: t(m.ageEnfants, 80), desir_enfants: t(m.desirEnfants, 60),
        taille: Number(m.tailleCm) || null, etudes: t(m.niveauEtudeDetail || m.niveauEtudeCategorie, 60), etudes_pays: t(m.etudesPaysObtention, 60), metier: t(m.profession, 80),
        langues: t(m.langue, 120), mobilite: t(m.mobiliteGeographique, 60), origine: liste(m.origineTags), village: t(m.villageOrigine, 80),
        religion: t(m.religion, 40), pratique: t(m.pratique, 60), religion_texte: t(m.religionTexte, 400), mode_vie: liste(m.hygieneVie), autres: t(m.autresModeVie, 400),
        caracteristiques: liste(m.caracteristiques), vision: t(m.visionFinanciere, 120),
        cherche: { origine: liste(m.origineRechercheTags), religion: t(m.religionRecherche, 40), pratique: t(m.pratiqueRecherche, 60), etudes: t(m.etudesRecherche, 60), caracteristiques: liste(m.caracteristiquesRecherche),
          accepte: [m.accepteDivorce && 'divorcé(e)', m.accepteVeuf && 'veuf / veuve', m.accepteEnfants && 'avec enfants'].filter(Boolean), kabyle: Boolean(m.kabyleUniquement), zone: t([m.zoneGeo, m.paysRechercheDetail, m.regionRechercheDetail].filter(Boolean).join(' · '), 120), hidjab: t(m.rechercheFemmeHidjabiste, 60) },
      };
    }
    const [o] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&select=ref,genre,age,ville,village,pays,secteur,situation,enfants,etudes,origine,caracteristiques,profil,recherche,age_min,age_max,religion,pratique,mode_vie,metier,religion_recherche,pratique_recherche,recommande_at`).catch(() => []);
    if (!o) return null;
    return { ref: o.ref, genre: o.genre, age: o.age, ville: t(o.ville, 80), pays: t(o.pays, 80), recommande: Boolean(o.recommande_at), profil: t(o.profil, 2000), recherche: t(o.recherche, 2000), age_min: o.age_min, age_max: o.age_max,
      situation: t(o.situation, 60), enfants: t(o.enfants, 20), etudes: t(o.etudes, 60), metier: t(o.metier, 80), origine: liste(o.origine), village: t(o.village, 80), religion: t(o.religion, 40), pratique: t(o.pratique, 60), mode_vie: liste(o.mode_vie), caracteristiques: liste(o.caracteristiques),
      cherche: { religion: t(o.religion_recherche, 40), pratique: t(o.pratique_recherche, 60), zone: t(o.secteur, 120), accepte: [], origine: [], caracteristiques: [] } };
  }
  if (action === 'annonce_propositions') {
    if (!user) return json({ error: 'login_required' }, 401);
    const refs = await mesRefs();
    if (!refs.length) return json({ ok: true, propositions: [] });
    const liste = await read(`/rest/v1/propositions?pour_ref=in.(${refs.join(',')})&select=id,pour_ref,cible_ref,message,reponse,live,created_at&order=created_at.desc&limit=20`).catch(() => []);
    const out = [];
    const caches = await refsExclues(refs);
    for (const x of liste) { if (caches.has(x.cible_ref)) continue; const fiche = await ficheParRef(x.cible_ref); if (fiche) out.push({ id: x.id, pour: x.pour_ref, le: x.created_at, message: x.message, reponse: x.reponse, live: Boolean(x.live), fiche, differences: x.reponse ? [] : await differencesPour(x.pour_ref, x.cible_ref, fiche).catch(() => []) }); }
    return json({ ok: true, propositions: out });
  }
  if (action === 'annonce_proposition_rep') {
    if (!user) return json({ error: 'login_required' }, 401);
    const id = clean(b.id, 40);
    if (!UUID.test(id) || !['oui', 'non', 'temps'].includes(b.reponse)) return json({ error: 'bad_request' }, 400);
    const refs = await mesRefs();
    const [x] = await read(`/rest/v1/propositions?id=eq.${id}&select=*`).catch(() => []);
    if (!x || !refs.includes(x.pour_ref)) return json({ error: 'not_found' }, 404);
    if (b.reponse === 'temps' && !x.live) return json({ error: 'bad_request' }, 400);
    const enSept = new Date(now().getTime() + 7 * 86400e3).toISOString();
    await patch('propositions', `id=eq.${id}`, { reponse: b.reponse, repondu_at: now().toISOString(), ...(b.reponse === 'temps' ? { temps_jusqu_a: enSept } : {}) });
    // Proposition faite en live : « oui » ou « laisse-moi le temps » ouvrent tout de suite la discussion, même si la personne est déjà en match.
    if (x.live && b.reponse !== 'non') {
      const moi = await monProfil();
      if (moi && moi.ref === x.pour_ref) {
        const [deja] = await read(`/rest/v1/annonce_interets?demandeur_id=eq.${moi.id}&cible_ref=eq.${x.cible_ref}&select=id,statut`).catch(() => []);
        let iid = deja?.id;
        if (iid) await patch('annonce_interets', `id=eq.${iid}`, { via: 'lamia_live', reciproque: true, reponse: 'oui', repondu_at: now().toISOString() }).catch(() => {});
        else iid = (await insert('annonce_interets', { demandeur_id: moi.id, cible_ref: x.cible_ref, via: 'lamia_live', reciproque: true, reponse: 'oui', repondu_at: now().toISOString() }).catch(() => null))?.id;
        const r = iid ? await appliquerStatut(iid, 'mis_en_relation', { force: true }) : { error: 'temporary_failure' };
        const lie = !r.error;
        if (lie && b.reponse === 'temps') {
          // (compteDeRef est défini plus bas dans ce fichier : on relit ici le compte de l'autre personne.)
          const autre = x.cible_ref < REF_OUTIL
            ? (await read(`/rest/v1/annonces?ref=eq.${x.cible_ref}&select=user_id,email,prenom,genre&limit=1`).catch(() => []))[0]
            : (await read(`/rest/v1/profils_outil?ref=eq.${x.cible_ref}&select=user_id,genre&limit=1`).catch(() => []))[0];
          if (autre?.user_id) await prevenirMembre(autre, { titre: '{A}, quelqu’un s’intéresse à toi', texte: 'Une personne a vu ton profil et il lui plaît. Elle clarifie d’abord sa situation actuelle : la discussion est ouverte dans ton espace, elle te répondra dès que possible.', bouton: 'Voir ma discussion', lien: '/mon-espace/#discussion' }).catch(() => {});
        }
        await alerter({ titre: b.reponse === 'temps' ? `Match live · n° ${x.pour_ref} veut le temps de dématcher (n° ${x.cible_ref})` : `Match live accepté · n° ${x.pour_ref} → n° ${x.cible_ref}`, lignes: [lie ? 'La discussion est ouverte.' : 'La discussion n’a pas pu s’ouvrir (compte manquant ?) : fais la mise en relation à la main.', ...(b.reponse === 'temps' ? ['Elle a 7 jours : je te le rappelle ensuite.'] : [])], lien: '/tableau-de-bord#activite', tag: 'match_live' }).catch(() => {});
        return json({ ok: true, reponse: b.reponse, reciproque: true, mis_en_relation: lie });
      }
    }
    let reciproque = false;
    if (b.reponse === 'oui') {
      const moi = await monProfil();
      if (moi && moi.ref === x.pour_ref) reciproque = await noterInteret(moi, x.cible_ref, 'lamia').catch(() => false);
      // L'autre personne avait aussi accepté la proposition inverse : c'est réciproque.
      const [inverse] = await read(`/rest/v1/propositions?pour_ref=eq.${x.cible_ref}&cible_ref=eq.${x.pour_ref}&reponse=eq.oui&select=id`).catch(() => []);
      if (inverse) { reciproque = true; await accordCroise(x.pour_ref, x.cible_ref).catch(() => false); }
    } else {
      // Non : la proposition inverse encore sans réponse est retirée (l'autre n'attend pas pour rien).
      await call(`/rest/v1/propositions?pour_ref=eq.${x.cible_ref}&cible_ref=eq.${x.pour_ref}&reponse=is.null`, { method: 'DELETE' }).catch(() => {});
    }
    const relie = reciproque ? (await miseEnRelationAuto().catch(() => [])).length > 0 : false;
    if (x.auto && !relie) return json({ ok: true, reponse: b.reponse, reciproque });
    if (relie) return json({ ok: true, reponse: b.reponse, reciproque, mis_en_relation: true });
    await alerter({ titre: b.reponse === 'oui' ? `${reciproque ? '' : ''} Proposition acceptée · n° ${x.pour_ref} → n° ${x.cible_ref}` : `Proposition refusée · n° ${x.pour_ref} → n° ${x.cible_ref}`, lignes: [b.reponse === 'oui' ? (reciproque ? 'Les deux ont dit oui : fais la mise en relation.' : 'La personne est intéressée par le profil que tu lui as proposé.') : 'La personne ne souhaite pas ce profil.'], lien: '/confidences-lamia/#annonces', tag: 'proposition' }).catch(() => {});
    return json({ ok: true, reponse: b.reponse, reciproque });
  }
  // « Lamia te demande ton avis » : un critère de la personne n'est pas respecté (secteur…), Lamia lui demande si c'est d'accord quand même.
  if (action === 'annonce_avis_lamia') {
    // Plus de question sur la différence : rien à afficher, même pour les anciennes questions restées sans réponse.
    if (user) return json({ ok: true, avis: [] });
    if (!user) return json({ error: 'login_required' }, 401);
    const refs = await mesRefs(), moi = await monProfil();
    const ors = [moi ? `and(demandeur_id.eq.${moi.id},avis_qui.eq.demandeur)` : '', refs.length ? `and(cible_ref.in.(${refs.join(',')}),avis_qui.eq.cible)` : ''].filter(Boolean);
    if (!ors.length) return json({ ok: true, avis: [] });
    const rows = await read(`/rest/v1/annonce_interets?or=(${ors.join(',')})&avis_demande_at=not.is.null&statut=in.(a_traiter,en_reserve)&select=id,cible_ref,avis_qui,avis_question,avis_demande_at,avis_reponse,annonces!inner(ref,genre,birth_date,ville,pays,situation,profil,recherche,age_min,age_max,matching,status)&order=avis_demande_at.desc&limit=20`).catch(() => []);
    const out = [];
    for (const i of rows) {
      const fiche = i.avis_qui === 'demandeur' ? await ficheParRef(i.cible_ref) : ficheAnonymeDe(i.annonces);
      if (fiche) out.push({ id: i.id, question: i.avis_question || '', le: i.avis_demande_at, reponse: i.avis_reponse || null, fiche });
    }
    return json({ ok: true, avis: out });
  }
  if (action === 'annonce_repondre_avis') {
    if (!user) return json({ error: 'login_required' }, 401);
    const id = clean(b.id, 40);
    if (!UUID.test(id) || !['oui', 'non'].includes(b.reponse)) return json({ error: 'bad_request' }, 400);
    const [i] = await read(`/rest/v1/annonce_interets?id=eq.${id}&select=id,cible_ref,demandeur_id,statut,reciproque,reponse,avis_qui,avis_reponse,avis_ok_demandeur,avis_ok_cible,annonces!inner(id,ref,prenom,email,status,user_id)`).catch(() => []);
    if (!i || !i.avis_qui) return json({ error: 'not_found' }, 404);
    const refs = await mesRefs();
    const cEstMoi = i.avis_qui === 'demandeur' ? i.annonces.user_id === user.id : refs.includes(i.cible_ref);
    if (!cEstMoi) return json({ error: 'not_found' }, 404);
    if (i.statut !== 'a_traiter' && i.statut !== 'en_reserve') return json({ ok: true, reponse: i.avis_reponse, deja: true });
    return json({ ok: true, reponse: b.reponse, ...(await conclureAvis(i, b.reponse)) });
  }
  if (action === 'annonce_interets_recus') {
    if (!user) return json({ error: 'login_required' }, 401);
    const notificationId = b.notification_id == null ? null : String(b.notification_id);
    if (notificationId && !UUID.test(notificationId)) return json({ error:'bad_request' },400);
    const refs = await mesRefs({ strict:true });
    if (!refs.length) return json({ ok: true, interets: [], notification:notificationId ? notificationInteret(null) : null });
    const champs = 'id,cible_ref,created_at,updated_at,statut,reciproque,reponse,repondu_at,message,message_at,annonces!inner(ref,user_id,genre,birth_date,ville,pays,situation,profil,recherche,age_min,age_max,matching,status,test)';
    const recus = await read(`/rest/v1/annonce_interets?cible_ref=in.(${refs.join(',')})&select=${champs}&order=created_at.desc&limit=100`);
    let notifie = notificationId ? recus.find((i) => i.id === notificationId) : null;
    if (notificationId && !notifie) {
      [notifie] = await read(`/rest/v1/annonce_interets?id=eq.${notificationId}&cible_ref=in.(${refs.join(',')})&select=${champs}&limit=1`);
      if (notifie) recus.unshift(notifie);
    }
    const caches = await refsCachees({ read }, refs);
    const moi = await monProfil({strict:true});
    const discussionsRecues = recus.some((i) => i.statut === 'mis_en_relation') ? await lireDiscussionsEtat(user.id).catch(() => null) : [];
    const disponible = (i) => i?.annonces && ['a_verifier', 'publiee'].includes(i.annonces.status) && !caches.has(i.annonces.ref) && Boolean(i.annonces.test) === Boolean(moi?.test);
    const recusUniques = interetsSansDoublons(recus.filter(disponible),(i)=>i.annonces.user_id || `ref:${i.annonces.ref}`,discussionsRecues,now());
    const visibles = recusUniques.map((i) => ({ id: i.id, pour: i.cible_ref, le: i.created_at, statut: i.statut, etat_affiche: i.statut === 'mis_en_relation' ? etatRelation(i, discussionsRecues, now()) : null, reponse: i.reponse || (i.reciproque ? 'oui' : null), message: i.message || null, message_at: i.message_at || null, coeur_anime: Boolean(i.message_at), fiche: ficheAnonymeDe(i.annonces) }));
    // La différence avec ce que la personne cherche est signalée sur le profil (une ligne rouge), sans rien bloquer.
    await Promise.all(visibles.filter((x) => !x.reponse).slice(0, 30).map(async (x) => { x.differences = await differencesPour(x.pour, x.fiche.ref, x.fiche).catch(() => []); }));
    return json({ ok: true, interets: visibles, notification:notificationId ? notificationInteret(notifie,{disponible:disponible(notifie)}) : null });
  }
  if (action === 'annonce_repondre_interet') {
    if (!user) return json({ error: 'login_required' }, 401);
    const id = clean(b.id, 40);
    if (!UUID.test(id) || !['oui', 'non'].includes(b.reponse)) return json({ error: 'bad_request' }, 400);
    const refs = await mesRefs();
    const [i] = await read(`/rest/v1/annonce_interets?id=eq.${id}&select=id,cible_ref,demandeur_id,statut,reponse,reciproque,accord_demande_at,annonces!inner(id,ref,user_id,test,prenom,email,status)`).catch(() => []);
    if (!i || !refs.includes(i.cible_ref)) return json({ error: 'not_found' }, 404);
    { const moi = await monProfil({ strict: true }); const refus = await gardeCohorte(moi || { test: false }, i.annonces?.ref); if (refus) return refus; }
    if (!['a_traiter','en_reserve'].includes(i.statut)) return json({error:'interet_termine',message:'Cet intérêt n’est plus actif. Actualise son état dans ton espace.'},409);
    if (i.reponse) return json({ok:true,reponse:i.reponse,deja:true});
    if (b.reponse === 'oui' && !(await sincere())) return json({ error: 'sincerite_requise' }, 403);
    if (b.reponse === 'oui') { const moi = await profilOuFicheLive(); if (moi?.status !== 'publiee' || i.annonces?.status !== 'publiee') return json({ error: 'profil_non_verifie' }, 403); if (moi?.pause_at) return json({ error: 'annonce_en_pause' }, 409); if (moi && await manqueMedias(moi)) return json({ error: 'photos_requises' }, 403); if (incompletPourMatcher(moi).length) return json({ error: 'profil_incomplet', manques: incompletPourMatcher(moi) }, 403); }
    const rReponse = await call(`/rest/v1/annonce_interets?id=eq.${id}&reponse=is.null&statut=in.(a_traiter,en_reserve)`, {method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({ reponse: b.reponse, repondu_at: now().toISOString(), ...(b.reponse === 'oui' ? { reciproque: true } : {}) })});
    if (!rReponse.ok) return json({error:'temporary_failure'},502);
    if (!(await rReponse.json()).length) return json({ok:true,deja:true});
    if (i.accord_demande_at && i.statut === 'a_traiter') return json({ ok: true, reponse: b.reponse, ...(await conclureAccord(i, b.reponse)) });
    // « Pas pour moi » : la demande sort de la liste « À matcher » de Lamia (le demandeur le voit dans ses demandes) ; ses autres choix en réserve reviennent.
    if (b.reponse === 'non' && ['a_traiter', 'en_reserve'].includes(i.statut)) {
      await patch('annonce_interets', `id=eq.${id}`, { statut: 'pas_compatible', annule_motif: 'A répondu « pas pour moi »', updated_at: now().toISOString() }).catch(() => {});
      await reactiverReserve({ id: i.demandeur_id }).catch(() => {});
    }
    if (b.reponse === 'oui') {
      const d = i.annonces;
      // Si la personne choisie a elle-même un profil sur le site, son intérêt en retour est noté aussi.
      const moi = await monProfil();
      const retour = moi && moi.ref === i.cible_ref ? await creerInteretUnique(call, { demandeur_id: moi.id, cible_ref: d.ref, via: 'reponse', reciproque: true }) : null;
      await prevenirChoisi(d, true, 'annonces', retour?.id || null);
      if ((await miseEnRelationAuto().catch(() => [])).length) return json({ ok: true, reponse: b.reponse, mis_en_relation: true });
      await alerter({ titre: `Intérêt réciproque · n° ${d.ref} ↔ n° ${i.cible_ref}`, lignes: [`La personne du profil n° ${i.cible_ref} a répondu OUI à l’intérêt du profil n° ${d.ref} (${d.prenom}).`, 'Le match s’ouvre tout seul dès que les deux ont une place libre (formule pleine ou photos manquantes sinon). Tu peux aussi les matcher toi-même depuis la fiche.'], lien: `/tableau-de-bord/#profil-${d.ref}`, tag: 'reciproque' }).catch(() => {});
    }
    return json({ ok: true, reponse: b.reponse });
  }
  if (action === 'annonce_mes_fiches_outil') {
    if (!user) return json({ error: 'login_required' }, 401);
    const fiches = await read(`/rest/v1/profils_outil?user_id=eq.${user.id}&select=ref,user_id,genre,age,ville,village,pays,situation,profil,recherche,age_min,age_max,confirme_at,retire_at,effacement_at,bloque_at,modif_at,visible`).catch(() => []);
    const confirmations = await etatsConfirmationFiches(fiches, { read });
    const out = [];
    for (const f of fiches) {
      const recus = await read(`/rest/v1/annonce_interets?cible_ref=eq.${f.ref}&select=created_at,statut,reciproque&order=created_at.desc`).catch(() => []);
      out.push({
        ref: f.ref, genre: f.genre, age: f.age, ville: f.ville, village: f.village, pays: f.pays, situation: f.situation,
        profil: sansContact(f.profil), recherche: sansContact(f.recherche), age_min: f.age_min, age_max: f.age_max,
        etat: f.retire_at ? 'retiree' : confirmations.get(f.ref)?.confirme ? 'confirmee' : confirmations.get(f.ref)?.infos_confirmees ? 'a_completer' : f.modif_at ? 'a_modifier' : 'en_attente', visible: f.visible && !f.retire_at,
        ...confirmations.get(f.ref),
        interets: { total: recus.length, en_etude: recus.filter((x) => x.statut === 'a_traiter').length, mis_en_relation: recus.filter((x) => x.statut === 'mis_en_relation').length, dernier: recus[0]?.created_at || null },
        lien: lienFiche(f.ref),
      });
    }
    return json({ ok: true, fiches: out });
  }
  // Ce que la personne a le droit de changer dans sa fiche : tout, sauf le genre et le numéro.
  function corrigerFiche(p, f) {
    if (!f || typeof f !== 'object') return { erreur: 'fiche_requise' };
    const a = (k) => Object.prototype.hasOwnProperty.call(f, k);
    const v = {};
    const liste = (k, choix) => { if (!a(k)) return; const x = clean(f[k], 80); if (x === '') v[k] = null; else if (choix.includes(x) || x === p[k]) v[k] = x; };
    const texte = (k, max) => { if (a(k)) v[k] = sansContact(clean(f[k], max)) || null; };
    if (a('age')) { const n = entier(f.age, 18, 99); if (!n) return { erreur: 'age_invalide' }; v.age = n; }
    liste('pays', O.pays); liste('situation', O.situation); liste('enfants', O.enfants);
    liste('etudes', [...O.etudeCategorie, ...Object.values(O.etudeDetail).flat()]);
    liste('religion', O.religion); liste('pratique', O.pratique);
    texte('ville', 60); texte('village', 60); texte('secteur', 120); texte('metier', 80);
    for (const k of ['profil', 'recherche']) if (a(k)) { const x = sansContact(clean(f[k], 700)); if (x.length >= 3) v[k] = x; }
    if (a('age_min')) v.age_min = entier(f.age_min, 18, 99);
    if (a('age_max')) v.age_max = entier(f.age_max, 18, 99);
    const min = 'age_min' in v ? v.age_min : p.age_min, max = 'age_max' in v ? v.age_max : p.age_max;
    if (min && max && min > max) { v.age_min = max; v.age_max = min; }
    const champs = Object.fromEntries(Object.entries(v).filter(([k, x]) => (x ?? null) !== (p[k] ?? null)));
    return { champs };
  }
  // La personne a un profil sur le site ET une fiche venue de l'outil : c'est la fiche que les autres voient.
  // Quand elle corrige son profil dans « Mon espace », sa fiche suit tout de suite (mêmes règles que le formulaire de la fiche).
  async function fichesSuiventProfil(userId, an) {
    const fiches = await read(`/rest/v1/profils_outil?user_id=eq.${userId}&retire_at=is.null&select=ref,genre,age,ville,village,pays,secteur,situation,enfants,etudes,profil,recherche,age_min,age_max,religion,pratique,metier,corrections,modif_at`).catch(() => []);
    if (!fiches.length || !an) return 0;
    const m = an.matching || {};
    const brut = { age: ageAu(an.birth_date, now()), ville: an.ville, pays: an.pays, situation: an.situation, profil: an.profil, recherche: an.recherche, age_min: an.age_min, age_max: an.age_max, metier: m.profession, religion: m.religion, pratique: m.pratique, enfants: m.enfants, etudes: m.niveauEtudeCategorie, secteur: m.zoneGeo, village: m.villageOrigine };
    const f = Object.fromEntries(Object.entries(brut).filter(([, x]) => x !== null && x !== undefined && x !== ''));
    let n = 0;
    for (const p of fiches) {
      const c = corrigerFiche(p, f);
      if (c.erreur || (!Object.keys(c.champs).length && !p.modif_at)) continue;
      await patch('profils_outil', `ref=eq.${p.ref}`, { ...c.champs, corrections: { ...(p.corrections || {}), ...c.champs }, corrige_at: now().toISOString(), modif_demandee: null, modif_at: null }).catch(() => {});
      n += 1;
    }
    return n;
  }
  const annonceDepuisFiche = (f, matching, t) => ({
    ville: clean(f.ville, 80), pays: clean(f.pays, 60), profil: sansContact(clean(f.profil, 1500)), recherche: sansContact(clean(f.recherche, 1500)),
    age_min: f.age_min >= 18 && f.age_min <= 99 ? f.age_min : null, age_max: f.age_max >= 18 && f.age_max <= 99 ? f.age_max : null,
    situation: clean(f.situation, 40) || null,
    matching: { ...(matching || {}), religion: f.religion || '', pratique: f.pratique || '', profession: f.metier || '', enfants: f.enfants || '', niveauEtudeCategorie: f.etudes || '', zoneGeo: f.secteur || '' },
    modifiee_at: t.toISOString(),
  });
  // L'outil vient de republier : les corrections faites par les personnes repassent par-dessus.
  const remettreCorrections = async (filtre) => {
    const l = await read(`/rest/v1/profils_outil?corrige_at=not.is.null${filtre}&select=ref,outil_id,corrections`).catch(() => []);
    const utiles = l.filter((x) => x.corrections && Object.keys(x.corrections).length);
    for (let i = 0; i < utiles.length; i += 20) await Promise.all(utiles.slice(i, i + 20).map((x) => patch('profils_outil', `ref=eq.${x.ref}`, x.corrections).catch(() => {})));
    return Object.fromEntries(utiles.map((x) => [x.outil_id, x.corrections]));
  };
  if (['annonce_fiche_outil', 'annonce_confirmer_infos_outil', 'annonce_confirmer_outil', 'annonce_retirer_outil', 'annonce_modifier_outil', 'annonce_effacer_outil'].includes(action)) {
    const ref = Number.parseInt(b.n, 10);
    if (!(ref >= REF_OUTIL) || !jetonAnnonceValide(env, `outil-${ref}`, b.t, 'confirmer')) return json({ error: 'lien_invalide' }, 403);
    let p;
    try { [p] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&select=ref,outil_id,genre,age,ville,village,pays,secteur,situation,enfants,etudes,origine,caracteristiques,profil,recherche,age_min,age_max,religion,pratique,metier,corrections,confirme_at,retire_at,modif_at,effacement_at,effacement_fait_at,user_id,bloque_at,pause_at`); }
    catch { return json({ error: 'temporary_failure' }, 503); }
    if (!p) return json({ error: 'lien_invalide' }, 404);
    let corrige = false, annonceConfirmationId = null;
    if (action === 'annonce_confirmer_infos_outil') {
      if (p.retire_at || p.effacement_at || p.effacement_fait_at || p.bloque_at || p.pause_at) return json({ error: 'fiche_retiree' }, 409);
      if (!p.confirme_at) {
        const r = await call(`/rest/v1/profils_outil?ref=eq.${ref}&confirme_at=is.null&retire_at=is.null&effacement_at=is.null&bloque_at=is.null&pause_at=is.null`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ confirme_at: now().toISOString() }) });
        if (!r?.ok) return json({ error: 'temporary_failure' }, 503);
      }
      const [confirmee] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&select=ref,user_id,confirme_at,retire_at,effacement_at,bloque_at,pause_at&limit=1`);
      if (!confirmee?.confirme_at || confirmee.retire_at || confirmee.effacement_at || confirmee.bloque_at || confirmee.pause_at) return json({ error: 'preference_concurrente' }, 409);
      return json({ ok: true, ref, infos_confirmees: true, compte: Boolean(confirmee.user_id) });
    }
    if (action === 'annonce_confirmer_outil') {
      if (!user?.id) return json({ error: 'login_required' }, 401);
      if (!user.email_confirmed_at && !user.confirmed_at) return json({ error: 'email_non_confirme' }, 403);
      if (user.deleted_at || Date.parse(user.banned_until) > now().getTime()) return json({ error: 'compte_bloque' }, 403);
      if (p.user_id !== user.id) return json({ error: 'deja_liee' }, 409);
      if (p.retire_at || p.effacement_at || p.bloque_at || p.pause_at) return json({ error: 'fiche_retiree' }, 409);
      const contexte = await profilPourPhotosFiche();
      if (contexte.erreur) return contexte.erreur;
      annonceConfirmationId = contexte.profil?.id;
      const controle = (await etatsConfirmationFiches([p], { read, call, effectif: true, enregistrer: true, now, annonceId: annonceConfirmationId })).get(ref);
      if (controle.photos.nombre === null) return json({ error: 'temporary_failure', ...controle }, 503);
      if (!controle.complet) return json({ error: controle.photos.etat === 'a_remplacer' ? 'photos_a_remplacer' : 'photos_requises', ...controle }, 409);
    }
    if (action === 'annonce_confirmer_outil' && !p.confirme_at && !p.retire_at) {
      const duSite = p.outil_id?.startsWith(PREFIXE_FICHE_SITE);
      if (duSite && (!user || p.user_id !== user.id)) return json({ error: 'login_required' }, 401);
      p.confirme_at = now().toISOString();
      const confirmation = await call(`/rest/v1/profils_outil?ref=eq.${ref}&user_id=eq.${user.id}&retire_at=is.null&effacement_at=is.null&bloque_at=is.null&pause_at=is.null&confirme_at=is.null`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ confirme_at: p.confirme_at }) });
      if (!confirmation?.ok) return json({ error: 'temporary_failure' }, 502);
      const modifiees = await confirmation.json();
      if (!Array.isArray(modifiees)) return json({ error: 'temporary_failure' }, 502);
      const [confirmee] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&select=user_id,confirme_at,retire_at,effacement_at&limit=1`);
      if (confirmee?.user_id !== user.id || !confirmee.confirme_at || confirmee.retire_at || confirmee.effacement_at) return json({ error: 'preference_concurrente' }, 409);
      p.confirme_at = confirmee.confirme_at;
    }
    if (action === 'annonce_confirmer_outil') {
      const [actuelle] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&select=user_id,confirme_at,retire_at,effacement_at,bloque_at,pause_at&limit=1`);
      if (actuelle?.user_id !== user.id || !actuelle.confirme_at || actuelle.retire_at || actuelle.effacement_at || actuelle.bloque_at || actuelle.pause_at) return json({ error: 'preference_concurrente' }, 409);
      Object.assign(p, actuelle);
      const [a] = await read(`/rest/v1/annonces?id=eq.${annonceConfirmationId}&user_id=eq.${user.id}&select=*&limit=1`);
      if (!a || a.bloque_at || a.test || !['a_verifier', 'publiee'].includes(a.status)) return json({ error: 'profil_inactif' }, 409);
      if (a.pause_at) return json({ error: 'annonce_en_pause' }, 409);
      if (a.photos_refusees_at || correctionPhotosEnCours(a)) return json({ error: 'photos_a_remplacer' }, 409);
      if (a.status === 'a_verifier') {
        const manques = [...manquesProfil(a, await mesMedias(a)), ...incompletPourMatcher(a)];
        if (manques.length) return json({ error: 'profil_incomplet', manques }, 409);
        // Confirmer ses informations ne remplace jamais l'examen humain de Lamia.
      }
      if (a.status === 'publiee' && p.outil_id?.startsWith(PREFIXE_FICHE_SITE)) {
        const r = await call(`/rest/v1/profils_outil?ref=eq.${ref}&user_id=eq.${user.id}&confirme_at=not.is.null&retire_at=is.null&effacement_at=is.null&bloque_at=is.null&pause_at=is.null`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ visible: true }) });
        if (!r?.ok) return json({ error: 'temporary_failure' }, 503);
        const lignes = await r.json();
        if (!Array.isArray(lignes) || !lignes.some((f) => f.user_id === user.id && f.confirme_at && f.visible && !f.retire_at && !f.effacement_at && !f.bloque_at && !f.pause_at)) return json({ error: 'preference_concurrente' }, 409);
        p.visible = true;
      }
    }
    if (action === 'annonce_retirer_outil' && !p.retire_at) {
      p.retire_at = now().toISOString();
      await patch('profils_outil', `ref=eq.${ref}`, { retire_at: p.retire_at, visible: false });
      await patch('annonces', `fiche_ref=eq.${ref}`, { status: 'retiree', visible_anonyme: false, en_match: false }).catch(() => {});
      await alerter({ titre: `Fiche n° ${ref} retirée par la personne`, lignes: ['Elle ne veut plus apparaître sur le site. Sa fiche reste dans ton outil.'], lien: '/confidences-lamia/#annonces', tag: 'annonce' }).catch(() => {});
    }
    // « Modifier ma fiche » : la personne corrige tout elle-même, c'est enregistré tout de suite. Lamia n'a rien à faire.
    // Ses corrections sont gardées à part : si l'outil republie la fiche, elles sont remises par-dessus.
    if (action === 'annonce_modifier_outil') {
      if (p.retire_at || p.effacement_at) return json({ error: 'fiche_retiree' }, 400);
      const c = corrigerFiche(p, b.fiche);
      if (c.erreur) return json({ error: c.erreur }, 400);
      if (Object.keys(c.champs).length || p.modif_at) {
        const corrections = { ...(p.corrections || {}), ...c.champs };
        await patch('profils_outil', `ref=eq.${ref}`, { ...c.champs, corrections, corrige_at: now().toISOString(), modif_demandee: null, modif_at: null });
        Object.assign(p, c.champs, { corrections, modif_at: null });
        // Le profil interne qui sert au swipe suit la fiche.
        const [a] = await read(`/rest/v1/annonces?fiche_ref=eq.${ref}&select=id,matching&limit=1`).catch(() => []);
        if (a) await patch('annonces', `id=eq.${a.id}&${filtreMatching(a.matching)}`, annonceDepuisFiche(p, a.matching, now())).catch(() => {});
      }
      corrige = true;
    }
    // « Je ne veux plus être dans l'outil de Lamia » : retirée du site tout de suite, et Lamia doit effacer la fiche de son outil.
    if (action === 'annonce_effacer_outil' && !p.effacement_at) {
      p.effacement_at = now().toISOString(); p.retire_at = p.retire_at || p.effacement_at;
      await patch('profils_outil', `ref=eq.${ref}`, { effacement_at: p.effacement_at, retire_at: p.retire_at, visible: false });
      await alerter({ titre: `Fiche n° ${ref} : demande d’effacement`, lignes: ['La personne ne veut plus du tout être dans ton outil. Sa fiche est retirée du site.', 'Supprime-la de ton outil de matching (droit à l’effacement).'], lien: '/confidences-lamia/#annonces', tag: 'annonce' }).catch(() => {});
    }
    const { confirme_at: c, retire_at: r, modif_at: m, effacement_at: e, effacement_fait_at: ef, user_id: u, corrections: _corr, ...f } = p;
    // Fiche supprimée, contenu effacé (Lamia, 2 déc. 2026 : « je ne vois pas où cette personne peut confirmer ») :
    // elle ne peut plus être confirmée ; la page le dit simplement et propose de créer son profil, sans afficher les textes effacés.
    if (ef) return json({ ok: true, supprimee: true, supprimee_le: ef, fiche: { ref: f.ref, genre: f.genre || '' }, confirme: false, retire: true, modif: false, efface: false, compte: false, corrige: false, interets: [] });
    // Les personnes qui ont choisi cette fiche : leur annonce anonyme, pour donner envie de confirmer et de répondre.
    let interets = [];
    if (!r && !e) {
      const recus = await read(`/rest/v1/annonce_interets?cible_ref=eq.${ref}&statut=eq.a_traiter&select=created_at,annonces!inner(ref,genre,birth_date,ville,pays,situation,profil,recherche,age_min,age_max,matching,status)&order=created_at.desc&limit=100`).catch(() => []);
      const caches = await refsCachees({ read }, [ref]).catch(() => new Set());
      interets = recus.filter((i) => i.annonces && ['a_verifier', 'publiee'].includes(i.annonces.status) && !caches.has(i.annonces.ref)).map((i) => ficheAnonymeDe(i.annonces));
    }
    const confirmation = (await etatsConfirmationFiches([p], { read, call, effectif: true, annonceId: annonceConfirmationId })).get(ref);
    if (action === 'annonce_confirmer_outil' && !confirmation.confirme) return json({ error: confirmation.photos.nombre === null ? 'temporary_failure' : 'photos_requises', ...confirmation }, confirmation.photos.nombre === null ? 503 : 409);
    return json({ ok: true, fiche: { ...f, profil: sansContact(f.profil), recherche: sansContact(f.recherche) }, ...confirmation, examen_en_attente: action === 'annonce_confirmer_outil' && !confirmation.profil_valide, retire: Boolean(r), modif: Boolean(m) && !c, efface: Boolean(e), compte: Boolean(u), corrige, interets });
  }
  // Une fiche de l'outil, anonyme, prête à être enregistrée sur le site.
  const ligneFiche = (p, t) => ({
      outil_id: clean(p?.outil_id, 80), genre: p?.genre === 'femme' || p?.genre === 'homme' ? p.genre : '', age: entier(p?.age, 18, 99),
      pays: clean(p?.pays, 60) || null, ville: sansContact(clean(p?.ville, 60)) || null, village: sansContact(clean(p?.village, 60)) || null, secteur: sansContact(clean(p?.secteur, 120)) || null, situation: clean(p?.situation, 60) || null, enfants: clean(p?.enfants, 10) || null, etudes: clean(p?.etudes, 80) || null,
      origine: tableau(p?.origine, 6).length ? tableau(p?.origine, 6) : ['Kabyle (Algerie)'], caracteristiques: tableau(p?.caracteristiques), profil: sansContact(clean(p?.profil, 700)), recherche: sansContact(clean(p?.recherche, 700)),
      age_min: entier(p?.age_min, 18, 99), age_max: entier(p?.age_max, 18, 99), visible: true, updated_at: t,
      metier: sansContact(clean(p?.metier || p?.profession, 80)) || null,
      religion: O.religion.includes(p?.religion) ? p.religion : null, pratique: O.pratique.includes(p?.pratique) ? p.pratique : null,
      religion_recherche: O.religionRecherche.includes(p?.religion_recherche) ? p.religion_recherche : null, pratique_recherche: O.pratiqueRecherche.includes(p?.pratique_recherche) ? p.pratique_recherche : null, mode_vie: (Array.isArray(p?.mode_vie) ? p.mode_vie : []).filter((x) => [...O.fumeur, ...O.sport, ...O.alcool, ...O.chemma].includes(x)).slice(0, 6),
  });
  if (['annonce_fiche_admin_creer', 'annonce_fiches_admin', 'annonce_lien_fiche_admin', 'annonce_rechercher_reseau', 'annonce_fiche_admin_masquer', 'annonce_fiche_admin_supprimer'].includes(action)) {
    return actionFichesAdmin(action, b, { admin, user, read, insert, patch, call, ligneFiche, lienFiche, now, verifierComptes: rows => verifierFichesImportAvecCompte(rows, { read, call }) });
  }
  // « Match en direct » : le moteur de Quick Pair Pro cherche les compatibles d'un profil (annonce ou fiche), réservé à Lamia. Lecture seule.
  if (action === 'match_direct_liste' || action === 'match_direct_compatibles') {
    if (!admin || !isAdmin(user)) return json({ error: 'forbidden' }, 403);
    const [ann, fic, abos] = await Promise.all([
      lireTout(`/rest/v1/annonces?status=in.(publiee,a_verifier)&select=id,ref,prenom,genre,birth_date,ville,pays,matching,age_min,age_max,status,phone,email,profil,recherche,submitted_at,identite_verifiee_at,id,en_match,live_declare,match_live_ok,user_id&order=ref.asc`),
      lireTout(`/rest/v1/profils_outil?retire_at=is.null&effacement_at=is.null&or=(visible.eq.true,outil_id.like.${PREFIXE_FICHE_SITE}*)&select=*&order=ref.asc`),
      abonnesPourLamia({ env }).then((x) => x.abonnes.filter((y) => ['active', 'trialing', 'actif'].includes(String(y.statut).toLowerCase()))).catch(() => []),
    ]);
    const payants = new Set(abos.map((y) => String(y.email || '').toLowerCase()).filter(Boolean));
    const profils = [
      ...(await Promise.all(ann.map(async (a) => Object.assign(await profilDepuisAnnonce({ ...a, age: ageAu(a.birth_date, now()) }), { payant: payants.has(String(a.email || '').toLowerCase()), live: Boolean(a.live_declare), matchLiveOk: a.match_live_ok ?? null, aCompte: Boolean(a.user_id) })))),
      ...(await Promise.all(fic.map(profilDepuisFiche))),
    ];
    if (action === 'match_direct_liste') {
      // Recherche (8 déc. 2026) : par prénom, n°, ville, mais aussi email, téléphone et pseudo TikTok (Lamia seule).
      const motsDe = new Map([...ann.map((a) => [a.ref, [a.email, a.phone, a.matching?.contactReseau, a.matching?.tiktokLive].filter(Boolean).join(' ')]), ...fic.map((f) => [f.ref, [f.pseudo, f.lien_reseau].filter(Boolean).join(' ')])]);
      return json({ ok: true, profils: prioriserParcoursLamia(profils).map((p) => ({ ref: p.refSite, prenom: p.prenom, mots: String(motsDe.get(p.refSite) || '').slice(0, 300), sexe: p.sexe, age: p.age, ville: p.ville, pays: p.pays, religion: p.religion, enfants: p.enfants, situation: p.situation, source: p.origineSite, payant: Boolean(p.payant), live: Boolean(p.live), statut: p.statut, placesPleines: Boolean(p.placesPleines), matchLive: matchLiveEtat(p), aCompte: Boolean(p.aCompte), parcoursLamia: p.parcoursLamia === true, engagementAConfirmer: p.engagementAConfirmer === true })) });
    }
    const ref = Number(b.ref);
    if (!Number.isSafeInteger(ref) || ref < 1) return json({ error: 'bad_request' }, 400);
    const cible = profils.find((p) => p.refSite === ref);
    if (!cible) return json({ error: 'not_found' }, 404);
    // Les règles et la priorité s'appliquent avant la limite, même pour un membre
    // chargé sur une page suivante ou placé plus bas par le score du moteur.
    const demandee = Number(b.limite);
    const limite = Number.isSafeInteger(demandee) && demandee > 0 ? Math.min(demandee, 60) : 60;
    const r = await compatiblesDe(cible, profils, { limite: Infinity, limiteUnCritere: Infinity });
    const par = new Map(profils.map((p) => [p.refSite, p]));
    // Déjà matchés / déjà proposés (dans les deux sens) et paires écartées par Lamia.
    const idCible = ann.find((a) => a.ref === ref)?.id;
    const refDeId = new Map(ann.map((a) => [a.id, a.ref]));
    const [iDe, iVers, props, [reg]] = await Promise.all([
      idCible ? read(`/rest/v1/annonce_interets?demandeur_id=eq.${idCible}&select=cible_ref,statut`).catch(() => []) : [],
      read(`/rest/v1/annonce_interets?cible_ref=eq.${ref}&select=demandeur_id,statut`).catch(() => []),
      read(`/rest/v1/propositions?or=(pour_ref.eq.${ref},cible_ref.eq.${ref})&select=pour_ref,cible_ref,reponse,created_at`).catch(() => []),
      read('/rest/v1/platform_settings?key=eq.match_direct_ecartes&select=value').catch(() => []),
    ]);
    // Sur la carte de chaque profil proposé (Lamia, 30 déc. 2026) : déjà en match ? déjà proposé (quand, réponse) ? combien de propositions reçues ?
    const [rel, fermees, recues] = await Promise.all([
      read('/rest/v1/annonce_interets?statut=eq.mis_en_relation&select=id,cible_ref,annonces!inner(ref)&limit=3000').catch(() => []),
      read('/rest/v1/discussions?or=(dematch_at.not.is.null,and(close_raison.not.is.null,close_raison.neq.doublon))&select=interet_id&limit=5000').catch(() => []),
      read('/rest/v1/propositions?reponse=is.null&select=pour_ref&limit=5000').catch(() => []),
    ]);
    const personne = new Map([...ann, ...fic].filter((x) => x.user_id).map((x) => [Number(x.ref), x.user_id]));
    const qui = (r) => personne.get(Number(r)) || `ref-${r}`;
    const closes = new Set(fermees.map((d) => d.interet_id));
    const enMatchDe = new Map();
    // Un match = une paire de personnes (les deux sens d'un intérêt réciproque ne comptent qu'une fois).
    for (const i of rel) if (!closes.has(i.id)) { const [x, y] = [qui(i.cible_ref), qui(i.annonces?.ref)]; for (const [a, b] of [[x, y], [y, x]]) { if (!enMatchDe.has(a)) enMatchDe.set(a, new Set()); enMatchDe.get(a).add(b); } }
    const attenteDe = new Map(); for (const x of recues) attenteDe.set(qui(x.pour_ref), (attenteDe.get(qui(x.pour_ref)) || 0) + 1);
    const propDe = new Map(); for (const x of props) { const autre = x.pour_ref === ref ? x.cible_ref : x.pour_ref; const v = propDe.get(autre); if (!v || x.created_at > v.le) propDe.set(autre, { le: x.created_at, reponse: x.reponse || v?.reponse || null }); }
    const RANG = { relation: 4, dematche: 3, pas_compatible: 2, propose: 1 };
    const deja = new Map();
    const noter = (autre, etat) => { if (autre && (RANG[etat] || 0) > (RANG[deja.get(autre)] || 0)) deja.set(autre, etat); };
    const etatDe = { mis_en_relation: 'relation', dematche: 'dematche', pas_compatible: 'pas_compatible' };
    iDe.forEach((x) => etatDe[x.statut] && noter(x.cible_ref, etatDe[x.statut]));
    iVers.forEach((x) => etatDe[x.statut] && noter(refDeId.get(x.demandeur_id), etatDe[x.statut]));
    props.forEach((x) => noter(x.pour_ref === ref ? x.cible_ref : x.pour_ref, 'propose'));
    const ecartees = new Set((reg?.value?.paires || []).map(String));
    const cle = (x, y) => `${Math.min(x, y)}-${Math.max(x, y)}`;
    const marquer = (m) => { const q = par.get(m.ref); m.payant = Boolean(q?.payant); m.placesPleines = Boolean(q?.placesPleines); m.matchLive = q ? matchLiveEtat(q) : 'libre'; m.aCompte = Boolean(q?.aCompte); };
    r.compatibles.forEach(marquer); r.unCritere.forEach(marquer);
    const enrichir = (m) => { const q = par.get(m.ref); m.deja = deja.get(m.ref) || null; m.enMatch = enMatchDe.get(qui(m.ref))?.size || 0; m.enAttente = attenteDe.get(qui(m.ref)) || 0; m.proposition = propDe.get(m.ref) || null; m.controles = q ? controlesPaire(cible, q) : null; m.manques = q ? manquesDe(q) : []; };
    r.compatibles.forEach(enrichir); r.unCritere.forEach(enrichir);
    // Règles strictes : âge à ±2 ans et secteur demandé, dans les deux sens. Hors règle = jamais proposé.
    r.horsRegles = r.compatibles.filter((m) => m.controles && (m.controles.age.etat === 'hors' || m.controles.secteur.etat === 'hors')).map((m) => ({ ref: m.ref, prenom: m.prenom }));
    const sorti = new Set(r.horsRegles.map((x) => x.ref));
    r.ecartes = r.compatibles.filter((m) => ecartees.has(cle(ref, m.ref))).map((m) => ({ ref: m.ref, prenom: m.prenom }));
    const ecarte = new Set(r.ecartes.map((x) => x.ref));
    r.compatibles = r.compatibles.filter((m) => !sorti.has(m.ref) && !ecarte.has(m.ref));
    r.unCritere = r.unCritere.filter((m) => !ecartees.has(cle(ref, m.ref)));
    // Une personne en match qui a dit non au match en live n'est jamais proposée (elle réapparaît dès qu'elle n'est plus en match).
    r.refusent = r.compatibles.filter((m) => m.matchLive === 'refuse').map((m) => ({ ref: m.ref, prenom: m.prenom }));
    r.compatibles = prioriserParcoursLamia(r.compatibles.filter((m) => m.matchLive !== 'refuse').sort((x, y) => Number(y.payant) - Number(x.payant) || y.score - x.score)).slice(0, limite);
    r.unCritere = prioriserParcoursLamia(r.unCritere.filter((m) => m.matchLive !== 'refuse')).slice(0, 12);
    return json({ ok: true, cible: { ref, prenom: cible.prenom, age: cible.age, ville: cible.ville, enMatch: enMatchDe.get(qui(ref))?.size || 0, manques: manquesDe(cible), matchLive: matchLiveEtat(cible), placesPleines: Boolean(cible.placesPleines), parcoursLamia: cible.parcoursLamia === true, engagementAConfirmer: cible.engagementAConfirmer === true }, total: profils.length, compatibles: r.compatibles, unCritere: r.unCritere, refusent: r.refusent, bloques: r.bloques });
  }
  // Pendant le live : une seule fiche, créée ou mise à jour tout de suite, sans toucher aux autres. Lamia reçoit son lien personnel.
  if (action === 'outil_fiche_live') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    const r = ligneFiche(b.profil, now().toISOString());
    if (!r.outil_id || !r.genre || /^site-annonce-/.test(r.outil_id)) return json({ error: 'bad_request' }, 400);
    let admission;
    try { admission = await verifierFichesImportAvecCompte([r], { read, call }); }
    catch { return json({ error: 'temporary_failure', motif: 'lecture_comptes_indisponible' }, 503); }
    if (!admission.acceptes.length) return json({ error: 'compte_requis', ...admission, acceptes: 0, ignores: admission.ignores }, 409);
    const u = await call('/rest/v1/profils_outil?on_conflict=outil_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(admission.acceptes) });
    if (!u.ok) return json({ error: 'temporary_failure' }, 502);
    await patch('profils_outil', `outil_id=eq.${encodeURIComponent(r.outil_id)}&retire_at=not.is.null`, { visible: false });
    await remettreCorrections(`&outil_id=eq.${encodeURIComponent(r.outil_id)}`);
    const [x] = await read(`/rest/v1/profils_outil?outil_id=eq.${encodeURIComponent(r.outil_id)}&select=ref,confirme_at,retire_at,modif_at,effacement_at`);
    if (!x) return json({ error: 'temporary_failure' }, 502);
    return json({ ok: true, ref: x.ref, lien: lienFiche(x.ref), confirmation: x.effacement_at ? 'effacement' : x.retire_at ? 'retiree' : x.confirme_at ? 'confirmee' : x.modif_at ? 'a_modifier' : 'en_attente' });
  }
  if (action === 'outil_publier') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    if (!Array.isArray(b.profils)) return json({ error: 'bad_request' }, 400);
    const t = now().toISOString();
    const brutes = b.profils.slice(0, 600).map((p) => ligneFiche(p, t)).filter((r) => r.outil_id && r.genre);
    let admission;
    try { admission = await verifierFichesImportAvecCompte(brutes, { read, call }); }
    catch { return json({ error: 'temporary_failure', motif: 'lecture_comptes_indisponible' }, 503); }
    const rows = admission.acceptes;
    const nAcceptes = rows.length;
    // Profils déposés sur le site (site-annonce-N) : ils reviennent dans le Patio sous leur propre numéro,
    // avec leurs propres textes, seulement s'ils sont validés et si la personne a accepté l'affichage anonyme.
    const SITE = /^site-annonce-(\d+)$/;
    const refsListe = rows.map((r) => r.outil_id.match(SITE)?.[1]).filter(Boolean).map(Number);
    // Une annonce fusionnée avec une fiche publiée ne revient pas : on ne montre pas deux fois la même personne.
    const fichesPubliees = new Set(rows.map((r) => r.outil_id).filter((x) => !SITE.test(x)));
    let liees;
    try { liees = refsListe.length ? await read(`/rest/v1/annonces?ref=in.(${refsListe.join(',')})&select=ref,outil_id,user_id`) : []; }
    catch { return json({ error: 'temporary_failure' }, 503); }
    const comptesFiche = new Set(rows.filter(r => fichesPubliees.has(r.outil_id)).map(r => r.user_id));
    const doublons = new Set(liees.filter((x) => (x.outil_id && fichesPubliees.has(x.outil_id)) || (x.user_id && comptesFiche.has(x.user_id))).map((x) => x.ref));
    const refsSite = refsListe.filter((r) => !doublons.has(r));
    // Seules les annonces déjà connues de l'outil en sortent : une nouvelle annonce pas encore récupérée reste affichée.
    // L'outil dit lesquelles retirer (décochées, bloquées, closes). Une annonce validée sur le site n'a pas à repasser ses critères de live.
    // Le site est la référence (Lamia, 16 nov. 2026) : un profil validé sur le site, qui accepte l'affichage, reste visible.
    // L'outil ne le masque plus ; seul un vrai doublon (la même personne déjà montrée par une fiche publiée) sort des profils.
    if (doublons.size) await patch('annonces', `visible_anonyme=eq.true&ref=in.(${[...doublons].join(',')})`, { visible_anonyme: false });
    if (refsSite.length) await patch('annonces', `ref=in.(${refsSite.join(',')})&status=eq.publiee&anonyme_ok=eq.true`, { visible_anonyme: true });
    const [{ count: nSite } = {}] = refsSite.length ? await read(`/rest/v1/annonces?ref=in.(${refsSite.join(',')})&status=eq.publiee&anonyme_ok=eq.true&select=count`).catch(() => [{}]) : [{ count: 0 }];
    rows.splice(0, rows.length, ...rows.filter((r) => !SITE.test(r.outil_id)));
    if (rows.length) {
      const r = await call('/rest/v1/profils_outil?on_conflict=outil_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows) });
      if (!r?.ok) return json({ error: 'temporary_failure' }, 503);
    }
    // Une fiche de l'outil née d'une annonce du site appartient au même compte : sinon les cœurs reçus n'arrivent jamais à la personne
    // et sa fiche reste « en attente de validation » (16 nov. 2026 : profil 96 / fiche 5349, 5 cœurs bloqués).
    // Le propriétaire vérifié fait désormais partie de chaque ligne upsertée.
    // Ce que les personnes ont corrigé elles-mêmes reste : l'outil le reçoit pour se mettre à jour.
    const idsAcceptes = rows.map(r => `"${r.outil_id.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(',');
    const corrections = rows.length ? await remettreCorrections(`&outil_id=in.(${encodeURIComponent(idsAcceptes)})`) : {};
    // Une fiche retirée par la personne ne revient jamais, même si l'outil la republie.
    if (rows.length) await patch('profils_outil', `outil_id=in.(${encodeURIComponent(idsAcceptes)})&retire_at=not.is.null`, { visible: false });
    const tous = await read('/rest/v1/profils_outil?select=ref,outil_id,visible,confirme_at,retire_at,modif_demandee,modif_at,effacement_at');
    const garde = new Set(rows.map((r) => r.outil_id));
    // Une ancienne importation partiellement rejetée n'est pas une photographie
    // complète : elle ne peut pas masquer en masse les vraies fiches conservées.
    const masques = admission.ignores.length ? [] : tous.filter((x) => x.visible && !garde.has(x.outil_id) && !x.outil_id?.startsWith(PREFIXE_FICHE_SITE)).map((x) => x.ref);
    if (masques.length) await patch('profils_outil', `ref=in.(${masques.join(',')})`, { visible: false });
    const gardes = tous.filter((x) => garde.has(x.outil_id));
    return json({
      ok: true, recus: admission.recus, acceptes: nAcceptes, ignores: admission.ignores.length, motifs_ignores: admission.ignores, publies: rows.length + (nSite || 0), du_site: nSite || 0, masques: masques.length,
      refs: Object.fromEntries(gardes.map((x) => [x.outil_id, x.ref])),
      // Publipostage : le lien personnel de chaque fiche, et où en est sa confirmation.
      liens: Object.fromEntries(gardes.map((x) => [x.outil_id, lienFiche(x.ref)])),
      confirmations: Object.fromEntries(gardes.map((x) => [x.outil_id, x.effacement_at ? 'effacement' : x.retire_at ? 'retiree' : x.confirme_at ? 'confirmee' : x.modif_at ? 'a_modifier' : 'en_attente'])),
      modifications: Object.fromEntries(gardes.filter((x) => x.modif_at && !x.confirme_at && !x.retire_at).map((x) => [x.outil_id, x.modif_demandee || ''])),
      corrections: Object.fromEntries(Object.entries(corrections).filter(([id]) => garde.has(id))),
      confirmees: gardes.filter((x) => x.confirme_at && !x.retire_at).length,
    });
  }
  // Lamia a cliqué « Demander son accord » sur un match demandé : la personne choisie est prévenue et répond dans son espace.
  if (action === 'outil_demander_accord') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    const id = clean(b.id, 40);
    if (!UUID.test(id)) return json({ error: 'bad_request' }, 400);
    const [i] = await read(`/rest/v1/annonce_interets?id=eq.${id}&select=id,cible_ref,statut,annonces!inner(id,ref,prenom,genre,email,user_id)`).catch(() => []);
    if (!i) return json({ error: 'not_found' }, 404);
    await patch('annonce_interets', `id=eq.${id}`, { accord_demande_at: now().toISOString() });
    const cible = await compteParRef(i.cible_ref).catch(() => null);
    if (cible) await prevenirMembre(cible, { titre: `{A}, quelqu’un t’a choisi{e}`, texte: 'Vous pourriez bien vous entendre. Découvre sa fiche (anonyme) dans ton espace et réponds oui ou non : si tu dis oui, Lamia vous met en relation.', bouton: 'Répondre', lien: '/mon-espace/#interets' });
    await prevenirMembre(i.annonces, { titre: `{A}, ta demande est transmise`, texte: 'La personne que tu as choisie a reçu ta demande. Tu seras prévenu{e} dès qu’elle répond.', lien: '/mon-espace/' });
    return json({ ok: true, compte: Boolean(cible) });
  }
  // La personne a répondu à Lamia en dehors du site (WhatsApp, TikTok) : Lamia note sa réponse depuis l'outil.
  if (action === 'outil_reponse_accord') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    const id = clean(b.id, 40);
    if (!UUID.test(id) || !['oui', 'non'].includes(b.reponse)) return json({ error: 'bad_request' }, 400);
    const [i] = await read(`/rest/v1/annonce_interets?id=eq.${id}&select=id,cible_ref,demandeur_id,statut,annonces!inner(id,ref,prenom,email,status)`).catch(() => []);
    if (!i) return json({ error: 'not_found' }, 404);
    await patch('annonce_interets', `id=eq.${id}`, { reponse: b.reponse, repondu_at: now().toISOString(), accord_demande_at: now().toISOString(), ...(b.reponse === 'oui' ? { reciproque: true } : {}) });
    return json({ ok: true, ...(await conclureAccord(i, b.reponse, { parLamia: true })) });
  }
  // Un critère n'est pas respecté (secteur…) : Lamia demande à la personne concernée si c'est d'accord quand même.
  if (action === 'outil_demander_avis') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    const id = clean(b.id, 40), qui = b.qui === 'cible' ? 'cible' : 'demandeur';
    const question = sansContact(clean(b.question, 400));
    if (!UUID.test(id) || !question) return json({ error: 'bad_request' }, 400);
    const [i] = await read(`/rest/v1/annonce_interets?id=eq.${id}&select=id,cible_ref,statut,annonces!inner(id,ref,prenom,genre,email,user_id)`).catch(() => []);
    if (!i) return json({ error: 'not_found' }, 404);
    await patch('annonce_interets', `id=eq.${id}`, { avis_qui: qui, avis_question: question, avis_demande_at: now().toISOString(), avis_reponse: null, avis_repondu_at: null });
    const m = qui === 'demandeur' ? (i.annonces.user_id ? i.annonces : null) : await compteParRef(i.cible_ref).catch(() => null);
    if (m) await prevenirMembre(m, { titre: `{A}, un profil t’attend`, texte: `${question} Regarde sa fiche (anonyme) dans ton espace et réponds oui ou non.`, bouton: 'Répondre à Lamia', lien: '/mon-espace/#interets' });
    return json({ ok: true, compte: Boolean(m) });
  }
  if (action === 'outil_reponse_avis') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    const id = clean(b.id, 40);
    if (!UUID.test(id) || !['oui', 'non'].includes(b.reponse)) return json({ error: 'bad_request' }, 400);
    const [i] = await read(`/rest/v1/annonce_interets?id=eq.${id}&select=id,cible_ref,demandeur_id,statut,reciproque,reponse,avis_qui,avis_ok_demandeur,avis_ok_cible,annonces!inner(id,ref,prenom,email,status,user_id)`).catch(() => []);
    if (!i || !i.avis_qui) return json({ error: 'not_found' }, 404);
    return json({ ok: true, ...(await conclureAvis(i, b.reponse, { parLamia: true })) });
  }
  // Annuler une demande, avec le motif (gardé pour Lamia). Le demandeur voit « Lamia a annulé » sans le motif ; les autres choix en réserve reviennent.
  if (action === 'outil_annuler_demande') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    const id = clean(b.id, 40);
    if (!UUID.test(id)) return json({ error: 'bad_request' }, 400);
    const [i] = await read(`/rest/v1/annonce_interets?id=eq.${id}&select=id,demandeur_id`).catch(() => []);
    if (!i) return json({ error: 'not_found' }, 404);
    await patch('annonce_interets', `id=eq.${id}`, { statut: 'pas_compatible', annule_motif: sansContact(clean(b.motif, 300)) || 'Annulé par Lamia', updated_at: now().toISOString() });
    await reactiverReserve({ id: i.demandeur_id }).catch(() => {});
    return json({ ok: true });
  }
  // Depuis l'outil : la personne est venue soutenir le live, Lamia lui offre un match de plus (1 toutes les 2 semaines).
  // Le lien personnel d'une fiche : Lamia l'envoie elle-même (WhatsApp, TikTok) à une personne choisie qui n'a pas de compte.
  if (action === 'outil_lien_fiche') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    const ref = Number.parseInt(b.ref, 10);
    if (!(ref >= REF_OUTIL)) return json({ error: 'bad_request' }, 400);
    const [f] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&select=ref,user_id,retire_at`).catch(() => []);
    if (!f || f.retire_at) return json({ error: 'profil_absent_du_site' }, 404);
    return json({ ok: true, ref, lien: lienFiche(ref), compte: Boolean(f.user_id) });
  }
  // La tour de contrôle de l'outil de live : ce qui attend Lamia sur le site, en chiffres.
  if (action === 'outil_cockpit') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    const compter = async (u) => (await read(u).catch(() => [])).length;
    const [a_verifier, demandes, confidences, signalements, safety, commandes, abonnes, evenements] = await Promise.all([
      compter('/rest/v1/annonces?status=eq.a_verifier&test=eq.false&select=ref'),
      read('/rest/v1/annonce_interets?statut=eq.a_traiter&select=reciproque,annonces!inner(test)').catch(() => []),
      read('/rest/v1/confidence_threads?select=unread_lamia&unread_lamia=gt.0').catch(() => []),
      compter('/rest/v1/signalements?traite_at=is.null&select=id'),
      compter('/rest/v1/safety_reports?status=not.in.(resolved,dismissed)&select=id'),
      compter('/rest/v1/orders?status=eq.paid&fulfilled_at=is.null&select=id'),
      compter('/rest/v1/abonnements?statut=eq.actif&select=id'),
      read(`/rest/v1/speed_dating_events?status=neq.draft&starts_at=gte.${encodeURIComponent(now().toISOString())}&select=title,starts_at&order=starts_at.asc&limit=1`).catch(() => []),
    ]);
    const vrais = demandes.filter((d) => !d.annonces?.test);
    return json({ ok: true, a_verifier, demandes: vrais.length, reciproques: vrais.filter((d) => d.reciproque).length, confidences: confidences.reduce((n, t) => n + (Number(t.unread_lamia) || 0), 0), signalements: signalements + safety, commandes, abonnes, prochaine_soiree: evenements[0] || null });
  }
  if (action === 'outil_match_live') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    // Retiré (Lamia, 17 nov. 2026, document de règles) : les matchs sont illimités, il n'y a plus de match offert en live.
    return json({ error: 'match_live_retire', message: 'Le match offert en live n’existe plus : les matchs sont illimités pour tout le monde.' }, 410);
    const v = clean(b.id, 80), m = v.match(/^site-annonce-(\d+)$/);
    const ref = m ? Number(m[1]) : /^\d+$/.test(v) ? Number(v) : (await read(`/rest/v1/profils_outil?outil_id=eq.${encodeURIComponent(v)}&select=ref`).catch(() => []))[0]?.ref;
    if (!ref) return json({ error: 'profil_absent_du_site' }, 404);
    const table = ref < REF_OUTIL ? 'annonces' : 'profils_outil';
    const [x] = await read(`/rest/v1/${table}?ref=eq.${ref}&select=ref,matchs_bonus,user_id,match_live_at`).catch(() => []);
    if (!x) return json({ error: 'profil_absent_du_site' }, 404);
    const prochain = await prochainMatchLive(x);
    if (prochain) return json({ error: 'match_live_trop_tot', prochain, message: `Déjà un match offert en live : le prochain est possible à partir du ${dateFr(prochain)}.` }, 409);
    const bonus = (Number(x.matchs_bonus) || 0) + 1;
    await patch(table, `ref=eq.${ref}`, { matchs_bonus: bonus, match_live_at: now().toISOString() });
    if (x.user_id) await pousserMembre(x.user_id, { titre: '{A}, Lamia t’offre un match !', texte: 'Merci d’être venu{e} au live. Tu peux de nouveau choisir un profil.', lien: '/rencontres/swipe/' }).catch(() => {});
    return json({ ok: true, ref, bonus });
  }
  if (action === 'outil_demande_statut') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    const id = clean(b.id, 40);
    if (!UUID.test(id) || !STATUTS_DEMANDE.includes(b.statut)) return json({ error: 'bad_request' }, 400);
    const r = await appliquerStatut(id, b.statut);
    return r.error ? json(r, r.error === 'not_found' ? 404 : 409) : json({ ok: true });
  }
  // Valider un profil du site depuis l'outil, après avoir testé son potentiel.
  // Depuis l'outil : proposer un profil à une personne qui a un compte TAYRI (profil du site ou fiche reliée à un compte).
  const refDepuisOutil = async (id) => {
    const v = clean(id, 80), m = v.match(/^site-annonce-(\d+)$/);
    if (m) return Number(m[1]);
    if (/^\d+$/.test(v)) return Number(v);
    const [o] = await read(`/rest/v1/profils_outil?outil_id=eq.${encodeURIComponent(v)}&select=ref`).catch(() => []);
    return o?.ref || null;
  };
  // « Recommandé par Lamia » : posé sur la fiche affichée (pour un profil interne, c'est sa fiche du live).
  const poserRecommandation = async (ref, oui) => {
    if (!(ref > 0)) return null;
    const [a] = ref < REF_OUTIL ? await read(`/rest/v1/annonces?ref=eq.${ref}&select=ref,fiche_ref,recommande_at`).catch(() => []) : [];
    const cible = a?.fiche_ref || ref;
    const table = cible < REF_OUTIL ? 'annonces' : 'profils_outil';
    const [x] = await read(`/rest/v1/${table}?ref=eq.${cible}&select=ref,recommande_at`).catch(() => []);
    if (!x) return null;
    if (typeof oui !== 'boolean') return { ref: cible, recommande: Boolean(x.recommande_at) };
    await patch(table, `ref=eq.${cible}`, { recommande_at: oui ? now().toISOString() : null });
    return { ref: cible, recommande: oui };
  };
  // Dès qu'un dématch est annoncé, le match ne compte plus : chacun retrouve tout de suite une place pour matcher
  // (celui qui part comme celui qui le subit). La discussion, elle, reste ouverte le temps de l'au revoir.
  const profilDuCompte = async (uid) => (uid ? (await read(`/rest/v1/annonces?user_id=eq.${uid}&status=in.(a_verifier,publiee)&select=id,ref,fiche_ref,email,user_id,en_match&limit=1`).catch(() => []))[0] || null : null);
  // Toutes ses places sont prises (Lamia, 27 déc. 2026) : ses autres discussions où personne ne s'est encore répondu
  // passent en au revoir de 48 h. Les discussions déjà engagées ne sont jamais touchées.
  const fermerSilencieuses = async (engagee, uid) => {
    if (!uid) return;
    const t = now(), fin = new Date(t.getTime() + HEURES_AU_REVOIR * 3600e3).toISOString();
    const autres = await read(`/rest/v1/discussions?or=(a_user.eq.${uid},b_user.eq.${uid})&id=neq.${engagee.id}&engagee_at=is.null&dematch_at=is.null&close_raison=is.null&select=*`).catch(() => []);
    for (const x of autres.filter((x) => new Date(x.ferme_at) > t)) {
      const cote = x.a_user === uid ? 'a' : 'b', autre = cote === 'a' ? 'b' : 'a';
      await patch('discussions', `id=eq.${x.id}&engagee_at=is.null&dematch_at=is.null&close_raison=is.null`, { dematch_par: cote, dematch_raison: 'autre', dematch_at: t.toISOString(), ferme_at: fin });
      await libererMatch(x).catch(() => {});
      await insert('discussion_messages', { discussion_id: x.id, auteur: null, texte: `Ce match se termine avant d’avoir commencé : une seule rencontre à la fois, et une autre discussion vient de démarrer. Vous avez ${HEURES_AU_REVOIR} heures pour vous dire au revoir si vous le souhaitez.` }).catch(() => {});
      await pousserMembre(x[`${autre}_user`], { titre: 'Ce match se termine', texte: '{A}, ce match n’a pas démarré et se termine. Tu es libre : de nouvelles rencontres t’attendent.', lien: '/mon-espace/#discussion' }).catch(() => {});
    }
  };
  const libererMatch = async (d) => {
    const fin = { statut: 'dematche', updated_at: now().toISOString() };
    // Un passage ayant lu l'ancien chat juste avant le rematch ne termine pas la nouvelle génération.
    const ancienneGeneration = d.dematch_at || d.ferme_at;
    const avantFin = ancienneGeneration ? `&or=(updated_at.is.null,updated_at.lte.${encodeURIComponent(ancienneGeneration)})` : '';
    if (d.interet_id) await patch('annonce_interets', `id=eq.${d.interet_id}&statut=eq.mis_en_relation${avantFin}`, fin).catch(() => {});
    const [pa, pb] = await Promise.all([profilDuCompte(d.a_user), profilDuCompte(d.b_user)]);
    const refs = async (p, r) => [...new Set([r, ...(p ? await refsDe(p) : [])].filter((x) => Number.isInteger(x)))];
    const [ra, rb] = [await refs(pa, d.a_ref), await refs(pb, d.b_ref)];
    // Une même paire peut avoir deux demandes (chacun a choisi l'autre) : les deux se terminent.
    // Sauf un nouveau match de la même paire (ils se sont rechoisis pendant l'au revoir) : il a sa propre discussion,
    // ouverte et sans dématch, et il continue (17 nov. 2026 : n° 101 ↔ 98 et 94 ↔ 156 défaits par le passage du soir).
    const terminerPaire = async (p, refsAutre) => {
      const lignes = await read(`/rest/v1/annonce_interets?demandeur_id=eq.${p.id}&cible_ref=in.(${refsAutre.join(',')})&statut=eq.mis_en_relation&select=id`).catch(() => []);
      if (!lignes.length) return;
      const vivantes = await read(`/rest/v1/discussions?interet_id=in.(${lignes.map((l) => l.id).join(',')})&dematch_at=is.null&close_raison=is.null&select=id,interet_id,ferme_at`).catch(() => null);
      if (vivantes === null) return; // lecture impossible : on ne défait rien au hasard, le prochain passage réessaie
      const garder = new Set(vivantes.filter((v) => v.id !== d.id && (!v.ferme_at || new Date(v.ferme_at) > now())).map((v) => v.interet_id));
      for (const l of lignes) if (!garder.has(l.id)) await patch('annonce_interets', `id=eq.${l.id}&statut=eq.mis_en_relation${avantFin}`, fin).catch(() => {});
    };
    if (pa && rb.length) await terminerPaire(pa, rb);
    if (pb && ra.length) await terminerPaire(pb, ra);
    for (const x of [pa, pb]) if (x) { await recalculerEnMatch(x).catch(() => {}); await reactiverReserve(x).catch(() => {}); }
  };
  // Fin de l'au revoir : la discussion se ferme (les places sont déjà rendues, on le refait par sécurité).
  const terminerDematch = async (d) => {
    await libererMatch(d).catch(() => {});
    await patch('discussions', `id=eq.${d.id}&close_raison=is.null`, { ferme_at: now().toISOString(), close_raison: 'dematch' }).catch(() => {});
    await alerter({ titre: `Dématch · n° ${d.a_ref} ↔ n° ${d.b_ref}`, lignes: ['La discussion est fermée après le temps de l’au revoir.'], lien: '/tableau-de-bord#activite', tag: 'dematch' }).catch(() => {});
  };
  const compteDeRef = async (ref) => {
    if (ref < REF_OUTIL) { const [a] = await read(`/rest/v1/annonces?ref=eq.${ref}&status=in.(a_verifier,publiee)&select=id,ref,prenom,genre,email,user_id`).catch(() => []); return a?.user_id ? a : null; }
    const [o] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&user_id=not.is.null&select=ref,user_id,genre`).catch(() => []);
    if (!o) return null;
    const u = await compteDe(o.user_id);
    return u ? { ref, user_id: o.user_id, genre: o.genre, email: u.email, prenom: u.user_metadata?.first_name || '' } : null;
  };
  // Réservé aux nouvelles propositions/actions manuelles : aucune identité
  // déduite d'un email, aucun succès si Auth est momentanément indisponible.
  const compteReelParRef = async (ref) => {
    if (!(Number.isSafeInteger(ref) && ref > 0)) return null;
    const [profil] = await read(ref < REF_OUTIL
      ? `/rest/v1/annonces?ref=eq.${ref}&status=in.(a_verifier,publiee)&select=ref,user_id,prenom,genre,status`
      : `/rest/v1/profils_outil?ref=eq.${ref}&retire_at=is.null&effacement_at=is.null&select=ref,user_id,outil_id,genre,retire_at,effacement_at`);
    if (!profil || profil.ref !== ref) return null;
    let ids = [profil.user_id].filter(Boolean);
    if (ref >= REF_OUTIL) {
      const filtres = [`fiche_ref.eq.${ref}`, ...(profil.outil_id ? [`outil_id.eq.${JSON.stringify(profil.outil_id)}`] : [])];
      const liees = await read(`/rest/v1/annonces?or=${encodeURIComponent(`(${filtres.join(',')})`)}&user_id=not.is.null&status=in.(a_verifier,publiee)&select=ref,user_id,fiche_ref,outil_id,status`);
      if (!Array.isArray(liees)) throw new Error('lecture_comptes_indisponible');
      ids.push(...liees.filter(a => a.user_id && ['a_verifier', 'publiee'].includes(a.status) && (a.fiche_ref === ref || profil.outil_id && a.outil_id === profil.outil_id)).map(a => a.user_id));
    }
    const comptes = (await Promise.all([...new Set(ids)].map(id => lireCompteAuthReel(id, { call })))).filter(Boolean);
    if (comptes.length !== 1) return null;
    const u = comptes[0];
    return { ...profil, user_id: u.id, email: u.email || null, prenom: profil.prenom || u.user_metadata?.first_name || '' };
  };
  const comptesReelsPaire = async (a, b) => {
    try {
      const comptes = await Promise.all([compteReelParRef(a), compteReelParRef(b)]);
      return comptes.every(Boolean) ? { comptes } : { erreur: json({ error: 'pas_de_compte', message: 'Chaque profil doit être lié à un compte existant pour cette action.' }, 409) };
    } catch { return { erreur: json({ error: 'temporary_failure', motif: 'lecture_comptes_indisponible' }, 503) }; }
  };
  // ----- Match en direct : proposition depuis le live, consentement des personnes en match -----
  const TEXTE_LIVE = 'Pendant son live, Lamia a trouvé un profil qui pourrait te correspondre. Découvre sa fiche (anonyme) dans ton espace et dis ce que tu en penses.';
  // Un compte sans profil (inscrit mais jamais allé au bout) : Lamia crée son profil à sa place depuis le tableau de bord,
  // avec le formulaire complet facultatif, ou le complète ensuite (« Compléter pour le matching »).
  if (action === 'annonce_admin_creer_pour_compte') {
    if (!admin || !isAdmin(user)) return json({ error: 'forbidden' }, 403);
    const id = UUID.test(String(b.user_id)) ? b.user_id.toLowerCase() : null;
    if (!id) return json({ error: 'bad_request' }, 400);
    let u, deja, mp;
    const retrouver = async () => {
      const rows = await read(`/rest/v1/annonces?user_id=eq.${id}&select=id,ref,user_id,status&order=submitted_at.desc&limit=1`);
      if (!Array.isArray(rows) || rows.some((a) => a.user_id !== id || !a.ref)) throw new Error('lecture_profils_indisponible');
      return rows[0] || null;
    };
    try { u = await lireCompteAuthReel(id, { call }); }
    catch { return json({ error: 'temporary_failure' }, 503); }
    if (!u?.email) return json({ error: 'not_found' }, 404);
    const mail = String(u.email).toLowerCase();
    try { deja = await retrouver(); }
    catch { return json({ error: 'temporary_failure' }, 503); }
    if (deja) return json({ ok: true, ref: deja.ref, deja: true });
    try {
      const rows = await read(`/rest/v1/member_profiles?user_id=eq.${id}&select=real_first_name,display_name,gender,birth_date,city,country`);
      if (!Array.isArray(rows)) throw new Error('lecture_profil_indisponible');
      [mp] = rows;
    } catch { return json({ error: 'temporary_failure' }, 503); }
    const prenom = clean(mp?.real_first_name || mp?.display_name || u.user_metadata?.first_name, 60);
    const genre = ['femme', 'homme'].includes(mp?.gender) ? mp.gender : null;
    const birth = /^\d{4}-\d{2}-\d{2}$/.test(String(mp?.birth_date || '')) ? mp.birth_date : null;
    const manques = [!prenom && 'prénom', !genre && 'genre', !birth && 'date de naissance'].filter(Boolean);
    if (manques.length) return json({ error: 'infos_compte', manques }, 400);
    const age = ageAu(birth, now());
    if (age === null || age < 18 || age > 99) return json({ error: 'invalid_birth_date' }, 400);
    if (b.identite_preparee !== undefined) {
      const preparee = b.identite_preparee;
      if (!preparee || typeof preparee !== 'object' || Array.isArray(preparee) || !['femme', 'homme'].includes(preparee.genre)) return json({ error: 'identite_preparee_invalide' }, 400);
      const agePrepare = typeof preparee.age === 'number' ? preparee.age : typeof preparee.age === 'string' && /^\d+$/.test(preparee.age.trim()) ? Number(preparee.age) : NaN;
      if (!Number.isInteger(agePrepare) || agePrepare < 18 || agePrepare > 99) return json({ error: 'identite_preparee_invalide' }, 400);
      const champs = [preparee.genre !== genre && 'genre', agePrepare !== age && 'age'].filter(Boolean);
      if (champs.length) return json({ error: 'identite_compte_differente', champs }, 409);
    }
    const p = b.profil;
    if (p !== undefined && (!p || typeof p !== 'object' || Array.isArray(p) || (p.matching != null && (typeof p.matching !== 'object' || Array.isArray(p.matching))))) return json({ error: 'bad_request' }, 400);
    let contenu = {};
    if (p !== undefined) {
      const pays = clean(p.pays, 60), profil = typeof p.profil === 'string' ? sansContact(clean(p.profil, 1500)) : '', recherche = typeof p.recherche === 'string' ? sansContact(clean(p.recherche, 1500)) : '';
      if (!O.pays.includes(pays) || !profil || !recherche) return json({ error: 'annonce_incomplete' }, 400);
      const ageRecherche = (v) => v == null || v === '' ? null : ['string', 'number'].includes(typeof v) && Number.isInteger(Number(v)) && Number(v) >= 18 && Number(v) <= 99 ? Number(v) : NaN;
      const age_min = ageRecherche(p.age_min), age_max = ageRecherche(p.age_max);
      if (Number.isNaN(age_min) || Number.isNaN(age_max) || (age_min !== null && age_max !== null && age_min > age_max)) return json({ error: 'ages_recherches' }, 400);
      const m = { ...(p.matching || {}) }, rempli = (v) => v != null && v !== '' && (!Array.isArray(v) || v.length > 0);
      const champs = { profession: p.metier || p.profession, villageOrigine: p.village, situation: p.situation, enfants: p.enfants, origineTags: p.origine, caracteristiques: p.caracteristiques, religion: p.religion, pratique: p.pratique, zoneGeo: p.secteur, religionRecherche: p.religion_recherche, pratiqueRecherche: p.pratique_recherche, contactReseau: p.lien_reseau };
      for (const [k, valeur] of Object.entries(champs)) if (!rempli(m[k]) && valeur !== undefined) m[k] = valeur;
      const categorieEtudes = O.etudeCategorie.includes(p.etudes) ? p.etudes : Object.keys(O.etudeDetail).find((cat) => O.etudeDetail[cat].includes(p.etudes));
      if (!rempli(m.niveauEtudeCategorie) && categorieEtudes) m.niveauEtudeCategorie = categorieEtudes;
      if (!rempli(m.niveauEtudeDetail) && categorieEtudes === m.niveauEtudeCategorie && O.etudeDetail[categorieEtudes]?.includes(p.etudes)) m.niveauEtudeDetail = p.etudes;
      const matching = choixPropres(m);
      contenu = { pays, ville: clean(p.ville, 80), profil, recherche, age_min, age_max, matching, situation: matching.situation || null };
    }
    // Un identifiant stable par compte utilise la clé primaire existante : deux créations admin
    // simultanées ou une réponse perdue ne peuvent insérer deux dossiers ni écraser un ancien.
    const h = createHash('sha256').update(`tayri:creation-admin-compte:v1:${id}`).digest('hex');
    const annonceId = `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
    const pays = O.pays.includes(mp?.country) ? mp.country : '';
    let a;
    try { a = await insert('annonces', { id: annonceId, prenom, genre, birth_date: birth, ville: clean(mp?.city, 80) || '', pays, email: mail, user_id: id, matching: {}, profil: '', recherche: '', ...contenu, status: 'a_verifier', visible_anonyme: false, anonyme_ok: false, identite_verifiee_at: null, photo_partage: false, submitted_at: now().toISOString() }); }
    catch {
      try { deja = await retrouver(); }
      catch { return json({ error: 'temporary_failure' }, 503); }
      if (deja) return json({ ok: true, ref: deja.ref, deja: true });
      return json({ error: 'enregistrement' }, 500);
    }
    if (!a?.ref) return json({ error: 'enregistrement' }, 500);
    await journaliser({ titre: `Profil n° ${a.ref} créé par Lamia pour ${prenom}`, lignes: ['Créé depuis le tableau de bord pour un compte sans profil. À compléter puis valider.'], lien: `/tableau-de-bord#profil-${a.ref}`, tag: 'annonce' }).catch(() => {});
    return json({ ok: true, ref: a.ref });
  }
  // Lamia complète elle-même les infos de matching d'un profil (annonce du site ou fiche de l'outil), à la place de la personne.
  if (action === 'annonce_admin_completer') {
    if (!admin || !isAdmin(user)) return json({ error: 'forbidden' }, 403);
    const ref = Number(b.ref), m = b.matching && typeof b.matching === 'object' ? b.matching : {};
    if (!Number.isSafeInteger(ref) || ref < 1) return json({ error: 'bad_request' }, 400);
    const pays = clean(b.pays, 60), ville = clean(b.ville, 80);
    if (pays && !O.pays.includes(pays)) return json({ error: 'missing_lieu' }, 400);
    const entier = (v) => { const n = Number.parseInt(v, 10); return n >= 18 && n <= 99 ? n : null; };
    const amin = entier(b.age_min), amax = entier(b.age_max);
    if (amin && amax && amin > amax) return json({ error: 'ages_recherches' }, 400);
    if (ref < REF_OUTIL) {
      const [a] = await read(`/rest/v1/annonces?ref=eq.${ref}&select=*`).catch(() => []);
      if (!a) return json({ error: 'not_found' }, 404);
      const matching = { ...(a.matching || {}), ...choixPropres({ ...(a.matching || {}), ...m }) };
      // Lien réseau ajouté par Lamia depuis la fiche (« Lien manquant », 1er déc. 2026).
      if ('lien_reseau' in b) { const l = String(b.lien_reseau ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200); if (l) matching.contactReseau = l; else delete matching.contactReseau; }
      let naissance = null;
      if (b.birth_date) {
        const age = /^\d{4}-\d{2}-\d{2}$/.test(String(b.birth_date)) ? ageAu(b.birth_date, now()) : null;
        if (age === null || age < 18 || age > 99) return json({ error: 'invalid_birth_date' }, 400);
        naissance = b.birth_date;
      }
      const ecriture = await patch('annonces', `id=eq.${a.id}&${filtreMatching(a.matching)}`, { matching, situation: matching.situation || a.situation, ville: ville || a.ville, pays: pays || a.pays, age_min: amin ?? a.age_min, age_max: amax ?? a.age_max, ...(naissance ? { birth_date: naissance } : {}), modifiee_at: now().toISOString() });
      if (ecriture?.ok === false) return json({ error: 'temporary_failure' }, 503);
      const [verification] = await read(`/rest/v1/annonces?id=eq.${a.id}&select=matching`).catch(() => []);
      if (!verification || !isDeepStrictEqual(verification.matching, matching)) return json({ error: 'preference_concurrente' }, 409);
      const [maj] = await read(`/rest/v1/annonces?id=eq.${a.id}&select=*`).catch(() => []);
      if (maj && a.user_id && !maj.fiche_ref) await fichesSuiventProfil(a.user_id, maj).catch(() => {});
      await journaliser({ titre: `Profil n° ${ref} complété par Lamia`, lignes: ['Infos de matching ajoutées depuis le tableau de bord.'], lien: `/tableau-de-bord#profil-${ref}`, tag: 'annonce' }).catch(() => {});
      return json({ ok: true, ref });
    }
    // Fiche de l'outil : seules les colonnes existantes sont renseignées.
    const [f] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&select=ref,matching`).catch(() => []);
    if (!f) return json({ error: 'not_found' }, 404);
    const p = choixPropres(m);
    // Tout ce qui n'a pas de colonne va dans « matching » (privé), fusionné avec l'existant.
    const COLONNES = new Set(['situation', 'enfants', 'profession', 'religion', 'pratique', 'religionRecherche', 'pratiqueRecherche', 'zoneGeo', 'villageOrigine', 'origineTags', 'caracteristiques']);
    const autres = Object.fromEntries(Object.keys(m).filter((k) => !COLONNES.has(k) && k in p).map((k) => [k, p[k]]));
    const maj = { updated_at: now().toISOString() };
    const prend = (k, col, v = p[k]) => { if (k in m) maj[col] = v; };
    prend('situation', 'situation'); prend('enfants', 'enfants'); prend('profession', 'metier', clean(m.profession, 80)); prend('religion', 'religion'); prend('pratique', 'pratique');
    prend('religionRecherche', 'religion_recherche'); prend('pratiqueRecherche', 'pratique_recherche'); prend('zoneGeo', 'secteur'); prend('villageOrigine', 'village');
    prend('origineTags', 'origine'); prend('caracteristiques', 'caracteristiques');
    if (pays) maj.pays = pays; if (ville) maj.ville = ville; if (amin) maj.age_min = amin; if (amax) maj.age_max = amax;
    const age = entier(b.age); if (age) maj.age = age;
    for (const k of Object.keys(maj)) if (maj[k] === '' || maj[k] === null) delete maj[k];
    if (Object.keys(autres).length) maj.matching = { ...(f.matching || {}), ...autres };
    const txt = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
    if ('pseudo' in b) maj.pseudo = txt(b.pseudo, 40) || null;
    if ('lien_reseau' in b) maj.lien_reseau = txt(b.lien_reseau, 200) || null;
    if ('prenom' in b) maj.prenom = txt(b.prenom, 60) || null;
    await patch('profils_outil', `ref=eq.${ref}`, maj);
    await journaliser({ titre: `Fiche n° ${ref} complétée par Lamia`, lignes: ['Infos de matching ajoutées depuis le tableau de bord.'], lien: `/tableau-de-bord#profil-${ref}`, tag: 'annonce' }).catch(() => {});
    return json({ ok: true, ref });
  }
  // « Enlever ce match » : Lamia juge la paire impossible. Mémorisée dans platform_settings, annulable.
  if (action === 'match_direct_ecarter') {
    if (!admin || !isAdmin(user)) return json({ error: 'forbidden' }, 403);
    const x = Number(b.pour), y = Number(b.cible);
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 1 || y < 1 || x === y) return json({ error: 'bad_request' }, 400);
    const [reg] = await read('/rest/v1/platform_settings?key=eq.match_direct_ecartes&select=value').catch(() => []);
    const cle = `${Math.min(x, y)}-${Math.max(x, y)}`;
    const paires = new Set((reg?.value?.paires || []).map(String));
    if (b.annuler === true) paires.delete(cle); else paires.add(cle);
    await call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: 'match_direct_ecartes', value: { paires: [...paires] }, updated_at: now().toISOString() }) });
    return json({ ok: true, ecarte: b.annuler !== true });
  }
  if (action === 'match_direct_proposer') {
    if (!admin || !isAdmin(user)) return json({ error: 'forbidden' }, 403);
    const pour = Number(b.pour), cible = Number(b.cible);
    if (!Number.isSafeInteger(pour) || !Number.isSafeInteger(cible) || pour < 1 || cible < 1 || pour === cible) return json({ error: 'bad_request' }, 400);
    if (pour < REF_OUTIL) {
      const [p] = await read(`/rest/v1/annonces?ref=eq.${pour}&select=en_match,match_live_ok`).catch(() => []);
      if (p?.en_match && p.match_live_ok === false) return json({ error: 'refuse_match_live', message: 'Cette personne a dit non au match en live tant qu’elle est en match.' }, 409);
    }
    const paire = await comptesReelsPaire(pour, cible); if (paire.erreur) return paire.erreur;
    const [membre] = paire.comptes;
    const [deja] = await read(`/rest/v1/propositions?pour_ref=eq.${pour}&cible_ref=eq.${cible}&select=id,reponse`).catch(() => []);
    if (deja?.reponse) return json({ error: 'deja_repondu', message: 'Cette personne a déjà répondu à une proposition pour ce profil.' }, 409);
    if (deja) await patch('propositions', `id=eq.${deja.id}`, { live: true, message: clean(b.message, 300) || null });
    else if (!(await insert('propositions', { pour_ref: pour, cible_ref: cible, live: true, potentiel: Number.isFinite(Number(b.score)) ? Math.round(Number(b.score)) : null, message: clean(b.message, 300) || null }).catch(() => null))) return json({ error: 'temporary_failure' }, 502);
    await prevenirMembre(membre, { titre: '{A}, Lamia te propose un profil en direct', texte: TEXTE_LIVE, bouton: 'Voir le profil proposé', lien: '/mon-espace/#propositions' });
    await journaliser({ titre: `Compatibilité envoyée en live · n° ${pour} → n° ${cible}`, lignes: ['Envoyée depuis « Match en direct ». La personne voit la fiche anonyme et répond : oui, non, ou « laisse-moi le temps de dématcher ».'], lien: '/tableau-de-bord#match-direct', categorie: 'reciproque' }, { call, read }).catch(() => {});
    return json({ ok: true, pour, cible });
  }
  // Lamia demande à ses personnes en match si elles veulent être prévenues d'un match en live. Aperçu d'abord, envoi seulement avec confirmer: true.
  if (action === 'match_direct_demander') {
    if (!admin || !isAdmin(user)) return json({ error: 'forbidden' }, 403);
    const cibles = await read('/rest/v1/annonces?status=eq.publiee&en_match=eq.true&match_live_ok=is.null&match_live_demande_at=is.null&user_id=not.is.null&select=id,ref,prenom,genre,email,user_id&limit=200').catch(() => []);
    if (b.confirmer !== true) return json({ ok: true, apercu: true, personnes: cibles.length, exemples: cibles.slice(0, 5).map((c) => ({ ref: c.ref, prenom: c.prenom })) });
    let envoyes = 0;
    for (const c of cibles) {
      await prevenirMembre({ user_id: c.user_id, email: c.email, prenom: c.prenom, genre: c.genre }, { titre: '{A}, une nouveauté : le match en direct', texte: 'Lamia peut maintenant te proposer un match pendant son live. Veux-tu être prévenu(e) si tu es compatible avec quelqu’un ? Réponds dans ton espace : oui ou non. Tu peux changer d’avis quand tu veux.', bouton: 'Répondre', lien: '/mon-espace/#match-live' }).catch(() => {});
      await patch('annonces', `id=eq.${c.id}`, { match_live_demande_at: now().toISOString() }).catch(() => {});
      envoyes += 1;
    }
    await journaliser({ titre: `Question « match en direct » envoyée à ${envoyes} personne${envoyes > 1 ? 's' : ''}`, lignes: ['Elles répondent oui ou non dans leur espace. Un non les écarte de « Match en direct » tant qu’elles sont en match.'], lien: '/tableau-de-bord#match-direct', categorie: 'reciproque' }, { call, read }).catch(() => {});
    return json({ ok: true, envoyes });
  }
  // Côté membre : la question et sa réponse.
  if (action === 'annonce_match_live_etat') {
    if (!user) return json({ error: 'login_required' }, 401);
    const a = await monProfil();
    return json({ ok: true, demande: Boolean(a && a.match_live_demande_at), choix: a?.match_live_ok ?? null, en_match: Boolean(a?.en_match) });
  }
  if (action === 'annonce_match_live_choix') {
    if (!user) return json({ error: 'login_required' }, 401);
    if (!['oui', 'non'].includes(b.choix)) return json({ error: 'bad_request' }, 400);
    const a = await monProfil();
    if (!a) return json({ error: 'not_found' }, 404);
    await patch('annonces', `id=eq.${a.id}`, { match_live_ok: b.choix === 'oui', match_live_reponse_at: now().toISOString() });
    return json({ ok: true, choix: b.choix === 'oui' });
  }
  if (action === 'outil_recommander') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    const r = await poserRecommandation(await refDepuisOutil(b.id), b.oui);
    return r ? json({ ok: true, ...r }) : json({ error: 'profil_absent_du_site' }, 404);
  }
  if (action === 'outil_proposer') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    const pour = await refDepuisOutil(b.membre), cible = await refDepuisOutil(b.cible);
    if (!pour || !cible) return json({ error: 'profil_absent_du_site' }, 404);
    if (pour === cible) return json({ error: 'bad_request' }, 400);
    const paire = await comptesReelsPaire(pour, cible); if (paire.erreur) return paire.erreur;
    const [membre] = paire.comptes;
    const r = await call('/rest/v1/propositions?on_conflict=pour_ref,cible_ref', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({ pour_ref: pour, cible_ref: cible, potentiel: Number.isFinite(Number(b.potentiel)) ? Math.round(Number(b.potentiel)) : null, message: clean(b.message, 300) || null }) });
    if (!r.ok) return json({ error: 'temporary_failure' }, 502);
    await prevenirMembre(membre, { titre: `{A}, TAYRI te propose un profil`, texte: 'Un profil pourrait te correspondre. Découvre sa fiche (anonyme) dans ton espace et dis si elle t’intéresse.', bouton: 'Voir le profil proposé', lien: '/mon-espace/#propositions' });
    return json({ ok: true, pour, cible });
  }
  // Les profils qui paient, pour la page « Abonnés » de l'outil.
  if (action === 'outil_abonnes') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    const abos = await read('/rest/v1/abonnements?statut=in.(actif,impaye)&select=email,nom,formule,periode,statut,fin_periode,resiliation_prevue,created_at&order=created_at.asc&limit=500');
    const lancement = formuleAbo('prestige').lancement;
    const prises = (await read(`/rest/v1/abonnements?formule=eq.prestige&statut=neq.en_attente&select=id&limit=${lancement.places + 1}`).catch(() => [])).length;
    const parMail = new Map();
    if (abos.length) {
      for (const a of await read('/rest/v1/annonces?status=in.(a_verifier,publiee)&select=ref,email,outil_id&limit=5000').catch(() => [])) if (a.email) parMail.set(String(a.email).toLowerCase(), a.outil_id || `site-annonce-${a.ref}`);
      // Seulement s'il reste des abonnés sans fiche : retrouver le mail d'un compte demande un appel par compte.
      if (abos.some((a) => !parMail.has(String(a.email).toLowerCase()))) {
        const fiches = await read('/rest/v1/profils_outil?user_id=not.is.null&select=outil_id,user_id&limit=2000').catch(() => []);
        const comptes = await Promise.all(fiches.map((f) => compteDe(f.user_id).catch(() => null)));
        fiches.forEach((f, i) => { const m = comptes[i]?.email?.toLowerCase(); if (m && !parMail.has(m)) parMail.set(m, f.outil_id); });
      }
    }
    return json({ ok: true, places: Math.max(0, lancement.places - prises), abonnes: abos.map((a) => ({ email: a.email, nom: a.nom, formule: a.formule, periode: a.periode, statut: a.statut, fin_periode: a.fin_periode, resiliation_prevue: a.resiliation_prevue, depuis: a.created_at, id_outil: parMail.get(String(a.email).toLowerCase()) || null })) });
  }
  // Deux fiches de l'outil fusionnées : la fiche retirée disparaît du site, ses demandes et son compte passent sur la fiche gardée.
  if (action === 'outil_fusion') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    const garde = clean(b.garde, 80), retire = clean(b.retire, 80);
    if (!garde || !retire || garde === retire) return json({ error: 'bad_request' }, 400);
    // Les annonces reliées suivent la fiche gardée : sans ça, « Récupérer » ferait revenir le doublon dans l'outil.
    const refAnnonce = /^site-annonce-(\d+)$/.exec(retire)?.[1];
    if (refAnnonce && !garde.startsWith('site-annonce-')) await patch('annonces', `ref=eq.${refAnnonce}`, { outil_id: garde }).catch(() => {});
    else if (!refAnnonce && !garde.startsWith('site-annonce-')) await patch('annonces', `outil_id=eq.${encodeURIComponent(retire)}`, { outil_id: garde }).catch(() => {});
    const [fr] = await read(`/rest/v1/profils_outil?outil_id=eq.${encodeURIComponent(retire)}&select=ref,user_id`).catch(() => []);
    if (!fr) return json({ ok: true, demandes: 0 }); // une annonce du site ou une fiche jamais publiée : rien à faire
    const [fg] = await read(`/rest/v1/profils_outil?outil_id=eq.${encodeURIComponent(garde)}&select=ref,user_id`).catch(() => []);
    let demandes = 0;
    if (fg) {
      for (const i of await read(`/rest/v1/annonce_interets?cible_ref=eq.${fr.ref}&select=id`).catch(() => [])) { const r = await patch('annonce_interets', `id=eq.${i.id}`, { cible_ref: fg.ref }).catch(() => null); if (r?.ok) demandes += 1; }
      for (const p of await read(`/rest/v1/propositions?or=(pour_ref.eq.${fr.ref},cible_ref.eq.${fr.ref})&select=id,pour_ref,cible_ref`).catch(() => [])) await patch('propositions', `id=eq.${p.id}`, p.pour_ref === fr.ref ? { pour_ref: fg.ref } : { cible_ref: fg.ref }).catch(() => {});
      if (fr.user_id && !fg.user_id) await patch('profils_outil', `ref=eq.${fg.ref}`, { user_id: fr.user_id }).catch(() => {});
    }
    await patch('profils_outil', `ref=eq.${fr.ref}`, { visible: false, ...(fg && fr.user_id && !fg.user_id ? { user_id: null } : {}) });
    await journaliser({ titre: `Fiches fusionnées · n° ${fr.ref}${fg ? ` → n° ${fg.ref}` : ''}`, lignes: [`La fiche n° ${fr.ref} n’apparaît plus sur le site.`], lien: '/tableau-de-bord#activite', categorie: 'profil' }, { call, read }).catch(() => {});
    return json({ ok: true, demandes });
  }
  if (action === 'outil_fusion_annuler') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    const retire = clean(b.retire, 80);
    if (!retire) return json({ error: 'bad_request' }, 400);
    const refAnnonce = /^site-annonce-(\d+)$/.exec(retire)?.[1];
    if (refAnnonce) await patch('annonces', `ref=eq.${refAnnonce}`, { outil_id: null }).catch(() => {});
    else await patch('profils_outil', `outil_id=eq.${encodeURIComponent(retire)}&retire_at=is.null`, { visible: true });
    return json({ ok: true });
  }
  if (action === 'outil_comptes') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    const site = await read('/rest/v1/annonces?status=in.(a_verifier,publiee)&test=eq.false&select=ref').catch(() => []);
    const fiches = await read('/rest/v1/profils_outil?user_id=not.is.null&select=outil_id').catch(() => []);
    return json({ ok: true, membres: [...site.map((x) => `site-annonce-${x.ref}`), ...fiches.map((f) => f.outil_id)] });
  }
  if (action === 'outil_scores') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    const lignes = (Array.isArray(b.scores) ? b.scores : []).slice(0, 8000);
    const tous = await read('/rest/v1/profils_outil?select=ref,outil_id').catch(() => []);
    const parId = new Map(tous.map((x) => [x.outil_id, x.ref]));
    const ref = (id) => { const v = String(id || ''), m = v.match(/^site-annonce-(\d+)$/); return m ? Number(m[1]) : parId.get(v) || null; };
    const t = now().toISOString(), vus = new Set();
    const rows = [];
    for (const l of lignes) { const a2 = ref(l.a), b2 = ref(l.b), sc = Math.round(Number(l.s)); if (!a2 || !b2 || a2 === b2 || !(sc >= 0 && sc <= 100)) continue; const k = `${a2}-${b2}`; if (vus.has(k)) continue; vus.add(k); rows.push({ a_ref: a2, b_ref: b2, score: sc, niveau: clean(l.t, 60) || null, bloque: l.bl === true ? true : l.bl === false ? false : null, blocages: Array.isArray(l.bx) && l.bx.length ? l.bx.slice(0, 8).map((x) => clean(x, 160)) : null, updated_at: t }); }
    for (let i = 0; i < rows.length; i += 1000) await call('/rest/v1/scores_outil?on_conflict=a_ref,b_ref', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows.slice(i, i + 1000)) });
    return json({ ok: true, enregistres: rows.length });
  }
  // Depuis l'outil : « Lancer les matchs en masse » (et à chaque récupération, les mises en relation automatiques).
  if (action === 'outil_pilote') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    const reglages = { parPersonne: Number(b.parPersonne) || undefined, scoreMin: Number.isFinite(Number(b.scoreMin)) ? Number(b.scoreMin) : undefined };
    return json({ ok: true, ...(await piloteAuto({ proposer: b.proposer === true, reglages })) });
  }
  if (action === 'outil_propositions') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    return json({ ok: true, propositions: await read('/rest/v1/propositions?select=pour_ref,cible_ref,reponse,created_at,repondu_at&order=created_at.desc&limit=300').catch(() => []) });
  }
  if (action === 'outil_valider') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    const ref = Number.parseInt(b.ref, 10);
    if (!(ref > 0)) return json({ error: 'bad_request' }, 400);
    const [a] = await read(`/rest/v1/annonces?ref=eq.${ref}&select=*`);
    if (!a) return json({ error: 'not_found' }, 404);
    if (a.status !== 'a_verifier') return json({ ok: true, status: a.status });
    const files = await read(`/rest/v1/annonce_files?annonce_id=eq.${a.id}&select=id,kind,storage_path`);
    if (!a.test && !mediasSuffisants(files)) return json({ error: 'photos_manquantes', message: 'Il manque ses 2 photos : vérifie-les à leur arrivée, puis valide le profil.' }, 409);
    await validerProfil(a, files, clean(b.note, 600) || null, { identiteVerifiee: b.identite_verifiee === true });
    return json({ ok: true, status: 'publiee' });
  }
  // Les pseudos des fiches de l'outil, pour que Lamia puisse leur écrire depuis son téléphone (son accord du 5 novembre 2026).
  if (action === 'outil_contacts') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    const fiches = await read('/rest/v1/profils_outil?select=ref,outil_id,retire_at,effacement_at&limit=8000').catch(() => []);
    const refDe = new Map(fiches.filter((f) => !f.retire_at && !f.effacement_at).map((f) => [f.outil_id, f.ref]));
    // Fiche retirée ou effacée : son pseudo quitte le site aussi.
    const parties = fiches.filter((f) => f.retire_at || f.effacement_at).map((f) => f.ref);
    if (parties.length) await call(`/rest/v1/contacts_lamia?ref=in.(${parties.join(',')})`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }).catch(() => {});
    const rows = [];
    for (const x of (Array.isArray(b.contacts) ? b.contacts : []).slice(0, 8000)) {
      const n = normLien(clean(x?.lien, 200)), ref = refDe.get(clean(x?.outil_id, 80));
      if (!n || !ref) continue;
      const i = n.indexOf(':');
      rows.push({ ref, reseau: n.slice(0, i), pseudo: n.slice(i + 1), updated_at: now().toISOString() });
    }
    const uniques = [...new Map(rows.map((r) => [r.ref, r])).values()];
    for (let i = 0; i < uniques.length; i += 500) await call('/rest/v1/contacts_lamia?on_conflict=ref', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(uniques.slice(i, i + 500)) });
    return json({ ok: true, n: uniques.length });
  }
  // Empreintes des pseudos TikTok des fiches de l'outil, pour retrouver un profil créé en live.
  if (action === 'outil_tiktok') {
    if (!(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    const rows = (Array.isArray(b.empreintes) ? b.empreintes : []).slice(0, 8000)
      .map((x) => ({ h: clean(x?.h, 64), outil_id: clean(x?.outil_id, 80), updated_at: now().toISOString() }))
      .filter((x) => /^[0-9a-f]{64}$/.test(x.h) && x.outil_id);
    // Deux fiches avec le même lien (des doublons) donnent la même empreinte : envoyées ensemble, tout le lot était refusé (erreur 21000).
    const uniques = [...new Map([...rows].reverse().map((r) => [r.h, r])).values()].reverse();
    await call('/rest/v1/outil_tiktok?h=neq.x', { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    for (let i = 0; i < uniques.length; i += 500) await call('/rest/v1/outil_tiktok?on_conflict=h', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(uniques.slice(i, i + 500)) });
    return json({ ok: true, n: rows.length });
  }

  // Efface tout ce qui appartient à un compte (profil, photos, demandes, discussions, notifications), puis le compte.
  // Les commandes et factures restent (obligation légale de conservation), sans lien avec un compte.
  const effacerCompte = async (u) => {
    const t = now().toISOString();
    const mail = String(u.email || '').toLowerCase();
    const mes = (await read(`/rest/v1/annonces?user_id=eq.${u.id}&select=id,ref,user_id`)).filter(a => a.user_id === u.id);
    for (const a of mes) {
      const files = await read(`/rest/v1/annonce_files?annonce_id=eq.${a.id}&select=id,storage_path`).catch(() => []);
      await effacer(files).catch(() => {});
      await finirMatch(a).catch(() => {});
      await call(`/rest/v1/annonce_interets?demandeur_id=eq.${a.id}`, { method: 'DELETE' }).catch(() => {});
      await patch('annonce_interets', `cible_ref=eq.${a.ref}&statut=in.(a_traiter,en_reserve)`, { statut: 'pas_compatible', updated_at: t }).catch(() => {});
      await patch('annonces', `id=eq.${a.id}`, { status: 'retiree', visible_anonyme: false, en_match: false, email: `supprime-${a.ref}@annonce.invalid`, phone: null, user_id: null, prenom: 'Compte supprimé', ville: '', profil: 'Compte supprimé par son autrice ou son auteur.', recherche: 'Compte supprimé par son autrice ou son auteur.', matching: {}, note_lamia: null, ip_hash: null, lien_h: null });
    }
    const fiches = await read(`/rest/v1/profils_outil?user_id=eq.${u.id}&select=ref`).catch(() => []);
    if (fiches.length) await patch('profils_outil', `user_id=eq.${u.id}`, { retire_at: t, effacement_at: t, visible: false, user_id: null });
    await patch('discussions', `or=(a_user.eq.${u.id},b_user.eq.${u.id})&close_raison=is.null`, { ferme_at: t, close_raison: 'compte_supprime' }).catch(() => {});
    await call(`/rest/v1/discussion_messages?auteur=eq.${u.id}`, { method: 'DELETE' }).catch(() => {});
    await patch('coaching_creneaux', `user_id=eq.${u.id}`, { user_id: null, email: null, prenom: null, reserve_at: null, rappel_at: null }).catch(() => {});
    await call(`/rest/v1/push_subscriptions?user_id=eq.${u.id}`, { method: 'DELETE' }).catch(() => {});
    await call(`/rest/v1/formules_offertes?email=eq.${encodeURIComponent(mail)}`, { method: 'DELETE' }).catch(() => {});
    await call(`/rest/v1/beta_testeurs?compte_email=eq.${encodeURIComponent(mail)}`, { method: 'DELETE' }).catch(() => {});
    await call(`/rest/v1/moderateur_invitations?email=eq.${encodeURIComponent(mail)}`, { method: 'DELETE' }).catch(() => {});
    // Tout le reste de ses traces (Lamia, 10 déc. 2026) : conversation avec Lamia (messages, photos, vocaux),
    // notifications, relances, cœurs passés, parrainages, espace couple, propositions, numéro et prénom dans les discussions.
    if (mail) {
      const propres = await read(`/rest/v1/confidence_threads?owner_user_id=eq.${u.id}&select=id,owner_user_id`);
      const anciens = await read(`/rest/v1/confidence_threads?email=eq.${encodeURIComponent(mail)}&owner_user_id=is.null&select=id,owner_user_id`);
      const fils = [...new Map([...propres.filter(f => f.owner_user_id === u.id), ...anciens.filter(f => f.owner_user_id == null)].map(f => [f.id, f])).values()];
      for (const f of fils) {
        const fic = await read(`/rest/v1/confidence_files?thread_id=eq.${f.id}&select=storage_path`).catch(() => []);
        if (fic.length) await call('/storage/v1/object/confidences', { method: 'DELETE', body: JSON.stringify({ prefixes: fic.map((x) => x.storage_path) }) }).catch(() => {});
        await call(`/rest/v1/confidence_files?thread_id=eq.${f.id}`, { method: 'DELETE' }).catch(() => {});
        await call(`/rest/v1/confidence_messages?thread_id=eq.${f.id}`, { method: 'DELETE' }).catch(() => {});
        await call(`/rest/v1/confidence_threads?id=eq.${f.id}`, { method: 'DELETE' }).catch(() => {});
      }
      await call(`/rest/v1/alertes_membres?email=eq.${encodeURIComponent(mail)}`, { method: 'DELETE' }).catch(() => {});
    }
    const questionnaires = await call(`/rest/v1/confidence_questionnaires?owner_user_id=eq.${u.id}`, { method: 'DELETE' });
    if (!questionnaires?.ok) throw new Error('effacement_questionnaires_indisponible');
    await call(`/rest/v1/alertes_membres?user_id=eq.${u.id}`, { method: 'DELETE' }).catch(() => {});
    await call(`/rest/v1/relances_compte?user_id=eq.${u.id}`, { method: 'DELETE' }).catch(() => {});
    await call(`/rest/v1/parrainages?or=(filleul_user_id.eq.${u.id},parrain_user_id.eq.${u.id})`, { method: 'DELETE' }).catch(() => {});
    await call(`/rest/v1/couple_membres?user_id=eq.${u.id}`, { method: 'DELETE' }).catch(() => {});
    for (const c of ['a', 'b']) await patch('discussions', `${c}_user=eq.${u.id}`, { [`${c}_numero`]: null, [`${c}_prenom`]: null }).catch(() => {});
    for (const a of mes) {
      await call(`/rest/v1/annonce_passes?demandeur_id=eq.${a.id}`, { method: 'DELETE' }).catch(() => {});
      if (a.ref) await call(`/rest/v1/propositions?or=(pour_ref.eq.${a.ref},cible_ref.eq.${a.ref})`, { method: 'DELETE' }).catch(() => {});
    }
    const r = await call(`/auth/v1/admin/users/${u.id}`, { method: 'DELETE' }).catch(() => null);
    return { mes, fiches, r };
  };
  // ---------------------------------------------------------------- comptes sans profil : relancer ou supprimer (Lamia)
  // Un compte sans profil ne sert à rien : Lamia lui demande de le compléter, ou le supprime. Un par un ou plusieurs à la fois.
  // Jamais touchés : son propre compte, un compte qui a un profil ou une fiche, et pour la suppression, une inscription à une soirée ou un abonnement.
  if (action === 'annonce_comptes_relancer' || action === 'annonce_comptes_supprimer') {
    if (!admin) return json({ error: 'forbidden' }, 403);
    const supprimer = action === 'annonce_comptes_supprimer';
    if (supprimer && clean(b.confirmation, 20).toUpperCase() !== 'SUPPRIMER') return json({ error: 'confirmation_requise' }, 400);
    const ids = [...new Set((Array.isArray(b.user_ids) ? b.user_ids : []).map((x) => clean(x, 36)).filter((x) => UUID.test(x)))].slice(0, 20);
    const faits = [], ignores = [];
    for (const id of ids) {
      const ru = await call(`/auth/v1/admin/users/${id}`).catch(() => null);
      const u = ru?.ok ? await ru.json().catch(() => null) : null;
      const mail = String(u?.email || '').toLowerCase();
      if (!u?.id || !mail) { ignores.push({ id, raison: 'introuvable' }); continue; }
      if (u.app_metadata?.role === 'admin') { ignores.push({ id, raison: 'admin' }); continue; }
      const [a] = await read(`/rest/v1/annonces?or=(user_id.eq.${id},email.eq.${encodeURIComponent(mail)})&status=in.(a_verifier,publiee)&test=eq.false&select=ref&limit=1`).catch(() => [{ ref: 0 }]);
      const [f] = await read(`/rest/v1/profils_outil?user_id=eq.${id}&retire_at=is.null&select=ref&limit=1`).catch(() => [{ ref: 0 }]);
      if (a || f) { ignores.push({ id, raison: 'a_un_profil' }); continue; }
      if (supprimer) {
        const [ins] = await read(`/rest/v1/event_registrations?user_id=eq.${id}&attendance_status=neq.cancelled&select=event_id&limit=1`).catch(() => [{ event_id: 0 }]);
        if (ins) { ignores.push({ id, raison: 'soiree' }); continue; }
        const { abonnement, unites } = await (formuleDe ? formuleDe(mail).then((f) => ({ abonnement: f && f !== 'decouverte' ? { formule: f, statut: 'actif' } : null, unites: {} })) : etatAbonnement(mail, { env })).catch(() => ({ abonnement: { erreur: true } }));
        if (abonnement && !abonnement.resiliation_prevue && !abonnement.offert) { ignores.push({ id, raison: 'abonnement' }); continue; }
        if (Object.values(unites || {}).some((n) => n > 0)) { ignores.push({ id, raison: 'achats' }); continue; }
        const { r } = await effacerCompte({ id, email: mail });
        await call(`/rest/v1/relances_compte?user_id=eq.${id}`, { method: 'DELETE' }).catch(() => {});
        if (r?.ok) faits.push(id); else ignores.push({ id, raison: 'echec' });
      } else {
        const prenom = clean(u.user_metadata?.first_name, 60);
        await prevenirMembre({ user_id: id, email: mail, prenom }, { titre: '{A}, reprends ton inscription TAYRI', texte: 'Ton profil est maintenant plus simple à créer : trois petites étapes, puis Lamia le vérifie. Ton brouillon récent se retrouve après connexion. Prends deux photos de toi et avance à ton rythme.', bouton: 'Reprendre mon profil', lien: '/mon-espace/?retour=%2Frencontres%2F%23confier', pied: 'Tes réponses en ligne sont gardées 7 jours. Sur un autre appareil, choisis de nouveau tes photos.' }).catch(() => {});
        await call('/rest/v1/relances_compte?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: id, email: mail, prenom: prenom || null, envoyee_at: now().toISOString() }) }).catch(() => {});
        faits.push(id);
      }
    }
    return json({ ok: true, faits, ignores });
  }

  // ---------------------------------------------------------------- espace de Lamia
  // Supprimer mon compte (RGPD, et obligatoire pour une application) : profil, photos, demandes, discussions, notifications,
  // fiche de l'outil (Lamia doit l'effacer de son outil : elle est prévenue), puis le compte lui-même.
  // Les commandes et factures restent (obligation légale de conservation), sans lien avec un compte.
  if (action === 'annonce_supprimer_compte') {
    if (!user) return json({ error: 'login_required' }, 401);
    if (clean(b.confirmation, 20).toUpperCase() !== 'SUPPRIMER') return json({ error: 'confirmation_requise' }, 400);
    if (user.app_metadata?.role === 'admin') return json({ error: 'forbidden' }, 403);
    const { abonnement } = await etatAbonnement(user.email, { env }).catch(() => ({ abonnement: null }));
    if (abonnement && !abonnement.resiliation_prevue && !abonnement.offert) return json({ error: 'abonnement_actif' }, 409);
    const { mes, fiches, r } = await effacerCompte(user);
    await alerter({ titre: `Compte supprimé${mes.length ? ` · profil n° ${mes.map((a) => a.ref).join(', ')}` : ''}`, lignes: ['La personne a supprimé son compte depuis l’application : profil, photos, demandes et discussions effacés.', fiches.length ? `Sa fiche n° ${fiches.map((f) => f.ref).join(', ')} est à effacer de ton outil (fait automatiquement à la prochaine récupération).` : ''].filter(Boolean), lien: '/tableau-de-bord#application', tag: 'reserve' }).catch(() => {});
    return json({ ok: true, compte: Boolean(r?.ok) });
  }
  // Discussion entre deux personnes mises en relation (7 jours, puis échange des numéros).
  if (action.startsWith('annonce_coaching')) return actionCoaching(action, b, { env, call, read, insert, patch, admin, user, now, alerter, prevenirMembre, ...(formuleDe ? { etat: async (mail) => ({ abonnement: { formule: await formuleDe(mail), statut: 'actif' } }) } : {}), jeton: (id) => jetonAnnonce(env, id, 'visio'), jetonOk: (id, x) => jetonAnnonceValide(env, id, x, 'visio') });
  if (action.startsWith('salon_')) return actionSalons(action, b, { env, call, read, insert, patch, admin, user, ipHash, now, alerter, cron, prevenirMembre });
  if (ACTIONS_MODERATION.includes(action)) return actionModeration(action, b, { read, insert, patch, call, now, user, admin, alerter, compteDeRef, prevenirMembre, refOutil: REF_OUTIL, lienFiche });
  if (['annonce_bloquer', 'annonce_bloquer_signaler', 'annonce_debloquer', 'annonce_mes_blocages', 'annonce_signaler_profil'].includes(action)) return actionBlocage(action, b, { read, insert, patch, call, now, user, alerter, monProfil, mesRefs, compteDeRef, finirMatch, fermerDiscussion, REF_OUTIL });
  if (['annonce_discussions', 'annonce_discussion_effacer', 'annonce_discussion_envoyer', 'annonce_discussion_numero', 'annonce_discussion_signaler', 'annonce_parcours_valider', 'annonce_discussion_dematcher', 'annonce_discussion_prenom', 'annonce_discussion_fin', 'annonce_discussion_video'].includes(action)) return actionDiscussion(action, b, { read, insert, patch, now, user, pousserMembre, alerter, quiEst, matchsEnCoursParPersonne: matchsPourDiscussions, terminerDematch, libererMatch, matchEngage: async (d) => { for (const r of [d.a_ref, d.b_ref]) { const [x] = await read(`/rest/v1/annonces?ref=eq.${r}&select=id`).catch(() => []); const p = x || await annonceDeFiche(r); if (p && await recalculerEnMatch(p)) { await patch('annonce_interets', `demandeur_id=eq.${p.id}&statut=eq.a_traiter&reciproque=eq.true&id=neq.${d.interet_id}`, { statut: 'en_reserve', updated_at: now().toISOString() }).catch(() => {}); await fermerSilencieuses(d, r === d.a_ref ? d.a_user : d.b_user).catch(() => {}); } } },
    // Échange de numéros : inclus dans Passion et Prestige (Lamia, 23 nov. 2026). Algérie (pas de paiement possible) : en attente de la contrepartie choisie par Lamia, l'échange reste ouvert.
    // Un abonné suffit pour les deux (Lamia, 7 déc. 2026) : si l'autre personne du match est Passion ou Prestige, l'échange est ouvert pour les deux.
    // Mots d'amour animés (12 déc. 2026) : Passion, Prestige, ou « L'écrin des mots d'amour » acheté pour 7 jours.
    droitMots: async () => {
      if (user?.app_metadata?.role === 'admin') return true;
      const f = await maFormule().catch(() => null);
      if (['passion', 'prestige'].includes(f?.id)) return true;
      if (!user?.email) return false;
      const [x] = await read(`/rest/v1/achats_unite?email=ilike.${encodeURIComponent(user.email.toLowerCase().replace(/[%*,()]/g, ''))}&type=eq.ecrin&acces_jusqu_a=gte.${encodeURIComponent(now().toISOString())}&annule_at=is.null&select=id&limit=1`).catch(() => []);
      return Boolean(x);
    },
    // Appel vidéo (30 déc. 2026) : privilège Prestige (Lamia : « c'est un gros plus qui peut justifier la Prestige »).
    droitVideo: async () => user?.app_metadata?.role === 'admin' || (await maFormule().catch(() => null))?.id === 'prestige',
    video: env?.DAILY_API_KEY ? { ok: true, salle: (nom, exp) => ensureRoom(daily(env, fetch), nom, { exp, max: 2 }), jeton: (props) => meetingToken(daily(env, fetch), props) } : null,
    droitNumero: async (d = null) => {
      if (user?.app_metadata?.role === 'admin') return { ok: true };
      const autre = d ? (d.a_user === user.id ? d.b_user : d.a_user) : null;
      if (autre) {
        const f = await formuleDeProfil({ user_id: autre });
        if (['passion', 'prestige'].includes(f?.id)) return { ok: true, par_son_abonnement: true };
      }
      const [a] = await read(`/rest/v1/annonces?user_id=eq.${user.id}&select=pays,ref&order=created_at.desc&limit=1`).catch(() => []);
      if (await passMini()) return { ok: true, mini: true };
      // Algérie (pas de paiement possible) : débloqué en invitant 2 amis qui s'inscrivent avec son lien (Lamia, 23 nov. 2026).
      if (a && enAlgerie(a)) {
        const filleuls = (await read(`/rest/v1/parrainages?parrain_user_id=eq.${user.id}&select=filleul_user_id&limit=10`).catch(() => [])).length;
        return { ok: filleuls >= PARRAINAGES_NUMERO, algerie: true, filleuls, code: a.ref ?? null };
      }
      const f = await maFormule().catch(() => null);
      return { ok: ['passion', 'prestige'].includes(f?.id), formule: f?.id || 'decouverte' };
    },
    ouvrirCouple: (duo, discussionId) => ouvrirCoupleDuo({ read, insert, patch }, duo, discussionId),
    // En couple : les deux sortent des rencontres (pause), comme « J'ai trouvé quelqu'un ».
    pauseCouple: async (uids) => { const t = now().toISOString(); for (const u of uids) { await patch('annonces', `user_id=eq.${u}&pause_at=is.null`, { pause_at: t }).catch(() => {}); await patch('profils_outil', `user_id=eq.${u}&pause_at=is.null`, { pause_at: t }).catch(() => {}); } } });
  // Placé ici : ces actions utilisent des fonctions déclarées plus haut dans le fichier (libererMatch, terminerDematch…).
  if (action === 'annonce_matchs_cron') {
    if (!cron) return json({ error: 'forbidden' }, 403);
    const retard = await suspendreEnRetard({ read, call, now, prevenir: prevenirMembre }).catch(() => 0);
    const relance = await relanceIncomplets(true).catch(() => null);
    const inactifs = await relanceInactifs(true, Math.min(5, 8 - (relance?.traites || 0))).catch(() => null);
    const coeursAttente = await relanceCoeursAttente(5).catch(() => null);
    return json({ ok: true, ...(await passageMatchs()), photos_suspendues: retard, relance_incomplets: relance, coeurs_attente: coeursAttente });
  }
  if (action === 'annonce_matchs_multiples') {
    if (!user) return json({ error: 'login_required' }, 401);
    if (!['oui', '24h', 'non'].includes(b.choix)) return json({ error: 'bad_request' }, 400);
    const tous = { ...(await choixMultiples()), [user.id]: { choix: b.choix, at: now().toISOString() } };
    const enregistre=await call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: 'matchs_multiples', value: tous, updated_at: now().toISOString() }) }).catch(()=>null);
    if(!enregistre?.ok)return json({error:'preference_indisponible'},503);
    choixMultiplesCache = tous;
    // Accord donné : le match qui attendait s'ouvre tout de suite (17 nov. 2026 : n° 173, deux « oui » restés sans match).
    if (b.choix === 'oui') {
      const a = await monProfil().catch(() => null);
      if (a) await recalculerEnMatch(a).catch(() => {});
      await miseEnRelationAuto().catch(() => []);
    }
    return json({ ok: true, choix: b.choix });
  }
  if (action === 'annonce_rappels_cron') {
    if (!cron) return json({ error: 'forbidden' }, 403);
    if(brouillonServeur)await call(`/rest/v1/inscription_brouillons?expires_at=lt.${encodeURIComponent(now().toISOString())}`, { method: 'DELETE' }).catch(() => {});
    // Chaque jour : rappels de discussion, puis le pilote (mises en relation, et nouvelles propositions pour ceux qui n'en ont plus).
    const rappels = await rappelsDiscussions({ read, patch, now, pousserMembre });
    await demanderOuEnEtes({ read, now, pousserMembre,
      lireReglage: async (k) => (await read(`/rest/v1/platform_settings?key=eq.${k}&select=value`))[0]?.value ?? null,
      ecrireReglage: (k, value) => call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: k, value, updated_at: now().toISOString() }) }) }).catch(() => 0);
    await relancerMuettes({ read, now, pousserMembre,
      lireReglage: async (k) => (await read(`/rest/v1/platform_settings?key=eq.${k}&select=value`))[0]?.value ?? null,
      ecrireReglage: (k, value) => call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: k, value, updated_at: now().toISOString() }) }) }).catch(() => 0);
    await diagnostiquerEnAttente().catch(() => ({}));
    // « Laisse-moi le temps de dématcher » : 7 jours passés, Lamia est prévenue (puis chaque semaine tant que rien ne change).
    for (const t of await read(`/rest/v1/propositions?reponse=eq.temps&temps_jusqu_a=lt.${encodeURIComponent(now().toISOString())}&select=id,pour_ref,cible_ref&limit=50`).catch(() => [])) {
      await alerter({ titre: `Match live en attente depuis 7 jours · n° ${t.pour_ref} ↔ n° ${t.cible_ref}`, lignes: ['La personne devait clarifier sa situation. Relance-la, ou clos la discussion si elle ne donne pas suite.'], lien: '/tableau-de-bord#activite', tag: 'match_live_attente' }).catch(() => {});
      await patch('propositions', `id=eq.${t.id}`, { temps_jusqu_a: new Date(now().getTime() + 7 * 86400e3).toISOString() }).catch(() => {});
    }
    await suiviDematchs({ read, patch, now, pousserMembre, terminerDematch, libererMatch }).catch(() => null);
    const pilote = await piloteAuto({ proposer: true }).catch(() => null);
    await nettoyageRegles17nov().catch(() => 0);
    const coaching = await rappelsCoaching({ read, patch, now, alerter, prevenirMembre }).catch(() => 0);
    const parutions = await notifierParutions().catch(() => null);
    const relances = await relancerComptes().catch(() => null);
    const dematchs = await suiviDematchs({ read, patch, now, pousserMembre, terminerDematch, libererMatch }).catch(() => null);
    return json({ ok: true, rappels, pilote, coaching, parutions, relances, dematchs });
  }
  // La console de Lamia (l'outil, avec sa clé de liaison) met deux personnes en relation comme au tableau de bord.
  if (action === 'outil_matcher') {
    if (!admin && !(await cleOk())) return json({ error: 'cle_invalide' }, 403);
    action = 'annonce_pilote';
    b = { a: b.a, b: b.b, op: 'matcher' };
  } else if (!admin) return json({ error: 'forbidden' }, 403);
  // Matcher / dématcher depuis la fiche d'un profil (Lamia, 27 déc. 2026).
  if (action === 'annonce_admin_matchs' || action === 'annonce_admin_dematcher') {
    if (!isAdmin(user)) return json({ error: 'forbidden' }, 403);
    const ref = Number.parseInt(b.ref, 10);
    if (!Number.isInteger(ref) || ref < 1) return json({ error: 'bad_request' }, 400);
    const a = ref < REF_OUTIL ? (await read(`/rest/v1/annonces?ref=eq.${ref}&select=id,ref,prenom,user_id,fiche_ref,en_match&limit=1`).catch(() => []))[0] : await annonceDeFiche(ref);
    if (!a) return json({ ok: true, matchs: [] });
    if (action === 'annonce_admin_dematcher') {
      const avec = Number.parseInt(b.avec, 10);
      if (!Number.isInteger(avec) || avec < 1) return json({ error: 'bad_request' }, 400);
      await finirMatch(a, { refs: [avec] });
      return json({ ok: true });
    }
    const mesRefs = await refsDe(a);
    const [miens, visant] = await Promise.all([
      read(`/rest/v1/annonce_interets?demandeur_id=eq.${a.id}&statut=eq.mis_en_relation&select=cible_ref`).catch(() => []),
      read(`/rest/v1/annonce_interets?cible_ref=in.(${mesRefs.join(',')})&statut=eq.mis_en_relation&select=annonces!inner(ref)`).catch(() => []),
    ]);
    const refs = [...new Set([...miens.map((i) => Number(i.cible_ref)), ...visant.map((i) => Number(i.annonces?.ref))].filter((r) => r && !mesRefs.includes(r)))];
    const noms = refs.length ? await read(`/rest/v1/annonces?ref=in.(${refs.join(',')})&select=ref,prenom`).catch(() => []) : [];
    const fiches = refs.some((r) => r >= REF_OUTIL) ? await read(`/rest/v1/profils_outil?ref=in.(${refs.filter((r) => r >= REF_OUTIL).join(',')})&select=ref,pseudo`).catch(() => []) : [];
    const nom = (r) => noms.find((x) => Number(x.ref) === r)?.prenom || fiches.find((x) => Number(x.ref) === r)?.pseudo || '';
    return json({ ok: true, ref: a.ref, matchs: refs.map((r) => ({ ref: r, prenom: nom(r) })) });
  }
  // ---------------------------------------------------------------- la fiche d'une personne (onglet Profils)
  const annoncesDe = (id, mail) => read(`/rest/v1/annonces?or=(user_id.eq.${id}${mail ? `,email.eq.${encodeURIComponent(String(mail).toLowerCase())}` : ''})&select=id,ref,prenom,genre,birth_date,ville,pays,status,pause_at,test,en_match,live_declare,matchs_bonus,bloque_at,user_id,situation,profil,recherche,age_min,age_max,email,phone,matching,identite_verifiee_at,submitted_at,published_at,exportee_at,outil_id,fiche_ref,visible_anonyme,photo_partage,note_lamia,moderateur_at,recommande_at,modifiee_at,photos_refusees_at,photos_moderation&order=submitted_at.desc`);
  // Photos et vidéos de ces annonces pour le tableau de bord. La pièce d'identité n'en fait jamais partie.
  const mediasDe = async (ids) => {
    if (!ids.length) return {};
    const f = await read(`/rest/v1/annonce_files?annonce_id=in.(${ids.join(',')})&kind=in.(photo,video)&select=id,annonce_id,kind,storage_path,position`).catch(() => null);
    if (!f) return {};
    const urls = await liensLecture(f, 3600).catch(() => ({}));
    const out = Object.fromEntries(ids.map((id) => [id, { medias: [], nb_photos: 0, medias_indisponibles: false }]));
    for (const x of [...f].sort((p, q) => p.position - q.position)) {
      const entree = out[x.annonce_id]; if (!entree) continue;
      if (x.kind === 'photo') entree.nb_photos++;
      if (urls[x.storage_path]) entree.medias.push({ id: x.id, position: x.position, kind: x.kind, url: urls[x.storage_path] });
      else entree.medias_indisponibles = true;
    }
    return out;
  };
  const CHAMPS_FICHE = 'ref,pseudo,lien_reseau,matching,genre,age,ville,village,pays,secteur,situation,enfants,etudes,origine,caracteristiques,profil,recherche,age_min,age_max,religion,pratique,metier,religion_recherche,pratique_recherche,mode_vie,modif_demandee,moderateur_at,recommande_at,pause_at,visible,effacement_at';
  if (action === 'annonce_profil_detail') {
    let id = /^[0-9a-f-]{36}$/i.test(String(b.user_id)) ? b.user_id : null;
    const ref = Number.parseInt(b.ref, 10);
    let ficheSeule = null, annonceSeule = null;
    if (!id && ref > 0) {
      if (ref >= REF_OUTIL) { const [f] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&select=${CHAMPS_FICHE},user_id,outil_id,confirme_at,retire_at,bloque_at`).catch(() => []); if (!f) return json({ error: 'not_found' }, 404); id = f.user_id; ficheSeule = f; }
      else { const [a] = await read(`/rest/v1/annonces?ref=eq.${ref}&select=id,ref,user_id,prenom,genre,birth_date,ville,pays,status,pause_at,bloque_at,photos_refusees_at,photos_moderation,test,en_match,situation,profil,recherche,age_min,age_max,email,phone,matching,identite_verifiee_at,submitted_at,published_at,exportee_at,outil_id,fiche_ref,visible_anonyme,photo_partage,note_lamia,moderateur_at,recommande_at,modifiee_at`).catch(() => []); if (!a) return json({ error: 'not_found' }, 404); id = a.user_id; annonceSeule = a; }
    }
    const journalDe = async (refs) => {
      const lignes = await read('/rest/v1/journal_lamia?select=titre,lignes,lien,created_at&order=created_at.desc&limit=400').catch(() => []);
      return lignes.filter((j) => refs.some((r) => new RegExp(`n°\\s*${r}(?!\\d)`).test(`${j.titre} ${(j.lignes || []).join(' ')}`))).slice(0, 12);
    };
    // Le prénom à côté de chaque n° cité, pour lire tout de suite qui est qui.
    const nomsDe = async (textes) => {
      const refs = [...new Set(textes.join(' ').match(/\d{1,6}/g) || [])].filter((r) => Number(r) < 100000).slice(0, 80);
      const l = refs.length ? await read(`/rest/v1/annonces?ref=in.(${refs.join(',')})&select=ref,prenom`).catch(() => []) : [];
      return Object.fromEntries(l.filter((x) => x.prenom).map((x) => [x.ref, x.prenom]));
    };
    if (!id) {
      const [recus, journal] = await Promise.all([read(`/rest/v1/annonce_interets?cible_ref=eq.${ref}&select=statut,created_at,annonces!inner(ref,prenom)&order=created_at.desc&limit=20`).catch(() => []), journalDe([ref])]);
      const choisi_par = recus.map((i) => ({ ref: i.annonces.ref, prenom: i.annonces.prenom, statut: i.statut, le: i.created_at }));
      // Une fiche sans compte peut avoir une annonce du site reliée : ses photos et ses réponses sont utiles aussi.
      const liee = ficheSeule?.outil_id ? await read(`/rest/v1/annonces?outil_id=eq.${encodeURIComponent(ficheSeule.outil_id)}&select=id`).catch(() => []) : [];
      const pleines = annonceSeule ? [annonceSeule] : liee.length ? await read(`/rest/v1/annonces?id=in.(${liee.map((x) => x.id).join(',')})&select=*`).catch(() => []) : [];
      const med = await mediasDe(pleines.map((x) => x.id));
      const confirmations = await etatsConfirmationFiches(ficheSeule ? [ficheSeule] : [], { read });
      return json({ ok: true, sans_compte: true, annonces: pleines.map(({ id: i, birth_date: d, ip_hash: _h, ...x }) => ({ ...x, age: ageAu(d, now()), ...(med[i] || { medias: [], nb_photos: null, medias_indisponibles: true }) })), fiches: ficheSeule ? [{ ...ficheSeule, outil_id: undefined, user_id: undefined, ...confirmations.get(ficheSeule.ref), confirmee: confirmations.get(ficheSeule.ref)?.confirme === true, retiree: Boolean(ficheSeule.retire_at) }] : [], choisi_par, journal, noms: await nomsDe(journal.flatMap((j) => [j.titre, ...(j.lignes || [])])) });
    }
    const u = await compteDe(id, { strict: true });
    if (!u) return json({ error: 'not_found' }, 404);
    const mail = String(u.email || '').toLowerCase();
    const [annonces, fiches] = await Promise.all([annoncesDe(id, mail), read(`/rest/v1/profils_outil?user_id=eq.${id}&select=${CHAMPS_FICHE},user_id,confirme_at,retire_at,effacement_at,bloque_at,matchs_bonus`).catch(() => [])]);
    const confirmations = await etatsConfirmationFiches(fiches, { read });
    const refs = [...annonces.map((a) => a.ref), ...fiches.map((f) => f.ref)], ids = annonces.map((a) => a.id);
    const dans = (l) => l.join(',');
    const e = encodeURIComponent(mail.replace(/[%*,()]/g, ''));
    const [choix, passes, recus, fichiers, faits, subis, signFaits, signSubis, discussions, unites, abos, coaching, salons] = await Promise.all([
      ids.length ? read(`/rest/v1/annonce_interets?demandeur_id=in.(${dans(ids)})&select=cible_ref,statut,via,created_at&order=created_at.desc&limit=500`).catch(() => []) : [],
      ids.length ? read(`/rest/v1/annonce_passes?demandeur_id=in.(${dans(ids)})&select=created_at&order=created_at.desc&limit=1000`).catch(() => []) : [],
      refs.length ? read(`/rest/v1/annonce_interets?cible_ref=in.(${dans(refs)})&select=statut,created_at,annonces!inner(ref,prenom)&order=created_at.desc&limit=200`).catch(() => []) : [],
      ids.length ? read(`/rest/v1/annonce_files?annonce_id=in.(${dans(ids)})&kind=in.(photo,video)&select=kind`).catch(() => []) : [],
      read(`/rest/v1/blocages?auteur_user=eq.${id}&select=cible_ref,motif,created_at&order=created_at.desc&limit=50`).catch(() => []),
      read(`/rest/v1/blocages?or=(cible_user.eq.${id}${refs.length ? `,cible_ref.in.(${dans(refs)})` : ''})&select=auteur_ref,motif,created_at&order=created_at.desc&limit=50`).catch(() => []),
      read(`/rest/v1/signalements?auteur_user=eq.${id}&select=cible_ref,motif,created_at,traite_at&order=created_at.desc&limit=30`).catch(() => []),
      refs.length ? read(`/rest/v1/signalements?cible_ref=in.(${dans(refs)})&select=auteur_ref,motif,created_at,traite_at&order=created_at.desc&limit=30`).catch(() => []) : [],
      read(`/rest/v1/discussions?or=(a_user.eq.${id},b_user.eq.${id})&select=id,interet_id,a_user,a_ref,b_ref,ouverte_at,ferme_at,dematch_at,close_raison&order=ouverte_at.desc&limit=1000`),
      mail ? read(`/rest/v1/achats_unite?email=ilike.${e}&select=type,quantite,utilisees,stripe_session_id,created_at&order=created_at.desc&limit=50`).catch(() => []) : [],
      mail ? read(`/rest/v1/abonnements?email=ilike.${e}&statut=eq.actif&select=formule,periode,fin_periode&limit=1`).catch(() => []) : [],
      read(`/rest/v1/coaching_creneaux?user_id=eq.${id}&select=debut&order=debut.desc&limit=5`).catch(() => []),
      read(`/rest/v1/salon_inscriptions?user_id=eq.${id}&select=salon,statut,created_at&order=created_at.desc&limit=5`).catch(() => []),
    ]);
    const msgs = discussions.length ? await read(`/rest/v1/discussion_messages?discussion_id=in.(${dans(discussions.map((d) => d.id))})&select=id&limit=1000`).catch(() => []) : [];
    const dates = [choix[0]?.created_at, passes[0]?.created_at, u.last_sign_in_at].filter(Boolean).sort();
    const reste = (t) => unites.filter((x) => x.type === t).reduce((n, x) => n + Math.max(0, x.quantite - x.utilisees), 0);
    const medias = await mediasDe(ids);
    const journal = refs.length ? await journalDe(refs) : [];
    const produits = await read('/rest/v1/products?status=eq.active&select=id,name,product_type,stock_qty&order=name.asc&limit=200').catch(() => []);
    const [offerte] = u.email ? await read(`/rest/v1/formules_offertes?email=eq.${encodeURIComponent(String(u.email).toLowerCase())}&select=formule&limit=1`).catch(() => []) : [];
    return json({ ok: true,
      compte: { id, email: u.email, prenom: u.user_metadata?.first_name || annonces[0]?.prenom || '', cree_le: u.created_at, vu_le: u.last_sign_in_at, admin: u.app_metadata?.role === 'admin', bloque: Boolean(u.banned_until && new Date(u.banned_until) > now()), derniere_action: dates[dates.length - 1] || null },
      annonces: annonces.map(({ id: i, birth_date: d, ...a }) => ({ ...a, age: ageAu(d, now()), ...(medias[i] || { medias: [], nb_photos: null, medias_indisponibles: true }) })), fiches: fiches.map((f) => ({ ...f, ...confirmations.get(f.ref), confirmee: confirmations.get(f.ref)?.confirme === true, retiree: Boolean(f.retire_at), bloquee: Boolean(f.bloque_at) })),
      activite: { swipes_oui: choix.filter((c) => c.via === 'swipe').length, swipes_non: passes.length, demandes: choix.length, en_cours: [...new Set(discussions.filter((d) => !d.close_raison && !d.dematch_at && new Date(d.ferme_at) > now()).map((d) => d.a_user === id ? d.b_ref : d.a_ref))], dematchs: choix.filter((c) => c.statut === 'dematche').length, recus: recus.length, messages: msgs.length, photos: fichiers.filter((f) => f.kind === 'photo').length, videos: fichiers.filter((f) => f.kind === 'video').length },
      choix: choix.slice(0, 12).map((c) => ({ ref: c.cible_ref, statut: c.statut, via: c.via, le: c.created_at })),
      choisi_par: recus.slice(0, 12).map((i) => ({ ref: i.annonces.ref, prenom: i.annonces.prenom, statut: i.statut, le: i.created_at })),
      discussions: discussions.map((d) => ({ avec: d.a_user === id ? d.b_ref : d.a_ref, ouverte: d.ouverte_at, ferme: d.ferme_at, raison: d.close_raison, etat: etatRelation({ id: d.interet_id, statut: d.dematch_at ? 'dematche' : 'mis_en_relation' }, [d], now()).libelle })),
      blocages: { fait: faits.map((x) => ({ ref: x.cible_ref, motif: x.motif, le: x.created_at })), subi: subis.map((x) => ({ ref: x.auteur_ref, motif: x.motif, le: x.created_at })) },
      signalements: { fait: signFaits.map((x) => ({ ref: x.cible_ref, motif: x.motif, le: x.created_at, traite: Boolean(x.traite_at) })), subi: signSubis.map((x) => ({ ref: x.auteur_ref, motif: x.motif, le: x.created_at, traite: Boolean(x.traite_at) })) },
      formule: abos[0]?.formule || offerte?.formule || 'decouverte', formule_offerte: !abos[0] && offerte ? offerte.formule : null,
      credits: { match: reste('mise_en_relation'), speed_dating: reste('speed_dating'), coaching: reste('coaching') + reste('coaching_30') + reste('sauver_couple') },
      cadeaux: unites.filter((x) => String(x.stripe_session_id || '').startsWith('offert-') && !String(x.stripe_session_id).startsWith('offert-prestige-')).map((x) => ({ type: x.type, quantite: x.quantite, utilisees: x.utilisees, le: x.created_at })),
      coaching: coaching.map((c) => c.debut), salons, produits,
      journal,
      noms: await nomsDe([...journal.flatMap((j) => [j.titre, ...(j.lignes || [])]), ...choix.map((c) => String(c.cible_ref)), ...faits.map((x) => String(x.cible_ref)), ...subis.map((x) => String(x.auteur_ref)), ...signFaits.map((x) => String(x.cible_ref)), ...signSubis.map((x) => String(x.auteur_ref)), ...discussions.flatMap((d) => [String(d.a_ref), String(d.b_ref)])]),
    });
  }
  // Bloquer une personne : plus de connexion, profil et fiches retirés, matchs en cours terminés. Réversible, sans message à la personne.
  // Ancien bouton : imposer la sélection explicite et le commentaire, sans suppression globale.
  if (action === 'annonce_photos_refuser') return json({ error: 'selection_requise', message: 'Ouvre la fiche dans le tableau de bord pour choisir les photos et écrire ton commentaire.' }, 409);
  // Suspendre un profil (sans bloquer le compte) : il disparaît des rencontres et la personne est prévenue, avec la raison.
  // Remettre en ligne le rétablit si les 2 photos sont là. (Lamia, 22 nov. 2026 : « je n'ai pas de bouton suspendre »)
  if (action === 'annonce_profil_suspendre') {
    if (!admin) return json({ error: 'forbidden' }, 403);
    const ref = Number.parseInt(b.ref, 10);
    if (!(ref > 0)) return json({ error: 'bad_request' }, 400);
    const [a] = await read(`/rest/v1/annonces?ref=eq.${ref}&select=id,ref,user_id,prenom,genre,email,status&limit=1`).catch(() => []);
    if (!a) return json({ error: 'not_found' }, 404);
    if (b.suspendre === false) {
      const photos = await read(`/rest/v1/annonce_files?annonce_id=eq.${a.id}&kind=eq.photo&select=id`).catch(() => []);
      if (photos.length < 2) return json({ error: 'photos_manquantes' }, 409);
      await patch('annonces', `ref=eq.${ref}`, { status: 'publiee' });
      return json({ ok: true, suspendu: false });
    }
    const motif = clean(b.motif, 300);
    await patch('annonces', `ref=eq.${ref}`, { status: 'a_verifier', visible_anonyme: false });
    await prevenirMembre(a, { titre: '{A}, ton profil est suspendu pour l’instant', texte: `Ton profil n° ${a.ref} n’est plus visible${motif ? ` : ${motif}` : ' : il y a quelque chose à corriger'}. Ouvre ton espace pour voir quoi, puis renvoie-le.` }).catch(() => {});
    return json({ ok: true, suspendu: true });
  }
  // Supprimer le compte d'une personne (avec ou sans profil), depuis sa fiche. Refusé si elle a un abonnement payant en cours.
  if (action === 'annonce_compte_supprimer') {
    if (!admin) return json({ error: 'forbidden' }, 403);
    if (clean(b.confirmation, 20).toUpperCase() !== 'SUPPRIMER') return json({ error: 'confirmation_requise' }, 400);
    const id = String(b.user_id || '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'bad_request' }, 400);
    const u = await compteDe(id);
    if (!u) return json({ error: 'not_found' }, 404);
    if (u.app_metadata?.role === 'admin') return json({ error: 'compte_admin' }, 403);
    const { abonnement } = await etatAbonnement(u.email, { env }).catch(() => ({ abonnement: null }));
    if (abonnement && !abonnement.resiliation_prevue && !abonnement.offert) return json({ error: 'abonnement_actif' }, 409);
    const { mes, r } = await effacerCompte({ id, email: String(u.email || '').toLowerCase() });
    await call(`/rest/v1/relances_compte?user_id=eq.${id}`, { method: 'DELETE' }).catch(() => {});
    if (!r?.ok && r !== undefined) return json({ error: 'echec' }, 502);
    await journaliser({ titre: `Compte supprimé par Lamia${mes?.length ? ` · profil n° ${mes.map((x) => x.ref).join(', ')}` : ''}`, lignes: ['Profil, photos, demandes et discussions effacés. Les commandes et factures restent.'] }).catch(() => {});
    return json({ ok: true });
  }
  if (action === 'annonce_profil_bloquer') {
    const id = String(b.user_id);
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'bad_request' }, 400);
    const u = await compteDe(id);
    if (!u) return json({ error: 'not_found' }, 404);
    if (u.app_metadata?.role === 'admin') return json({ error: 'compte_admin' }, 403);
    const annonces = await annoncesDe(id, u.email), t = now().toISOString();
    const r = await call(`/auth/v1/admin/users/${id}`, { method: 'PUT', body: JSON.stringify({ ban_duration: b.bloquer === false ? 'none' : '876000h' }) });
    if (!r.ok) return json({ error: 'blocage_impossible' }, 502);
    if (b.bloquer === false) {
      for (const a of annonces.filter((x) => x.bloque_at)) await patch('annonces', `ref=eq.${a.ref}`, { status: (await read(`/rest/v1/annonce_files?annonce_id=eq.${a.id}&kind=eq.photo&select=id`).catch(() => [])).length >= 2 ? 'publiee' : 'a_verifier', bloque_at: null });
      await patch('profils_outil', `user_id=eq.${id}&bloque_at=not.is.null`, { bloque_at: null, retire_at: null, visible: true });
      await call(`/rest/v1/member_profiles?user_id=eq.${id}&profile_status=eq.suspended`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ profile_status: 'draft' }) }).catch(() => {});
      return json({ ok: true, bloque: false });
    }
    for (const a of annonces.filter((x) => ['a_verifier', 'publiee'].includes(x.status))) {
      await finirMatch(a).catch(() => {});
      await patch('annonces', `ref=eq.${a.ref}`, { status: 'retiree', visible_anonyme: false, en_match: false, bloque_at: t });
    }
    await patch('profils_outil', `user_id=eq.${id}&retire_at=is.null`, { bloque_at: t, retire_at: t, visible: false });
    await call(`/rest/v1/member_profiles?user_id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ profile_status: 'suspended' }) }).catch(() => {});
    return json({ ok: true, bloque: true });
  }
  // Offrir : matchs, soirée de speed dating, visio de coaching ou produit. La personne est prévenue.
  if (action === 'annonce_offrir') {
    const id = String(b.user_id), quoi = String(b.quoi), n = Number.parseInt(b.quantite, 10) || 1;
    if (!/^[0-9a-f-]{36}$/i.test(id) || !(n >= 1 && n <= 10)) return json({ error: 'bad_request' }, 400);
    const u = await compteDe(id);
    if (!u?.email) return json({ error: 'not_found' }, 404);
    const [a] = await annoncesDe(id, u.email);
    const qui = { user_id: id, email: u.email, genre: a?.genre, prenom: a?.prenom || u.user_metadata?.first_name || '' };
    const TYPES = { match: ['mise_en_relation', n > 1 ? `${n} places de match en plus` : 'une place de match en plus', '/rencontres/swipe/'], speed_dating: ['speed_dating', n > 1 ? `${n} soirées de speed dating` : 'une soirée de speed dating', '/mon-espace/#speed-dating'], coaching: ['coaching', n > 1 ? `${n} visios de coaching` : 'une visio de coaching', '/mon-espace/#coaching'] };
    // Un mot de Lamia avec le cadeau (15 déc. 2026), à la place de la phrase par défaut.
    const mot = clean(b.message, 500);
    const texteCadeau = (defaut) => (mot ? `${mot}\n\nLamia` : defaut);
    const mail = String(u.email).toLowerCase();
    // Les autres services payants, offerts depuis la fiche (15 déc. 2026) : mise en avant, voir qui m'a choisi·e,
    // cœurs avec message, match par Lamia, passage prioritaire en live.
    const DUREES = { avant: ['profil_avant', 7 * 864e5, n > 1 ? `${n} semaines de mise en avant` : 'une semaine de mise en avant', '/rencontres/swipe/', 'Ton profil passe en tête des profils proposés.'], qui_choisi: ['qui_choisi', 864e5, n > 1 ? `${n} jours pour voir qui t’a choisi·e` : '24 h pour voir qui t’a choisi·e', '/rencontres/swipe/', 'Tu vois les profils qui t’ont choisi·e, en tête de ta liste.'] };
    if (DUREES[quoi]) {
      const [type, unite, texte, lien, explication] = DUREES[quoi];
      const [x, y, z] = await Promise.all([
        type === 'profil_avant' ? read(`/rest/v1/annonces?user_id=eq.${id}&select=avant_jusqu_a`).catch(() => []) : [],
        type === 'profil_avant' ? read(`/rest/v1/profils_outil?user_id=eq.${id}&select=avant_jusqu_a`).catch(() => []) : [],
        read(`/rest/v1/achats_unite?email=eq.${encodeURIComponent(mail)}&type=eq.${type}&select=acces_jusqu_a`).catch(() => []),
      ]);
      const deja = [...x.map((r) => r.avant_jusqu_a), ...y.map((r) => r.avant_jusqu_a), ...z.map((r) => r.acces_jusqu_a)].filter(Boolean).sort().pop();
      const fin = new Date(Math.max(deja ? new Date(deja).getTime() : 0, now().getTime()) + n * unite).toISOString();
      await insert('achats_unite', { email: mail, nom: qui.prenom || null, type, quantite: n, utilisees: n, montant_centimes: 0, acces_jusqu_a: fin, stripe_session_id: `offert-${randomUUID()}` });
      if (type === 'profil_avant') { await patch('annonces', `user_id=eq.${id}`, { avant_jusqu_a: fin }).catch(() => {}); await patch('profils_outil', `user_id=eq.${id}`, { avant_jusqu_a: fin }).catch(() => {}); }
      await prevenirMembre(qui, { titre: `{A}, Lamia t’offre ${texte}`, texte: texteCadeau(`C’est un cadeau de Lamia. ${explication}`), bouton: 'En profiter', lien }).catch(() => {});
      return json({ ok: true, jusqu_a: fin });
    }
    Object.assign(TYPES, {
      coeur_message: ['coeur_message', n > 1 ? `${n} cœurs avec message` : 'un cœur avec message', '/rencontres/swipe/'],
      match_lamia: ['match_lamia', n > 1 ? `${n} mises en relation par Lamia` : 'une mise en relation par Lamia', '/mon-espace/'],
      live_priorite: ['live_priorite', 'un passage en priorité à son prochain live', '/mon-espace/'],
    });
    if (TYPES[quoi]) {
      const [type, texte, lien] = TYPES[quoi];
      await insert('achats_unite', { email: mail, nom: qui.prenom || null, type, quantite: n, utilisees: 0, stripe_session_id: `offert-${randomUUID()}` });
      await prevenirMembre(qui, { titre: `{A}, Lamia t’offre ${texte}`, texte: texteCadeau('C’est un cadeau de Lamia. Tu le retrouves dans ton espace.'), bouton: 'Voir mon cadeau', lien }).catch(() => {});
      return json({ ok: true });
    }
    if (quoi !== 'produit') return json({ error: 'bad_request' }, 400);
    const pid = clean(b.product_id, 40);
    if (!UUID.test(pid)) return json({ error: 'bad_request' }, 400);
    const [p] = await read(`/rest/v1/products?id=eq.${pid}&select=id,name,product_type,stock_qty,currency,status`).catch(() => []);
    if (!p || p.status !== 'active') return json({ error: 'produit_indisponible' }, 409);
    if (Number.isInteger(p.stock_qty) && p.stock_qty < 1 && p.product_type !== 'digital') return json({ error: 'stock_vide' }, 409);
    const physique = p.product_type !== 'digital';
    const ad = { line1: clean(b.adresse?.line1, 200), postal_code: clean(b.adresse?.postal_code, 20), city: clean(b.adresse?.city, 100), country: clean(b.adresse?.country, 60) || 'France' };
    if (physique && !(ad.line1 && ad.postal_code && ad.city)) return json({ error: 'adresse_requise' }, 400);
    const o = await call('/rest/v1/orders?select=id,order_number', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ customer_email: String(u.email).toLowerCase(), customer_name: qui.prenom || null, amount_total_cents: 0, currency: p.currency || 'EUR', status: 'paid', paid_at: now().toISOString(), shipping_address: physique ? { method: 'cadeau', ...ad } : { method: 'numerique' }, notes: 'Cadeau de Lamia, offert depuis la fiche du profil.' }) });
    if (!o.ok) return json({ error: 'temporary_failure' }, 502);
    const [order] = await o.json();
    const it = await call('/rest/v1/order_items', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ order_id: order.id, product_id: p.id, product_name: p.name, quantity: 1, unit_price_cents: 0, total_price_cents: 0, metadata: { cadeau: true } }) });
    if (!it.ok) return json({ error: 'temporary_failure' }, 502);
    if (Number.isInteger(p.stock_qty) && physique) await patch('products', `id=eq.${p.id}&stock_qty=eq.${p.stock_qty}`, { stock_qty: p.stock_qty - 1 }).catch(() => {});
    await prevenirMembre(qui, { titre: `{A}, Lamia t’offre un cadeau`, texte: `${p.name} : c’est un cadeau de Lamia.${physique ? ' Il part bientôt à ton adresse.' : ' Lamia te l’envoie très vite.'}${mot ? `\n\n${mot}` : ''}`, bouton: 'Mon espace' }).catch(() => {});
    return json({ ok: true, commande: order.order_number });
  }
  if (action === 'annonce_cockpit_stats') {
    // 1,3 s de calcul en base : gardé 5 minutes (8 déc. 2026).
    const cache = await enCacheHorodate('cockpit-horodate-v1', async () => { const r = await call('/rest/v1/rpc/cockpit_stats', { method: 'POST', body: '{}' }); return r.ok ? r.json() : null; }, 5 * 60e3, now);
    if (!cache?.valeur) return json({ error: 'lecture' }, 502);
    return json({ ok: true, stats: cache.valeur, calcule_at: cache.calcule_at });
  }
  // Profils qui n'ont pas leurs photos : combien, et notification dans l'application (une fois par personne, à la demande de Lamia).
  // Déclaration de bonne foi : qui ne l'a pas encore acceptée, et la notification envoyée à la demande de Lamia (une fois par personne, par lots).
  if (action === 'annonce_relance_sincerite') {
    const profils = await read('/rest/v1/annonces?status=in.(a_verifier,publiee)&test=eq.false&user_id=not.is.null&select=ref,user_id,email,genre,prenom&limit=5000').catch(() => []);
    const fiches = await read('/rest/v1/profils_outil?user_id=not.is.null&retire_at=is.null&select=ref,user_id&limit=5000').catch(() => []);
    const ok = await read('/rest/v1/declarations_sincerite?select=user_id&limit=20000').catch(() => null);
    if (!ok) return json({ error: 'lecture' }, 502);
    const faitsPar = new Set(ok.map((x) => x.user_id)), vus = new Set(), manquent = [];
    for (const m of [...profils, ...fiches]) { if (vus.has(m.user_id)) continue; vus.add(m.user_id); if (!faitsPar.has(m.user_id)) manquent.push(m); }
    const [reg] = await read('/rest/v1/platform_settings?key=eq.relance_sincerite&select=value').catch(() => []);
    const faits = reg?.value || {};
    const reste = manquent.filter((m) => !faits[m.user_id]);
    if (b.envoyer !== true) return json({ ok: true, membres: vus.size, manquent: manquent.length, a_prevenir: reste.length });
    let notifies = 0;
    const lot = reste.slice(0, 40);
    for (const m of lot) {
      // Le message part dans les quatre langues du site : on ne connaît pas encore la langue de chacun. La déclaration, elle, s'affiche dans la sienne.
      const n = await pousserMembre(m.user_id, { titre: 'Lamia Femme Berbère', texte: 'Confirme ta bonne foi pour continuer · Confirm your good faith · أكّد حسن نيتك · Sentem tidet-ik', lien: '/mon-espace/#sincerite', tag: 'sincerite' }).catch(() => 0);
      if (n) notifies += 1;
      faits[m.user_id] = now().toISOString();
    }
    if (lot.length) await call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: 'relance_sincerite', value: faits }) });
    return json({ ok: true, traites: lot.length, notifies, a_prevenir: reste.length - lot.length });
  }
  // Profils incomplets (8 déc. 2026, texte validé par Lamia) : une seule notification par personne, téléphone et email.
  // Profils incomplets (8 déc. 2026, texte validé par Lamia) : une seule notification par personne, téléphone et email.
  // Seules les personnes vraiment prévenues sont notées ; un échec (email bloqué) est retenté, 3 fois au plus.
  // Envoi doux : 8 par heure, en journée (le passage horaire des matchs s'en charge).
  async function relanceIncomplets(envoyer) {
    const profils = (await read('/rest/v1/annonces?status=eq.publiee&test=eq.false&select=id,ref,user_id,email,genre,prenom,profil,recherche,situation,age_min,age_max,matching,fiche_ref,outil_id&limit=5000').catch(() => [])).filter((a) => incompletPourMatcher(a).length);
    const [reg] = await read('/rest/v1/platform_settings?key=eq.relance_incomplets&select=value').catch(() => []);
    const faits = reg?.value || {};
    const essais = faits._essais || {};
    const reste = profils.filter((a) => !faits[a.ref] && (essais[a.ref] || 0) < 3);
    if (!envoyer) return { ok: true, incomplets: profils.length, a_prevenir: reste.length };
    let notifies = 0;
    // Lamia, 9 déc. 2026 : ménager le quota d'emails. 8 personnes par heure au plus, entre 9 h et 21 h (heure de Paris).
    const heure = Number(new Intl.DateTimeFormat('fr-FR', { hour: 'numeric', hour12: false, timeZone: 'Europe/Paris' }).format(now()));
    const lot = heure >= 9 && heure < 21 ? reste.slice(0, 8) : [];
    for (const a of lot) {
      const r = await prevenirMembre(a, { titre: '{A}, ton profil TAYRI est presque prêt ✨', texte: 'Pour envoyer des cœurs et dire oui, il te manque quelques infos (ta présentation, ce que tu recherches, religion, études…). Ça prend 2 minutes : les autres ont besoin de te connaître un peu.', bouton: 'Compléter mon profil', lien: '/mon-espace/#completer', manuel: true }).catch(() => null);
      if (r?.notifications || r?.email_envoye) { notifies += 1; faits[a.ref] = now().toISOString(); } else essais[a.ref] = (essais[a.ref] || 0) + 1;
    }
    faits._essais = essais;
    if (lot.length) await call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: 'relance_incomplets', value: faits }) });
    return { ok: true, traites: lot.length, notifies, a_prevenir: Math.max(0, reste.length - notifies), incomplets: profils.length };
  }
  if (action === 'annonce_relance_incomplets') return json(await relanceIncomplets(b.envoyer === true));
  // Membres qui ne viennent plus (Lamia, 10 déc. 2026) : profil validé, ni connexion ni swipe depuis 14 jours.
  // Une relance par personne et par mois, d'abord celles qui ont des cœurs en attente. Push d'abord ; email
  // seulement sans téléphone abonné (règle de prevenirMembre). Budget partagé avec les profils incomplets :
  // 8 personnes par heure au plus, de 10 h à 20 h (heure de Paris).
  // Cœurs en attente (30 déc. 2026) : 94 % des cœurs restaient sans réponse. Les membres qui ont reçu un cœur et ne sont
  // pas venus depuis 2 jours sont prévenus, au plus tous les 3 jours, 5 par passage horaire, de 10 h à 20 h (notification d'abord).
  async function relanceCoeursAttente(budget = 5) {
    const heure = Number(new Intl.DateTimeFormat('fr-FR', { hour: 'numeric', hour12: false, timeZone: 'Europe/Paris' }).format(now()));
    if (heure < 10 || heure >= 20 || budget <= 0) return { envoyes: 0 };
    const [attente, [reg]] = await Promise.all([
      read('/rest/v1/annonce_interets?statut=eq.a_traiter&reponse=is.null&reciproque=eq.false&select=cible_ref,annonces!inner(status,test,pause_at)&annonces.status=eq.publiee&annonces.test=eq.false&limit=20000').catch(() => null),
      read('/rest/v1/platform_settings?key=eq.relance_coeurs_attente&select=value').catch(() => []),
    ]);
    if (!attente) return { envoyes: 0, error: 'lecture' };
    const nb = new Map(); for (const x of attente) if (!x.annonces?.pause_at) nb.set(Number(x.cible_ref), (nb.get(Number(x.cible_ref)) || 0) + 1);
    if (!nb.size) return { envoyes: 0 };
    const deux = now().getTime() - 2 * 864e5, trois = now().getTime() - 3 * 864e5;
    const faits = reg?.value || {};
    const cibles = (await read(`/rest/v1/annonces?ref=in.(${[...nb.keys()].filter((r) => r < REF_OUTIL).slice(0, 800).join(',') || 0})&status=eq.publiee&test=eq.false&pause_at=is.null&bloque_at=is.null&user_id=not.is.null&select=id,ref,prenom,genre,email,user_id,vu_at&limit=1000`).catch(() => []))
      .filter((a) => (!a.vu_at || new Date(a.vu_at).getTime() < deux) && !(faits[a.ref] && new Date(faits[a.ref]).getTime() > trois))
      .sort((x, y) => (nb.get(y.ref) || 0) - (nb.get(x.ref) || 0)).slice(0, budget);
    for (const a of cibles) {
      const n = nb.get(a.ref) || 1;
      await prevenirMembre(a, { titre: n > 1 ? `{A}, ${n} personnes attendent ta réponse 💌` : '{A}, quelqu’un attend ta réponse 💌', texte: `${n > 1 ? `${n} personnes t’ont` : 'Une personne t’a'} envoyé un cœur. Va dans Découvrir pour répondre : si c’est réciproque, votre discussion s’ouvre.`, bouton: 'Répondre', lien: '/rencontres/swipe/' }).catch(() => {});
      faits[a.ref] = now().toISOString();
    }
    if (cibles.length) {
      const garde = Object.fromEntries(Object.entries(faits).filter(([, d]) => new Date(d).getTime() > now().getTime() - 30 * 864e5));
      await call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: 'relance_coeurs_attente', value: garde, updated_at: now().toISOString() }) }).catch(() => {});
    }
    return { envoyes: cibles.length };
  }
  async function relanceInactifs(envoyer, budget = 8) {
    const quatorze = new Date(now().getTime() - 14 * 864e5).toISOString();
    const ann = await read('/rest/v1/annonces?status=eq.publiee&test=eq.false&pause_at=is.null&bloque_at=is.null&user_id=not.is.null&select=id,ref,user_id,email,genre,prenom&limit=5000').catch(() => []);
    const [recents, passes, attente, [reg]] = await Promise.all([
      read(`/rest/v1/annonce_interets?created_at=gte.${encodeURIComponent(quatorze)}&select=demandeur_id&limit=20000`).catch(() => null),
      read(`/rest/v1/annonce_passes?created_at=gte.${encodeURIComponent(quatorze)}&select=demandeur_id&limit=20000`).catch(() => null),
      read('/rest/v1/annonce_interets?statut=eq.a_traiter&select=cible_ref&limit=20000').catch(() => []),
      read('/rest/v1/platform_settings?key=eq.relance_inactifs&select=value').catch(() => []),
    ]);
    if (!recents || !passes) return { ok: false, error: 'lecture' };
    const actifs = new Set([...recents, ...passes].map((x) => x.demandeur_id));
    const coeurs = new Map();
    for (const x of attente) coeurs.set(Number(x.cible_ref), (coeurs.get(Number(x.cible_ref)) || 0) + 1);
    const faits = reg?.value || {};
    const mois = now().getTime() - 30 * 864e5;
    const candidats = ann.filter((a) => !actifs.has(a.id) && !(faits[a.ref] && new Date(faits[a.ref]).getTime() > mois));
    // La dernière connexion vient du compte : une seule lecture admin par candidat, seulement pour le lot.
    candidats.sort((x, y) => (coeurs.get(y.ref) || 0) - (coeurs.get(x.ref) || 0));
    if (!envoyer) return { ok: true, a_relancer: candidats.length, avec_coeurs: candidats.filter((a) => coeurs.get(a.ref)).length };
    const heure = Number(new Intl.DateTimeFormat('fr-FR', { hour: 'numeric', hour12: false, timeZone: 'Europe/Paris' }).format(now()));
    if (heure < 10 || heure >= 20 || budget <= 0) return { ok: true, traites: 0, notifies: 0, a_relancer: candidats.length };
    let traites = 0, notifies = 0;
    for (const a of candidats) {
      if (traites >= budget) break;
      const u = await call(`/auth/v1/admin/users/${a.user_id}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (!u) continue;
      if (new Date(u.last_sign_in_at || u.created_at || 0).toISOString() > quatorze) { faits[a.ref] = now().toISOString(); continue; }
      traites += 1;
      const n = coeurs.get(a.ref) || 0;
      const msg = n
        ? { titre: n > 1 ? `{A}, ${n} personnes t’ont envoyé un cœur 💌` : '{A}, quelqu’un t’a envoyé un cœur 💌', texte: n > 1 ? `${n} personnes ont choisi ton profil et attendent ta réponse. Viens les découvrir : si c’est réciproque, votre discussion s’ouvre.` : 'Une personne a choisi ton profil et attend ta réponse. Viens la découvrir : si c’est réciproque, votre discussion s’ouvre.', bouton: 'Voir qui m’a choisi·e', lien: '/mon-espace/#interets' }
        : { titre: '{A}, de nouveaux profils t’attendent sur TAYRI', texte: 'Des personnes sérieuses se sont inscrites depuis ta dernière visite. Prends deux minutes pour les découvrir : ton prochain match est peut-être là.', bouton: 'Découvrir les profils', lien: '/rencontres/swipe/' };
      const r = await prevenirMembre({ ...a, email: a.email || u.email }, msg).catch(() => null);
      if (r?.notifications || r?.email_envoye) notifies += 1;
      faits[a.ref] = now().toISOString();
    }
    await call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: 'relance_inactifs', value: faits }) }).catch(() => {});
    return { ok: true, traites, notifies, a_relancer: Math.max(0, candidats.length - traites) };
  }
  // Miniatures pour la liste « Profils et membres » (Lamia, 13 déc. 2026) : la 1re photo de chaque profil demandé, lien de 1 h.
  if (action === 'annonce_photos_miniatures') {
    const refs = [...new Set((Array.isArray(b.refs) ? b.refs : []).map(Number).filter((r) => Number.isInteger(r) && r > 0 && r < REF_OUTIL))].slice(0, 60);
    if (!refs.length) return json({ ok: true, photos: {} });
    try {
      const ann = await lirePhotosAdmin(`/rest/v1/annonces?ref=in.(${refs.join(',')})&select=id,ref`);
      if (!ann.length) return json({ ok: true, photos: {} });
      const files = await lirePhotosAdmin(`/rest/v1/annonce_files?annonce_id=in.(${ann.map((a) => a.id).join(',')})&kind=eq.photo&select=annonce_id,storage_path,position,mime&order=position.asc`);
      const premiere = new Map();
      for (const f of files) if (!premiere.has(f.annonce_id) && !/hei[cf]/i.test(f.mime || '')) premiere.set(f.annonce_id, f);
      const urls = await liensLecture([...premiere.values()], 3600, { strict: true });
      const photos = {};
      for (const a of ann) { const f = premiere.get(a.id); if (f && urls[f.storage_path]) photos[a.ref] = urls[f.storage_path]; }
      return json({ ok: true, photos });
    } catch { return json({ error: 'photos_indisponibles' }, 503); }
  }
  if (action === 'annonce_relance_inactifs') return json(await relanceInactifs(b.envoyer === true, Math.min(Number(b.budget) || 8, 8)));
  if (action === 'annonce_relance_medias') {
    const profils = await read('/rest/v1/annonces?status=in.(a_verifier,publiee)&test=eq.false&user_id=not.is.null&select=id,ref,user_id,genre,prenom,photos_moderation&limit=5000').catch(() => []);
    const fichiers = await read('/rest/v1/annonce_files?kind=in.(photo,video)&select=annonce_id,kind&limit=20000').catch(() => null);
    if (!fichiers) return json({ error: 'lecture' }, 502);
    const parProfil = new Map();
    for (const f of fichiers) parProfil.set(f.annonce_id, [...(parProfil.get(f.annonce_id) || []), f]);
    const sansMedias = profils.filter((a) => !correctionPhotosEnCours(a) && a.photos_moderation?.dispense !== true && !mediasSuffisants(parProfil.get(a.id) || []));
    // Fiches du live confirmées avec un compte, mais sans profil encore créé sur le site : aucune photo non plus.
    const fiches = await read('/rest/v1/profils_outil?user_id=not.is.null&confirme_at=not.is.null&retire_at=is.null&select=ref,user_id&limit=5000').catch(() => []);
    const avecProfil = new Set(profils.map((a) => a.user_id));
    for (const f of fiches) if (!avecProfil.has(f.user_id)) { avecProfil.add(f.user_id); sansMedias.push({ ref: f.ref, user_id: f.user_id }); }
    const [reg] = await read('/rest/v1/platform_settings?key=eq.relance_medias&select=value').catch(() => []);
    const faits = reg?.value || {};
    const reste = sansMedias.filter((a) => !faits[a.ref]);
    if (b.envoyer !== true) return json({ ok: true, manquent: sansMedias.length, a_prevenir: reste.length });
    let notifies = 0;
    const lot = reste.slice(0, 40);
    for (const a of lot) {
      const n = await pousserMembre(a.user_id, { titre: '{A}, il manque tes photos', texte: 'Ajoute 2 photos de toi pour continuer à swiper et pouvoir répondre. Elles restent privées.', lien: '/mon-espace/#photos', tag: 'photos' }).catch(() => 0);
      if (n) notifies += 1;
      faits[a.ref] = now().toISOString();
    }
    if (lot.length) await call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: 'relance_medias', value: faits }) });
    return json({ ok: true, traites: lot.length, notifies, a_prevenir: reste.length - lot.length, manquent: sansMedias.length });
  }
  // Cartographie de l'activité et réglages du pilote automatique (tableau de bord de Lamia).
  if (action === 'annonce_pilote') {
    const op = clean(b.op, 20);
    if (op === 'reglages') {
      await noterPilote({ actif: b.actif !== false, parPersonne: Number(b.parPersonne) || PILOTE_DEFAUT.parPersonne, scoreMin: Number.isFinite(Number(b.scoreMin)) ? Number(b.scoreMin) : PILOTE_DEFAUT.scoreMin });
    } else if (op === 'lancer') {
      const r = await piloteAuto({ proposer: true });
      return json({ ok: true, lance: r, ...(await carteActivite()) });
    } else if (op === 'valider_tout') {
      // Jamais de profil incomplet validé : les complets sont validés, les autres reçoivent ce qui leur manque
      // (validation automatique dès qu'ils l'ajoutent). Ensuite, les « oui » réciproques débloqués se font tout seuls.
      const avant = (await read('/rest/v1/annonces?status=eq.a_verifier&test=eq.false&select=id').catch(() => [])).length;
      await diagnostiquerEnAttente().catch(() => ({}));
      const apres = (await read('/rest/v1/annonces?status=eq.a_verifier&test=eq.false&select=id').catch(() => [])).length;
      const relances = await relancerIncomplets({ force: true }).catch(() => 0);
      const relations = await miseEnRelationAuto().catch(() => []);
      return json({ ok: true, valides: avant - apres, relances, relations: relations.length, ...(await carteActivite()) });
    } else if (op === 'dematcher') {
      const id = clean(b.id, 40);
      if (!UUID.test(id)) return json({ error: 'bad_request' }, 400);
      // Annulé par Lamia : la discussion se ferme, chacun retrouve sa place, et ce match ne compte pas
      // (il n'apparaît plus comme un match terminé : « Annulée par Lamia » chez les deux).
      const [it] = await read(`/rest/v1/annonce_interets?id=eq.${id}&select=cible_ref,annonces!inner(ref)`).catch(() => []);
      await appliquerStatut(id, 'dematche');
      await patch('annonce_interets', `id=eq.${id}`, { statut: 'pas_compatible', annule_motif: 'lamia', updated_at: now().toISOString() }).catch(() => {});
      // Le cœur dans l'autre sens (les deux s'étaient choisis) est annulé aussi : un seul match, une seule ligne (15 déc. 2026).
      if (it?.annonces?.ref && it.cible_ref < REF_OUTIL) {
        const [autre] = await read(`/rest/v1/annonces?ref=eq.${it.cible_ref}&select=id`).catch(() => []);
        if (autre) await patch('annonce_interets', `demandeur_id=eq.${autre.id}&cible_ref=eq.${it.annonces.ref}&statut=eq.mis_en_relation`, { statut: 'pas_compatible', annule_motif: 'lamia', updated_at: now().toISOString() }).catch(() => {});
      }
    } else if (op === 'matcher') {
      // Mise en relation à la main par Lamia : deux numéros, avec ou sans demande. Elle passe avant les limites de formule.
      const x = Number.parseInt(b.a, 10), y = Number.parseInt(b.b, 10);
      if (!(x > 0) || !(y > 0) || x === y) return json({ error: 'numeros_invalides', message: 'Écris deux numéros de profil différents.' }, 400);
      const paire = await comptesReelsPaire(x, y); if (paire.erreur) return paire.erreur;
      // La demande part d'un profil du site (une fiche du live ne peut qu'être la cible).
      let [p, q] = x < REF_OUTIL ? [x, y] : y < REF_OUTIL ? [y, x] : [null, null];
      // Lamia matche qui elle veut (8 déc. 2026). Deux fiches du live : si l'une a un compte avec un profil, on part de ce profil ;
      // les deux comptes doivent avoir un profil du site avant de créer l'intérêt.
      if (!p) {
        const fs = await read(`/rest/v1/profils_outil?ref=in.(${x},${y})&select=ref,user_id,lien_reseau,retire_at,effacement_at`).catch(() => []);
        const fx = fs.find((f) => f.ref === x), fy = fs.find((f) => f.ref === y);
        if (!fx || !fy || fx.retire_at || fx.effacement_at || fy.retire_at || fy.effacement_at) return json({ error: 'profil_absent', message: `La fiche n° ${!fx || fx.retire_at || fx.effacement_at ? x : y} n’est pas sur le site (ou a été retirée).` }, 404);
        const users = [fx.user_id, fy.user_id].filter(Boolean);
        const liees = users.length ? await read(`/rest/v1/annonces?user_id=in.(${users.join(',')})&status=in.(publiee,a_verifier)&select=ref,user_id&order=ref.asc`).catch(() => []) : [];
        const ax = liees.find((a) => a.user_id === fx.user_id), ay = liees.find((a) => a.user_id === fy.user_id);
        if (ax) [p, q] = [ax.ref, y]; else if (ay) [p, q] = [ay.ref, x];
        else {
          return json({ error: 'profil_requis', message: 'Un profil lié au compte est nécessaire pour ouvrir cette mise en relation.' }, 409);
        }
      }
      const [a] = await read(`/rest/v1/annonces?ref=eq.${p}&select=id,ref,prenom,status`).catch(() => []);
      if (!a) return json({ error: 'profil_absent', message: `Le profil n° ${p} n’existe pas (ou a été supprimé).` }, 404);
      // Lamia passe avant la validation : seuls les profils retirés ou supprimés sont refusés.
      if (!['publiee', 'a_verifier'].includes(a.status)) return json({ error: 'profil_non_verifie', message: `Le profil n° ${p} est retiré : remets-le en ligne d’abord.` }, 409);
      let cibleSite = null;
      if (q < REF_OUTIL) {
        const [c] = await read(`/rest/v1/annonces?ref=eq.${q}&select=id,ref,status`).catch(() => []);
        if (!c) return json({ error: 'profil_absent', message: `Le profil n° ${q} n’existe pas (ou a été supprimé).` }, 404);
        if (!['publiee', 'a_verifier'].includes(c.status)) return json({ error: 'profil_non_verifie', message: `Le profil n° ${q} est retiré : remets-le en ligne d’abord.` }, 409);
        cibleSite = c;
      } else {
        const [f] = await read(`/rest/v1/profils_outil?ref=eq.${q}&select=ref,retire_at,effacement_at`).catch(() => []);
        if (!f || f.retire_at || f.effacement_at) return json({ error: 'profil_absent', message: `La fiche n° ${q} n’est pas sur le site (ou a été retirée).` }, 404);
      }
      // Déjà ensemble ?
      const demandes = await read(`/rest/v1/annonce_interets?demandeur_id=eq.${a.id}&cible_ref=eq.${q}&select=id,statut`);
      if (cibleSite) demandes.push(...await read(`/rest/v1/annonce_interets?demandeur_id=eq.${cibleSite.id}&cible_ref=eq.${p}&select=id,statut`));
      const chats = demandes.length ? await read(`/rest/v1/discussions?interet_id=in.(${demandes.map(i => i.id).join(',')})&select=interet_id,ferme_at,dematch_at,close_raison,signalee_at`) : [];
      const enCours = chats.find(d => !d.dematch_at && !d.close_raison && !d.signalee_at && new Date(d.ferme_at) > now());
      const deja = demandes.find(i => i.id === enCours?.interet_id) || demandes[0];
      // L'ancien statut peut être resté « mis en relation » alors que le chat est fermé.
      // L'ouverture vérifie la discussion réelle et rend les tentatives répétées idempotentes.
      let id = deja?.id;
      if (id) await patch('annonce_interets', `id=eq.${id}`, { via: 'lamia_main', reciproque: true, reponse: 'oui', repondu_at: now().toISOString() });
      else {
        id = (await insert('annonce_interets', { demandeur_id: a.id, cible_ref: q, via: 'lamia_main', reciproque: true, reponse: 'oui', repondu_at: now().toISOString() }).catch(() => null))?.id;
        if (!id) return json({ error: 'temporary_failure', message: 'La demande n’a pas pu être créée. Réessaie.' }, 502);
      }
      const r = await appliquerStatut(id, 'mis_en_relation', { force: true });
      if (r.error) return json({ error: r.error, message: r.error === 'discussion_indisponible' ? 'L’ouverture de la discussion n’a pas pu être confirmée. Aucune notification de nouveau match n’a été envoyée. Réessaie dans un instant.' : 'La mise en relation n’a pas pu se faire. Réessaie.' }, 409);
      await journaliser({ titre: `Mise en relation par Lamia · n° ${p} ↔ n° ${q}`, lignes: ['Faite à la main depuis le tableau de bord (discussion de 14 jours ouverte si les deux ont un compte).'], lien: '/tableau-de-bord#activite', categorie: 'reciproque' }, { call, read }).catch(() => {});
      return json({ ok: true, fait: `n° ${p} ↔ n° ${q}`, discussion: r.discussion, notifications: r.notifications, statut: await statutProfil(x), ...(await carteActivite()) });
    } else if (op === 'notifier_match') {
      if (!admin) return json({error:'forbidden'},403);
      const id = clean(b.id,40);
      if (!UUID.test(id)) return json({error:'bad_request'},400);
      const [d] = await read(`/rest/v1/discussions?id=eq.${id}&select=id,interet_id,a_ref,b_ref,a_user,b_user,ferme_at,dematch_at,close_raison,signalee_at`);
      if (!d || d.dematch_at || d.close_raison || d.signalee_at || new Date(d.ferme_at) <= now()) return json({error:'discussion_fermee',message:'Cette discussion n’est pas ouverte.'},409);
      const [i] = await read(`/rest/v1/annonce_interets?id=eq.${d.interet_id}&select=statut,via`);
      if (i?.statut !== 'mis_en_relation' || i.via !== 'lamia_main' || await blocageEntre({read},d.a_ref,d.b_ref)) return json({error:'match_non_notifiable'},409);
      const membres = await Promise.all([compteDeRef(d.a_ref),compteDeRef(d.b_ref)]);
      if (!membres[0] || membres[0].user_id !== d.a_user || !membres[1] || membres[1].user_id !== d.b_user) return json({error:'compte_indisponible'},409);
      const notifications=[];
      for (const m of membres) {
        notifications.push(await prevenirMembre(m,{titre:'{A}, ta discussion avec ton match est ouverte',texte:'Lamia vous a mis en relation. Retrouvez votre discussion privée dans ton espace pour faire connaissance.',bouton:'Ouvrir la discussion',lien:'/mon-espace/#discussion',prioritaire:true,evenement:`match:${d.id}`}));
      }
      return json({ok:true,notifications});
    } else if (op === 'forcer') {
      // Depuis « Bloqué » : une demande où les deux ont dit oui, mise en relation par Lamia malgré la limite.
      const id = clean(b.id, 40);
      if (!UUID.test(id)) return json({ error: 'bad_request' }, 400);
      let interet;
      try { [interet] = await read(`/rest/v1/annonce_interets?id=eq.${id}&select=cible_ref,annonces!inner(ref)`); }
      catch { return json({ error: 'temporary_failure' }, 503); }
      if (!interet?.annonces?.ref) return json({ error: 'not_found' }, 404);
      const paire = await comptesReelsPaire(interet.annonces.ref, interet.cible_ref); if (paire.erreur) return paire.erreur;
      const r = await appliquerStatut(id, 'mis_en_relation', { force: true });
      if (!r.error) await patch('annonce_interets', `id=eq.${id}`, { via: 'lamia_main' }).catch(() => {});
      if (r.error === 'profil_non_verifie') return json({ error: r.error, message: 'Un des deux profils n’est pas encore validé : valide-le d’abord dans « Profils à valider ».' }, 409);
      if (r.error) return json({ error: r.error, message: 'La mise en relation n’a pas pu se faire. Réessaie.' }, 409);
    } else if (op === 'statut') {
      const ref = Number.parseInt(b.ref, 10);
      if (!(ref > 0)) return json({ error: 'numeros_invalides', message: 'Écris un numéro de profil.' }, 400);
      return json({ ok: true, statut: await statutProfil(ref), ...(await carteActivite()) });
    } else if (op === 'retirer_proposition') {
      const id = clean(b.id, 40);
      if (!UUID.test(id)) return json({ error: 'bad_request' }, 400);
      const [x] = await read(`/rest/v1/propositions?id=eq.${id}&select=pour_ref,cible_ref`).catch(() => []);
      if (x) {
        // Lamia, 2 déc. 2026 : « Retirer ne fonctionne pas ». Seule la moitié sans réponse partait : quand l'un avait déjà dit oui,
        // la ligne restait « un oui, en attente de l'autre », et le pilote pouvait renvoyer la même proposition plus tard.
        // Maintenant la proposition disparaît pour les deux et ne revient plus.
        const del = await call(`/rest/v1/propositions?or=(and(pour_ref.eq.${x.pour_ref},cible_ref.eq.${x.cible_ref}),and(pour_ref.eq.${x.cible_ref},cible_ref.eq.${x.pour_ref}))`, { method: 'DELETE' }).catch(() => null);
        if (!del?.ok) return json({ error: 'temporary_failure', message: 'La proposition n’a pas pu être retirée. Réessaie.' }, 502);
        await noterRetrait(x.pour_ref, x.cible_ref);
      }
      return json({ ok: true, retiree: Boolean(x), ...(await carteActivite()) });
    }
    const refVu = Number.parseInt(b.ref, 10);
    return json({ ok: true, ...(refVu > 0 ? { statut: await statutProfil(refVu) } : {}), ...(await carteActivite()) });
  }
  // Où en est une personne : ses matchs en cours, ses demandes et propositions en attente. Pour Lamia, en clair.
  async function statutProfil(ref) {
    const site = ref < REF_OUTIL;
    const [p] = site ? await read(`/rest/v1/annonces?ref=eq.${ref}&select=id,ref,prenom,status,pause_at,user_id,fiche_ref`).catch(() => []) : await read(`/rest/v1/profils_outil?ref=eq.${ref}&select=ref,user_id,retire_at,pause_at`).catch(() => []);
    if (!p) return { ref, existe: false };
    const refs = site ? await refsDe(p).catch(() => [ref]) : [ref];
    const liste = [
      ...(site ? await read(`/rest/v1/annonce_interets?demandeur_id=eq.${p.id}&select=id,cible_ref,statut,reciproque,reponse,updated_at`).catch(() => []) : []).map((i) => ({ ...i, avec: i.cible_ref })),
      ...(await read(`/rest/v1/annonce_interets?cible_ref=in.(${refs.join(',')})&select=id,cible_ref,statut,reciproque,reponse,updated_at,annonces!inner(ref)`).catch(() => [])).map((i) => ({ ...i, avec: i.annonces.ref })),
    ];
    const discs = liste.length ? await read(`/rest/v1/discussions?interet_id=in.(${liste.map((i) => i.id).join(',')})&select=interet_id,ferme_at,dematch_at,a_numero,b_numero,close_raison`) : [];
    const t = now();
    const etat = (i) => etatRelation(i, discs, t);
    const props = await read(`/rest/v1/propositions?or=(pour_ref.in.(${refs.join(',')}),cible_ref.in.(${refs.join(',')}))&reponse=is.null&select=id`).catch(() => []);
    return {
      ref, existe: true, prenom: p.prenom || '', fiche: !site,
      profil: site ? ({ publiee: 'validé', a_verifier: 'à valider', brouillon: 'pas fini', refusee: 'à corriger', retiree: 'retiré' })[p.status] || p.status : p.retire_at ? 'fiche retirée' : 'fiche du live',
      compte: Boolean(p.user_id), pause: Boolean(p.pause_at),
      matchs: liste.filter((i) => etat(i).actif).map((i) => ({ id: i.id, avec: i.avec, depuis: i.updated_at, etat: etat(i).libelle })),
      reciproques: liste.filter((i) => ['a_traiter', 'en_reserve'].includes(i.statut) && (i.reciproque || i.reponse === 'oui') && i.reponse !== 'non').map((i) => ({ id: i.id, avec: i.avec })),
      demandes: liste.filter((i) => i.statut === 'a_traiter').length,
      reserve: liste.filter((i) => i.statut === 'en_reserve').length,
      termines: liste.filter((i) => ['termine', 'au_revoir'].includes(etat(i).code)).length,
      sans_discussion: liste.filter((i) => etat(i).code === 'a_ouvrir').length,
      propositions: props.length,
    };
  }
  async function carteActivite() {
    const reglages = await reglagesPilote();
    const [props, interets, discs, annonces, fiches] = await Promise.all([
      read('/rest/v1/propositions?select=id,pour_ref,cible_ref,reponse,potentiel,auto,created_at,repondu_at&order=created_at.desc&limit=2000').catch(() => []),
      // Toutes les demandes (2 796 le 17 nov.), page par page : la base s'arrête à 1000 lignes par lecture.
      lireTout('/rest/v1/annonce_interets?select=id,cible_ref,statut,reciproque,reponse,via,created_at,updated_at,annonces!inner(ref,prenom,status,en_match,pause_at)&order=updated_at.desc,id').catch(() => []),
      read('/rest/v1/discussions?select=interet_id,a_ref,b_ref,ouverte_at,ferme_at,dematch_at,a_numero,b_numero,close_raison,signalee_at'),
      read('/rest/v1/annonces?status=in.(a_verifier,publiee,brouillon)&test=eq.false&select=ref,prenom,status,user_id,en_match,pause_at').catch(() => []),
      read('/rest/v1/profils_outil?select=ref,user_id,retire_at,pause_at,effacement_at').catch(() => []),
    ]);
    const nom = new Map(annonces.map((a) => [a.ref, a.prenom || `n° ${a.ref}`]));
    const parRef = new Map(annonces.map((a) => [a.ref, a])), ficheDe = new Map(fiches.map((f) => [f.ref, f]));
    const n = (ref) => `${nom.get(ref) || (ref >= REF_OUTIL ? 'fiche' : 'profil')} n° ${ref}`;
    const discDe = new Map(discs.map((d) => [d.interet_id, d]));
    const t = now();
    const enCours = await matchsEnCoursParPersonne().catch(() => null);
    const rel = interets.filter((i) => i.statut === 'mis_en_relation' || i.statut === 'dematche').map((i) => {
      const d = discDe.get(i.id);
      const reel = etatRelation(i, discs, t);
      const etat = `${reel.libelle}${d?.signalee_at ? ' · signalée' : ''}${d?.a_numero && d.b_numero ? ' · numéros échangés' : ''}`;
      return { id: i.id, a: n(i.annonces.ref), b: n(i.cible_ref), le: i.updated_at, etat, actif: reel.actif, reciproque: Boolean(i.reciproque || i.reponse === 'oui'), discussion: Boolean(d && !d.close_raison && !d.dematch_at && new Date(d.ferme_at) > t), a_matchs: enCours?.deRef(i.annonces.ref) || 0, b_matchs: enCours?.deRef(i.cible_ref) || 0 };
    });
    const vus = new Set(), paires = [];
    for (const p of props) {
      const k = [p.pour_ref, p.cible_ref].sort().join('-');
      if (vus.has(k)) continue; vus.add(k);
      const inv = props.find((q) => q.pour_ref === p.cible_ref && q.cible_ref === p.pour_ref);
      const reps = [p.reponse, inv?.reponse];
      paires.push({ id: p.id, a: n(p.pour_ref), b: n(p.cible_ref), score: p.potentiel, auto: p.auto, le: p.created_at, etat: reps.includes('non') ? 'refusé' : reps.every((r) => r === 'oui') ? 'les deux ont dit oui' : reps.includes('oui') ? 'un oui, en attente de l’autre' : 'en attente des deux' });
    }
    const aTraiter = interets.filter((i) => i.statut === 'a_traiter');
    // Chiffres vérifiés sur la base le 2 déc. 2026 (Lamia : « ces chiffres ne sont pas vrais ») :
    // - une personne avec une annonce ET une fiche du live comptait deux fois dans « joignables » (414 au lieu de 326) ;
    // - « numéros échangés » cherchait un libellé exact qui n'existait jamais (toujours 0) ;
    // - les demandes en attente comptaient aussi celles vers des profils supprimés, qui n'auront jamais de réponse.
    const comptes = new Set([...annonces.filter((a) => a.user_id).map((a) => a.user_id), ...fiches.filter((f) => f.user_id && !f.retire_at).map((f) => f.user_id)]);
    const discOuverte = (d) => !d.close_raison && !d.dematch_at && new Date(d.ferme_at) > t;
    const annonceVivante = (a) => Boolean(a && ['publiee', 'a_verifier'].includes(a.status) && !a.pause_at);
    const ficheVivante = (f) => Boolean(f && !f.retire_at && !f.effacement_at && !f.pause_at);
    const demandeVivante = (i) => annonceVivante(parRef.get(i.annonces.ref)) && (i.cible_ref < REF_OUTIL ? annonceVivante(parRef.get(i.cible_ref)) : ficheVivante(ficheDe.get(i.cible_ref)));
    const vivantes = aTraiter.filter(demandeVivante);
    // La personne visée peut-elle répondre ? Une fiche du live sans compte ne voit pas ses cœurs tant qu'elle n'a pas rejoint l'appli
    // (vérifié le 2 déc. 2026 : environ 1 500 des 1 900 demandes en attente, vers 240 fiches).
    const versFicheSansCompte = (i) => i.cible_ref >= REF_OUTIL && !ficheDe.get(i.cible_ref)?.user_id;
    const versFiches = vivantes.filter(versFicheSansCompte);
    const enRelationIds = new Set(interets.filter((i) => i.statut === 'mis_en_relation').map((i) => i.id));
    return {
      reglages,
      chiffres: {
        profils_valides: annonces.filter((a) => a.status === 'publiee').length, profils_a_verifier: annonces.filter((a) => a.status === 'a_verifier').length, profils_inacheves: annonces.filter((a) => a.status === 'brouillon').length,
        comptes_joignables: comptes.size,
        propositions: paires.length, propositions_attente: paires.filter((p) => p.etat.startsWith('en attente') || p.etat.startsWith('un oui')).length, propositions_oui: paires.filter((p) => p.etat === 'les deux ont dit oui').length, propositions_non: paires.filter((p) => p.etat === 'refusé').length,
        demandes_attente: vivantes.length - versFiches.length, demandes_fiches: versFiches.length, demandes_fiches_personnes: new Set(versFiches.map((i) => i.cible_ref)).size, demandes_sans_suite: aTraiter.length - vivantes.length, demandes_reciproques: vivantes.filter((i) => i.reciproque || i.reponse === 'oui').length, refus: interets.filter((i) => i.statut === 'pas_compatible').length,
        // Une paire = une mise en relation, même si leurs deux demandes existent ; numéros échangés depuis le début.
        en_relation: new Set(discs.filter((d) => discOuverte(d) && enRelationIds.has(d.interet_id)).map((d) => (d.a_ref && d.b_ref ? clePaire(d.a_ref, d.b_ref) : `i:${d.interet_id}`))).size, numeros: discs.filter((d) => d.a_numero && d.b_numero).length,
      },
      relations: [...rel.filter((r) => r.actif), ...rel.filter((r) => !r.actif).slice(0, 30)],
      propositions: paires.slice(0, 80),
      // Ce qui reste bloqué sans Lamia : réciproques dont un profil n'est pas validé ou déjà pris.
      en_attente: (await read('/rest/v1/annonces?status=eq.a_verifier&test=eq.false&select=id,ref,prenom,email,phone,matching&order=submitted_at.asc').catch(() => [])).map((a) => ({ ref: a.ref, prenom: a.prenom })),
      // Bloqué : seulement ce sur quoi Lamia peut agir, avec la vraie raison. Les profils en pause ou retirés n'y figurent plus
      // (les deux personnes sont prévenues automatiquement).
      bloques: aTraiter.filter((i) => i.reciproque || i.reponse === 'oui').map((i) => {
        const A = i.annonces, C = i.cible_ref < REF_OUTIL ? parRef.get(i.cible_ref) : ficheDe.get(i.cible_ref);
        const cAbsent = !C || (i.cible_ref < REF_OUTIL ? !['publiee', 'a_verifier'].includes(C.status) : Boolean(C.retire_at || C.effacement_at));
        if (!['publiee', 'a_verifier'].includes(A.status) || cAbsent || A.pause_at || C.pause_at) return null;
        const raison = A.status === 'a_verifier' ? `n° ${A.ref} : profil pas encore validé` : C.status === 'a_verifier' ? `n° ${i.cible_ref} : profil pas encore validé`
          : A.en_match ? `n° ${A.ref} a déjà son match en cours (formule pleine)` : C.en_match ? `n° ${i.cible_ref} a déjà son match en cours (formule pleine)`
            : 'en attente du prochain passage automatique';
        return { id: i.id, a: n(A.ref), b: n(i.cible_ref), raison };
      }).filter(Boolean).slice(0, 40),
    };
  }
  if (action === 'annonce_discussions_admin') return json({ ok: true, ...(await discussionsPourLamia({ read }, clean(b.id, 40) || null)) });
  if (action === 'annonce_discussion_lamia_ecrire') { const r = await lamiaEcrit({ read, insert, pousserMembre }, clean(b.id, 40), b.texte); return json(r, r.error ? 400 : 200); }
  if (action === 'outil_cle') return json({ error: 'liaison_pc_desactivee' }, 410);
  if (action === 'annonces_admin') {
    const list = await read('/rest/v1/annonces?status=in.(a_verifier,publiee,refusee)&select=*&order=submitted_at.desc&limit=100');
    const files = list.length ? await read(`/rest/v1/annonce_files?annonce_id=in.(${list.map((a) => a.id).join(',')})&select=id,annonce_id,kind,mime,storage_path,position`) : [];
    const urls = await liensLecture(files, 1800);
    const interets = list.length ? await read(`/rest/v1/annonce_interets?demandeur_id=in.(${list.map((a) => a.id).join(',')})&select=demandeur_id,cible_ref`).catch(() => []) : [];
    return json({ ok: true, annonces: list.map((a) => ({
      interets: interets.filter((x) => x.demandeur_id === a.id).map((x) => x.cible_ref),
      ...publique(a, files.filter((f) => f.annonce_id === a.id), urls), id: a.id, status: a.status, email: a.email, phone: a.phone, birth_date: a.birth_date,
      en_pause: Boolean(a.pause_at), submitted_at: a.submitted_at, identite_verifiee_at: a.identite_verifiee_at, note_lamia: a.note_lamia, matching: a.matching || {}, exportee_at: a.exportee_at, nb_compatibles: a.nb_compatibles, resultat_envoye_at: a.resultat_envoye_at, anonyme_ok: a.anonyme_ok, visible_anonyme: a.visible_anonyme, photo_partage: Boolean(a.photo_partage), test: Boolean(a.test), matchs_bonus: a.matchs_bonus || 0, live_declare: a.live_declare, outil_lie: Boolean(a.outil_id), compte: Boolean(a.user_id), en_match: a.en_match, modifiee_at: a.modifiee_at,
      identite: files.filter((f) => f.annonce_id === a.id && f.kind === 'identite').map((f) => ({ mime: f.mime, url: urls[f.storage_path] || null }))[0] || null,
    })) });
  }
  if (action === 'matchs_demandes') {
    // « Matchs en cours » (Lamia, 15 nov. 2026) : seulement les matchs actifs, tous, sans la limite des 300 dernières demandes.
    const seulsEnCours = b.statut === 'mis_en_relation';
    const list = await read(`/rest/v1/annonce_interets?select=id,cible_ref,statut,created_at,updated_at,reciproque,via,annonces!inner(id,ref,prenom,genre,birth_date,ville,pays,status,matching,age_min,age_max)${seulsEnCours ? '&statut=eq.mis_en_relation' : ''}&order=created_at.desc&limit=${seulsEnCours ? 1000 : 300}`);
    const refs = [...new Set(list.map((x) => x.cible_ref))];
    const cibles = refs.length ? await read(`/rest/v1/annonces?ref=in.(${refs.join(',')})&select=ref,prenom,genre,birth_date,ville,pays,status,matching,age_min,age_max`) : [];
    const fichesOutil = refs.some((r) => r >= REF_OUTIL) ? await read(`/rest/v1/profils_outil?ref=in.(${refs.filter((r) => r >= REF_OUTIL).join(',')})&select=ref,age,age_min,age_max,pays,religion,pratique,religion_recherche,pratique_recherche,enfants,situation,origine,mode_vie,etudes`).catch(() => []) : [];
    // Potentiel de chaque match demandé, pour choisir LA mise en relation à faire par personne.
    const pot = (x) => {
      const d = x.annonces, c = cibles.find((y) => y.ref === x.cible_ref), o = fichesOutil.find((y) => y.ref === x.cible_ref);
      if (!d || (!c && !o)) return null;
      const A = fichePotentiel(d, { age: ageAu(d.birth_date, now()) }), B = c ? fichePotentiel(c, { age: ageAu(c.birth_date, now()) }) : fichePotentiel(o, { outil: true });
      return potentiel(A, B, { a: `n° ${d.ref}`, b: `n° ${x.cible_ref}` });
    };
    const resume = (a) => a && ({ ref: a.ref, prenom: a.prenom, genre: a.genre, age: ageAu(a.birth_date, now()), ville: a.ville, pays: a.pays, status: a.status, contact: a.matching?.contactReseau || '' });
    const outils = await outilParRef(refs);
    const resumeOutil = (o) => o && ({ ref: o.ref, genre: o.genre, age: o.age, ville: '', pays: o.pays || '' });
    const so = await scoresOutil(list.map((x) => [x.annonces?.ref, x.cible_ref]));
    const potFinal = (x) => { const o = so(x.annonces?.ref, x.cible_ref); const simple = pot(x); return o ? { score: o.score, niveau: o.niveau, outil: true, forts: simple?.forts || [], vigilance: simple?.vigilance || [] } : simple ? { ...simple, provisoire: true } : null; };
    // Pour jauger chaque personne : ce que Lamia lui a proposé, et les meilleurs scores de l'outil pas encore demandés ni proposés.
    const demandeurs = [...new Set(list.map((x) => x.annonces?.ref).filter(Boolean))];
    const props = demandeurs.length ? await read(`/rest/v1/propositions?pour_ref=in.(${demandeurs.join(',')})&select=pour_ref,cible_ref,reponse,created_at`).catch(() => []) : [];
    const meilleurs = demandeurs.length ? await read(`/rest/v1/scores_outil?a_ref=in.(${demandeurs.join(',')})&select=a_ref,b_ref,score,niveau&order=score.desc&limit=600`).catch(() => []) : [];
    const enCours = await matchsEnCoursParPersonne().catch(() => null);
    const parPersonne = Object.fromEntries(demandeurs.map((r) => {
      const deja = new Set([...list.filter((x) => x.annonces?.ref === r).map((x) => x.cible_ref), ...props.filter((p) => p.pour_ref === r).map((p) => p.cible_ref)]);
      return [r, { matchs_en_cours: enCours?.deRef(r) || 0, proposes: props.filter((p) => p.pour_ref === r).map((p) => ({ ...p, score: so(r, p.cible_ref)?.score ?? null })), suggestions: meilleurs.filter((m) => m.a_ref === r && !deja.has(m.b_ref)).slice(0, 5).map((m) => ({ ref: m.b_ref, score: m.score, niveau: m.niveau })) }];
    }));
    return json({ ok: true, personnes: parPersonne, demandes: list.map((x) => ({ id: x.id, statut: x.statut, created_at: x.created_at, updated_at: x.updated_at || null, reciproque: Boolean(x.reciproque), reponse: x.reponse || null, cible_compte: x.cible_ref >= REF_OUTIL ? Boolean(outils.find((o) => o.ref === x.cible_ref)?.user_id) : true, via: x.via, potentiel: potFinal(x), demandeur: resume(x.annonces), cible: resume(cibles.find((c) => c.ref === x.cible_ref)) || resumeOutil(outils.find((o) => o.ref === x.cible_ref)) || { ref: x.cible_ref } })) });
  }
  // File de demandes à transmettre : les fiches du live sans compte ne voient pas
  // les cœurs reçus. La file relit les demandes et les profils pour écarter un retrait,
  // une annulation, un blocage ou une fiche qui vient de rejoindre l'application.
  async function matchsARelayer(id = null) {
    const [fiches, interets, suivis] = await Promise.all([
      lireTout('/rest/v1/profils_outil?user_id=is.null&visible=eq.true&retire_at=is.null&effacement_at=is.null&bloque_at=is.null&pause_at=is.null&select=ref,user_id,visible,retire_at,effacement_at,bloque_at,pause_at,lien_reseau&order=ref'),
      lireTout(`/rest/v1/annonce_interets?${id ? `id=eq.${id}&` : ''}statut=in.(a_traiter,en_reserve)&cible_ref=gte.${REF_OUTIL}&select=id,cible_ref,statut,reponse,annule_motif,created_at,annonces!inner(id,ref,user_id,fiche_ref,prenom,genre,birth_date,ville,pays,profil,recherche,status,test,pause_at,bloque_at)&order=id`),
      lireTout(`/rest/v1/platform_settings?key=like.${CLE_MATCH_RELAYE}*&select=key,value&order=key`),
    ]);
    const parRef = new Map(fiches.filter(ficheSansCompteActive).map((f) => [f.ref, f]));
    const demandes = interets.filter((i) => demandeActiveARelayer(i) && demandeurActif(i.annonces) && parRef.has(i.cible_ref));
    if (!demandes.length) return [];
    const refs = [...new Set(demandes.map((i) => i.cible_ref))];
    const contacts = [], blocages = [], familles = [];
    for (let offset = 0; offset < refs.length; offset += 100) {
      const lot = refs.slice(offset, offset + 100).join(',');
      contacts.push(...await read(`/rest/v1/contacts_lamia?ref=in.(${lot})&select=ref,reseau,pseudo`));
      blocages.push(...await lireTout(`/rest/v1/blocages?or=(auteur_ref.in.(${lot}),cible_ref.in.(${lot}))&select=auteur_ref,cible_ref&order=id`));
    }
    const users = [...new Set(demandes.map((i) => i.annonces.user_id).filter(Boolean))];
    for (let offset = 0; offset < users.length; offset += 100) familles.push(...await read(`/rest/v1/profils_outil?user_id=in.(${users.slice(offset, offset + 100).join(',')})&select=ref,user_id`));
    const contactsDe = new Map(contacts.map((c) => [c.ref, c]));
    const suiviDe = new Map(suivis.map((s) => [s.key.slice(CLE_MATCH_RELAYE.length), s.value?.transmis_at || null]));
    const out = [];
    for (const i of demandes) {
      const a = i.annonces, f = parRef.get(i.cible_ref);
      const mesRefs = new Set([a.ref, a.fiche_ref, ...familles.filter((x) => a.user_id && x.user_id === a.user_id).map((x) => x.ref)].filter(Boolean));
      if (mesRefs.has(f.ref) || blocages.some((x) => (mesRefs.has(x.auteur_ref) && x.cible_ref === f.ref) || (x.auteur_ref === f.ref && mesRefs.has(x.cible_ref)))) continue;
      const c = contactsDe.get(f.ref);
      const ancien = c?.pseudo ? `${c.reseau === 'tiktok' ? 'tiktok.com/@' : c.reseau === 'instagram' ? 'instagram.com/' : 'facebook.com/'}${c.pseudo}` : '';
      const contact = lienContact(normLien(f.lien_reseau) ? f.lien_reseau : ancien, '');
      out.push(presenterDemandeARelayer({ interet: i, demandeur: a, cible: f, contact, lien_fiche: lienFiche(f.ref), age: ageAu(a.birth_date, now()), sansContact, transmis_at: suiviDe.get(i.id) || null }));
    }
    return out.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')) || String(a.id).localeCompare(String(b.id)));
  }
  if (action === 'annonce_matchs_a_relayer') {
    if (!admin) return json({ error: 'forbidden' }, 403);
    const demandeOffset = b.offset === undefined ? 0 : b.offset;
    const limite = b.limite === undefined ? 20 : b.limite;
    const inclureTransmis = b.inclure_transmis === undefined ? false : b.inclure_transmis;
    if (!Number.isSafeInteger(demandeOffset) || demandeOffset < 0 || !Number.isInteger(limite) || limite < 1 || limite > 50 || typeof inclureTransmis !== 'boolean') return json({ error: 'bad_request' }, 400);
    try {
      const toutes = await matchsARelayer();
      const aTransmettre = toutes.filter((d) => !d.transmis_at);
      const filtrees = inclureTransmis ? toutes : aTransmettre;
      // Une demande transmise peut vider la dernière page ouverte. On revient
      // alors sur la dernière page disponible plutôt que de montrer une file vide.
      const offset = demandeOffset >= filtrees.length ? Math.max(0, Math.floor((filtrees.length - 1) / limite) * limite) : demandeOffset;
      return json({ ok: true, total: toutes.length, total_a_transmettre: aTransmettre.length, total_filtres: filtrees.length, offset, limite, demandes: filtrees.slice(offset, offset + limite) });
    }
    catch { return json({ error: 'temporary_failure' }, 503); }
  }
  if (action === 'annonce_match_a_relayer_note') {
    if (!admin) return json({ error: 'forbidden' }, 403);
    const id = String(b.id || '');
    if (!UUID.test(id) || typeof b.transmis !== 'boolean') return json({ error: 'bad_request' }, 400);
    try {
      if (!(await matchsARelayer(id)).length) return json({ error: 'demande_indisponible' }, 409);
      const transmis_at = b.transmis ? now().toISOString() : null;
      const r = await call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: `${CLE_MATCH_RELAYE}${id}`, value: { transmis_at }, updated_at: now().toISOString() }) });
      if (!r.ok) return json({ error: 'temporary_failure' }, 503);
      return json({ ok: true, id, transmis_at });
    } catch { return json({ error: 'temporary_failure' }, 503); }
  }
  // Écrire soi-même à quelqu'un : le message préparé selon sa situation et le lien vers son réseau. Lamia relit, copie, ouvre et envoie.
  // Fiches du live sans compte à relancer sur leur réseau (Lamia, 26 nov. 2026) : jamais contactées d'abord, 20 par page.
  if (action === 'annonce_fiches_a_relancer') {
    const page = Math.max(0, Number.parseInt(b.page, 10) || 0), parPage = 20;
    const [fiches, contacts, attente] = await Promise.all([
      read('/rest/v1/profils_outil?user_id=is.null&retire_at=is.null&effacement_at=is.null&bloque_at=is.null&select=ref,genre,age,ville,pays,lien_reseau&limit=2000'),
      read('/rest/v1/contacts_lamia?select=ref,reseau,pseudo,dernier_at,envoye_at&limit=5000'),
      lireTout(`/rest/v1/annonce_interets?statut=eq.a_traiter&cible_ref=gte.${REF_OUTIL}&select=cible_ref&order=id`).catch(() => []),
    ]);
    const parRef = new Map(contacts.map((c) => [c.ref, c]));
    // Les cœurs reçus en attente (2 déc. 2026) : la personne ne les voit pas tant qu'elle n'a pas de compte ; les plus attendues d'abord.
    const coeurs = new Map(); for (const i of attente) coeurs.set(i.cible_ref, (coeurs.get(i.cible_ref) || 0) + 1);
    const toutes = fiches.map((f) => {const c=parRef.get(f.ref)||{},n=normLien(f.lien_reseau),i=n.indexOf(':');return {...f,...c,pseudo:c.pseudo||null,coeurs:coeurs.get(f.ref)||0,...(n?{reseau:n.slice(0,i),pseudo:n.slice(i+1)}:{})};}).filter(f=>f.pseudo);
    // Bouton « Envoyé » (Lamia, 12 déc. 2026) : une fiche relancée sort de la liste et passe dans « Envoyées »,
    // les plus anciennes d'abord. Une fiche qui crée son compte disparaît des deux listes (elle n'est plus « sans compte »).
    const envoyees = b.vue === 'envoyees';
    const liste = toutes.filter((f) => Boolean(f.envoye_at) === envoyees)
      .sort(envoyees ? (x, y) => String(x.envoye_at).localeCompare(String(y.envoye_at)) || y.ref - x.ref : (x, y) => (x.dernier_at ? 1 : 0) - (y.dernier_at ? 1 : 0) || y.coeurs - x.coeurs || y.ref - x.ref);
    return json({ ok: true, vue: envoyees ? 'envoyees' : 'a_relancer', total: liste.length, a_faire: toutes.filter((x) => !x.envoye_at && !x.dernier_at).length, nb_a_relancer: toutes.filter((x) => !x.envoye_at).length, nb_envoyees: toutes.filter((x) => x.envoye_at).length, page, pages: Math.ceil(liste.length / parPage),
      coeurs: liste.reduce((n, f) => n + f.coeurs, 0),
      fiches: liste.slice(page * parPage, page * parPage + parPage).map(({ ref, genre, age, ville, pays, reseau, pseudo, dernier_at, envoye_at, coeurs: c }) => ({ ref, genre, age, ville, pays, reseau, pseudo, dernier_at, envoye_at: envoye_at || null, coeurs: c, message: messageFicheLive(lienFiche(ref)), ...lienContact(`${reseau === 'tiktok' ? 'tiktok.com/@' : reseau === 'instagram' ? 'instagram.com/' : 'facebook.com/'}${pseudo}`, '') })) });
  }
  if (action === 'annonce_contact_preparer') {
    const ref = Number.parseInt(b.ref, 10);
    if (!(ref > 0)) return json({ error: 'bad_request' }, 400);
    const espace = 'https://lamia-femme-berbere.com/mon-espace/';
    const fin = 'Merci pour ton soutien, pour moi et mes idées 🥰';
    const [c] = await read(`/rest/v1/contacts_lamia?ref=eq.${ref}&select=reseau,pseudo,dernier_at`).catch(() => []);
    let contact = '', telephone = '', message = '';
    if (ref >= REF_OUTIL) {
      const [f] = await read(`/rest/v1/profils_outil?ref=eq.${ref}&select=ref,user_id,retire_at,effacement_at,lien_reseau`).catch(() => []);
      if (!f) return json({ error: 'profil_absent_du_site' }, 404);
      if (f.retire_at || f.effacement_at) return json({ error: 'fiche_retiree' }, 409);
      contact = normLien(f.lien_reseau)?f.lien_reseau:c?.pseudo ? `${c.reseau === 'tiktok' ? 'tiktok.com/@' : c.reseau === 'instagram' ? 'instagram.com/' : 'facebook.com/'}${c.pseudo}` : '';
      message = f.user_id
        ? `Salam ! Tu as reçu une demande de match 💌 Va vite dans ton espace pour confirmer ou refuser : ${espace}\n${fin}`
        : messageFicheLive(lienFiche(ref));
    } else {
      const [a] = await read(`/rest/v1/annonces?ref=eq.${ref}&select=ref,prenom,status,phone,matching`).catch(() => []);
      if (!a) return json({ error: 'profil_absent_du_site' }, 404);
      contact = a.matching?.contactReseau || a.matching?.tiktokLive || '';
      telephone = a.phone || '';
      const salut = `Salam ${a.prenom || ''} !`.replace('  ', ' ');
      if (b.role === 'cible') message = `${salut} Tu as reçu une demande de match 💌 Va vite dans ton espace pour confirmer ou refuser : ${espace}\n${fin}`;
      else if (b.role === 'demandeur') message = `${salut} J’ai bien vu ta demande de match sur ton annonce n° ${ref} 💌 Tu peux suivre sa réponse dans ton espace : ${espace}\n${fin}`;
      else if (a.status === 'publiee') message = `${salut} Ton annonce n° ${ref} est bien publiée sur Lamia Femme Berbère. Tu la retrouves dans ton espace : ${espace}\n${fin}`;
      else if (a.status === 'refusee') message = `${salut} Ton annonce n° ${ref} a besoin d’une correction avant d’être publiée. Regarde dans ton espace : ${espace}\n${fin}`;
      else message = `${salut} J’ai bien reçu ton annonce n° ${ref}. Il me manque peut-être une information pour la valider : vérifie-la dans ton espace : ${espace}\n${fin}`;
    }
    return json({ ok: true, ref, message, ...lienContact(contact, telephone, message), dernier_at: c?.dernier_at || null });
  }
  // « Envoyé » : note le jour de la relance (ou l'annule pour remettre la fiche à relancer).
  if (action === 'annonce_contact_envoye') {
    const ref = Number.parseInt(b.ref, 10);
    if (!(ref > 0)) return json({ error: 'bad_request' }, 400);
    const quand = b.annuler === true ? null : now().toISOString();
    await call('/rest/v1/contacts_lamia?on_conflict=ref', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ ref, envoye_at: quand, ...(quand ? { dernier_at: quand } : {}) }) });
    return json({ ok: true, envoye_at: quand });
  }
  if (action === 'annonce_contact_note') {
    const ref = Number.parseInt(b.ref, 10);
    if (!(ref > 0)) return json({ error: 'bad_request' }, 400);
    await call('/rest/v1/contacts_lamia?on_conflict=ref', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ ref, dernier_at: now().toISOString() }) });
    return json({ ok: true });
  }
  if (action === 'annonce_proposer') {
    const pour = Number.parseInt(b.pour, 10), cible = Number.parseInt(b.cible, 10);
    if (!(pour > 0) || !(cible > 0) || pour === cible) return json({ error: 'bad_request' }, 400);
    const paire = await comptesReelsPaire(pour, cible); if (paire.erreur) return paire.erreur;
    const [membre] = paire.comptes;
    // La file affichée peut dater : une demande retirée ne permet plus cet envoi.
    if (b.demande_id !== undefined) {
      if (!isAdmin(user)) return json({ error: 'forbidden' }, 403);
      if (!UUID.test(String(b.demande_id)) || typeof b.demande_at !== 'string' || !Number.isFinite(Date.parse(b.demande_at)) || !Number.isSafeInteger(b.demande_version) || b.demande_version < 0) return json({ error: 'bad_request' }, 400);
      try {
        const [demande] = await read(`/rest/v1/annonces?id=eq.${b.demande_id}&select=id,ref,user_id,status,pause_at,bloque_at,birth_date,matching`);
        if (!demande || demande.ref !== pour || !demande.user_id || demande.user_id !== membre.user_id || !etatAccompagnement(demande.matching).actif || demande.status !== 'publiee' || demande.pause_at || demande.bloque_at || !(ageAu(demande.birth_date, now()) >= 18)) return json({ error: 'demande_retiree' }, 409);
        if (b.demande_at !== etatAccompagnement(demande.matching).demande_at || b.demande_version !== decisionAccompagnement(demande.matching).demande_version) return json({ error: 'preference_concurrente' }, 409);
        if (!accompagnementAccepte(demande.matching)) return json({ error: 'accompagnement_non_accepte' }, 409);
        const [profil] = await read(cible < REF_OUTIL
          ? `/rest/v1/annonces?ref=eq.${cible}&select=ref,status,pause_at,bloque_at,birth_date,test`
          : `/rest/v1/profils_outil?ref=eq.${cible}&select=ref,visible,retire_at,effacement_at,pause_at,age`);
        if (!profil || (cible < REF_OUTIL ? profil.status !== 'publiee' || profil.pause_at || profil.bloque_at || profil.test || !(ageAu(profil.birth_date, now()) >= 18) : !profil.visible || profil.retire_at || profil.effacement_at || profil.pause_at || !(profil.age >= 18))) return json({ error: 'profil_indisponible' }, 409);
        // Même exclusion que dans les propositions affichées : un blocage ou dématch
        // ne peut pas produire un succès suivi d'une carte invisible pour le membre.
        let panne = null;
        const lectureSure = async (p) => { try { return await read(p); } catch (e) { panne = e; throw e; } };
        const exclues = await refsExclues(await familleInteret(pour), lectureSure);
        if (panne) throw panne;
        if (exclues.has(cible)) return json({ error: 'profil_indisponible' }, 409);
      } catch { return json({ error: 'temporary_failure' }, 503); }
    }
    const proposition = await call('/rest/v1/propositions?on_conflict=pour_ref,cible_ref', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify({ pour_ref: pour, cible_ref: cible, potentiel: Number.parseInt(b.score, 10) || null, message: clean(b.message, 300) || null }) }).catch(() => null);
    if (!proposition?.ok) return json({ error: 'temporary_failure' }, 503);
    const creees = await proposition.json().catch(() => null);
    if (!Array.isArray(creees)) return json({ error: 'temporary_failure' }, 503);
    if (!creees.length) {
      const deja = await read(`/rest/v1/propositions?pour_ref=eq.${pour}&cible_ref=eq.${cible}&select=id,reponse,live`).catch(() => null);
      if (!deja?.length) return json({ error: 'temporary_failure' }, 503);
      if (deja[0].reponse) return json({ error: 'deja_repondu' }, 409);
      if (deja[0].live) return json({ error: 'proposition_existante' }, 409);
      return json({ ok: true, deja: true });
    }
    await prevenirMembre(membre, { titre: `{A}, TAYRI te propose un profil`, texte: 'Un profil pourrait te correspondre. Découvre sa fiche (anonyme) dans ton espace et dis si elle t’intéresse.', bouton: 'Voir le profil proposé', lien: '/mon-espace/#propositions' });
    return json({ ok: true });
  }
  if (action === 'annonce_a_faire') {
    const manquesAttente = await diagnostiquerEnAttente().catch(() => ({}));
    const t = now(), fin = new Date(t.getTime() + 48 * 3600e3).toISOString();
    const depuis = new Date(t.getTime() - 7 * 864e5).toISOString(), semaine = new Date(t.getTime() + 7 * 864e5).toISOString();
    const [verif, dem, fiches, props, nouv, evs, coachs, blocs, signs, confs, cmds, secu] = await Promise.all([
      read('/rest/v1/annonces?status=eq.a_verifier&test=eq.false&select=id,ref,prenom,photos_refusees_at,photos_moderation').catch(() => []),
      read('/rest/v1/annonce_interets?statut=eq.a_traiter&select=reciproque,annonces!inner(ref,test)').catch(() => []),
      read('/rest/v1/profils_outil?visible=eq.true&retire_at=is.null&user_id=not.is.null&select=ref,confirme_at,modif_at,effacement_at').catch(() => []),
      read('/rest/v1/propositions?reponse=eq.oui&select=pour_ref,cible_ref,repondu_at&order=repondu_at.desc&limit=50').catch(() => []),
      read('/rest/v1/nouveautes?envoyee_at=is.null&select=id').catch(() => []),
      read(`/rest/v1/speed_dating_events?status=in.(published,sold_out)&ends_at=gte.${encodeURIComponent(t.toISOString())}&starts_at=lte.${encodeURIComponent(fin)}&select=id,title,audience,starts_at,capacity&order=starts_at`).catch(() => []),
      read(`/rest/v1/coaching_creneaux?user_id=not.is.null&debut=gte.${encodeURIComponent(new Date(t.getTime() - 3600e3).toISOString())}&debut=lte.${encodeURIComponent(semaine)}&select=debut,duree_min,prenom,email&order=debut`).catch(() => []),
      read(`/rest/v1/blocages?created_at=gte.${encodeURIComponent(depuis)}&select=auteur_ref,cible_ref,motif,created_at&order=created_at.desc&limit=30`).catch(() => []),
      read('/rest/v1/signalements?traite_at=is.null&select=id,auteur_ref,cible_ref,motif,created_at&order=created_at.desc&limit=30').catch(() => []),
      read('/rest/v1/confidence_threads?unread_lamia=gt.0&select=id&limit=500').catch(() => []),
      read('/rest/v1/orders?status=eq.paid&select=id&limit=500').catch(() => []),
      read('/rest/v1/safety_reports?status=not.in.(resolved,dismissed)&select=id,reported_label,reason,severity,written_details,status,created_at&order=created_at.desc&limit=30').catch(() => []),
    ]);
    const vraies = dem.filter((d) => !d.annonces?.test);
    // Carte de l'accueil (15 nov. 2026) : matchs en cours et personnes sous formule (payée ou offerte).
    const [enCours, abos, offertes, agence, lamiaAVoir] = await Promise.all([
      read('/rest/v1/annonce_interets?statut=eq.mis_en_relation&select=id,annonces!inner(test)&annonces.test=eq.false&limit=2000').catch(() => []),
      read('/rest/v1/abonnements?statut=in.(actif,impaye)&select=email,formule,statut&limit=2000').catch(() => []),
      read('/rest/v1/formules_offertes?select=email,formule&limit=2000').catch(() => []),
      read('/rest/v1/agence_contrats?statut=eq.decouverte&select=id&limit=200').catch(() => []),
      // Demandes « Profils par Lamia » qui attendent Lamia (27 déc. 2026).
      read('/rest/v1/annonces?matching->accompagnement_lamia->>actif=eq.true&matching->accompagnement_lamia->>statut=eq.a_voir&test=eq.false&select=id&limit=500').catch(() => []),
    ]);
    const sousFormule = new Map();
    for (const x of [...offertes, ...abos]) if (x.email) sousFormule.set(String(x.email).toLowerCase(), x.formule);
    const ins = evs.length ? await read(`/rest/v1/event_registrations?event_id=in.(${evs.map((e) => e.id).join(',')})&attendance_status=neq.cancelled&select=event_id`).catch(() => []) : [];
    return json({ ok: true, a_faire: {
      a_verifier: verif.map((x) => x.ref), manques: manquesAttente,
      // Vraiment à toi (1er déc. 2026) : les profils à vérifier qui ont leurs 2 photos. Les autres se valident seuls à l'envoi des photos.
      a_valider: await (async () => { if (!verif.length) return []; const ph = await read(`/rest/v1/annonce_files?annonce_id=in.(${verif.map((x) => x.id).join(',')})&kind=eq.photo&select=annonce_id`).catch(() => []); const n = new Map(); for (const f of ph) n.set(f.annonce_id, (n.get(f.annonce_id) || 0) + 1); return verif.filter((x) => !x.photos_refusees_at && !['avertissement', 'suspendu'].includes(x.photos_moderation?.etat) && (n.get(x.id) || 0) >= 2).map((x) => ({ ref: x.ref, prenom: x.prenom || '' })); })(),
      demandes: vraies.length, personnes: new Set(vraies.map((d) => d.annonces.ref)).size, reciproques: vraies.filter((d) => d.reciproque).length,
      fiches_en_attente: fiches.filter((f) => !f.confirme_at && !f.modif_at && !f.effacement_at).length, fiches_confirmees: fiches.filter((f) => f.confirme_at).length,
      fiches_a_modifier: fiches.filter((f) => f.modif_at && !f.confirme_at).length, fiches_a_effacer: fiches.filter((f) => f.effacement_at).length,
      fiches_refs: fiches.filter((f) => (f.modif_at && !f.confirme_at) || f.effacement_at).map((f) => f.ref),
      propositions_oui: props.length, nouveautes_en_attente: nouv.length, agence: agence.length,
      soirees: evs.map((e) => ({ titre: e.title, salon: e.audience, debut: e.starts_at, inscrits: ins.filter((x) => x.event_id === e.id).length, places: e.capacity })),
      coachings: coachs.map((c) => ({ debut: c.debut, duree: c.duree_min, prenom: c.prenom, email: c.email })),
      securite: secu,
      blocages: blocs, signalements: signs.filter((x, k) => signs.findIndex((y) => y.auteur_ref === x.auteur_ref && y.cible_ref === x.cible_ref) === k),
      // Pour la carte d'actions de l'accueil : ce qui attend une réponse ou un envoi de Lamia.
      confidences: confs.length, commandes: cmds.length,
      demandes_lamia: lamiaAVoir.length, impayes: abos.filter((a) => a.statut === 'impaye').length,
      matchs_en_cours: enCours.length, sous_formule: sousFormule.size,
      sous_formule_detail: { passion: [...sousFormule.values()].filter((f) => f === 'passion').length, prestige: [...sousFormule.values()].filter((f) => f === 'prestige').length },
    } });
  }
  // ------------------------------------------------ Gestion de l'application : qui fait quoi, retraits, réglages des notifications
  if (action === 'annonce_journal') {
    // Nettoyage unique (Lamia, 17 nov. 2026) : à la première ouverture du tableau de bord après la mise en ligne, les profils validés
    // sans leurs 2 photos sont suspendus et prévenus. Ensuite, le passage de 18 h suffit (la règle s'applique à la source).
    if (b.categorie === 'aucune') {
      const [fait] = await read('/rest/v1/platform_settings?key=eq.nettoyage_photos_17nov&select=value').catch(() => []);
      if (!fait) {
        await call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: 'nettoyage_photos_17nov', value: { le: now().toISOString() } }) }).catch(() => {});
        await suspendreSansPhotos().catch(() => 0);
      }
    }
    const cat = Object.keys(CATEGORIES_ALERTE).includes(b.categorie) ? `&categorie=eq.${b.categorie}` : '';
    const [journal, nonLus, reglage, fiches, annoncesRet, appareils] = await Promise.all([
      read(`/rest/v1/journal_lamia?select=id,created_at,categorie,titre,lignes,lien,notifie,lu${cat}&order=created_at.desc&limit=${b.categorie === 'aucune' ? 1 : 200}`).catch(() => []),
      read('/rest/v1/journal_lamia?lu=eq.false&select=categorie').catch(() => []),
      read('/rest/v1/platform_settings?key=eq.lamia_notifs&select=value').catch(() => []),
      read('/rest/v1/profils_outil?retire_at=not.is.null&select=ref,genre,age,ville,pays,retire_at,effacement_at,effacement_fait_at&order=retire_at.desc&limit=200').catch(() => []),
      read('/rest/v1/annonces?status=eq.retiree&select=ref,genre,created_at,modifiee_at&order=ref.desc&limit=200').catch(() => []),
      read('/rest/v1/push_subscriptions?select=pour').catch(() => []),
    ]);
    const parCat = {};
    for (const x of nonLus) parCat[x.categorie] = (parCat[x.categorie] || 0) + 1;
    return json({ ok: true, journal, non_lus: nonLus.length, non_lus_par: parCat,
      categories: CATEGORIES_ALERTE, notifs: notifsPropres(reglage[0]?.value),
      retraits: [
        ...fiches.map((f) => ({ ref: f.ref, source: 'fiche', genre: f.genre, age: f.age, lieu: [f.ville, f.pays].filter(Boolean).join(', '), quand: f.effacement_at || f.retire_at, effacement: Boolean(f.effacement_at), fait: Boolean(f.effacement_fait_at) })),
        ...annoncesRet.map((a) => ({ ref: a.ref, source: 'profil', genre: a.genre, quand: a.modifiee_at || a.created_at, effacement: true, fait: true })),
      ].sort((x, y) => String(y.quand).localeCompare(String(x.quand))),
      appareils: { lamia: appareils.filter((x) => x.pour === 'lamia').length, membres: appareils.filter((x) => x.pour === 'membre').length } });
  }
  if (action === 'annonce_journal_lu') {
    await patch('journal_lamia', 'lu=eq.false', { lu: true });
    return json({ ok: true });
  }
  if (action === 'annonce_notifs_lamia') {
    const value = notifsPropres(b.notifs || {});
    await call('/rest/v1/platform_settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: 'lamia_notifs', value, updated_at: now().toISOString() }) });
    return json({ ok: true, notifs: value });
  }
  // Lamia a supprimé la fiche de son outil : on efface aussi tout son contenu sur le site (seul le numéro reste, pour qu'elle ne revienne jamais).
  // Lamia a regardé un signalement : il sort de la liste « à traiter ».
  if (action === 'annonce_securite_statut') {
    const id = clean(b.id, 40), statut = clean(b.statut, 20);
    if (!/^[0-9a-f-]{36}$/i.test(id) || !['reviewing', 'watch', 'resolved'].includes(statut)) return json({ error: 'bad_request' }, 400);
    const r = await call(`/rest/v1/safety_reports?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: statut, updated_at: now().toISOString() }) }).catch(() => null);
    if (!r?.ok) return json({ error: 'temporary_failure', message: 'Le changement n’a pas pu être noté. Réessaie dans un instant.' }, 502);
    return json({ ok: true });
  }
  if (action === 'annonce_signalement_traite') {
    const id = clean(b.id, 40);
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'bad_request' }, 400);
    // Le même signalement envoyé deux fois (même personne, même profil) est traité en une fois.
    const [sg] = await read(`/rest/v1/signalements?id=eq.${id}&select=auteur_ref,cible_ref`).catch(() => []);
    // Auteur ou cible inconnus (valeur vide) : « eq.null » ne trouvait rien et le signalement restait à traiter. On traite alors par identifiant.
    const egal = (col, v) => (v ? `${col}=eq.${encodeURIComponent(v)}` : `${col}=is.null`);
    const filtre = sg?.auteur_ref && sg?.cible_ref ? `${egal('auteur_ref', sg.auteur_ref)}&${egal('cible_ref', sg.cible_ref)}&traite_at=is.null` : `id=eq.${id}&traite_at=is.null`;
    const r = await call(`/rest/v1/signalements?${filtre}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ traite_at: now().toISOString() }) }).catch(() => null);
    if (!r?.ok) return json({ error: 'temporary_failure', message: 'Le signalement n’a pas pu être noté. Réessaie dans un instant.' }, 502);
    return json({ ok: true });
  }
  if (action === 'annonce_effacement_fait') {
    const ref = entier(b.ref, 1, 999999);
    if (!ref) return json({ error: 'bad_request' }, 400);
    await patch('profils_outil', `ref=eq.${ref}&retire_at=not.is.null`, { effacement_fait_at: now().toISOString(), visible: false, profil: 'Fiche effacée à la demande de la personne.', recherche: 'Fiche effacée à la demande de la personne.', ville: null, village: null, secteur: null, caracteristiques: [], origine: [], etudes: null, modif_demandee: null, user_id: null });
    return json({ ok: true });
  }
  if (action === 'annonce_recommander') {
    const r = await poserRecommandation(Number.parseInt(b.ref, 10), Boolean(b.oui));
    return r ? json({ ok: true, ...r }) : json({ error: 'not_found' }, 404);
  }
  if (action === 'annonce_recommandes') {
    const [aa, ff] = await Promise.all([read('/rest/v1/annonces?recommande_at=not.is.null&select=ref,genre,birth_date,ville&limit=200').catch(() => []), read('/rest/v1/profils_outil?recommande_at=not.is.null&select=ref,genre,age,ville&limit=200').catch(() => [])]);
    return json({ ok: true, profils: [...aa.map((x) => ({ ref: x.ref, genre: x.genre, age: ageAu(x.birth_date, now()), ville: x.ville })), ...ff.map((x) => ({ ref: x.ref, genre: x.genre, age: x.age, ville: x.ville }))] });
  }
  if (action === 'annonce_abonnes') return json({ ok: true, ...(await abonnesPourLamia({ env })) });
  if (action === 'annonce_unite_utiliser') {
    const id = clean(b.id, 40);
    if (!UUID.test(id)) return json({ error: 'bad_request' }, 400);
    return json({ ok: await utiliserUnite(id, { env }) });
  }
  if (action === 'match_demande_statut') {
    const id = clean(b.id, 40);
    if (!UUID.test(id) || !STATUTS_DEMANDE.includes(b.statut)) return json({ error: 'bad_request' }, 400);
    // Profil vérifié avant toute mise en relation ; un match actif bloque les deux profils jusqu'au dématch.
    const r = await appliquerStatut(id, b.statut);
    return r.error ? json(r, r.error === 'not_found' ? 404 : 409) : json({ ok: true });
  }
  if (action === 'annonces_exportees') {
    const ids = (Array.isArray(b.ids) ? b.ids : []).filter((x) => UUID.test(String(x))).slice(0, 100);
    if (ids.length) await patch('annonces', `id=in.(${ids.join(',')})`, { exportee_at: now().toISOString() });
    return json({ ok: true });
  }
  if (action === 'annonce_moderer') {
    const id = clean(b.annonce_id, 40);
    if (!UUID.test(id)) return json({ error: 'bad_request' }, 400);
    const [a] = await read(`/rest/v1/annonces?id=eq.${id}&select=*`);
    if (!a) return json({ error: 'not_found' }, 404);
    const files = await read(`/rest/v1/annonce_files?annonce_id=eq.${id}&select=id,kind,storage_path`);
    const note = clean(b.note, 600) || null;
    if (b.decision === 'photos_refuser') return json({ error: 'selection_requise', message: 'Choisis les photos dans le tableau de bord pour demander une correction sans suspension immédiate.' }, 409);
    if (b.decision === 'bonus_match') {
      return json({ error: 'match_live_retire', message: 'Le match offert en live n’existe plus : les matchs sont illimités pour tout le monde.' }, 410);
      const prochain = await prochainMatchLive(a);
      if (prochain) return json({ error: 'match_live_trop_tot', prochain, message: `Déjà un match offert en live : le prochain est possible à partir du ${dateFr(prochain)}.` }, 409);
      await patch('annonces', `id=eq.${id}`, { matchs_bonus: (Number(a.matchs_bonus) || 0) + 1, match_live_at: now().toISOString() });
      return json({ ok: true, matchs_bonus: (Number(a.matchs_bonus) || 0) + 1 });
    }
    if (b.decision === 'publier') {
      if (!(admin && isAdmin(user))) return json({ error: 'forbidden' }, 403);
      if (!a.test && !mediasSuffisants(files)) return json({ error: 'photos_manquantes', message: 'Il manque ses 2 photos : vérifie-les à leur arrivée, puis valide le profil. Elle est prévenue.' }, 409);
      await validerProfil(a, files, note, { identiteVerifiee: b.identite_verifiee === true });
      return json({ ok: true, status: 'publiee' });
    }
    if (b.decision === 'refuser') {
      await effacer(files);
      await patch('annonces', `id=eq.${id}`, { status: 'refusee', visible_anonyme: false, note_lamia: note });
      await email(a.email, `Ton annonce n° ${a.ref}`,
        `<div style="font-family:Georgia,serif;color:#3b2f33;max-width:560px"><h2 style="font-weight:normal;color:#9c6b78">${esc(salutDe(a))},</h2><p>Lamia n’a pas pu retenir ton profil cette fois-ci.${note ? ` Son mot : « ${esc(note)} »` : ''}</p><p>Tes photos et ta pièce d’identité ont été supprimées. Tu peux déposer une nouvelle annonce quand tu veux, ou écrire à Lamia dans les Confidences.</p></div>`,
        `${salutDe(a)},\n\nLamia n’a pas pu retenir ton profil cette fois-ci.${note ? ` Son mot : « ${note} »` : ''}\nTes photos et ta pièce d’identité ont été supprimées. Tu peux déposer une nouvelle annonce quand tu veux.`).catch(() => false);
      return json({ ok: true, status: 'refusee' });
    }
    if (b.decision === 'resultat') {
      const nb = Number.parseInt(b.nb, 10);
      if (!(nb >= 0 && nb <= 9999)) return json({ error: 'bad_request' }, 400);
      if (a.status !== 'publiee') return json({ error: 'a_valider' }, 409);
      await patch('annonces', `id=eq.${id}`, { nb_compatibles: nb, resultat_envoye_at: now().toISOString(), note_lamia: note });
      const lien = `${SITE}/rencontres/swipe/`;
      const corps = nb > 0
        ? `D’après l’outil de matching de Lamia, ton profil pourrait correspondre à <strong>${nb} personne${nb > 1 ? 's' : ''}</strong>. Pour discrétion, personne ne sait qui correspond à qui : seule Lamia le sait.</p><p>Swipe les profils pour choisir ceux qui te plaisent. <strong>Tes matchs sont gratuits, 1 à la fois.</strong> Pour aller plus vite et soutenir le live de Lamia, découvre ses formules : https://lamia-femme-berbere.com/abonnement/ (sans engagement).`
        : `Pour le moment, l’outil de matching de Lamia ne trouve pas encore de profil qui te corresponde, mais de nouvelles personnes arrivent chaque semaine. Lamia garde ton profil et te prévient dès qu’une belle correspondance apparaît.`;
      const txt = corps.replace(/<[^>]+>/g, '');
      await email(a.email, nb > 0 ? `${salutDe(a)}, ${nb} profil${nb > 1 ? 's' : ''} pourrai${nb > 1 ? 'ent' : 't'} te correspondre` : `${salutDe(a)}, ton profil est bien chez Lamia`,
        `<div style="font-family:Georgia,serif;color:#3b2f33;max-width:560px"><h2 style="font-weight:normal;color:#9c6b78">${esc(salutDe(a))},</h2><p>${corps}</p>${note ? `<p>Le mot de Lamia : « ${esc(note)} »</p>` : ''}${nb > 0 ? `<p><a href="${lien}" style="display:inline-block;padding:10px 18px;background:#7d1530;color:#fff;border-radius:999px;text-decoration:none">Voir les profils</a></p>` : ''}</div>`,
        `${salutDe(a)},\n\n${txt}${note ? `\n\nLe mot de Lamia : « ${note} »` : ''}${nb > 0 ? `\n\nVoir les profils : ${lien}` : ''}`).catch(() => false);
      return json({ ok: true, status: 'resultat_envoye' });
    }
    if (b.decision === 'afficher' || b.decision === 'masquer') {
      if (b.decision === 'afficher' && (!a.anonyme_ok || a.status !== 'publiee')) return json({ error: 'pas_consenti' }, 409);
      await patch('annonces', `id=eq.${id}`, { visible_anonyme: b.decision === 'afficher' });
      return json({ ok: true });
    }
    if (b.decision === 'supprimer') {
      await effacer(files);
      await call(`/rest/v1/annonces?id=eq.${id}`, { method: 'DELETE' });
      return json({ ok: true, status: 'supprimee' });
    }
    return json({ error: 'bad_request' }, 400);
  }
  return json({ error: 'bad_request' }, 400);
}
