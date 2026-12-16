import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAnnonces, sansContact } from '../lib/annonces.mjs';
import { descriptionDemandeur, LIEN_MATCHS_A_RELAYER, CLE_MATCH_RELAYE } from '../lib/matchs-a-relayer.mjs';
import { alerterLamia, categorieAlerte, lienAlerte, notifsPropres } from '../lib/alerte-lamia.mjs';

const ID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const date = '2026-12-16T12:00:00.000Z';
const auteur = (n = 1, extra = {}) => ({ id: ID(n), ref: 200 + n, user_id: ID(n + 100), status: 'publiee', genre: 'homme', birth_date: '1990-06-01', ville: 'Lyon', pays: 'France', profil: 'Calme, aime la cuisine et les randonnées.', recherche: 'Une relation sérieuse.', test: false, ...extra });
const fiche = (ref = 6001, extra = {}) => ({ ref, user_id: null, visible: true, retire_at: null, effacement_at: null, bloque_at: null, pause_at: null, lien_reseau: 'https://www.tiktok.com/@destinataire', ...extra });
const demande = (n = 1, cible_ref = 6001, extra = {}) => ({ id: ID(n + 200), demandeur_id: ID(n), cible_ref, statut: 'a_traiter', reponse: null, annule_motif: null, created_at: `2026-12-${String(17 - n).padStart(2, '0')}T10:00:00Z`, ...extra });

// Adaptateur PostgREST local : les tests travaillent sur des lignes et de vrais
// filtres, sans demander à une base ou à un réseau social de modifier quoi que ce soit.
function fixture(initial = {}) {
  const db = { annonces: [auteur()], profils_outil: [fiche()], annonce_interets: [demande()], contacts_lamia: [], blocages: [], platform_settings: [], ...initial };
  const appels = [];
  const condition = (row, key, value) => {
    const dot = value.indexOf('.'), op = value.slice(0, dot), v = value.slice(dot + 1), x = row[key];
    if (op === 'eq') return String(x) === v;
    if (op === 'is') return v === 'null' ? x == null : String(x) === v;
    if (op === 'in') return v.slice(1, -1).split(',').includes(String(x));
    if (op === 'gte') return Number(x) >= Number(v);
    if (op === 'like') return String(x).startsWith(v.replace(/\*$/, ''));
    return true;
  };
  const read = async (path) => {
    const url = new URL(path, 'https://fixture.invalid'), table = url.pathname.split('/').at(-1);
    let rows = db[table] || [];
    for (const [key, value] of url.searchParams) {
      if (['select', 'order', 'offset', 'limit'].includes(key)) continue;
      if (key === 'or') rows = rows.filter((row) => [...value.matchAll(/([a-z_]+)\.(in\.\([^)]*\))/g)].some((m) => condition(row, m[1], m[2])));
      else rows = rows.filter((row) => condition(row, key, value));
    }
    if (table === 'annonce_interets') rows = rows.map((i) => ({ ...i, annonces: db.annonces.find((a) => a.id === i.demandeur_id) }));
    const offset = Number(url.searchParams.get('offset')) || 0, limit = Number(url.searchParams.get('limit')) || Infinity;
    return rows.slice(offset, offset + limit);
  };
  const call = async (path, opts = {}) => {
    appels.push({ path, ...opts });
    if (path === '/rest/v1/platform_settings?on_conflict=key' && opts.method === 'POST') {
      const row = JSON.parse(opts.body);
      db.platform_settings = db.platform_settings.filter((r) => r.key !== row.key).concat(row);
    }
    return Response.json([]);
  };
  const ctx = { env: { SUPABASE_SERVICE_ROLE_KEY: 'fixture', ANNONCE_SECRET: 'fixture-secret' }, read, call, admin: true, user: { id: ID(900), app_metadata: { role: 'admin' } }, now: () => new Date(date) };
  const run = async (action = 'annonce_matchs_a_relayer', body = {}, extra = {}) => {
    const r = await handleAnnonces(action, body, { ...ctx, ...extra });
    return { status: r.status, ...await r.json() };
  };
  return { db, appels, ctx, run };
}

function fileDe(nombre, transmis = []) {
  return fixture({
    annonces: Array.from({ length: nombre }, (_, n) => auteur(n + 1)),
    annonce_interets: Array.from({ length: nombre }, (_, n) => demande(n + 1, 6001, { created_at: new Date(new Date(date).getTime() - n * 3600000).toISOString() })),
    platform_settings: transmis.map((n) => ({ key: `${CLE_MATCH_RELAYE}${ID(n + 200)}`, value: { transmis_at: date } })),
  });
}

