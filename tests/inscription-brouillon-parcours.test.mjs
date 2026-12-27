import test from 'node:test';
import assert from 'node:assert/strict';
import { valeursBrouillon, restaurerValeursBrouillon, perime, brouillonLocal } from '../src/inscription-courte.mjs';

const champ = (name, value = '', type = 'text', checked = false, reste = false) => ({
  name, value, type, checked, closest: () => reste ? {} : null,
});

test('le brouillon garde les réponses utiles, jamais les coordonnées de compte ou les accords', () => {
  const form = { elements: [
    champ('prenom', 'Pseudo libre'), champ('age', '32', 'number'), champ('genre', 'femme', 'radio', true),
    champ('genre', 'homme', 'radio'), champ('recherche', 'Une relation sérieuse.'),
    champ('email', 'adresse@example.test', 'email'), champ('inscription_password', 'mot-de-passe', 'password'),
    ...['majeur', 'publication', 'identite_ok', 'anonyme_ok', 'photo_partage'].map(n => champ(n, 'on', 'checkbox', true)),
    champ('interet_ref', '42', 'hidden'), champ('zz_site', 'robot'), champ('photo', 'photo.jpg', 'file'),
    champ('religion', 'Une réponse reportée', 'text', false, true),
  ] };
  assert.deepEqual(valeursBrouillon(form), {
    prenom: 'Pseudo libre', age: '32', genre: 'femme', recherche: 'Une relation sérieuse.',
  });
});

test('la reprise d’un ancien brouillon ne rétablit aucun accord ni mot de passe', () => {
  const form = { elements: [
    champ('prenom'), champ('genre', 'femme', 'radio'), champ('genre', 'homme', 'radio'),
    champ('email', 'compte-connecte@example.test', 'email'), champ('inscription_password', 'à effacer', 'password'),
    ...['majeur', 'publication', 'identite_ok', 'anonyme_ok', 'photo_partage'].map(n => champ(n, 'on', 'checkbox', true)),
  ] };
  restaurerValeursBrouillon(form, {
    prenom: 'Mon pseudo', genre: 'homme', email: 'ancienne@example.test', inscription_password: 'ancien secret',
    majeur: true, publication: true, identite_ok: true, anonyme_ok: true, photo_partage: true,
  });
  assert.equal(form.elements[0].value, 'Mon pseudo');
  assert.equal(form.elements[1].checked, false);
  assert.equal(form.elements[2].checked, true);
  assert.equal(form.elements[3].value, 'compte-connecte@example.test');
  assert.equal(form.elements[4].value, '');
  assert.ok(form.elements.slice(5).every(c => c.checked === false));
});

test('le brouillon expire dès sept jours sans prolongation au simple contrôle', () => {
  const savedAt = Date.parse('2026-12-01T10:00:00Z'), semaine = 7 * 86400e3;
  const brouillon = { savedAt, etape: 2, valeurs: { prenom: 'Pseudo' } };
  assert.equal(perime(brouillon, savedAt + semaine - 1), false);
  assert.equal(perime(brouillon, savedAt + semaine), true);
  assert.equal(perime(brouillon, savedAt + semaine + 1), true);
  assert.equal(brouillon.savedAt, savedAt);
  for (const valeur of [null, {}, { savedAt: '2026-12-01' }, { savedAt: NaN }]) assert.equal(perime(valeur), true);
});

function stockageControle(t) {
  const precedent = globalThis.indexedDB, valeurs = new Map(), transactions = [];
  let ferme = 0;
  globalThis.indexedDB = { open() {
    const ouverture = { result: {
      transaction(_store, mode) {
        const transaction = { mode, objectStore() { return {
          put(valeur, cle) { transaction.action = () => valeurs.set(cle, valeur); return transaction.requete = {}; },
          get(cle) { transaction.valeur = () => valeurs.get(cle); return transaction.requete = {}; },
          delete(cle) { transaction.action = () => valeurs.delete(cle); return transaction.requete = {}; },
        }; } };
        transactions.push(transaction); return transaction;
      }, close() { ferme++; },
    } };
    queueMicrotask(() => ouverture.onsuccess()); return ouverture;
  } };
  t.after(() => { if (precedent === undefined) delete globalThis.indexedDB; else globalThis.indexedDB = precedent; });
  return { valeurs, transactions, ferme: () => ferme, async demarrer() { await new Promise(setImmediate); return transactions.at(-1); },
    resultat(transaction) { transaction.requete.result = transaction.valeur?.(); transaction.requete.onsuccess(); },
    valider(transaction) { transaction.action?.(); transaction.oncomplete(); },
  };
}

test('une écriture n’est confirmée qu’après validation de la transaction IndexedDB', async t => {
  const s = stockageControle(t), brouillon = { savedAt: Date.now(), etape: 2, valeurs: { prenom: 'Pseudo' }, medias: [] };
  let confirme = false;
  const ecriture = brouillonLocal('invite', brouillon).then(() => { confirme = true; });
  const transaction = await s.demarrer();
  s.resultat(transaction); await Promise.resolve();
  assert.equal(confirme, false); assert.equal(s.valeurs.size, 0);
  s.valider(transaction); await ecriture;
  assert.equal(confirme, true); assert.deepEqual(s.valeurs.get('invite'), brouillon); assert.equal(s.ferme(), 1);

  const lecture = brouillonLocal('invite'), lire = await s.demarrer();
  s.resultat(lire); s.valider(lire);
  assert.deepEqual(await lecture, brouillon);

  const suppression = brouillonLocal('invite', null), retirer = await s.demarrer();
  s.resultat(retirer); assert.equal(s.valeurs.has('invite'), true);
  s.valider(retirer); await suppression;
  assert.equal(s.valeurs.has('invite'), false); assert.equal(s.ferme(), 3);
});

test('un refus de stockage rejette la sauvegarde et conserve la dernière version validée', async t => {
  const s = stockageControle(t), precedent = { savedAt: 12, valeurs: { prenom: 'Version gardée' } };
  s.valeurs.set('invite', precedent);
  const ecriture = brouillonLocal('invite', { savedAt: 13, valeurs: { prenom: 'Pas enregistrée' } });
  const rejet = assert.rejects(ecriture, /QuotaExceededError/), transaction = await s.demarrer();
  s.resultat(transaction); transaction.error = new Error('QuotaExceededError'); transaction.onabort();
  await rejet;
  assert.deepEqual(s.valeurs.get('invite'), precedent); assert.equal(s.ferme(), 1);
});
