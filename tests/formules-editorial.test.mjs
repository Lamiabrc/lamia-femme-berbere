import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMULES, FORMULES_COUPLE, unite, prixMensuel } from '../content/abonnements.mjs';
import { tableauFormules, faqFormules, FORMULES_TITRE, OPTIONS_FORMULES_VISIBLES } from '../build/formules.mjs';

test('réécriture des formules : contrat commercial et droits existants conservés', () => {
  assert.deepEqual(FORMULES.map(({ id, mois, matchs, discussionJours, speedDatings, coeursMois, retourSwipe, relancesRefus }) => ({ id, mois, matchs, discussionJours, speedDatings, coeursMois, retourSwipe, relancesRefus })), [
    { id: 'decouverte', mois: 0, matchs: 1, discussionJours: 14, speedDatings: 0, coeursMois: 0, retourSwipe: 1, relancesRefus: undefined },
    { id: 'passion', mois: 900, matchs: 3, discussionJours: 14, speedDatings: 1, coeursMois: 3, retourSwipe: 10, relancesRefus: 2 },
    { id: 'prestige', mois: 2900, matchs: 6, discussionJours: 14, speedDatings: 2, coeursMois: 10, retourSwipe: null, relancesRefus: 4 },
  ]);
  const prestige = FORMULES.find((f) => f.id === 'prestige');
  assert.equal(prixMensuel(prestige, 19), 2200); assert.equal(prixMensuel(prestige, 20), 2900);
  assert.deepEqual(FORMULES_COUPLE.map((f) => [f.id, f.mois]), [['couple', 990], ['couple_prestige', 1490]]);
  assert.equal(unite('mini').prix, 500); assert.equal(unite('photo_match').prix, 300);
  assert.deepEqual(FORMULES.filter((f) => f.accompagnementLamiaAuto === true).map((f) => f.id), ['passion', 'prestige']);
  assert.equal(FORMULES_COUPLE.some((f) => f.accompagnementLamiaAuto === true), false);
});

test('comparatif : bénéfices inclus, sans promotion du refus relancé ou de la photo horaire', () => {
  const table = tableauFormules();
  assert.match(table, /Photos incluses de tes matchs, avec leur accord/);
  assert.match(table, /sans nom ni coordonnées, avec ton accord/);
  assert.ok(!table.includes('Seconde chance')); assert.ok(!table.includes('la photo, pour 1 heure'));
  assert.match(FORMULES_TITRE, /Rencontre kabyle sérieuse/);
  assert.equal(FORMULES.filter((f) => f.vedette).map((f) => f.id).join(), 'passion');
  assert.ok(!JSON.stringify(FORMULES_COUPLE).includes('cadeau'));
});

test('options : trois coups de pouce visibles sans changer les options achetables', () => {
  assert.deepEqual(OPTIONS_FORMULES_VISIBLES, ['match_lamia', 'profil_avant', 'coaching_30']);
  assert.deepEqual(OPTIONS_FORMULES_VISIBLES.map((id) => unite(id).prix), [800, 500, 3900]);
  assert.ok(unite('mini')); assert.ok(unite('photo_match'));
  const faq = faqFormules();
  assert.match(faq, /Chaque nouveau profil est examiné par Lamia/);
  assert.match(faq, /contrôle spécifique de l’identité/);
  assert.match(faq, /39\s*€/); assert.match(faq, /89\s*€/);
});
