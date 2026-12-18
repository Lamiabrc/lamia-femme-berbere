import test from 'node:test';
import assert from 'node:assert/strict';
import { lib, paysDisponibles, paysSwipe } from '../content/matching-options.mjs';
test('un pays par libellé et sélection France conservée',()=>{
  const profils=['Algérie','algerie',' DZ ',' FR ','france','France','FRA',''].map(pays=>({pays}));
  const pays=paysDisponibles(profils,'Algérie');
  assert.equal(pays.map(lib).filter(p=>p==='Algérie').length,1);
  assert.equal(profils.filter(p=>paysSwipe(p.pays)==='France').length,4);
  assert.equal(profils.filter(p=>paysSwipe(p.pays)===paysSwipe('Algérie')).length,3);
  assert.ok(paysDisponibles([], 'France').includes('France'));
  assert.ok(!pays.includes(''));
});
