import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAnnonces } from '../lib/annonces.mjs';
import { FORMULES } from '../content/abonnements.mjs';

const DATE = '2026-12-27T12:00:00.000Z';
const uid = n => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const aid = n => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const profil = (n, genre, test = false, extra = {}) => ({
  id: aid(n), ref: n, user_id: uid(n), email: `cohorte-${n}@example.invalid`, genre, test,
  status: 'publiee', en_match: false, visible_anonyme: true, anonyme_ok: true,
  birth_date: '1990-01-01', pays: 'France', age_min: 18, age_max: 99,
  profil: 'Une présentation de démonstration.', recherche: 'Une relation sérieuse.', situation: 'celibataire',
  matching: { religion: 'islam', niveauEtudeCategorie: 'bac', situation: 'celibataire' },
  submitted_at: DATE, published_at: DATE, ...extra,
});
const fiche = (ref, n) => ({ ref, user_id: uid(n), outil_id: `fixture-${ref}`, genre: 'homme', age: 36,
  pays: 'France', visible: true, confirme_at: DATE, retire_at: null, pause_at: null, updated_at: DATE });
function morceaux(s) {
  const out = []; let profondeur = 0, courant = '';
  for (const c of s) {
    if (c === '(') profondeur++;
    if (c === ')') profondeur--;
    if (c === ',' && !profondeur) { out.push(courant); courant = ''; } else courant += c;
  }
  if (courant) out.push(courant);
  return out;
}
function monde({ sourceTest = true, cibleTest = false, formule = 'decouverte' } = {}) {
  const annonces = [profil(11, 'femme', sourceTest), profil(21, 'homme', cibleTest),
    profil(31, 'homme', false, { visible_anonyme: false, fiche_ref: 100031 }),
    profil(41, 'homme', true, { visible_anonyme: false, fiche_ref: 100041 })];
  const fichiers = annonces.flatMap(a => [1, 2].map(n => ({ id: `${a.id}-${n}`, annonce_id: a.id, kind: 'photo', storage_path: `${a.id}/photo-${n}.jpg`, mime: 'image/jpeg' })));
  for (const a of annonces) a.photos_moderation = { reception_photos: { ids: fichiers.filter(f => f.annonce_id === a.id).map(f => f.id), verifie_at: DATE } };
  const db = { annonces, profils_outil: [fiche(100031, 31), fiche(100041, 41)], annonce_files: fichiers,
    annonce_interets: [], annonce_passes: [], discussions: [], blocages: [], propositions: [], scores_outil: [],
    platform_settings: [], abonnements: [], formules_offertes: [], achats_unite: [], push_subscriptions: [],
    declarations_sincerite: [{ user_id: uid(11) }] };
  const lectures = [], ecritures = [], alertes = [], courriels = [], credits = [];
  let panne = () => false;
  const valeur = (r, cle) => cle.split('.').reduce((v, k) => v?.[k], r);
  const condition = (r, s) => {
    if (s.startsWith('or(')) return morceaux(s.slice(3, -1)).some(c => condition(r, c));
    if (s.startsWith('and(')) return morceaux(s.slice(4, -1)).every(c => condition(r, c));
    const m = s.match(/^([a-z_.]+)\.(not\.is|is|eq|neq|in|ilike|gte|lte)\.(.*)$/);
    assert.ok(m, `Filtre non géré : ${s}`);
    const [, cle, op, v] = m, x = valeur(r, cle);
    if (op === 'is') return x == null;
    if (op === 'not.is') return x != null;
    if (op === 'in') return v.slice(1, -1).split(',').map(s => s.replace(/^"|"$/g, '')).includes(String(x));
    if (op === 'ilike') return String(x ?? '').toLowerCase() === v.toLowerCase();
    if (op === 'neq') return String(x) !== v;
    if (op === 'gte') return x != null && String(x) >= v;
    if (op === 'lte') return x != null && String(x) <= v;
    return String(x) === v;
  };
  const selection = path => {
    const u = new URL(path, 'https://fixture.invalid'), table = u.pathname.replace('/rest/v1/', '');
    let rows = [...(db[table] || [])];
    if (table === 'annonce_interets') rows = rows.map(r => ({ ...r, annonces: db.annonces.find(a => a.id === r.demandeur_id) }));
    for (const [k, v] of u.searchParams) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(k)) continue;
      rows = rows.filter(r => condition(r, ['or', 'and'].includes(k) ? `${k}${v}` : `${k}.${v}`));
    }
    const ordre = u.searchParams.get('order');
    if (ordre) { const [cle, sens] = ordre.split('.'); rows.sort((a, b) => String(a[cle] || '').localeCompare(String(b[cle] || '')) * (sens === 'desc' ? -1 : 1)); }
    const offset = Number(u.searchParams.get('offset')) || 0, limite = Number(u.searchParams.get('limit')) || rows.length;
    return { table, rows: rows.slice(offset, offset + limite) };
  };
  const read = async path => {
    lectures.push(path); if (panne(path)) throw new Error('lecture de cohorte indisponible');
    return structuredClone(selection(path).rows);
  };
  const insert = async (table, row) => {
    ecritures.push({ table, row: structuredClone(row) });
    const r = { id: aid(100 + ecritures.length), created_at: DATE, ...row };
    (db[table] ||= []).push(r); return r;
  };
  const call = async (path, o = {}) => {
    if (path.startsWith('/auth/v1/admin/users/')) return Response.json({ id: path.split('/').pop(), email: 'fixture@example.invalid' });
    if (o.method === 'POST') return Response.json([await insert(new URL(path, 'https://fixture.invalid').pathname.split('/').pop(), JSON.parse(o.body))]);
    if (o.method === 'DELETE') {
      ecritures.push({ path, method: 'DELETE' }); const { table, rows } = selection(path);
      db[table] = db[table].filter(r => !rows.some(x => x.id === r.id)); return Response.json(rows);
    }
    ecritures.push({ path, method: o.method }); return Response.json([]);
  };
  const ctx = { env: { COEUR_ANIME_PAYANT_ACTIVE: 'true' }, user: { id: uid(11), email: annonces[0].email, app_metadata: {}, email_confirmed_at: DATE }, admin: false,
    read, call, insert, patch: async (table, filtre, row) => { ecritures.push({ table, filtre, row }); return { ok: true }; },
    now: () => new Date(DATE), ipHash: 'fixture', formuleDe: async () => formule,
    abonnementDe: async () => ({ unites: { coeur_message: 3 } }),
    consommerCredit: async (...args) => { credits.push(args); return 'credit-fixture'; }, rendreCredit: async () => true,
    email: async (...args) => { courriels.push(args); return true; }, alerter: async x => alertes.push(x) };
  const agir = async (action, body = {}) => { const r = await handleAnnonces(action, body, ctx); return { status: r.status, ...await r.json() }; };
  return { db, ctx, agir, lectures, ecritures, credits, alertes, courriels, panne: fn => { panne = fn; } };
}
const sansEffet = m => {
  assert.equal(m.ecritures.length, 0); assert.equal(m.credits.length, 0);
  assert.equal(m.alertes.length, 0); assert.equal(m.courriels.length, 0);
};

