import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

// Lamia, 27 déc. 2026 : « Où en es-tu ? » à l'inscription, puis seulement après plus d'une semaine d'absence.
const espace = await readFile(new URL('../src/espace.js', import.meta.url), 'utf8');
const code = espace.slice(espace.indexOf('const SEMAINE_ABSENCE'), espace.indexOf('function choixOuverture('));
const c = vm.createContext({}); vm.runInContext(code + '\nglobalThis.doit = doitDemanderParcours;', c);
const JOUR = 24 * 3600 * 1000, maintenant = Date.parse('2026-12-27T12:00:00Z');
const stockage = (v = {}) => { const m = new Map(Object.entries(v)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, x) => m.set(k, x), m }; };
const session = (jours) => ({ user: { created_at: new Date(maintenant - jours * JOUR).toISOString() } });

test('compte tout neuf : la question est posée une fois, pas à la visite suivante', () => {
  const s = stockage();
  assert.equal(c.doit(session(0), maintenant, s), true);
  assert.equal(c.doit(session(0), maintenant + 3600e3, s), false);
});
test('compte ancien sur un nouvel appareil : pas de question', () => {
  assert.equal(c.doit(session(40), maintenant, stockage()), false);
});
test('retour après plus d’une semaine : la question revient, pas avant', () => {
  assert.equal(c.doit(session(40), maintenant, stockage({ 'lfb-derniere-visite': String(maintenant - 6 * JOUR) })), false);
  assert.equal(c.doit(session(40), maintenant, stockage({ 'lfb-derniere-visite': String(maintenant - 8 * JOUR) })), true);
});
