import test from 'node:test';
import assert from 'node:assert/strict';
import { actionModeration, MESSAGE_BETA, offrirSiModerateur } from '../lib/moderateurs.mjs';
import { etatAbonnement } from '../lib/abonnements.mjs';
import { badgesProfil } from '../content/matching-options.mjs';

const lire = async (r) => ({ status: r.status, ...(await r.json()) });
function ctx({ user = null, admin = false, comptes = {} } = {}) {
  const db = { annonces: [{ ref: 10, fiche_ref: null }, { ref: 11, fiche_ref: null }], profils_outil: [], formules_offertes: [], beta_testeurs: [], moderateur_invitations: [] };
  const envoyes = [];
  const filtre = (url) => { const [p, q = ''] = url.replace('/rest/v1/', '').split('?'); const conds = q.split('&').filter((c) => !c.startsWith('select') && !c.startsWith('order') && !c.startsWith('limit')).map((c) => { const [k, ...v] = c.split('='); return [k, decodeURIComponent(v.join('=')).replace(/^eq\./, '')]; }); return [p, (l) => conds.every(([k, v]) => (v === 'not.is.null' ? l[k] != null : String(l[k]) === v))]; };
  return { db, envoyes, c: {
    read: async (u) => { const [t, f] = filtre(u); return (db[t] || []).filter(f); },
    insert: async (t, r) => { db[t].push({ statut: t === 'beta_testeurs' ? 'invite' : undefined, ...r }); },
    patch: async (t, q, o) => { const [, f] = filtre(`/rest/v1/${t}?${q}`); db[t].filter(f).forEach((l) => Object.assign(l, o)); },
    call: async (u, { method }) => { if (method === 'DELETE') { const [t, f] = filtre(u); db[t] = db[t].filter((l) => !f(l)); } return { ok: true }; },
    now: () => new Date('2026-11-04T12:00:00Z'), user, admin, alerter: async () => {}, refOutil: 100000,
    compteDeRef: async (r) => comptes[r] || null,
    prevenirMembre: async (m, msg) => { envoyes.push([m.email, msg.titre]); },
  } };
}

test('modérateur : badge et formule offerte, retirés ensemble', async () => {
  const { db, c } = ctx({ admin: true, comptes: { 10: { email: 'Ana@X.fr' } } });
  const r = await lire(await actionModeration('annonce_moderateur', { ref: 10, oui: true }, c));
  assert.equal(r.formule, 'passion');
  assert.ok(db.annonces[0].moderateur_at);
  assert.deepEqual(db.formules_offertes.map((o) => [o.email, o.formule]), [['ana@x.fr', 'passion']]);
  await actionModeration('annonce_moderateur', { ref: 10, oui: false }, c);
  assert.equal(db.annonces[0].moderateur_at, null);
  assert.equal(db.formules_offertes.length, 0);
});

test('modérateur sans compte : badge tout de suite, formule au rattachement', async () => {
  const { db, c } = ctx({ admin: true });
  db.profils_outil.push({ ref: 100001 });
  const r = await lire(await actionModeration('annonce_moderateur', { ref: 100001, oui: true }, c));
  assert.equal(r.formule, null);
  assert.ok(db.profils_outil[0].moderateur_at);
  assert.equal(db.formules_offertes.length, 0);
  assert.equal(await offrirSiModerateur(c, 100001, 'Bo@x.fr'), true);
  assert.deepEqual(db.formules_offertes.map((o) => [o.email, o.ref]), [['bo@x.fr', 100001]]);
  assert.equal(await offrirSiModerateur(c, 100002, 'c@x.fr'), false);
});

test('seule Lamia gère les modérateurs et les invitations', async () => {
  const { c } = ctx({ user: { email: 'a@b.fr' } });
  for (const a of ['annonce_moderateur', 'annonce_moderateurs', 'annonce_beta_inviter', 'annonce_beta_liste']) assert.equal((await actionModeration(a, { ref: 10, refs: [10] }, c)).status, 403);
});

