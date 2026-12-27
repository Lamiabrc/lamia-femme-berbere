import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { handleAnnonces, jetonAnnonce } from '../lib/annonces.mjs';

// Une fiche de l'outil (n° 5020) et une petite base en mémoire.
function monde() {
  const fiches = [{ ref: 5020, outil_id: 'p-1', genre: 'femme', age: 45, pays: 'Algérie', profil: 'Je suis sérieuse.', recherche: 'Un homme doux.', visible: true, confirme_at: null, retire_at: null }];
  const alertes = [], patches = [];
  const read = async (u) => {
    if (u.startsWith('/rest/v1/profils_outil?ref=eq.')) { const r = Number(u.match(/ref=eq\.(\d+)/)[1]); return fiches.filter((f) => f.ref === r).map((f) => ({ ...f })); }
    if (u.startsWith('/rest/v1/profils_outil?visible=eq.true')) return fiches.filter((f) => f.visible && (!u.includes('confirme_at=not.is.null') || f.confirme_at) && (!u.includes('retire_at=is.null') || !f.retire_at));
    return [];
  };
  const patch = async (t, filtre, v) => { patches.push([t, filtre, v]); const m = filtre.match(/ref=eq\.(\d+)/); for (const f of fiches) if (m && f.ref === Number(m[1])) Object.assign(f, v); return { ok: true }; };
  const env = { SUPABASE_SERVICE_ROLE_KEY: 'x' };
  const ctx = { env, call: async () => ({ ok: true, json: async () => [] }), read, insert: async () => ({}), patch, admin: false, user: null, ipHash: 'ip', now: () => new Date('2026-10-30T20:00:00Z'), email: async () => true, alerter: async (a) => alertes.push(a.titre) };
  return { fiches, alertes, patches, ctx, jeton: jetonAnnonce(env, 'outil-5020', 'confirmer') };
}

