import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { PUBLICITES, publicitePourPage } from '../content/publicites.mjs';

const code = readFileSync(new URL('../src/publicites.js', import.meta.url), 'utf8');

function navigateur({ path = '/', search = '', stockage = null, play = false, referrer = '', hostname = 'lamia-femme-berbere.com', emplacement = true } = {}) {
  let retire = false;
  let observer;
  const tags = [];
  const listeners = {};
  const choix = { hidden: true, addEventListener: (type, f) => { listeners[type] = f; } };
  const annonce = { dataset: { adClient: PUBLICITES.client }, statut: null, getAttribute: () => annonce.statut };
  const bloc = { remove: () => { retire = true; }, querySelector: (q) => q === '.adsbygoogle' ? annonce : choix };
  const window = { LFB_PLAY: play };
  const document = {
    referrer,
    querySelector: () => emplacement ? bloc : null,
    createElement: () => ({ addEventListener(type, f) { this[type] = f; } }),
    head: { appendChild: (tag) => tags.push(tag) },
  };
  const context = {
    window, document, location: { pathname: path, search, hostname }, URLSearchParams,
    localStorage: { getItem: () => stockage },
    MutationObserver: class { constructor(f) { observer = f; } observe() {} disconnect() {} },
  };
  vm.runInNewContext(code, context);
  return { window, tags, choix, listeners, annonce, observer, retire: () => retire };
}

test('préparation désactivée : aucun emplacement ni tag à charger sur les pages', () => {
  assert.equal(PUBLICITES.active, false);
  for (const path of ['/', '/mon-espace/', '/rencontres/swipe/', '/notre-couple/']) assert.equal(publicitePourPage(path), '');
});

test('sans emplacement, le navigateur n’initialise aucun service publicitaire', () => {
  const page = navigateur({ emplacement: false });
  assert.equal(page.tags.length, 0);
  assert.equal(page.window.adsbygoogle, undefined);
  assert.equal(page.window.googlefc, undefined);
});

test('même activé, le générateur limite les annonces au seul accueil public', () => {
  assert.match(publicitePourPage('/', { active: true }), /data-ad-slot="3712748671"/);
  assert.equal(publicitePourPage('/', { active: true, noindex: true }), '');
  for (const path of ['/mon-espace/', '/rencontres/', '/rencontres/swipe/', '/rencontres/confirmer/', '/notre-couple/', '/commande/merci/', '/confidences/']) {
    assert.equal(publicitePourPage(path, { active: true }), '', path);
  }
});

test('la version Play et les pages privées ne contactent jamais AdSense', () => {
  for (const options of [{ play: true }, { search: '?source=play' }, { stockage: '1' }, { referrer: 'android-app://com.lamiafemmeberbere.lfb' }, { path: '/mon-espace/' }, { path: '/en/notre-couple/' }, { hostname: 'localhost' }]) {
    const page = navigateur(options);
    assert.equal(page.tags.length, 0, JSON.stringify(options));
    assert.equal(page.window.adsbygoogle, undefined);
    assert.equal(page.retire(), true);
  }
});

test('une annonce vide ou en erreur retire aussi son conteneur', () => {
  for (const cause of ['unfilled', 'error']) {
    const page = navigateur();
    assert.equal(page.tags.length, 1);
    assert.match(page.tags[0].src, /client=ca-pub-5154974143473189$/);
    assert.equal(page.tags[0].crossOrigin, 'anonymous');
    if (cause === 'unfilled') { page.annonce.statut = cause; page.observer(); }
    else page.tags[0].error();
    assert.equal(page.retire(), true, cause);
  }
});

test('le lien de consentement attend l’API Google et utilise sa file officielle', () => {
  const page = navigateur();
  assert.equal(page.choix.hidden, true);
  page.window.googlefc.callbackQueue[0].CONSENT_API_READY();
  assert.equal(page.choix.hidden, true);
  let ouvert = false;
  page.window.googlefc.showRevocationMessage = () => { ouvert = true; };
  page.window.googlefc.callbackQueue[0].CONSENT_API_READY();
  assert.equal(page.choix.hidden, false);
  page.listeners.click();
  assert.equal(ouvert, false);
  page.window.googlefc.callbackQueue[1].CONSENT_API_READY();
  assert.equal(ouvert, true);
});
