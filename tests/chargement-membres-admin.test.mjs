import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { creerLectureProtegee, creerCacheMiniatures, besoinSyntheseAdmin } from '../public/chargement-membres-admin.mjs';

const differe = () => { let resolve, reject; const promise = new Promise((oui, non) => { resolve = oui; reject = non; }); return { promise, resolve, reject }; };
const avancer = () => new Promise((resolve) => setImmediate(resolve));
const reponse = (...refs) => ({ ok: true, photos: Object.fromEntries(refs.map((ref) => [ref, `https://photos.example.invalid/${ref}.jpg?signature=fixture`])) });

test('réessayer une miniature en vol force une nouvelle lecture et ignore son ancienne URL', async () => {
  const s = miniatures();
  const ancienne = s.cache.charger([183]); await avancer();
  const nouvelle = s.cache.charger([183], { forcer: true }); await avancer();
  assert.equal(s.appels.length, 2);
  s.appels[1].resolve({ ok: true, photos: { 183: 'https://photos.example.invalid/nouvelle.jpg' } });
  await nouvelle;
  s.appels[0].resolve({ ok: true, photos: { 183: 'https://photos.example.invalid/ancienne.jpg' } });
  await ancienne;
  assert.equal(s.cache.etat(183).url, 'https://photos.example.invalid/nouvelle.jpg');
  assert.equal(s.cache.etat(183).phase, 'image');
});

function miniatures(options = {}) {
  let compte = 'admin-A', maintenant = 1000, sequence = 0;
  const appels = [], notifications = [], timers = new Map();
  const cache = creerCacheMiniatures({
    session: () => compte, horloge: () => maintenant, delaiLent: 12000, ttl: 50000,
    programmer: (fn, delai) => { const id = ++sequence; timers.set(id, { fn, a: maintenant + delai }); return id; },
    annuler: (id) => timers.delete(id), notifier: (refs) => notifications.push([...refs]),
    appel: (refs, signal) => { const d = differe(); appels.push({ refs, signal, ...d }); return d.promise; },
    ...options,
  });
  return { cache, appels, notifications, timers,
    session: (valeur) => { compte = valeur; },
    temps: (ms) => { maintenant += ms; for (const [id, timer] of [...timers]) if (timer.a <= maintenant) { timers.delete(id); timer.fn(); } },
  };
}

test('lecture membres : les ouvertures simultanées partagent une seule promesse et un seul rendu', async () => {
  const d = differe(), peints = [], signaux = []; let attentes = 0;
  const lecture = creerLectureProtegee({ session: () => 'admin', lire: (signal) => { signaux.push(signal); return d.promise; }, appliquer: (v) => peints.push(v), attendre: () => attentes++ });
  const a = lecture.charger(), b = lecture.charger();
  assert.equal(a, b); await avancer();
  assert.equal(signaux.length, 1); assert.equal(attentes, 1);
  d.resolve({ comptes: ['fixture'] });
  assert.deepEqual(await a, { comptes: ['fixture'] }); await b;
  assert.deepEqual(peints, [{ comptes: ['fixture'] }]);
});

test('lecture membres : une actualisation forcée après mutation remplace la lecture ancienne encore en vol', async () => {
  const vols = [], peints = [], erreurs = [];
  const lecture = creerLectureProtegee({ session: () => 'admin', lire: (signal) => { const d = differe(); vols.push({ signal, ...d }); return d.promise; }, appliquer: (v) => peints.push(v), erreur: (e) => erreurs.push(e) });
  const ancien = lecture.charger(); await avancer();
  const frais = lecture.charger({ forcer: true }); await avancer();
  assert.equal(vols.length, 2); assert.equal(vols[0].signal.aborted, true);
  vols[1].resolve({ revision: 2 }); assert.deepEqual(await frais, { revision: 2 });
  vols[0].resolve({ revision: 1 }); assert.equal(await ancien, null);
  assert.deepEqual(peints, [{ revision: 2 }]); assert.deepEqual(erreurs, []);
});

