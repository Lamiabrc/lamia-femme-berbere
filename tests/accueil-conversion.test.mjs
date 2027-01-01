import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handleAnnonces, incompletPourMatcher } from '../lib/annonces.mjs';
import { profilACompleter } from '../lib/discussions.mjs';
import { lireApercusPublics } from '../lib/apercus-publics.mjs';
import { nettoyerBrouillon } from '../content/inscription-courte.mjs';
import { numeroProfil, selectionVitrine, carteVitrine } from '../src/apercus-profils.mjs';

const p = (ref, genre, pays, examine = true) => ({ ref, genre, pays, examine, age: 30 });

test('numéro de profil : toutes les écritures des vidéos mènent au même profil', () => {
  for (const v of ['402', '#402', ' # 402', 'TAYRI-402', '#TAYRI-402', 'tayri 402', 'n° 402']) assert.equal(numeroProfil(v), 402, v);
  for (const v of ['', '0', 'abc', '40 2', '<402>', null]) assert.equal(numeroProfil(v), null);
});

test('vitrine : trois vrais profils variés, jamais un profil non examiné ni de remplissage', () => {
  const l = [p(1, 'femme', 'France'), p(2, 'homme', 'France'), p(3, 'homme', 'Canada'), p(4, 'femme', 'Algérie'), p(5, 'femme', 'Suisse', false)];
  assert.deepEqual(selectionVitrine(l).map((a) => a.ref), [1, 3, 4]);
  assert.equal(selectionVitrine([l[4]]).length, 0);
  assert.equal(selectionVitrine([l[1]]).length, 1);
  const html = carteVitrine({ ...l[0], ville: 'Ville Privée', prenom: 'Prénom Privé' });
  assert.match(html, /#TAYRI-1/); assert.match(html, /Dire Oui/); assert.doesNotMatch(html, /Priv/);
});

test('badge : nombre réel de profils publiés, et un échec ne cache pas les aperçus', async () => {
  const r = await lireApercusPublics({ read: async (u) => (u.includes('select=ref&') ? Array.from({ length: 389 }, (_, ref) => ({ ref })) : []) });
  assert.equal(r.inscrits, 389);
  const e = await lireApercusPublics({ read: async (u) => { if (u.includes('select=ref&')) throw new Error('panne'); return []; } });
  assert.equal(e.ok, true); assert.equal(e.inscrits, 0);
});

test('accueil : promesse, bouton, vitrine juste sous l’ouverture, aucun chiffre écrit en dur', () => {
  const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
  assert.match(html, /L’alliance kabyle sérieuse entre la France, le Canada et l’Algérie, dans la discrétion totale\./);
  assert.match(html, /Créer ma fiche gratuite \(2 min\)/);
  assert.ok(html.indexOf('data-vitrine') < html.indexOf('lamia-communaute-origine'));
  assert.match(html, /data-badge-inscrits hidden><b data-badge-nombre><\/b>/);
});

test('inscription version 3 : ville, pays et situation suffisent ; l’origine est demandée avant le premier match', async () => {
  const user = { id: '10000000-0000-4000-8000-000000000001', email: 'nina@example.invalid' }, rows = [];
  const ctx = { env: { SUPABASE_SERVICE_ROLE_KEY: 'fixture' }, user, admin: false, ipHash: 'x', now: () => new Date('2027-01-01T12:00:00Z'), read: async () => [], patch: async () => ({}), email: async () => true, alerter: async () => {}, call: async () => Response.json({ url: '/fictif' }), insert: async (t, row) => { rows.push({ t, row }); return { id: '10000000-0000-4000-8000-000000000002', ref: 1, ...row }; } };
  const corps = { inscription_version: 3, prenom: 'Nina', genre: 'femme', birth_date: '1994-05-12', ville: 'Lyon', pays: 'France', email: user.email, majeur: true, publication: true, recherche: '', age_min: 30, age_max: 40, matching: { origineTags: [], situation: 'Divorce(e)' }, medias: [1, 2].map(() => ({ role: 'media', type: 'image/jpeg', size: 1000 })) };
  assert.equal((await handleAnnonces('annonce_deposer', corps, ctx)).status, 200);
  const a = rows.find((x) => x.t === 'annonces').row;
  assert.equal(a.situation, 'Divorce(e)'); assert.equal(a.age_min, 30); assert.equal(a.pays, 'France');
  assert.ok(incompletPourMatcher(a).includes('origine'));
  assert.ok((await profilACompleter(async () => [a], user.id)).includes('ton origine'));
  assert.ok(!incompletPourMatcher({ ...a, matching: { ...a.matching, origineTags: ['Kabyle (Algerie)'] } }).includes('origine'));
  assert.equal((await handleAnnonces('annonce_deposer', { ...corps, pays: '' }, ctx)).status, 400);
  assert.equal((await handleAnnonces('annonce_deposer', { ...corps, birth_date: '2012-01-01' }, ctx)).status, 400);
  assert.equal((await handleAnnonces('annonce_deposer', { ...corps, inscription_version: 2 }, ctx)).status, 400);
});

test('brouillon : la situation est reprise, une valeur inventée est écartée', () => {
  assert.equal(nettoyerBrouillon({ situation: 'Divorce(e)' }).situation, 'Divorce(e)');
  assert.equal(nettoyerBrouillon({ situation: 'x' }).situation, '');
});
