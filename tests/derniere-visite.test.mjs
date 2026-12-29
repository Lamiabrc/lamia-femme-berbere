import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const annonces = readFileSync(new URL('../lib/annonces.mjs', import.meta.url), 'utf8');
const comptes = readFileSync(new URL('../lib/comptes.mjs', import.meta.url), 'utf8');
const tableau = readFileSync(new URL('../public/tableau.js', import.meta.url), 'utf8');

test('la visite est notée au plus une fois par heure, à l\'ouverture de Mon espace et de Découvrir', () => {
  assert.match(annonces, /const noterVisite = \(\) => .*vu_at\.lt\./);
  assert.match(annonces, /annonce_mon_profil'\) \{\n    await noterVisite\(\);/);
  assert.match(annonces, /annonce_swipe_liste'\) \{\n    if \(!user\)[^\n]*\n    await noterVisite\(\);/);
});

test('Découvrir montre d\'abord les profils venus ces 14 derniers jours', () => {
  assert.match(annonces, /y\.c - x\.c \|\| y\.r - x\.r \|\| y\.m - x\.m/);
  assert.match(annonces, /vu_at=gte\./);
});

test('la console affiche la vraie dernière visite en jours', () => {
  assert.match(comptes, /vu_le: \[u\.last_sign_in_at, \.\.\.ann\.map\(\(a\) => a\.vu_at\)\]/);
  assert.match(tableau, /Vu·e \$\{esc\(ilYa\(c\.vu_le\)\)\}/);
});
