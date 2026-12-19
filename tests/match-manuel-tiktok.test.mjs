import test from 'node:test';
import assert from 'node:assert/strict';
import { actionMessageManuelTiktok } from '../lib/match-manuel-tiktok.mjs';
import { handleAnnonces, ageAu, sansContact, normLien } from '../lib/annonces.mjs';

const ADMIN = { id: 'admin', app_metadata: { role: 'admin' } };
const membre = (ref = 169, extra = {}) => ({ ref, id: `ann-${ref}`, user_id: `compte-${ref}`, status: 'a_verifier', prenom: 'Rima', genre: 'femme', birth_date: '1993-03-01', ville: 'Rennes', pays: 'France', profil: 'Je suis Rima, calme et sérieuse.', recherche: 'Un projet de mariage.', matching: { contactReseau: 'https://www.tiktok.com/@rima.fixture' }, test: false, ...extra });
const fiche = (ref = 61997, extra = {}) => ({ ref, user_id: null, prenom: 'Karim', pseudo: 'karim.secret', genre: 'homme', age: 38, ville: 'Lyon', pays: 'France', visible: false, confirme_at: null, profil: 'Karim aime la cuisine, écris à @karim.secret ou https://secret.invalid/x et karim@example.com.', recherche: 'Une relation sérieuse.', matching: {}, lien_reseau: null, ...extra });
const split = (s) => { const out = []; let profondeur = 0, morceau = ''; for (const c of s) { if (c === '(') profondeur++; if (c === ')') profondeur--; if (c === ',' && !profondeur) { out.push(morceau); morceau = ''; } else morceau += c; } if (morceau) out.push(morceau); return out; };
const condition = (row, s) => {
  if (s.startsWith('and(')) return split(s.slice(4, -1)).every((c) => condition(row, c));
  if (s.startsWith('or(')) return split(s.slice(3, -1)).some((c) => condition(row, c));
  const m = s.match(/^([a-z_]+)\.(not\.is|is|eq|in)\.(.*)$/s);
  assert.ok(m, `filtre de fixture non géré : ${s}`);
  const [, cle, op, valeur] = m;
  if (op === 'in') return valeur.slice(1, -1).split(',').includes(String(row[cle]));
  if (op === 'is') return valeur === 'null' ? row[cle] == null : String(row[cle]) === valeur;
  if (op === 'not.is') return row[cle] != null;
  return String(row[cle]) === valeur;
};
function fixture(initial = {}) {
  const db = { annonces: [membre()], profils_outil: [fiche()], contacts_lamia: [], blocages: [], discussions: [], annonce_interets: [], platform_settings: [], ...initial };
  const lectures = [], ecritures = [];
  const read = async (path) => {
    lectures.push(path);
    const url = new URL(path, 'https://fixture.invalid'), table = url.pathname.split('/').at(-1);
    let rows = db[table] || [];
    for (const [k, v] of url.searchParams) {
      if (['select', 'order', 'limit'].includes(k)) continue;
      rows = rows.filter((r) => condition(r, ['or', 'and'].includes(k) ? `${k}${v}` : `${k}.${v}`));
    }
    if (url.searchParams.has('limit')) rows = rows.slice(0, Number(url.searchParams.get('limit')));
    // Respecter les projections protège aussi contre une dépendance à un champ non lu en production.
    const champs = url.searchParams.get('select');
    return champs && champs !== '*' ? rows.map((r) => Object.fromEntries(champs.split(',').map((k) => [k, r[k]]))) : structuredClone(rows);
  };
  const interdit = async (...args) => { ecritures.push(args); throw Error('Aucun effet de bord attendu'); };
  const ctx = { admin: true, user: ADMIN, read, lienFiche: (ref) => `https://lamia-femme-berbere.com/rencontres/confirmer/?n=${ref}&t=prive-${ref}`, ageAu, sansContact, normLien, now: () => new Date('2026-12-19T12:00:00Z'), env: { SUPABASE_SERVICE_ROLE_KEY: 'fixture' }, call: interdit, insert: interdit, patch: interdit, email: interdit, alerter: interdit };
  const run = async (body = { a: 61997, b: 169 }, extra = {}, action) => {
    const response = action ? await handleAnnonces(action, body, { ...ctx, ...extra }) : await actionMessageManuelTiktok(body, { ...ctx, ...extra });
    return { status: response.status, ...await response.json() };
  };
  return { db, ctx, lectures, ecritures, run };
}

