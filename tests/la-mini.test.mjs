import test from 'node:test';
import assert from 'node:assert/strict';
import { UNITES } from '../content/abonnements.mjs';

test('La Mini : 2,99 €, 7 jours, en vente', () => {
  const m = UNITES.find((u) => u.id === 'mini');
  assert.equal(m.prix, 299); assert.equal(m.jours, 7); assert.equal(m.horsVente, false);
  assert.match(m.texte, /coup de cœur/);
});