test('lecture membres : logout et changement de compte ignorent résultat et erreur d’une ancienne génération', async () => {
  let compte = 'A'; const vols = [], peints = [], erreurs = [];
  const lecture = creerLectureProtegee({ session: () => compte, lire: (signal) => { const d = differe(); vols.push({ signal, ...d }); return d.promise; }, appliquer: (v) => peints.push(v), erreur: (e) => erreurs.push(e) });
  const a = lecture.charger(); await avancer(); compte = null; lecture.reinitialiser();
  assert.equal(vols[0].signal.aborted, true); assert.equal(await lecture.charger(), null);
  vols[0].resolve('ancien A'); await a; assert.deepEqual(peints, []);
  compte = 'B'; const b = lecture.charger(); await avancer();
  compte = 'C'; lecture.reinitialiser(); const c = lecture.charger(); await avancer();
  vols[1].reject(new Error('ancienne panne B')); vols[2].resolve('compte C'); await Promise.all([b, c]);
  assert.deepEqual(peints, ['compte C']); assert.deepEqual(erreurs, []);
});

test('lecture membres : panne réseau ou rendu invalide libèrent le vol et autorisent une reprise', async () => {
  const erreurs = []; let appels = 0;
  const lecture = creerLectureProtegee({ session: () => 'admin', lire: async () => { if (++appels === 1) throw new TypeError('réseau'); return appels; }, appliquer: (v) => { if (v === 2) throw new Error('réponse invalide'); }, erreur: (e) => erreurs.push(e.message) });
  assert.equal(await lecture.charger(), null); assert.equal(await lecture.charger(), null);
  assert.equal(await lecture.charger(), 3); assert.deepEqual(erreurs, ['réseau', 'réponse invalide']);
});

test('miniatures : appels simultanés et lots chevauchants ne redemandent pas la même référence', async () => {
  const s = miniatures(); const a = s.cache.charger([1, 2, 1]), b = s.cache.charger([2, 3]); await avancer();
  assert.deepEqual(s.appels.map((x) => x.refs), [[1, 2], [3]]);
  s.appels[0].resolve(reponse(1, 2)); s.appels[1].resolve(reponse(3)); await Promise.all([a, b]);
  for (const ref of [1, 2, 3]) assert.equal(s.cache.etat(ref).phase, 'image');
  await s.cache.charger([1, 2, 3]); assert.equal(s.appels.length, 2);
});

test('miniatures : toutes les cartes sont couvertes par des lots de vingt-quatre au maximum', async () => {
  const lots = [], s = miniatures({ appel: async (refs) => { lots.push(refs); return reponse(...refs); } });
  const refs = Array.from({ length: 49 }, (_, n) => n + 1);
  await s.cache.charger([...refs, 0, -1, 5001, 1, '2', 'invalide']);
  assert.deepEqual(lots.map((x) => x.length), [24, 24, 1]); assert.deepEqual(lots.flat(), refs);
  assert.ok(refs.every((ref) => s.cache.etat(ref).phase === 'image'));
});

test('miniatures : absence confirmée et erreur réseau sont deux états distincts ; reprise ciblée', async () => {
  const s = miniatures(); const a = s.cache.charger([1, 2]); await avancer(); s.appels[0].resolve({ ok: true, photos: { 1: reponse(1).photos[1] } }); await a;
  assert.equal(s.cache.etat(2).phase, 'sans_apercu'); assert.equal(s.cache.etat(2).url, null);
  const b = s.cache.charger([3]); await avancer(); s.appels[1].reject(new TypeError('réseau indisponible')); await b;
  assert.equal(s.cache.etat(3).phase, 'erreur');
  const avant1 = s.cache.etat(1).tour, reprise = s.cache.charger([3], { forcer: true }); await avancer();
  assert.deepEqual(s.appels[2].refs, [3]); s.appels[2].resolve(reponse(3)); await reprise;
  assert.equal(s.cache.etat(3).phase, 'image'); assert.equal(s.cache.etat(1).tour, avant1); assert.equal(s.cache.etat(2).phase, 'sans_apercu');
});

