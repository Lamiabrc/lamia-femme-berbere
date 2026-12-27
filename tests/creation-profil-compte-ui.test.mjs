import test from 'node:test';
import assert from 'node:assert/strict';
import { etatCompteCreation, creerCreationProfilCompte, comparerIdentitePreparee } from '../public/creation-profil-compte.mjs';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const DATE = new Date('2026-12-26T12:00:00Z');
const compte = (id = A, autres = {}) => ({
  id, prenom: 'Prénom de secours',
  profil: { real_first_name: 'Prénom confirmé', display_name: 'Pseudo du compte', gender: 'femme', birth_date: '1990-01-01' },
  annonces: [], fiches: [], ...autres,
});
const profil = () => {
  const c = etatCompteCreation(compte());
  return { genre: c.genre, age: String(c.age), pays: 'France', ville: 'Ville de test', profil: 'Présentation confirmée par la personne.', recherche: 'Recherche confirmée par la personne.', matching: { religion: 'Islam', loisirs: ['Lecture'] } };
};
const sansIdentite = ({ genre, age, ...contenu }) => contenu;
const differe = () => {
  let resolve, reject;
  const promesse = new Promise((oui, non) => { resolve = oui; reject = non; });
  return { promesse, resolve, reject };
};
function fixture({ lister, creer, sessionInitiale = 'admin-A' } = {}) {
  let session = sessionInitiale;
  const lectures = [], creations = [], notifications = [];
  const outil = creerCreationProfilCompte({
    session: () => session,
    lister: options => { lectures.push(structuredClone(options)); return lister ? lister(options) : [compte(), compte(B)]; },
    creer: body => { creations.push(structuredClone(body)); return creer ? creer(body) : { ok: true, ref: 321 }; },
    notifier: etat => notifications.push(etat),
  });
  return { outil, lectures, creations, notifications, session: valeur => { session = valeur; } };
}

test('identité du compte : prénom confirmé, genre et âge exact ; valeurs manquantes ou minorité signalées', () => {
  const c = compte();
  const e = etatCompteCreation(c, DATE);
  assert.equal(e.nom, 'Prénom confirmé');
  assert.equal(e.genre, 'femme');
  assert.equal(e.age, 36);
  assert.deepEqual(e.manques, []);
  assert.equal(e.compte, c);
  assert.equal(etatCompteCreation({ id: 'pas-un-compte' }, DATE), null);
  assert.deepEqual(etatCompteCreation(compte(A, { prenom: '', profil: {} }), DATE).manques, ['son prénom', 'son genre', 'sa date de naissance (18 ans minimum)']);
  for (const birth_date of ['2008-12-27', '2020-01-01', '1900-01-01', '2000-02-30', 'inconnue']) {
    assert.ok(etatCompteCreation(compte(A, { profil: { ...c.profil, birth_date } }), DATE).manques.includes('sa date de naissance (18 ans minimum)'));
  }
  assert.equal(etatCompteCreation(compte(A, { profil: { ...c.profil, birth_date: '2008-12-26' } }), DATE).age, 18);
});

test('un profil ou une fiche existante est identifié pour être ouvert au lieu de créer un doublon', () => {
  assert.equal(etatCompteCreation(compte(A, { annonces: [{ ref: 456 }] }), DATE).existant, 456);
  assert.equal(etatCompteCreation(compte(A, { fiches: [{ ref: '678' }] }), DATE).existant, 678);
  assert.equal(etatCompteCreation(compte(A, { annonces: [{ ref: 0 }, { ref: 'invalide' }] }), DATE).existant, null);
});

test('chargement singleflight, liste nettoyée et cache relu seulement sur actualisation explicite', async () => {
  const lecture = differe();
  const f = fixture({ lister: () => lecture.promesse });
  const premier = f.outil.charger(), autre = f.outil.charger();
  assert.equal(premier, autre);
  await Promise.resolve();
  assert.deepEqual(f.lectures, [{ forcer: false }]);
  lecture.resolve([compte(), compte(), { id: 'invalide' }, compte(B)]);
  await premier;
  assert.equal(f.outil.etat().phase, 'pret');
  assert.deepEqual(f.outil.etat().comptes.map(c => c.id), [A, B]);
  await f.outil.charger();
  assert.equal(f.lectures.length, 1);
  await f.outil.charger({ forcer: true });
  assert.deepEqual(f.lectures, [{ forcer: false }, { forcer: true }]);
});

