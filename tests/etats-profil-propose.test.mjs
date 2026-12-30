import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('../public/profils-lamia-admin.js', import.meta.url), 'utf8');
const { etatsProfil } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

test('un profil déjà en match et déjà proposé l’affiche en clair', () => {
  const h = etatsProfil({ enMatch: 1, placesPleines: true, proposition: { le: '2026-12-28T10:00:00Z', reponse: null }, enAttente: 2 });
  assert.match(h, /Déjà en match · plus de place/);
  assert.match(h, /Déjà proposé le 28 déc\. · sans réponse/);
  assert.match(h, /2 propositions en attente/);
});

test('un profil libre et jamais proposé n’a aucun badge', () => {
  assert.equal(etatsProfil({ enMatch: 0 }), '');
});
