import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../public/matchs-a-relayer.js', import.meta.url), 'utf8');
const { carteMatchARelayer, lienReseauRelais, monterMatchsARelayer } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

const demande = {
  id: 'demande-1', created_at: '2026-12-16T15:00:00Z', transmis_at: null,
  demandeur: { ref: 207, description: 'Une femme de 45 ans, vivant en France.', prenom: 'Prénom privé', telephone: '0612345678' },
  cible: { ref: 100001, raison: 'sans_compte', reseau: 'TikTok', lien: 'https://www.tiktok.com/@destinataire' },
  message: 'Un profil n° 207 s’intéresse à toi. Une femme de 45 ans, vivant en France.',
};

test('la carte décrit le demandeur et ouvre le réseau du destinataire', () => {
  const html = carteMatchARelayer(demande);
  assert.match(html, /profil n° 207 s’intéresse à la fiche n° 100001/);
  assert.match(html, /https:\/\/www\.tiktok\.com\/@destinataire/);
  assert.match(html, /Ouvrir son TikTok/);
  assert.match(html, /Une femme de 45 ans/);
  assert.doesNotMatch(html, /Prénom privé|0612345678/);
  assert.match(html, /Copier le message/);
  assert.match(html, /J’ai transmis/);
});

test('texte et attributs ne permettent pas une injection dans la carte', () => {
  const html = carteMatchARelayer({ ...demande, id: '" onclick="alert(1)', message: '</textarea><script>alert(1)</script>', demandeur: { ref: '<img src=x>', description: '<b>Texte</b>' }, cible: { ...demande.cible, lien: 'javascript:alert(1)', reseau: '<img src=x>' } });
  assert.doesNotMatch(html, /<script>|<img|href="javascript:/);
  assert.match(html, /&lt;\/textarea&gt;/);
  assert.match(html, /Son TikTok manque/);
});

test('un réseau manquant garde le message disponible et une transmission se marque par demande', () => {
  const html = carteMatchARelayer({ ...demande, cible: { ...demande.cible, lien: '' }, transmis_at: '2026-12-16T16:00:00Z' });
  assert.match(html, /Copier le message/);
  assert.match(html, /Son TikTok manque/);
  assert.match(html, /Remettre à transmettre/);
  assert.match(html, /Transmission notée/);
});

test('seuls les liens HTTPS des réseaux reconnus sont ouverts', () => {
  for (const lien of ['javascript:alert(1)', 'https://tiktok.com.evil.example/@x', 'https://user:pass@www.tiktok.com/@x', 'http://www.tiktok.com/@x']) assert.equal(lienReseauRelais(lien), '');
  assert.equal(lienReseauRelais('https://www.tiktok.com/@x'), 'https://www.tiktok.com/@x');
  assert.equal(lienReseauRelais('https://instagram.com/x'), 'https://instagram.com/x');
});

test('la navigation demande une page de vingt puis remet le filtre historique à la première page', async () => {
  const element = () => ({ innerHTML: '', textContent: '', checked: false, listeners: {}, addEventListener(nom, fn) { this.listeners[nom] = fn; }, setAttribute() {}, contains() { return false; }, after() {}, scrollIntoView() {} });
  const liste = element(), statut = element(), tout = element(), nav = element(), actualiser = element();
  const noeuds = { '[data-matchs-relayer-liste]': liste, '[data-matchs-relayer-statut]': statut, '[data-matchs-relayer-tout]': tout, '[data-matchs-relayer-actualiser]': actualiser };
  const racine = { ...element(), querySelector: (s) => noeuds[s], querySelectorAll: () => [], createElement: () => nav };
  const appels = [];
  const ui = monterMatchsARelayer({ racine, appel: async (b) => {
    appels.push(b);
    return { ok: true, total: 45, total_a_transmettre: 43, total_filtres: b.inclure_transmis ? 45 : 43, offset: b.offset, demandes: Array.from({ length: 20 }, (_, i) => ({ ...demande, id: `demande-${b.offset + i}`, demandeur: { ref: b.offset + i + 1, description: 'Présentation anonyme.' } })) };
  } });
  await ui.charger();
  assert.deepEqual(appels[0], { action: 'annonce_matchs_a_relayer', offset: 0, limite: 20, inclure_transmis: false });
  assert.equal((liste.innerHTML.match(/data-match-relai="/g) || []).length, 20);
  assert.match(nav.innerHTML, /Demandes 1 à 20 sur 43/);
  assert.match(statut.textContent, /43 demandes à transmettre · 2 déjà transmises/);
  const page = { disabled: false, dataset: { matchRelaiPage: 'suivante' } };
  await racine.listeners.click({ target: { closest: (s) => s === '[data-match-relai-page]' ? page : null } });
  assert.equal(appels.at(-1).offset, 20);
  assert.match(nav.innerHTML, /Demandes 21 à 40 sur 43/);
  tout.checked = true;
  tout.listeners.change();
  await new Promise(setImmediate);
  assert.deepEqual(appels.at(-1), { action: 'annonce_matchs_a_relayer', offset: 0, limite: 20, inclure_transmis: true });
  assert.match(nav.innerHTML, /Demandes 1 à 20 sur 45/);
  ui.effacer();
  assert.equal(liste.innerHTML, '');
  assert.equal(nav.innerHTML, '');
});
