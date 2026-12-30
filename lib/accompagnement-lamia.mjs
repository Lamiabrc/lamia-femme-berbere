import { json, isAdmin } from './event-tickets.mjs';
import { isDeepStrictEqual } from 'node:util';
import { createHash } from 'node:crypto';
import { formule } from '../content/abonnements.mjs';
import { profilACompleter } from './discussions.mjs';
import { choisirConversationAccompagnement, ouvrirConversationAccompagnement, lireConversationAccompagnement } from './accompagnement-conversation.mjs';

export const CLE_ACCOMPAGNEMENT = 'accompagnement_lamia';
export const ENGAGEMENT_VERSION = '2026-12-19-serieux-v1';
export const ENGAGEMENT_TEXTE = 'Je m’engage à une démarche sérieuse, à répondre à Lamia et à échanger respectueusement avec les personnes dont j’accepte la proposition.';
export const QUESTIONNAIRE_VERSION = '2026-12-23-questionnaire-v1';
const QUESTIONS = ['besoins', 'criteres', 'pourquoi_lamia', 'contexte'];
const STATUTS = ['a_voir', 'en_cours', 'propose', 'traite'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHAMPS = 'id,ref,user_id,prenom,genre,birth_date,ville,pays,email,status,pause_at,bloque_at,matching';
export const ACTIONS_ACCOMPAGNEMENT = new Set(['annonce_lamia_questionnaire', 'annonce_accompagnement', 'annonce_accompagnement_etat', 'annonce_accompagnement_admin', 'annonce_accompagnement_suivi', 'annonce_accompagnement_decider', 'annonce_accompagnement_live']);

export function etatAccompagnement(matching) {
  const v = matching?.[CLE_ACCOMPAGNEMENT];
  return {
    actif: v?.actif === true,
    demande_at: typeof v?.demande_at === 'string' && Number.isFinite(Date.parse(v.demande_at)) ? v.demande_at : null,
    statut: STATUTS.includes(v?.statut) ? v.statut : v?.actif === true ? 'a_voir' : null,
  };
}
export function engagementAccompagnement(matching) {
  const v = matching?.[CLE_ACCOMPAGNEMENT];
  const version = typeof v?.engagement_version === 'string' ? v.engagement_version : null;
  const accepte_at = typeof v?.engagement_at === 'string' && Number.isFinite(Date.parse(v.engagement_at)) ? v.engagement_at : null;
  return { version, accepte_at, a_confirmer: version !== ENGAGEMENT_VERSION || !accepte_at };
}
export function decisionAccompagnement(matching) {
  const v = matching?.[CLE_ACCOMPAGNEMENT];
  const demande_version = Number.isSafeInteger(v?.demande_version) && v.demande_version >= 0 ? v.demande_version : 0;
  // Les anciens dossiers déjà suivis restent acceptés, sans inventer ni une date
  // de décision ni un engagement : celui-ci reste à confirmer séparément.
  if (v?.actif === true && !Object.hasOwn(v, 'decision') && ['en_cours', 'propose', 'traite'].includes(v.statut)) return { decision: 'accepte', demande_version, decision_at: null, decision_origine: 'lamia', motif_refus: null };
  const decision_at = typeof v?.decision_at === 'string' && Number.isFinite(Date.parse(v.decision_at)) ? v.decision_at : null;
  const decision = ['accepte', 'refuse'].includes(v?.decision) && v.decision_demande_version === demande_version && decision_at ? v.decision : 'en_attente';
  return { decision, demande_version, decision_at: decision === 'en_attente' ? null : decision_at,
    decision_origine: decision !== 'en_attente' && ['lamia', 'abonnement'].includes(v?.decision_origine) ? v.decision_origine : null,
    motif_refus: decision === 'refuse' && typeof v?.motif_refus === 'string' ? v.motif_refus : null };
}
export const accompagnementAccepte = (matching) => etatAccompagnement(matching).actif && !engagementAccompagnement(matching).a_confirmer && decisionAccompagnement(matching).decision === 'accepte';
const complet = (matching) => ({ ...etatAccompagnement(matching), ...decisionAccompagnement(matching) });
function nettoyerQuestionnaire(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v) || v.version !== QUESTIONNAIRE_VERSION || Object.keys(v).some(k => k !== 'version' && !QUESTIONS.includes(k))) return null;
  const q = { version: QUESTIONNAIRE_VERSION };
  for (const k of QUESTIONS) {
    if (v[k] !== undefined && typeof v[k] !== 'string') return null;
    q[k] = (v[k] || '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();
    if (q[k].length > 2000) return null;
  }
  return q;
}
const questionnaireDe = (matching) => nettoyerQuestionnaire(matching?.[CLE_ACCOMPAGNEMENT]?.questionnaire);
const choixDe = matching => ['attente', 'formule'].includes(matching?.[CLE_ACCOMPAGNEMENT]?.choix) ? matching[CLE_ACCOMPAGNEMENT].choix : null;
const validationQuestionnaire = (matching, q) => {
  const v = matching?.[CLE_ACCOMPAGNEMENT] || {};
  const date = typeof v.questionnaire_valide_at === 'string' && Number.isFinite(Date.parse(v.questionnaire_valide_at)) ? v.questionnaire_valide_at : null;
  const valide = Boolean(q && QUESTIONS.slice(0, 3).every(k => q[k]) && date && (!v.questionnaire_id || v.questionnaire_valide_id === v.questionnaire_id));
  return { valide, valide_at: valide ? date : null };
};

