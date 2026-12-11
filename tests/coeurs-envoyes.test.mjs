import test from 'node:test';
import assert from 'node:assert/strict';
import { etatCoeurEnvoye } from '../src/coeurs-envoyes.mjs';

test('un oui au cœur ne promet pas qu’une discussion est déjà ouverte', () => {
  const accepte = etatCoeurEnvoye({ statut: 'a_traiter', reponse: 'oui', reciproque: true });
  assert.equal(accepte.titre, 'Accepté');
  assert.match(accepte.detail, /en attente de mise en relation/);
  assert.match(etatCoeurEnvoye({ statut: 'en_reserve', reciproque: true }).detail, /disponibilité/);
});

test('le refus est présenté du point de vue de l’expéditeur même entre deux mises à jour', () => {
  for (const statut of ['a_traiter', 'en_reserve', 'pas_compatible']) {
    const r = etatCoeurEnvoye({ statut, reponse: 'non', reciproque: true });
    assert.equal(r.titre, 'Refusé');
    assert.doesNotMatch(r.detail, /Tu as/);
  }
});

test('annulation, indisponibilité et fin de match restent des états distincts', () => {
  assert.equal(etatCoeurEnvoye({ statut: 'pas_compatible', fin: 'moi' }).titre, 'Annulé');
  assert.equal(etatCoeurEnvoye({ statut: 'pas_compatible', fin: 'indispo' }).titre, 'Sans suite');
  assert.equal(etatCoeurEnvoye({ statut: 'dematche', reponse: 'oui' }).titre, 'Match terminé');
  assert.equal(etatCoeurEnvoye({ statut: 'mis_en_relation', etat_affiche: { code: 'termine', libelle: 'Discussion terminée' } }).titre, 'Match terminé');
});

test('une relation sans discussion confirmée garde un libellé prudent', () => {
  const r = etatCoeurEnvoye({ statut: 'mis_en_relation', etat_affiche: { code: 'a_ouvrir', libelle: 'Mise en relation enregistrée · discussion non ouverte' } });
  assert.equal(r.titre, 'Mise en relation');
  assert.match(r.detail, /non ouverte/);
  assert.match(etatCoeurEnvoye({ statut: 'a_traiter', sans_compte: true }).detail, /pas encore de compte/);
});
