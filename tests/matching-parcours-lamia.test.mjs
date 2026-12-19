import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { profilDepuisAnnonce, profilDepuisFiche, compatiblesDe, prioriserParcoursLamia } from '../lib/matching-direct.mjs';
import { ENGAGEMENT_VERSION } from '../lib/accompagnement-lamia.mjs';
import { handleAnnonces } from '../lib/annonces.mjs';
import { versOutil } from '../content/matching-options.mjs';

const annonce = (ref, genre = 'femme', extra = {}) => ({
  id: `annonce-${ref}`, ref, user_id: `membre-${ref}`, prenom: `Profil ${ref}`, genre, age: 30, birth_date: '1996-01-01', ville: 'Lyon', pays: 'France', status: 'publiee',
  age_min: 25, age_max: 40, email: `membre${ref}@exemple.test`, medias: [{ kind: 'photo' }], ...extra,
  matching: { religion: 'Islam', zoneGeo: "N'importe ou", ...extra.matching },
});
const choix = (extra = {}) => ({ actif: true, demande_at: '2026-12-19T10:00:00Z', statut: 'a_voir', ...extra });

test('seul un choix actif explicite donne la priorité ; un ancien choix reste visible avec engagement à confirmer', async () => {
  const ancien = await profilDepuisAnnonce(annonce(1, 'femme', { matching: { accompagnement_lamia: choix() } }));
  assert.equal(ancien.parcoursLamia, true); assert.equal(ancien.engagementAConfirmer, true);
  const confirme = await profilDepuisAnnonce(annonce(2, 'homme', { matching: { accompagnement_lamia: choix({ engagement_version: ENGAGEMENT_VERSION, engagement_at: '2026-12-19T11:00:00Z' }) } }));
  assert.equal(confirme.parcoursLamia, true); assert.equal(confirme.engagementAConfirmer, false);
  for (const actif of [false, 'true', 1, null]) {
    const p = await profilDepuisAnnonce(annonce(3, 'femme', { matching: { accompagnement_lamia: choix({ actif }) } }));
    assert.equal(p.parcoursLamia, false); assert.equal(p.engagementAConfirmer, false);
  }
  const fiche = await profilDepuisFiche({ ref: 100001, genre: 'femme', age: 30, ville: 'Lyon', pays: 'France', visible: true, matching: { accompagnement_lamia: choix() } });
  assert.notEqual(fiche.parcoursLamia, true, 'une fiche de l’outil ne crée pas un choix de membre du site');
});

test('la priorité partitionne sans changer le rang relatif ni les valeurs', () => {
  const lignes = [{ ref: 1, score: 99 }, { ref: 2, score: 95, parcoursLamia: true }, { ref: 3, score: 90 }, { ref: 4, score: 70, parcoursLamia: true }];
  assert.deepEqual(prioriserParcoursLamia(lignes).map((p) => p.ref), [2, 4, 1, 3]);
  assert.deepEqual(lignes.map((p) => p.ref), [1, 2, 3, 4]);
  assert.equal(prioriserParcoursLamia(lignes)[0], lignes[1]);
});

test('les membres du parcours placés après les 60 premiers arrivent avant le plafond de 30, scores inchangés', async () => {
  const cible = await profilDepuisAnnonce(annonce(1, 'homme'));
  const autres = await Promise.all(Array.from({ length: 70 }, (_, i) => profilDepuisAnnonce(annonce(i + 2))));
  const avant = await compatiblesDe(cible, [cible, ...autres], { limite: Infinity });
  assert.equal(avant.compatibles.length, 70);
  const derniers = new Set(avant.compatibles.slice(-2).map((p) => p.ref));
  autres.forEach((p) => { p.parcoursLamia = derniers.has(p.refSite); });
  const apres = await compatiblesDe(cible, [cible, ...autres]);
  const attendu = [...avant.compatibles.filter((p) => derniers.has(p.ref)), ...avant.compatibles.filter((p) => !derniers.has(p.ref))].slice(0, 30);
  assert.deepEqual(apres.compatibles.map((p) => [p.ref, p.score]), attendu.map((p) => [p.ref, p.score]));
  assert.equal(apres.compatibles[0].parcoursLamia, true);
});

test('les parcours à un critère près restent dans leur groupe et passent avant son plafond de 12', async () => {
  const cible = await profilDepuisAnnonce(annonce(1, 'homme', { pays: 'Canada' }));
  const autres = await Promise.all(Array.from({ length: 70 }, (_, i) => profilDepuisAnnonce(annonce(i + 2, 'femme', { matching: { zoneGeo: 'France' } }))));
  const avant = await compatiblesDe(cible, [cible, ...autres], { limite: Infinity, limiteUnCritere: Infinity });
  assert.equal(avant.compatibles.length, 0); assert.equal(avant.unCritere.length, 70);
  const dernier = avant.unCritere.at(-1).ref; autres.find((p) => p.refSite === dernier).parcoursLamia = true;
  const apres = await compatiblesDe(cible, [cible, ...autres]);
  assert.equal(apres.compatibles.length, 0); assert.equal(apres.unCritere.length, 12); assert.equal(apres.unCritere[0].ref, dernier);
  assert.equal(apres.unCritere[0].score, avant.unCritere.at(-1).score);
});

