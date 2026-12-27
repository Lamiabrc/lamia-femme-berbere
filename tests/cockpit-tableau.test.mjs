import test from 'node:test';
import assert from 'node:assert/strict';
import { creerActualisationChiffres, INTERVALLE_CHIFFRES } from '../public/cockpit-tableau.mjs';

const DATE = '2026-12-26T19:00:00.000Z';
const attente = () => {
  let resolve, reject;
  const promesse = new Promise((oui, non) => { resolve = oui; reject = non; });
  return { promesse, resolve, reject };
};
const resultat = (n, date = DATE) => ({ stats: { n }, calcule_at: date });
function fixture(lire) {
  let session = 'session-A', maintenant = Date.parse(DATE), appels = 0;
  const affichages = [], statuts = [], effacements = [];
  const controleur = creerActualisationChiffres({
    session: () => session,
    lire: (autorisation) => { appels++; return lire(autorisation, appels); },
    afficher: (s) => affichages.push(s),
    informer: (s) => statuts.push(s),
    effacer: () => effacements.push(true),
    maintenant: () => maintenant,
  });
  return { controleur, affichages, statuts, effacements, appels: () => appels, session: (s) => { session = s; }, heure: (t) => { maintenant = t; } };
}

test('bouton, retour et minuterie simultanés partagent une seule lecture et un seul rendu', async () => {
  const lecture = attente();
  const f = fixture(() => lecture.promesse);
  const premier = f.controleur.actualiser({ forcer: true });
  const second = f.controleur.actualiser({ forcer: true });
  const troisieme = f.controleur.actualiser();
  assert.equal(premier, second);
  assert.equal(second, troisieme);
  await Promise.resolve();
  assert.equal(f.appels(), 1);
  lecture.resolve(resultat(662));
  assert.equal(await premier, true);
  assert.deepEqual(f.affichages, [{ n: 662 }]);
  assert.equal(f.statuts.filter(s => s.etat === 'pret').length, 1);
});

test('la minuterie relit cinq minutes après le vrai calcul, même si sa première lecture était déjà en cache', async () => {
  const f = fixture((_, n) => resultat(n, n === 1 ? DATE : '2026-12-26T19:05:01.000Z'));
  f.heure(Date.parse(DATE) + 4 * 60e3);
  await f.controleur.actualiser();
  f.heure(Date.parse(DATE) + INTERVALLE_CHIFFRES - 1);
  await f.controleur.actualiser();
  assert.equal(f.appels(), 1);
  f.heure(Date.parse(DATE) + INTERVALLE_CHIFFRES + 1000);
  await f.controleur.actualiser();
  assert.equal(f.appels(), 2);
  assert.deepEqual(f.affichages, [{ n: 1 }, { n: 2 }]);
});

test('une actualisation volontaire relit mais conserve la date réelle renvoyée par le cache serveur', async () => {
  const f = fixture(() => resultat(662));
  await f.controleur.actualiser();
  f.heure(Date.parse(DATE) + 2 * 60e3);
  await f.controleur.actualiser({ forcer: true });
  assert.equal(f.appels(), 2);
  assert.deepEqual(f.statuts.filter(s => s.etat === 'pret').map(s => s.calculeAt), [DATE, DATE]);
});

test('une réponse de la session précédente ne repeint pas les chiffres du compte suivant', async () => {
  const a = attente(), b = attente();
  const sessions = [];
  const f = fixture((s) => { sessions.push(s); return s === 'session-A' ? a.promesse : b.promesse; });
  const premier = f.controleur.actualiser();
  await Promise.resolve();
  f.session('session-B');
  const second = f.controleur.actualiser();
  await Promise.resolve();
  a.resolve(resultat(111));
  assert.equal(await premier, false);
  assert.deepEqual(f.affichages, []);
  assert.equal(f.controleur.actualiser({ forcer: true }), second);
  b.resolve(resultat(222));
  assert.equal(await second, true);
  assert.deepEqual(sessions, ['session-A', 'session-B']);
  assert.deepEqual(f.affichages, [{ n: 222 }]);
});

test('déconnexion et réinitialisation empêchent une requête tardive de réafficher les chiffres', async () => {
  const lecture = attente();
  const f = fixture(() => lecture.promesse);
  const p = f.controleur.actualiser();
  await Promise.resolve();
  f.session(null);
  f.controleur.reinitialiser();
  lecture.resolve(resultat(662));
  assert.equal(await p, false);
  assert.deepEqual(f.affichages, []);
  assert.deepEqual(f.statuts.at(-1), { etat: 'vide', calculeAt: null });
  assert.equal(await f.controleur.actualiser(), false);
  assert.equal(f.appels(), 1);
});

test('un échec garde les derniers chiffres datés et une nouvelle tentative peut réussir', async () => {
  const f = fixture((_, n) => { if (n === 2) throw new Error('reseau'); return resultat(n, n === 3 ? '2026-12-26T19:02:00.000Z' : DATE); });
  await f.controleur.actualiser();
  f.heure(Date.parse(DATE) + 60e3);
  assert.equal(await f.controleur.actualiser({ forcer: true }), false);
  assert.deepEqual(f.affichages, [{ n: 1 }]);
  assert.deepEqual(f.statuts.at(-1), { etat: 'erreur', calculeAt: DATE });
  f.heure(Date.parse(DATE) + 2 * 60e3);
  assert.equal(await f.controleur.actualiser({ forcer: true }), true);
  assert.deepEqual(f.affichages, [{ n: 1 }, { n: 3 }]);
  assert.deepEqual(f.statuts.at(-1), { etat: 'pret', calculeAt: '2026-12-26T19:02:00.000Z' });
});

test('réponse sans date réelle ou sans chiffres : aucun rendu et aucun succès', async () => {
  for (const reponse of [{ stats: { n: 662 } }, { stats: { n: 662 }, calcule_at: 'inconnue' }, { stats: null, calcule_at: DATE }]) {
    const f = fixture(() => reponse);
    assert.equal(await f.controleur.actualiser(), false);
    assert.deepEqual(f.affichages, []);
    assert.deepEqual(f.statuts.at(-1), { etat: 'erreur', calculeAt: null });
  }
});
