import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import {
  actionClavierSwipe, bornerHistoriqueSwipe, lireHistoriqueSwipe,
  ecrireHistoriqueSwipe, creerLecteurSessionSwipe,
} from '../public/swipe-parcours.mjs';

const source = (await readFile(new URL('../src/swipe.js', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const entre = (debut, fin) => {
  const i = source.indexOf(debut), j = source.indexOf(fin, i + debut.length);
  assert.ok(i >= 0 && j > i, `Fonctions swipe introuvables : ${debut}`);
  return source.slice(i, j);
};
const stockage = () => {
  const donnees = new Map();
  return { getItem: (k) => donnees.get(k) ?? null, setItem: (k, v) => donnees.set(k, v) };
};
const choix = (ref, reponse = 'oui') => ({ profil: { ref, age: 30 }, choix: reponse });
const session = (jeton = 'courant', id = 'compte-a', expires_at = Math.floor(Date.now() / 1000) + 3600) => ({ access_token: jeton, user: { id }, expires_at });
const resultatSession = (s) => ({ data: { session: s }, error: null });
const erreur = (code) => Object.assign(new Error(code), { code });
const differer = () => {
  let resolve, reject;
  const promise = new Promise((ok, non) => { resolve = ok; reject = non; });
  return { promise, resolve, reject };
};

test('raccourcis : aucune action dans une saisie, un contrôle, un filtre ou une fenêtre', () => {
  const libre = { closest: () => null }, controle = { closest: () => ({}) };
  const racine = { activeElement: libre, querySelector: () => null };
  for (const [key, action] of [['ArrowRight', 'oui'], ['ArrowLeft', 'non'], ['Backspace', 'annuler']]) {
    assert.equal(actionClavierSwipe({ key, target: libre }, racine), action);
    assert.equal(actionClavierSwipe({ key, target: controle }, racine), null);
    assert.equal(actionClavierSwipe({ key, target: libre }, { ...racine, activeElement: controle }), null);
    assert.equal(actionClavierSwipe({ key, target: { isContentEditable: true } }, racine), null);
    for (const bloquant of ['.swipe-fenetre', 'dialog[open]', '[data-filtres]:not([hidden])']) {
      assert.equal(actionClavierSwipe({ key, target: libre }, { ...racine, querySelector: (s) => s.includes(bloquant) ? {} : null }), null);
    }
  }
  for (const drapeau of ['defaultPrevented', 'isComposing', 'repeat', 'altKey', 'ctrlKey', 'metaKey', 'shiftKey']) {
    assert.equal(actionClavierSwipe({ key: 'ArrowRight', target: libre, [drapeau]: true }, racine), null);
  }
  assert.equal(actionClavierSwipe({ key: 'Enter', target: libre }, racine), null);
});

test('le véritable écouteur clavier ne bloque le navigateur que pour un raccourci accepté', () => {
  const appels = [], racine = { activeElement: null, querySelector: () => null };
  let ecouter;
  const contexte = vm.createContext({
    utilisateurCourant: 'compte-fictif',
    addEventListener: (nom, fn) => { assert.equal(nom, 'keydown'); ecouter = fn; },
    actionClavierSwipe: (e) => actionClavierSwipe(e, racine),
    choisir: (action) => appels.push(action), annulerDernier: () => appels.push('annuler'),
  });
  vm.runInContext(entre("addEventListener('keydown',", '\n\n(async () => {'), contexte);
  let bloques = 0;
  const evenement = (key, target) => ({ key, target, preventDefault: () => { bloques += 1; } });
  ecouter(evenement('ArrowRight', { closest: () => ({}) }));
  ecouter(evenement('Backspace', { closest: () => ({}) }));
  assert.deepEqual(appels, []); assert.equal(bloques, 0);
  ecouter(evenement('ArrowLeft')); ecouter(evenement('Backspace'));
  assert.deepEqual(appels, ['non', 'annuler']); assert.equal(bloques, 2);
  contexte.utilisateurCourant = null;
  ecouter(evenement('ArrowRight')); ecouter(evenement('Backspace'));
  assert.deepEqual(appels, ['non', 'annuler']); assert.equal(bloques, 2);
});

test('historique : comptes isolés, limites appliquées à la restauration, ancien cache partagé ignoré', () => {
  const s = stockage(), h = Array.from({ length: 60 }, (_, i) => choix(i + 1));
  s.setItem('lfb-swipe-historique', JSON.stringify(h));
  assert.deepEqual(lireHistoriqueSwipe(s, 'compte-a', 1), []);
  ecrireHistoriqueSwipe(s, 'compte-a', h, 0);
  assert.equal(lireHistoriqueSwipe(s, 'compte-a', 0).length, 50);
  assert.deepEqual(lireHistoriqueSwipe(s, 'compte-a', 1).map((d) => d.profil.ref), [60]);
  assert.equal(lireHistoriqueSwipe(s, 'compte-a', 10).length, 10);
  assert.deepEqual(lireHistoriqueSwipe(s, 'compte-b', 0), []);
  ecrireHistoriqueSwipe(s, 'compte-b', [choix(100, 'non')], 1);
  assert.equal(lireHistoriqueSwipe(s, 'compte-a', 0).length, 50);
  assert.deepEqual(lireHistoriqueSwipe(s, null, 0), []);
  assert.deepEqual(bornerHistoriqueSwipe([null, {}, choix(0), choix('texte'), choix(1, 'autre'), choix(2)], 1), [choix(2)]);
  s.setItem('lfb-swipe-historique:compte-a', '{invalide');
  assert.deepEqual(lireHistoriqueSwipe(s, 'compte-a', 1), []);
});

test('la restauration utilisée par la page borne puis conserve le cache du compte actif', () => {
  const s = stockage(), bouton = {};
  ecrireHistoriqueSwipe(s, 'compte-a', [choix(1), choix(2), choix(3)], 0);
  const contexte = vm.createContext({
    localStorage: s, utilisateurCourant: 'compte-a', retourMax: 1, occupe: false,
    document: { querySelector: () => bouton }, bornerHistoriqueSwipe, lireHistoriqueSwipe, ecrireHistoriqueSwipe,
  });
  vm.runInContext(entre('let historique = [];', '// Le centre du premier élément'), contexte);
  vm.runInContext('restaurerDernier()', contexte);
  assert.equal(vm.runInContext('historique.length', contexte), 1);
  assert.equal(vm.runInContext('historique[0].profil.ref', contexte), 3);
  assert.equal(lireHistoriqueSwipe(s, 'compte-a', 0).length, 1);
  assert.equal(bouton.disabled, false);
  Object.defineProperty(contexte, 'localStorage', { get() { throw new Error('stockage interdit'); } });
  vm.runInContext('restaurerDernier(); noterSwipe({ profil: { ref: 4 }, choix: "non" })', contexte);
  assert.equal(vm.runInContext('historique[0].profil.ref', contexte), 4);
});

test('session : le jeton est relu à chaque appel et renouvelé avant expiration', async () => {
  let courant = session('premier'), lectures = 0, renouvellements = 0;
  const lire = creerLecteurSessionSwipe({
    getSession: async () => { lectures += 1; return resultatSession(courant); },
    refreshSession: async () => { renouvellements += 1; return resultatSession(session('renouvele')); },
  }, { compte: () => 'compte-a', maintenant: () => 0 });
  assert.equal((await lire()).access_token, 'premier');
  courant = session('second'); assert.equal((await lire()).access_token, 'second');
  courant = session('expire-bientot', 'compte-a', 20);
  assert.equal((await lire()).access_token, 'renouvele');
  assert.equal(lectures, 3); assert.equal(renouvellements, 1);
});

test('session : deux demandes simultanées partagent un renouvellement, jamais le vieux jeton', async () => {
  const attente = differer(); let renouvellements = 0;
  const lire = creerLecteurSessionSwipe({
    getSession: async () => resultatSession(session('expire', 'compte-a', -1)),
    refreshSession: () => { renouvellements += 1; return attente.promise; },
  }, { maintenant: () => 0 });
  const a = lire(), b = lire(); assert.equal(a, b);
  await Promise.resolve(); assert.equal(renouvellements, 1);
  attente.resolve(resultatSession(session('neuf')));
  assert.equal((await a).access_token, 'neuf'); assert.equal((await b).access_token, 'neuf');
});

test('session : déconnexion, compte changé, renouvellement refusé et panne sont distingués', async () => {
  const cas = [
    [{ getSession: async () => resultatSession(null) }, 'login_required'],
    [{ getSession: async () => resultatSession(session('autre', 'compte-b')) }, 'session_changee'],
    [{ getSession: async () => resultatSession(session('vieux', 'compte-a', -1)), refreshSession: async () => resultatSession(session('autre', 'compte-b')) }, 'session_changee'],
    [{ getSession: async () => resultatSession(session('vieux', 'compte-a', -1)), refreshSession: async () => ({ error: { status: 400 } }) }, 'login_required'],
    [{ getSession: async () => ({ error: { status: 503 } }) }, 'session_indisponible'],
    [{ getSession: async () => { throw new Error('hors ligne'); } }, 'session_indisponible'],
  ];
  for (const [auth, code] of cas) {
    await assert.rejects(creerLecteurSessionSwipe(auth, { compte: () => 'compte-a', maintenant: () => 0 })(), (e) => e.code === code);
  }
});

test('les appels API réels utilisent la session courante et affichent une reconnexion explicite', async () => {
  let courant = session('premier'), erreurServeur = false;
  const appels = [], fenetres = [];
  const contexte = vm.createContext({
    utilisateurCourant: 'compte-a', creerLecteurSessionSwipe,
    supabase: { auth: { getSession: async () => resultatSession(courant) } },
    apiConfidences: async (body, jeton) => { appels.push(jeton); if (erreurServeur) throw erreur('login_required'); return { ok: true }; },
    fenetre: (html) => fenetres.push(html), location: { pathname: '/swipe/', search: '?profil=1' },
  });
  vm.runInContext(entre('const lireSession =', "// L'espace célibataire"), contexte);
  await vm.runInContext("api({ action: 'annonce_swipe' })", contexte);
  courant = session('second'); await vm.runInContext("api({ action: 'annonce_swipe_annuler' })", contexte);
  assert.deepEqual(appels, ['premier', 'second']);
  courant = null;
  await assert.rejects(vm.runInContext("api({ action: 'annonce_swipe' })", contexte), (e) => e.code === 'login_required');
  assert.equal(appels.length, 2); assert.equal(fenetres.length, 1);
  assert.match(fenetres[0], /Ta connexion a expiré/); assert.match(fenetres[0], /Me reconnecter/);
  courant = session('valide'); erreurServeur = true;
  await assert.rejects(vm.runInContext("api({ action: 'annonce_swipe' })", contexte), (e) => e.code === 'login_required');
  assert.equal(fenetres.length, 2);
});

function pageAnnulation(api) {
  const bouton = {}, notifications = [], animations = [];
  const contexte = vm.createContext({
    historique: [choix(1)], tous: [{ ref: 2 }], profils: [{ ref: 2 }], coeurs: 3, occupe: false,
    api, garderDernier: () => notifications.push('cache'), afficher: () => notifications.push('afficher'),
    majAnnuler: () => { bouton.disabled = contexte.occupe || !contexte.historique.length; },
    vibrer: () => {}, toast: (t) => notifications.push(t), signalerSession: () => false,
    zone: { lastElementChild: { classList: { add: (c) => animations.push(c) } } },
  });
  vm.runInContext(entre('async function annulerDernier()', 'let historique = [];'), contexte);
  const etat = () => JSON.parse(JSON.stringify({ historique: contexte.historique, tous: contexte.tous, profils: contexte.profils, coeurs: contexte.coeurs }));
  return { contexte, bouton, notifications, animations, etat, annuler: () => contexte.annulerDernier() };
}

test('annulation : aucun retrait ni retour de carte avant confirmation ; doubles clics bloqués', async () => {
  const attente = differer(); let appels = 0;
  const page = pageAnnulation(() => { appels += 1; return attente.promise; });
  const avant = page.etat(), demande = page.annuler();
  assert.equal(page.bouton.disabled, true); assert.deepEqual(page.etat(), avant);
  await page.annuler(); assert.equal(appels, 1); assert.deepEqual(page.etat(), avant);
  attente.resolve({ ok: true }); await demande;
  assert.equal(page.contexte.occupe, false); assert.equal(page.bouton.disabled, true);
  assert.deepEqual(page.etat(), { historique: [], tous: [choix(1).profil, { ref: 2 }], profils: [choix(1).profil, { ref: 2 }], coeurs: 2 });
  assert.deepEqual(page.notifications, ['cache', 'afficher']); assert.deepEqual(page.animations, ['is-retour']);
});

test('annulation : refus serveur, panne ou réponse incomplète préservent tout le dernier choix', async () => {
  for (const reponse of [() => Promise.reject(erreur('retour_limite')), () => Promise.reject(erreur('swipe_non_annulable')), () => Promise.reject(new Error('hors ligne')), () => Promise.resolve({})]) {
    const page = pageAnnulation(reponse), avant = page.etat();
    await page.annuler();
    assert.deepEqual(page.etat(), avant); assert.equal(page.contexte.occupe, false); assert.equal(page.bouton.disabled, false);
    assert.equal(page.animations.length, 0); assert.equal(page.notifications.length, 1);
    assert.match(page.notifications[0], /Passion|déjà été traité|annulation n’a pas été confirmée/);
  }
});