function contexte(annonces, { administratrice = true, historiques = {} } = {}) {
  const lectures = [];
  const read = async (path) => {
    lectures.push(path); const u = new URL(path, 'https://base-fictive.invalid');
    const table = u.pathname.split('/').pop();
    const lignes = table === 'annonces' ? [...annonces].sort((a, b) => a.ref - b.ref) : historiques[table] || [];
    const offset = Number(u.searchParams.get('offset')) || 0, limite = Math.min(Number(u.searchParams.get('limit')) || 1000, 1000);
    return lignes.slice(offset, offset + limite);
  };
  const options = { env: {}, read, call: async () => ({ ok: true, json: async () => [] }), insert: async () => ({}), patch: async () => ({}), admin: administratrice,
    user: { id: 'admin-fictif', email: 'admin@exemple.test', app_metadata: administratrice ? { role: 'admin' } : {} }, now: () => new Date('2026-12-19T12:00:00Z') };
  return { lectures, appeler: (action, b = {}) => handleAnnonces(action, b, options) };
}

test('la liste admin lit après les 2000 premières lignes et place le choix Lamia en tête', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json([])); // aucun appel externe, y compris les abonnements
  const annonces = Array.from({ length: 2001 }, (_, i) => annonce(i + 1, i % 2 ? 'femme' : 'homme'));
  annonces.at(-1).matching.accompagnement_lamia = choix();
  const c = contexte(annonces), r = await c.appeler('match_direct_liste'); assert.equal(r.status, 200);
  const d = await r.json(); assert.equal(d.profils.length, 2001); assert.equal(d.profils[0].ref, 2001);
  assert.equal(d.profils[0].parcoursLamia, true); assert.equal(d.profils[0].engagementAConfirmer, true);
  assert.ok(c.lectures.some((p) => p.includes('/annonces?') && p.includes('offset=2000')));
  assert.ok(c.lectures.filter((p) => p.includes('/annonces?')).every((p) => p.includes('order=ref.asc')));
});

test('la limite admin de 60 intervient après la priorité et les règles, sans changer les scores', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json([]));
  const annonces = [annonce(1, 'homme'), ...Array.from({ length: 70 }, (_, i) => annonce(i + 2))];
  const c = contexte(annonces), avant = await (await c.appeler('match_direct_compatibles', { ref: 1 })).json();
  assert.equal(avant.compatibles.length, 60);
  annonces.at(-1).matching.accompagnement_lamia = choix();
  const apres = await (await c.appeler('match_direct_compatibles', { ref: 1 })).json();
  assert.equal(apres.compatibles.length, 60); assert.equal(apres.compatibles[0].ref, 71); assert.equal(apres.compatibles[0].parcoursLamia, true);
  const scores = new Map(avant.compatibles.map((p) => [p.ref, p.score]));
  for (const p of apres.compatibles) if (scores.has(p.ref)) assert.equal(p.score, scores.get(p.ref));
});

test('la priorité ne réintroduit ni un refus du live ni une paire écartée et complète la liste après filtrage', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json([]));
  const annonces = [annonce(1, 'homme'), ...Array.from({ length: 70 }, (_, i) => annonce(i + 2))];
  for (const a of annonces.slice(-3)) a.matching.accompagnement_lamia = choix();
  Object.assign(annonces.at(-1), { en_match: true, match_live_ok: false });
  const c = contexte(annonces, { historiques: { platform_settings: [{ value: { paires: ['1-70'] } }] } });
  const d = await (await c.appeler('match_direct_compatibles', { ref: 1 })).json();
  assert.equal(d.compatibles.length, 60); assert.equal(d.compatibles[0].ref, 69);
  assert.ok(d.compatibles.every((p) => p.ref !== 70 && p.ref !== 71));
  assert.deepEqual(d.refusent.map((p) => p.ref), [71]);
});

test('les métadonnées sont réservées aux endpoints admin et absentes de l’adaptateur partagé', async () => {
  const raw = annonce(1, 'homme', { matching: { accompagnement_lamia: choix() } });
  const outil = versOutil(raw); assert.equal(Object.hasOwn(outil, 'parcoursLamia'), false); assert.equal(Object.hasOwn(outil, 'engagementAConfirmer'), false);
  const c = contexte([raw], { administratrice: false });
  assert.equal((await c.appeler('match_direct_liste')).status, 403);
  assert.equal((await c.appeler('match_direct_compatibles', { ref: 1 })).status, 403);
});

const uiSource = await readFile(new URL('../public/match-direct.js', import.meta.url), 'utf8');
const { ordonnerProfilsDirect, badgeParcoursLamia } = await import(`data:text/javascript;base64,${Buffer.from(uiSource).toString('base64')}`);

test('la liste visible privilégie Lamia avant ses 60 cartes et conserve les rangs égaux', () => {
  const profils = Array.from({ length: 61 }, (_, i) => ({ ref: i + 1, prenom: 'Même prénom', payant: true, live: false }));
  profils.at(-1).parcoursLamia = true; profils.at(-1).payant = false;
  const r = ordonnerProfilsDirect(profils).slice(0, 60);
  assert.equal(r[0].ref, 61); assert.deepEqual(r.slice(1).map((p) => p.ref), profils.slice(0, 59).map((p) => p.ref));
  assert.deepEqual(ordonnerProfilsDirect(profils, { lamiaSeulement: true }).map((p) => p.ref), [61]);
  assert.equal(profils[0].ref, 1);
});

test('le badge distingue un ancien choix actif, sans inventer d’engagement ni de pourcentage', () => {
  assert.match(badgeParcoursLamia({ parcoursLamia: true, engagementAConfirmer: true }), /Parcours Lamia.*Engagement à confirmer/);
  assert.doesNotMatch(badgeParcoursLamia({ parcoursLamia: true, engagementAConfirmer: false }), /Engagement à confirmer|%/);
  assert.equal(badgeParcoursLamia({ parcoursLamia: false, engagementAConfirmer: true }), '');
});
