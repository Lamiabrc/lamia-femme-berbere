import test from 'node:test';
import assert from 'node:assert/strict';
import { vitrinePrivileges, bandeauPrivileges, PRIVILEGES } from '../src/privileges.mjs';

test('Découverte voit tous les privilèges à débloquer, en doré avec étoiles', () => {
  const h = vitrinePrivileges('decouverte');
  assert.match(h, new RegExp(`Tu rates <strong>${PRIVILEGES.length} privilèges`));
  assert.match(h, /href="\/abonnement\/\?formule=passion"/);
  assert.match(h, /★★/);
});
test('Passion voit ses privilèges inclus et ceux de Prestige à débloquer', () => {
  const h = vitrinePrivileges('passion');
  assert.match(h, /is-inclus/); assert.match(h, /href="\/abonnement\/\?formule=prestige"/);
  assert.doesNotMatch(h, /formule=passion/);
});
test('Prestige a tout ; rien dans l’appli Play ; pas de lien de paiement depuis l’Algérie', () => {
  assert.match(vitrinePrivileges('prestige'), /tous les privilèges/);
  assert.equal(vitrinePrivileges('decouverte', { play: true }), '');
  assert.equal(bandeauPrivileges('decouverte', { play: true }), '');
  assert.doesNotMatch(vitrinePrivileges('decouverte', { algerie: true }), /href=/);
  assert.equal(bandeauPrivileges('prestige'), '');
});

test('essai Passion : bouton doré, fenêtre claire, une fois par personne côté serveur', async () => {
  const { boutonEssai } = await import('../src/privileges.mjs');
  assert.match(boutonEssai(), /btn-privilege[^>]*data-essai-passion/);
  const { readFileSync } = await import('node:fs');
  const abo = readFileSync(new URL('../lib/abonnements.mjs', import.meta.url), 'utf8');
  assert.match(abo, /trial_period_days: ESSAI_JOURS/);
  assert.match(abo, /essai_deja_utilise/);
  assert.match(abo, /customer\.subscription\.trial_will_end/);
  const priv = readFileSync(new URL('../src/privileges.mjs', import.meta.url), 'utf8');
  assert.match(priv, /0 € aujourd’hui/);
});