for (const [nom, valeur] of [ ['sans succès', { photos: {} }], ['collection invalide', { ok: true, photos: [] }], ['HTTP non sûr', { ok: true, photos: { 1: 'http://photos.example.invalid/1.jpg' } }], ['URL de script', { ok: true, photos: { 1: 'javascript:alert(1)' } }], ['type URL invalide', { ok: true, photos: { 1: {} } }] ]) {
  test(`miniatures : ${nom} ne s’affiche pas comme absence confirmée`, async () => {
    const s = miniatures(), p = s.cache.charger([1]); await avancer(); s.appels[0].resolve(valeur); await p;
    assert.equal(s.cache.etat(1).phase, 'erreur'); assert.equal(s.cache.etat(1).url, null);
  });
}

test('miniatures : lenteur API puis chargement image, sans déclarer prête une URL simplement signée', async () => {
  const s = miniatures(), p = s.cache.charger([1]); await avancer();
  assert.equal(s.cache.etat(1).phase, 'chargement'); s.temps(12000); assert.equal(s.cache.etat(1).phase, 'lente');
  s.appels[0].resolve(reponse(1)); await p; assert.equal(s.cache.etat(1).phase, 'image'); assert.equal(s.timers.size, 0);
  const tour = s.cache.etat(1).tour; s.cache.commencerImage(1, tour); assert.equal(s.cache.etat(1).phase, 'chargement_image');
  s.temps(12000); assert.equal(s.cache.etat(1).phase, 'lente'); s.cache.imageChargee(1, tour);
  assert.equal(s.cache.etat(1).phase, 'prete'); assert.equal(s.timers.size, 0);
});

test('miniatures : erreur de décodage/chargement de l’image reste une erreur et peut être relancée', async () => {
  const s = miniatures(), p = s.cache.charger([1]); await avancer(); s.appels[0].resolve(reponse(1)); await p;
  const tour = s.cache.etat(1).tour; s.cache.commencerImage(1, tour); s.cache.imageEchouee(1, tour);
  assert.equal(s.cache.etat(1).phase, 'erreur'); assert.equal(s.timers.size, 0);
  const reprise = s.cache.charger([1], { forcer: true }); await avancer(); s.appels[1].resolve(reponse(1)); await reprise;
  assert.notEqual(s.cache.etat(1).tour, tour); assert.equal(s.cache.etat(1).phase, 'image');
});

test('miniatures : URL expirée et invalidation effacent l’ancien aperçu, les anciens événements image sont ignorés', async () => {
  const s = miniatures(), p = s.cache.charger([1]); await avancer(); s.appels[0].resolve(reponse(1)); await p;
  const ancien = s.cache.etat(1).tour; s.cache.commencerImage(1, ancien); s.cache.imageChargee(1, ancien);
  s.temps(50001); const expire = s.cache.charger([1]); await avancer();
  assert.equal(s.cache.etat(1).url, null); s.appels[1].resolve({ ok: true, photos: { 1: 'https://photos.example.invalid/nouvelle.jpg' } }); await expire;
  const nouveau = s.cache.etat(1).tour; s.cache.imageEchouee(1, ancien); assert.equal(s.cache.etat(1).phase, 'image');
  s.cache.invalider([1]); assert.equal(s.cache.etat(1).phase, 'initial'); assert.equal(s.cache.etat(1).url, null);
  s.cache.imageChargee(1, nouveau); assert.equal(s.cache.etat(1).phase, 'initial');
});

test('miniatures : une réponse ancienne en vol ne rétablit pas une URL invalidée par mutation', async () => {
  const s = miniatures(), ancien = s.cache.charger([1]); await avancer();
  s.cache.invalider([1]); const frais = s.cache.charger([1], { forcer: true }); await avancer();
  assert.equal(s.appels.length, 2); s.appels[1].resolve({ ok: true, photos: { 1: 'https://photos.example.invalid/frais.jpg' } }); await frais;
  const tour = s.cache.etat(1).tour; s.appels[0].resolve(reponse(1)); await ancien;
  assert.equal(s.cache.etat(1).url, 'https://photos.example.invalid/frais.jpg'); assert.equal(s.cache.etat(1).tour, tour);
});

