import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { creerLecteurSessionSwipe } from '../public/swipe-parcours.mjs';
import { O, lib } from '../content/matching-options.mjs';

const source = (await readFile(new URL('../src/confirmer.js', import.meta.url), 'utf8')).replace(/^import[^\n]*\n/gm, '').replace(/^export /gm, '').replace(/\r?\nif \(!n \|\| !t\)[\s\S]*$/, '');
const commun = await readFile(new URL('../src/confidences-commun.js', import.meta.url), 'utf8');
const esc = commun.split(/\r?\n/).find((s) => s.startsWith('export const esc =')).replace(/^export /, '');
const zone = { innerHTML: '', addEventListener() {}, insertAdjacentHTML() {}, querySelector: () => null };
const h = {}, p = {};
const contexte = vm.createContext({ creerLecteurSessionSwipe, URLSearchParams, location: { search: '?n=5020&t=lien-fictif', hash: '', pathname: '/rencontres/confirmer/' },
  document: { querySelector: (s) => s === '[data-confirmer]' ? zone : s.includes('h1') ? h : p }, createClient: () => ({ auth: {} }),
  PUBLIC_KEY: 'publique-fictive', api: () => { throw Error('API réelle interdite'); }, O, lib });
vm.runInContext(esc + '\n' + source, contexte);
const { creerFinalisationFiche, confirmationPhotosConfirmee, installerChoixPhotos, afficher } = contexte;
const copie = (v) => JSON.parse(JSON.stringify(v));
const session = (id = 'compte-a', access_token = 'jeton-a', expires_at = Math.floor(Date.now() / 1000) + 3600) => ({ user: { id, email: `${id}@example.test` }, access_token, expires_at });
const reponse = (extra = {}) => ({ ok: true, fiche: { ref: 5020, genre: 'femme', pays: 'France' }, infos_confirmees: true, photos: { nombre: 2, requises: 2, etat: 'a_verifier' }, profil_valide: false, complet: true, confirme: true, retire: false, efface: false, interets: [], ...extra });
const differer = () => { let resolve, reject; const promise = new Promise((ok, non) => { resolve = ok; reject = non; }); return { promise, resolve, reject }; };
function monde() {
  let actuelle = session(), changement, desabonnements = 0, verifier = { ok: true, medias_ok: false, photos: 0 }, echec, retour = reponse(), liaison = { ok: true, ref: 5020 }, charger;
  const appels = [], envois = [], etapes = []; let changements = 0;
  const auth = { getSession: async () => ({ data: { session: actuelle } }), refreshSession: async () => { actuelle = session('compte-a', 'jeton-frais'); return { data: { session: actuelle } }; },
    onAuthStateChange: (fn) => { changement = fn; return { data: { subscription: { unsubscribe: () => { desabonnements++; } } } }; } };
  const outils = { envoyerPhotosCompte: async (photos, token, options) => { envois.push([photos, token, options]); etapes.push('upload'); if (echec) return echec(); verifier = { ok: true, medias_ok: true, photos: 2 }; return true; } };
  const appeler = async (b, token) => {
    appels.push([copie(b), token]); etapes.push(b.action);
    if (b.action === 'annonce_lier_fiche_outil') return typeof liaison === 'function' ? liaison() : liaison;
    if (b.action === 'annonce_medias_verifier') return verifier;
    if (b.action === 'annonce_confirmer_outil') return typeof retour === 'function' ? retour() : retour;
    throw Error(`Action inattendue ${b.action}`);
  };
  const controleur = creerFinalisationFiche({ auth, appeler, chargerOutils: () => charger ? charger() : outils, n: '5020', t: 'lien-fictif', progression: (t) => etapes.push(t), sessionChangee: () => { changements++; } });
  return { controleur, appels, envois, etapes, photos: [{ nom: 'portrait' }, { nom: 'photo-entiere' }], verifier: (v) => { verifier = v; }, echec: (fn) => { echec = fn; }, retour: (v) => { retour = v; }, liaison: (v) => { liaison = v; }, charger: (v) => { charger = v; },
    session: (s, notifier = false) => { actuelle = s; if (notifier) changement('CHANGED', s); }, changements: () => changements, desabonnements: () => desabonnements };
}
const finaliser = (m, photos = m.photos) => m.controleur.finaliser({ photos, compteAttendu: 'compte-a' });

