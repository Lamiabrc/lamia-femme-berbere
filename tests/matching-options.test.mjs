import test from 'node:test';
import assert from 'node:assert/strict';

test('27 déc. : situation administrative, nombre d’enfants, domaine et autres critères sont gardés', async () => {
  const { choixPropres, versOutil } = await import('../content/matching-options.mjs');
  const m = choixPropres({ enfants: 'Oui', nbEnfants: '2', situationAdministrative: 'Situation en cours', accepteSansPapiers: true, niveauEtudeDetail: 'Bac+5', domaineEtude: 'Informatique', autresCriteresRecherche: 'Veut vivre en France' });
  assert.equal(m.nbEnfants, 2); assert.equal(m.niveauEtudeDetail, 'Bac+5'); assert.equal(m.domaineEtude, 'Informatique');
  assert.equal(m.situationAdministrative, 'Situation en cours'); assert.equal(m.accepteSansPapiers, true); assert.equal(m.accepteSituationEnCours, false);
  const o = versOutil({ matching: m });
  assert.equal(o.situationAdministrative, 'Situation en cours'); assert.equal(o.accepteSansPapiers, true); assert.equal(o.autresCriteresRecherche, 'Veut vivre en France');
});
