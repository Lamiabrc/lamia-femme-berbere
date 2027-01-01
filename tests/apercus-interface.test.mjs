import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { selectionApercus, carteApercu, compteApercus, dansZone, ongletsZones } from '../src/apercus-profils.mjs';

const source = (await readFile(new URL('../src/swipe-accueil.js', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const debut = source.indexOf('export async function monterApercuPublic(');
const fin = source.indexOf('\nconst bloc = document.querySelector', debut);
assert.ok(debut >= 0 && fin > debut);
const montage = source.slice(debut, fin).replace('export async function', 'async function');
const profil = (ref, genre = 'femme') => ({ ref, genre, examine: true, age: 30, pays: 'France', identite_verifiee: false });

async function page(annonces, { membre = false } = {}) {
  const ecouteurs = new Map(), appels = [], invitations = [], destinations = [];
  let preference = null;
  const classe = { add() {}, remove() {} };
  const pile = { innerHTML: '', classList: classe, querySelector: () => null, insertAdjacentHTML() {} };
  const elements = new Map([
    ['[data-inv-pile]', pile], ['[data-inv-boutons]', { hidden: false }], ['[data-inv-titre]', { textContent: '' }],
    ['[data-apercu-choix]', {}], ['.zones-onglets', {}], ['[data-apercu-compte]', { textContent: '' }], ['[data-apercu-statut]', { textContent: '', innerHTML: '' }],
    ['[data-apercu-plus]', { hidden: true }], ['[data-inv-changer]', { hidden: false }],
  ]);
  const choix = ['femme', 'homme'].map(g => ({ dataset: { apercuGenre: g }, setAttribute() {} }));
  const bloc = { dataset: {}, querySelector: s => elements.get(s) || null, querySelectorAll: () => choix, addEventListener: (nom, fn) => ecouteurs.set(nom, fn) };
  const contexte = vm.createContext({
    selectionApercus, carteApercu, compteApercus, dansZone, ongletsZones,
    preference: () => preference, retenir: g => { preference = g; },
    api: async b => { appels.push(b.action); assert.equal(b.action, 'annonces_apercus'); return { ok: true, annonces, quota: { limite: 1, restants: 0 } }; },
    inviter: (ref) => invitations.push(ref),
    location: { search: '', assign: u => destinations.push(u) },
    URLSearchParams, setTimeout, clearTimeout,
  });
  vm.runInContext(`${montage}\nglobalThis.monter = monterApercuPublic;`, contexte);
  await contexte.monter(bloc, { membre });
  return {
    clic: (selecteur, dataset = {}) => ecouteurs.get('click')({ target: { closest: s => s === selecteur ? { dataset } : null } }),
    genre: g => ecouteurs.get('click')({ target: { closest: s => s === '[data-apercu-genre]' ? { dataset: { apercuGenre: g } } : null } }),
    refs: () => [...pile.innerHTML.matchAll(/data-apercu-ref="(\d+)"/g)].map(m => Number(m[1])),
    html: () => pile.innerHTML,
    compte: () => elements.get('[data-apercu-compte]').textContent,
    plusVisible: () => !elements.get('[data-apercu-plus]').hidden,
    appels, invitations, destinations,
  };
}

test('aperçu public : six cartes puis douze puis toute la liste, sans quota journalier ni requête supplémentaire', async () => {
  const p = await page([...Array.from({ length: 14 }, (_, i) => profil(i + 1)), profil(101, 'homme')]);
  assert.deepEqual(p.refs(), []);
  p.genre('femme');
  assert.deepEqual(p.refs(), [1, 2, 3, 4, 5, 6]);
  assert.equal(p.plusVisible(), true);
  p.clic('[data-apercu-plus]');
  assert.equal(p.refs().length, 12);
  p.clic('[data-apercu-plus]');
  assert.equal(p.refs().length, 14);
  assert.equal(p.plusVisible(), false);
  assert.match(p.compte(), /14 annonces publiques autorisées/);
  assert.doesNotMatch(p.html(), /par jour|aujourd’hui|quota|abonnement/);
  assert.deepEqual(p.appels, ['annonces_apercus']);
});

test('fin publique puis Revoir : six cartes restaurées sans réseau, sans effacer les passages de l’autre genre', async () => {
  const p = await page([...Array.from({ length: 13 }, (_, i) => profil(i + 1)), profil(101, 'homme'), profil(102, 'homme')]);
  p.genre('homme');
  p.clic('[data-apercu-passer]', { apercuPasser: '101' });
  assert.deepEqual(p.refs(), [102]);
  p.genre('femme');
  p.clic('[data-apercu-plus]');
  while (p.refs().length) p.clic('[data-apercu-passer]', { apercuPasser: String(p.refs()[0]) });
  assert.match(p.html(), /Tu as parcouru les annonces disponibles/);
  assert.match(p.html(), /data-apercu-revoir/);
  assert.equal(p.plusVisible(), false);
  p.clic('[data-apercu-revoir]');
  assert.deepEqual(p.refs(), [1, 2, 3, 4, 5, 6]);
  assert.equal(p.plusVisible(), true);
  p.genre('homme');
  assert.deepEqual(p.refs(), [102]);
  assert.deepEqual(p.appels, ['annonces_apercus']);
  assert.deepEqual(p.invitations, []);
});

test('genre sans annonce autorisée : état vide réel, sans bouton Revoir ni profil de remplissage', async () => {
  const p = await page([profil(1), { ...profil(101, 'homme'), examine: false }]);
  p.genre('homme');
  assert.deepEqual(p.refs(), []);
  assert.match(p.html(), /Aucune annonce publique autorisée/);
  assert.doesNotMatch(p.html(), /data-apercu-revoir/);
  assert.match(p.compte(), /0 annonce publique/);
  assert.equal(p.plusVisible(), false);
});

test('Intéressé sans compte ouvre seulement l’invitation ; le membre est dirigé vers son swipe', async () => {
  const publicPage = await page([profil(1)]);
  publicPage.genre('femme');
  publicPage.clic('[data-apercu-interet]', { apercuInteret: '1' });
  assert.deepEqual(publicPage.invitations, [1]);
  assert.deepEqual(publicPage.appels, ['annonces_apercus']);
  const membre = await page([profil(1)], { membre: true });
  membre.genre('femme');
  membre.clic('[data-apercu-interet]', { apercuInteret: '1' });
  assert.deepEqual(membre.destinations, ['/rencontres/swipe/?profil=1']);
  assert.deepEqual(membre.appels, ['annonces_apercus']);
});

test('les passages publics restent propres à la page : un nouveau montage rend de nouveau les annonces', async () => {
  const p = await page([profil(1)]);
  p.genre('femme');
  p.clic('[data-apercu-passer]', { apercuPasser: '1' });
  assert.deepEqual(p.refs(), []);
  const autre = await page([profil(1)]);
  autre.genre('femme');
  assert.deepEqual(autre.refs(), [1]);
});
