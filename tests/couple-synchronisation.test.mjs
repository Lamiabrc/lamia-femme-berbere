import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lireCouple, garderCouple, effacerCouple, sessionLocale, CLE_COUPLE, CLE_SESSION, creerActualisationCouple, protegerSaisiesCouple } from '../src/couple-synchronisation.mjs';

const stockage = () => {
  const valeurs = new Map();
  return { getItem: (k) => valeurs.get(k) || null, setItem: (k, v) => valeurs.set(k, v), removeItem: (k) => valeurs.delete(k) };
};
const differe = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const membre = (id = 'sara') => ({ user: { id }, access_token: `session-fictive-${id}` });
function monde() {
  const m = { session: membre(), visible: true, autorise: true, appels: 0, sessions: 0, rendus: [], erreurs: [], reponse: async () => ({ humeur: 'sourire' }) };
  m.sync = creerActualisationCouple({
    session: async () => { m.sessions += 1; return m.session; },
    visible: () => m.visible, autorise: () => m.autorise,
    lire: async () => { m.appels += 1; return m.reponse(); },
    appliquer: (r, id) => m.rendus.push([r, id]), erreur: (e) => m.erreurs.push(e),
  });
  return m;
}

test('le cache ne traverse pas les comptes et les anciens caches anonymes sont éliminés', () => {
  const s = stockage();
  s.setItem(CLE_COUPLE, JSON.stringify({ v: true, duo: true, lu: 100 }));
  assert.equal(lireCouple('sara', s, 101), null); assert.equal(s.getItem(CLE_COUPLE), null);
  garderCouple('sara', { v: true, duo: true }, s, 100);
  assert.equal(lireCouple('sara', s, 101).duo, true);
  assert.equal(lireCouple('amine', s, 101), null); assert.equal(s.getItem(CLE_COUPLE), null);
  garderCouple('sara', { v: true }, s, 100); effacerCouple(s);
  assert.equal(s.getItem(CLE_COUPLE), null);
});

test('un statut ancien, sans session, ou daté dans le futur ne masque pas la navigation', () => {
  const s = stockage();
  garderCouple('sara', { v: true }, s, 100);
  assert.equal(lireCouple('sara', s, 60_100), null);
  garderCouple('sara', { v: true }, s, 100); assert.equal(lireCouple(null, s, 101), null);
  garderCouple('sara', { v: true }, s, 100); assert.equal(lireCouple('sara', s, 99), null);
  assert.equal(sessionLocale(s), null);
  s.setItem(CLE_SESSION, JSON.stringify(membre())); assert.equal(sessionLocale(s).user.id, 'sara');
  s.setItem(CLE_SESSION, JSON.stringify({ access_token: 'fictif' })); assert.equal(sessionLocale(s), null);
});

test('aucune lecture cachée, en démo, pendant une action, ou sans session', async () => {
  const m = monde();
  m.visible = false; await m.sync.actualiser(); assert.equal(m.sessions, 0);
  m.visible = true; m.autorise = false; await m.sync.actualiser(); assert.equal(m.sessions, 0);
  m.autorise = true; m.session = null; await m.sync.actualiser(); assert.equal(m.appels, 0);
  m.session = membre(); await m.sync.actualiser(); assert.equal(m.appels, 1);
});

test('retour visible et minuterie simultanés partagent une seule lecture', async () => {
  const m = monde(), attente = differe(); m.reponse = () => attente.promise;
  const a = m.sync.actualiser(), b = m.sync.actualiser();
  await Promise.resolve(); assert.equal(m.appels, 1);
  attente.resolve({ mot: 'Coucou' }); await Promise.all([a, b]);
  assert.deepEqual(m.rendus, [[{ mot: 'Coucou' }, 'sara']]);
});

test('une réponse partie avant déconnexion ou changement de compte ne réaffiche rien', async () => {
  for (const suivant of [null, membre('amine')]) {
    const m = monde(), attente = differe(); m.reponse = () => attente.promise;
    const a = m.sync.actualiser(); await Promise.resolve();
    m.session = suivant; attente.resolve({ prive: 'ancien compte' }); await a;
    assert.deepEqual(m.rendus, []);
  }
});