test('miniatures : forcer seul remplace le vol ancien et sa réponse tardive ne remplace pas l’URL fraîche', async () => {
  const s = miniatures(), ancien = s.cache.charger([1]); await avancer();
  const frais = s.cache.charger([1], { forcer: true }); await avancer();
  assert.equal(s.appels.length, 2);
  s.appels[1].resolve({ ok: true, photos: { 1: 'https://photos.example.invalid/apres-mutation.jpg' } }); await frais;
  const tour = s.cache.etat(1).tour;
  s.appels[0].resolve({ ok: true, photos: { 1: 'https://photos.example.invalid/avant-mutation.jpg' } }); await ancien;
  assert.equal(s.cache.etat(1).url, 'https://photos.example.invalid/apres-mutation.jpg'); assert.equal(s.cache.etat(1).tour, tour);
});

test('miniatures : logout et changement de compte annulent les anciens appels et effacent toutes les URL privées', async () => {
  const s = miniatures(), ancien = s.cache.charger([1]); await avancer(); s.session(null); s.cache.reinitialiser();
  assert.equal(s.appels[0].signal.aborted, true); assert.equal(s.timers.size, 0); assert.equal(s.cache.etat(1).phase, 'initial');
  s.appels[0].resolve(reponse(1)); await ancien; assert.equal(s.cache.etat(1).url, null);
  s.session('admin-B'); const autre = s.cache.charger([1]); await avancer();
  s.appels[1].resolve({ ok: true, photos: { 1: 'https://photos.example.invalid/admin-B.jpg' } }); await autre;
  assert.equal(s.cache.etat(1).url, 'https://photos.example.invalid/admin-B.jpg');
});

test('miniatures : un changement de session pendant la réponse ne l’applique pas même avant nettoyage UI', async () => {
  const s = miniatures(), p = s.cache.charger([1]); await avancer(); s.session('admin-B'); s.appels[0].resolve(reponse(1)); await p;
  assert.equal(s.cache.etat(1).url, null); s.cache.reinitialiser(); assert.equal(s.timers.size, 0);
});

test('la synthèse lourde n’est pas demandée pour les membres ou l’accompagnement', () => {
  assert.equal(besoinSyntheseAdmin('comptes'), false); assert.equal(besoinSyntheseAdmin('profils-lamia'), false);
  assert.equal(besoinSyntheseAdmin('creer-profil'), false);
  assert.equal(besoinSyntheseAdmin('accueil'), true); assert.equal(besoinSyntheseAdmin('ventes'), true);
});

test('démarrage réel de l’image : une image incomplète ou cassée ne devient pas prête avant son événement', async () => {
  const source = await readFile(new URL('../public/tableau.js', import.meta.url), 'utf8');
  const debut = source.indexOf('function demarrerImageMembre('), fin = source.indexOf('function peindreMiniatures(', debut);
  assert.ok(debut >= 0 && fin > debut);
  const appels = [], cache = { etat: () => ({ tour: 2, url: 'https://photos.example.invalid/fixture.jpg' }), commencerImage: (...a) => appels.push(['debut', ...a]), imageChargee: (...a) => appels.push(['prete', ...a]) };
  const contexte = vm.createContext({ miniaturesMembres: cache }); vm.runInContext(source.slice(debut, fin), contexte);
  const image = (extra = {}) => ({ isConnected: true, dataset: { miniRef: '1', miniTour: '2' }, complete: false, naturalWidth: 0, ...extra });
  const enCours = image(); contexte.demarrerImageMembre(enCours);
  assert.equal(enCours.src, 'https://photos.example.invalid/fixture.jpg'); assert.deepEqual(appels, [['debut', 1, 2]]);
  appels.length = 0; contexte.demarrerImageMembre(image({ complete: true, naturalWidth: 0 })); assert.deepEqual(appels, [['debut', 1, 2]]);
  appels.length = 0; contexte.demarrerImageMembre(image({ complete: true, naturalWidth: 80 })); assert.deepEqual(appels, [['debut', 1, 2], ['prete', 1, 2]]);
  appels.length = 0; contexte.demarrerImageMembre(image({ dataset: { miniRef: '1', miniTour: '1' } })); assert.deepEqual(appels, []);
});
