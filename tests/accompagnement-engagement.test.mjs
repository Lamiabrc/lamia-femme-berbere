import test from 'node:test';
import assert from 'node:assert/strict';
import { backend } from './fake-confidences.mjs';
import { handleConfidences } from '../lib/confidences.mjs';
import { ENGAGEMENT_VERSION, ENGAGEMENT_TEXTE, QUESTIONNAIRE_VERSION } from '../lib/accompagnement-lamia.mjs';
import { choisirConversationAccompagnement } from '../lib/accompagnement-conversation.mjs';

const uid = '10000000-0000-4000-8000-000000000001';
const aid = '20000000-0000-4000-8000-000000000001';
const autre = '10000000-0000-4000-8000-000000000002';
const date = '2026-12-19T12:00:00.000Z';
const membre = { id: uid, email: 'membre@example.test', email_confirmed_at: date, app_metadata: {}, user_metadata: { first_name: 'Nina' } };
const visiteur = { id: autre, email: 'autre@example.test', email_confirmed_at: date, app_metadata: {} };
const admin = { id: '10000000-0000-4000-8000-000000000003', email: 'lamia@example.test', email_confirmed_at: date, app_metadata: { role: 'admin' } };
const env = { SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture', CONFIDENCES_OUVERTES: 'false' };
const questionnaire = { version: QUESTIONNAIRE_VERSION, besoins: 'Une recherche sérieuse.', criteres: 'Des valeurs communes.', pourquoi_lamia: 'Un avis humain.', contexte: '' };
const adhesion = { action: 'annonce_accompagnement', actif: true, voie: 'attente', engagement: true, engagement_version: ENGAGEMENT_VERSION };
const accueils = m => m.db.confidence_messages.filter(x => x.author === 'lamia' && x.body?.startsWith('Accueil automatique'));
const reponsesEnFil = m => m.db.confidence_messages.filter(x => x.author === 'visiteur' && x.body?.startsWith('Mes réponses pour préparer ma discussion privée avec Lamia'));

function monde({ ancien = null, confirme = true } = {}) {
  const user = { ...membre, ...(confirme ? {} : { email_confirmed_at: null }) };
  const be = backend({ users: { S: user, A: visiteur, L: admin } });
  be.db.annonces.push({ id: aid, ref: 21, user_id: uid, email: user.email, prenom: 'Nina', birth_date: '1994-01-01', status: 'publiee', submitted_at: date, matching: { zoneGeo: 'France', accompagnement_lamia: ancien || { questionnaire: { ...questionnaire }, questionnaire_valide_at: date } } });
  let t = date;
  const agir = async (b, { token = 'S', fetcher = be.fetcher } = {}) => {
    const r = await handleConfidences(new Request('https://site.test/api/confidences', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(b) }), { env, fetcher, now: () => new Date(t), etat: async () => ({ abonnement: null, unites: {} }) });
    return { status: r.status, ...await r.json() };
  };
  return { ...be, agir, user, avancer: (v) => { t = v; } };
}

test('un ancien parcours actif ne signe rien sur GET ni sur répétition sans engagement explicite', async () => {
  const ancien = { actif: true, demande_at: '2026-12-18T10:00:00.000Z', statut: 'en_cours' }, m = monde({ ancien });
  const etat = await m.agir({ action: 'annonce_accompagnement_etat' });
  assert.equal(etat.engagement.a_confirmer, true); assert.equal(etat.engagement.accepte_at, null); assert.equal(etat.conversation, null);
  assert.equal((await m.agir({ action: 'annonce_accompagnement', actif: true })).error, 'engagement_requis');
  assert.equal((await m.agir({ ...adhesion, engagement: false })).error, 'engagement_requis');
  assert.equal((await m.agir({ ...adhesion, engagement_version: 'ancienne' })).error, 'engagement_requis');
  assert.deepEqual(m.db.annonces[0].matching.accompagnement_lamia, ancien);
  assert.equal(m.db.confidence_threads.length, 0); assert.equal(m.db.confidence_messages.length, 0);
  const accepte = await m.agir(adhesion);
  assert.equal(accepte.status, 200); assert.equal(accepte.engagement.accepte_at, date);
  assert.equal(accepte.accompagnement_lamia.demande_at, ancien.demande_at); assert.equal(accepte.accompagnement_lamia.statut, 'en_cours');
});

