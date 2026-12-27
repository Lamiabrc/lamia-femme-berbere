import test from 'node:test';
import assert from 'node:assert/strict';
import { enCacheHorodate } from '../lib/cache.mjs';
import { handleAnnonces } from '../lib/annonces.mjs';

test('le cache conserve la date du calcul malgré l’avancement de l’horloge fournie', async () => {
  const cle = Symbol('date stable');
  let date = '2026-12-26T10:00:00.000Z', calculs = 0, horodatages = 0;
  const calcul = async () => ({ total: ++calculs });
  const now = () => { horodatages++; return new Date(date); };
  const premier = await enCacheHorodate(cle, calcul, 60e3, now);
  date = '2026-12-26T11:00:00.000Z';
  const suivant = await enCacheHorodate(cle, calcul, 60e3, now);
  assert.deepEqual(premier, { valeur: { total: 1 }, calcule_at: '2026-12-26T10:00:00.000Z' });
  assert.strictEqual(suivant, premier);
  assert.equal(calculs, 1);
  assert.equal(horodatages, 1);
});

test('un cache expiré recalcule la valeur et sa date sans attente réelle', async () => {
  const cle = Symbol('expiration');
  let date = '2026-12-26T10:00:00.000Z', calculs = 0;
  const calcul = async () => ++calculs;
  const now = () => new Date(date);
  const premier = await enCacheHorodate(cle, calcul, 0, now);
  date = '2026-12-26T10:01:00.000Z';
  const suivant = await enCacheHorodate(cle, calcul, 0, now);
  assert.deepEqual(premier, { valeur: 1, calcule_at: '2026-12-26T10:00:00.000Z' });
  assert.deepEqual(suivant, { valeur: 2, calcule_at: '2026-12-26T10:01:00.000Z' });
  assert.equal(calculs, 2);
});

test('null et undefined ne sont ni horodatés ni conservés', async () => {
  for (const valeur of [null, undefined]) {
    const cle = Symbol('absence');
    let calculs = 0;
    const calcul = async () => { calculs++; return valeur; };
    const now = () => { throw new Error('Une absence ne doit pas recevoir de date'); };
    assert.equal(await enCacheHorodate(cle, calcul, 60e3, now), null);
    assert.equal(await enCacheHorodate(cle, calcul, 60e3, now), null);
    assert.equal(calculs, 2);
  }
});

test('une erreur de calcul n’est pas conservée et une tentative ultérieure peut réussir', async () => {
  const cle = Symbol('erreur');
  let calculs = 0;
  const calcul = async () => { calculs++; throw new Error('indisponible'); };
  const now = () => new Date('2026-12-26T10:00:00.000Z');
  await assert.rejects(enCacheHorodate(cle, calcul, 60e3, now), /indisponible/);
  await assert.rejects(enCacheHorodate(cle, calcul, 60e3, now), /indisponible/);
  assert.equal(calculs, 2);
  const succes = await enCacheHorodate(cle, async () => 'rétabli', 60e3, now);
  assert.deepEqual(succes, { valeur: 'rétabli', calcule_at: '2026-12-26T10:00:00.000Z' });
});

test('les valeurs définies 0 et false restent des résultats de calcul valides pour le helper', async () => {
  for (const valeur of [0, false]) {
    const cle = Symbol('valeur définie');
    let calculs = 0;
    const calcul = async () => { calculs++; return valeur; };
    const now = () => new Date('2026-12-26T10:00:00.000Z');
    assert.equal((await enCacheHorodate(cle, calcul, 60e3, now)).valeur, valeur);
    assert.equal((await enCacheHorodate(cle, calcul, 60e3, now)).valeur, valeur);
    assert.equal(calculs, 1);
  }
});

test('le cockpit refuse une lecture manquée puis expose les statistiques intactes et la date réellement cachée', async () => {
  let date = '2026-12-26T10:00:00.000Z', appels = 0;
  let reponse = () => Response.json(null);
  const call = async (path, options) => {
    appels++;
    assert.equal(path, '/rest/v1/rpc/cockpit_stats');
    assert.deepEqual(options, { method: 'POST', body: '{}' });
    return reponse();
  };
  const contexte = { env: {}, admin: true, now: () => new Date(date), call };
  const agir = async (admin = true) => {
    const r = await handleAnnonces('annonce_cockpit_stats', {}, { ...contexte, admin });
    return { status: r.status, body: await r.json() };
  };
  assert.deepEqual(await agir(false), { status: 403, body: { error: 'forbidden' } });
  assert.equal(appels, 0);
  assert.deepEqual(await agir(), { status: 502, body: { error: 'lecture' } });
  reponse = () => Response.json({ error: 'rpc' }, { status: 503 });
  assert.deepEqual(await agir(), { status: 502, body: { error: 'lecture' } });
  assert.equal(appels, 2);
  const stats = { inscrits: 42, actifs: 19, series: [{ jour: '2026-12-26', total: 3 }] };
  reponse = () => Response.json(stats);
  const premier = await agir();
  assert.deepEqual(premier, { status: 200, body: { ok: true, stats, calcule_at: date } });
  assert.equal(appels, 3);
  date = '2026-12-26T10:04:00.000Z';
  reponse = () => Response.json({ inscrits: 99 });
  assert.deepEqual(await agir(), premier);
  assert.equal(appels, 3);
});