test('actualisation forcée après correction du compte : les nouvelles informations gagnent sur l’ancienne réponse tardive', async () => {
  const ancienne = differe(), actuelle = differe();
  let lecture = 0;
  const f = fixture({ lister: () => ++lecture === 1 ? ancienne.promesse : actuelle.promesse });
  const avantCorrection = f.outil.charger(); await Promise.resolve();
  const apresCorrection = f.outil.charger({ forcer: true }); await Promise.resolve();
  assert.deepEqual(f.lectures, [{ forcer: false }, { forcer: true }]);
  const corrige = compte(A, { profil: { ...compte().profil, real_first_name: 'Prénom actualisé', gender: 'homme', birth_date: '1985-01-01' } });
  actuelle.resolve([corrige]);
  await apresCorrection;
  assert.equal(f.outil.choisir(A), true);
  assert.equal(f.outil.etat().selection.nom, 'Prénom actualisé');
  assert.equal(f.outil.etat().selection.genre, 'homme');
  ancienne.resolve([compte()]);
  assert.equal(await avantCorrection, null);
  assert.equal(f.outil.etat().selection.nom, 'Prénom actualisé');
  assert.equal(f.outil.etat().selection.genre, 'homme');
  assert.deepEqual(f.outil.etat().comptes, [corrige]);
});

test('sans session, sans compte sélectionné ou avec un compte inconnu : aucun appel de création', async () => {
  const f = fixture({ sessionInitiale: null });
  assert.equal(await f.outil.charger(), null);
  assert.deepEqual(f.lectures, []);
  assert.equal(await f.outil.envoyer(profil()), null);
  f.session('admin-A');
  await f.outil.charger();
  assert.equal(await f.outil.envoyer(profil()), null);
  assert.equal(f.outil.choisir('inconnu'), false);
  assert.equal(await f.outil.envoyer(profil()), null);
  assert.deepEqual(f.creations, []);
});

test('informations de compte incomplètes ou profil existant : refus avant toute requête de création', async () => {
  for (const c of [compte(A, { prenom: '', profil: {} }), compte(A, { annonces: [{ ref: 456 }] }), compte(A, { fiches: [{ ref: 678 }] })]) {
    const f = fixture({ lister: () => [c] });
    await f.outil.charger();
    assert.equal(f.outil.choisir(A), true);
    assert.equal(await f.outil.envoyer(profil()), null);
    assert.deepEqual(f.creations, []);
    assert.equal(f.outil.etat().selection.id, A);
  }
});

test('la création retire identité, publication et propriétaire du formulaire sans modifier la saisie', async () => {
  const f = fixture();
  await f.outil.charger(); f.outil.choisir(A);
  const contenu = { ...profil(), publier: true, user_id: B };
  const avant = structuredClone(contenu);
  assert.deepEqual(await f.outil.envoyer(contenu), { ref: 321, deja: false });
  assert.deepEqual(contenu, avant);
  assert.deepEqual(f.creations, [{ action: 'annonce_admin_creer_pour_compte', user_id: A, identite_preparee: { genre: f.outil.etat().selection.genre, age: f.outil.etat().selection.age }, profil: sansIdentite(profil()) }]);
  assert.equal(f.outil.etat().selection.existant, 321);
  assert.equal(await f.outil.envoyer(contenu), null);
  assert.equal(f.creations.length, 1);
});

test('double envoi regroupé et sélection verrouillée pendant la requête', async () => {
  const envoi = differe();
  const f = fixture({ creer: () => envoi.promesse });
  await f.outil.charger(); f.outil.choisir(A);
  const premier = f.outil.envoyer(profil()), autre = f.outil.envoyer(profil());
  assert.equal(premier, autre);
  assert.equal(f.outil.choisir(B), false);
  assert.equal(f.outil.etat().selection.id, A);
  await Promise.resolve();
  assert.equal(f.creations.length, 1);
  envoi.resolve({ ok: true, ref: 321 });
  assert.deepEqual(await premier, { ref: 321, deja: false });
});