// Lecture directe à chaque requête : ni cache d'abonnement, ni droits déduits du
// navigateur, ni requalification gratuite d'une panne. Les formules offertes ne
// valent pas ici abonnement ACTIF ; elles restent éligibles à la décision humaine.
export async function droitAccompagnementAuto(user, { call, now }) {
  try {
  const mail = String(user?.email || '').trim().toLowerCase();
  if (!user?.id || !mail) throw new Error('abonnement_indisponible');
  const r = await call(`/rest/v1/abonnements?email=eq.${encodeURIComponent(mail)}&statut=eq.actif&select=email,formule,statut,fin_periode&order=created_at.desc&limit=100`);
  if (!r?.ok) throw new Error('abonnement_indisponible');
  const rows = await r.json();
  if (!Array.isArray(rows)) throw new Error('abonnement_indisponible');
  return rows.some(a => {
    if (!a || typeof a.email !== 'string' || typeof a.formule !== 'string' || typeof a.statut !== 'string') throw new Error('abonnement_indisponible');
    if (String(a.email).trim().toLowerCase() !== mail || a.statut !== 'actif' || formule(a.formule)?.accompagnementLamiaAuto !== true) return false;
    if (a.fin_periode != null && !Number.isFinite(Date.parse(a.fin_periode))) throw new Error('abonnement_indisponible');
    return a.fin_periode == null || Date.parse(a.fin_periode) > now().getTime();
  });
  } catch { throw new Error('abonnement_indisponible'); }
}
const objet = (v) => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
export const filtreMatching = (v) => v == null ? 'matching=is.null' : `matching=eq.${encodeURIComponent(JSON.stringify(v))}`;
const majPossible = (a) => ['a_verifier', 'publiee'].includes(a.status) && !a.bloque_at;
function dateMajorite(t) {
  const an = t.getUTCFullYear() - 18, mois = t.getUTCMonth();
  const jour = Math.min(t.getUTCDate(), new Date(Date.UTC(an, mois + 1, 0)).getUTCDate());
  return new Date(Date.UTC(an, mois, jour)).toISOString().slice(0, 10);
}

