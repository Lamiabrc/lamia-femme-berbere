import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { handleAnnonces } from '../lib/annonces.mjs';

const UID = '11111111-1111-4111-8111-111111111111', AUTRE = '22222222-2222-4222-8222-222222222222';
const ADMIN = { id: 'admin-fixture', app_metadata: { role: 'admin' } };
const COMPTE = { id: UID, email: 'membre@example.invalid', user_metadata: { first_name: 'Prénom du compte' } };
const INFOS = { real_first_name: 'Prénom serveur', gender: 'femme', birth_date: '1990-04-02', city: 'Paris', country: 'France' };
const DATE = '2026-12-27T12:00:00.000Z';
const contenu = () => ({ profil: 'Un portrait de démonstration décrivant une personne sérieuse.', recherche: 'Une recherche de démonstration avec des critères précis.', pays: 'France', ville: 'Lyon', age_min: '28', age_max: '45',
  metier: 'Métier indiqué en haut', village: 'Village indiqué en haut', situation: 'Divorce(e)', enfants: 'Oui', etudes: 'Bac+5', origine: ['Kabyle (Algerie)'], caracteristiques: ['Calme', 'Famille'], religion: 'Islam', pratique: 'Non pratiquant(e)', secteur: 'Europe', religion_recherche: 'Pas important', pratique_recherche: 'Pas important', lien_reseau: 'https://www.tiktok.com/@demo.fixture', matching: {} });

function monde({ compte = COMPTE, infos = INFOS, annonces = [], erreurLecture = null, authStatus = 200, authJsonInvalide = false, perdreAck = false } = {}) {
  const rows = structuredClone(annonces), insertions = [], appels = [];
  let ref = 700, ackPerdu = perdreAck;
  const read = async (path) => {
    appels.push({ path, method: 'GET' });
    const table = new URL(path, 'https://fixture.invalid').pathname;
    if (erreurLecture?.table === table) { if (erreurLecture.invalide) return {}; throw new Error('lecture indisponible'); }
    if (table === '/rest/v1/annonces') return structuredClone(rows.filter((a) => a.user_id === UID).slice(0, 1));
    if (table === '/rest/v1/member_profiles') return infos ? [structuredClone(infos)] : [];
    throw new Error(`lecture inattendue : ${table}`);
  };
  const call = async (path, init = {}) => {
    appels.push({ path, method: init.method || 'GET' });
    assert.equal(path, `/auth/v1/admin/users/${UID}`);
    if (authJsonInvalide) return { ok: true, json: async () => { throw new SyntaxError('JSON invalide'); } };
    return Response.json(compte || {}, { status: authStatus });
  };
  const insert = async (table, row) => {
    assert.equal(table, 'annonces'); insertions.push(structuredClone(row));
    if (rows.some((a) => a.id === row.id)) throw new Error('duplicate key annonces_pkey');
    const a = { ...structuredClone(row), ref: ++ref }; rows.push(a);
    if (ackPerdu) { ackPerdu = false; throw new Error('accusé perdu après insertion'); }
    return structuredClone(a);
  };
  const action = async (body = {}, { admin = true, user = ADMIN } = {}) => {
    const r = await handleAnnonces('annonce_admin_creer_pour_compte', { user_id: UID, ...body }, { env: {}, admin, user, read, call, insert, patch: async () => { throw new Error('aucune modification existante autorisée'); }, now: () => new Date(DATE) });
    return { status: r.status, ...(await r.json()) };
  };
  return { action, rows, insertions, appels };
}

