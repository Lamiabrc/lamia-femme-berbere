import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const fichesSource = (await readFile(new URL('../public/fiches-admin.js', import.meta.url), 'utf8')).replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
const tableauSource = await readFile(new URL('../public/tableau.js', import.meta.url), 'utf8');
const completerSource = await readFile(new URL('../public/completer-profil.js', import.meta.url), 'utf8');
const fiche = (extra = {}) => ({ ref: 5012, genre: 'femme', source_creation: 'live', confirmation: 'confirmee', confirme_at: '2026-11-01', infos_confirmees: true,
  photos: { nombre: 0, requises: 2, etat: 'manquantes' }, profil_valide: false, complet: false, confirme: false, a_completer: ['compte', 'photos'], ...extra });

function contexte(extra = {}) {
  const c = vm.createContext({ ...extra });
  vm.runInContext(fichesSource, c);
  return c;
}

test('confirmation historique sans annonce ni photo : à compléter, jamais un profil validé', () => {
  const c = contexte(), e = c.etatFicheAdmin(fiche());
  assert.equal(e.libelle, 'À compléter · 2 photos manquantes');
  assert.equal(e.infos, 'Informations confirmées');
  assert.equal(e.classe, 'en_attente');
  assert.equal(e.photos, 'Aucune photo reçue sur le site.');
  assert.equal(c.etatFicheAdmin(fiche({ photos: { nombre: 1, requises: 2, etat: 'manquantes' } })).libelle, 'À compléter · 1 photo manquante');
});

test('panne ou ancien contrat : le nombre reste inconnu et la confirmation reste celle des informations', () => {
  const c = contexte();
  for (const photos of [{ nombre: null, requises: 2, etat: 'indisponibles' }, { nombre: 0, requises: 2, etat: 'indisponibles' }]) {
    const e = c.etatFicheAdmin(fiche({ photos, profil_valide: true }));
    assert.equal(e.libelle, 'À vérifier · photos indisponibles');
    assert.equal(e.classe, 'en_attente');
    assert.doesNotMatch(e.photos, /Aucune photo|0 photo|manquante/);
  }
  const ancien = c.etatFicheAdmin({ confirme_at: '2026-11-01', confirmee: true });
  assert.equal(ancien.libelle, 'Informations confirmées · photos à vérifier');
  assert.doesNotMatch(ancien.photos, /Aucune photo|manquante/);
});

test('des réservations de fichiers sans preuve ne deviennent ni des photos reçues ni des photos manquantes', () => {
  const c = contexte(), e = c.etatFicheAdmin(fiche({ photos: { nombre: null, requises: 2, etat: 'reception_a_verifier' } }));
  assert.equal(e.libelle, 'Réception des photos à vérifier');
  assert.equal(e.classe, 'en_attente');
  assert.doesNotMatch(e.photos, /reçue|Aucune photo|manquante|indisponible/);
});

test('la validation exige l’état serveur valide et les photos connues, distincts des photos à modérer ou à remplacer', () => {
  const c = contexte(), complet = fiche({ photos: { nombre: 2, requises: 2, etat: 'validees' }, profil_valide: true, complet: true, a_completer: [] });
  assert.equal(c.etatFicheAdmin(complet).libelle, 'Profil validé');
  assert.equal(c.etatFicheAdmin(complet).classe, 'confirmee');
  assert.equal(c.etatFicheAdmin({ ...complet, photos: { ...complet.photos, etat: 'a_verifier' } }).libelle, 'Photos à valider');
  assert.equal(c.etatFicheAdmin({ ...complet, photos: { ...complet.photos, etat: 'a_remplacer' } }).libelle, 'À compléter · photos à remplacer');
  assert.equal(c.etatFicheAdmin({ ...complet, profil_valide: false, a_completer: ['compte'] }).libelle, 'À compléter · compte à créer');
  assert.equal(c.etatFicheAdmin({ ...complet, retiree: true }).classe, 'retiree');
  assert.equal(c.etatFicheAdmin({ ...complet, retiree: true }).libelle, 'Retirée');
});

