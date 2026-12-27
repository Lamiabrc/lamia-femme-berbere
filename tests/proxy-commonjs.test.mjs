import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

test('le proxy CommonJS se charge dans Node 24 natif, préserve les pages et ne transmet que les paramètres publics', () => {
  const resultat = JSON.parse(execFileSync(process.execPath, ['--input-type=commonjs', '-e', `
    const assert = require('node:assert/strict');
    const proxy = require('./proxy.js');
    const { shareRewriteUrl } = require('./lib/partage-routing.cjs');
    assert.equal(Number(process.versions.node.split('.')[0]), 24, 'Le runtime de livraison est Node 24.');
    assert.equal(typeof proxy, 'function');
    const origin = 'https://proxy-validation.example.invalid';
    let pages = 0, partages = 0;
    for (const path of ['/rencontres/', '/rencontres/swipe/', '/notre-couple/']) {
      const response = proxy(new Request(origin + path));
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('x-middleware-next'), '1');
      assert.equal(response.headers.get('x-middleware-rewrite'), null);
      pages++;
    }
    for (const [path, query, attendu] of [
      ['/rencontres/', '?profil=123&token=PRIVE&code=SECRET&email=secret@example.invalid', { profil: '123', route: '/rencontres/' }],
      ['/rencontres/swipe/', '?profil=9999999999&message=PRIVE&prenom=SECRET', { profil: '9999999999', route: '/rencontres/swipe/' }],
      ['/notre-couple/', '?onglet=mariage&code=SECRET&token=PRIVE&message=SECRET', { onglet: 'mariage', route: '/notre-couple/' }],
    ]) {
      const input = origin + path + query;
      const response = proxy(new Request(input));
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('x-middleware-next'), null);
      const target = new URL(response.headers.get('x-middleware-rewrite'));
      assert.equal(target.origin, origin);
      assert.equal(target.pathname, '/api/partage/');
      assert.deepEqual(Object.fromEntries(target.searchParams), attendu);
      assert.deepEqual([...target.searchParams.keys()].sort(), Object.keys(attendu).sort());
      assert.doesNotMatch(target.href, /PRIVE|SECRET|email|prenom|message|token|code/);
      assert.equal(target.href, shareRewriteUrl(input).href);
      partages++;
    }
    for (const path of [
      '/rencontres/?profil=0', '/rencontres/?profil=01', '/rencontres/?profil=123abc', '/rencontres/?profil=12345678901',
      '/rencontres/inconnu/?profil=123', '/notre-couple/?onglet=jeux', '/api/confidences/?profil=123',
    ]) {
      const response = proxy(new Request(origin + path));
      assert.equal(response.headers.get('x-middleware-next'), '1');
      assert.equal(response.headers.get('x-middleware-rewrite'), null);
    }
    console.log(JSON.stringify({ node: process.version, pages, partages }));
  `], { cwd: ROOT, encoding: 'utf8' }));
  assert.match(resultat.node, /^v24\./);
  assert.equal(resultat.pages, 3);
  assert.equal(resultat.partages, 3);
});

test('la configuration déploie le proxy JavaScript CommonJS sans changer les routes ni le type global', () => {
  const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const paquet = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(config.proxy.entrypoint, 'proxy.js');
  assert.deepEqual(config.proxy.matcher, ['/rencontres/', '/rencontres/swipe/', '/notre-couple/']);
  assert.equal(paquet.type, 'commonjs');
  assert.equal(existsSync(new URL('../proxy.ts', import.meta.url)), false);
});