test('création complète : textes, top champs et matching canonique, identité issue du compte uniquement', async () => {
  const s = monde(), p = contenu();
  Object.assign(p, { prenom: 'Prénom falsifié', genre: 'homme', birth_date: '1980-01-01', user_id: AUTRE, email: 'autre@example.invalid', status: 'publiee', visible_anonyme: true, anonyme_ok: true, identite_verifiee_at: DATE, photo_partage: true });
  p.matching = { profession: 'Métier détaillé prioritaire', villageOrigine: 'Village détaillé prioritaire', origineTags: ['Chaoui (Algerie)'], tailleCm: 175, fumeur: 'Fumeur: non', accepteDivorce: true, accompagnement_lamia: { actif: true, decision: 'accepte' }, engagement_at: DATE, identite_verifiee_at: DATE };
  const d = await s.action({ profil: p, publier: true }); assert.equal(d.status, 200);
  const a = s.rows[0];
  assert.equal(a.prenom, INFOS.real_first_name); assert.equal(a.genre, INFOS.gender); assert.equal(a.birth_date, INFOS.birth_date); assert.equal(a.email, COMPTE.email); assert.equal(a.user_id, UID);
  assert.equal(a.profil, p.profil); assert.equal(a.recherche, p.recherche); assert.equal(a.ville, 'Lyon'); assert.equal(a.pays, 'France'); assert.equal(a.age_min, 28); assert.equal(a.age_max, 45);
  assert.equal(a.matching.profession, 'Métier détaillé prioritaire'); assert.equal(a.matching.villageOrigine, 'Village détaillé prioritaire'); assert.deepEqual(a.matching.origineTags, ['Chaoui (Algerie)']);
  assert.equal(a.matching.situation, 'Divorce(e)'); assert.equal(a.situation, 'Divorce(e)'); assert.equal(a.matching.enfants, 'Oui'); assert.deepEqual(a.matching.caracteristiques, ['Calme', 'Famille']);
  assert.equal(a.matching.religion, 'Islam'); assert.equal(a.matching.pratique, 'Non pratiquant(e)'); assert.equal(a.matching.zoneGeo, 'Europe'); assert.equal(a.matching.religionRecherche, 'Pas important'); assert.equal(a.matching.pratiqueRecherche, 'Pas important');
  assert.equal(a.matching.niveauEtudeCategorie, 'Universitaire'); assert.equal(a.matching.niveauEtudeDetail, 'Bac+5'); assert.equal(a.matching.contactReseau, p.lien_reseau); assert.equal(a.matching.tailleCm, 175);
  assert.equal(a.status, 'a_verifier'); assert.equal(a.visible_anonyme, false); assert.equal(a.anonyme_ok, false); assert.equal(a.identite_verifiee_at, null); assert.equal(a.photo_partage, false); assert.equal(a.submitted_at, DATE);
  assert.equal(a.published_at, undefined); assert.equal(a.matching.accompagnement_lamia, undefined); assert.equal(a.matching.engagement_at, undefined); assert.equal(a.matching.identite_verifiee_at, undefined);
  assert.equal(s.insertions.length, 1); assert.ok(s.appels.every((a) => a.method === 'GET'));
});

test('matching détaillé renseigné reste prioritaire, catégorie et détail scolaires ne sont pas écrasés par le select historique', async () => {
  const s = monde(), p = contenu();
  p.matching = { niveauEtudeCategorie: 'Lycee', niveauEtudeDetail: 'Bac general', situation: 'Jamais marie(e)', religion: 'Autre', zoneGeo: 'France', contactReseau: '@demonstration', caracteristiques: ['Stable'] };
  assert.equal((await s.action({ profil: p })).status, 200);
  const m = s.rows[0].matching;
  assert.equal(m.niveauEtudeCategorie, 'Lycee'); assert.equal(m.niveauEtudeDetail, 'Bac general'); assert.equal(m.situation, 'Jamais marie(e)'); assert.equal(m.religion, 'Autre'); assert.equal(m.zoneGeo, 'France'); assert.equal(m.contactReseau, '@demonstration'); assert.deepEqual(m.caracteristiques, ['Stable']);
});

test('catégorie scolaire seule et champs top facultatifs sont conservés sans inventer un détail', async () => {
  const s = monde(), p = contenu(); p.etudes = 'Primaire'; delete p.matching;
  assert.equal((await s.action({ profil: p })).status, 200);
  assert.equal(s.rows[0].matching.niveauEtudeCategorie, 'Primaire'); assert.equal(s.rows[0].matching.niveauEtudeDetail, ''); assert.equal(s.rows[0].matching.profession, p.metier);
});

test('sans profil optionnel, création minimale historique conservée sans publication', async () => {
  const s = monde(); assert.equal((await s.action()).status, 200);
  const a = s.rows[0]; assert.equal(a.profil, ''); assert.equal(a.recherche, ''); assert.deepEqual(a.matching, {}); assert.equal(a.ville, INFOS.city); assert.equal(a.pays, INFOS.country); assert.equal(a.status, 'a_verifier'); assert.equal(a.visible_anonyme, false);
});

test('identité préparée conforme : genre et naissance insérés restent ceux du compte, aucun âge ne fabrique une date', async () => {
  for (const age of [36, '36']) {
    const s = monde(), p = contenu();
    Object.assign(p, { genre: 'homme', age: 99, birth_date: '1927-01-01' });
    const d = await s.action({ profil: p, identite_preparee: { genre: 'femme', age } });
    assert.equal(d.status, 200); assert.equal(s.rows[0].genre, INFOS.gender); assert.equal(s.rows[0].birth_date, INFOS.birth_date); assert.equal(s.rows[0].age, undefined);
    assert.ok(s.appels.every((a) => a.method === 'GET'));
  }
});

