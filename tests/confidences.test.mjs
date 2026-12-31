import test from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { backend } from './fake-confidences.mjs';
import { handleConfidences, verifierFichiers, jeton, jetonValide, enSilence, reglagesPropres } from '../lib/confidences.mjs';
import { b64u } from '../lib/webpush.mjs';

// Les Confidences sont fermées depuis le 15 nov. 2026 ; ces tests vérifient leur fonctionnement quand elles sont rouvertes.
const env = { SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture', RESEND_API_KEY: 're_test', CONFIDENCES_OUVERTES: 'true', EMAILS_TOUS: '1' };

const req = (b, token, ip = '1.2.3.4') => new Request('https://x/api/confidences', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(b) });
const call = async (be, b, token, ip) => { const r = await handleConfidences(req(b, token, ip), { env, fetcher: be.fetcher, etat: async (m) => ({ abonnement: m.startsWith('gratuit') ? null : { formule: 'passion' } }) }); return { status: r.status, body: await r.json() }; };
const lamia = { id: 'lamia', email: 'lamia@exemple.fr', email_confirmed_at: '2026', app_metadata: { role: 'admin' } };
const nadia = { id: 'nadia', email: 'nadia@exemple.fr', email_confirmed_at: '2026', app_metadata: {} };
const gratuit = { id: 'g', email: 'gratuit@exemple.fr', email_confirmed_at: '2026', app_metadata: {} };
const sara = { id: 'sara', email: 'sara@exemple.fr', email_confirmed_at: '2026', app_metadata: {} };

test('fichiers : types, tailles et nombre contrôlés', () => {
  assert.equal(verifierFichiers([{ type: 'application/x-msdownload', size: 10 }]).error, 'file_type');
  assert.equal(verifierFichiers([{ type: 'image/png', size: 13 * 1024 * 1024 }]).error, 'file_size');
  assert.equal(verifierFichiers(Array(7).fill({ type: 'image/png', size: 10 })).error, 'too_many_files');
  const { files } = verifierFichiers([{ type: 'audio/webm;codecs=opus', size: 5000, duration: 42 }, { type: 'application/pdf', size: 20, name: 'capture.pdf' }]);
  assert.deepEqual(files.map((f) => [f.kind, f.mime, f.duration]), [['audio', 'audio/webm', 42], ['document', 'application/pdf', null]]);
});

test('jeton de fin d’envoi signé et limité dans le temps', () => {
  const t = jeton(env, 'm1', 0);
  assert.ok(jetonValide(env, 'm1', t, 1000));
  assert.ok(!jetonValide(env, 'm2', t, 1000));
  assert.ok(!jetonValide(env, 'm1', t, 3 * 3600e3));
});

test('heures de silence (heure de Paris) et réglages nettoyés', () => {
  const r = { silence_debut: 23, silence_fin: 7 };
  assert.ok(enSilence(r, new Date('2026-10-16T22:30:00Z'))); // 00 h 30 à Paris
  assert.ok(!enSilence(r, new Date('2026-10-16T10:00:00Z')));
  assert.deepEqual(reglagesPropres({ email_alerte: 'pas un email', silence_debut: 30, alertes_push: false }).email_alerte, '');
  assert.equal(reglagesPropres({ silence_debut: 30 }).silence_debut, null);
});