function element() {
  return { innerHTML: '', textContent: '', hidden: false, disabled: false, value: '', dataset: {}, elements: {}, ecouteurs: new Map(),
    addEventListener(type, fn) { this.ecouteurs.set(type, [...(this.ecouteurs.get(type) || []), fn]); }, querySelectorAll() { return []; },
    insertAdjacentHTML(_position, html) { this.innerHTML += html; }, scrollIntoView() {}, closest() { return this; } };
}

function ecran(f) {
  const commun = new Map(), creation = new Map(), liste = new Map();
  const dans = (map, selector) => { if (!map.has(selector)) map.set(selector, element()); return map.get(selector); };
  const resultatCreation = dans(creation, '[data-fiche-resultat]'), resultatListe = dans(liste, '[data-fiche-resultat]');
  const form = dans(commun, '[data-fiche-admin]'); form.elements.lien_reseau = element(); form.querySelector = (s) => dans(commun, s);
  const panel = { querySelectorAll: () => [], querySelector: (s) => s === '[data-fiche-plus]' || s === '[data-fiche-plus-cherche]' ? null : s === '[data-fiche-resultat]' ? resultatCreation : dans(commun, s) };
  const listePanel = { querySelector: (s) => s === '[data-fiche-resultat]' ? resultatListe : dans(commun, s) };
  const appels = [];
  const c = contexte({ document: { querySelector: (s) => s === '[data-panel="creer-profil"]' ? panel : listePanel }, etapesFiche() {}, O: {}, lib: (v) => v });
  const ui = c.monterFichesAdmin({ appel: async (b) => { appels.push(b); return b.action === 'annonce_fiches_admin' ? { ok: true, fiches: [f], suivant: null } : { ok: true, fiche: f }; } });
  return { ui, appels, liste: dans(commun, '[data-fiches-admin]'), resultatListe, charger: () => dans(commun, '[data-fiches-actualiser]').ecouteurs.get('click')[0]() };
}

test('liste et résultat de la vraie console affichent le statut enrichi et aucune couleur verte historique', async () => {
  const e = ecran(fiche());
  await e.charger();
  assert.match(e.liste.innerHTML, /À compléter · 2 photos manquantes/);
  assert.match(e.liste.innerHTML, /Informations confirmées/);
  assert.match(e.liste.innerHTML, /fiche-etat-en_attente/);
  assert.doesNotMatch(e.liste.innerHTML, /fiche-etat-confirmee|Profil validé/);
  for (const clic of e.liste.ecouteurs.get('click')) clic({ target: { closest: (s) => s === '[data-fiche-retrouver]' ? { dataset: { ficheRetrouver: '5012' } } : null } });
  await new Promise(setImmediate);
  assert.match(e.resultatListe.innerHTML, /Fiche n° 5012 · À compléter · 2 photos manquantes/);
  assert.equal(e.appels.length, 2);
  assert.ok(e.appels.every((b) => ['annonce_fiches_admin', 'annonce_lien_fiche_admin'].includes(b.action)));
});

test('le détail lit les photos enrichies de la fiche sans déduire zéro d’une annonce absente', () => {
  const c = contexte({ lignesProfil: () => '' });
  vm.runInContext(tableauSource.slice(tableauSource.indexOf('function ficheComplete('), tableauSource.indexOf('function rendreDetail(')), c);
  assert.match(c.ficheComplete(fiche()), /À compléter · 2 photos manquantes/);
  const html = c.ficheComplete(fiche({ photos: { nombre: null, requises: 2, etat: 'indisponibles' } }));
  assert.match(html, /photos indisponibles/);
  assert.doesNotMatch(html, /Aucune photo|2 photos manquantes|Profil validé/);
  const reception = c.ficheComplete(fiche({ photos: { nombre: null, requises: 2, etat: 'reception_a_verifier' } }));
  assert.match(reception, /Réception des photos à vérifier/);
  assert.doesNotMatch(reception, /reçue|Aucune photo|manquante|indisponible/);
});

test('le texte à copier ne déclare plus prête une fiche seulement confirmée dans l’historique', () => {
  const c = contexte();
  vm.runInContext(tableauSource.slice(tableauSource.indexOf('const joli ='), tableauSource.indexOf('let copieAnnonce =')), c);
  const historique = c.texteFicheTiktok({ ...fiche(), lien: '/lien-fictif' });
  assert.match(historique, /Vérifie-la et valide-la ici/);
  assert.doesNotMatch(historique, /Ton annonce :/);
  assert.match(c.texteFicheTiktok({ ...fiche(), profil_valide: true, lien: '/lien-fictif' }), /Ton annonce :/);
});