test('bêta : invitation unique, puis accord avec adresse', async () => {
  const { db, envoyes, c } = ctx({ admin: true, comptes: { 10: { email: 'ana@x.fr' } } });
  const r = await lire(await actionModeration('annonce_beta_inviter', { refs: [10, 10, 11] }, c));
  assert.deepEqual([r.invites, r.sansCompte], [[10], [11]]);
  assert.deepEqual(envoyes, [['ana@x.fr', MESSAGE_BETA.titre]]);
  assert.deepEqual((await lire(await actionModeration('annonce_beta_inviter', { refs: [10] }, c))).deja, [10]);
  const moi = { ...c, admin: false, user: { email: 'ANA@x.fr' } };
  assert.equal((await actionModeration('annonce_beta_repondre', { oui: true, adresse: 'pasbon' }, moi)).status, 400);
  await actionModeration('annonce_beta_repondre', { oui: true, adresse: 'Ana@gmail.com' }, moi);
  assert.deepEqual([db.beta_testeurs[0].statut, db.beta_testeurs[0].adresse_google], ['accepte', 'ana@gmail.com']);
});

test('bêta : on ne répond que si on est invité', async () => {
  const { c } = ctx({ user: { email: 'x@y.fr' } });
  assert.equal((await actionModeration('annonce_beta_repondre', { oui: false }, c)).status, 404);
});

test('formule offerte : vaut Passion, un vrai abonnement reste prioritaire', async () => {
  const env = { SUPABASE_URL: 'https://x.test', SUPABASE_SERVICE_ROLE_KEY: 'k', SUPABASE_URL_PUBLIC: 'https://x.test' };
  const f = (abos) => async (u) => ({ ok: true, json: async () => (String(u).includes('formules_offertes') ? [{ formule: 'passion', raison: 'moderateur' }] : String(u).includes('abonnements') ? abos : []) });
  const e1 = await etatAbonnement('a@b.fr', { env, fetcher: f([]) });
  assert.equal(e1.abonnement.formule, 'passion'); assert.equal(e1.abonnement.offert, true);
  const e2 = await etatAbonnement('a@b.fr', { env, fetcher: f([{ formule: 'prestige', statut: 'actif' }]) });
  assert.equal(e2.abonnement.formule, 'prestige');
});

test('statuts VIP et Ami à la place du badge modérateur (1er déc. 2026)', () => { assert.doesNotMatch(badgesProfil({ moderateur: true }), /Modérat/); assert.match(badgesProfil({ statut: 'vip' }), /VIP/); assert.match(badgesProfil({ statut: 'ami', genre: 'femme' }), /Amie de Lamia/); assert.match(badgesProfil({ statut: 'ami' }), /Ami de Lamia/); assert.match(badgesProfil({ statut: 'prestige' }), /VIP ★/); assert.doesNotMatch(badgesProfil({}), /VIP|Ami/); });

test('invitation : la personne confirme, sa fiche est reliée, la formule arrive, le lien ne sert qu’une fois', async () => {
  const { db, c } = ctx({ admin: true });
  db.profils_outil.push({ ref: 100001 });
  const { lien } = await lire(await actionModeration('annonce_moderateur_inviter', { ref: 100001 }, c));
  const t = new URL(lien).searchParams.get('moderateur');
  const moi = { ...c, admin: false, user: { id: 'u1', email: 'Bo@x.fr' } };
  await actionModeration('annonce_moderateur_accepter', { t, oui: true }, moi);
  assert.equal(db.profils_outil[0].user_id, 'u1');
  assert.deepEqual(db.formules_offertes.map((o) => [o.email, o.ref]), [['bo@x.fr', 100001]]);
  assert.equal((await actionModeration('annonce_moderateur_accepter', { t, oui: true }, moi)).status, 404);
});