test('confidence vocale d’un abonné : envoi signé, alerte push sans contenu, pas d’email', async () => {
  const be = backend({ users: { L: lamia, N: nadia } });
  const ua = createECDH('prime256v1'); ua.generateKeys();
  be.db.push_subscriptions.push({ id: 'p1', user_id: 'lamia', pour: 'lamia', endpoint: 'https://push.example/abc', p256dh: b64u(ua.getPublicKey()), auth: b64u(randomBytes(16)) });
  be.db.platform_settings.push({ key: 'confidences_reglages', value: { email_alerte: 'alerte@exemple.fr' } });

  assert.equal((await call(be, { action: 'envoyer', name: 'Nadia', email: 'nadia@exemple.fr', body: 'Bonjour' }, 'N')).body.error, 'consent_required');
  const r = await call(be, { action: 'envoyer', channel: 'vocal', consent: true, name: 'Nadia', email: 'Nadia@Exemple.fr', files: [{ type: 'audio/webm', size: 30000, duration: 61 }, { type: 'image/jpeg', size: 2000, name: 'photo.jpg' }] }, 'N');
  assert.equal(r.status, 200);
  assert.equal(r.body.uploads.length, 2);
  assert.match(r.body.uploads[0].url, /\/storage\/v1\/object\/upload\/sign\/confidences\/.+token=/);
  assert.equal(be.db.confidence_threads[0].email, 'nadia@exemple.fr');
  // Le message n'est pas visible avant la fin de l'envoi.
  assert.equal(be.db.confidence_messages[0].ready, false);
  assert.equal((await call(be, { action: 'finaliser', message_id: r.body.message_id, token: 'faux' })).status, 403);

  be.storage.add(r.body.uploads[0].path); // seul le vocal est arrivé
  const f = await call(be, { action: 'finaliser', message_id: r.body.message_id, token: r.body.token });
  assert.equal(f.body.fichiers, 1);
  assert.equal(be.db.confidence_files.length, 1);
  assert.equal(be.db.confidence_messages[0].ready, true);
  assert.equal(be.db.confidence_threads[0].unread_lamia, 1);
  assert.equal(f.body.alerte.push, 1);
  assert.equal(be.pushes[0].headers['Content-Encoding'], 'aes128gcm');
  assert.match(be.pushes[0].headers.Authorization, /^vapid t=.+, k=.+/);
  assert.ok(be.db.platform_settings.find((s) => s.key === 'vapid').value.privateJwk.d, 'clé privée gardée côté serveur');
  assert.equal(f.body.alerte.email, false);
  assert.equal(be.mails.length, 0, 'les confidences se lisent dans l’appli : email réservé aux ventes et encaissements');
});

test('protection contre les envois abusifs et les robots', async () => {
  const be = backend({ users: { N: nadia } });
  const base = { action: 'envoyer', consent: true, name: 'X', email: 'x@exemple.fr', body: 'coucou' };
  assert.equal((await call(be, { ...base, website: 'spam' })).body.thread_id, null);
  assert.equal(be.db.confidence_threads.length, 0);
  for (let i = 0; i < 6; i++) assert.equal((await call(be, base, 'N', '9.9.9.9')).status, 200);
  assert.equal((await call(be, base, 'N', '9.9.9.9')).status, 429);
  assert.equal((await call(be, base, 'N', '8.8.8.8')).status, 200);
});

test('conversation privée : la personne connectée par lien email retrouve ses échanges, Lamia répond', async () => {
  const be = backend({ users: { L: lamia, S: sara } });
  assert.equal((await call(be, { action: 'mes_conversations' })).status, 401);
  const w = await call(be, { action: 'ecrire', consent: true, name: 'Sara', body: 'Je voudrais te parler' }, 'S');
  await call(be, { action: 'finaliser', message_id: w.body.message_id, token: w.body.token });
  // Une confidence écrite ou vocale du même compte apparaît aussi.
  const old = await call(be, { action: 'envoyer', consent: true, name: 'Sara', email: 'sara@exemple.fr', body: 'Première confidence' }, 'S');
  await call(be, { action: 'finaliser', message_id: old.body.message_id, token: old.body.token });

  assert.equal((await call(be, { action: 'lamia_liste' }, 'S')).status, 403);
  const liste = await call(be, { action: 'lamia_liste' }, 'L');
  assert.equal(liste.body.threads.length, 2);
  assert.equal(liste.body.non_lus, 2);
  const tid = w.body.thread_id;
  const rep = await call(be, { action: 'lamia_repondre', thread_id: tid, body: 'Je t’écoute', files: [{ type: 'audio/mp4', size: 900 }] }, 'L');
  be.storage.add(rep.body.uploads[0].path);
  const fin = await call(be, { action: 'finaliser', message_id: rep.body.message_id, token: rep.body.token });
  assert.equal(fin.body.alerte.visiteur, true);
  assert.deepEqual(be.mails.at(-1).to, ['sara@exemple.fr']);
  assert.doesNotMatch(be.mails.at(-1).html, /Je t’écoute/, 'la réponse n’est pas recopiée dans l’email');
  assert.equal(be.db.confidence_threads.find((t) => t.id === tid).status, 'en_cours');

  const mine = await call(be, { action: 'mes_conversations' }, 'S');
  assert.equal(mine.body.threads.length, 2);
  const fil = mine.body.threads.find((t) => t.id === tid);
  assert.deepEqual(fil.messages.map((m) => m.author), ['visiteur', 'lamia']);
  assert.match(fil.messages[1].files[0].url, /object\/sign\/confidences\/.+token=/);
  assert.equal(fil.messages[1].files[0].storage_path, undefined);

  // Une autre personne ne peut ni lire ni écrire dans ce fil.
  assert.equal((await call(be, { action: 'ecrire', thread_id: tid, body: 'intrus' }, 'L')).status, 404);

  assert.equal((await call(be, { action: 'lamia_statut', thread_id: tid, status: 'termine' }, 'L')).body.ok, true);
  assert.equal((await call(be, { action: 'supprimer_ma_conversation', thread_id: tid }, 'S')).body.ok, true);
  assert.equal(be.db.confidence_threads.length, 1);
  assert.equal(be.storage.size, 0);
});