test('une action locale invalide la lecture déjà partie ; la lecture suivante voit le nouvel état', async () => {
  const m = monde(), attente = differe(); m.reponse = () => attente.promise;
  const a = m.sync.actualiser(); await Promise.resolve(); m.sync.invalider();
  attente.resolve({ fait: false }); await a; assert.deepEqual(m.rendus, []);
  m.reponse = async () => ({ fait: true }); await m.sync.actualiser();
  assert.deepEqual(m.rendus, [[{ fait: true }, 'sara']]);
});

test('le nouveau compte charge sans attendre une ancienne lecture bloquée', async () => {
  const m = monde(), ancien = differe(), nouveau = differe(); m.reponse = () => ancien.promise;
  const a = m.sync.actualiser(); await Promise.resolve();
  m.session = membre('amine'); m.sync.invalider(); m.reponse = () => nouveau.promise;
  const b = m.sync.actualiser(); await Promise.resolve(); assert.equal(m.appels, 2);
  ancien.resolve({ ancien: true }); await a;
  const doublon = m.sync.actualiser(); assert.equal(doublon, b, 'l’ancienne réponse ne libère pas la nouvelle lecture');
  nouveau.resolve({ nouveau: true }); await b;
  assert.deepEqual(m.rendus, [[{ nouveau: true }, 'amine']]);
});

test('échec et passage en arrière-plan conservent les cartes déjà affichées', async () => {
  const m = monde(); await m.sync.actualiser();
  m.reponse = async () => { throw new Error('réseau'); }; await m.sync.actualiser();
  assert.equal(m.rendus.length, 1); assert.equal(m.erreurs.length, 1);
  const attente = differe(); m.reponse = () => attente.promise;
  const a = m.sync.actualiser(); await Promise.resolve(); m.visible = false;
  attente.resolve({ nouveau: true }); await a; assert.equal(m.rendus.length, 1);
  m.visible = true; m.reponse = async () => ({ nouveau: true }); await m.sync.actualiser();
  assert.equal(m.rendus.length, 2);
});

function ecran() {
  const ecouteurs = new Map(), focus = { texte: 'brouillon ♡', fichier: { name: 'mariage.jpg' }, focus() { this.repris = true; } };
  const form = (nom, contenu = focus) => ({
    attributes: [{ name: nom, value: '' }], hidden: false,
    contains: (n) => n === contenu, querySelector: () => null,
    replaceWith(ancien) { z.forms[z.forms.indexOf(this)] = ancien; },
  });
  const original = form('data-mariage-form');
  const z = {
    forms: [original], ownerDocument: { activeElement: focus },
    addEventListener: (nom, fn) => ecouteurs.set(nom, fn),
    contains: (n) => z.forms.some((f) => f.contains(n)),
    querySelectorAll: (s) => s.startsWith('form,') ? z.forms : [],
  };
  return { z, focus, original, form, saisir: () => ecouteurs.get('input')({ target: { closest: () => original } }) };
}

test('les nouvelles cartes préservent le vrai formulaire saisi, son fichier et le curseur', () => {
  const e = ecran(), proteger = protegerSaisiesCouple(e.z); e.saisir();
  proteger(() => { e.z.forms = [e.form('data-mariage-form', null)]; e.z.cartePartenaire = 'Nouvelle réponse'; });
  assert.equal(e.z.cartePartenaire, 'Nouvelle réponse'); assert.equal(e.z.forms[0], e.original);
  assert.equal(e.focus.texte, 'brouillon ♡'); assert.equal(e.focus.fichier.name, 'mariage.jpg'); assert.equal(e.focus.repris, true);
});

test('un formulaire devenu inapplicable ne revient pas après le retrait du partenaire', () => {
  const e = ecran(), proteger = protegerSaisiesCouple(e.z); e.saisir();
  proteger(() => { e.z.forms = []; }); assert.deepEqual(e.z.forms, []);
});

test('un choix prérempli par un bouton reste intact même sans input/change et après blur', () => {
  const e = ecran(), proteger = protegerSaisiesCouple(e.z);
  e.original.cadeau = 'fleurs'; e.z.ownerDocument.activeElement = null; proteger.marquer(e.original);
  proteger(() => { e.z.forms = [e.form('data-mariage-form', null)]; });
  assert.equal(e.z.forms[0].cadeau, 'fleurs');
});