test('pagination par défaut : vingt demandes et compteurs portant sur toute la file éligible', async () => {
  const f = fileDe(43);
  const r = await f.run();
  assert.equal(r.status, 200);
  assert.deepEqual([r.total, r.total_a_transmettre, r.total_filtres, r.offset, r.limite, r.demandes.length], [43, 43, 43, 0, 20, 20]);
  assert.deepEqual([r.demandes[0].id, r.demandes.at(-1).id], [ID(201), ID(220)]);
  const page = await f.run('annonce_matchs_a_relayer', { offset: 20, limite: 20 });
  assert.deepEqual([page.offset, page.demandes.length, page.demandes[0].id, page.demandes.at(-1).id], [20, 20, ID(221), ID(240)]);
});

test('le filtre des demandes transmises précède la pagination et conserve les compteurs globaux', async () => {
  const f = fileDe(32, [1, 2, 4, 8, 12]);
  const r = await f.run('annonce_matchs_a_relayer', { offset: 5, limite: 5 });
  assert.deepEqual([r.total, r.total_a_transmettre, r.total_filtres], [32, 27, 27]);
  assert.deepEqual(r.demandes.map((d) => d.id), [210, 211, 213, 214, 215].map(ID));
  const tout = await f.run('annonce_matchs_a_relayer', { offset: 5, limite: 5, inclure_transmis: true });
  assert.deepEqual([tout.total, tout.total_a_transmettre, tout.total_filtres], [32, 27, 32]);
  assert.deepEqual(tout.demandes.map((d) => d.id), [206, 207, 208, 209, 210].map(ID));
  assert.equal(tout.demandes.find((d) => d.id === ID(208)).transmis_at, date);
});

test('pagination : paramètres stricts, limites 1 et 50, retour à la dernière page non vide', async () => {
  const f = fileDe(53);
  for (const body of [
    ...[-1, 0.5, '20', null, false, Number.MAX_SAFE_INTEGER + 1].map((offset) => ({ offset })),
    ...[0, 51, -1, 1.5, '20', null, true].map((limite) => ({ limite })),
    ...[null, 'false', 0, 1, [], {}].map((inclure_transmis) => ({ inclure_transmis })),
  ]) {
    const r = await f.run('annonce_matchs_a_relayer', body, { read: async () => { throw new Error('validation avant lecture'); } });
    assert.equal(r.status, 400, JSON.stringify(body));
  }
  assert.equal((await f.run('annonce_matchs_a_relayer', { limite: 1 })).demandes.length, 1);
  assert.equal((await f.run('annonce_matchs_a_relayer', { limite: 50 })).demandes.length, 50);
  for (const offset of [53, 2000, Number.MAX_SAFE_INTEGER]) {
    const r = await f.run('annonce_matchs_a_relayer', { offset });
    assert.deepEqual([r.offset, r.limite, r.demandes.length], [40, 20, 13]);
    assert.equal(r.demandes[0].id, ID(241));
  }
});

test('le marquage de la dernière demande ramène à la page précédente, puis une file vide repart à zéro', async () => {
  const f = fileDe(21);
  const derniere = await f.run('annonce_matchs_a_relayer', { offset: 20 });
  assert.deepEqual([derniere.offset, derniere.demandes.length, derniere.demandes[0].id], [20, 1, ID(221)]);
  assert.equal((await f.run('annonce_match_a_relayer_note', { id: ID(221), transmis: true })).status, 200);
  const apres = await f.run('annonce_matchs_a_relayer', { offset: 20 });
  assert.deepEqual([apres.total, apres.total_a_transmettre, apres.total_filtres, apres.offset, apres.demandes.length], [21, 20, 20, 0, 20]);
  f.db.platform_settings = Array.from({ length: 21 }, (_, n) => ({ key: `${CLE_MATCH_RELAYE}${ID(n + 201)}`, value: { transmis_at: date } }));
  const vide = await f.run('annonce_matchs_a_relayer', { offset: 40 });
  assert.deepEqual([vide.total, vide.total_a_transmettre, vide.total_filtres, vide.offset, vide.demandes.length], [21, 0, 0, 0, 0]);
  const inclus = await f.run('annonce_matchs_a_relayer', { offset: 40, inclure_transmis: true });
  assert.deepEqual([inclus.total, inclus.total_a_transmettre, inclus.total_filtres, inclus.offset, inclus.demandes.length], [21, 0, 21, 20, 1]);
});