test('alertes groupées : pas plus d’une notification par conversation toutes les 10 minutes', async () => {
  const be = backend({ users: { S: sara } });
  be.db.platform_settings.push({ key: 'confidences_reglages', value: { email_alerte: 'alerte@exemple.fr' } });
  const a = await call(be, { action: 'ecrire', consent: true, body: 'un' }, 'S');
  await call(be, { action: 'finaliser', message_id: a.body.message_id, token: a.body.token });
  const b = await call(be, { action: 'ecrire', thread_id: a.body.thread_id, body: 'deux' }, 'S');
  const r = await call(be, { action: 'finaliser', message_id: b.body.message_id, token: b.body.token });
  assert.equal(r.body.alerte.groupee, true);
  assert.equal(be.mails.length, 0);
});

test('réservé aux abonnés : sans formule on ne peut plus écrire, seulement relire et supprimer', async () => {
  const be = backend({ users: { G: gratuit, N: nadia, L: lamia } });
  const base = { action: 'envoyer', consent: true, name: 'X', email: 'nadia@exemple.fr', body: 'coucou' };
  assert.equal((await call(be, base)).body.error, 'reserve_abonnes'); // sans compte, même avec l'email d'une abonnée
  assert.equal((await call(be, base, 'G')).body.error, 'reserve_abonnes');
  assert.equal((await call(be, { action: 'ecrire', consent: true, body: 'coucou' }, 'G')).body.error, 'reserve_abonnes');
  assert.equal(be.db.confidence_threads.length, 0);
  // Un ancien fil reste lisible et supprimable.
  be.db.confidence_threads.push({ id: 't-g', email: 'gratuit@exemple.fr', name: 'G', channel: 'ecrit', unread_visitor: 0, unread_lamia: 0, status: 'en_cours' });
  const lu = await call(be, { action: 'mes_conversations' }, 'G');
  assert.equal(lu.status, 200); assert.equal(lu.body.abonne, false);
  assert.equal((await call(be, { action: 'ecrire', thread_id: 't-g', body: 'encore' }, 'G')).body.error, 'reserve_abonnes');
  assert.equal((await call(be, { action: 'supprimer_ma_conversation', thread_id: 't-g' }, 'G')).status, 200);
  // L'accès dit la vérité, et le fil d'une abonnée porte l'adresse de son compte.
  assert.deepEqual((await call(be, { action: 'confidences_acces' })).body, { ok: true, connecte: false, abonne: false });
  assert.equal((await call(be, { action: 'confidences_acces' }, 'N')).body.abonne, true);
  const ok = await call(be, { ...base, email: 'quelquun@exemple.fr' }, 'N');
  assert.equal(ok.status, 200);
  assert.equal(be.db.confidence_threads.at(-1).email, 'nadia@exemple.fr');
});