test('une fiche non confirmée reste affichée, marquée « en attente de confirmation »', async () => {
  const { ctx } = monde();
  const r = await (await handleAnnonces('annonces_publiques', {}, ctx)).json();
  const f = r.annonces.find((a) => a.ref === 5020);
  assert.equal(f.confirme, false);
  assert.equal(f.outil, true);
  assert.equal('confirme_at' in f, false);
});
test('sans le bon jeton, impossible de voir ou de confirmer la fiche', async () => {
  const { ctx, fiches } = monde();
  for (const action of ['annonce_fiche_outil', 'annonce_confirmer_outil', 'annonce_retirer_outil']) {
    const r = await handleAnnonces(action, { n: '5020', t: 'faux' }, ctx);
    assert.equal(r.status, 403);
  }
  assert.equal(fiches[0].confirme_at, null);
});
test('le lien seul ne confirme plus la fiche sans compte propriétaire et deux photos', async () => {
  const { ctx, jeton, alertes } = monde();
  let d = await (await handleAnnonces('annonce_fiche_outil', { n: '5020', t: jeton }, ctx)).json();
  assert.equal(d.confirme, false);
  assert.equal(d.fiche.outil_id, 'p-1'); // l'identifiant interne de l'outil ne contient aucune donnée personnelle
  d = await (await handleAnnonces('annonce_confirmer_outil', { n: '5020', t: jeton }, ctx)).json();
  assert.equal(d.error, 'login_required');
  assert.equal(alertes.length, 0);
  const r = await (await handleAnnonces('annonces_publiques', {}, ctx)).json();
  assert.equal(r.annonces.find((a) => a.ref === 5020).confirme, false);
});
test('« je ne veux plus apparaître » masque la fiche, même confirmée', async () => {
  const { ctx, jeton, fiches } = monde();
  await handleAnnonces('annonce_confirmer_outil', { n: '5020', t: jeton }, ctx);
  const d = await (await handleAnnonces('annonce_retirer_outil', { n: '5020', t: jeton }, ctx)).json();
  assert.equal(d.retire, true);
  assert.equal(fiches[0].visible, false);
  const r = await (await handleAnnonces('annonces_publiques', {}, ctx)).json();
  assert.equal(r.annonces.filter((a) => a.ref === 5020).length, 0);
});
test('la personne corrige sa fiche elle-même : enregistré tout de suite, sans alerte ni travail pour Lamia', async () => {
  const { ctx, jeton, alertes, fiches } = monde();
  assert.equal((await handleAnnonces('annonce_modifier_outil', { n: '5020', t: jeton }, ctx)).status, 400);
  assert.equal((await handleAnnonces('annonce_modifier_outil', { n: '5020', t: 'faux', fiche: { village: 'Tigzirt' } }, ctx)).status, 403);
  fiches[0].confirme_at = '2026-10-29T12:00:00Z'; // consentement historique conservé
  alertes.length = 0;
  const d = await (await handleAnnonces('annonce_modifier_outil', { n: '5020', t: jeton, fiche: { village: 'Tigzirt', age: '46', pays: 'France', profil: 'Sérieuse, appelle-moi au 06 12 34 56 78.', genre: 'homme', age_min: '50', age_max: '40' } }, ctx)).json();
  assert.equal(d.corrige, true);
  assert.equal(d.infos_confirmees, true); // corriger ne retire pas le consentement
  assert.equal(d.confirme, false); // une fiche sans photos reste à compléter
  assert.equal(d.fiche.village, 'Tigzirt');
  assert.equal(fiches[0].age, 46);
  assert.equal(fiches[0].pays, 'France');
  assert.equal(fiches[0].genre, 'femme'); // le genre ne se change pas
  assert.doesNotMatch(fiches[0].profil, /06 12/);
  assert.deepEqual([fiches[0].age_min, fiches[0].age_max], [40, 50]);
  assert.equal(fiches[0].corrections.village, 'Tigzirt');
  assert.equal('corrections' in d.fiche, false);
  assert.equal(alertes.length, 0);
});
test('une ancienne demande en attente disparaît dès que la personne enregistre sa fiche', async () => {
  const { ctx, jeton, fiches } = monde();
  Object.assign(fiches[0], { modif_at: '2026-11-10T14:17:00Z', modif_demandee: 'Ville d’origine : Tigzirt' });
  const d = await (await handleAnnonces('annonce_modifier_outil', { n: '5020', t: jeton, fiche: { village: 'Tigzirt' } }, ctx)).json();
  assert.equal(d.modif, false);
  assert.equal(fiches[0].modif_at, null);
  assert.equal(fiches[0].modif_demandee, null);
});
test('« je ne veux plus être dans l’outil » : retirée du site et Lamia doit l’effacer', async () => {
  const { ctx, jeton, alertes, fiches } = monde();
  const d = await (await handleAnnonces('annonce_effacer_outil', { n: '5020', t: jeton }, ctx)).json();
  assert.equal(d.efface, true);
  assert.equal(fiches[0].visible, false);
  assert.ok(fiches[0].retire_at);
  assert.match(alertes[0], /effacement/);
});
test('relier sa fiche à son compte : seulement avec le bon jeton, et une seule personne par fiche', async () => {
  const { ctx, jeton, fiches } = monde();
  const moi = { ...ctx, user: { id: 'u-1', email: 'moi@example.com', email_confirmed_at:'2026-10-30' } };
  assert.equal((await handleAnnonces('annonce_lier_fiche_outil', { n: '5020', t: jeton }, ctx)).status, 401);
  assert.equal((await handleAnnonces('annonce_lier_fiche_outil', { n: '5020', t: 'faux' }, moi)).status, 403);
  assert.equal((await handleAnnonces('annonce_lier_fiche_outil', { n: '5020', t: jeton }, moi)).status, 200);
  assert.equal(fiches[0].user_id, 'u-1');
  const autre = { ...ctx, user: { id: 'u-2', email: 'autre@example.com', email_confirmed_at:'2026-10-30' } };
  assert.equal((await handleAnnonces('annonce_lier_fiche_outil', { n: '5020', t: jeton }, autre)).status, 409);
});
test('intérêt reçu : la personne voit la fiche anonyme (sans prénom) et répond oui → réciproque, Lamia prévenue', async () => {
  const { ctx, alertes, fiches, patches } = monde();
  fiches[0].user_id = 'u-1';
  const demandeur = { id: '11111111-1111-1111-1111-111111111111', user_id: 'u-demandeur', ref: 12, prenom: 'Karim', email: 'k@example.com', genre: 'homme', birth_date: '1980-01-01', ville: 'Lyon', pays: 'France', profil: 'Sérieux.', recherche: 'Une femme douce.', status: 'publiee', matching: {} };
  const interet = { id: '22222222-2222-2222-2222-222222222222', cible_ref: 5020, demandeur_id: demandeur.id, created_at: '2026-10-30T20:00:00Z', statut: 'a_traiter', reciproque: false, annonces: demandeur };
  const read0 = ctx.read;
  const c = { ...ctx, user: { id: 'u-1', email: 'moi@example.com' }, call:async(u,o={})=>{
    if(u === '/auth/v1/admin/users/u-1') return Response.json({ id: 'u-1', email: 'moi@example.com' });
    if(u === '/auth/v1/admin/users/u-demandeur') return Response.json({ id: 'u-demandeur', email: 'k@example.com' });
    if(u.startsWith(`/rest/v1/annonce_interets?id=eq.${interet.id}`)&&o.method==='PATCH'){
      if(interet.reponse)return Response.json([]);const v=JSON.parse(o.body);Object.assign(interet,v);patches.push(['annonce_interets',u,v]);return Response.json([interet]);
    }return ctx.call(u,o);
  },read: async (u) => {
    if (u.startsWith('/rest/v1/annonces?ref=eq.12&') || u.startsWith('/rest/v1/annonces?user_id=in.(u-demandeur)&')) return [demandeur];
    if (u.startsWith('/rest/v1/annonces?user_id=eq.u-1&')) return [{id:'profil-valide',ref:20,user_id:'u-1',email:'moi@example.com',status:'publiee',fiche_ref:5020}];
    if (u.includes('/annonce_files?annonce_id=eq.profil-valide')) return [{kind:'photo'},{kind:'photo'}];
    if (u.includes('declarations_sincerite')) return [{ user_id: 'u-1' }];
    if (u.startsWith('/rest/v1/profils_outil?user_id=eq.u-1')) return [{ ref: 5020 }];
    if (u.startsWith('/rest/v1/annonce_interets?cible_ref=in.') && u.includes('5020')) return [interet];
    if (u.startsWith(`/rest/v1/annonce_interets?id=eq.${interet.id}`)) return [interet];
    return read0(u);
  } };
  const r = await (await handleAnnonces('annonce_interets_recus', {}, c)).json();
  assert.equal(r.interets.length, 1);
  assert.equal(r.interets[0].fiche.ref, 12);
  assert.equal('prenom' in r.interets[0].fiche, false);
  const reponse = await handleAnnonces('annonce_repondre_interet', { id: interet.id, reponse: 'oui' }, c);
  const d = await reponse.json();
  assert.equal(reponse.status, 200, JSON.stringify(d));
  assert.equal(d.reponse, 'oui');
  assert.ok(patches.some(([t, , v]) => t === 'annonce_interets' && v.reciproque === true));
  assert.match(alertes.at(-1), /réciproque/);
});