test('préparation manuelle : fiche privée non confirmée et membre à vérifier, sans faux intérêt ni effet de bord', async () => {
  const f = fixture(), avant = structuredClone(f.db);
  for (let n = 0; n < 2; n++) {
    const r = await f.run();
    assert.equal(r.status, 200); assert.equal(r.ok, true);
    assert.equal(r.mode, 'preparation_manuelle'); assert.equal(r.discussion, null); assert.deepEqual(r.notifications, []);
    assert.deepEqual(r.messages.map((m) => [m.pour, m.sans_compte]), [[61997, true], [169, false]]);
    assert.equal(r.messages[0].tiktok, null, 'ne pas deviner de compte TikTok depuis le prénom');
    assert.equal(r.messages[1].tiktok, 'https://www.tiktok.com/@rima.fixture');
    for (const m of r.messages) {
      assert.match(m.texte, /C’est une proposition à confirmer/);
      assert.match(m.texte, /aucun accord de ta part ni de l’autre personne n’est présumé/);
      assert.doesNotMatch(m.texte, /s’intéresse à ta fiche|a accepté|a dit oui|discussion est ouverte/);
    }
  }
  assert.deepEqual(f.db, avant); assert.deepEqual(f.ecritures, []);
});

test('chaque message contient seulement son propre lien et une description sans identité ni contact adverse', async () => {
  const f = fixture(), r = await f.run(), [pourFiche, pourMembre] = r.messages;
  assert.match(pourFiche.lien, /n=61997&t=prive-61997/);
  assert.equal(pourMembre.lien, 'https://lamia-femme-berbere.com/mon-espace/');
  assert.doesNotMatch(pourFiche.texte, /Rima|rima\.fixture/);
  assert.match(pourFiche.texte, /une femme de 33 ans/);
  assert.doesNotMatch(pourMembre.texte, /Karim|karim|secret\.invalid|prive-61997|confirmer\/\?n=61997/);
  assert.match(pourMembre.texte, /un homme de 38 ans/);
  assert.doesNotMatch(JSON.stringify(r), /compte-169|ann-169|birth_date|matching|note_lamia|email/);
});

