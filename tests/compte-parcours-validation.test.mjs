import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const commun = (await readFile(new URL('../src/confidences-commun.js', import.meta.url), 'utf8')).replace(/^export /gm, '');
const espace = await readFile(new URL('../src/espace.js', import.meta.url), 'utf8');
function outils() {
  const appels = [];
  const c = vm.createContext({ URL, location: { origin: 'https://tayri.example', pathname: '/mon-espace/', search: '', hash: '' }, fetch: async (_url, o) => { appels.push(JSON.parse(o.body)); return Response.json({ ok: true }); } });
  vm.runInContext(commun, c); return { c, appels };
}

test('retour après création : chemins du site seulement, paramètres couple conservés', () => {
  const { c } = outils();
  assert.equal(c.retourCompte('/notre-couple/?inviter=1'), '/notre-couple/?inviter=1');
  assert.equal(c.retourCompte('/mon-espace/#achats'), '/mon-espace/#achats');
  for (const valeur of ['https://ailleurs.example', '//ailleurs.example', '/\\ailleurs.example', 'javascript:alert(1)', '/\nailleurs', null]) assert.equal(c.retourCompte(valeur), null);
});

test('création commune transmet les accords explicites sans les inventer pour un autre parcours', async () => {
  const { c, appels } = outils();
  await c.creerCompte({ email: 'compte@example.test', password: 'motdepasse-test', source: 'mon-espace', majeur: true, conditions: true });
  assert.equal(appels[0].majeur, true); assert.equal(appels[0].conditions, true);
  await c.creerCompte({ email: 'compte@example.test', password: 'motdepasse-test' });
  assert.equal(appels[1].majeur, undefined); assert.equal(appels[1].conditions, undefined);
});

function inscription({ accepte = true, retour = '/notre-couple/?inviter=1', erreur, creer } = {}) {
  const stockage = new Map(), destinations = [], appels = [], messages = [], bouton = {};
  if (retour) stockage.set('lfb-retour', retour);
  let submit;
  const donnees = { email: 'compte@example.test', password: 'motdepasse-test', first_name: 'Pseudo', birth_date: '1990-01-01', ...(accepte ? { legal_accepted: 'on' } : {}) };
  const formulaire = { addEventListener: (_e, fn) => { submit = fn; }, data: donnees, querySelector: () => bouton, reset() { appels.push('reset'); } };
  const c = vm.createContext({ URL, URLSearchParams, location: { origin: 'https://tayri.example', pathname: '/mon-espace/', search: '', assign: (p) => destinations.push(p), replace: (p) => destinations.push('replace:' + p) },
    localStorage: { getItem: (k) => stockage.get(k) || null, removeItem: (k) => stockage.delete(k) },
    FormData: class { constructor(f) { this.data = f.data; } get(k) { return this.data[k] ?? null; } },
    $: (s) => s === '[data-espace-signup]' ? formulaire : {}, say: (_s, texte) => messages.push(texte),
    creerCompte: async (o) => { appels.push(o); if (erreur) throw Object.assign(Error(erreur), { code: erreur }); if (creer) await creer(); },
    verifierNaissance: (d) => d ? { ok: true } : { ok: false, error: 'invalid_birth_date' },
    document: { querySelector: () => null }, lireCouple: () => null, synchroniserSessionEspace: () => {},
    supabase: { auth: { getSession: async () => ({ data: { session: { user: { id: 'compte' } } } }), signInWithPassword: async () => { await c.render(); return { error: null }; } } },
  });
  vm.runInContext(commun.match(/function retourCompte[\s\S]*?\n}\r?\n/)[0], c);
  const debut = espace.indexOf("$('[data-espace-signup]').addEventListener('submit'");
  const fin = espace.indexOf('// Arrivée par un lien', debut);
  const render = espace.slice(espace.indexOf('async function render()'), espace.indexOf("  $('[data-espace-newpass]')")) + '\n}';
  vm.runInContext('let creationCompteEnCours = false, redirectionCompteEnCours = false, recovering = false, generationRenduEspace = 0;\n' + render + '\n' + espace.slice(debut, fin), c);
  return { agir: () => submit({ preventDefault() {}, target: formulaire }), appels, destinations, messages, bouton, stockage };
}

test('case non cochée : aucun compte ni connexion créé', async () => {
  const f = inscription({ accepte: false }); await f.agir();
  assert.equal(f.appels.length, 0); assert.equal(f.destinations.length, 0); assert.match(f.messages[0], /18 ans/);
});

test('création depuis couple : une seule destination malgré le rendu déclenché par la connexion', async () => {
  const f = inscription(); await f.agir();
  assert.deepEqual(f.destinations, ['/notre-couple/?inviter=1']);
  assert.equal(f.appels[0].majeur, true); assert.equal(f.appels[0].conditions, true); assert.equal(f.appels[0].source, 'mon-espace');
  assert.equal(f.stockage.has('lfb-retour'), false); assert.equal(f.bouton.disabled, false);
});

test('compte déjà existant : accès proposé, aucune redirection ni effacement du formulaire', async () => {
  const f = inscription({ erreur: 'compte_existe' }); await f.agir();
  assert.equal(f.destinations.length, 0); assert.equal(f.appels.length, 1); assert.match(f.messages.at(-1), /existe déjà/);
  assert.equal(f.bouton.disabled, false);
});

test('double clic pendant la création : une seule requête, puis Mon espace par défaut', async () => {
  let terminer; const pause = new Promise((r) => { terminer = r; });
  const f = inscription({ retour: null, creer: () => pause });
  const premier = f.agir(); await f.agir(); assert.equal(f.appels.length, 1);
  terminer(); await premier; assert.deepEqual(f.destinations, ['/mon-espace/']);
});
