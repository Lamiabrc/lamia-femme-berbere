import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// 1er janv. 2027 : sur Android, le retour de la galerie relance SIGNED_IN ; le profil ne doit pas être redessiné pendant le choix des photos.
const source = (await readFile(new URL('../src/espace.js', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const debut = source.indexOf('let choixPhotoJusqua'), fin = source.indexOf('const sessionFraiche');
const ecouteur = source.slice(source.indexOf('let compteAffiche = null;'));

function monter({ champ = true, selecteurs = [] } = {}) {
  const box = { querySelector: (s) => (s === '[data-ajout-medias], [data-remplacement-fichier]' ? champ : selecteurs.some((x) => s.includes(x))) ? {} : null };
  let rendus = 0, auth;
  const f = new Function('$', 'supabase', 'synchroniserSessionEspace', 'effacerCouple', 'lireCouple', 'render', 'recovering',
    `${source.slice(debut, fin)}\n${ecouteur.slice(0, ecouteur.indexOf('\n});') + 4)}\nreturn { ouvrir() { choixPhotoJusqua = Date.now() + 1000; }, differe: () => renduDiffere };`);
  const outils = f(() => box, { auth: { onAuthStateChange: (fn) => { auth = fn; } } }, () => {}, () => {}, () => {}, () => { rendus++; }, false);
  return { ...outils, auth: (...a) => auth(...a), rendus: () => rendus };
}
const A = { user: { id: 'a' }, access_token: '1' };

test('galerie ouverte : le retour dans l’appli ne redessine pas le profil', () => {
  const m = monter(); m.auth('INITIAL_SESSION', A); m.ouvrir(); m.auth('SIGNED_IN', A);
  assert.equal(m.rendus(), 1); assert.equal(m.differe(), true);
});
test('photos choisies pas encore envoyées : jeton renouvelé sans rien effacer', () => {
  const m = monter({ selecteurs: ['[data-ajout-liste] li'] }); m.auth('INITIAL_SESSION', A); m.auth('TOKEN_REFRESHED', { ...A, access_token: '2' });
  assert.equal(m.rendus(), 1);
});
test('sans photo en cours, ou si le compte change, l’espace se redessine toujours', () => {
  const m = monter(); m.auth('INITIAL_SESSION', A); m.auth('SIGNED_IN', A); assert.equal(m.rendus(), 2);
  m.ouvrir(); m.auth('SIGNED_IN', { user: { id: 'b' }, access_token: '9' }); assert.equal(m.rendus(), 3);
  m.ouvrir(); m.auth('SIGNED_OUT', null); assert.equal(m.rendus(), 4);
});