test('identité préparée différente : le serveur précise genre et/ou âge en écart sans aucune écriture', async () => {
  for (const [identite_preparee, champs] of [[{ genre: 'homme', age: 36 }, ['genre']], [{ genre: 'femme', age: 35 }, ['age']], [{ genre: 'homme', age: 35 }, ['genre', 'age']]]) {
    const s = monde(); const d = await s.action({ profil: contenu(), identite_preparee });
    assert.deepEqual(d, { status: 409, error: 'identite_compte_differente', champs }); assert.equal(s.insertions.length, 0); assert.equal(s.rows.length, 0); assert.ok(s.appels.every((a) => a.method === 'GET'));
  }
});

test('identité préparée invalide : forme, genre et âge entier de 18 à 99 requis', async () => {
  for (const identite_preparee of [null, [], 'femme', {}, { genre: 'autre', age: 36 }, { genre: 'femme' }, ...[null, true, [36], {}, '', '36.5', '3.6e1', 17, 100, 36.5].map((age) => ({ genre: 'femme', age }))]) {
    const s = monde(), d = await s.action({ profil: contenu(), identite_preparee });
    assert.deepEqual(d, { status: 400, error: 'identite_preparee_invalide' }); assert.equal(s.insertions.length, 0);
  }
});

test('profil déjà existant : l’identité préparée ne réécrit ni ne réactive cet ancien dossier', async () => {
  const avant = { id: 'ancien-id', ref: 88, user_id: UID, status: 'retiree', birth_date: '1990-04-02', genre: 'femme', profil: 'Texte préservé' };
  const s = monde({ annonces: [avant] });
  assert.deepEqual(await s.action({ profil: contenu(), identite_preparee: { genre: 'homme', age: 99 } }), { status: 200, ok: true, ref: 88, deja: true });
  assert.deepEqual(s.rows, [avant]); assert.equal(s.insertions.length, 0);
});

test('profil optionnel invalide : pays et deux textes requis, plages d’âge strictes, aucune insertion', async () => {
  const cas = [
    [null, 'bad_request'], [[], 'bad_request'], ['texte', 'bad_request'],
    [{ ...contenu(), matching: [] }, 'bad_request'], [{ ...contenu(), pays: 'Pays inconnu' }, 'annonce_incomplete'],
    [{ ...contenu(), profil: ' \n ' }, 'annonce_incomplete'], [{ ...contenu(), recherche: '' }, 'annonce_incomplete'], [{ ...contenu(), profil: {} }, 'annonce_incomplete'],
    ...[{ age_min: 17 }, { age_max: 100 }, { age_min: 25.5 }, { age_min: 'invalide' }, { age_min: [25] }, { age_min: 45, age_max: 28 }].map((x) => [{ ...contenu(), ...x }, 'ages_recherches']),
  ];
  for (const [profil, error] of cas) { const s = monde(), d = await s.action({ profil }); assert.equal(d.status, 400); assert.equal(d.error, error); assert.equal(s.insertions.length, 0); }
});

test('aucune donnée de naissance ou de genre fournie dans le formulaire ne remplace les informations manquantes du compte', async () => {
  const s = monde({ infos: { real_first_name: 'Compte incomplet' } });
  const d = await s.action({ profil: { ...contenu(), genre: 'femme', birth_date: '1990-01-01', age: 36 } });
  assert.equal(d.status, 400); assert.equal(d.error, 'infos_compte'); assert.deepEqual(d.manques, ['genre', 'date de naissance']); assert.equal(s.insertions.length, 0);
});

test('droits serveur : un membre, un rôle placé dans user_metadata ou une absence de connexion ne lit ni ne crée', async () => {
  for (const user of [null, { id: UID, app_metadata: {} }, { id: UID, user_metadata: { role: 'admin' } }]) {
    const s = monde(); const d = await s.action({ profil: contenu() }, { admin: true, user }); assert.equal(d.status, 403); assert.equal(s.appels.length, 0); assert.equal(s.insertions.length, 0);
  }
});

test('compte absent, panne Auth, réponse Auth incohérente : aucun compte fourni par le client ne suffit', async () => {
  for (const [options, status] of [[{ authStatus: 404 }, 404], [{ authStatus: 503 }, 503], [{ compte: { ...COMPTE, id: AUTRE } }, 503], [{ authJsonInvalide: true }, 503]]) {
    const s = monde(options), d = await s.action({ profil: contenu() }); assert.equal(d.status, status); assert.equal(s.insertions.length, 0);
  }
});