test('liste test et recherche par numéro : aucune fiche du live ni annonce réelle, identité du mode sûre', async t => {
  const avant = globalThis.fetch; globalThis.fetch = async () => Response.json([]); t.after(() => { globalThis.fetch = avant; });
  const m = monde({ sourceTest: true, cibleTest: true });
  const r = await m.agir('annonce_swipe_liste');
  assert.equal(r.status, 200); assert.equal(r.mode_test, true); assert.equal(r.ma_ref, 11);
  assert.deepEqual(r.profils.map(p => p.ref), [21]);
  assert.equal(m.lectures.some(p => p.startsWith('/rest/v1/profils_outil?visible=eq.true')), false);
  const cherche = await m.agir('annonce_swipe_chercher', { ref: 100031 });
  assert.equal(cherche.status, 404); assert.equal(cherche.error, 'profil_indisponible');
  const exact = await m.agir('annonce_swipe_chercher', { ref: 21 }); assert.equal(exact.status, 200);
});

test('liste réelle : profils réels et fiches valides conservés, fiche liée à un compte test exclue', async t => {
  const avant = globalThis.fetch; globalThis.fetch = async () => Response.json([]); t.after(() => { globalThis.fetch = avant; });
  const m = monde({ sourceTest: false, cibleTest: false });
  const r = await m.agir('annonce_swipe_liste');
  assert.equal(r.status, 200); assert.equal(r.mode_test, false); assert.equal(r.ma_ref, 11);
  assert.deepEqual(r.profils.map(p => p.ref).sort((a, b) => a - b), [21, 100031]);
});

