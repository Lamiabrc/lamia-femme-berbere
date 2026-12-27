import { createHash } from 'node:crypto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const URL_CONVERSATION = '/confidences/#conversation';
const ACCUEIL = 'Accueil automatique du parcours « Profils par Lamia ». Ton engagement de sérieux est enregistré. Tu peux écrire à Lamia ici pour préciser ta recherche. Tu gardes le choix d’accepter ou de refuser chaque proposition. Avec les personnes dont tu acceptes la proposition, prends le temps d’un échange respectueux. Tes propositions : https://lamia-femme-berbere.com/mon-espace/#propositions';
const emailDe = (user) => String(user?.email || '').trim().toLowerCase();
const identifiant = (type, user, fil = '') => {
  const h = createHash('sha256').update(JSON.stringify([type, user.id, emailDe(user), fil])).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const proprietaire = (thread, user) => thread?.owner_user_id === user.id && thread.email === emailDe(user) && thread.channel === 'conversation' && UUID.test(thread.id);
const messageId = (user, fil) => identifiant('tayri-accompagnement-accueil-v1', user, fil);
const questionnaireId = (user, fil, demande) => identifiant(`tayri-accompagnement-questionnaire-v1:${demande}`, user, fil);
const textesQuestionnaire = (q) => {
  const libelles = { besoins: 'Mes besoins et mes attentes', criteres: 'Mes critères', pourquoi_lamia: 'Pourquoi je demande l’aide de Lamia', contexte: 'Mon contexte de recherche' };
  const reponses = Object.entries(libelles).filter(([k]) => q?.[k]).map(([k, titre]) => `${titre}\n${q[k]}`);
  if (!reponses.length) return [];
  const morceaux = []; let courant = 'Mes réponses pour préparer ma discussion privée avec Lamia';
  for (const reponse of reponses) {
    if (courant.length + reponse.length + 2 > 7800) { morceaux.push(courant); courant = reponse; }
    else courant += `\n\n${reponse}`;
  }
  morceaux.push(courant); return morceaux;
};
const lireFil = async (id, read) => (await read(`/rest/v1/confidence_threads?id=eq.${id}&select=id,email,name,channel,owner_user_id,last_message_at`))[0];

// Préparer un identifiant ne crée rien : il sera ancré dans la préférence par son
// écriture conditionnelle avant tout INSERT, pour partager le même fil en concurrence.
export async function choisirConversationAccompagnement({ user, preferree, autoriserAncien = false, read, call }) {
  if (UUID.test(String(preferree || ''))) {
    const t = await lireFil(preferree, read);
    if (t && proprietaire(t, user)) return t.id;
    if (t) {
      // Seul le fil déjà ancré dans un profil possédé peut être lié au compte.
      // Aucun rapprochement global par email, aucune reprise d'un autre compte.
      if (!autoriserAncien || t.owner_user_id != null || t.email !== emailDe(user) || t.channel !== 'conversation' || !call) throw new Error('proprietaire_conversation');
      const r = await call(`/rest/v1/confidence_threads?id=eq.${t.id}&owner_user_id=is.null&email=eq.${encodeURIComponent(emailDe(user))}&channel=eq.conversation&select=id,email,channel,owner_user_id`, {
        method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ owner_user_id: user.id }),
      });
      if (!r?.ok) throw new Error('proprietaire_conversation');
      const rows = await r.json();
      if (!Array.isArray(rows) || rows.length !== 1 || !proprietaire(rows[0], user)) throw new Error('proprietaire_conversation');
      return t.id;
    }
  }
  const fils = await read(`/rest/v1/confidence_threads?owner_user_id=eq.${user.id}&email=eq.${encodeURIComponent(emailDe(user))}&channel=eq.conversation&select=id,email,channel,owner_user_id,last_message_at&order=last_message_at.desc,id.asc&limit=1`);
  if (fils.length) {
    if (!proprietaire(fils[0], user)) throw new Error('proprietaire_conversation');
    return fils[0].id;
  }
  return identifiant('tayri-accompagnement-conversation-v1', user);
}