test('erreur : sélection et saisie appelante conservées, reprise possible avec le même contenu', async () => {
  let tentative = 0;
  const f = fixture({ creer: () => { if (++tentative === 1) throw Object.assign(new Error('panne'), { code: 'temporary_failure' }); return { ok: true, ref: 654 }; } });
  await f.outil.charger(); f.outil.choisir(A);
  const saisie = profil(), avant = structuredClone(saisie);
  assert.equal(await f.outil.envoyer(saisie), null);
  assert.equal(f.outil.etat().phase, 'erreur');
  assert.equal(f.outil.etat().selection.id, A);
  assert.equal(f.outil.etat().resultat, null);
  assert.equal(f.outil.etat().erreur.code, 'temporary_failure');
  assert.deepEqual(saisie, avant);
  assert.deepEqual(await f.outil.envoyer(saisie), { ref: 654, deja: false });
  assert.deepEqual(f.creations[0], f.creations[1]);
  assert.deepEqual(saisie, avant);
});

test('résultat existant confirmé accepté ; réponse incomplète jamais présentée comme une réussite', async () => {
  const f = fixture({ creer: () => ({ ok: true, ref: '456', deja: true }) });
  await f.outil.charger(); f.outil.choisir(A);
  assert.deepEqual(await f.outil.envoyer(profil()), { ref: 456, deja: true });
  for (const r of [{ ok: false, ref: 456 }, { ok: true }, { ok: true, ref: 0 }]) {
    const invalide = fixture({ creer: () => r });
    await invalide.outil.charger(); invalide.outil.choisir(A);
    assert.equal(await invalide.outil.envoyer(profil()), null);
    assert.equal(invalide.outil.etat().phase, 'erreur');
    assert.equal(invalide.outil.etat().resultat, null);
    assert.equal(invalide.outil.etat().selection.existant, null);
  }
});

test('une nouvelle lecture protège aussi contre un profil créé entre-temps', async () => {
  let n = 0;
  const f = fixture({ lister: () => [++n === 1 ? compte() : compte(A, { annonces: [{ ref: 789 }] })] });
  await f.outil.charger(); f.outil.choisir(A);
  await f.outil.charger({ forcer: true });
  assert.equal(f.outil.etat().selection.existant, 789);
  assert.equal(await f.outil.envoyer(profil()), null);
  assert.deepEqual(f.creations, []);
});

test('effacement de session : liste, sélection et résultat supprimés ; ancienne lecture ignorée', async () => {
  const ancienne = differe();
  let lecture = 0;
  const f = fixture({ lister: () => ++lecture === 1 ? ancienne.promesse : [compte(B)] });
  const premier = f.outil.charger(); await Promise.resolve();
  f.session('admin-B'); f.outil.effacer();
  assert.deepEqual(f.outil.etat(), { phase: 'initial', comptes: [], selection: null, resultat: null, erreur: null });
  await f.outil.charger(); f.outil.choisir(B);
  ancienne.resolve([compte(A)]);
  assert.equal(await premier, null);
  assert.deepEqual(f.outil.etat().comptes.map(c => c.id), [B]);
  assert.equal(f.outil.etat().selection.id, B);
});

test('changement de session pendant la création : aucun résultat tardif ne remplace le nouveau compte', async () => {
  const ancienne = differe(), nouvelle = differe();
  const f = fixture({ creer: b => b.user_id === A ? ancienne.promesse : nouvelle.promesse });
  await f.outil.charger(); f.outil.choisir(A);
  const premier = f.outil.envoyer(profil()); await Promise.resolve();
  f.session('admin-B'); f.outil.effacer();
  await f.outil.charger(); f.outil.choisir(B);
  const second = f.outil.envoyer(profil()); await Promise.resolve();
  ancienne.resolve({ ok: true, ref: 111 });
  assert.equal(await premier, null);
  assert.equal(f.outil.etat().phase, 'envoi');
  assert.equal(f.outil.etat().selection.id, B);
  assert.equal(f.outil.etat().resultat, null);
  assert.equal(f.outil.envoyer(profil()), second);
  nouvelle.resolve({ ok: true, ref: 222, deja: true });
  assert.deepEqual(await second, { ref: 222, deja: true });
  assert.equal(f.notifications.some(e => e.resultat?.ref === 111), false);
});

test('déconnexion après la demande : la garde de session rejette la réponse même avant l’effacement UI', async () => {
  const envoi = differe();
  const f = fixture({ creer: () => envoi.promesse });
  await f.outil.charger(); f.outil.choisir(A);
  const p = f.outil.envoyer(profil()); await Promise.resolve();
  f.session(null);
  envoi.resolve({ ok: true, ref: 321 });
  assert.equal(await p, null);
  assert.equal(f.outil.etat().resultat, null);
  assert.equal(f.notifications.some(e => e.phase === 'succes'), false);
  f.outil.effacer();
  assert.equal(f.outil.etat().selection, null);
});