test('une personne choisie sans compte voit l’annonce anonyme de celle qui l’a choisie, avec son lien', async () => {
  const { ctx, jeton } = monde();
  const lire = ctx.read;
  ctx.read = async (u) => (u.startsWith('/rest/v1/annonce_interets?cible_ref=eq.5020') ? [{ annonces: { ref: 12, genre: 'homme', prenom: 'Secret', email: 'secret@example.com', phone: '0600000000', birth_date: '1985-01-01', ville: 'Lyon', pays: 'France', profil: 'Sérieux.', recherche: 'Une femme douce.', status: 'publiee', matching: {} } }] : lire(u));
  const d = await (await handleAnnonces('annonce_fiche_outil', { n: '5020', t: jeton }, ctx)).json();
  assert.equal(d.interets.length, 1);
  assert.equal(d.interets[0].ville, 'Lyon');
  assert.doesNotMatch(JSON.stringify(d.interets), /Secret|secret@|0600000000/);
  const faux = await handleAnnonces('annonce_fiche_outil', { n: '5020', t: 'faux' }, ctx);
  assert.equal(faux.status, 403);
});

test('liste publique : un profil du site est servi avec ses critères recherchés (panne du 17 nov. 2026)', async () => {
  const { ctx } = monde();
  const site = { ref: 216, genre: 'femme', birth_date: '1990-01-01', pays: 'France', situation: 'Célibataire', profil: 'Sérieuse.', recherche: 'Un homme sérieux.', age_min: 30, age_max: 45, published_at: '2026-11-10T10:00:00Z', matching: { religion: 'Islam', pratique: 'Pratiquante', niveauEtudeCategorie: 'Bac+3', religionRecherche: 'Islam', origineRechercheTags: ['Kabyle'] } };
  const lire = ctx.read;
  ctx.read = async (u) => (u.startsWith('/rest/v1/annonces?status=eq.publiee') ? [site] : lire(u));
  const r = await handleAnnonces('annonces_publiques', {}, ctx);
  assert.equal(r.status, 200);
  const j = await r.json();
  const a = j.annonces.find((x) => x.ref === 216);
  assert.ok(a, 'le profil du site est dans la liste');
  assert.equal(a.cherche.religion, 'Islam');
});

test('fiche supprimée avec son contenu : la page le dit, sans les textes effacés, et la confirmation reste impossible (2 déc. 2026)', async () => {
  const { ctx, jeton, fiches } = monde();
  Object.assign(fiches[0], { retire_at: '2026-10-31T10:00:00Z', effacement_fait_at: '2026-10-31T10:05:00Z', visible: false, profil: 'Fiche supprimée de l’outil de Lamia.', recherche: 'Fiche supprimée de l’outil de Lamia.' });
  const d = await (await handleAnnonces('annonce_fiche_outil', { n: '5020', t: jeton }, ctx)).json();
  assert.equal(d.supprimee, true);
  assert.equal(d.supprimee_le, '2026-10-31T10:05:00Z');
  assert.deepEqual(d.fiche, { ref: 5020, genre: 'femme' });
  assert.ok(!JSON.stringify(d).includes('Fiche supprimée'), 'les textes effacés ne sont pas renvoyés');
  const c = await (await handleAnnonces('annonce_confirmer_outil', { n: '5020', t: jeton }, ctx)).json();
  assert.equal(c.error, 'login_required');
  assert.equal(fiches[0].confirme_at, null);
});
