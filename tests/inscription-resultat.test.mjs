import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { handleAnnonces, jetonAnnonce } from '../lib/annonces.mjs';
import { creerServeurInscription } from './serve-inscription.mjs';

const source = await readFile(new URL('../src/annonces.js', import.meta.url), 'utf8');
const debut = source.indexOf('export function resultatInscriptionHtml(');
const fin = source.indexOf('const opts =', debut);
assert.ok(debut >= 0 && fin > debut);
const navigateur = vm.createContext({ esc: (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]) });
vm.runInContext(source.slice(debut, fin).replace('export function', 'function'), navigateur);
const html = (r, session) => navigateur.resultatInscriptionHtml(r, { prenom: 'Nina', session });

test('le résultat distingue publication confirmée, éléments déclarés et examen en attente', () => {
  assert.match(html({ en_ligne: true, statut: 'publiee', a_completer: [] }), /Découvrir les profils/);
  const incomplet = html({ en_ligne: false, statut: 'a_verifier', a_completer: ['religion', 'études'] });
  assert.match(incomplet, /<li>religion<\/li><li>études<\/li>/);
  assert.match(incomplet, /Compléter mon profil/);
  const attente = html({ en_ligne: false, statut: 'a_verifier', a_completer: [] });
  assert.match(attente, /attend maintenant l’examen de Lamia avant sa publication/);
  assert.doesNotMatch(attente, /manque|à compléter|Compléter mon profil/);
});

test('une ancienne réponse ou un état non publié n’invente aucun manque ni validation attendue', () => {
  for (const r of [{ ok: true, ref: 9 }, { ok: true, deja: true, ref: 9 }, { en_ligne: false, statut: 'retiree' }]) {
    assert.match(html(r), /Retrouve le suivi de ton profil/);
    assert.doesNotMatch(html(r), /manque|à compléter|attend maintenant|Il est en ligne/);
  }
});

test('la confirmation email n’est annoncée que sur un marqueur explicite, sans prétendre qu’un email est parti', () => {
  const r = { en_ligne: false, statut: 'a_verifier', a_completer: [] };
  assert.doesNotMatch(html(r), /email reste à confirmer/);
  assert.doesNotMatch(html(r, { user: { user_metadata: {} } }), /email reste à confirmer/);
  const attente = html(r, { user: { user_metadata: { a_reconfirmer: true } } });
  assert.match(attente, /adresse email reste à confirmer/);
  assert.doesNotMatch(attente, /envoyé|vient de partir/);
});

test('les éléments déclarés par le serveur et le prénom sont échappés', () => {
  const r = navigateur.resultatInscriptionHtml({ a_completer: ['<img src=x onerror=alert(1)>'] }, { prenom: '<script>intrus</script>' });
  assert.ok(r.includes('&lt;img'));
  assert.ok(r.includes('&lt;script&gt;'));
  assert.doesNotMatch(r, /<img|<script>/);
});

const id = '10000000-0000-4000-8000-000000000001';
const uid = '10000000-0000-4000-8000-000000000002';
const env = { SUPABASE_SERVICE_ROLE_KEY: 'fixture' };
function finaliser({ statut = 'brouillon', incomplet = false, erreurValidation = false, pause = false } = {}) {
  const a = { id, ref: 9999, status: statut, prenom: 'Nina', genre: 'femme', email: 'nina@example.test', user_id: uid,
    profil: 'Une présentation.', recherche: 'Une rencontre sérieuse.', age_min: 25, age_max: 40, pause_at: pause ? '2026-12-18T10:00:00Z' : null,
    matching: incomplet ? {} : { religion: 'Autre', niveauEtudeCategorie: 'Bac', situation: 'Célibataire' },
  };
  const files = [1, 2].map((n) => ({ id: `photo-${n}`, kind: 'photo', storage_path: `${id}/photo-${n}.jpg` }));
  const mutations = [];
  const ctx = {
    env, user: { id: uid, email: a.email }, admin: false, now: () => new Date('2026-12-18T12:00:00Z'),
    read: async (p) => p.startsWith(`/rest/v1/annonces?id=eq.${id}`) ? [a] : p.includes('/annonce_files?') ? files : [],
    call: async (p) => p.includes('/object/list/') ? Response.json(files.map((f) => ({ name: f.storage_path.slice(id.length + 1) }))) : Response.json({}),
    patch: async (table, query, row) => { if (erreurValidation && row.status === 'publiee') throw new Error('validation indisponible'); mutations.push(row); return { ok: true }; },
    insert: async () => ({}), email: async () => true, alerter: async () => {},
  };
  return { mutations, reponse: async () => {
    const r = await handleAnnonces('annonce_finaliser', { annonce_id: id, token: jetonAnnonce(env, id, 'envoi') }, ctx);
    assert.equal(r.status, 200);
    return r.json();
  } };
}

