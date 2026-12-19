import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { CAMPAGNE_PARCOURS } from '../lib/notification-parcours.mjs';

const code = (await readFile(new URL('../public/notification-parcours-admin.js', import.meta.url), 'utf8')).replace(/^export /gm, '');
const contexte = vm.createContext({}); vm.runInContext(code, contexte);
const bilan = (extra = {}) => ({ existe: true, total: 3, comptes: 3, acceptee: 0, echec: 0, expiree: 0, ignoree: 0, en_cours: 0, incertaine: 0, a_traiter: 3, ...extra });
const apercu = (extra = {}) => ({ ok: true, notification: CAMPAGNE_PARCOURS, audience: { appareils: 3, comptes: 3, exclus: { actus_refusees: 1 } }, campagne: bilan({ existe: false, total: 0, comptes: 0, a_traiter: 0 }), push_configure: true, ...extra });
const differer = () => { let resolve; const promise = new Promise((ok) => { resolve = ok; }); return { promise, resolve }; };

function ecran(appel, confirmer = () => true) {
  const elements = new Map(), attributs = new Map();
  for (const nom of ['apercu', 'envoi', 'reessayer', 'contenu', 'statut']) elements.set(`[data-notif-parcours-${nom}]`, { disabled: false, hidden: false, innerHTML: '', textContent: '', ecouteurs: new Map(), addEventListener(type, fn) { this.ecouteurs.set(type, fn); } });
  const carte = { querySelector: (s) => elements.get(s), setAttribute: (k, v) => attributs.set(k, v) };
  const ui = contexte.monterNotificationParcours({ appel, confirmer, racine: { querySelector: () => carte } });
  const el = (nom) => elements.get(`[data-notif-parcours-${nom}]`);
  return { ui, el, attributs, clic: (nom) => el(nom).ecouteurs.get('click')() };
}

test('console : aucun appel automatique, prévisualisation obligatoire et annulation avant envoi respectée', async () => {
  const appels = [], e = ecran(async (b) => { appels.push(b); return apercu(); }, () => false);
  assert.equal(appels.length, 0); assert.equal(e.el('envoi').disabled, true);
  await e.clic('apercu'); assert.equal(appels.length, 1); assert.equal(e.el('envoi').disabled, false);
  assert.match(e.el('contenu').innerHTML, /Choisis ton parcours sur TAYRI/);
  assert.match(e.el('contenu').innerHTML, /3 appareils, 3 comptes/);
  assert.match(e.el('contenu').innerHTML, /\/rencontres\/#parcours/);
  await e.clic('envoi'); assert.equal(appels.length, 1);
});

test('console : doubles clics bloqués, lots successifs seulement pour les nouveaux destinataires', async () => {
  const attente = differer(), appels = []; let envois = 0;
  const e = ecran(async (b) => {
    appels.push(structuredClone(b));
    if (b.action === 'annonce_parcours_push_apercu') return apercu();
    envois++; return envois === 1 ? attente.promise : { ok: true, campagne: bilan({ acceptee: 3, a_traiter: 0 }), lot: 1 };
  });
  await e.clic('apercu'); const demande = e.clic('envoi'); await Promise.resolve();
  assert.equal(e.el('envoi').disabled, true); await e.clic('envoi'); assert.equal(envois, 1);
  attente.resolve({ ok: true, campagne: bilan({ acceptee: 2, a_traiter: 1 }), lot: 2 }); await demande;
  assert.equal(envois, 2); assert.equal(e.el('envoi').disabled, true);
  assert.ok(appels.slice(1).every((b) => b.confirmer === CAMPAGNE_PARCOURS.id && b.reessayer === false));
  assert.match(e.el('contenu').innerHTML, /ne prouve ni l’affichage ni la lecture/);
});

test('console : reprise explicite limitée à un lot, sans boucle automatique des échecs', async () => {
  const appels = [], e = ecran(async (b) => {
    appels.push(structuredClone(b));
    return b.action === 'annonce_parcours_push_apercu'
      ? apercu({ campagne: bilan({ echec: 2, incertaine: 1, a_traiter: 0 }) })
      : { ok: true, campagne: bilan({ echec: 2, incertaine: 1, a_traiter: 0 }), lot: 2 };
  });
  await e.clic('apercu'); assert.equal(e.el('reessayer').hidden, false); await e.clic('reessayer');
  assert.equal(appels.length, 2); assert.equal(appels[1].reessayer, true);
  assert.match(e.el('contenu').innerHTML, /incertain/);
});

test('console : déconnexion invalide une prévisualisation tardive et ne laisse aucun bouton d’envoi actif', async () => {
  const attente = differer(), e = ecran(() => attente.promise);
  const demande = e.clic('apercu'); e.ui.effacer(); attente.resolve(apercu()); await demande;
  assert.equal(e.el('contenu').innerHTML, ''); assert.equal(e.el('envoi').disabled, true);
  assert.equal(e.el('reessayer').hidden, true);
});