async function pageCouple() {
  const m = { session: membre(), appels: [], ecouteurs: {}, minuteurs: [], delais: [], annules: [], attente: null, reponse: { couple: null }, s: stockage() };
  const zone = { innerHTML: '', addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], ownerDocument: { activeElement: null }, contains: () => false };
  const document = {
    visibilityState: 'visible',
    querySelector: (q) => q === '[data-couple]' ? zone : q === '.couple-demande-ecran' ? m.modal : null,
    addEventListener: (e, f) => { m.ecouteurs[e] = f; },
    body: { appendChild: (e) => { m.modal = e; } },
    createElement: () => ({ setAttribute() {}, querySelector: () => ({ focus() {}, innerHTML: '' }), querySelectorAll: () => [], addEventListener(_e, f) { this.click = f; }, remove() { m.modal = null; } }),
  };
  const auth = { getSession: async () => ({ data: { session: m.session } }), onAuthStateChange: (f) => { m.auth = f; } };
  const source = readFileSync(new URL('../src/couple.js', import.meta.url), 'utf8').replace(/^import .*;\r?$/gm, '');
  const outils = { createClient: () => ({ auth }), api: async (b) => { m.appels.push(b); return m.attente ? m.attente.promise : m.reponse; }, esc: (s) => String(s), PUBLIC_KEY: 'fictif', img: () => '', preparerImages() {}, creerActualisationCouple, protegerSaisiesCouple, garderCouple: (id, e) => garderCouple(id, e, m.s), lireCouple: (id) => lireCouple(id, m.s), effacerCouple: () => effacerCouple(m.s), CLE_SESSION };
  const executer = new Function('__outils', 'document', 'location', 'window', 'localStorage', 'addEventListener', 'setInterval', 'setTimeout', 'clearTimeout', `const { ${Object.keys(outils).join(', ')} } = __outils;\n${source}\ncoeurs = () => {}; return { charger, appel, laDemande };`);
  m.page = executer(outils, document, { search: '', pathname: '/notre-couple/', origin: 'https://exemple.invalid' }, {}, m.s, (e, f) => { m.ecouteurs[e] = f; }, (f) => { m.minuteurs.push(f); }, (fn, ms) => { const t = { fn, ms }; m.delais.push(t); return t; }, (t) => m.annules.push(t));
  await new Promise(setImmediate);
  return { m, zone, document };
}

test('page réelle : la minuterie et le retour visible actualisent, puis toute lecture s’arrête après logout', async () => {
  const { m, document, zone } = await pageCouple();
  assert.equal(m.appels.length, 1); assert.equal(m.appels[0].action, 'couple_etat');
  document.visibilityState = 'hidden'; await m.minuteurs[0](); assert.equal(m.appels.length, 1);
  document.visibilityState = 'visible'; m.ecouteurs.visibilitychange(); await new Promise(setImmediate);
  assert.equal(m.appels.length, 2);
  m.session = null; m.auth('SIGNED_OUT', null);
  await m.minuteurs[0](); assert.equal(m.appels.length, 2);
  assert.match(zone.innerHTML, /Connecte-toi/); assert.equal(m.s.getItem(CLE_COUPLE), null);
  await assert.rejects(m.page.appel({ action: 'couple_mot', texte: 'brouillon' }), /login_required/);
  assert.equal(m.appels.length, 2, 'aucune action avec un ancien token');
});

test('page réelle : une panne de rafraîchissement laisse l’accueil existant intact', async () => {
  const { m, zone } = await pageCouple(), avant = zone.innerHTML;
  m.attente = differe(); const lecture = m.page.charger(); await Promise.resolve();
  m.attente.reject(new Error('hors ligne')); await lecture;
  assert.equal(zone.innerHTML, avant);
});

test('une félicitation différée ne réaffiche pas le couple après déconnexion', async () => {
  const { m, zone } = await pageCouple();
  const c = { id: 'couple-prive', membres: [{ moi: true, prenom: 'Sara' }, { moi: false, prenom: 'Amine' }], demande: { statut: 'attente', de_moi: false } };
  m.page.laDemande(c); m.reponse = { couple: c };
  await m.modal.click({ target: { closest: (q) => q === '[data-oui]' ? {} : null } });
  const retour = m.delais.find((t) => t.ms === 3200); assert.ok(retour);
  m.session = null; m.auth('SIGNED_OUT', null);
  assert.ok(m.annules.includes(retour));
  retour.fn(); // même déjà placé dans la file d’événements, il reste sans effet
  assert.match(zone.innerHTML, /Connecte-toi/); assert.doesNotMatch(zone.innerHTML, /Sara|Amine/);
  assert.equal(m.s.getItem(CLE_COUPLE), null);
});
