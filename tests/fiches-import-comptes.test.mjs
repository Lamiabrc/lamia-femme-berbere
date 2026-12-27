import test from 'node:test';
import assert from 'node:assert/strict';
import { verifierFichesImportAvecCompte } from '../lib/annonces.mjs';

const A = '10000000-0000-4000-8000-000000000001';
const B = '10000000-0000-4000-8000-000000000002';
const ligne = (outil_id, extra = {}) => ({ outil_id, genre: 'femme', profil: 'Un profil de recette.', recherche: 'Une relation sérieuse.', ...extra });
const fiche = (outil_id, ref = 5001, user_id = null) => ({ outil_id, ref, user_id });
const annonce = (extra = {}) => ({ ref: 21, user_id: A, status: 'a_verifier', fiche_ref: null, outil_id: null, ...extra });

function monde({ fiches = [], annonces = [], comptes = [A], lire, auth } = {}) {
  const lectures = [], appels = [], utilisateurs = new Set(comptes);
  const ctx = {
    read: async chemin => {
      lectures.push(chemin);
      if (lire) return lire(chemin);
      const u = new URL(chemin, 'https://fixture.test');
      assert.equal(u.searchParams.get('limit'), '500');
      assert.equal(u.searchParams.get('order'), 'ref');
      const source = u.pathname.endsWith('/profils_outil') ? fiches : u.pathname.endsWith('/annonces') ? annonces : null;
      assert.ok(source, 'Seules les sources de profils attendues peuvent être lues.');
      const debut = Number(u.searchParams.get('offset'));
      return structuredClone(source.slice(debut, debut + 500));
    },
    call: async (chemin, options) => {
      appels.push(chemin);
      assert.equal(options, undefined, 'Le précontrôle ne doit jamais écrire.');
      assert.match(chemin, /^\/auth\/v1\/admin\/users\//);
      const id = decodeURIComponent(chemin.split('/').pop());
      if (auth) return auth(id);
      return utilisateurs.has(id) ? Response.json({ id }) : Response.json({ error: 'not_found' }, { status: 404 });
    },
  };
  return { ctx, lectures, appels, utilisateurs, verifier: rows => verifierFichesImportAvecCompte(rows, ctx) };
}

test('un ancien import de 343 fiches supprimées sans compte ne peut en recréer aucune', async () => {
  const m = monde(), rows = Array.from({ length: 343 }, (_, n) => ligne(`ancien-sans-compte-${n}`));
  const r = await m.verifier(rows);
  assert.equal(r.recus, 343); assert.deepEqual(r.acceptes, []); assert.equal(r.ignores.length, 343);
  assert.ok(r.ignores.every(x => x.motif === 'compte_requis'));
  assert.equal(new Set(r.ignores.map(x => x.outil_id)).size, 343);
  assert.equal(m.appels.length, 0);
});

test('un propriétaire Auth réel déjà lié côté serveur autorise la fiche et remplace les identifiants client', async () => {
  const m = monde({ fiches: [fiche('fiche-liee', 5001, A)] });
  const r = await m.verifier([ligne('fiche-liee', { ref: 99999, user_id: B })]);
  assert.equal(r.acceptes.length, 1); assert.equal(r.acceptes[0].user_id, A);
  assert.equal(Object.hasOwn(r.acceptes[0], 'ref'), false);
  assert.deepEqual(r.ignores, []); assert.equal(m.appels.length, 1);
});

test('une fiche sans UUID direct reste admissible via une annonce liée par fiche_ref ou outil_id', async () => {
  for (const lien of [{ fiche_ref: 5001 }, { outil_id: 'fiche-liee' }]) {
    const m = monde({ fiches: [fiche('fiche-liee')], annonces: [annonce(lien)] });
    const r = await m.verifier([ligne('fiche-liee')]);
    assert.equal(r.acceptes[0]?.user_id, A); assert.equal(r.ignores.length, 0);
  }
});

test('une annonce déjà publiée ou en attente peut autoriser sa représentation outil, une annonce retirée ne le peut pas', async () => {
  for (const status of ['a_verifier', 'publiee', 'retiree', 'refusee']) {
    const m = monde({ annonces: [annonce({ status })] });
    const r = await m.verifier([ligne('site-annonce-21')]);
    assert.equal(r.acceptes.length, ['a_verifier', 'publiee'].includes(status) ? 1 : 0);
    if (r.ignores.length) assert.equal(r.ignores[0].motif, 'compte_requis');
  }
});

test('ni un UUID de compte réel ni une référence fournis par le client ne créent un lien serveur', async () => {
  const m = monde();
  const r = await m.verifier([ligne('inconnue', { user_id: A, ref: 5001 })]);
  assert.deepEqual(r.acceptes, []);
  assert.deepEqual(r.ignores, [{ outil_id: 'inconnue', motif: 'compte_requis' }]);
  assert.equal(m.appels.length, 0);
});

test('un UUID serveur dont le compte Auth a disparu ne suffit pas à autoriser l’import', async () => {
  const m = monde({ fiches: [fiche('ancienne', 5001, B)], comptes: [] });
  const r = await m.verifier([ligne('ancienne')]);
  assert.equal(r.acceptes.length, 0); assert.equal(r.ignores[0].motif, 'compte_requis');
  assert.equal(m.appels.length, 1);
});

test('deux propriétaires réels incompatibles sont signalés, un ancien UUID supprimé n’ajoute pas de propriétaire', async () => {
  const sources = { fiches: [fiche('ambigue', 5001, A)], annonces: [annonce({ user_id: B, fiche_ref: 5001 })] };
  const ambigu = await monde({ ...sources, comptes: [A, B] }).verifier([ligne('ambigue')]);
  assert.deepEqual(ambigu.acceptes, []);
  assert.deepEqual(ambigu.ignores, [{ outil_id: 'ambigue', motif: 'comptes_ambigus' }]);
  const unSeul = await monde(sources).verifier([ligne('ambigue')]);
  assert.equal(unSeul.acceptes[0]?.user_id, A);
});

test('les identifiants outil dupliqués dans le lot ou dans la source sont rejetés sans écriture', async () => {
  const lot = await monde({ fiches: [fiche('double', 5001, A)] }).verifier([ligne('double'), ligne('double')]);
  assert.equal(lot.acceptes.length, 0); assert.equal(lot.ignores.length, 2);
  assert.ok(lot.ignores.every(x => x.motif === 'identifiant_ambigu'));
  const source = await monde({ fiches: [fiche('double', 5001, A), fiche('double', 5002, A)] }).verifier([ligne('double')]);
  assert.deepEqual(source.acceptes, []); assert.equal(source.ignores[0].motif, 'identifiant_ambigu');
});

test('une panne Auth, un JSON illisible ou un autre compte retourné bloque tout le précontrôle', async () => {
  for (const auth of [
    async () => Response.json({}, { status: 503 }),
    async () => { throw new Error('reseau'); },
    async () => Response.json({ id: B }),
    async () => new Response('{', { status: 200, headers: { 'Content-Type': 'application/json' } }),
  ]) {
    const m = monde({ fiches: [fiche('protegee', 5001, A)], auth });
    await assert.rejects(m.verifier([ligne('protegee')]));
  }
});

test('une source de profils indisponible ou illisible ne devient jamais un import vide réussi', async () => {
  for (const lire of [async () => { throw new Error('lecture'); }, async () => ({}), async () => [null]]) {
    const m = monde({ lire });
    await assert.rejects(m.verifier([ligne('protegee')]));
    assert.equal(m.appels.length, 0);
  }
});

test('les deux sources sont lues après la première page et jusqu’à la fin même aux bornes exactes de 500', async () => {
  const fiches = Array.from({ length: 1000 }, (_, n) => fiche(`source-${n}`, 5001 + n));
  const annonces = Array.from({ length: 1000 }, (_, n) => annonce({ ref: n + 1, outil_id: `annonce-${n}` }));
  annonces.at(-1).fiche_ref = fiches.at(-1).ref;
  const m = monde({ fiches, annonces });
  const r = await m.verifier([ligne(fiches.at(-1).outil_id)]);
  assert.equal(r.acceptes[0]?.user_id, A);
  for (const table of ['profils_outil', 'annonces']) {
    const offsets = m.lectures.filter(p => p.startsWith(`/rest/v1/${table}?`)).map(p => Number(new URL(p, 'https://fixture.test').searchParams.get('offset')));
    assert.deepEqual(offsets, [0, 500, 1000]);
  }
});

test('les comptes Auth sont relus à chaque nouvel import, sans réutiliser un droit devenu périmé', async () => {
  const m = monde({ fiches: [fiche('une', 5001, A), fiche('deux', 5002, A)] });
  const rows = [ligne('une'), ligne('deux')];
  assert.equal((await m.verifier(rows)).acceptes.length, 2);
  m.utilisateurs.delete(A);
  const apresSuppression = await m.verifier(rows);
  assert.equal(apresSuppression.acceptes.length, 0);
  assert.ok(apresSuppression.ignores.every(x => x.motif === 'compte_requis'));
  assert.equal(m.appels.length, 2, 'Un appel Auth partagé dans chaque lot, mais une nouvelle lecture au lot suivant.');
});
