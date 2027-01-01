import { verifierNaissance, dateMajorite } from '../public/majorite.mjs';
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
const contexte = vm.createContext({ creerLecteurSessionSwipe, verifierNaissance, dateMajorite, URLSearchParams, location: { search: '?n=5020&t=lien-fictif', hash: '', pathname: '/rencontres/confirmer/' },
  document: { querySelector: (s) => s === '[data-confirmer]' ? zone : s.includes('h1') ? h : p }, createClient: () => ({ auth: {} }),
  PUBLIC_KEY: 'publique-fictive', api: () => { throw Error('API réelle interdite'); }, O, lib });
vm.runInContext(esc + '\n' + source, contexte);
const { creerFinalisationFiche, confirmationPhotosConfirmee, installerChoixPhotos, afficher } = contexte;
const copie = (v) => JSON.parse(JSON.stringify(v));
const session = (id = 'compte-a', access_token = 'jeton-a', expires_at = Math.floor(Date.now() / 1000) + 3600) => ({ user: { id, email: `${id}@example.test` }, access_token, expires_at });
const reponse = (extra = {}) => ({ ok: true, fiche: { ref: 5020, genre: 'femme', pays: 'France' }, infos_confirmees: true, photos: { nombre: 2, requises: 2, etat: 'validees' }, profil_valide: true, complet: true, confirme: true, retire: false, efface: false, interets: [], ...extra });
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
const finaliser = (m, photos = m.photos) => m.controleur.finaliser({ birth_date: '1994-05-12', photos, compteAttendu: 'compte-a' });