export async function actionAccompagnement(action, b, { read, call, user, admin, now, ageAu }) {
  const suivi = action === 'annonce_accompagnement_suivi';
  const decider = action === 'annonce_accompagnement_decider';
  const administration = suivi || decider || action === 'annonce_accompagnement_admin' || action === 'annonce_accompagnement_live';
  if (administration ? !(admin && isAdmin(user)) : !user?.id || !user?.email) return json({ error: administration ? 'forbidden' : 'login_required' }, administration ? 403 : 401);
  const t = now();
  try {
    const lireQuestionnaire = async (a) => {
      const id = a.matching?.[CLE_ACCOMPAGNEMENT]?.questionnaire_id;
      if (id == null) return questionnaireDe(a.matching);
      if (!UUID.test(String(id)) || !a.user_id) throw new Error('questionnaire_indisponible');
      const rows = await read(`/rest/v1/confidence_questionnaires?id=eq.${id}&owner_user_id=eq.${a.user_id}&select=id,owner_user_id,reponses`);
      const q = Array.isArray(rows) && rows.length === 1 && rows[0].id === id && rows[0].owner_user_id === a.user_id ? nettoyerQuestionnaire(rows[0].reponses) : null;
      if (!q) throw new Error('questionnaire_indisponible');
      return q;
    };
    const sauverQuestionnaire = async (a, reponses, demande) => {
      const h = createHash('sha256').update(JSON.stringify(['questionnaire-v1', a.user_id, demande, reponses])).digest('hex');
      const id = `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
      const r = await call('/rest/v1/confidence_questionnaires?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify({ id, owner_user_id: a.user_id, reponses, created_at: t.toISOString() }) });
      if (!r?.ok) throw new Error('questionnaire_indisponible');
      const verifie = await lireQuestionnaire({ ...a, matching: { [CLE_ACCOMPAGNEMENT]: { questionnaire_id: id } } });
      if (!isDeepStrictEqual(verifie, reponses)) throw new Error('questionnaire_non_confirme');
      return id;
    };
    // Une mise à jour concurrente du profil ne peut pas être écrasée par ce choix.
    const enregistrer = async (a, etat, details = {}) => {
      const ancien = objet(a.matching), valeur = { ...objet(ancien[CLE_ACCOMPAGNEMENT]), ...etat, ...details };
      if (Object.hasOwn(valeur, 'questionnaire_id')) delete valeur.questionnaire;
      const matching = { ...ancien, [CLE_ACCOMPAGNEMENT]: valeur };
      const r = await call(`/rest/v1/annonces?id=eq.${a.id}&user_id=eq.${a.user_id}&${filtreMatching(a.matching)}&select=id,ref,matching`, {
        method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ matching, modifiee_at: t.toISOString() }),
      });
      if (!r.ok) throw new Error('ecriture_indisponible');
      const rows = await r.json();
      if (!Array.isArray(rows) || rows.length !== 1) return json({ error: 'preference_concurrente' }, 409);
      if (rows[0].id !== a.id || JSON.stringify(etatAccompagnement(rows[0].matching)) !== JSON.stringify(etat)) throw new Error('ecriture_non_confirmee');
      if (Object.entries(details).some(([k, v]) => !isDeepStrictEqual(rows[0].matching?.[CLE_ACCOMPAGNEMENT]?.[k], v))) throw new Error('engagement_non_confirme');
      a.matching = rows[0].matching;
      return null;
    };
    let offreAuto;
    const obtenirOffre = async () => {
      if (offreAuto === undefined) offreAuto = await droitAccompagnementAuto(user, { call, now });
      return offreAuto;
    };
    const reponseMembre = async (a, etat, conversation) => {
      const q = await lireQuestionnaire(a);
      return {
      ok: true, ref: a.ref, accompagnement_lamia: { ...etat, ...decisionAccompagnement(a.matching) },
      engagement: { ...engagementAccompagnement(a.matching), version_attendue: ENGAGEMENT_VERSION, texte: ENGAGEMENT_TEXTE },
      questionnaire: { version_attendue: QUESTIONNAIRE_VERSION, ...validationQuestionnaire(a.matching, q), ...(q || { version: null, besoins: '', criteres: '', pourquoi_lamia: '', contexte: '' }) },
      offre: { accompagnement_auto: await obtenirOffre() }, choix: choixDe(a.matching),
      conversation: !etat.actif || !user.email_confirmed_at && !user.confirmed_at ? null : conversation === undefined ? await lireConversationAccompagnement({ user, id: a.matching?.[CLE_ACCOMPAGNEMENT]?.conversation_id, read }) : conversation,
      };
    };

    if (action === 'annonce_accompagnement_admin') {
      if (b.statut !== undefined && !['a_faire', 'a_marier'].includes(b.statut) && !STATUTS.includes(b.statut)) return json({ error: 'bad_request' }, 400);
      const page = b.page === undefined ? 0 : Number(b.page), taille = b.taille === undefined ? 24 : Number(b.taille);
      if (!Number.isSafeInteger(page) || page < 0 || page > 10000 || !Number.isSafeInteger(taille) || taille < 1 || taille > 100) return json({ error: 'bad_request' }, 400);
      const filtre = `matching->${CLE_ACCOMPAGNEMENT}->>actif=eq.true${b.statut ? `&matching->${CLE_ACCOMPAGNEMENT}->>statut=${b.statut === 'a_faire' ? 'in.(a_voir,en_cours)' : b.statut === 'a_marier' ? 'in.(a_voir,en_cours,propose)' : `eq.${b.statut}`}` : ''}`;
      const lireRows = () => read(`/rest/v1/annonces?${filtre}&status=in.(a_verifier,publiee)&bloque_at=is.null&user_id=not.is.null&test=eq.false&birth_date=lte.${dateMajorite(t)}&select=${CHAMPS}&order=matching->${CLE_ACCOMPAGNEMENT}->>demande_at.asc,id.asc&limit=${taille + 1}&offset=${page * taille}`);
      let rows = await lireRows();
      // Lamia, 27 déc. 2026 : une demande d'un membre Passion ou Prestige (engagement signé, e-mail confirmé) est acceptée
      // ici aussi, sans attendre que le membre revienne dans l'appli. Même règle que dans « annonce_accompagnement_decider ».
      // Toutes les demandes « à voir », pas seulement celles de la page affichée (n° 360 était en page 2).
      const candidats = await read(`/rest/v1/annonces?matching->${CLE_ACCOMPAGNEMENT}->>actif=eq.true&matching->${CLE_ACCOMPAGNEMENT}->>statut=eq.a_voir&status=in.(a_verifier,publiee)&bloque_at=is.null&user_id=not.is.null&test=eq.false&select=${CHAMPS}&limit=200`).catch(() => []);
      const enAttente = (Array.isArray(candidats) ? candidats : []).filter((a) => decisionAccompagnement(a.matching).decision !== 'accepte' && !engagementAccompagnement(a.matching).a_confirmer && a.user_id && a.email);
      const mails = [...new Set(enAttente.map((a) => String(a.email).trim().toLowerCase()))];
      const payants = mails.length ? new Set((await read(`/rest/v1/abonnements?statut=eq.actif&email=in.(${mails.map((m) => `"${encodeURIComponent(m)}"`).join(',')})&select=email`).catch(() => [])).map((x) => String(x.email || '').trim().toLowerCase())) : new Set();
      let acceptes = 0;
      for (const a of enAttente.filter((x) => payants.has(String(x.email).trim().toLowerCase()))) {
        try {
          const r = await call(`/auth/v1/admin/users/${a.user_id}`); if (!r?.ok) continue;
          const compte = await r.json();
          if (compte?.id !== a.user_id || !(compte.email_confirmed_at || compte.confirmed_at) || !majPossible(a) || ageAu(a.birth_date, t) < 18) continue;
          if (!(await droitAccompagnementAuto(compte, { call, now }))) continue;
          if (a.matching?.inscriptionVersion && (await profilACompleter(read, a.user_id).catch(() => ['?'])).length) continue; // profil à compléter d'abord (29 déc. 2026)
          const v = decisionAccompagnement(a.matching).demande_version + 1;
          const echec = await enregistrer(a, { ...etatAccompagnement(a.matching), statut: 'en_cours' }, { demande_version: v, decision: 'accepte', decision_origine: 'abonnement', decision_demande_version: v, decision_at: t.toISOString(), decision_par: null, motif_refus: null });
          if (!echec) acceptes += 1;
        } catch { /* la demande reste visible telle quelle ; Lamia peut toujours décider à la main */ }
      }
      if (acceptes) rows = await lireRows();
      // Classement et filtres (Lamia, 29 déc. 2026) : payé, coché pendant le live ou demande gratuite ; déjà proposé, en match, jamais proposé.
      const page_ = rows.slice(0, taille), refs = page_.map((a) => a.ref), emails = [...new Set(page_.map((a) => String(a.email || '').trim().toLowerCase()).filter(Boolean))];
      const [abos, props, liens1, liens2] = refs.length ? await Promise.all([
        emails.length ? read(`/rest/v1/abonnements?email=in.(${emails.map((e) => `"${encodeURIComponent(e)}"`).join(',')})&statut=in.(actif,essai)&formule=in.(passion,prestige)&select=email`).catch(() => []) : [],
        read(`/rest/v1/propositions?pour_ref=in.(${refs.join(',')})&select=pour_ref`).catch(() => []),
        read(`/rest/v1/annonce_interets?cible_ref=in.(${refs.join(',')})&statut=eq.mis_en_relation&select=cible_ref`).catch(() => []),
        read(`/rest/v1/annonce_interets?statut=eq.mis_en_relation&select=annonces!inner(ref)&annonces.ref=in.(${refs.join(',')})`).catch(() => []),
      ]) : [[], [], [], []];
      const abonnesPayants = new Set(abos.map((x) => String(x.email || '').toLowerCase()));
      const nbProps = new Map(); for (const x of props) nbProps.set(Number(x.pour_ref), (nbProps.get(Number(x.pour_ref)) || 0) + 1);
      const enMatch = new Set([...liens1.map((x) => Number(x.cible_ref)), ...liens2.map((x) => Number(x.annonces?.ref))]);
      const sourceDe = (a) => abonnesPayants.has(String(a.email || '').trim().toLowerCase()) || decisionAccompagnement(a.matching).decision_origine === 'abonnement' ? 'payant' : a.matching?.[CLE_ACCOMPAGNEMENT]?.source === 'live' ? 'live' : 'gratuit';
      const demandes = await Promise.all(page_.map(async (a) => {
        const id = a.matching?.[CLE_ACCOMPAGNEMENT]?.conversation_id;
        const fil = UUID.test(String(id || '')) ? (await read(`/rest/v1/confidence_threads?id=eq.${id}&select=id,email,channel,owner_user_id`))[0] : null;
        return { source: sourceDe(a), propositions: nbProps.get(a.ref) || 0, en_match: enMatch.has(a.ref), id: a.id, ref: a.ref, prenom: a.prenom || '', age: ageAu(a.birth_date, t), genre: a.genre || '', ville: a.ville || '', pays: a.pays || '', email: a.email || '', profil_statut: a.status, en_pause: Boolean(a.pause_at), engagement_a_confirmer: engagementAccompagnement(a.matching).a_confirmer, accompagnement_lamia: complet(a.matching), questionnaire: await lireQuestionnaire(a),
          conversation: fil && fil.id === id && fil.owner_user_id === a.user_id && fil.channel === 'conversation' && fil.email === String(a.email || '').trim().toLowerCase() ? { id, url: `/confidences-lamia/#${id}` } : null };
      }));
      return json({ ok: true, demandes, page, taille, suivante: rows.length > taille });
    }

    // Cocher une personne pendant le live (Lamia, 29 déc. 2026) : elle entre dans « Profils par Lamia », acceptée par Lamia.
    if (action === 'annonce_accompagnement_live') {
      const ref = Number.parseInt(b.ref, 10);
      if (!Number.isSafeInteger(ref) || ref < 1) return json({ error: 'bad_request' }, 400);
      const [a] = await read(`/rest/v1/annonces?ref=eq.${ref}&status=in.(a_verifier,publiee)&bloque_at=is.null&user_id=not.is.null&select=${CHAMPS}`).catch(() => []);
      if (!a || !majPossible(a)) return json({ error: 'profil_absent' }, 404);
      const avant = etatAccompagnement(a.matching), dec = decisionAccompagnement(a.matching);
      if (avant.actif && dec.decision === 'accepte') { const echec = await enregistrer(a, avant, { source: a.matching?.[CLE_ACCOMPAGNEMENT]?.source || 'live' }); return echec || json({ ok: true, deja: true }); }
      const v = avant.actif ? dec.demande_version : dec.demande_version + 1;
      const etat = { actif: true, demande_at: avant.actif && avant.demande_at ? avant.demande_at : t.toISOString(), statut: 'en_cours' };
      const echec = await enregistrer(a, etat, { source: 'live', demande_version: v, decision: 'accepte', decision_origine: 'lamia', decision_demande_version: v, decision_at: t.toISOString(), decision_par: user.id });
      if (echec) return echec;
      return json({ ok: true, ref: a.ref });
    }
    if (suivi || decider) {
      if (!UUID.test(String(b.id || '')) || (suivi ? !STATUTS.includes(b.statut) : !['accepte', 'refuse'].includes(b.decision)) || typeof b.demande_at !== 'string' || !Number.isFinite(Date.parse(b.demande_at)) || !Number.isSafeInteger(b.demande_version) || b.demande_version < 0 || b.demande_version >= Number.MAX_SAFE_INTEGER) return json({ error: 'bad_request' }, 400);
      const [a] = await read(`/rest/v1/annonces?id=eq.${b.id}&select=${CHAMPS}`);
      if (!a) return json({ error: 'demande_absente' }, 404);
      const avant = etatAccompagnement(a.matching);
      if (!avant.actif || !majPossible(a) || !a.user_id) return json({ error: 'demande_retiree' }, 409);
      if (b.demande_at !== avant.demande_at || b.demande_version !== decisionAccompagnement(a.matching).demande_version) return json({ error: 'preference_concurrente' }, 409);
      if (decider) {
        if (typeof b.motif !== 'undefined' && (typeof b.motif !== 'string' || b.motif.trim().length > 1000)) return json({ error: 'bad_request' }, 400);
        if (engagementAccompagnement(a.matching).a_confirmer) return json({ error: 'engagement_requis' }, 409);
        const r = await call(`/auth/v1/admin/users/${a.user_id}`);
        if (!r?.ok) throw new Error('abonnement_indisponible');
        const compte = await r.json();
        if (compte?.id !== a.user_id || !compte.email) throw new Error('abonnement_indisponible');
        const auto = await droitAccompagnementAuto(compte, { call, now });
        const decision = auto ? 'accepte' : b.decision;
        const actuelle = decisionAccompagnement(a.matching);
        if (actuelle.decision === 'accepte' && actuelle.decision_origine === 'abonnement' && b.decision === 'refuse') return json({ error: 'acceptation_abonnement' }, 409);
        if (auto && actuelle.decision === 'accepte' && b.decision === 'refuse') return json({ error: 'acceptation_abonnement' }, 409);
        if (actuelle.decision === decision) return json({ ok: true, id: a.id, ref: a.ref, accompagnement_lamia: complet(a.matching) });
        const etat = { ...avant, statut: decision === 'accepte' ? 'en_cours' : 'traite' };
        const version = b.demande_version + 1;
        const details = { demande_version: version, decision, decision_origine: auto ? 'abonnement' : 'lamia', decision_demande_version: version, decision_at: t.toISOString(), decision_par: auto ? null : user.id, motif_refus: decision === 'refuse' ? (b.motif || '').trim() || null : null };
        const echec = await enregistrer(a, etat, details); if (echec) return echec;
        if (auto && b.decision === 'refuse') return json({ error: 'acceptation_abonnement', accompagnement_lamia: complet(a.matching) }, 409);
        return json({ ok: true, id: a.id, ref: a.ref, accompagnement_lamia: complet(a.matching) });
      }
      if (['en_cours', 'propose', 'traite'].includes(b.statut) && !accompagnementAccepte(a.matching)) return json({ error: 'accompagnement_non_accepte' }, 409);
      const etat = { ...avant, statut: b.statut };
      if (avant.statut !== b.statut) { const version = b.demande_version + 1; const echec = await enregistrer(a, etat, { demande_version: version, decision_demande_version: version }); if (echec) return echec; }
      return json({ ok: true, id: a.id, ref: a.ref, accompagnement_lamia: complet(a.matching) });
    }

    if (action === 'annonce_accompagnement' && typeof b.actif !== 'boolean') return json({ error: 'bad_request' }, 400);
    // Pas de rapprochement par email : seule l'annonce liée au compte authentifié est modifiée.
    const [a] = await read(`/rest/v1/annonces?user_id=eq.${user.id}&status=in.(a_verifier,publiee,refusee)&select=${CHAMPS}&order=submitted_at.desc&limit=1`);
    if (!a) return json({ error: 'pas_de_profil' }, 404);
    if (a.user_id !== user.id) return json({ error: 'forbidden' }, 403);
    let avant = etatAccompagnement(a.matching);
    const verifierMembre = () => {
      const age = ageAu(a.birth_date, t);
      if (age === null || age < 18) return json({ error: 'mineur' }, 403);
      if (!majPossible(a)) return json({ error: 'profil_indisponible' }, 409);
      if (!user.email_confirmed_at && !user.confirmed_at) return json({ error: 'email_non_confirme' }, 403);
      return null;
    };
    if (action === 'annonce_lamia_questionnaire') {
      const interdit = verifierMembre(); if (interdit) return interdit;
      if (b.engagement !== true || b.engagement_version !== ENGAGEMENT_VERSION) return json({ error: 'engagement_requis', engagement: { version_attendue: ENGAGEMENT_VERSION, texte: ENGAGEMENT_TEXTE } }, 409);
      const q = nettoyerQuestionnaire(b.questionnaire);
      const champ = q && QUESTIONS.slice(0, 3).find(k => !q[k]);
      if (!q || champ) return json({ error: 'questionnaire_invalide', ...(champ ? { champ } : {}) }, 400);
      await obtenirOffre(); // Une panne de droits ne peut pas produire un succès partiel.
      const v = a.matching?.[CLE_ACCOMPAGNEMENT] || {};
      const id = await sauverQuestionnaire(a, q, `validation:${QUESTIONNAIRE_VERSION}`);
      const identique = v.questionnaire_id === id && validationQuestionnaire(a.matching, q).valide;
      const details = { questionnaire_id: id, questionnaire_valide_id: id,
        questionnaire_valide_at: identique ? v.questionnaire_valide_at : t.toISOString(),
        engagement_version: ENGAGEMENT_VERSION,
        engagement_at: engagementAccompagnement(a.matching).a_confirmer ? t.toISOString() : v.engagement_at,
        ...(!avant.actif && !identique ? { choix: null, choix_at: null } : {}) };
      if (Object.entries(details).some(([k, valeur]) => !isDeepStrictEqual(v[k], valeur))) {
        const echec = await enregistrer(a, avant, details); if (echec) return echec;
      }
      return json(await reponseMembre(a, avant));
    }
    const autoDisponible = await obtenirOffre();
    const questionnaireCourant = await lireQuestionnaire(a);
    if (action === 'annonce_accompagnement_etat') {
      // L'intention vient du stockage serveur. Le CAS ci-dessous empêche un retrait
      // concurrent ou une modification du questionnaire de réactiver le dossier.
      if (!avant.actif && choixDe(a.matching) === 'formule' && validationQuestionnaire(a.matching, questionnaireCourant).valide && !engagementAccompagnement(a.matching).a_confirmer && autoDisponible) {
        b = { actif: true, voie: 'formule' };
      } else {
      if (avant.actif && majPossible(a) && ageAu(a.birth_date, t) >= 18 && !(a.matching?.inscriptionVersion && (await profilACompleter(read, user.id).catch(() => ['?'])).length) && !engagementAccompagnement(a.matching).a_confirmer && (user.email_confirmed_at || user.confirmed_at) && decisionAccompagnement(a.matching).decision !== 'accepte' && autoDisponible) {
        const v = decisionAccompagnement(a.matching).demande_version + 1;
        const etat = { ...avant, statut: 'en_cours' };
        const echec = await enregistrer(a, etat, { demande_version: v, decision: 'accepte', decision_origine: 'abonnement', decision_demande_version: v, decision_at: t.toISOString(), decision_par: null, motif_refus: null }); if (echec) return echec;
        avant = etat;
      }
      return json(await reponseMembre(a, avant));
      }
    }
    if (b.actif) {
      const interdit = verifierMembre(); if (interdit) return interdit;
      // Les matchs de Lamia seulement une fois le profil complété (Lamia, 29 déc. 2026).
      const manquesProfil = a.matching?.inscriptionVersion ? await profilACompleter(read, user.id).catch(() => []) : [];
      if (manquesProfil.length) return json({ error: 'profil_a_completer', manques: manquesProfil }, 409);
      if (engagementAccompagnement(a.matching).a_confirmer && (b.engagement !== true || b.engagement_version !== ENGAGEMENT_VERSION)) return json({ error: 'engagement_requis', engagement: { version_attendue: ENGAGEMENT_VERSION, texte: ENGAGEMENT_TEXTE } }, 409);
      if (!avant.actif) {
        if (!validationQuestionnaire(a.matching, questionnaireCourant).valide) return json({ error: 'questionnaire_requis' }, 409);
        if (!['attente', 'formule'].includes(b.voie)) return json({ error: 'voie_requise' }, 400);
        if (b.voie === 'formule' && !autoDisponible) {
          const v = a.matching?.[CLE_ACCOMPAGNEMENT] || {};
          if (v.choix !== 'formule') {
            const echec = await enregistrer(a, avant, { choix: 'formule', choix_at: t.toISOString() }); if (echec) return echec;
          }
          return json(await reponseMembre(a, avant, null));
        }
      }
    }
    const etat = b.actif === avant.actif ? avant : b.actif ? { actif: true, demande_at: t.toISOString(), statut: 'a_voir' } : { ...avant, actif: false };
    let conversation;
    if (b.actif) {
      const v = a.matching?.[CLE_ACCOMPAGNEMENT] || {};
      const q = b.questionnaire === undefined ? null : nettoyerQuestionnaire(b.questionnaire);
      if (b.questionnaire !== undefined && !q) return json({ error: 'questionnaire_invalide' }, 400);
      const ancienQuestionnaire = questionnaireCourant;
      if (q && !isDeepStrictEqual(q, ancienQuestionnaire)) return json({ error: 'questionnaire_deja_enregistre' }, 409);
      const decision = decisionAccompagnement(a.matching);
      const nouvelle = !avant.actif;
      const auto = (nouvelle || decision.decision !== 'accepte') && autoDisponible;
      const demande_version = nouvelle || auto ? decision.demande_version + 1 : decision.demande_version;
      if (!Number.isSafeInteger(demande_version)) throw new Error('version_indisponible');
      const id = await choisirConversationAccompagnement({ user, preferree: v.conversation_id, autoriserAncien: a.user_id === user.id && UUID.test(String(v.conversation_id || '')), read, call });
      const reponses = ancienQuestionnaire;
      const questionnaire_id = reponses && !v.questionnaire_id ? await sauverQuestionnaire(a, reponses, `${demande_version}:${etat.demande_at}`) : v.questionnaire_id || null;
      const details = { conversation_id: id, ...(engagementAccompagnement(a.matching).a_confirmer ? { engagement_version: ENGAGEMENT_VERSION, engagement_at: t.toISOString() } : {}) };
      if (questionnaire_id && v.questionnaire_valide_at && !v.questionnaire_valide_id) details.questionnaire_valide_id = questionnaire_id;
      if (nouvelle) Object.assign(details, { demande_version, choix: b.voie, choix_at: t.toISOString(), questionnaire_demande_version: demande_version, questionnaire_id, decision: 'en_attente', decision_demande_version: demande_version, decision_at: null, decision_par: null, decision_origine: null, motif_refus: null });
      else if (questionnaire_id && !v.questionnaire_id) Object.assign(details, { questionnaire_id, questionnaire_demande_version: demande_version });
      if (auto) { etat.statut = 'en_cours'; Object.assign(details, { demande_version, decision: 'accepte', decision_demande_version: demande_version, decision_at: t.toISOString(), decision_par: null, decision_origine: 'abonnement', motif_refus: null }); }
      if (etat !== avant || Object.entries(details).some(([k, valeur]) => v[k] !== valeur)) { const echec = await enregistrer(a, etat, details); if (echec) return echec; }
      conversation = await ouvrirConversationAccompagnement({ user, id, nom: a.prenom || user.user_metadata?.first_name, questionnaire: await lireQuestionnaire(a), demande: `${a.matching?.[CLE_ACCOMPAGNEMENT]?.questionnaire_demande_version ?? demande_version}:${etat.demande_at}`, read, call, now });
      // Un retrait/réenrôlement sur un autre appareil gagne sur cette requête.
      // Le fil peut rester dans l'historique, mais aucun ancien succès ne redirige.
      const [courant] = await read(`/rest/v1/annonces?id=eq.${a.id}&user_id=eq.${user.id}&select=id,user_id,matching`);
      const actuel = etatAccompagnement(courant?.matching), signature = engagementAccompagnement(courant?.matching), attendue = engagementAccompagnement(a.matching);
      if (!courant || courant.user_id !== user.id || !actuel.actif || actuel.demande_at !== etat.demande_at || decisionAccompagnement(courant.matching).demande_version !== demande_version || signature.a_confirmer || signature.version !== attendue.version || signature.accepte_at !== attendue.accepte_at || courant.matching?.[CLE_ACCOMPAGNEMENT]?.conversation_id !== id) return json({ error: 'preference_concurrente' }, 409);
      a.matching = courant.matching;
      return json(await reponseMembre(a, actuel, conversation));
    } else {
      const v = a.matching?.[CLE_ACCOMPAGNEMENT] || {};
      if (etat !== avant || v.choix != null || v.choix_at != null) {
        const echec = await enregistrer(a, etat, { choix: null, choix_at: null }); if (echec) return echec;
      }
    }
    return json(await reponseMembre(a, etat, conversation));
  } catch (e) { return json({ error: e?.message === 'abonnement_indisponible' ? 'abonnement_indisponible' : 'temporary_failure' }, 503); }
}