// Vérification réelle, également utilisée par GET : ni création ni message.
export async function lireConversationAccompagnement({ user, id, read }) {
  if (!UUID.test(String(id || ''))) return null;
  const thread = await lireFil(id, read);
  if (!thread || !proprietaire(thread, user)) return null;
  const [message] = await read(`/rest/v1/confidence_messages?id=eq.${messageId(user, id)}&select=id,thread_id,author,ready,body,created_at`);
  if (!message || message.thread_id !== id || message.author !== 'lamia' || message.ready !== true || !message.body) return null;
  return { id, url: URL_CONVERSATION };
}

// Aucun appel à ecrireDeLamia/prévenirVisiteur : cet accueil est uniquement en app,
// sans email ni push, et ne modifie pas les droits généraux des Confidences.
export async function ouvrirConversationAccompagnement({ user, id, nom, questionnaire = null, demande = '', read, call, now }) {
  if (!UUID.test(String(id || ''))) throw new Error('conversation_invalide');
  const mail = emailDe(user), t = now().toISOString();
  const existant = await lireFil(id, read);
  if (existant && !proprietaire(existant, user)) throw new Error('proprietaire_conversation');
  if (!existant) {
    const r = await call('/rest/v1/confidence_threads?on_conflict=id', {
      method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
      body: JSON.stringify({ id, owner_user_id: user.id, email: mail, name: String(nom || '').trim().slice(0, 80) || mail.split('@')[0].slice(0, 80), channel: 'conversation', status: 'en_cours', created_at: t, last_message_at: t }),
    });
    if (!r.ok) throw new Error('conversation_indisponible');
  }
  const thread = await lireFil(id, read);
  if (!thread || !proprietaire(thread, user)) throw new Error('conversation_non_confirmee');
  const r = await call('/rest/v1/confidence_messages?on_conflict=id', {
    method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
    body: JSON.stringify({ id: messageId(user, id), thread_id: id, author: 'lamia', body: ACCUEIL, ready: true, created_at: t }),
  });
  if (!r.ok) throw new Error('accueil_indisponible');
  const conversation = await lireConversationAccompagnement({ user, id, read });
  if (!conversation) throw new Error('accueil_non_confirme');
  // Réponses privées en texte brut, comme les messages ordinaires ; les vues les
  // échappent à l'affichage. Leur ID est stable pour une demande et ses reprises.
  const bodies = textesQuestionnaire(questionnaire);
  let reponses = null;
  for (const [partie, body] of bodies.entries()) {
    if (!demande) throw new Error('demande_absente');
    const qid = questionnaireId(user, id, `${demande}:${partie}`);
    const q = await call('/rest/v1/confidence_messages?on_conflict=id', {
      method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
      body: JSON.stringify({ id: qid, thread_id: id, author: 'visiteur', body, ready: true, created_at: t }),
    });
    if (!q.ok) throw new Error('questionnaire_indisponible');
    [reponses] = await read(`/rest/v1/confidence_messages?id=eq.${qid}&select=id,thread_id,author,ready,body,created_at`);
    if (!reponses || reponses.thread_id !== id || reponses.author !== 'visiteur' || reponses.ready !== true || reponses.body !== body) throw new Error('questionnaire_non_confirme');
  }
  const [accueil] = await read(`/rest/v1/confidence_messages?id=eq.${messageId(user, id)}&select=created_at`);
  const message = reponses && Date.parse(reponses.created_at) > Date.parse(accueil?.created_at) ? reponses : accueil;
  const dateMessage = Date.parse(message?.created_at), dateFil = Date.parse(thread.last_message_at);
  if (Number.isFinite(dateMessage) && Number.isFinite(dateFil) && dateFil < dateMessage) {
    const iso = new Date(dateMessage).toISOString();
    const maj = await call(`/rest/v1/confidence_threads?id=eq.${id}&owner_user_id=eq.${user.id}&email=eq.${encodeURIComponent(mail)}&channel=eq.conversation&last_message_at=lt.${encodeURIComponent(iso)}`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ last_message_at: iso }),
    });
    if (!maj.ok) throw new Error('conversation_indisponible');
  }
  // Ne jamais annoncer un fil prêt si son identité ou son accueil ont changé.
  const confirme = await lireConversationAccompagnement({ user, id, read });
  if (!confirme) throw new Error('conversation_non_confirmee');
  return confirme;
}
