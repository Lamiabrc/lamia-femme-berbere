import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../public/tableau.js', import.meta.url), 'utf8');

test('actualiser les actions ne recharge plus les relances des anciennes fiches sans compte', async () => {
  const debut = source.indexOf('async function aFaire()'), fin = source.indexOf('// Carrés « À faire maintenant »', debut);
  const statut = { textContent: '' }, bouton = { disabled: false }, appels = [], peints = [];
  const contexte = vm.createContext({ token: 'fixture-admin', actionsEnCours: false, dernierAFaire: null,
    $: (q) => q === '[data-actions-statut]' ? statut : q === '[data-actions-actualiser]' ? bouton : {},
    fetch: async (_url, init) => { appels.push(JSON.parse(init.body).action); return Response.json({ ok: true, a_faire: { commandes: 1 } }); },
    peindreAFaireCarres: (d) => peints.push(d), peindreCarte() {}, peindreSignalements() {}, chargerPhotosAValider: async () => {}, heureActualisation: () => '12:00' });
  vm.runInContext(source.slice(debut, fin), contexte);
  await contexte.aFaire();
  assert.deepEqual(appels, ['annonce_a_faire']);
  assert.equal(peints[0].commandes, 1);
  assert.match(statut.textContent, /actualisées à 12:00/);
  const avant = peints.length;
  contexte.fetch = async () => Response.json({ error: 'temporary_failure' }, { status: 503 });
  await contexte.aFaire();
  assert.equal(peints.length, avant); assert.match(statut.textContent, /Actualisation indisponible/);
});

test('les anciens compteurs de relance sont ignorés et les actions des comptes existants restent visibles', () => {
  const debut = source.indexOf('function peindreAFaireCarres('), fin = source.indexOf("document.addEventListener('click'", debut);
  const box = { dataset: {}, innerHTML: '' }, contexte = vm.createContext({ $: () => box, esc: String, photosEnAttente: new Set() });
  vm.runInContext(source.slice(debut, fin), contexte);
  contexte.peindreAFaireCarres({ relances: { n: 37, coeurs: 100 }, fiches_refs: [701], commandes: 2 });
  assert.doesNotMatch(box.innerHTML, /inviter|relancer|data-afaire-relances|100 cœurs/);
  assert.match(box.innerHTML, /data-voir-ref="701"/); assert.match(box.innerHTML, /commande/);
});

test('la fiche du membre garde les demandes exploitables et retire les rappels vers les fiches sans compte', () => {
  const debut = source.indexOf('function demandesMembre('), fin = source.indexOf("document.addEventListener('click'", debut);
  const contexte = vm.createContext({ esc: String });
  vm.runInContext(source.slice(debut, fin), contexte);
  const html = contexte.demandesMembre({ ref: 207, demandes: { envoyees: 1, bloquees: [{ autre: 301, raison: 'plein:301' }], fiches_sans_compte: [99999] } });
  assert.match(html, /#profil-301/); assert.match(html, /Demandes bloquées/);
  assert.doesNotMatch(html, /99999|sans compte|TikTok/);
});

test('l’entrée de création ouvre le grand formulaire avec le choix obligatoire d’un compte', () => {
  const debut = source.indexOf('const ANCIENS ='), fin = source.indexOf("document.addEventListener('click'", debut);
  const panneaux = ['accueil', 'comptes', 'creer-profil'].map((panel) => ({ dataset: { panel }, hidden: true })), appels = [];
  const contexte = vm.createContext({ document: { body: { dataset: {} } },
    $$: (q) => q === '[data-panel]' ? panneaux : [], $: () => null, menuPlus: () => null, surOrdi: { matches: false },
    history: { replaceState: (_s, _t, hash) => appels.push(['adresse', hash]) }, comptes: null,
    chargerComptes: () => appels.push(['comptes']), fichesAdmin: { ouvrirCreation: () => appels.push(['creation']) }, fermerCompte() {}, chargerAlertes() {}, scrollTo() {} });
  vm.runInContext(source.slice(debut, fin), contexte);
  contexte.ouvrir('creer-profil');
  assert.equal(panneaux.find((p) => p.dataset.panel === 'comptes').hidden, true);
  assert.equal(panneaux.find((p) => p.dataset.panel === 'creer-profil').hidden, false);
  assert.deepEqual(appels, [['adresse', '#creer-profil'], ['creation']]);
});