test('liste et recherche excluent une ancienne référence de l’ancienne cohorte du compte dans les deux sens', async t => {
  const avant = globalThis.fetch; globalThis.fetch = async () => Response.json([]); t.after(() => { globalThis.fetch = avant; });
  for (const sourceTest of [true, false]) {
    const m = monde({ sourceTest, cibleTest: sourceTest });
    m.db.annonces.push(profil(22, 'homme', !sourceTest, { user_id: uid(21), submitted_at: '2026-12-28T12:00:00.000Z' }));
    const liste = await m.agir('annonce_swipe_liste');
    assert.equal(liste.status, 200); assert.equal(liste.mode_test, sourceTest);
    assert.equal(liste.profils.some(p => p.ref === 21), false, 'La référence ancienne ne doit pas rester visible dans son ancienne cohorte.');
    assert.equal(liste.profils.some(p => p.ref === 22), false, 'Le profil courant de l’autre cohorte ne doit pas apparaître non plus.');
    const cherche = await m.agir('annonce_swipe_chercher', { ref: 21 });
    assert.equal(cherche.status, 404); assert.equal(cherche.error, 'profil_indisponible');
  }
});

test('les choix OUI et NON entre cohortes opposées ne créent ni passe, intérêt, crédit ou notification', async () => {
  for (const sourceTest of [true, false]) for (const choix of ['oui', 'non']) {
    const m = monde({ sourceTest, cibleTest: !sourceTest });
    const r = await m.agir('annonce_swipe', { ref: 21, choix, coeur_anime: true, message: 'Mot de démonstration' });
    assert.equal(r.status, 404); assert.equal(r.error, 'profil_indisponible');
    assert.equal(r.ok, undefined); assert.equal(m.db.annonce_interets.length, 0); assert.equal(m.db.annonce_passes.length, 0);
    sansEffet(m);
  }
});

test('les fiches du live sont refusées au test et une fiche de compte test est refusée au réel avant tout crédit', async () => {
  for (const [sourceTest, ref] of [[true, 100031], [false, 100041]]) for (const choix of ['oui', 'non']) {
    const m = monde({ sourceTest });
    const r = await m.agir('annonce_swipe', { ref, choix, coeur_anime: true });
    assert.equal(r.status, 404); assert.equal(r.error, 'profil_indisponible'); sansEffet(m);
  }
});

test('le bouton intérêt historique ne contourne pas la séparation des cohortes', async () => {
  for (const sourceTest of [true, false]) {
    const m = monde({ sourceTest, cibleTest: !sourceTest }); delete m.ctx.env.COEUR_ANIME_PAYANT_ACTIVE;
    const r = await m.agir('annonce_interet', { ref: 21 });
    assert.equal(r.status, 404); assert.equal(r.error, 'profil_indisponible'); sansEffet(m);
  }
});

test('un retour sur un historique de l’autre cohorte ne supprime ni ne restaure le choix', async () => {
  for (const sourceTest of [true, false]) {
    const m = monde({ sourceTest, cibleTest: !sourceTest });
    const passe = { id: aid(80), demandeur_id: aid(11), cible_ref: 21, created_at: DATE }; m.db.annonce_passes.push(passe);
    const r = await m.agir('annonce_swipe_annuler', { ref: 21 });
    assert.equal(r.status, 404); assert.equal(r.error, 'profil_indisponible');
    assert.deepEqual(m.db.annonce_passes, [passe]); sansEffet(m);
  }
});

test('une panne de lecture de la cohorte ne devient ni autorisation ni faux succès', async () => {
  const m = monde({ sourceTest: false, cibleTest: true });
  m.panne(path => path.includes('ref=eq.21') && path.includes('select=ref,test'));
  const r = await m.agir('annonce_swipe', { ref: 21, choix: 'oui', coeur_anime: true });
  assert.equal(r.status, 503); assert.equal(r.error, 'temporary_failure'); sansEffet(m);
});

