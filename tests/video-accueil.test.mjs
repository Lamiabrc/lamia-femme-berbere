import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const sourceModule = await readFile(new URL('../src/video-accueil.js', import.meta.url), 'utf8');
const attendre = () => new Promise(setImmediate);
const evenements = objet => Object.assign(objet, {
  listeners: new Map(),
  addEventListener(type, fn) { this.listeners.set(type, [...(this.listeners.get(type) || []), fn]); },
  async emettre(type) { await Promise.all((this.listeners.get(type) || []).map(fn => fn({ type }))); await attendre(); },
});

async function page({ reduire = false, economiser = false, lectureAutorisee = true } = {}) {
  const attributs = new Map(), charges = [];
  const source = { dataset: { src: '/videos/accueil-fixture.mp4' },
    set src(valeur) { attributs.set('src', valeur); },
    hasAttribute: nom => attributs.has(nom), removeAttribute: nom => attributs.delete(nom),
  };
  const bouton = evenements({ hidden: true, textContent: '', attributs: {}, setAttribute(nom, valeur) { this.attributs[nom] = valeur; } });
  let autorisee = lectureAutorisee, lectures = 0;
  const video = evenements({
    paused: true, autoplay: true, muted: false, defaultMuted: false, poster: '/videos/accueil-poster-fixture.jpg',
    pause() { this.paused = true; void this.emettre('pause'); },
    play() {
      lectures++;
      if (!autorisee) return Promise.reject(new Error('NotAllowedError'));
      this.paused = false; void this.emettre('play'); return Promise.resolve();
    },
    load() {
      const url = attributs.get('src') || null;
      charges.push({ url, autoplay: this.autoplay });
      this.paused = true;
      // Effet navigateur essentiel à la régression : un chargement avec autoplay
      // peut lancer la lecture, même si le code ne rappelle pas play().
      if (url && this.autoplay && autorisee) { this.paused = false; void this.emettre('play'); }
    },
  });
  const mouvement = evenements({ matches: reduire }), connexion = evenements({ saveData: economiser });
  const bloc = { querySelector: selecteur => ({ video, 'source[data-src]': source, '[data-video-pause]': bouton })[selecteur] };
  vm.runInNewContext(sourceModule, { document: { querySelector: () => bloc }, navigator: { connection: connexion }, matchMedia: () => mouvement });
  await attendre();
  return { video, bouton, charges, lectures: () => lectures, sourcePresente: () => attributs.has('src'),
    autoriser: valeur => { autorisee = valeur; },
    cliquer: () => bouton.emettre('click'),
    preference: async (nom, valeur) => { if (nom === 'motion') { mouvement.matches = valeur; await mouvement.emettre('change'); } else { connexion.saveData = valeur; await connexion.emettre('change'); } },
  };
}

for (const preference of ['motion', 'saveData']) {
  test(`pause volontaire conservée après activation puis retrait de ${preference}`, async () => {
    const p = await page();
    assert.equal(p.video.paused, false); assert.equal(p.bouton.textContent, 'Pause');
    await p.cliquer();
    assert.equal(p.video.paused, true); assert.equal(p.bouton.textContent, 'Lire');
    const lecturesAvant = p.lectures();
    await p.preference(preference, true);
    assert.equal(p.sourcePresente(), false); assert.equal(p.bouton.hidden, true);
    await p.preference(preference, false);
    assert.equal(p.sourcePresente(), true); assert.equal(p.video.paused, true);
    assert.equal(p.lectures(), lecturesAvant); assert.equal(p.bouton.hidden, false);
    assert.equal(p.bouton.textContent, 'Lire'); assert.match(p.bouton.attributs['aria-label'], /^Lire/);
    await p.cliquer();
    assert.equal(p.video.paused, false); assert.equal(p.bouton.textContent, 'Pause');
  });

  test(`${preference} interdit le chargement initial, puis sa désactivation reprend sans pause volontaire`, async () => {
    const p = await page(preference === 'motion' ? { reduire: true } : { economiser: true });
    assert.equal(p.sourcePresente(), false); assert.equal(p.video.paused, true);
    assert.equal(p.lectures(), 0); assert.equal(p.charges.some(c => c.url), false);
    assert.equal(p.bouton.hidden, true); assert.equal(p.video.poster, '/videos/accueil-poster-fixture.jpg');
    await p.preference(preference, false);
    assert.equal(p.sourcePresente(), true); assert.equal(p.video.paused, false);
    assert.equal(p.bouton.hidden, false); assert.equal(p.bouton.textContent, 'Pause');
    assert.equal(p.video.muted, true); assert.equal(p.video.defaultMuted, true);
  });
}

test('un refus d’autoplay garde Lire disponible et une action explicite peut relancer', async () => {
  const p = await page({ lectureAutorisee: false });
  assert.equal(p.video.paused, true); assert.equal(p.bouton.hidden, false);
  assert.equal(p.bouton.textContent, 'Lire'); assert.equal(p.sourcePresente(), true);
  p.autoriser(true); await p.cliquer();
  assert.equal(p.video.paused, false); assert.equal(p.bouton.textContent, 'Pause');
});

test('les préférences se combinent : aucun chargement tant que l’une reste active', async () => {
  const p = await page({ reduire: true, economiser: true });
  await p.preference('motion', false);
  assert.equal(p.sourcePresente(), false); assert.equal(p.charges.some(c => c.url), false);
  await p.preference('saveData', false);
  assert.equal(p.video.paused, false);
  await p.preference('motion', true);
  assert.equal(p.video.paused, true); assert.equal(p.sourcePresente(), false);
  assert.equal(p.video.poster, '/videos/accueil-poster-fixture.jpg');
  await p.preference('motion', false);
  assert.equal(p.video.paused, false);
});