test('compte existant : lier puis vérifier/envoyer les photos avant de confirmer, avec le lien précis de fiche', async () => {
  const m = monde(), r = await finaliser(m);
  assert.equal(r.confirme, true); assert.equal(r.profil_valide, false);
  assert.deepEqual(m.appels.map(([b]) => b.action), ['annonce_lier_fiche_outil', 'annonce_medias_verifier', 'annonce_confirmer_outil']);
  assert.ok(m.etapes.indexOf('upload') < m.etapes.indexOf('annonce_confirmer_outil'));
  assert.ok(m.appels.every(([b]) => b.n === '5020' && b.t === 'lien-fictif'));
  assert.deepEqual(copie(m.envois[0]), [m.photos, 'jeton-a', { n: '5020', t: 'lien-fictif' }]);
  assert.equal(typeof m.envois[0][2].verifierSession, 'function');
});

test('sans les photos manquantes : aucune confirmation, même avec consentement ou ancien compte déjà présent', async () => {
  for (const photos of [[], [{ nom: 'une' }]]) {
    const m = monde(); await assert.rejects(finaliser(m, photos), { code: 'photos_requises' });
    assert.equal(m.envois.length, 0); assert.ok(m.appels.every(([b]) => b.action !== 'annonce_confirmer_outil'));
  }
});

test('une liaison refusée ou non confirmée arrête toute vérification, tout upload et toute confirmation', async () => {
  for (const liaison of [{ ok: false }, { ok: true, ref: 9999 }, () => { throw Object.assign(new Error(), { code: 'deja_liee' }); }, () => { throw Object.assign(new Error(), { code: 'email_non_confirme' }); }]) {
    const m = monde(); m.liaison(liaison); await assert.rejects(finaliser(m));
    assert.equal(m.appels.length, 1); assert.equal(m.envois.length, 0);
  }
});

test('upload échoué : aucune confirmation, sélection conservée et reprise avec seulement la photo manquante', async () => {
  const m = monde(); m.echec(() => { throw Object.assign(new Error(), { code: 'upload_failed' }); });
  await assert.rejects(finaliser(m), { code: 'upload_failed' });
  assert.equal(m.photos.length, 2); assert.ok(m.appels.every(([b]) => b.action !== 'annonce_confirmer_outil'));
  m.verifier({ ok: true, medias_ok: false, photos: 1 }); m.echec(null);
  const r = await finaliser(m); assert.equal(r.confirme, true);
  assert.deepEqual(copie(m.envois[1][0]), [m.photos[1]]);
});

test('2 photos déjà stockées, ou anciens essais à 3 photos : pas de nouvel upload', async () => {
  for (const photos of [2, 3]) {
    const m = monde(); m.verifier({ ok: true, medias_ok: true, photos });
    assert.equal((await finaliser(m, [])).confirme, true); assert.equal(m.envois.length, 0);
  }
});

test('vérification incohérente, photos à remplacer ou résultat upload incomplet : aucune confirmation', async () => {
  for (const v of [{ ok: false }, { ok: true, medias_ok: true, photos: 1 }, { ok: true, medias_ok: false, photos: -1 }, { ok: true, medias_ok: false, photos: 2 }]) {
    const m = monde(); m.verifier(v); await assert.rejects(finaliser(m));
    assert.ok(m.appels.every(([b]) => b.action !== 'annonce_confirmer_outil'));
  }
  const m = monde(); m.echec(() => false); await assert.rejects(finaliser(m), { code: 'upload_incomplet' });
  assert.ok(m.appels.every(([b]) => b.action !== 'annonce_confirmer_outil'));
});

