import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 27 déc. 2026 : places toutes prises → les autres discussions sans échange passent en au revoir ; les engagées ne bougent jamais.
const src = readFileSync(new URL('../lib/annonces.mjs', import.meta.url), 'utf8');
test('places prises : seules les discussions silencieuses passent en au revoir', () => {
  const f = src.slice(src.indexOf('const fermerSilencieuses'), src.indexOf('const libererMatch'));
  assert.match(f, /engagee_at=is\.null&dematch_at=is\.null&close_raison=is\.null/);
  assert.match(f, /HEURES_AU_REVOIR/);
  assert.ok(src.includes("await fermerSilencieuses(d, r === d.a_ref ? d.a_user : d.b_user)"));
});
