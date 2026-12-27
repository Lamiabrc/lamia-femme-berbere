import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const photos = await readFile(new URL('../public/moderation-photos.js', import.meta.url), 'utf8');
const tableau = await readFile(new URL('../public/tableau.js', import.meta.url), 'utf8');
const { ciblerControlePhotos } = await import(`data:text/javascript;base64,${Buffer.from(photos).toString('base64')}`);

test('ouvrir les photos cible le bon profil et ouvre ses replis, sans rechercher le membre', () => {
  const appels = [], racine = { querySelector: (q) => { appels.push(q); return q === '[data-photos-zone="207"]' ? zone : null; } };
  const repli = { tagName: 'DETAILS', open: false, parentElement: racine };
  const zone = { parentElement: repli, focus: (o) => appels.push(['focus', o]), scrollIntoView: (o) => appels.push(['scroll', o]) };
  assert.equal(ciblerControlePhotos(racine, 207), true);
  assert.equal(repli.open, true);
  assert.equal(appels[0], '[data-photos-zone="207"]');
  assert.deepEqual(appels[1], ['focus', { preventScroll: true }]);
  assert.equal(appels[2][1].block, 'start');
  assert.equal(ciblerControlePhotos(racine, 208), false);
  const avant = appels.length;
  assert.equal(ciblerControlePhotos(racine, '207"] *'), false); assert.equal(appels.length, avant);
});

test('le lien de contrôle ouvre directement le profil et conserve la cible photo pendant la navigation', () => {
  const debut = tableau.indexOf('function suivreHashProfil()'), fin = tableau.indexOf("addEventListener('hashchange'", debut);
  assert.ok(debut >= 0 && fin > debut);
  const appels = [], contexte = vm.createContext({ document: { body: { dataset: {} } }, location: { hash: '#photos-profil-207' }, history: { replaceState: (_s, _t, hash) => appels.push(['hash', hash]) },
    ouvrir: (onglet) => appels.push(['onglet', onglet]), ouvrirParRef: (ref, options) => appels.push(['profil', ref, JSON.parse(JSON.stringify(options))]), voirMembre: async () => {}, comptes: null });
  vm.runInContext(tableau.slice(debut, fin), contexte);
  assert.equal(contexte.suivreHashProfil(), true);
  assert.deepEqual(appels, [['onglet', 'accueil'], ['hash', '#photos-profil-207'], ['profil', '207', { photos: true }]]);
  appels.length = 0; contexte.location.hash = '#profil-208';
  assert.equal(contexte.suivreHashProfil(), true);
  assert.deepEqual(appels.at(-1), ['profil', '208', { photos: false }]);
});

test('le contrôle direct des photos ne charge pas la liste de tous les membres', async () => {
  const debut = tableau.indexOf('async function ouvrirParRef('), fin = tableau.indexOf('function suivreHashProfil()', debut), appels = [];
  const contexte = vm.createContext({ ouvrirControlePhotos: async (ref) => appels.push(Number(ref)), chargerComptes: async () => { throw new Error('chargement global interdit dans ce parcours'); } });
  vm.runInContext(tableau.slice(debut, fin), contexte);
  await contexte.ouvrirParRef(207, { photos: true });
  assert.deepEqual(appels, [207]);
});

test('un profil de la file photos ne se répète pas dans les actions de publication', () => {
  const debut = tableau.indexOf('function peindreAFaireCarres('), fin = tableau.indexOf("document.addEventListener('click'", debut);
  const box = { dataset: {}, innerHTML: '' }, enPhotos = new Set([7]);
  const contexte = vm.createContext({ $: () => box, esc: String, photosEnAttente: enPhotos });
  vm.runInContext(tableau.slice(debut, fin), contexte);
  const donnees = { a_valider: [{ ref: 7 }, { ref: 7 }, { ref: 9 }] };
  contexte.peindreAFaireCarres(donnees);
  assert.deepEqual(JSON.parse(box.dataset.valider), [{ ref: 9 }]);
  enPhotos.clear(); contexte.peindreAFaireCarres(donnees);
  assert.deepEqual(JSON.parse(box.dataset.valider), [{ ref: 7 }, { ref: 9 }]);
});
