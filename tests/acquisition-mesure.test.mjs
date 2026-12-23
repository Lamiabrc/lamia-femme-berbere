import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import vm from 'node:vm';
import { handleAdmin } from '../lib/admin.mjs';
import * as mesure from '../public/mesure-acquisition.mjs';

const source = await readFile(new URL('../src/maison.js', import.meta.url), 'utf8');
const env = { SUPABASE_SERVICE_ROLE_KEY: 'cle-fictive' };
async function visite(body) {
  const lignes = [], appels = [];
  const r = await handleAdmin(new Request('https://fixture.invalid/api/admin', { method: 'POST', headers: { 'Content-Type': 'application/json', 'user-agent': 'Recette navigateur' }, body: JSON.stringify({ action: 'visit', path: '/rencontres/', ...body }) }), {
    env, fetcher: async (u, o = {}) => { appels.push(u); if (u.endsWith('/rest/v1/page_views')) lignes.push(JSON.parse(o.body)); return Response.json([]); },
  });
  return { status: r.status, resultat: await r.json(), lignes, appels };
}

test('API : un événement inconnu, vide ou non textuel ne crée aucune fausse vue', async () => {
  for (const event of ['inconnu', '', 'email@example.test', { event: 'achat' }, 12]) {
    const r = await visite({ event }); assert.equal(r.status, 200); assert.equal(r.resultat.ignore, true); assert.equal(r.appels.length, 0);
  }
  const page = await visite({}); assert.equal(page.lignes.length, 1); assert.equal(page.lignes[0].event, null);
});

test('API : tous les événements existants et les étapes de fiche sont des actions, pas des vues', async () => {
  for (const event of mesure.EVENEMENTS_MESURE) {
    assert.ok(event.length <= 40);
    const r = await visite({ event }); assert.equal(r.lignes.length, 1); assert.equal(r.lignes[0].event, event);
  }
});

