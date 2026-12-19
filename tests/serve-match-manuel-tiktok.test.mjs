import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { creerServeurMatchManuelTiktok } from './serve-match-manuel-tiktok.mjs';

test('fixture HTTP locale : vrai tableau et vrai générateur, sans transport externe ni écriture de match sans compte', async () => {
  const serveur = creerServeurMatchManuelTiktok(); serveur.listen(0, '127.0.0.1'); await once(serveur, 'listening');
  const origine = `http://127.0.0.1:${serveur.address().port}`;
  const api = async (b, params = '') => {
    const r = await fetch(`${origine}/api/confidences/${params}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
    return { status: r.status, ...await r.json() };
  };
  try {
    const page = await fetch(`${origine}/tableau-de-bord/`), html = await page.text();
    assert.match(html, /data-detail-matcher/); assert.match(html, /data-detail-tiktok/); assert.match(html, /RECETTE LOCALE/);
    assert.match(page.headers.get('content-security-policy'), /connect-src 'self'/);
    const module = await (await fetch(`${origine}/tableau.js`)).text();
    assert.match(module, /match-manuel-tiktok\.js/);
    const refus = await api({ action: 'outil_matcher', a: 61997, b: 169 });
    assert.equal(refus.status, 409); assert.equal(refus.error, 'pas_de_compte'); assert.equal(refus.relais_possible, true);
    const compatibles = await api({ action: 'match_direct_compatibles', ref: 61997 });
    assert.equal(compatibles.status, 200); assert.equal(compatibles.cible.ref, 61997);
    assert.deepEqual(compatibles.compatibles.map((p) => p.ref), [169]); assert.deepEqual(compatibles.unCritere, []);
    for (const [a, b] of [[61997, 169], [61997, 61998], [169, 170]]) {
      const r = await api({ action: 'match_direct_message_tiktok', a, b });
      assert.equal(r.status, 200); assert.equal(r.mode, 'preparation_manuelle'); assert.equal(r.discussion, null);
      assert.deepEqual(r.notifications, []); assert.deepEqual(r.messages.map((m) => m.pour), [a, b]);
      for (const m of r.messages) { assert.match(m.texte, /proposition à confirmer/); assert.match(m.tiktok, /^https:\/\/www\.tiktok\.com\/@/); }
    }
    const sansReseau = await api({ action: 'match_direct_message_tiktok', a: 61997, b: 169 }, '?reseau=absent');
    assert.equal(sansReseau.messages[0].tiktok, null); assert.equal(sansReseau.messages[0].sans_compte, true);
    const panne = await api({ action: 'match_direct_message_tiktok', a: 61997, b: 169 }, '?recette=erreur');
    assert.equal(panne.status, 503);
    const stats = await (await fetch(`${origine}/recette-etat`)).json();
    assert.deepEqual(stats.ecritures, []); assert.deepEqual(stats.discussionsSimulees, []); assert.equal(stats.emails, 0); assert.equal(stats.push, 0); assert.equal(stats.reseauServeurBloque, 0);
  } finally { serveur.closeAllConnections(); await new Promise((ok) => serveur.close(ok)); }
});
