import test from 'node:test';
import assert from 'node:assert/strict';
import { profilACompleter } from '../lib/discussions.mjs';

test('Profil court : il manque les infos de matching ; profil complet ou fiche du live : rien', async () => {
  const court = async () => [{ matching: { inscriptionVersion: 1, zoneGeo: 'France' }, age_min: 25, age_max: 35, profil: 'Moi', recherche: '' }];
  assert.deepEqual(await profilACompleter(court, 'u'), ['ta religion', 'tes études', 'ta situation', 'ce que tu cherches', 'ton origine']);
  const complet = async () => [{ matching: { religion: 'Islam', niveauEtudeCategorie: 'Bac+3', situation: 'Jamais marie(e)', zoneGeo: 'France' }, age_min: 25, age_max: 35, profil: 'Moi', recherche: 'Toi' }];
  assert.deepEqual(await profilACompleter(complet, 'u'), []);
  assert.deepEqual(await profilACompleter(async () => [{ fiche_ref: 5100, matching: {} }], 'u'), []);
  assert.deepEqual(await profilACompleter(async () => { throw new Error('panne'); }, 'u'), []);
});

test('matchs de Lamia (29 déc. 2026) : demande refusée tant que le profil issu de l’inscription courte est incomplet', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../lib/accompagnement-lamia.mjs', import.meta.url), 'utf8');
  assert.match(src, /error: 'profil_a_completer'/);
  assert.match(src, /a\.matching\?\.inscriptionVersion && \(await profilACompleter\(read, a\.user_id\)/);
});