test('Lamia écrit la première à un membre non abonné, qui peut lui répondre', async () => {
  const be = backend({ users: { L: lamia, G: gratuit } });
  be.db.annonces.push({ email: 'gratuit@exemple.fr', prenom: 'Amel', created_at: '2026' });
  assert.equal((await call(be, { action: 'lamia_ecrire_a', email: 'gratuit@exemple.fr', body: 'Bonjour' }, 'G')).status, 403);
  assert.equal((await call(be, { action: 'lamia_ecrire_a', email: 'pas-un-email', body: 'x' }, 'L')).body.error, 'bad_email');
  const r = await call(be, { action: 'lamia_ecrire_a', email: 'Gratuit@exemple.fr', body: 'Salam, une question ?' }, 'L');
  assert.equal(r.status, 200);
  const [t] = be.db.confidence_threads;
  assert.deepEqual([t.email, t.name, t.channel, t.unread_visitor], ['gratuit@exemple.fr', 'Amel', 'conversation', 1]);
  assert.equal(be.db.confidence_messages[0].ready, true);
  assert.match(be.mails.at(-1).subject, /Lamia t’a écrit/);
  const mes = await call(be, { action: 'mes_conversations' }, 'G');
  assert.equal(mes.body.abonne, false);
  assert.equal(mes.body.threads[0].lamia_a_ecrit, true);
  const rep = await call(be, { action: 'ecrire', thread_id: t.id, body: 'Oui ?' }, 'G');
  assert.equal(rep.status, 200);
  assert.equal((await call(be, { action: 'ecrire', body: 'nouveau fil', consent: true }, 'G')).body.error, 'reserve_abonnes');
  // Un second message de Lamia reprend la même conversation.
  await call(be, { action: 'lamia_ecrire_a', email: 'gratuit@exemple.fr', body: 'Encore moi' }, 'L');
  assert.equal(be.db.confidence_threads.length, 1);
});

test('chaque soir, les testeurs ajoutés à Google Play reçoivent le lien une seule fois', async () => {
  const be = backend();
  be.db.testeurs_play.push({ user_id: 'u1', email: 'a@gmail.com', ajoute_at: '2026-11-09' }, { user_id: 'u2', email: 'b@gmail.com', ajoute_at: null });
  const cron = async () => { const r = await handleConfidences(req({ action: 'testeurs_play_cron' }), { env, fetcher: be.fetcher, cron: true }); return r.json(); };
  assert.equal((await call(be, { action: 'testeurs_play_cron' })).status, 403);
  assert.equal((await cron()).envoyes, 1);
  assert.equal((await cron()).envoyes, 0);
  assert.equal(be.db.confidence_threads.length, 1);
  assert.match(be.db.confidence_messages[0].body, /play\.google\.com\/apps\/testing\/com\.lamiafemmeberbere\.lfb/);
  assert.deepEqual(be.db.platform_settings.find((x) => x.key === 'testeurs_play_lien_envoye').value, ['u1']);
});

test('Lamia retrouve les testeurs Google Play, avec leur état et leur conversation', async () => {
  const be = backend({ users: { L: lamia, N: nadia } });
  be.db.testeurs_play.push({ user_id: 'u1', email: 'a@gmail.com', demande_at: '2026-11-09', ajoute_at: null }, { user_id: 'u2', email: 'b@gmail.com', demande_at: '2026-11-08', ajoute_at: '2026-11-09' });
  be.db.annonces.push({ user_id: 'u1', ref: 42, prenom: 'Amel' });
  assert.equal((await call(be, { action: 'lamia_testeurs' }, 'N')).status, 403);
  await handleConfidences(req({ action: 'testeurs_play_cron' }), { env, fetcher: be.fetcher, cron: true });
  const { body } = await call(be, { action: 'lamia_testeurs' }, 'L');
  const [a, b] = body.testeurs;
  assert.deepEqual([a.prenom, a.ref, a.lien_envoye, a.thread_id], ['Amel', 42, false, null]);
  assert.equal(b.lien_envoye, true);
  assert.ok(b.thread_id);
});

test('le membre voit dans l’appli qu’il a un message de Lamia non lu', async () => {
  const be = backend({ users: { L: lamia, G: gratuit } });
  assert.equal((await call(be, { action: 'mes_non_lus' }, 'G')).body.non_lus, 0);
  await call(be, { action: 'lamia_ecrire_a', email: 'gratuit@exemple.fr', body: 'Le lien du test' }, 'L');
  assert.equal((await call(be, { action: 'mes_non_lus' }, 'G')).body.non_lus, 1);
  await call(be, { action: 'mes_conversations' }, 'G');
  assert.equal((await call(be, { action: 'mes_non_lus' }, 'G')).body.non_lus, 0);
});