test('seule une réponse finale complète pour la bonne fiche permet le succès', async () => {
  for (const faux of [{ ok: false }, { confirme: false }, { complet: false }, { infos_confirmees: false }, { fiche: { ref: 123 } }, { photos: { nombre: 1, requises: 2, etat: 'a_verifier' } }, { photos: { nombre: 2, requises: 2, etat: 'a_remplacer' } }, { profil_valide: undefined }, { retire: true }]) {
    const m = monde(); m.retour(reponse(faux)); await assert.rejects(finaliser(m), { code: 'confirmation_non_confirmee' });
  }
  assert.equal(confirmationPhotosConfirmee(reponse({ profil_valide: true, photos: { nombre: 2, requises: 2, etat: 'validees' } }), 5020).profil_valide, true);
});

test('jeton renouvelé et compte attendu contrôlé avant toute mutation', async () => {
  const m = monde(); m.session(session('compte-a', 'expire', 1)); await finaliser(m);
  assert.ok(m.appels.every(([, token]) => token === 'jeton-frais')); assert.equal(m.envois[0][1], 'jeton-frais');
  const autre = monde(); autre.session(session('compte-b'));
  await assert.rejects(finaliser(autre), { code: 'session_changee' }); assert.equal(autre.appels.length, 0);
});

test('déconnexion/changement de compte pendant la liaison, l’upload ou la confirmation : aucun succès tardif', async () => {
  for (const phase of ['liaison', 'upload', 'confirmation']) for (const suivante of [null, session('compte-b')]) {
    const m = monde(), attente = differer();
    if (phase === 'liaison') m.liaison(() => attente.promise);
    else if (phase === 'upload') m.echec(() => attente.promise);
    else m.retour(() => attente.promise);
    const action = finaliser(m); for (let i = 0; i < 30 && !(phase === 'liaison' ? m.appels.length : phase === 'upload' ? m.envois.length : m.appels.some(([b]) => b.action === 'annonce_confirmer_outil')); i++) await new Promise((r) => setImmediate(r));
    m.session(suivante, true); attente.resolve(phase === 'liaison' ? { ok: true, ref: 5020 } : phase === 'upload' ? true : reponse());
    assert.equal(await action, null); assert.equal(m.changements(), 1);
  }
});

test('double clic bloqué, annulation/navigation et destruction écartent les retours anciens', async () => {
  const m = monde(), attente = differer(); m.liaison(() => attente.promise);
  const action = finaliser(m); await new Promise((r) => setImmediate(r));
  assert.equal(await finaliser(m), null); assert.equal(m.appels.length, 1);
  m.controleur.annuler(); attente.resolve({ ok: true, ref: 5020 }); assert.equal(await action, null);
  const outils = differer(), autre = monde(); autre.charger(() => outils.promise); const chargement = finaliser(autre);
  await new Promise((r) => setImmediate(r)); autre.controleur.detruire(); autre.controleur.detruire();
  outils.resolve({ envoyerPhotosCompte: () => { throw Error('upload après destruction'); } });
  assert.equal(await chargement, null); assert.equal(autre.envois.length, 0); assert.equal(autre.desabonnements(), 1);
});

test('attente Lamia réelle : l’écran ne promet pas un profil validé ou des matchs déjà accessibles', () => {
  afficher(reponse()); assert.match(zone.innerHTML, /Lamia doit encore vérifier ton profil/);
  assert.doesNotMatch(zone.innerHTML, /Découvrir les profils|gratuits et illimités/); assert.equal(h.textContent, 'Tes photos sont reçues');
  afficher(reponse({ profil_valide: true, photos: { nombre: 2, requises: 2, etat: 'validees' } }));
  assert.match(zone.innerHTML, /Découvrir les profils/);
});