test('invitation sans annonce : formule seule ; refus : rien n’est offert', async () => {
  const { db, c } = ctx({ admin: true });
  const un = await lire(await actionModeration('annonce_moderateur_inviter', { pseudo: '@maya' }, c));
  const deux = await lire(await actionModeration('annonce_moderateur_inviter', { pseudo: 'autre' }, c));
  const moi = (email) => ({ ...c, admin: false, user: { id: email, email } });
  await actionModeration('annonce_moderateur_accepter', { t: new URL(deux.lien).searchParams.get('moderateur'), oui: false }, moi('non@x.fr'));
  assert.equal(db.formules_offertes.length, 0);
  await actionModeration('annonce_moderateur_accepter', { t: new URL(un.lien).searchParams.get('moderateur'), oui: true }, moi('oui@x.fr'));
  assert.deepEqual(db.formules_offertes.map((o) => [o.email, o.ref]), [['oui@x.fr', null]]);
});


test('tableau des modérateurs : prénom, numéro court, formule ; Lamia change la formule ou la retire sans retirer le badge', async () => {
  const { db, c } = ctx({ admin: true, comptes: { 10: { email: 'ana@x.fr' }, 100001: { email: 'bo@x.fr' } } });
  Object.assign(db.annonces[0], { prenom: 'Ana', ville: 'Lyon', email: 'ana@x.fr', user_id: 'u-ana' });
  db.annonces.push({ ref: 12, prenom: 'Bo', email: 'bo@x.fr', user_id: 'u-bo', fiche_ref: null });
  db.profils_outil.push({ ref: 100001, ville: 'Paris', user_id: 'u-bo' }, { ref: 100002, ville: 'Alger', user_id: null });
  await actionModeration('annonce_moderateur', { ref: 10, oui: true }, c);
  await actionModeration('annonce_moderateur', { ref: 100001, oui: true }, c);
  await actionModeration('annonce_moderateur', { ref: 100002, oui: true }, c);
  db.formules_offertes.push({ email: 'tik@x.fr', formule: 'passion', raison: 'moderateur', ref: null });
  db.moderateur_invitations.push({ email: 'tik@x.fr', pseudo: 'tiktokeuse', statut: 'accepte' });
  const r = await lire(await actionModeration('annonce_moderateurs', {}, c));
  // Le badge sans compte (100002) reste dehors ; l'amie invitée par son pseudo, avec sa formule, apparaît (2 déc. 2026), sans son adresse.
  assert.deepEqual(r.moderateurs.map((m) => [m.ref, m.num, m.prenom, m.compte, m.formule]), [[10, 10, 'Ana', true, 'passion'], [100001, 12, 'Bo', true, 'passion'], [null, null, '', true, 'passion']]);
  assert.equal(r.moderateurs[2].pseudo, 'tiktokeuse');
  assert.equal(r.sansAnnonce, undefined);
  assert.ok(!JSON.stringify(r.moderateurs).includes('@'));

  assert.equal((await actionModeration('annonce_moderateur_formule', { ref: 10, formule: 'prestige' }, { ...c, admin: false })).status, 403);
  assert.equal((await actionModeration('annonce_moderateur_formule', { ref: 10, formule: 'or' }, c)).status, 400);
  assert.equal((await actionModeration('annonce_moderateur_formule', { ref: 11, formule: 'prestige' }, c)).status, 404);
  assert.equal((await actionModeration('annonce_moderateur_formule', { ref: 100002, formule: 'prestige' }, c)).status, 409);
  await actionModeration('annonce_moderateur_formule', { ref: 10, formule: 'prestige' }, c);
  assert.deepEqual(db.formules_offertes.filter((o) => o.email === 'ana@x.fr').map((o) => [o.formule, o.raison, o.ref]), [['prestige', 'moderateur', 10]]);
  await actionModeration('annonce_moderateur_formule', { ref: 10, formule: '' }, c);
  assert.equal(db.formules_offertes.filter((o) => o.email === 'ana@x.fr').length, 0);
  assert.ok(db.annonces[0].moderateur_at);
  await actionModeration('annonce_moderateur_formule', { email: 'tik@x.fr', formule: 'prestige' }, c);
  assert.equal(db.formules_offertes.find((o) => o.email === 'tik@x.fr').formule, 'prestige');
  assert.equal((await actionModeration('annonce_moderateur_formule', { email: 'tik@x.fr', formule: '' }, c)).status, 400);
});