test('les testeurs de la liste reçoivent la notification « Devenir testeur » qui ouvre Google Play', async () => {
  const be = backend({ users: { L: lamia, G: gratuit, N: nadia } });
  const ua = createECDH('prime256v1'); ua.generateKeys();
  be.db.push_subscriptions.push({ id: 'p1', user_id: 'g', pour: 'membre', endpoint: 'https://push.example/g', p256dh: b64u(ua.getPublicKey()), auth: b64u(randomBytes(16)) });
  be.db.testeurs_play.push({ user_id: 'g', email: 'gratuit@exemple.fr', ajoute_at: '2026-11-14' }, { user_id: 'nadia', email: 'nadia@exemple.fr', ajoute_at: null });
  // Bandeau : seul un membre sur la liste reçoit le lien.
  assert.equal((await call(be, { action: 'testeur_play_moi' })).status, 401);
  assert.deepEqual((await call(be, { action: 'testeur_play_moi' }, 'G')).body, { ok: true, sur_liste: true, lien: 'https://play.google.com/apps/testing/com.lamiafemmeberbere.lfb' });
  assert.equal((await call(be, { action: 'testeur_play_moi' }, 'N')).body.sur_liste, false);
  // Relance par Lamia seule.
  assert.equal((await call(be, { action: 'lamia_testeurs_relancer' }, 'N')).status, 403);
  const r = await call(be, { action: 'lamia_testeurs_relancer' }, 'L');
  assert.deepEqual([r.body.testeurs, r.body.membres_prevenus, r.body.telephones], [1, 1, 1]);
  assert.equal(be.pushes.length, 1);
  // Le soir, le nouveau testeur reçoit aussi la notification.
  await handleConfidences(req({ action: 'testeurs_play_cron' }), { env, fetcher: be.fetcher, cron: true });
  assert.equal(be.pushes.length, 2);
});

test('email « Devenir testeur » une seule fois, et plus rien pour qui a ouvert la version Google Play', async () => {
  const be = backend({ users: { L: lamia, G: gratuit, N: nadia } });
  be.db.testeurs_play.push({ user_id: 'g', email: 'gratuit@exemple.fr', ajoute_at: '2026-11-14', play_vu_at: null, email_testeur_at: null }, { user_id: 'nadia', email: 'nadia@exemple.fr', ajoute_at: '2026-11-14', play_vu_at: null, email_testeur_at: null });
  // Nadia ouvre la version Play : elle est notée et ne reçoit plus ni bandeau ni email.
  assert.equal((await call(be, { action: 'testeur_play_vu' }, 'N')).status, 200);
  assert.ok(be.db.testeurs_play.find((t) => t.user_id === 'nadia').play_vu_at);
  assert.equal((await call(be, { action: 'testeur_play_moi' }, 'N')).body.sur_liste, false);
  assert.equal((await call(be, { action: 'lamia_testeurs_email' }, 'G')).status, 403);
  const r = await call(be, { action: 'lamia_testeurs_email' }, 'L');
  assert.deepEqual([r.body.envoyes, r.body.reste], [1, 0]);
  const mail = be.mails.at(-1);
  assert.deepEqual(mail.to, ['gratuit@exemple.fr']);
  assert.match(mail.html, /play\.google\.com\/apps\/testing\/com\.lamiafemmeberbere\.lfb/);
  assert.match(mail.subject, /Devenir testeur|dernière étape/);
  assert.equal((await call(be, { action: 'lamia_testeurs_email' }, 'L')).body.envoyes, 0);
  const { body } = await call(be, { action: 'lamia_testeurs' }, 'L');
  assert.ok(body.testeurs.find((t) => t.user_id === 'nadia').play_vu_at);
});

