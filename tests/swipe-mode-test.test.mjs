import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = (await readFile(new URL('../src/swipe.js', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
function fonction(nom) {
  const debut = source.indexOf(`function ${nom}(`), fin = source.indexOf('\n}', debut);
  assert.ok(debut >= 0 && fin > debut, `Fonction swipe introuvable : ${nom}`);
  return source.slice(source.slice(debut - 6, debut) === 'async ' ? debut - 6 : debut, fin + 2);
}

function page(extra = {}) {
  const messages = [], appels = [], bandeau = { innerHTML: '' }, compteur = { textContent: '' };
  const zone = { innerHTML: '', lastElementChild: {} }, boutons = { hidden: true }, abonnement = { hidden: true, innerHTML: '' };
  const contexte = vm.createContext({
    modeTest: false, maRef: null, choisi: { nombre: 0, refs: [] }, matchs: { actifs: 0, limite: null, formule: 'decouverte' },
    creditsCoeur: 0, achatCoeurActif: false, profilInvisible: false, aCompleterSwipe: [],
    quota: { limite: null, restants: null }, tous: [], profils: [], chargeFait: true,
    dejaCharge: true, enRecharge: false, tourAnnonce: false, tour: 1, coeurs: 0,
    bandeau, compteur, zone, window: {}, esc: (v) => String(v ?? ''), bandeauPrivileges: () => '', boutonEssai: () => '', essaiPassion: false,
    document: { querySelector: (s) => s === '[data-swipe-boutons]' ? boutons : s === '[data-swipe-abo]' ? abonnement : null },
    message: (html) => messages.push(html), recharger: () => appels.push('recharger'),
    carte: (p) => `<article data-profil="${p.ref}"></article>`, glisser: () => appels.push('glisser'),
    toast: () => appels.push('toast'), vibrer: () => appels.push('vibrer'),
    ...extra,
  });
  for (const nom of ['appliquerModeProfil', 'infos', 'plusDeProfilsAujourdhui', 'afficher', 'boutonAbo']) vm.runInContext(fonction(nom), contexte);
  return { contexte, messages, appels, bandeau, compteur, zone, boutons, abonnement };
}

test('le mode test dépend du booléen serveur strict et la référence reste un entier sûr positif', () => {
  const p = page();
  p.contexte.appliquerModeProfil({ mode_test: true, ma_ref: 15 });
  assert.equal(p.contexte.modeTest, true); assert.equal(p.contexte.maRef, 15);
  for (const flag of [false, 'true', 1, null, undefined]) {
    p.contexte.appliquerModeProfil({ mode_test: flag, ma_ref: 15 });
    assert.equal(p.contexte.modeTest, false);
  }
  for (const ref of [0, -1, 1.5, '15', null, undefined, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, {}]) {
    p.contexte.appliquerModeProfil({ mode_test: true, ma_ref: ref });
    assert.equal(p.contexte.modeTest, true); assert.equal(p.contexte.maRef, null);
  }
  p.contexte.appliquerModeProfil({ mode_test: true, ma_ref: Number.MAX_SAFE_INTEGER });
  assert.equal(p.contexte.maRef, Number.MAX_SAFE_INTEGER);
  p.contexte.appliquerModeProfil({});
  assert.equal(p.contexte.modeTest, false); assert.equal(p.contexte.maRef, null);
});

test('les informations identifient le mode test sans le présenter comme une pile réelle', () => {
  const p = page({ tous: [{ ref: 22 }], profils: [{ ref: 22 }] });
  p.contexte.appliquerModeProfil({ mode_test: true, ma_ref: 15 });
  p.contexte.infos();
  assert.match(p.bandeau.innerHTML, /Mode test · Mon profil n°\s?15/);
  assert.match(p.bandeau.innerHTML, /profils (?:de )?test compatibles/i);
  assert.doesNotMatch(p.bandeau.innerHTML, /Tu as vu tous les profils|De nouveaux profils arrivent chaque jour/);
  p.contexte.appliquerModeProfil({ mode_test: false, ma_ref: 15 });
  p.contexte.infos();
  assert.doesNotMatch(p.bandeau.innerHTML, /Mode test|profils (?:de )?test compatibles/i);
});

test('une pile test vide se termine explicitement sans rechargement, paiement ou fin réelle', () => {
  for (const tous of [[], [{ ref: 22 }]]) {
    const p = page({ tous, profils: [], quota: { limite: 10, restants: 0 } });
    p.contexte.appliquerModeProfil({ mode_test: true, ma_ref: 15 });
    p.contexte.afficher();
    assert.equal(p.messages.length, 1);
    assert.match(p.messages[0], /<h2>Aucun profil test compatible disponible pour le moment<\/h2>/);
    assert.doesNotMatch(p.messages[0], /abonnement|formule|quota|aujourd’hui|aujourd'hui|minuit|demain|Tu as vu tous les profils|Suivre mes demandes/i);
    assert.equal(p.appels.filter((a) => a === 'recharger').length, 0);
    assert.doesNotMatch(p.bandeau.innerHTML, /Tu as vu tous les profils|De nouveaux profils arrivent chaque jour/);
  }
});

test('une fin de pile normale conserve son parcours et son rechargement', () => {
  const p = page({ enRecharge: true });
  p.contexte.appliquerModeProfil({ mode_test: false, ma_ref: 15 });
  p.contexte.afficher();
  assert.match(p.messages[0], /Tu as vu tous les profils pour le moment/);
  assert.doesNotMatch(p.messages[0], /profil test/i);
  p.contexte.enRecharge = false;
  p.contexte.afficher();
  assert.equal(p.appels.filter((a) => a === 'recharger').length, 1);
});

test('une limite absente ne crée ni plafond quotidien ni invitation à payer', () => {
  const profil = { ref: 22 }, p = page({ tous: [profil], profils: [profil], quota: { limite: null, restants: 0 } });
  p.contexte.afficher();
  assert.deepEqual(p.messages, []);
  assert.match(p.zone.innerHTML, /data-profil="22"/);
  assert.deepEqual(p.appels, ['glisser']);
  assert.doesNotMatch(p.bandeau.innerHTML, /par jour|aujourd’hui|aujourd'hui|Plus de profils|abonnement/);
});

test('le message de limite reprend celle du serveur sans ancien forfait ou remise à zéro inventée', () => {
  const profil = { ref: 22 }, p = page({ tous: [profil], profils: [profil], quota: { limite: 17, restants: 0 } });
  p.contexte.afficher();
  assert.equal(p.messages.length, 1);
  assert.match(p.messages[0], /17/);
  assert.doesNotMatch(p.messages[0], /30 profils|Cœur|minuit|compteur repart|sans limite/i);
  assert.equal(p.appels.includes('glisser'), false);
});

test('la CTA abonnement déjà visible disparaît lors du passage en mode test', () => {
  const p = page();
  p.contexte.boutonAbo('decouverte', false);
  assert.equal(p.abonnement.hidden, false);
  assert.match(p.abonnement.innerHTML, /abonnement/);
  p.contexte.appliquerModeProfil({ mode_test: true, ma_ref: 15 });
  p.contexte.boutonAbo('decouverte', false);
  assert.equal(p.abonnement.hidden, true);
});

test('la limite de matchs délègue au rendu central avec les seules informations serveur typées', async () => {
  const appels = [], rendus = [], fenetres = [];
  const discussions = [{ id: 'ouvert', ouverte: true }, { id: 'termine', ouverte: true, dematch: true }, { id: 'ferme', ouverte: false }];
  const contexte = vm.createContext({
    infosAbo: { formule: 'decouverte', algerie: false, places: 6 },
    api: async (body) => { appels.push(JSON.parse(JSON.stringify(body))); return { discussions }; },
    matchPleinHtml: (ouverts, abo) => { rendus.push({ ouverts: [...ouverts], abo: JSON.parse(JSON.stringify(abo)) }); return '<div>Rendu central des matchs</div>'; },
    fenetre: (html) => { fenetres.push(html); return 'fenetre-centrale'; },
    vibrer: () => {}, signalerSession: () => false, toast: () => { throw new Error('Une réponse valide ne doit pas produire d’erreur'); },
  });
  vm.runInContext(fonction('limiteAtteinte'), contexte);
  vm.runInContext(fonction('quotaAtteint'), contexte);
  assert.equal(await contexte.quotaAtteint({ formule: 'prestige', algerie: true }), 'fenetre-centrale');
  assert.deepEqual(appels, [{ action: 'annonce_discussions' }]);
  assert.deepEqual(rendus[0], { ouverts: [discussions[0]], abo: { formule: 'prestige', algerie: true, places: 6 } });
  assert.match(fenetres[0], /Rendu central des matchs/);
  assert.doesNotMatch(fenetres[0], /5\s?€|10\)|une place de match en plus/i);
  await contexte.quotaAtteint({ formule: 29, algerie: 'false' });
  assert.deepEqual(rendus[1].abo, rendus[0].abo);
});