test('adhésion : date et version serveur, accueil explicite en app et aucune notification supplémentaire', async () => {
  const m = monde(), r = await m.agir({ ...adhesion, engagement_at: '1900-01-01', conversation_id: autre, statut: 'traite' });
  assert.equal(r.status, 200); assert.equal(r.engagement.version, ENGAGEMENT_VERSION); assert.equal(r.engagement.accepte_at, date); assert.equal(r.engagement.a_confirmer, false); assert.equal(r.engagement.texte, ENGAGEMENT_TEXTE);
  assert.match(r.conversation.id, /^[0-9a-f-]{36}$/); assert.equal(r.conversation.url, '/confidences/#conversation');
  assert.equal(m.db.confidence_threads.length, 1); assert.equal(m.db.confidence_messages.length, 2);
  assert.equal(accueils(m).length, 1); assert.equal(reponsesEnFil(m).length, 1);
  assert.match(reponsesEnFil(m)[0].body, /Des valeurs communes/);
  assert.equal(m.db.confidence_threads[0].email, membre.email); assert.equal(m.db.confidence_threads[0].channel, 'conversation');
  assert.equal(m.db.confidence_messages[0].author, 'lamia'); assert.equal(m.db.confidence_messages[0].ready, true);
  assert.match(m.db.confidence_messages[0].body, /Accueil automatique/); assert.match(m.db.confidence_messages[0].body, /choix d’accepter ou de refuser/);
  assert.equal(m.mails.length, 0); assert.equal(m.pushes.length, 0);
});

test('répétition, suivi admin, retrait et réactivation gardent le même fil et un seul accueil', async () => {
  const m = monde(), premier = await m.agir(adhesion);
  assert.equal((await m.agir({ action: 'annonce_accompagnement', actif: true })).conversation.id, premier.conversation.id);
  const accepte = await m.agir({ action: 'annonce_accompagnement_decider', id: aid, demande_at: date, demande_version: premier.accompagnement_lamia.demande_version, decision: 'accepte' }, { token: 'L' });
  assert.equal(accepte.status, 200);
  const suivi = await m.agir({ action: 'annonce_accompagnement_suivi', id: aid, demande_at: date, demande_version: accepte.accompagnement_lamia.demande_version, statut: 'en_cours' }, { token: 'L' });
  assert.equal(suivi.status, 200);
  assert.equal(m.db.annonces[0].matching.accompagnement_lamia.engagement_at, date);
  const retire = await m.agir({ action: 'annonce_accompagnement', actif: false });
  assert.equal(retire.conversation, null); assert.equal(retire.choix, null);
  assert.equal(m.db.confidence_threads[0].id, premier.conversation.id);
  assert.equal(m.db.annonces[0].matching.accompagnement_lamia.conversation_id, premier.conversation.id);
  assert.equal(m.db.annonces[0].matching.accompagnement_lamia.engagement_version, ENGAGEMENT_VERSION);
  m.avancer('2026-12-20T12:00:00.000Z');
  assert.equal((await m.agir({ action: 'annonce_accompagnement', actif: true })).error, 'voie_requise');
  assert.equal(m.db.annonces[0].matching.accompagnement_lamia.actif, false);
  const reprise = await m.agir(adhesion);
  assert.equal(reprise.engagement.accepte_at, date);
  assert.equal(reprise.accompagnement_lamia.demande_at, '2026-12-20T12:00:00.000Z');
  assert.equal(reprise.conversation.id, premier.conversation.id);
  assert.equal(m.db.confidence_threads.length, 1); assert.equal(m.db.confidence_messages.length, 3);
  assert.equal(accueils(m).length, 1); assert.equal(reponsesEnFil(m).length, 2);
});

test('un membre peut retirer son choix sans email confirmé mais ne peut pas ouvrir le fil', async () => {
  const m = monde({ confirme: false, ancien: { actif: true, demande_at: date, statut: 'a_voir' } });
  assert.equal((await m.agir(adhesion)).error, 'email_non_confirme');
  assert.equal((await m.agir({ action: 'annonce_accompagnement', actif: false })).status, 200);
  assert.equal(m.db.confidence_threads.length, 0);
});