test('question « tester TAYRI sur Google Play » : la réponse est gardée dans le compte, elle ne revient sur aucun appareil', async () => {
  const karim = { id: 'karim', email: 'karim@exemple.fr', email_confirmed_at: '2026', app_metadata: { role: 'membre' } };
  const yanis = { id: 'yanis', email: 'yanis@exemple.fr', email_confirmed_at: '2026', app_metadata: {} };
  const be = backend({ users: { K: karim, Y: yanis } });
  assert.equal((await call(be, { action: 'testeur_play_reponse' })).status, 401);
  // Pas encore de réponse : la question peut être posée.
  assert.deepEqual((await call(be, { action: 'testeur_play_reponse' }, 'K')).body, { ok: true, repondu: false, reponse: null });
  assert.equal((await call(be, { action: 'testeur_play_reponse', reponse: 'peut-être' }, 'K')).status, 400);
  // « Non » sur un appareil : noté dans le compte, sans toucher au reste du compte.
  assert.equal((await call(be, { action: 'testeur_play_reponse', reponse: 'non' }, 'K')).status, 200);
  assert.deepEqual(karim.app_metadata, { role: 'membre', testeur_play: 'non' });
  // Un autre appareil (même compte) le sait aussitôt.
  assert.deepEqual((await call(be, { action: 'testeur_play_reponse' }, 'K')).body, { ok: true, repondu: true, reponse: 'non' });
  // Un « Oui » déjà enregistré sur la liste des testeurs compte aussi comme une réponse.
  be.db.testeurs_play.push({ user_id: 'yanis', email: 'yanis@exemple.fr', ajoute_at: null });
  assert.deepEqual((await call(be, { action: 'testeur_play_reponse' }, 'Y')).body, { ok: true, repondu: true, reponse: 'oui' });
});

test('Confidences fermées (Lamia, 15 nov. 2026) : même un abonné ne peut plus en ouvrir, mais il répond à Lamia', async () => {
  const ferme = { ...env, CONFIDENCES_OUVERTES: undefined };
  const be = backend({ users: { N: nadia, L: lamia } });
  const appel = async (b, token) => { const r = await handleConfidences(req(b, token), { env: ferme, fetcher: be.fetcher, etat: async () => ({ abonnement: { formule: 'prestige' } }) }); return { status: r.status, body: await r.json() }; };
  assert.equal((await appel({ action: 'envoyer', consent: true, name: 'N', body: 'coucou' }, 'N')).body.error, 'reserve_abonnes');
  assert.equal((await appel({ action: 'confidences_acces' }, 'N')).body.abonne, false);
  assert.equal(be.db.confidence_threads.length, 0);
});

test('sans rencontre : un membre gratuit choisit « sans rencontre » et peut écrire à Lamia la première', async () => {
  const fred = { id: 'fred', email: 'fred@exemple.fr', email_confirmed_at: '2026', app_metadata: {}, user_metadata: { first_name: 'Fred' } };
  const be = backend({ users: { F: fred } });
  // Confidences fermées (réglage normal) : sans le choix, pas d'écriture.
  const ferme = async (b, t) => { const r = await handleConfidences(req(b, t), { env: { ...env, CONFIDENCES_OUVERTES: '' }, fetcher: be.fetcher, etat: async () => ({ abonnement: null }) }); return { status: r.status, body: await r.json() }; };
  assert.equal((await ferme({ action: 'ecrire', consent: true, body: 'bonjour' }, 'F')).body.error, 'reserve_abonnes');
  assert.equal((await ferme({ action: 'sans_rencontre' }, 'F')).body.sans_rencontre, false);
  assert.equal((await ferme({ action: 'sans_rencontre', choisir: true }, 'F')).body.sans_rencontre, true);
  assert.equal((await ferme({ action: 'sans_rencontre' }, 'F')).body.sans_rencontre, true);
  assert.equal((await ferme({ action: 'confidences_acces' }, 'F')).body.abonne, true);
  const r = await ferme({ action: 'ecrire', consent: true, body: 'bonjour Lamia' }, 'F');
  assert.equal(r.status, 200);
  // Et il peut revenir en arrière.
  await ferme({ action: 'sans_rencontre', choisir: false }, 'F');
  assert.equal((await ferme({ action: 'confidences_acces' }, 'F')).body.abonne, false);
});

test('pause dans les rencontres : la personne garde Lamia en poche et peut lui écrire', async () => {
  const paul = { id: 'paul', email: 'paul@exemple.fr', email_confirmed_at: '2026', app_metadata: {} };
  const be = backend({ users: { P: paul } });
  be.db.annonces = [{ id: 'a-paul', user_id: 'paul', pause_at: '2026-11-15T10:00:00Z' }];
  const r = await handleConfidences(req({ action: 'confidences_acces' }, 'P'), { env: { ...env, CONFIDENCES_OUVERTES: '' }, fetcher: be.fetcher, etat: async () => ({ abonnement: null }) });
  assert.equal((await r.json()).abonne, true);
});

