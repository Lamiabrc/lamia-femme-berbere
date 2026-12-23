import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { accueilTayri } from '../build/tayri.mjs';

const source = await readFile(new URL('../src/maison.js', import.meta.url), 'utf8');
const debut = source.indexOf('(() => {', source.indexOf('// ---------------------------------------------------------------- application installable'));
const installation = source.slice(debut, source.indexOf('\n})();', debut) + '\n})();'.length);

function element() {
  const ecouteurs = new Map();
  return {
    hidden: true, textContent: '', className: '', value: '', selections: 0, focusEffectue: false,
    addEventListener: (nom, fn) => ecouteurs.set(nom, fn),
    lancer: (nom, evenement = {}) => ecouteurs.get(nom)?.(evenement),
    setAttribute() {}, remove() {},
    focus() { this.focusEffectue = true; ecouteurs.get('focus')?.(); },
    select() { this.selections++; },
  };
}

async function ouvrir(clipboard) {
  const bouton = element(), note = element(), manuel = element(), lien = element(), modal = element();
  const elements = { '[data-copier-lien]': bouton, '[data-copie]': note, '[data-copie-manuelle]': manuel, '[data-lien-manuel]': lien };
  modal.querySelector = (selecteur) => elements[selecteur];
  const ecouteurs = new Map();
  const document = {
    querySelector: () => null, querySelectorAll: () => [], createElement: () => modal,
    body: { appendChild() {} }, addEventListener: (nom, fn) => ecouteurs.set(nom, fn),
  };
  const navigator = { userAgent: 'Android TikTok', platform: 'Linux', maxTouchPoints: 0 };
  if (clipboard !== undefined) navigator.clipboard = clipboard;
  vm.runInNewContext(installation, { document, navigator, location: { origin: 'https://tayri.example' }, matchMedia: () => ({ matches: false }), addEventListener() {}, removeEventListener() {} });
  await ecouteurs.get('click')({ target: { closest: () => ({}) }, preventDefault() {} });
  return { bouton, note, manuel, lien, modal, copier: () => bouton.lancer('click') };
}

test('installation : le succès de copie est annoncé seulement après une écriture confirmée', async () => {
  let ecrire, valeur;
  const attente = new Promise((resolve) => { ecrire = resolve; });
  const m = await ouvrir({ writeText: (texte) => { valeur = texte; return attente; } });
  const copie = m.copier();
  assert.equal(m.note.hidden, true);
  ecrire(); await copie;
  assert.equal(valeur, 'https://tayri.example/application/');
  assert.equal(m.note.hidden, false);
  assert.match(m.note.textContent, /^Lien copié/);
  assert.equal(m.manuel.hidden, true);
});

for (const [cas, clipboard] of [
  ['refus du navigateur', { writeText: async () => { throw Error('NotAllowedError'); } }],
  ['API presse-papiers absente', undefined],
]) {
  test(`installation : ${cas}, lien sélectionnable sans faux succès`, async () => {
    const m = await ouvrir(clipboard); await m.copier();
    assert.equal(m.note.hidden, false);
    assert.doesNotMatch(m.note.textContent, /^Lien copié/);
    assert.match(m.note.textContent, /n’a pas fonctionné/);
    assert.equal(m.manuel.hidden, false);
    assert.equal(m.lien.value, 'https://tayri.example/application/');
    assert.equal(m.lien.focusEffectue, true);
    assert.equal(m.lien.selections, 1);
    assert.match(m.modal.innerHTML, /type="url" readonly aria-label="Lien du site à copier"/);
  });
}

test('installation : réessayer après un refus remplace l’erreur par le résultat confirmé', async () => {
  let refus = true;
  const m = await ouvrir({ writeText: async () => { if (refus) throw Error('NotAllowedError'); } });
  await m.copier();
  assert.equal(m.manuel.hidden, false);
  refus = false; await m.copier();
  assert.match(m.note.textContent, /^Lien copié/);
  assert.equal(m.manuel.hidden, true);
});

test('accueil : le choix sans swipe mène directement à la page Lamia pour visiteurs et membres', () => {
  const carte = accueilTayri().match(/<article class="tayri-parcours-carte tayri-parcours-rencontres">([\s\S]*?)<\/article>/)?.[1];
  assert.ok(carte);
  const lien = carte.match(/<a\b[^>]*data-cta-parcours-lamia[^>]*>[\s\S]*?<\/a>/)?.[0];
  assert.ok(lien);
  assert.match(lien, /href="\/profils-par-lamia\/"/);
  assert.doesNotMatch(lien.split('>')[0], /tayri-seul-(visiteur|membre)|\shidden(?:\s|=|$)/);
  assert.match(carte, /Pas envie de swiper \? Lamia me propose des profils/);
  assert.match(lien, /aria-label="Continuer : Lamia me propose des profils"/);
});