function selection() {
  const ecouteurs = new Map(), bouton = { disabled: true, addEventListener: (e, f) => ecouteurs.set(`bouton:${e}`, f) }, ul = {}, msg = {}, input = { addEventListener: (e, f) => ecouteurs.set(`input:${e}`, f) };
  let liste = ul; const z = { isConnected: true, querySelector: (s) => s.includes('liste') ? liste : s.includes('fichiers') ? input : msg };
  return { z, bouton, msg, ecouteurs, remplacer: () => { liste = {}; } };
}
test('sélection UI : une seule photo ou module indisponible ne permet pas de continuer', async () => {
  const s = selection(), etat = { photos: [] }; let suites = 0;
  const outils = { apercuPhotos() {}, preparerPhotos: async (f) => ({ bonnes: f, refus: [] }) };
  await installerChoixPhotos(s.z, etat, { bouton: s.bouton, suite: () => { suites++; }, chargerOutils: async () => outils });
  const choisir = (files) => s.ecouteurs.get('input:change')({ target: { files, value: 'fichier' } });
  await choisir([{ nom: 'a' }]); assert.equal(s.bouton.disabled, true); s.ecouteurs.get('bouton:click')(); assert.equal(suites, 0);
  await choisir([{ nom: 'b' }]); assert.equal(s.bouton.disabled, false); s.ecouteurs.get('bouton:click')(); assert.equal(suites, 1);
  const panne = selection(); await installerChoixPhotos(panne.z, { photos: [{}, {}] }, { bouton: panne.bouton, chargerOutils: async () => { throw Error('offline'); } });
  assert.equal(panne.bouton.disabled, true); assert.match(panne.msg.textContent, /Actualise cette page/);
});

test('préparation de photos terminée après changement d’étape : sélection et bouton anciens restent invalides', async () => {
  const s = selection(), attente = differer(), etat = { photos: [] };
  await installerChoixPhotos(s.z, etat, { bouton: s.bouton, chargerOutils: async () => ({ apercuPhotos() {}, preparerPhotos: () => attente.promise }) });
  const changement = s.ecouteurs.get('input:change')({ target: { files: [{}, {}], value: '' } }); s.remplacer(); attente.resolve({ bonnes: [{}, {}], refus: [] });
  await changement; assert.equal(etat.photos.length, 0); assert.equal(s.bouton.disabled, true);
});

test('parcours réel : les 2 photos restent obligatoires et un retry d’envoi ne recrée pas le compte', async () => {
  const ecouteurs = new Map(), elements = new Map(); let html = '', form, creations = 0, connexions = 0, tentatives = 0;
  const el = (extra = {}) => ({ value: '', disabled: false, textContent: '', innerHTML: '', focus() {}, addEventListener(type, fn) { this.ecouteurs ||= new Map(); this.ecouteurs.set(type, fn); }, ...extra });
  const z = { isConnected: true, scrollIntoView() {}, addEventListener: (e, f) => ecouteurs.set(e, f), querySelector: (s) => s === 'form' ? form : elements.get(s),
    get innerHTML() { return html; }, set innerHTML(v) {
      if (form) form.isConnected = false; form = null; html = v; elements.clear();
      if (v.includes('data-e2')) form = el({ isConnected: true, prenom: el({ value: 'Nina' }), email: el({ value: 'nina@example.test' }), reportValidity: () => true });
      if (v.includes('data-e3-fichiers')) for (const nom of ['[data-e3-liste]', '[data-e3-msg]', '[data-e3-fichiers]', '[data-e3-ok]']) elements.set(nom, el({ disabled: nom.endsWith('ok]') }));
      if (v.includes('data-e4')) {
        elements.set('[data-e4-msg]', el()); elements.set('[data-e4-ok]', el());
        form = el({ isConnected: true, mdp: el({ value: 'mot-de-passe-fictif' }), reportValidity: () => true, querySelector: (s) => elements.get(s) });
      }
    } };
  contexte.creerCompte = async () => { creations++; };
  vm.runInContext('supabase.auth', contexte).signInWithPassword = async () => { connexions++; return { data: { session: session() } }; };
  const outils = { apercuPhotos() {}, preparerPhotos: async (f) => ({ bonnes: f, refus: [] }) };
  const photos = [];
  contexte.parcours(z, async (_s, dire, fichiers) => { tentatives++; photos.push(copie(fichiers)); dire('Envoi à réessayer'); }, () => {}, async () => outils);
  const aller = (i) => ecouteurs.get('click')({ target: { closest() { return this; }, dataset: { suivant: String(i) } } });
  aller(2); form.ecouteurs.get('submit')({ preventDefault() {} }); await new Promise((r) => setImmediate(r));
  assert.doesNotMatch(html, /plus tard|data-suivant="4"/); assert.equal(elements.get('[data-e3-ok]').disabled, true);
  await elements.get('[data-e3-fichiers]').ecouteurs.get('change')({ target: { files: [{ nom: 'portrait' }, { nom: 'entier' }], value: '' } });
  elements.get('[data-e3-ok]').ecouteurs.get('click')();
  await form.ecouteurs.get('submit')({ preventDefault() {} }); await form.ecouteurs.get('submit')({ preventDefault() {} });
  assert.equal(creations, 1); assert.equal(connexions, 1); assert.equal(tentatives, 2);
  assert.deepEqual(photos, [[{ nom: 'portrait' }, { nom: 'entier' }], [{ nom: 'portrait' }, { nom: 'entier' }]]);
});