test('un profil par son numéro : où il en est, puis modérateur oui / non et formule offerte', async () => {
  const { db, c } = ctx({ admin: true, comptes: { 10: { email: 'ana@x.fr' } } });
  Object.assign(db.annonces[0], { prenom: 'Ana', ville: 'Lyon', email: 'ana@x.fr', user_id: 'u-ana', status: 'publiee' });
  assert.equal((await actionModeration('annonce_moderateur_etat', { ref: 10 }, { ...c, admin: false })).status, 403);
  assert.equal((await actionModeration('annonce_moderateur_etat', { ref: 999 }, c)).status, 404);
  let r = await lire(await actionModeration('annonce_moderateur_etat', { ref: 10 }, c));
  assert.deepEqual([r.profil.num, r.profil.prenom, r.profil.etat, r.profil.compte, r.profil.moderateur, r.profil.formule_offerte], [10, 'Ana', 'validé', true, false, '']);
  r = await lire(await actionModeration('annonce_moderateur_definir', { ref: 10, moderateur: true, formule: 'prestige' }, c));
  assert.deepEqual([r.profil.moderateur, r.profil.formule_offerte, r.profil.offerte_par], [true, 'prestige', 'moderateur']);
  assert.ok(db.annonces[0].moderateur_at);
  r = await lire(await actionModeration('annonce_moderateur_definir', { ref: 10, moderateur: false, formule: 'passion' }, c));
  // Sans badge mais avec une formule offerte : Ami quand même (règle du 1er déc. 2026), comme dans « Mes amis ».
  assert.deepEqual([r.profil.moderateur, r.profil.formule_offerte, r.profil.offerte_par], [true, 'passion', 'lamia']);
  assert.equal(db.formules_offertes.filter((o) => o.email === 'ana@x.fr').length, 1);
  r = await lire(await actionModeration('annonce_moderateur_definir', { ref: 10, moderateur: false, formule: '' }, c));
  assert.deepEqual([r.profil.moderateur, r.profil.formule_offerte], [false, '']);
  assert.equal((await actionModeration('annonce_moderateur_definir', { ref: 10, moderateur: true, formule: 'or' }, c)).status, 400);
});

test('« Mes amis » : toutes les formules offertes, y compris en live, retrouvées par numéro ou par compte (2 déc. 2026)', async () => {
  const { db, c } = ctx({ admin: true });
  db.annonces = [
    { ref: 10, prenom: 'Warda', ville: 'Tizi Ouzou', email: 'warda@x.fr', user_id: 'u-w', moderateur_at: '2026-11-15' },
    { ref: 20, prenom: 'Rilesse', ville: 'Paris', email: 'rilesse@x.fr', user_id: 'u-r' },
    { ref: 30, prenom: 'Hanane', ville: 'Alger', email: 'hanane@x.fr', user_id: 'u-h' },
    { ref: 40, prenom: 'Nadia', ville: 'Lyon', email: 'nadia@x.fr', user_id: 'u-n' },
  ];
  db.profils_outil = [{ ref: 100007, ville: 'Bejaia', user_id: 'u-h' }];
  db.formules_offertes = [
    { email: 'warda@x.fr', formule: 'passion', raison: 'moderateur', ref: 10 },
    { email: 'rilesse@x.fr', formule: 'prestige', raison: 'lamia', ref: 20 },
    { email: 'hanane@x.fr', formule: 'passion', raison: 'lamia', ref: 100007 },
    { email: 'nadia@x.fr', formule: 'passion', raison: 'lamia', ref: null },
    { email: 'sans@x.fr', formule: 'passion', raison: 'lamia', ref: null },
  ];
  const r = await lire(await actionModeration('annonce_moderateurs', {}, c));
  assert.deepEqual(r.moderateurs.map((m) => [m.prenom, m.num, m.formule]), [['Hanane', 30, 'passion'], ['Nadia', 40, 'passion'], ['Rilesse', 20, 'prestige'], ['Warda', 10, 'passion'], ['', null, 'passion']]);
  assert.ok(!JSON.stringify(r.moderateurs).includes('@'));
});