test('parrainage : un compte neuf venu par le lien d’un membre est compté une fois, jamais un ancien compte ni soi-même', async () => {
  const neuf = { id: 'neuf', email: 'neuf@exemple.fr', email_confirmed_at: '2026', created_at: new Date().toISOString(), app_metadata: {} };
  const vieux = { id: 'vieux', email: 'vieux@exemple.fr', email_confirmed_at: '2026', created_at: '2026-01-01T00:00:00Z', app_metadata: {} };
  const be = backend({ users: { N: neuf, V: vieux } });
  be.db.annonces.push({ ref: 42, user_id: 'parrain', email: 'p@exemple.fr' }, { ref: 7, user_id: 'neuf', email: 'neuf@exemple.fr' });
  assert.equal((await call(be, { action: 'parrainage_noter', code: '42' })).status, 401);
  assert.equal((await call(be, { action: 'parrainage_noter', code: '42' }, 'V')).body.raison, 'ancien_compte');
  assert.equal((await call(be, { action: 'parrainage_noter', code: '7' }, 'N')).body.raison, 'code');
  assert.equal((await call(be, { action: 'parrainage_noter', code: '42' }, 'N')).body.ok, true);
  await call(be, { action: 'parrainage_noter', code: '42' }, 'N');
  assert.deepEqual(be.db.parrainages.map((p) => [p.filleul_user_id, p.parrain_user_id]), [['neuf', 'parrain']]);
});

test('mois sans soirée : les abonnés reçoivent 1 cœur et 3 jours de mise en avant, une seule fois', async () => {
  const be = backend();
  be.db.abonnements.push({ email: 'a@exemple.fr', statut: 'actif', formule: 'prestige' });
  be.db.annonces.push({ user_id: 'ua', email: 'a@exemple.fr', avant_jusqu_a: null });
  const cron = async (d) => (await handleConfidences(req({ action: 'compensation_soirees_cron' }), { env, fetcher: be.fetcher, cron: true, now: () => new Date(d) })).json();
  assert.equal((await cron('2026-12-10T12:00:00Z')).rien, 'pas_le_moment');
  const r = await cron('2026-12-02T12:00:00Z');
  assert.deepEqual([r.mois, r.soirees, r.abonnes], ['2026-11', false, 1]);
  assert.deepEqual(be.db.achats_unite.map((x) => x.type).sort(), ['coeur_message', 'profil_avant']);
  assert.ok(be.db.annonces[0].avant_jusqu_a);
  assert.equal((await cron('2026-12-03T12:00:00Z')).rien, 'deja_fait');
  assert.equal(be.db.achats_unite.length, 2);
});

test('parrainage : 2 amis inscrits donnent 7 jours de « Découvre ton match » au parrain, une seule fois', async () => {
  const t = new Date().toISOString();
  const parrain = { id: 'parrain', email: 'p@exemple.fr', email_confirmed_at: '2026', created_at: '2026-01-01T00:00:00Z', app_metadata: {} };
  const a = { id: 'fa', email: 'a@exemple.fr', email_confirmed_at: '2026', created_at: t, app_metadata: {} };
  const b = { id: 'fb', email: 'b@exemple.fr', email_confirmed_at: '2026', created_at: t, app_metadata: {} };
  const be = backend({ users: { P: parrain, A: a, B: b } });
  be.db.annonces.push({ ref: 42, user_id: 'parrain', email: 'p@exemple.fr' });
  await call(be, { action: 'parrainage_noter', code: '42' }, 'A');
  assert.equal(be.db.achats_unite.length, 0);
  await call(be, { action: 'parrainage_noter', code: '42' }, 'B');
  await call(be, { action: 'parrainage_noter', code: '42' }, 'B');
  const r = be.db.achats_unite.filter((x) => x.cible === 'parrainage');
  assert.equal(r.length, 1);
  assert.equal(r[0].type, 'mini');
  assert.equal(r[0].email, 'p@exemple.fr');
});
