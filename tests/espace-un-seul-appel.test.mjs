import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { creerLecturesEspace } from '../public/espace-lectures.mjs';
import { backend } from './fake-confidences.mjs';
import { handleConfidences, LECTURES_ESPACE } from '../lib/confidences.mjs';

const env = { SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture', RESEND_API_KEY: 're_test' };
const nadia = { id: 'nadia', email: 'nadia@exemple.fr', email_confirmed_at: '2026', app_metadata: {} };
const req = (b, token) => new Request('https://x/api/confidences', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '1.2.3.4', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(b) });
const appel = async (be, b, token) => { const r = await handleConfidences(req(b, token), { env, fetcher: be.fetcher }); return { status: r.status, body: await r.json() }; };

test('annonce_espace : une seule demande renvoie les 9 lectures, chacune avec son statut', async () => {
  const be = backend({ users: { N: nadia } });
  const r = await appel(be, { action: 'annonce_espace' }, 'N');
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body.reponses).sort(), [...LECTURES_ESPACE].sort());
  for (const v of Object.values(r.body.reponses)) assert.ok(Number.isInteger(v.status));
});
test('annonce_espace : connexion obligatoire', async () => {
  const be = backend({ users: {} });
  assert.equal((await appel(be, { action: 'annonce_espace' })).status, 401);
});
test('la réponse groupée est identique à l’appel direct', async () => {
  const be = backend({ users: { N: nadia } });
  const g = (await appel(be, { action: 'annonce_espace' }, 'N')).body.reponses.annonce_mes_photos;
  const d = await appel(be, { action: 'annonce_mes_photos' }, 'N');
  assert.equal(g.status, d.status); assert.deepEqual(g.body, d.body);
});
test('côté page : le groupe part avec le profil, chaque bloc le consomme une fois, sinon vrai appel', async () => {
  const s = readFileSync(new URL('../src/espace.js', import.meta.url), 'utf8');
  const appels = [], session = { user: { id: 'fixture' }, access_token: 'fixture' };
  const lecturesEspace = creerLecturesEspace({ actionsGroupees: ['annonce_mes_photos'], direct: async b => {
    appels.push(b.action);
    return b.action === 'annonce_espace' ? { reponses: { annonce_mes_photos: { status: 200, body: { photos: ['fixture-groupe'] } } } } : { photos: ['fixture-direct'] };
  } });
  lecturesEspace.synchroniser(session);
  const contexte = vm.createContext({ lecturesEspace });
  const fonction = s.match(/function appelProfil\(body, session, options\) \{[^\n]+/)[0];
  vm.runInContext(fonction, contexte);
  await contexte.appelProfil({ action: 'annonce_mon_profil' }, session);
  assert.deepEqual(await contexte.appelProfil({ action: 'annonce_mes_photos' }, session), { photos: ['fixture-groupe'] });
  assert.deepEqual(await contexte.appelProfil({ action: 'annonce_mes_photos' }, session), { photos: ['fixture-direct'] });
  assert.deepEqual(appels, ['annonce_espace', 'annonce_mon_profil', 'annonce_mes_photos']);
});

test('le groupe mutualise ses lectures identiques et authentifie une seule fois', async () => {
  const be = backend({ users: { GROUPE_UNIQUE: nadia } });
  const lectures = new Map();
  const fetcher = async (url, init = {}) => {
    if (!init.method || init.method === 'GET') lectures.set(String(url), (lectures.get(String(url)) || 0) + 1);
    return be.fetcher(url, init);
  };
  const r = await handleConfidences(req({ action: 'annonce_espace' }, 'GROUPE_UNIQUE'), { env, fetcher });
  assert.equal(r.status, 200);
  assert.equal([...lectures].filter(([url]) => new URL(url).pathname === '/auth/v1/user').reduce((n, [, compte]) => n + compte, 0), 1);
  const profils = [...lectures].filter(([url]) => new URL(url).pathname === '/rest/v1/annonces');
  assert.ok(profils.length > 0);
  for (const [, compte] of profils) assert.equal(compte, 1, 'Une lecture de profil identique ne doit pas repartir pour chaque bloc.');
});

test('deux espaces simultanés gardent les données de leur propre compte', async () => {
  const sara = { ...nadia, id: 'sara-groupe', email: 'sara-groupe@exemple.fr' };
  const be = backend({ users: { GROUPE_N: nadia, GROUPE_S: sara } });
  be.db.profils_outil.push(
    { ref: 5101, user_id: nadia.id, genre: 'femme', profil: 'Fiche de recette N', visible: true },
    { ref: 5102, user_id: sara.id, genre: 'femme', profil: 'Fiche de recette S', visible: true },
  );
  const [n, s] = await Promise.all(['GROUPE_N', 'GROUPE_S'].map(token => appel(be, { action: 'annonce_espace' }, token)));
  assert.deepEqual(n.body.reponses.annonce_mes_fiches_outil.body.fiches.map(f => f.ref), [5101]);
  assert.deepEqual(s.body.reponses.annonce_mes_fiches_outil.body.fiches.map(f => f.ref), [5102]);
});

test('un contexte fourni depuis la requête ou les options ne remplace jamais la connexion', async () => {
  const be = backend();
  const r = await handleConfidences(req({ action: 'annonce_espace', contexteInterne: { user: nadia } }), { env, fetcher: be.fetcher, user: nadia, contexteInterne: { user: nadia } }, { user: nadia });
  assert.equal(r.status, 401);
});
