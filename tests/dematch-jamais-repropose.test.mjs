import test from 'node:test';
import assert from 'node:assert/strict';
import { refsDematchees } from '../lib/blocages.mjs';

test('Les personnes dématchées, bloquées ou signalées ne reviennent jamais, dans les deux sens', async () => {
  const chemins = [];
  const read = async (p) => {
    chemins.push(p);
    if (p.startsWith('/rest/v1/discussions?')) return [{ a_ref: 196, b_ref: 108 }, { a_ref: 108, b_ref: 80 }, { a_ref: 108, b_ref: 5414 }];
    if (p.startsWith('/rest/v1/annonces?ref=eq.5414')) return [];
    if (p.startsWith('/rest/v1/profils_outil?ref=eq.5414')) return [{ user_id: 'u' }];
    if (p.startsWith('/rest/v1/annonces?user_id=eq.u')) return [{ ref: 141 }];
    if (p.startsWith('/rest/v1/profils_outil?user_id=eq.u')) return [{ ref: 5414 }];
    return [];
  };
  const r = await refsDematchees({ read }, [108]);
  assert.deepEqual([...r].sort((a, b) => a - b), [80, 141, 196, 5414]);
  assert.match(chemins[0], /dematch_at\.not\.is\.null/);
  assert.equal((await refsDematchees({ read }, [])).size, 0);
});