test('message à transmettre : TikTok et validation de la cible, description publique du demandeur', async () => {
  const a = auteur(1, { prenom: 'IdentitePrivee', email: 'secret@example.invalid', phone: '0612345678', matching: { notes: 'note confidentielle', contactReseau: '@demandeurPrive' }, photos: ['photo-privee.jpg'], profil: 'IdentitePrivee aime marcher. Mon email secret@example.invalid, tiktok @demandeurPrive et 06 12 34 56 78.', recherche: 'Une relation stable, voir https://confidentiel.invalid/.' });
  const f = fixture({ annonces: [a], contacts_lamia: [{ ref: 6001, reseau: 'tiktok', pseudo: 'ancienDestinataire', envoye_at: date }] });
  const r = await f.run();
  assert.equal(r.status, 200);
  assert.deepEqual([r.total, r.total_a_transmettre], [1, 1]);
  const d = r.demandes[0];
  assert.deepEqual(d.cible, { ref: 6001, raison: 'sans_compte', reseau: 'TikTok', lien: 'https://www.tiktok.com/@destinataire' });
  assert.equal(d.demandeur.ref, 201);
  assert.match(d.demandeur.description, /un homme de 36 ans, qui vit à Lyon, France/);
  assert.match(d.demandeur.description, /relation stable/);
  assert.match(d.message, /ta fiche n° 6001/);
  assert.match(d.message, /Profil n° 201/);
  assert.match(d.lien_fiche, /rencontres\/confirmer\/\?n=6001&t=/);
  assert.ok(d.message.includes(d.lien_fiche));
  const descriptionEtMessage = JSON.stringify([d.demandeur, d.message]);
  for (const secret of ['IdentitePrivee', 'secret@example.invalid', '0612345678', '06 12', 'demandeurPrive', 'note confidentielle', 'photo-privee', 'https://confidentiel']) assert.ok(!descriptionEtMessage.includes(secret), secret);
  assert.equal(f.appels.length, 0, 'la lecture ne contacte personne et ne marque aucune demande');
});

test('la file retire les demandes annulées, refusées, retirées et les fiches liées à un compte', async () => {
  const variantes = [{ user_id: ID(50) }, { visible: false }, { retire_at: date }, { effacement_at: date }, { bloque_at: date }, { pause_at: date }];
  const f = fixture({ profils_outil: [fiche(), ...variantes.map((v, n) => fiche(6002 + n, v))], annonce_interets: [demande(), ...variantes.map((_, n) => demande(1, 6002 + n, { id: ID(300 + n) })), demande(1, 6001, { id: ID(400), statut: 'pas_compatible', reponse: 'non' }), demande(1, 6001, { id: ID(401), reponse: 'non' }), demande(1, 6001, { id: ID(402), annule_motif: 'demandeur' }), demande(1, 6001, { id: ID(403), statut: 'mis_en_relation' })] });
  assert.deepEqual((await f.run()).demandes.map((d) => d.id), [ID(201)]);
  f.db.profils_outil[0].user_id = ID(80);
  assert.equal((await f.run()).total, 0, 'créer son compte fait immédiatement sortir la fiche');
});

test('la file exclut les demandeurs non publiés, en pause, bloqués ou de test', async () => {
  const variantes = [{ status: 'a_verifier' }, { status: 'retiree' }, { pause_at: date }, { bloque_at: date }, { test: true }];
  const f = fixture({ annonces: [auteur(), ...variantes.map((v, n) => auteur(n + 2, v))], annonce_interets: [demande(), ...variantes.map((_, n) => demande(n + 2))] });
  assert.deepEqual((await f.run()).demandes.map((d) => d.demandeur.ref), [201]);
});

test('un blocage dans chaque sens, y compris via une autre fiche du demandeur, écarte la demande', async () => {
  for (const block of [{ auteur_ref: 201, cible_ref: 6001 }, { auteur_ref: 6001, cible_ref: 201 }, { auteur_ref: 6001, cible_ref: 7001 }, { auteur_ref: 7001, cible_ref: 6001 }]) {
    const f = fixture({ profils_outil: [fiche(), fiche(7001, { user_id: ID(101) })], blocages: [block] });
    assert.equal((await f.run()).total, 0, JSON.stringify(block));
  }
});

test('une demande reste visible sans contact ; un ancien contact permet d’ouvrir le destinataire', async () => {
  const f = fixture({ profils_outil: [fiche(6001, { lien_reseau: null })] });
  let r = await f.run();
  assert.equal(r.total, 1);
  assert.deepEqual([r.demandes[0].cible.reseau, r.demandes[0].cible.lien], ['', '']);
  f.db.contacts_lamia.push({ ref: 6001, reseau: 'tiktok', pseudo: 'cibleLive' });
  r = await f.run();
  assert.equal(r.demandes[0].cible.lien, 'https://www.tiktok.com/@ciblelive');
});