test('identité préparée concordante : âge HTML normalisé et comparaison sans modifier la saisie', () => {
  const selection = etatCompteCreation(compte());
  const saisie = profil(), avant = structuredClone(saisie);
  assert.deepEqual(comparerIdentitePreparee(saisie, selection), { conforme: true, champs: [], genre: selection.genre, age: selection.age });
  assert.deepEqual(comparerIdentitePreparee({ ...saisie, age: selection.age }, selection), { conforme: true, champs: [], genre: selection.genre, age: selection.age });
  assert.deepEqual(saisie, avant);
});

test('genre ou âge manquant, invalide ou différent : erreur locale précise, aucune requête et sélection conservée', async () => {
  const age = etatCompteCreation(compte()).age;
  const cas = [
    { preparer: p => { delete p.genre; delete p.age; }, champs: ['genre', 'age'] },
    { preparer: p => { delete p.genre; }, champs: ['genre'] },
    { preparer: p => { delete p.age; }, champs: ['age'] },
    { preparer: p => { p.genre = ''; p.age = ''; }, champs: ['genre', 'age'] },
    { preparer: p => { p.genre = 'inconnu'; }, champs: ['genre'] },
    { preparer: p => { p.age = 'pas-un-age'; }, champs: ['age'] },
    { preparer: p => { p.age = '17'; }, champs: ['age'] },
    { preparer: p => { p.age = '100'; }, champs: ['age'] },
    { preparer: p => { p.genre = 'homme'; }, champs: ['genre'] },
    { preparer: p => { p.age = String(age + 1); }, champs: ['age'] },
  ];
  for (const c of cas) {
    const f = fixture(); await f.outil.charger(); f.outil.choisir(A);
    const saisie = profil(); c.preparer(saisie); const avant = structuredClone(saisie);
    assert.equal(await f.outil.envoyer(saisie), null);
    const etat = f.outil.etat();
    assert.equal(etat.phase, 'erreur');
    assert.equal(etat.erreur.code, 'identite_compte_differente');
    assert.deepEqual(etat.erreur.champs, c.champs);
    assert.equal(etat.erreur.local, true);
    assert.equal(etat.selection.id, A);
    assert.equal(etat.selection.existant, null);
    assert.equal(etat.resultat, null);
    assert.deepEqual(f.creations, []);
    assert.deepEqual(saisie, avant);
  }
});

test('après un écart local, corriger la saisie permet un seul envoi avec identité séparée et pays choisi', async () => {
  const c = compte(A, { profil: { ...compte().profil, country: 'France' } });
  const f = fixture({ lister: () => [c] }); await f.outil.charger(); f.outil.choisir(A);
  const saisie = { ...profil(), genre: 'homme', pays: 'Canada' }, avant = structuredClone(saisie);
  assert.equal(await f.outil.envoyer(saisie), null);
  assert.deepEqual(f.creations, []);
  const corrigee = { ...saisie, genre: f.outil.etat().selection.genre };
  assert.deepEqual(await f.outil.envoyer(corrigee), { ref: 321, deja: false });
  assert.equal(f.creations.length, 1);
  const body = f.creations[0];
  assert.deepEqual(body.identite_preparee, { genre: f.outil.etat().selection.genre, age: f.outil.etat().selection.age });
  assert.equal(body.profil.pays, 'Canada');
  assert.equal('genre' in body.profil, false);
  assert.equal('age' in body.profil, false);
  assert.deepEqual(saisie, avant);
  assert.equal(c.profil.country, 'France');
});

test('écarts refusés par le serveur : code et champs conservés, aucune fausse réussite ni perte de saisie', async () => {
  for (const [code, status] of [['identite_preparee_invalide', 400], ['identite_compte_differente', 409]]) {
    const refus = Object.assign(new Error(code), { code, status, champs: ['age'] });
    const f = fixture({ creer: () => { throw refus; } });
    await f.outil.charger(); f.outil.choisir(A);
    const saisie = profil(), avant = structuredClone(saisie);
    assert.equal(await f.outil.envoyer(saisie), null);
    assert.equal(f.creations.length, 1);
    assert.equal(f.outil.etat().phase, 'erreur');
    assert.equal(f.outil.etat().erreur.code, code);
    assert.deepEqual(f.outil.etat().erreur.champs, ['age']);
    assert.equal(f.outil.etat().selection.id, A);
    assert.equal(f.outil.etat().resultat, null);
    assert.deepEqual(saisie, avant);
  }
});