test('compte existant : lier puis vérifier/envoyer les photos avant de confirmer, avec le lien précis de fiche', async () => {
  const m = monde(), r = await finaliser(m);
  assert.equal(r.confirme, true); assert.equal(r.profil_valide, true);
  assert.deepEqual(m.appels.map(([b]) => b.action), ['annonce_lier_fiche_outil', 'annonce_medias_verifier', 'annonce_confirmer_outil']);
  assert.ok(m.etapes.indexOf('upload') < m.etapes.indexOf('annonce_confirmer_outil'));
  assert.ok(m.appels.every(([b]) => b.n === '5020' && b.t === 'lien-fictif'));
  assert.deepEqual(copie(m.envois[0]), [m.photos, 'jeton-a', { n: '5020', t: 'lien-fictif', birth_date: '1994-05-12' }]);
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
  for (const faux of [{ ok: false }, { confirme: false }, { complet: false }, { infos_confirmees: false }, { fiche: { ref: 123 } }, { photos: { nombre: 1, requises: 2, etat: 'a_verifier' } }, { photos: { nombre: 2, requises: 2, etat: 'a_remplacer' } }, { profil_valide: undefined }, { profil_valide: false }, { retire: true }]) {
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

test('l’écran distingue informations confirmées et annonce réellement activée', () => {
  afficher(reponse({ profil_valide: false })); assert.doesNotMatch(zone.innerHTML, /Ton annonce est activée|Lamia doit encore vérifier/);
  afficher(reponse()); assert.match(zone.innerHTML, /Ton annonce est activée/); assert.equal(h.textContent, 'Ton annonce est activée');
});

test('confirmation complète en attente : succès de dépôt sans annoncer une activation', () => {
  const attente = reponse({ profil_valide: false, examen_en_attente: true, photos: { nombre: 2, requises: 2, etat: 'a_verifier' } });
  assert.equal(confirmationPhotosConfirmee(attente, 5020).examen_en_attente, true);
  afficher(attente);
  assert.match(zone.innerHTML, /attente de l’examen de Lamia/);
  assert.doesNotMatch(zone.innerHTML, /Ton annonce est activée/);
  assert.throws(() => confirmationPhotosConfirmee({ ...attente, complet: false }, 5020));
  assert.throws(() => confirmationPhotosConfirmee({ ...attente, photos: { nombre: 1, requises: 2, etat: 'a_verifier' } }, 5020));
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

function ecranParcours(options = {}) {
  const ecouteurs = new Map(), elements = new Map(), appels = { infos: 0, creations: [], connexions: [], envois: [] };
  let html = '', form, defilements = 0;
  const el = (extra = {}) => ({ value: '', disabled: false, textContent: '', innerHTML: '', focus() {}, addEventListener(type, fn) { this.ecouteurs ||= new Map(); const precedent = this.ecouteurs.get(type); this.ecouteurs.set(type, precedent ? async (...args) => { await precedent(...args); await fn(...args); } : fn); }, ...extra });
  const z = { isConnected: true, scrollIntoView() { defilements++; }, addEventListener: (e, f) => ecouteurs.set(e, f), querySelector: (s) => s === 'form' ? form : elements.get(s),
    get innerHTML() { return html; }, set innerHTML(v) {
      if (form) form.isConnected = false; form = null; html = v; elements.clear();
      if (v.includes('data-confirmer-infos')) { elements.set('[data-confirmer-infos]', el()); elements.set('[data-infos-msg]', el()); }
      if (v.includes('data-naissance-msg')) elements.set('[data-naissance-msg]', el());
      if (v.includes('data-email')) form = el({ isConnected: true, email: el({ value: 'compte-a@example.test' }), birth_date: el({ value: '1994-05-12' }), reportValidity: () => true });
      if (v.includes('data-compte-ok')) {
        elements.set('[data-compte-msg]', el()); elements.set('[data-compte-ok]', el());
        form = el({ isConnected: true, mdp: el({ value: '' }), reportValidity: () => true, querySelector: (s) => elements.get(s) });
      }
      if (v.includes('data-e3-fichiers')) for (const nom of ['[data-e3-liste]', '[data-e3-msg]', '[data-e3-fichiers]']) elements.set(nom, el());
      if (v.includes('data-photos-ok')) { elements.set('[data-photos-ok]', el({ disabled: /data-photos-ok disabled/.test(v) })); elements.set('[data-final-msg]', el()); }
    } };
  const outils = { apercuPhotos() {}, preparerPhotos: async (f) => ({ bonnes: f, refus: [] }) };
  const auth = { signInWithPassword: async (b) => { appels.connexions.push(copie(b)); return options.connexion ? options.connexion(b) : { data: { session: session() } }; } };
  const guide = contexte.parcours(z, async (s, dire, fichiers) => { appels.envois.push([copie(s), copie(fichiers)]); dire('Envoi à réessayer'); }, () => {}, async () => outils, {
    ...options, auth,
    confirmerInfos: async () => { appels.infos++; return options.confirmerInfos ? options.confirmerInfos() : { ok: true, ref: 5020, infos_confirmees: true, compte: false }; },
    creerCompte: async (b) => { appels.creations.push(copie(b)); if (options.creerCompte) return options.creerCompte(b); },
  });
  return { guide, z, appels, html: () => html, form: () => form, el: (s) => elements.get(s), defilements: () => defilements,
    cliquer: (s) => elements.get(s).ecouteurs.get('click')(), soumettre: () => form.ecouteurs.get('submit')({ preventDefault() {} }),
    clicGlobal: (dataset = {}, reprendre = false) => ecouteurs.get('click')({ target: { disabled: false, closest() { return this; }, dataset, hasAttribute: (a) => reprendre && a === 'data-reprendre' } }),
  };
}
const tour = () => new Promise((r) => setImmediate(r));
const emailEtMotDePasse = async (e) => { e.form().email.value = 'adresse.collee+test@example.test'; await e.soumettre(); e.form().mdp.value = 'mot-de-passe-colle-fictif'; await e.soumettre(); await tour(); };

test('fiche : date mineure ou inconnue bloque avant mot de passe, compte et photos', async () => {
  for (const birth_date of ['', '2020-05-12']) {
    const e = ecranParcours({ infosConfirmees: true });
    e.form().birth_date.value = birth_date;
    e.form().email.value = 'adulte-presume@example.test';
    await e.soumettre();
    assert.match(e.html(), /name="birth_date"/);
    assert.ok(e.el('[data-naissance-msg]').textContent);
    assert.doesNotMatch(e.html(), /name="mdp"|data-e3-fichiers/);
    assert.deepEqual(e.appels.creations, []); assert.deepEqual(e.appels.connexions, []);
  }
});

test('finalisation appelée directement sans date ou avec date mineure : aucun appel serveur', async () => {
  for (const birth_date of [undefined, '2020-05-12']) {
    const m = monde();
    await assert.rejects(m.controleur.finaliser({ birth_date, photos: m.photos }), e => ['invalid_birth_date', 'mineur'].includes(e.code));
    assert.deepEqual(m.appels, []); assert.deepEqual(m.envois, []);
  }
});

test('premier clic persiste réellement les informations avant le merci et le champ email', async () => {
  const attente = differer(), e = ecranParcours({ confirmerInfos: () => attente.promise });
  assert.equal(e.appels.infos, 0); assert.doesNotMatch(e.html(), /name="email"|Merci d’avoir/);
  const clic = e.cliquer('[data-confirmer-infos]'); await e.cliquer('[data-confirmer-infos]');
  assert.equal(e.appels.infos, 1); assert.doesNotMatch(e.html(), /Merci d’avoir/);
  attente.resolve({ ok: true, ref: 5020, infos_confirmees: true, compte: false }); await clic;
  assert.match(e.html(), /Merci d’avoir confirmé ton annonce\. Il ne te reste plus qu’à créer ton compte\./);
  assert.ok(e.html().indexOf('Merci d’avoir') < e.html().indexOf('name="email"')); assert.ok(e.defilements() >= 2);
  assert.match(e.html(), /type="email" inputmode="email" autocomplete="email" autocapitalize="none"/); assert.doesNotMatch(e.html(), /name="prenom"/);
});

test('confirmation initiale refusée ou incomplète : pas de merci ni création de compte', async () => {
  for (const d of [{ ok: false }, { ok: true, ref: 123, infos_confirmees: true, compte: false }, { ok: true, ref: 5020, infos_confirmees: false, compte: false }]) {
    const e = ecranParcours({ confirmerInfos: async () => d }); await e.cliquer('[data-confirmer-infos]');
    assert.doesNotMatch(e.html(), /Merci d’avoir|name="email"/); assert.equal(e.el('[data-confirmer-infos]').disabled, false); assert.equal(e.appels.creations.length, 0);
  }
});

test('vrai parcours : email seul puis mot de passe puis deux photos, retry sans recréer le compte', async () => {
  const e = ecranParcours(); await e.cliquer('[data-confirmer-infos]');
  e.form().email.value = 'adresse.collee+test@example.test'; await e.soumettre();
  assert.match(e.html(), /Ton mot de passe/); assert.doesNotMatch(e.html(), /data-e3-fichiers/);
  assert.match(e.html(), /autocomplete="new-password"/); e.form().mdp.value = 'mot-de-passe-colle-fictif'; await e.soumettre(); await tour();
  assert.deepEqual(e.appels.creations, [{ email: 'adresse.collee+test@example.test', password: 'mot-de-passe-colle-fictif', source: 'fiche-live', birth_date: '1994-05-12' }]);
  assert.match(e.html(), /2 photos réelles de toi, avec ton visage visible/); assert.doesNotMatch(e.html(), /plus tard|prouvent que|identité automatique/);
  assert.equal(e.el('[data-photos-ok]').disabled, true); assert.equal(e.appels.envois.length, 0);
  await e.el('[data-e3-fichiers]').ecouteurs.get('change')({ target: { files: [{ nom: 'portrait' }, { nom: 'entier' }], value: '' } });
  await e.cliquer('[data-photos-ok]'); await e.cliquer('[data-photos-ok]');
  assert.equal(e.appels.creations.length, 1); assert.equal(e.appels.connexions.length, 1); assert.equal(e.appels.envois.length, 2);
  assert.deepEqual(e.appels.envois[1][1], [{ nom: 'portrait' }, { nom: 'entier' }]);
});

test('compte déjà existant : connexion directe, mauvais mot de passe réessayable sans nouvelle création', async () => {
  let essais = 0;
  const e = ecranParcours({ infosConfirmees: true, creerCompte: () => { throw Object.assign(new Error(), { code: 'compte_existe' }); }, connexion: async () => ++essais === 1 ? { error: { code: 'invalid_credentials' } } : { data: { session: session() } } });
  await emailEtMotDePasse(e); assert.match(e.el('[data-compte-msg]').textContent, /Email ou mot de passe incorrect/);
  assert.equal(e.appels.creations.length, 1); await e.soumettre(); await tour();
  assert.equal(e.appels.creations.length, 1); assert.equal(e.appels.connexions.length, 2); assert.match(e.html(), /data-photos-ok/);
  const direct = ecranParcours({ infosConfirmees: true, compteLie: true }); await emailEtMotDePasse(direct);
  assert.equal(direct.appels.creations.length, 0); assert.equal(direct.appels.connexions.length, 1);
});

test('vérification email requise : aucune photo ni connexion prématurée ; retour connecté reprend les photos', async () => {
  let reprises = 0;
  const e = ecranParcours({ infosConfirmees: true, creerCompte: () => { throw Object.assign(new Error(), { code: 'confirmation_requise' }); }, recharger: () => { reprises++; } });
  await emailEtMotDePasse(e); assert.match(e.html(), /Confirme ton email pour continuer/);
  assert.equal(e.appels.connexions.length, 0); assert.doesNotMatch(e.html(), /data-e3-fichiers/); await e.clicGlobal({}, true); assert.equal(reprises, 1);
  const retour = ecranParcours({ infosConfirmees: true, sessionInitiale: session() }); await tour();
  assert.equal(retour.appels.infos, 0); assert.equal(retour.appels.creations.length, 0); assert.match(retour.html(), /name="birth_date"/); await retour.soumettre(); assert.match(retour.html(), /data-photos-ok/);
});

test('compte connecté non confirmé : premier clic conserve aussi le consentement avant les photos', async () => {
  const e = ecranParcours({ sessionInitiale: session() }); assert.doesNotMatch(e.html(), /data-e3-fichiers/);
  await e.cliquer('[data-confirmer-infos]'); await tour(); assert.equal(e.appels.infos, 1); assert.match(e.html(), /name="birth_date"/); await e.soumettre(); assert.match(e.html(), /data-e3-fichiers/);
  const attente = differer(), quitte = ecranParcours({ confirmerInfos: () => attente.promise }); const clic = quitte.cliquer('[data-confirmer-infos]'); quitte.guide.detruire();
  attente.resolve({ ok: true, ref: 5020, infos_confirmees: true, compte: false }); await clic; assert.doesNotMatch(quitte.html(), /Merci d’avoir|name="email"/);
});

test('le vrai export d’upload transmet n/t uniquement quand fournis, et vérifie la réception', async () => {
  const annonces = await readFile(new URL('../src/annonces.js', import.meta.url), 'utf8');
  const fonction = annonces.slice(annonces.indexOf('export async function envoyerPhotosCompte')).replace(/^export /, '');
  const appels = [], fichiers = [], c = vm.createContext({ typeDe: () => 'image/jpeg', envoyerFichierPhoto: async (...a) => fichiers.push(a), api: async (b) => {
    appels.push(copie(b)); return b.action === 'annonce_ajouter_medias' ? { uploads: [{ id: 'upload' }] } : { medias_ok: true };
  } }); vm.runInContext(fonction, c);
  await c.envoyerPhotosCompte([{ size: 20 }], 'jeton', { n: '5020', t: 'personnel', birth_date: '1994-05-12' });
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

test('mesure du vrai parcours : enums seuls, étapes réussies et activation confirmée par le serveur', async () => {
  const mesures = []; contexte.window = { lfbEvent: (...args) => mesures.push(args) };
  try {
    const e = ecranParcours(); await e.cliquer('[data-confirmer-infos]'); await emailEtMotDePasse(e);
    assert.deepEqual(mesures.map(([nom]) => nom), ['fiche_parcours_ouvert', 'fiche_infos_confirmees', 'fiche_email_valide', 'fiche_acces_confirme', 'fiche_photos_ouvertes']);
    const m = monde(); m.retour({ ok: false }); await assert.rejects(finaliser(m)); assert.ok(mesures.every(([nom]) => nom !== 'fiche_activation_confirmee'));
    m.retour(reponse()); await finaliser(m); assert.equal(mesures.at(-1)[0], 'fiche_activation_confirmee');
    assert.ok(mesures.every((args) => args.length === 1)); assert.doesNotMatch(JSON.stringify(mesures), /5020|adresse|example|mot-de-passe|jeton|birth_date/);
  } finally { delete contexte.window; }
});

test('photos : avertit dans le navigateur de TikTok ou Instagram, pas dans Chrome', () => {
  contexte.URL = URL; const { avisNavigateurIntegre } = contexte;
  const url = 'https://lamia-femme-berbere.com/rencontres/confirmer/?n=1&t=x';
  const a = avisNavigateurIntegre('Mozilla/5.0 (Linux; Android 13) musical_ly_2023', url);
  assert.match(a, /navigateur de TikTok/);
  assert.match(a, /intent:\/\/lamia-femme-berbere\.com\/rencontres\/confirmer\/\?n=1&t=x#Intent/);
  assert.match(avisNavigateurIntegre('Mozilla/5.0 (iPhone) Instagram 300', url), /Safari/);
  assert.equal(avisNavigateurIntegre('Mozilla/5.0 (Linux; Android 13) Chrome/120', url), '');
});