test('transmis est suivi par demande : une deuxième demande vers la même personne reste à traiter', async () => {
  const f = fixture({ annonces: [auteur(), auteur(2)], annonce_interets: [demande(), demande(2)] });
  let r = await f.run('annonce_match_a_relayer_note', { id: ID(201), transmis: true });
  assert.equal(r.status, 200);
  assert.equal(r.transmis_at, date);
  assert.equal(f.db.platform_settings[0].key, `${CLE_MATCH_RELAYE}${ID(201)}`);
  r = await f.run();
  assert.deepEqual([r.total, r.total_a_transmettre], [2, 1]);
  assert.deepEqual(r.demandes.map((d) => d.id), [ID(202)]);
  r = await f.run('annonce_matchs_a_relayer', { inclure_transmis: true });
  assert.equal(r.demandes.find((d) => d.id === ID(201)).transmis_at, date);
  assert.equal(r.demandes.find((d) => d.id === ID(202)).transmis_at, null);
  assert.deepEqual(f.db.contacts_lamia, []);
  assert.ok(f.db.annonce_interets.every((d) => d.statut === 'a_traiter'));
  await f.run('annonce_match_a_relayer_note', { id: ID(201), transmis: false });
  assert.equal((await f.run()).total_a_transmettre, 2);
});

test('seule Lamia peut consulter ou marquer ; les échecs ne sont jamais présentés comme une sauvegarde', async () => {
  const f = fixture();
  for (const action of ['annonce_matchs_a_relayer', 'annonce_match_a_relayer_note']) assert.equal((await f.run(action, { id: ID(201), transmis: true }, { admin: false })).status, 403);
  assert.equal((await f.run('annonce_match_a_relayer_note', { id: ID(201), transmis: 'oui' })).status, 400);
  assert.equal((await f.run('annonce_match_a_relayer_note', { id: ID(201), transmis: true }, { call: async () => new Response('{}', { status: 503 }) })).status, 503);
  f.db.profils_outil[0].user_id = ID(80);
  assert.equal((await f.run('annonce_match_a_relayer_note', { id: ID(201), transmis: true })).status, 409);
  assert.equal(f.appels.length, 0);
  assert.equal((await f.run('annonce_matchs_a_relayer', {}, { read: async () => { throw new Error('offline'); } })).status, 503);
});

test('description anonyme : seulement les champs publics, paragraphes, âge et identité filtrés', () => {
  const a = auteur(1, { prenom: 'Aïcha', nom: 'Privée', genre: 'femme', profil: 'Je suis Aïcha Privée et aime lire.', recherche: 'Aïcha souhaite construire une famille.' });
  const d = descriptionDemandeur(a, { age: 36, sansContact });
  assert.match(d, /^Profil n° 201 : une femme de 36 ans/);
  assert.equal(d.split('\n\n').length, 3);
  assert.ok(!/Aïcha|Privée/.test(d));
  assert.ok(!descriptionDemandeur(a, { age: NaN, sansContact }).includes('NaN'));
});

test('la nouvelle catégorie sonne par défaut et conserve le lien explicite de la file dans le journal', async () => {
  const titre = 'Demande à transmettre · n° 201 → fiche n° 6001';
  assert.equal(categorieAlerte(titre, 'match_a_relayer'), 'match_a_relayer');
  assert.equal(notifsPropres({ demande: false }).match_a_relayer, true);
  assert.equal(notifsPropres({ match_a_relayer: false }).match_a_relayer, false);
  assert.equal(lienAlerte(titre, LIEN_MATCHS_A_RELAYER), LIEN_MATCHS_A_RELAYER);
  assert.equal(lienAlerte('Profil n° 201', '/tableau-de-bord'), '/tableau-de-bord#profil-201');
  const journal = [], urls = [];
  const resultat = await alerterLamia({ titre, lignes: ['La fiche n° 6001 n’a pas de compte.'], lien: LIEN_MATCHS_A_RELAYER, tag: 'match_a_relayer' }, { env: { SUPABASE_SERVICE_ROLE_KEY: 'fixture' }, fetcher: async (url, opts = {}) => {
    urls.push(url);
    if (url.includes('/journal_lamia') && opts.method === 'POST') { journal.push(JSON.parse(opts.body)); return new Response(null, { status: 201 }); }
    if (url.includes('key=eq.lamia_notifs')) return Response.json([{ value: { demande: false } }]);
    if (url.includes('key=eq.confidences_reglages')) return Response.json([{ value: { alertes_push: false, alertes_email: true, email_alerte: 'lamia@example.invalid' } }]);
    return Response.json([]);
  } });
  assert.equal(journal.length, 1);
  assert.deepEqual([journal[0].categorie, journal[0].notifie, journal[0].lien], ['match_a_relayer', true, LIEN_MATCHS_A_RELAYER]);
  assert.equal(resultat.email, false);
  assert.ok(!urls.some((url) => /tiktok|resend|sendgrid/.test(url)));
});