test('les événements littéraux déjà émis par les sources du site sont tous reconnus', async () => {
  for (const nom of await readdir(new URL('../src/', import.meta.url))) {
    if (!/\.(js|mjs)$/.test(nom)) continue;
    const code = await readFile(new URL(`../src/${nom}`, import.meta.url), 'utf8');
    for (const m of code.matchAll(/lfbEvent(?:\?\.)?\(\s*'([^']+)'/g)) assert.equal(mesure.evenementMesure(m[1]), m[1], `${nom}: ${m[1]}`);
  }
});

test('API : chemins, sources et payload superflu ne transportent ni lien privé ni donnée de compte', async () => {
  const r = await visite({ path: '/rencontres/confirmer/?n=5012&t=JETON_PRIVE&email=adresse@example.test', event: 'fiche_infos_confirmees', utm: 'adresse@example.test', ref: 'https://facebook.com/exemple?t=JETON_PRIVE', birth_date: '1980-03-04', nom: 'NOM_PRIVE', ref_fiche: 5012 });
  assert.equal(r.lignes[0].path, '/rencontres/confirmer/'); assert.equal(r.lignes[0].source, 'facebook');
  assert.doesNotMatch(JSON.stringify(r.lignes), /5012|JETON_PRIVE|adresse@|1980|NOM_PRIVE|birth_date|ref_fiche/);
  assert.equal((await visite({ path: '/email%40example.test/' })).lignes.length, 0);
  assert.equal(mesure.sourceMesure('https://tiktok.com.piege.invalid'), 'autre');
  assert.equal(mesure.sourceMesure('https://tayri.app/mon-espace/?t=prive'), 'interne');
});

test('configuration tierce : seules les campagnes prévues passent et toutes les URL sont dépourvues de query', () => {
  const config = mesure.configurationMesure({ origin: 'https://tayri.app', pathname: '/rencontres/', search: '?utm_source=facebook&utm_medium=organic_social&utm_campaign=parcours_7j&utm_content=choix&t=PRIVE', referrer: 'https://www.facebook.com/page?email=prive' });
  assert.equal(config.page_location, 'https://tayri.app/rencontres/'); assert.equal(config.page_referrer, 'https://www.facebook.com');
  assert.equal(config.campaign_name, 'parcours_7j'); assert.equal(config.campaign_content, 'choix'); assert.doesNotMatch(JSON.stringify(config), /PRIVE|email|\?/);
  assert.deepEqual(mesure.campagneMesure('?utm_source=contact@example.test&utm_campaign=nom_prive&utm_content=5012'), {});
  for (const pathname of ['/rencontres/confirmer/', '/mon-espace/', '/en/rencontres/confirmer/', '/abonnement/merci/', '/confidences/', '/speed-dating/bal/', '/speed-dating/salle/', '/speed-dating/souhaits/', '/speed-dating/merci/', '/rencontres/visio/']) assert.equal(mesure.tagsTiersAutorises({ pathname }), false);
  assert.equal(mesure.tagsTiersAutorises({ pathname: '/', search: '?t=secret' }), false);
  assert.equal(mesure.tagsTiersAutorises({ pathname: '/', hash: '#access_token=secret' }), false);
  assert.equal(mesure.tagsTiersAutorises({ pathname: '/rencontres/', search: '?utm_source=facebook&utm_campaign=parcours_7j', hash: '#parcours' }), true);
  assert.equal(mesure.domaineMesure('tayri.app'), true); assert.equal(mesure.domaineMesure('lamia-femme-berbere.com.piege.invalid'), false);
});

function ecran({ hostname = 'tayri.app', pathname = '/rencontres/', search = '?utm_source=facebook&utm_campaign=parcours_7j', hash = '#parcours', consentement = 'non' } = {}) {
  const requetes = [], evenements = new Map(), cookies = new Map([['lfb-cookies', consentement]]), session = new Map(), scripts = [], tags = [];
  const location = { hostname, origin: `https://${hostname}`, pathname, search, hash };
  const document = { referrer: 'https://www.facebook.com/page?email=secret', cookie: '', addEventListener(type, fn) { evenements.set(type, [...(evenements.get(type) || []), fn]); },
    querySelector: () => null, createElement: () => ({ setAttribute() {}, querySelector: () => ({ addEventListener() {} }) }), body: { appendChild() {} }, head: { appendChild(s) { scripts.push(s.src); } } };
  const window = { gtag: (...args) => tags.push(args), fbq: (...args) => tags.push(args) };
  const c = vm.createContext({ ...mesure, URLSearchParams, URL, location, document, window, Date,
    sessionStorage: { getItem: (k) => session.get(k), setItem: (k, v) => session.set(k, v) }, localStorage: { getItem: (k) => cookies.get(k) },
    navigator: { sendBeacon(_u, blob) { requetes.push(JSON.parse(blob.texte)); return true; } }, Blob: class { constructor(parts) { this.texte = parts.join(''); } }, addEventListener() {} });
  return { c, window, requetes, evenements, cookies, location, document, session, scripts, tags };
}
const compteur = source.slice(source.indexOf('(function visite()'), source.indexOf('// ---------------------------------------------------------------- prix du Hall'));
const analytics = source.slice(source.indexOf('(function analytics()'), source.indexOf('// ---------------------------------------------------------------- menu « La Maison »'));

test('vrai compteur navigateur : Tayri fonctionne, source initiale conservée et refus cookies respecté pour les tiers', () => {
  const e = ecran(); vm.runInContext(compteur, e.c);
  assert.equal(e.requetes.length, 1); assert.equal(e.requetes[0].utm, 'facebook');
  e.location.search = ''; e.document.referrer = 'https://tayri.app/';
  e.window.lfbEvent('fiche_email_valide'); assert.equal(e.requetes[1].utm, 'facebook'); assert.equal(e.tags.length, 0);
  e.window.lfbEvent('inconnu'); assert.equal(e.requetes.length, 2);
  e.cookies.set('lfb-cookies', 'oui'); e.window.lfbEvent('parcours_lamia_choisi'); assert.equal(e.tags.length, 1);
  e.cookies.set('lfb-cookies', 'non'); e.window.lfbEvent('parcours_libre_choisi'); assert.equal(e.tags.length, 1);
  assert.doesNotMatch(JSON.stringify(e.requetes), /secret|email=|referrer|\?/);
});

test('vraie délégation CTA : un clic Lamia ou choix libre compte une seule action', () => {
  const e = ecran(); vm.runInContext(compteur, e.c); const clic = e.evenements.get('click')[0];
  clic({ target: { closest: () => ({ textContent: 'Continuer', getAttribute: () => '/profils-par-lamia/', matches: (s) => s.startsWith('[data-cta-parcours-lamia]') }) } });
  clic({ target: { closest: () => ({ textContent: 'Je découvre les profils', getAttribute: () => '/rencontres/swipe/', matches: (s) => s === '.lamia-parcours-carte' }) } });
  assert.deepEqual(e.requetes.map((r) => r.event).filter(Boolean), ['parcours_lamia_choisi', 'parcours_libre_choisi']);
});

test('vrais tags : aucun chargement sur lien personnel, paramètres privés ou refus de consentement', () => {
  for (const options of [{ pathname: '/rencontres/confirmer/', search: '?n=5012&t=SECRET', consentement: 'oui' }, { pathname: '/', search: '?email=prive', consentement: 'oui' }, { consentement: 'non' }]) {
    const e = ecran(options); e.window.gtag = undefined; e.window.fbq = undefined; vm.runInContext(analytics, e.c); assert.equal(e.scripts.length, 0);
  }
  const e = ecran({ consentement: 'oui' }); e.window.gtag = undefined; e.window.fbq = undefined; vm.runInContext(analytics, e.c);
  assert.equal(e.scripts.length, 1); const config = e.window.dataLayer.find((args) => args[0] === 'config')[2];
  assert.equal(config.page_location, 'https://tayri.app/rencontres/'); assert.equal(config.campaign_name, 'parcours_7j'); assert.doesNotMatch(JSON.stringify(config), /\?|secret|email/);
  const publique = { pathname: '/', search: '', hash: '' };
  assert.equal(mesure.pixelMesureAutorise(publique, 'https://tayri.app/rencontres/confirmer/?t=secret'), false);
  assert.equal(mesure.pixelMesureAutorise(publique, 'https://www.facebook.com/'), true);
  const simple = ecran({ search: '', hash: '', consentement: 'oui' }); simple.document.referrer = 'https://www.facebook.com/'; simple.window.gtag = undefined; simple.window.fbq = undefined;
  vm.runInContext(analytics, simple.c); assert.equal(simple.scripts.length, 2);
});