test('une conversation propre existante est réutilisée sans effacer son historique', async () => {
  const m = monde(), id = '30000000-0000-4000-8000-000000000001';
  m.db.confidence_threads.push({ id, owner_user_id: membre.id, email: membre.email, name: 'Nina', channel: 'conversation', last_message_at: '2026-12-01T10:00:00Z', unread_lamia: 2, unread_visitor: 0 });
  m.db.confidence_messages.push({ id: 'ancien-message', thread_id: id, author: 'visiteur', body: 'Mon ancien message', ready: true, created_at: '2026-12-01T10:00:00Z' });
  const r = await m.agir(adhesion); assert.equal(r.status, 200); assert.equal(r.conversation.id, id);
  await m.agir(adhesion);
  assert.equal(m.db.confidence_threads.length, 1); assert.equal(m.db.confidence_messages.length, 3);
  assert.equal(accueils(m).length, 1); assert.equal(reponsesEnFil(m).length, 1);
  assert.equal(m.db.confidence_messages[0].body, 'Mon ancien message'); assert.equal(m.db.confidence_threads[0].unread_lamia, 2);
});

test('la conversation ouverte donne uniquement la réponse au fil privé sans ouvrir les Confidences globales', async () => {
  const m = monde();
  assert.equal((await m.agir({ action: 'ecrire', body: 'Un nouveau fil', consent: true })).error, 'reserve_abonnes');
  const ouvert = await m.agir(adhesion);
  const mes = await m.agir({ action: 'mes_conversations' }); assert.equal(mes.abonne, false); assert.equal(mes.threads[0].lamia_a_ecrit, true);
  assert.equal((await m.agir({ action: 'ecrire', thread_id: ouvert.conversation.id, body: 'Bonjour Lamia' })).status, 200);
  assert.equal((await m.agir({ action: 'ecrire', body: 'Autre fil', consent: true })).error, 'reserve_abonnes');
  const autreCompte = await m.agir({ action: 'mes_conversations' }, { token: 'A' }); assert.deepEqual(autreCompte.threads, []);
  assert.notEqual((await m.agir({ action: 'ecrire', thread_id: ouvert.conversation.id, body: 'intrus' }, { token: 'A' })).status, 200);
});

test('une erreur d’insertion n’annonce pas de conversation prête ; le retry reprend le choix signé', async () => {
  const m = monde();
  const panne = async (u, o) => String(u).includes('/confidence_messages?') && o?.method === 'POST' ? Response.json({}, { status: 400 }) : m.fetcher(u, o);
  const r = await m.agir(adhesion, { fetcher: panne }); assert.equal(r.status, 503); assert.equal(r.conversation, undefined);
  const etat = await m.agir({ action: 'annonce_accompagnement_etat' }); assert.equal(etat.accompagnement_lamia.actif, true); assert.equal(etat.engagement.a_confirmer, false); assert.equal(etat.conversation, null);
  const repris = await m.agir({ action: 'annonce_accompagnement', actif: true }); assert.equal(repris.status, 200); assert.ok(repris.conversation);
  assert.equal(m.db.confidence_threads.length, 1); assert.equal(m.db.confidence_messages.length, 2);
  assert.equal(accueils(m).length, 1); assert.equal(reponsesEnFil(m).length, 1);
});

test('un timeout après insertion et deux activations concurrentes ne dupliquent pas l’accueil', async () => {
  const m = monde(); let coupe = false;
  const fetcher = async (u, o) => { const r = await m.fetcher(u, o); if (!coupe && String(u).includes('/confidence_messages?') && o?.method === 'POST') { coupe = true; throw new TypeError('réponse perdue'); } return r; };
  assert.equal((await m.agir(adhesion, { fetcher })).status, 503);
  assert.equal((await m.agir({ action: 'annonce_accompagnement', actif: true })).status, 200);
  assert.equal(m.db.confidence_messages.length, 2); assert.equal(accueils(m).length, 1); assert.equal(reponsesEnFil(m).length, 1);
  const simultane = monde();
  const rs = await Promise.all([simultane.agir(adhesion), simultane.agir(adhesion)]);
  assert.ok(rs.some((r) => r.status === 200)); assert.ok(rs.every((r) => [200, 409].includes(r.status)));
  assert.equal((await simultane.agir(adhesion)).status, 200);
  assert.equal(simultane.db.confidence_threads.length, 1); assert.equal(simultane.db.confidence_messages.length, 2);
  assert.equal(accueils(simultane).length, 1); assert.equal(reponsesEnFil(simultane).length, 1);
});

