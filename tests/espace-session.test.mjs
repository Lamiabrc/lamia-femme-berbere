import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { creerLecturesEspace } from '../public/espace-lectures.mjs';

const source = (await readFile(new URL('../src/espace.js', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const entre = (debut, fin) => {
  const i = source.indexOf(debut), j = source.indexOf(fin, i + debut.length);
  assert.ok(i >= 0 && j > i, debut);
  return source.slice(i, j);
};
const session = (id, token = id) => ({ user: { id }, access_token: token });
const A = session('fixture-A'), B = session('fixture-B');
const differer = () => { let resolve, reject; const promise = new Promise((oui, non) => { resolve = oui; reject = non; }); return { promise, resolve, reject }; };
const groupe = marqueur => ({ reponses: { annonce_coaching: { status: 200, body: { marqueur } }, annonce_discussions: { status: 200, body: { discussions: [] } } } });
function fixture(direct) {
  const appels = [];
  const lectures = creerLecturesEspace({ actionsGroupees: ['annonce_coaching', 'annonce_discussions'], direct: (body, s) => { appels.push({ action: body.action, compte: s.user.id, token: s.access_token }); return direct(body, s); } });
  lectures.synchroniser(A);
  return { lectures, appels };
}

test('A vers B : aucun corps du groupe A ne peut être repris pour le compte B', async () => {
  const ancien = differer();
  const f = fixture((b, s) => b.action === 'annonce_espace' ? (s.user.id === A.user.id ? ancien.promise : groupe('B')) : { profil: null });
  await f.lectures.lire({ action: 'annonce_mon_profil' }, A);
  const attenteA = assert.rejects(f.lectures.lire({ action: 'annonce_coaching' }, A), { code: 'session_changee' });
  f.lectures.synchroniser(B);
  await f.lectures.lire({ action: 'annonce_mon_profil' }, B);
  assert.deepEqual(await f.lectures.lire({ action: 'annonce_coaching' }, B), { marqueur: 'B' });
  ancien.resolve(groupe('A')); await attenteA;
  assert.equal(f.appels.filter(a => a.action === 'annonce_espace').length, 2);
  assert.equal(f.appels.some(a => a.action === 'annonce_coaching'), false);
});

test('le changement de jeton du même compte invalide aussi les lectures précédentes', async () => {
  const ancien = differer();
  const f = fixture(() => ancien.promise);
  const p = assert.rejects(f.lectures.lire({ action: 'annonce_discussions' }, A), { code: 'session_changee' });
  await Promise.resolve();
  f.lectures.synchroniser(session(A.user.id, 'nouveau-jeton'));
  ancien.resolve({ discussions: [{ marqueur: 'ancien' }] }); await p;
  assert.equal(f.appels.length, 1);
});

test('logout pendant le vol : ancien retour rejeté sans POST de secours ni reprise automatique', async () => {
  const ancien = differer();
  const f = fixture(b => b.action === 'annonce_espace' ? ancien.promise : { profil: null });
  await f.lectures.lire({ action: 'annonce_mon_profil' }, A);
  const p = assert.rejects(f.lectures.lire({ action: 'annonce_coaching' }, A), { code: 'session_changee' });
  f.lectures.synchroniser(null);
  ancien.resolve(groupe('A')); await p;
  await assert.rejects(f.lectures.lire({ action: 'annonce_photo_partage', photo_partage: true }, A), { code: 'session_changee' });
  assert.deepEqual(f.appels.map(a => a.action), ['annonce_espace', 'annonce_mon_profil']);
});

test('deux consommateurs simultanés partagent le groupe ; une actualisation ultérieure est une vraie lecture', async () => {
  const attendu = differer();
  const f = fixture(b => b.action === 'annonce_espace' ? attendu.promise : b.action === 'annonce_coaching' ? { marqueur: 'frais' } : { profil: null });
  await f.lectures.lire({ action: 'annonce_mon_profil' }, A);
  const p = f.lectures.lire({ action: 'annonce_coaching' }, A);
  assert.equal(f.lectures.lire({ action: 'annonce_coaching' }, A), p);
  attendu.resolve(groupe('groupe'));
  assert.deepEqual(await p, { marqueur: 'groupe' });
  assert.deepEqual(await f.lectures.lire({ action: 'annonce_coaching' }, A), { marqueur: 'frais' });
  assert.equal(f.appels.filter(a => a.action === 'annonce_coaching').length, 1);
});

test('une panne du groupe reste une panne visible, sans rejouer les POST automatiquement', async () => {
  const f = fixture(b => { if (b.action === 'annonce_espace') throw new Error('reseau'); return { profil: null }; });
  await f.lectures.lire({ action: 'annonce_mon_profil' }, A);
  await assert.rejects(f.lectures.lire({ action: 'annonce_coaching' }, A), /reseau/);
  assert.equal(f.appels.filter(a => a.action === 'annonce_coaching').length, 0);
});

test('les actions de modification ne sont ni mises en cache ni regroupées', async () => {
  const f = fixture(() => ({ ok: true }));
  await Promise.all([1, 2].map(() => f.lectures.lire({ action: 'annonce_photo_partage', photo_partage: false }, A)));
  assert.equal(f.appels.length, 2);
});

test('nouveau rendu du même compte : une réponse ancienne ne remplace pas la plus récente', async () => {
  const f = fixture(() => ({ ok: true }));
  const ancien = f.lectures.commencer(A, 'profil');
  const discussions = f.lectures.commencer(A, 'discussions');
  const nouveau = f.lectures.commencer(A, 'profil');
  assert.equal(ancien.courante(), false);
  assert.equal(nouveau.courante(), true);
  assert.equal(discussions.courante(), true);
  f.lectures.synchroniser(null);
  assert.equal(nouveau.courante(), false);
});

test('achats simultanés : déduplication et retour A ignoré après un nouveau chargement B', async () => {
  const f = fixture(() => ({ ok: true })), a = differer(), b = differer(); let appels = 0;
  const p = f.lectures.charger(A, 'achats', () => { appels++; return a.promise; });
  assert.equal(f.lectures.charger(A, 'achats', () => { throw Error('double'); }), p);
  const refusA = assert.rejects(p, { code: 'session_changee' });
  await Promise.resolve(); f.lectures.synchroniser(B);
  const nouveau = f.lectures.charger(B, 'achats', () => { appels++; return b.promise; });
  a.resolve({ marqueur: 'A' }); await refusA;
  assert.equal(f.lectures.charger(B, 'achats', () => { throw Error('double-B'); }), nouveau);
  b.resolve({ marqueur: 'B' }); assert.deepEqual(await nouveau, { marqueur: 'B' });
  assert.equal(appels, 2);
});

function contexteVue(extra = {}) {
  const profil = { innerHTML: '', querySelector: () => null }, bloc = { hidden: true, scrollIntoView() {} };
  const discussion = { innerHTML: '', contains: () => false, querySelector: () => null, querySelectorAll: () => [] };
  const lectures = creerLecturesEspace({ actionsGroupees: [], direct: () => { throw Error('appel non prévu'); } }); lectures.synchroniser(A);
  const contexte = vm.createContext({
    lecturesEspace: lectures, document: { documentElement: { lang: 'fr' }, querySelector: s => s === '[data-espace-profil]' ? profil : s === '[data-espace-discussion]' ? discussion : s === '[data-espace-discussion-bloc]' ? bloc : null },
    $: () => null, esc: s => String(s ?? ''), location: { hash: '', search: '' }, window: { addEventListener() {} }, clearInterval() {}, setInterval() {}, ecouter() {}, minuterieDiscussions: null,
    ...extra,
  });
  return { contexte, lectures, profil, discussion, bloc };
}

test('fonction réelle monProfil : un ancien retour après B ne rend ni profil, ni photos, ni état d’erreur A', async () => {
  const a = differer(), b = differer(), vues = [];
  const f = contexteVue({ appelProfil: (_b, s) => s.user.id === A.user.id ? a.promise : b.promise, coeursEnvoyes: (_p, s) => vues.push(s.user.id), sansProfil: async (box, s) => { box.innerHTML = s.user.id; }, erreurCoeursEnvoyes: () => { throw Error('erreur ancienne affichée'); } });
  vm.runInContext(entre('async function monProfil(', '// Les demandes envoyées ont leur propre liste'), f.contexte);
  const ancien = f.contexte.monProfil(A, { forcer: false });
  f.lectures.synchroniser(B);
  const nouveau = f.contexte.monProfil(B, { forcer: false });
  b.resolve({ profil: null }); await nouveau;
  a.resolve({ profil: { ref: 999, marqueur: 'A' } }); await ancien;
  assert.deepEqual(vues, [B.user.id]); assert.equal(f.profil.innerHTML, B.user.id);
});

test('fonction réelle discussions : un ancien retour ne repeint pas B et ne réinstalle pas son timer', async () => {
  const a = differer(), b = differer(); let timers = 0;
  const f = contexteVue({ appelProfil: (_b, s) => s.user.id === A.user.id ? a.promise : b.promise, setInterval: () => { timers++; } });
  vm.runInContext(entre('async function discussions(session)', "document.querySelector('[data-espace-supprimer]')"), f.contexte);
  const ancien = f.contexte.discussions(A);
  f.lectures.synchroniser(B);
  const nouveau = f.contexte.discussions(B);
  b.resolve({ discussions: [] }); await nouveau;
  f.discussion.innerHTML = 'état courant B';
  a.resolve({ discussions: [{ ouverte: true, marqueur: 'A' }] }); await ancien;
  assert.equal(f.discussion.innerHTML, 'état courant B'); assert.equal(timers, 0);
});

test('achats et attente abonnement réels : le reset sépare A et B et empêche le vieux résultat de repeindre', async () => {
  const a = differer(), b = differer(), abonnements = [];
  const lectures = creerLecturesEspace({ actionsGroupees: [], direct: () => ({}) }); lectures.synchroniser(A);
  const box = { innerHTML: '' };
  const c = vm.createContext({ lecturesEspace: lectures, $: () => box, fetch: (_u, init) => init.headers.Authorization === 'Bearer fixture-A' ? a.promise : b.promise,
    monAbonnement: (etat, s) => abonnements.push([s.user.id, etat]), money: () => '0 €', esc: String, STATUTS: { paid: 'Payée' }, document: { documentElement: { lang: 'fr' } }, setTimeout });
  vm.runInContext(entre('let aboPret, etatAbo;', '// Profil confié à Lamia'), c);
  const attenteA = vm.runInContext('etatAbo', c), ancien = c.achats(A);
  await Promise.resolve(); await Promise.resolve();
  lectures.synchroniser(B); c.reinitialiserAbonnement();
  assert.equal(await attenteA, null);
  const attenteB = vm.runInContext('etatAbo', c), nouveau = c.achats(B);
  const etatB = { abonnement: { formule: 'passion' } };
  b.resolve({ ok: true, json: async () => ({ orders: [], abonnement: etatB }) }); await nouveau;
  assert.deepEqual(await attenteB, etatB);
  box.innerHTML = 'achats actuels B';
  a.resolve({ ok: true, json: async () => ({ orders: [], abonnement: { abonnement: { formule: 'prestige' } } }) }); await ancien;
  assert.equal(box.innerHTML, 'achats actuels B'); assert.deepEqual(abonnements, [[B.user.id, etatB]]);
});

test('le statut publié ne signifie pas identité vérifiée ; seul le drapeau serveur vrai ajoute le badge', () => {
  const definition = source.match(/^const ETAT_PROFIL =[^\n]+/m)?.[0];
  assert.ok(definition);
  const debut = source.indexOf('<h3>${esc(ETAT_PROFIL[p.status]');
  const titre = source.slice(debut + 4, source.indexOf('</h3>', debut));
  const c = vm.createContext({ esc: String });
  vm.runInContext(`${definition}\nglobalThis.titre = p => \`${titre}\`;`, c);
  assert.equal(c.titre({ status: 'publiee', piece_identite: false }), 'Profil publié');
  assert.equal(c.titre({ status: 'publiee', piece_identite: true }), 'Profil publié · Identité vérifiée');
  assert.equal(c.titre({ status: 'publiee', piece_identite: 'true' }), 'Profil publié');
});

test('reset réel : résumés, profils mémorisés, liens et dialogues privés disparaissent au changement/logout', () => {
  const lectures = creerLecturesEspace({ direct: () => ({}), actionsGroupees: [] }); lectures.synchroniser(A);
  const matchs = { innerHTML: 'résumé A' }, nom = { textContent: 'A' }, email = { textContent: 'A' };
  const fenetres = [{ retiree: false, remove() { this.retiree = true; } }, { retiree: false, remove() { this.retiree = true; } }];
  const lien = { href: '/fixture-prive-A#modifier', removeAttribute() {} };
  const profils = new Map([['1', { marqueur: 'A' }]]), photos = new Map([[1, 'photo-fixture-A']]);
  const titre = { innerHTML: 'Azul A' }, modele = 'Bonjour <span data-espace-nom></span>';
  const win = { lfbModifierFiche: lien.href };
  const c = vm.createContext({ lecturesEspace: lectures, generationRenduEspace: 0, reinitialiserAbonnement() {}, clearInterval() {}, minuterieDiscussions: 1,
    photosMatch: photos, voirProfilMatch() {}, fichesVues: profils, window: win, titreEspace: titre, modeleTitreEspace: modele,
    contexteCoeurs: {}, brouillonReinvitation: {}, utilisateurBrouillon: 'A', messageCoeurs: 'A', confirmationReinvitation: {},
    $: s => s === '[data-mes-matchs]' ? matchs : s === '[data-espace-nom]' ? nom : s === '[data-espace-email]' ? email : null,
    document: { querySelectorAll: s => s === '.espace-profil-fenetre, .swipe-fenetre' ? fenetres : s === 'a[data-lien-fiche-prive]' ? [lien] : [] },
  });
  vm.runInContext(entre('function synchroniserSessionEspace(', '\nfunction appelProfil('), c);
  c.synchroniserSessionEspace(B);
  assert.equal(matchs.innerHTML, ''); assert.equal(profils.size, 0); assert.equal(photos.size, 0);
  assert.equal('lfbModifierFiche' in win, false); assert.equal(lien.href, '#mes-fiches');
  assert.ok(fenetres.every(f => f.retiree)); assert.equal(titre.innerHTML, modele);
  assert.equal(nom.textContent, ''); assert.equal(email.textContent, '');
  profils.set('2', { marqueur: 'B' }); matchs.innerHTML = 'B';
  c.synchroniserSessionEspace(null);
  assert.equal(matchs.innerHTML, ''); assert.equal(profils.size, 0);
});

test('la salutation des discussions conserve le marqueur de prénom pour le compte suivant', async () => {
  let enfant;
  const titre = { replaceChildren(n) { enfant = n; }, set textContent(_) { throw Error('marqueur détruit'); } };
  const nom = { textContent: 'prénom précédent', closest: () => titre };
  const f = contexteVue({ $: s => s === '[data-espace-nom]' ? nom : null, appelProfil: async () => ({ adresse: 'Azul compte courant', discussions: [] }) });
  vm.runInContext(entre('async function discussions(session)', "document.querySelector('[data-espace-supprimer]')"), f.contexte);
  await f.contexte.discussions(A);
  assert.equal(enfant, nom); assert.equal(nom.textContent, 'Azul compte courant');
  nom.textContent = 'prénom B';
  assert.equal(enfant.textContent, 'prénom B');
});

test('sansProfil : réponse et erreur anciennes ne repeignent pas le profil suivant', async () => {
  for (const echec of [false, true]) {
    const attente = differer(), box = { innerHTML: '', querySelectorAll: () => [] };
    const lectures = creerLecturesEspace({ direct: () => ({}), actionsGroupees: [] }); lectures.synchroniser(A);
    const c = vm.createContext({ lecturesEspace: lectures, appelProfil: () => attente.promise, SANS_RENCONTRE_HTML: 'sans rencontre A', CHOIX_HTML: 'choix A' });
    vm.runInContext(entre('async function sansProfil(', '// Niveau 2 du profil'), c);
    const ancien = c.sansProfil(box, A);
    lectures.synchroniser(B); box.innerHTML = 'profil actuel B';
    if (echec) attente.reject(Object.assign(Error('session'), { code: 'session_changee' })); else attente.resolve({ sans_rencontre: true });
    await ancien;
    assert.equal(box.innerHTML, 'profil actuel B');
  }
});

test('mesFiches : erreur tardive A ne vide pas B et retour tardif ne restaure aucun lien privé A', async () => {
  for (const echec of [false, true]) {
    const attente = differer(), box = { innerHTML: '' }, win = {};
    const lectures = creerLecturesEspace({ direct: () => ({}), actionsGroupees: [] }); lectures.synchroniser(A);
    const c = vm.createContext({ lecturesEspace: lectures, appelProfil: () => attente.promise, window: win,
      document: { querySelector: s => s === '[data-espace-fiches]' ? box : null, querySelectorAll: () => [] },
    });
    vm.runInContext(entre('async function mesFiches(', '// Une différence avec ce que la personne cherche'), c);
    const ancien = c.mesFiches(A);
    lectures.synchroniser(B); box.innerHTML = 'fiche actuelle B';
    if (echec) attente.reject(Object.assign(Error('session'), { code: 'session_changee' })); else attente.resolve({ fiches: [{ ref: 999, lien: '/fixture-prive-A' }] });
    await ancien;
    assert.equal(box.innerHTML, 'fiche actuelle B'); assert.equal('lfbModifierFiche' in win, false);
  }
});

test('callback réel après remplacement photo : aucune écriture du statut A après changement de session', async () => {
  const montage = source.indexOf('await monterRemplacementPhoto(');
  const debut = source.indexOf('apres: async () =>', montage), fin = source.indexOf('\n            annuler:', debut);
  assert.ok(montage >= 0 && debut > montage && fin > debut);
  const callback = source.slice(debut, fin).replace(/^apres:\s*/, '').replace(/,\s*$/, '');
  for (const changer of [false, true]) {
    const attente = differer(), statut = { textContent: 'statut actuel' }; let lecturesStatut = 0;
    const lectures = creerLecturesEspace({ direct: () => ({}), actionsGroupees: [] }); lectures.synchroniser(A);
    let courante = A;
    const c = vm.createContext({ session: A, lecturesEspace: lectures, monProfil: () => attente.promise, render() {},
      supabase: { auth: { getSession: async () => ({ data: { session: courante } }) } }, synchroniserSessionEspace: s => lectures.synchroniser(s),
      box: { querySelector: () => { lecturesStatut++; return statut; } },
    });
    vm.runInContext('let choixPhotoJusqua = 0, renduDiffere = false, compteAffiche = session.user.id;' + entre('const sessionFraiche =', 'const jetonFrais =') + entre('async function profilApresPhoto(', 'const reprendreRendu ='), c);
    vm.runInContext(`globalThis.apres = ${callback};`, c);
    const p = c.apres();
    if (changer) { courante = B; vm.runInContext(`compteAffiche = ${JSON.stringify(B.user.id)}`, c); lectures.synchroniser(B); }
    attente.resolve(); await p;
    if (changer) assert.equal(lectures.capturer(B).courante(), true);
    assert.equal(lecturesStatut, changer ? 0 : 1);
    assert.equal(statut.textContent, changer ? 'statut actuel' : '✓ Ta photo a été remplacée.');
  }
});