function carteValidation(d) {
  const c = contexte();
  vm.runInContext(completerSource.slice(completerSource.indexOf('export function carteValider('), completerSource.indexOf('export function cartePause(')).replace(/^export /gm, ''), c);
  return c.carteValider(d);
}
const annonceLiee = (extra = {}) => ({ ref: 601, fiche_ref: 5012, status: 'a_verifier', nb_photos: 2, medias: [{ kind: 'photo' }, { kind: 'photo' }], ...extra });

test('validation admin : les réservations ne sont pas annoncées reçues et la vérification reste possible sur un ancien profil publié', () => {
  for (const photos of [undefined, { nombre: null, etat: 'reception_a_verifier' }, { nombre: null, etat: 'indisponibles' }]) {
    const html = carteValidation({ annonces: [annonceLiee({ status: 'publiee' })], fiches: [{ ref: 5012, photos }] });
    assert.match(html, /La réception des 2 photos reste à vérifier avant validation/);
    assert.match(html, /Vérifier et valider ce profil/);
    assert.doesNotMatch(html, / disabled|ont été reçues|Il manque/);
  }
});

test('validation admin : seuls les compteurs serveur de la bonne fiche font foi, hors fiche inchangé', () => {
  for (const nombre of [0, 1]) {
    const html = carteValidation({ annonces: [annonceLiee()], fiches: [{ ref: 5012, photos: { nombre, etat: 'manquantes' } }] });
    assert.match(html, new RegExp(`Il manque ${2 - nombre} photo`)); assert.match(html, / disabled/);
    assert.doesNotMatch(html, /ont été reçues/);
  }
  const recues = carteValidation({ annonces: [annonceLiee({ nb_photos: 0, medias: [] })], fiches: [{ ref: 5012, photos: { nombre: 2, etat: 'a_verifier' } }] });
  assert.match(recues, /Les 2 photos ont été reçues/); assert.doesNotMatch(recues, / disabled/);
  const autre = carteValidation({ annonces: [annonceLiee()], fiches: [{ ref: 5013, photos: { nombre: 2, etat: 'validees' } }] });
  assert.match(autre, /Vérifier et valider ce profil/); assert.doesNotMatch(autre, /ont été reçues/);
  const classique = carteValidation({ annonces: [annonceLiee({ fiche_ref: null, nb_photos: 0, medias: [] })] });
  assert.match(classique, /Vérifie les informations et les photos avant de valider/); assert.doesNotMatch(classique, / disabled|Vérifier et valider/);
});

test('validation de réception inconnue : le bouton attend le serveur et son refus ne devient pas un succès', async () => {
  for (const ok of [true, false]) {
    const clics = [], statut = { textContent: '' }, appels = [], recharges = [];
    const c = contexte({ document: { addEventListener(type, fn) { if (type === 'click') clics.push(fn); } } });
    vm.runInContext(completerSource.slice(completerSource.indexOf('export function monterCompleter('), completerSource.indexOf('// « Créer un profil »')).replace(/^export /gm, ''), c);
    let terminer;
    const attente = new Promise((resolve) => { terminer = resolve; });
    c.monterCompleter({ appel: async (b) => { appels.push(b); await attente; if (!ok) throw { code: 'photos_requises' }; return { ok: true, status: 'publiee' }; }, recharger: async (ref) => recharges.push(ref) });
    const bouton = { disabled: false, dataset: { validerProfil: '601' }, parentElement: { querySelector: () => statut } };
    const demande = clics[1]({ target: { closest: () => bouton } });
    assert.equal(statut.textContent, 'Validation…'); assert.equal(bouton.disabled, true);
    terminer(); await demande;
    assert.equal(appels.length, 1); assert.equal(appels[0].action, 'annonce_admin_valider'); assert.equal(appels[0].ref, 601); assert.equal(appels[0].forcer, false);
    assert.equal(statut.textContent, ok ? 'Validé ✓.' : 'Pas validé. Réessaie.');
    assert.deepEqual(recharges, ok ? [601] : []);
  }
});