test('les conflits d’identité ne changent ni email ni canal et ne créent aucun accueil', async () => {
  for (const donnees of [{ email: visiteur.email, channel: 'conversation' }, { email: membre.email, channel: 'ecrit' }]) {
    const m = monde(), id = await choisirConversationAccompagnement({ user: membre, read: async () => [] });
    m.db.confidence_threads.push({ id, name: 'Conserver', last_message_at: date, ...donnees });
    const r = await m.agir(adhesion); assert.equal(r.status, 503); assert.equal(m.db.confidence_threads[0].email, donnees.email); assert.equal(m.db.confidence_threads[0].channel, donnees.channel); assert.equal(m.db.confidence_messages.length, 0);
    assert.equal((await m.agir({ action: 'annonce_accompagnement_etat' })).conversation, null);
  }
});

test('les identifiants de nouveaux fils dépendent du compte et de son email normalisé', async () => {
  const lire = (user) => choisirConversationAccompagnement({ user, read: async () => [] });
  const id = await lire(membre);
  assert.equal(id, await lire({ ...membre, email: ' Membre@Example.Test ' }));
  assert.notEqual(id, await lire({ ...membre, id: autre })); assert.notEqual(id, await lire({ ...membre, email: visiteur.email }));
});

test('un retrait ou une nouvelle demande pendant l’accueil interdit le succès de l’ancienne requête', async () => {
  for (const remplacement of [false, true]) {
    const m = monde(); let change = false;
    const fetcher = async (u, o) => {
      const r = await m.fetcher(u, o);
      if (!change && String(u).includes('/confidence_messages?') && o?.method === 'POST') {
        change = true;
        const v = m.db.annonces[0].matching.accompagnement_lamia;
        v.actif = remplacement;
        if (remplacement) { v.demande_at = '2026-12-20T12:00:00.000Z'; v.engagement_at = v.demande_at; }
      }
      return r;
    };
    const r = await m.agir(adhesion, { fetcher });
    assert.equal(r.error, 'preference_concurrente'); assert.equal(r.conversation, undefined);
    assert.equal(m.db.annonces[0].matching.accompagnement_lamia.actif, remplacement);
    if (remplacement) assert.equal(m.db.annonces[0].matching.accompagnement_lamia.demande_at, '2026-12-20T12:00:00.000Z');
    assert.equal(m.db.confidence_threads.length, 1); assert.equal(m.db.confidence_messages.length, 2);
    assert.equal(accueils(m).length, 1); assert.equal(reponsesEnFil(m).length, 1);
  }
});

test('un message concurrent plus récent gagne la mise à jour de date sans faire échouer l’ouverture', async () => {
  const m = monde(), id = '30000000-0000-4000-8000-000000000001', recente = '2026-12-19T12:00:01.000Z';
  m.db.confidence_threads.push({ id, owner_user_id: membre.id, email: membre.email, name: 'Nina', channel: 'conversation', last_message_at: '2026-12-01T10:00:00Z' });
  let filtre = '';
  const fetcher = async (u, o) => {
    if (String(u).includes('/confidence_threads?') && o?.method === 'PATCH') {
      filtre = new URL(u).searchParams.get('last_message_at');
      m.db.confidence_threads[0].last_message_at = recente;
      m.db.confidence_messages.push({ id: 'plus-recent', thread_id: id, author: 'visiteur', body: 'Message concurrent', ready: true, created_at: recente });
    }
    return m.fetcher(u, o);
  };
  assert.equal((await m.agir(adhesion, { fetcher })).status, 200);
  assert.equal(filtre, `lt.${date}`); assert.equal(m.db.confidence_threads[0].last_message_at, recente);
});

test('la comparaison des dates du fil utilise les instants et non leur tri lexical', async () => {
  const m = monde(), id = '30000000-0000-4000-8000-000000000001', recente = '2026-12-19T10:30:00-02:00';
  m.db.confidence_threads.push({ id, owner_user_id: membre.id, email: membre.email, name: 'Nina', channel: 'conversation', last_message_at: recente });
  let patches = 0;
  const fetcher = (u, o) => { if (String(u).includes('/confidence_threads?') && o?.method === 'PATCH') patches++; return m.fetcher(u, o); };
  assert.equal((await m.agir(adhesion, { fetcher })).status, 200);
  assert.equal(patches, 0); assert.equal(m.db.confidence_threads[0].last_message_at, recente);
});