test('deux fiches sans compte : deux liens privés distincts et TikTok seulement si connu pour son destinataire', async () => {
  const f = fixture({ annonces: [], profils_outil: [fiche(), fiche(61998, { prenom: 'Amina', genre: 'femme', lien_reseau: 'https://www.tiktok.com/@amina.fixture' })], contacts_lamia: [{ ref: 61997, reseau: 'tiktok', pseudo: 'karim.fixture' }] });
  const r = await f.run({ a: '61997', b: '61998' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.messages.map((m) => m.tiktok), ['https://www.tiktok.com/@karim.fixture', 'https://www.tiktok.com/@amina.fixture']);
  for (const [i, m] of r.messages.entries()) {
    assert.equal(m.sans_compte, true);
    assert.match(m.texte, new RegExp(`prive-${m.pour}`));
    assert.ok(!m.texte.includes(`prive-${r.messages[1 - i].pour}`));
    assert.ok(!m.texte.includes(r.messages[1 - i].tiktok));
  }
  assert.deepEqual(f.ecritures, []);
});

test('deux comptes : préparation disponible sans créer de demande ni de discussion', async () => {
  const f = fixture({ annonces: [membre(), membre(170, { prenom: 'Amine', genre: 'homme', matching: {} })], profils_outil: [] });
  const r = await f.run({ a: 169, b: 170 });
  assert.equal(r.status, 200); assert.ok(r.messages.every((m) => !m.sans_compte)); assert.deepEqual(f.ecritures, []);
});

test('double garde administratrice avant toute lecture, route réelle incluse', async () => {
  for (const extra of [{ admin: false }, { user: null }, { user: { id: 'membre', user_metadata: { role: 'admin' } } }]) {
    const f = fixture();
    assert.equal((await f.run(undefined, extra)).status, 403);
    assert.deepEqual(f.lectures, []);
  }
  const f = fixture();
  assert.equal((await f.run(undefined, {}, 'match_direct_message_tiktok')).status, 200);
});

test('numéros stricts et compte identique refusés', async () => {
  const f = fixture();
  for (const v of [0, -1, 1.5, '61997abc', true, null, {}, '1e3', 2147483648]) assert.equal((await f.run({ a: v, b: 169 })).status, 400);
  assert.equal((await f.run({ a: 169, b: '169' })).status, 400);
  assert.equal(f.lectures.length, 0);
  const autre = fixture({ profils_outil: [fiche(61997, { user_id: 'compte-169' })] });
  assert.equal((await autre.run()).error, 'numeros_invalides');
});

test('profils absents, retirés, effacés, bloqués, en pause, de test et mineurs refusés', async () => {
  assert.equal((await fixture({ profils_outil: [] }).run()).status, 404);
  for (const extra of [{ retire_at: 'date' }, { effacement_at: 'date' }, { bloque_at: 'date' }, { pause_at: 'date' }, { age: 17 }, { age: null }]) assert.equal((await fixture({ profils_outil: [fiche(61997, extra)] }).run()).error, 'profil_indisponible', JSON.stringify(extra));
  for (const extra of [{ status: 'retiree' }, { status: 'refusee' }, { test: true }, { pause_at: 'date' }, { bloque_at: 'date' }, { birth_date: '2010-01-01' }]) assert.equal((await fixture({ annonces: [membre(169, extra)] }).run()).error, 'profil_indisponible', JSON.stringify(extra));
});

test('blocages et dématchs dans les deux sens, y compris via une autre référence du compte', async () => {
  for (const table of ['blocages', 'discussions']) for (const inverse of [false, true]) {
    const row = table === 'blocages'
      ? { id: 'bloc', auteur_ref: inverse ? 61997 : 170, cible_ref: inverse ? 170 : 61997 }
      : { id: 'chat', a_ref: inverse ? 61997 : 170, b_ref: inverse ? 170 : 61997, dematch_at: 'date' };
    const f = fixture({ annonces: [membre(), membre(170, { user_id: 'compte-169' })], [table]: [row] });
    const r = await f.run();
    assert.equal(r.status, 409); assert.equal(r.error, 'paire_bloquee'); assert.deepEqual(f.ecritures, []);
  }
  const f = fixture({ annonces: [membre(), membre(170)], blocages: [{ auteur_ref: 170, cible_ref: 61997 }] });
  assert.equal((await f.run()).status, 200, 'un blocage sans rapport n’interdit pas la paire');
});

test('fiche liée à un compte test ou en pause : ne pas contourner le refus par son ancien numéro', async () => {
  for (const extra of [{ test: true }, { pause_at: 'date' }]) {
    const f = fixture({ annonces: [membre(), membre(170, extra)], profils_outil: [fiche(61997, { user_id: 'compte-170' })] });
    assert.equal((await f.run()).error, 'profil_indisponible');
  }
});

test('panne de lecture des profils, des contacts ou des blocages : refus fermé, aucun message partiel', async () => {
  for (const table of ['annonces', 'profils_outil', 'blocages', 'discussions', 'contacts_lamia']) {
    const f = fixture();
    const r = await f.run(undefined, { read: async (path) => { if (path.includes(`/${table}?`)) throw Error('panne'); return f.ctx.read(path); } });
    assert.equal(r.status, 503, table); assert.equal(r.messages, undefined); assert.deepEqual(f.ecritures, []);
  }
});

test('outil_matcher sans compte : refus avant toute écriture, même si un ancien oui existe déjà', async () => {
  for (const inverse of [false, true]) {
    const f = fixture({ annonce_interets: [{ id: 'ancien', demandeur_id: 'ann-169', cible_ref: 61997, statut: 'a_traiter', reponse: 'oui', via: 'lamia_main' }] });
    const avant = structuredClone(f.db);
    const r = await f.run({ a: inverse ? 169 : 61997, b: inverse ? 61997 : 169 }, {}, 'outil_matcher');
    assert.equal(r.status, 409); assert.equal(r.error, 'pas_de_compte'); assert.equal(r.relais_possible, true); assert.equal(r.ok, undefined);
    assert.deepEqual(f.ecritures, []); assert.deepEqual(f.db, avant);
  }
});

test('outil_matcher : deux fiches sans compte ne sont plus journalisées comme un match réussi', async () => {
  const f = fixture({ annonces: [], profils_outil: [fiche(), fiche(61998)] });
  const r = await f.run({ a: 61997, b: 61998 }, {}, 'outil_matcher');
  assert.equal(r.status, 409); assert.equal(r.error, 'pas_de_compte'); assert.equal(r.relais_possible, true);
  assert.equal(r.ok, undefined); assert.equal(r.hors_appli, undefined); assert.deepEqual(f.ecritures, []);
});

test('outil_matcher : une fiche liée au compte conserve le refus si la deuxième ne l’est pas', async () => {
  const f = fixture({ annonces: [membre(170)], profils_outil: [fiche(61997, { user_id: 'compte-170' }), fiche(61998)] });
  assert.equal((await f.run({ a: 61997, b: 61998 }, {}, 'outil_matcher')).relais_possible, true);
  assert.deepEqual(f.ecritures, []);
});
