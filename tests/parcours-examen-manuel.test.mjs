import test from 'node:test';
import assert from 'node:assert/strict';
import { baseConfirmationPhotos, annoncePhotos, A_PHOTOS } from './helpers/confirmation-photos-base.mjs';
import { jetonAnnonce } from '../lib/annonces.mjs';

const administratrice = { id: 'admin-fixture', app_metadata: { role: 'admin' } };
const complet = (extra = {}) => annoncePhotos({ fiche_ref: null, outil_id: null, anonyme_ok: true, matching: { religion: 'Autre', niveauEtudeCategorie: 'Bac', situation: 'Célibataire' }, age_min: 25, age_max: 45, ...extra });

test('dossier complet : finalisation, photos, édition et cron ne publient jamais automatiquement', async () => {
  const f = baseConfirmationPhotos({ profils_outil: [], annonces: [complet({ status: 'brouillon' })] });
  f.ajouterPhotos();
  const fin = await f.run('annonce_finaliser', { annonce_id: A_PHOTOS, token: jetonAnnonce(f.ctx.env, A_PHOTOS, 'envoi') });
  assert.equal(fin.status, 200); assert.equal(fin.en_ligne, false); assert.equal(fin.statut, 'a_verifier'); assert.deepEqual(fin.a_completer, []);
  await f.run('annonce_medias_verifier');
  await f.run('annonce_modifier', { recherche: 'Une personne respectueuse pour un projet de mariage.' });
  await f.run('annonce_rappels_cron', {}, { cron: true });
  assert.equal(f.db.annonces[0].status, 'a_verifier');
  assert.ok(!f.ecritures.some((e) => e.row?.status === 'publiee'));
  assert.equal(f.db.annonces[0].identite_verifiee_at, undefined);
});

test('publication humaine : marqueur durable, coordonnées privées et aucun badge implicite', async () => {
  const f = baseConfirmationPhotos({ profils_outil: [], annonces: [complet()] }); f.ajouterPhotos();
  f.db.annonce_files.push({ id: 'piece', annonce_id: A_PHOTOS, kind: 'identite', storage_path: `${A_PHOTOS}/piece.jpg` });
  const r = await f.run('annonce_admin_valider', { ref: 601 }, { admin: true, user: administratrice });
  assert.equal(r.ok, true); assert.equal(r.status, 'publiee'); assert.equal(f.db.annonces[0].status, 'publiee');
  assert.deepEqual(f.db.annonces[0].photos_moderation.examen_profil, { at: '2026-12-19T12:00:00.000Z', par: 'lamia' });
  assert.equal(f.db.annonces[0].visible_anonyme, true);
  assert.equal(f.db.annonces[0].identite_verifiee_at, null);
  assert.ok(!f.appels.some((a) => a.method === 'DELETE' && a.path.includes('/storage/')));
});

test('badge identité : demande explicite et pièce nécessaires, statut historique conservé', async () => {
  for (const piece of [false, true]) {
    const f = baseConfirmationPhotos({ profils_outil: [], annonces: [complet()] }); f.ajouterPhotos();
    if (piece) f.db.annonce_files.push({ id: 'piece', annonce_id: A_PHOTOS, kind: 'identite', storage_path: `${A_PHOTOS}/piece.jpg` });
    const r = await f.run('annonce_admin_valider', { ref: 601, identite_verifiee: true }, { admin: true, user: administratrice });
    assert.equal(r.ok, true); assert.equal(Boolean(f.db.annonces[0].identite_verifiee_at), piece);
  }
  const f = baseConfirmationPhotos({ profils_outil: [], annonces: [complet({ identite_verifiee_at: '2026-12-01T10:00:00Z' })] }); f.ajouterPhotos();
  await f.run('annonce_admin_valider', { ref: 601 }, { admin: true, user: administratrice });
  assert.equal(f.db.annonces[0].identite_verifiee_at, '2026-12-01T10:00:00Z');
});

test('validation réservée à Lamia : un membre ne peut créer ni marqueur ni badge', async () => {
  const f = baseConfirmationPhotos({ profils_outil: [], annonces: [complet()] }); f.ajouterPhotos();
  for (const action of ['annonce_admin_valider', 'annonce_moderer']) {
    const r = await f.run(action, { ref: 601, annonce_id: A_PHOTOS, decision: 'publier', identite_verifiee: true });
    assert.equal(r.status, 403);
  }
  assert.equal(f.db.annonces[0].status, 'a_verifier');
  assert.equal(f.db.annonces[0].photos_moderation, undefined);
});

test('fiche préparée et consentement reçu : seul l’examen humain ouvre sa visibilité', async () => {
  const f = baseConfirmationPhotos({ annonces: [annoncePhotos()] });
  Object.assign(f.db.profils_outil[0], { visible: false, outil_id: 'site-admin-fiche-5012' });
  f.db.annonces[0].outil_id = 'site-admin-fiche-5012'; f.ajouterPhotos();
  const confirmation = await f.run('annonce_confirmer_outil');
  assert.equal(confirmation.examen_en_attente, true); assert.equal(f.db.profils_outil[0].visible, false);
  const validation = await f.run('annonce_admin_valider', { ref: 601, forcer: true }, { admin: true, user: administratrice });
  assert.equal(validation.ok, true); assert.equal(f.db.annonces[0].status, 'publiee');
  assert.equal(f.db.profils_outil[0].visible, true); assert.equal(f.db.member_profiles[0].profile_status, 'active');
});

test('suppression du brouillon serveur : session obligatoire, propriétaire imposé, erreur honnête', async () => {
  const f = baseConfirmationPhotos();
  assert.equal((await f.run('annonce_brouillon_supprimer', {}, { user: null })).status, 401);
  const appels = [];
  const opt = { env: { ...f.ctx.env, INSCRIPTION_BROUILLON_SERVEUR: '1' }, call: async (path, o) => { appels.push({ path, o }); return Response.json({}); } };
  const r = await f.run('annonce_brouillon_supprimer', { user_id: 'autre' }, opt);
  assert.equal(r.ok, true); assert.equal(appels[0].o.method, 'DELETE');
  assert.match(appels[0].path, new RegExp(`user_id=eq.${f.ctx.user.id}$`)); assert.doesNotMatch(appels[0].path, /autre/);
  const e = await f.run('annonce_brouillon_supprimer', {}, { ...opt, call: async () => Response.json({}, { status: 503 }) });
  assert.equal(e.status, 503); assert.equal(e.error, 'brouillon_indisponible');
});

test('Mon espace : majorité et conditions exigées avant toute création de compte', async () => {
  const f = baseConfirmationPhotos(); let appels = 0;
  for (const [extra, code] of [[{}, 'adulthood_required'], [{ majeur: true }, 'terms_required']]) {
    const r = await f.run('annonce_creer_compte', { source: 'mon-espace', email: 'compte@example.test', password: 'motdepasse-test', birth_date: '1990-01-01', ...extra }, { call: async () => { appels++; throw Error('interdit avant accords'); } });
    assert.equal(r.status, 400); assert.equal(r.error, code);
  }
  assert.equal(appels, 0);
});