test('le vrai export d’upload transmet n/t uniquement quand fournis, et vérifie la réception', async () => {
  const annonces = await readFile(new URL('../src/annonces.js', import.meta.url), 'utf8');
  const fonction = annonces.slice(annonces.indexOf('export async function envoyerPhotosCompte')).replace(/^export /, '');
  const appels = [], fichiers = [], c = vm.createContext({ typeDe: () => 'image/jpeg', envoyerFichierPhoto: async (...a) => fichiers.push(a), api: async (b) => {
    appels.push(copie(b)); return b.action === 'annonce_ajouter_medias' ? { uploads: [{ id: 'upload' }] } : { medias_ok: true };
  } }); vm.runInContext(fonction, c);
  await c.envoyerPhotosCompte([{ size: 20 }], 'jeton', { n: '5020', t: 'personnel' });
  assert.ok(appels.every((b) => b.n === '5020' && b.t === 'personnel')); assert.equal(fichiers.length, 1);
  appels.length = 0; await c.envoyerPhotosCompte([{ size: 20 }], 'jeton'); assert.ok(appels.every((b) => !('n' in b) && !('t' in b)));
});

test('déconnexion pendant le premier PUT : aucun deuxième PUT, aucune vérification finale, fichiers locaux conservés', async () => {
  const annonces = await readFile(new URL('../src/annonces.js', import.meta.url), 'utf8');
  const fonction = annonces.slice(annonces.indexOf('export async function envoyerPhotosCompte')).replace(/^export /, '');
  const photos = [{ nom: 'portrait', size: 20 }, { nom: 'entier', size: 30 }], appels = [], fichiers = [];
  let connecte = true, controles = 0;
  const c = vm.createContext({ typeDe: () => 'image/jpeg', envoyerFichierPhoto: async (up) => { fichiers.push(up.id); connecte = false; }, api: async (b, token) => {
    appels.push([copie(b), token]); return { uploads: [{ id: 'premier' }, { id: 'second' }] };
  } }); vm.runInContext(fonction, c);
  await assert.rejects(c.envoyerPhotosCompte(photos, 'ancien-jeton', { n: '5020', t: 'personnel', verifierSession: async () => {
    controles++; if (!connecte) throw Object.assign(new Error(), { code: 'login_required' }); return { access_token: 'jeton-frais' };
  } }), { code: 'login_required' });
  assert.deepEqual(fichiers, ['premier']); assert.equal(appels.length, 1); assert.equal(appels[0][1], 'jeton-frais');
  assert.equal(appels[0][0].action, 'annonce_ajouter_medias'); assert.ok(controles >= 4);
  assert.deepEqual(photos, [{ nom: 'portrait', size: 20 }, { nom: 'entier', size: 30 }]);
});