test('lecture d’existence ou des informations du compte indisponible/invalide refuse la création', async () => {
  for (const table of ['/rest/v1/annonces', '/rest/v1/member_profiles']) for (const invalide of [false, true]) {
    const s = monde({ erreurLecture: { table, invalide } }), d = await s.action({ profil: contenu() }); assert.equal(d.status, 503); assert.equal(d.error, 'temporary_failure'); assert.equal(s.insertions.length, 0);
  }
});

test('doublon publié, refusé ou retiré : retour existant sans réactivation, changement de texte, date ni consentement', async () => {
  for (const status of ['publiee', 'refusee', 'retiree']) {
    const avant = { id: 'ancien-id', ref: 88, user_id: UID, status, profil: 'Ancien texte préservé', matching: { origineTags: ['Chaoui (Algerie)'] }, submitted_at: '2026-01-01', visible_anonyme: false, anonyme_ok: false };
    const s = monde({ annonces: [avant] }), d = await s.action({ profil: contenu() });
    assert.deepEqual(d, { status: 200, ok: true, ref: 88, deja: true }); assert.deepEqual(s.rows, [avant]); assert.equal(s.insertions.length, 0);
  }
});

test('un email réutilisé ne fait pas ouvrir le profil d’un autre compte', async () => {
  const autre = { id: 'ancien-autre', ref: 88, user_id: AUTRE, email: COMPTE.email, status: 'publiee', profil: 'Ancien texte privé' };
  const s = monde({ annonces: [autre] }); const d = await s.action({ profil: contenu() });
  assert.equal(d.status, 200); assert.notEqual(d.ref, 88); assert.equal(d.deja, undefined); assert.deepEqual(s.rows[0], autre); assert.equal(s.rows[1].user_id, UID);
  assert.ok(s.appels.filter((a) => a.path.startsWith('/rest/v1/annonces?')).every((a) => !a.path.includes('email')));
});

test('accusé perdu et reprise avec contenu différent : une seule annonce, textes originaux préservés', async () => {
  const s = monde({ perdreAck: true }), p = contenu();
  const a = await s.action({ profil: p }); assert.equal(a.status, 200); assert.equal(a.deja, true);
  const b = await s.action({ profil: { ...p, profil: 'Un autre texte ne doit jamais écraser le premier.' } });
  assert.equal(b.ref, a.ref); assert.equal(b.deja, true); assert.equal(s.rows.length, 1); assert.equal(s.insertions.length, 1); assert.equal(s.rows[0].profil, p.profil);
  assert.match(s.rows[0].id, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('deux créations admin simultanées sont dédoublonnées par la clé primaire SQL existante, sans upsert ni écrasement', async (t) => {
  const db = new PGlite(); t.after(() => db.close());
  await db.exec('create table annonces (id uuid primary key, ref serial unique, user_id uuid not null, contenu jsonb not null)');
  let entrees = 0, liberer; const barriere = new Promise((resolve) => { liberer = resolve; });
  const tentatives = [];
  const read = async (path) => {
    if (path.startsWith('/rest/v1/member_profiles?')) return [INFOS];
    const { rows } = await db.query('select id,ref,user_id from annonces where user_id=$1', [UID]); return rows;
  };
  const insert = async (_table, row) => {
    tentatives.push(row); if (++entrees === 2) liberer(); await barriere;
    const { rows } = await db.query('insert into annonces(id,user_id,contenu) values($1,$2,$3) returning id,ref,user_id', [row.id, row.user_id, JSON.stringify(row)]); return { ...row, ...rows[0] };
  };
  const action = async (texte) => {
    const r = await handleAnnonces('annonce_admin_creer_pour_compte', { user_id: UID, profil: { ...contenu(), profil: texte } }, { env: {}, admin: true, user: ADMIN, read, insert, call: async () => Response.json(COMPTE), now: () => new Date(DATE) }); return { status: r.status, ...(await r.json()) };
  };
  const r = await Promise.all([action('Premier portrait de démonstration complet.'), action('Deuxième portrait concurrent de démonstration.')]);
  assert.ok(r.every((a) => a.status === 200)); assert.equal(r[0].ref, r[1].ref); assert.equal(r.filter((a) => a.deja).length, 1); assert.equal(tentatives.length, 2); assert.equal(tentatives[0].id, tentatives[1].id);
  const { rows } = await db.query('select contenu from annonces'); assert.equal(rows.length, 1); assert.equal(rows[0].contenu.status, 'a_verifier'); assert.equal(rows[0].contenu.anonyme_ok, false); assert.equal(rows[0].contenu.visible_anonyme, false);
});