test('le serveur expose le statut et les vrais éléments calculés lors de la finalisation', async () => {
  const dossierComplet = finaliser(), complet = await dossierComplet.reponse();
  assert.equal(complet.en_ligne, false); assert.equal(complet.statut, 'a_verifier'); assert.deepEqual(complet.a_completer, []);
  assert.ok(!dossierComplet.mutations.some(m=>m.status==='publiee'));
  const incomplet = await finaliser({ incomplet: true }).reponse();
  assert.equal(incomplet.en_ligne, false); assert.equal(incomplet.statut, 'a_verifier');
  assert.deepEqual(incomplet.a_completer, ['religion', 'études', 'situation']);
  const attente = await finaliser({ erreurValidation: true }).reponse();
  assert.equal(attente.en_ligne, false); assert.equal(attente.statut, 'a_verifier'); assert.deepEqual(attente.a_completer, []);
});

test('une finalisation répétée restitue l’état existant sans republier ni effacer le suivi', async () => {
  for (const [options, enLigne] of [[{ statut: 'publiee' }, true], [{ statut: 'publiee', pause: true }, false], [{ statut: 'a_verifier', incomplet: true }, false]]) {
    const f = finaliser(options), r = await f.reponse();
    assert.equal(r.deja, true); assert.equal(r.statut, options.statut); assert.equal(r.en_ligne, enLigne);
    assert.deepEqual(r.a_completer, options.incomplet ? ['religion', 'études', 'situation'] : []);
    assert.equal(f.mutations.length, 0);
  }
});

test('la recette locale suit une vraie attente email puis présente les trois résultats finaux', async (t) => {
  const serveur = creerServeurInscription();
  await new Promise((ok) => serveur.listen(0, '127.0.0.1', ok));
  t.after(() => new Promise((ok) => serveur.close(ok)));
  const url = `http://127.0.0.1:${serveur.address().port}`;
  const api = async (b) => (await fetch(`${url}/api/confidences`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })).json();
  const creation = await api({ action: 'annonce_creer_compte', email: 'nina@example.test', prenom: 'Nina', brouillon: { prenom: 'Nina', age: 30 } });
  assert.equal(creation.confirmation_requise, true); assert.equal(creation.a_reconfirmer, undefined);
  let module = await (await fetch(`${url}/vendor/supabase.mjs`)).text();
  let auth = (await import(`data:text/javascript;base64,${Buffer.from(module).toString('base64')}`)).createClient().auth;
  assert.equal((await auth.getSession()).data.session, null);
  assert.equal((await auth.signInWithPassword()).data.session, null);
  assert.equal((await api({ action: 'annonce_deposer' })).error, 'login_required');
  await fetch(`${url}/recette-confirmer`, { redirect: 'manual' });
  module = await (await fetch(`${url}/vendor/supabase.mjs`)).text();
  auth = (await import(`data:text/javascript;base64,${Buffer.from(module).toString('base64')}`)).createClient().auth;
  assert.equal((await auth.getSession()).data.session.user.email, 'nina@example.test');
  assert.equal((await api({ action: 'annonce_brouillon' })).brouillon.donnees.age, 30);
  for (const etat of ['attente', 'completer', 'en-ligne']) {
    await fetch(`${url}/recette-fin?etat=${etat}`, { redirect: 'manual' });
    const r = await api({ action: 'annonce_finaliser' });
    assert.equal(r.en_ligne, etat === 'en-ligne');
    assert.equal(r.statut, etat === 'en-ligne' ? 'publiee' : 'a_verifier');
    assert.deepEqual(r.a_completer, etat === 'completer' ? ['religion', 'études', 'situation'] : []);
  }
});
