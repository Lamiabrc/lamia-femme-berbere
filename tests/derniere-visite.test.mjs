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
  assert.match(annonces, /y\.r - x\.r \|\| y\.m - x\.m/);
  assert.match(annonces, /vu_at=gte\./);
});

test('la console affiche la vraie dernière visite en jours', () => {
  assert.match(comptes, /vu_le: \[u\.last_sign_in_at, \.\.\.ann\.map\(\(a\) => a\.vu_at\)\]/);
  assert.match(tableau, /Vu·e \$\{esc\(ilYa\(c\.vu_le\)\)\}/);
});

test('un profil déjà en match en Découverte passe après les autres, avec un mot sur la carte et au cœur', () => {
  const swipe = readFileSync(new URL('../src/swipe.js', import.meta.url), 'utf8');
  assert.match(annonces, /deja_en_match: true/);
  assert.match(annonces, /y\.c - x\.c \|\| y\.l - x\.l \|\| y\.r - x\.r/);
  assert.match(swipe, /Déjà en match : sa réponse risque de tarder\./);
  assert.match(swipe, /profil\?\.deja_en_match \? '\. Cette personne est déjà en match/);
});

test('contact échangé : téléphone ou réseau social, et bouton fixe hors de la discussion', async () => {
  const { contactNormal } = await import('../content/matching-options.mjs');
  assert.equal(contactNormal('06 12 34 56 78'), '+33612345678');
  assert.equal(contactNormal('@lamia.kabyle', 'instagram'), 'Instagram : @lamia.kabyle');
  assert.equal(contactNormal('https://www.tiktok.com/@lamia', 'tiktok'), 'TikTok : https://www.tiktok.com/@lamia');
  assert.equal(contactNormal('pas un pseudo !', 'snapchat'), '');
  const espace = readFileSync(new URL('../src/espace.js', import.meta.url), 'utf8');
  assert.match(espace, /const barreContact = \(\) =>/);
  assert.match(espace, /if \(bloque && !window\.LFB_PLAY\) return void avisContactMasque\(false\);/);
});