test('une référence supprimée du site ou de l’outil ne produit aucun choix, débit ou retour confirmé', async () => {
  for (const sourceTest of [true, false]) for (const ref of [999, 100999]) for (const action of ['oui', 'non', 'retour', 'interet']) {
    const m = monde({ sourceTest });
    const passe = { id: aid(85), demandeur_id: aid(11), cible_ref: ref, created_at: DATE }; m.db.annonce_passes.push(passe);
    const r = action === 'retour' ? await m.agir('annonce_swipe_annuler', { ref })
      : action === 'interet' ? await m.agir('annonce_interet', { ref })
      : await m.agir('annonce_swipe', { ref, choix: action, coeur_anime: true });
    assert.equal(r.status, 404, `${sourceTest}/${ref}/${action}`); assert.equal(r.error, 'profil_indisponible');
    assert.equal(r.ok, undefined); assert.deepEqual(m.db.annonce_passes, [passe]); sansEffet(m);
  }
});

test('une ancienne référence suit la cohorte du profil courant, y compris pour un retour ou une réinvitation payante', async () => {
  for (const sourceTest of [true, false]) for (const action of ['oui', 'non', 'retour', 'relance']) {
    const m = monde({ sourceTest, cibleTest: sourceTest });
    m.db.annonces.push(profil(22, 'homme', !sourceTest, { user_id: uid(21), submitted_at: '2026-12-28T12:00:00.000Z' }));
    m.db.annonce_passes.push({ id: aid(81), demandeur_id: aid(11), cible_ref: 21, created_at: DATE });
    m.db.annonce_interets.push({ id: aid(82), demandeur_id: aid(11), cible_ref: 21, statut: 'pas_compatible', reponse: 'non', reciproque: false, via: 'swipe', created_at: DATE });
    const avant = structuredClone({ passes: m.db.annonce_passes, interets: m.db.annonce_interets });
    const r = action === 'retour' ? await m.agir('annonce_swipe_annuler', { ref: 21 })
      : action === 'relance' ? await m.agir('annonce_relancer', { ref: 21, message: 'Une invitation de démonstration' })
      : await m.agir('annonce_swipe', { ref: 21, choix: action, coeur_anime: true });
    assert.equal(r.status, 404, `${sourceTest}/${action}`); assert.equal(r.error, 'profil_indisponible');
    assert.deepEqual({ passes: m.db.annonce_passes, interets: m.db.annonce_interets }, avant); sansEffet(m);
  }
});

test('répondre à un ancien intérêt croisé, vers son annonce ou sa fiche liée, ne crée aucun accord ni notification', async () => {
  for (const sourceTest of [true, false]) for (const alias of [false, true]) for (const reponse of ['oui', 'non']) {
    const m = monde({ sourceTest, cibleTest: !sourceTest });
    if (alias) m.db.profils_outil.push({ ...fiche(100011, 11), genre: 'femme' });
    const interet = { id: aid(90), demandeur_id: aid(21), cible_ref: alias ? 100011 : 11, statut: 'a_traiter', reponse: null, reciproque: false, via: 'swipe', created_at: DATE };
    m.db.annonce_interets.push(interet);
    const avant = structuredClone(m.db.annonce_interets);
    const r = await m.agir('annonce_repondre_interet', { id: interet.id, reponse });
    assert.equal(r.status, 404, `${sourceTest}/${alias}/${reponse}`); assert.equal(r.error, 'profil_indisponible');
    assert.deepEqual(m.db.annonce_interets, avant); sansEffet(m);
  }
});

test('les NON d’une même cohorte restent autorisés et les quotas de consultation ne changent pas', async t => {
  const avant = globalThis.fetch; globalThis.fetch = async () => Response.json([]); t.after(() => { globalThis.fetch = avant; });
  for (const sourceTest of [true, false]) {
    const m = monde({ sourceTest, cibleTest: sourceTest });
    const r = await m.agir('annonce_swipe', { ref: 21, choix: 'non' });
    assert.equal(r.status, 200); assert.equal(r.ok, true);
    assert.deepEqual(m.db.annonce_passes.map(p => p.cible_ref), [21]); assert.equal(m.credits.length, 0);
  }
  for (const [id, limite] of [['decouverte', 1], ['passion', 3], ['prestige', 6]]) {
    const m = monde({ sourceTest: true, cibleTest: true, formule: id });
    const r = await m.agir('annonce_swipe_liste');
    assert.equal(r.status, 200); assert.deepEqual(r.quota, { limite: null, restants: null });
    assert.equal(r.matchs.limite, limite);
    assert.equal(FORMULES.find(f => f.id === id).swipesJour, null);
  }
});
