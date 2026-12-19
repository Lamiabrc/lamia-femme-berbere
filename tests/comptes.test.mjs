import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAdmin } from '../lib/admin.mjs';
import { profilPropre, dateNaissance, assembler } from '../lib/comptes.mjs';

const env = { SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture' };
const post = (b) => new Request('https://x/api/admin', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: JSON.stringify(b) });
const U1 = '11111111-1111-4111-8111-111111111111';
const EV = '22222222-2222-4222-8222-222222222222';

function fake({ user = { id: 'a', app_metadata: { role: 'admin' } }, regs = [] } = {}) {
  const calls = [];
  const fetcher = async (url, init = {}) => {
    const method = init.method || 'GET';
    calls.push({ url, method, body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined });
    const ok = (data) => ({ ok: true, status: 200, json: async () => data, text: async () => '' });
    if (url.includes('/auth/v1/user')) return user ? ok(user) : { ok: false, status: 401, json: async () => ({}) };
    if (url.includes('/auth/v1/admin/users?')) return ok({ users: [{ id: U1, email: 'Kahina@Exemple.fr', created_at: '2026-10-31T10:00:00Z', email_confirmed_at: 'x', user_metadata: { source_inscription: 'tiktok' } }] });
    if (url.includes(`/auth/v1/admin/users/${U1}`)) return ok({ id: U1 });
    if (url.includes('/auth/v1/admin/users/')) return { ok: false, status: 404, json: async () => ({}) };
    if (url.includes('member_profiles') && method === 'GET') return ok([{ user_id: U1, real_first_name: 'Kahina', gender: 'femme', birth_date: '1976-10-16', city: 'Paris', profile_status: 'active' }]);
    if (url.includes('event_registrations') && method === 'GET') return ok([{ user_id: U1, event_id: EV, attendance_status: 'registered', payment_status: 'waived' }]);
    if (url.includes('event_registrations') && method === 'PATCH') return ok(regs);
    if (url.includes('speed_dating_events')) return ok([{ id: EV, title: 'Bal', audience: 'Grand salon · 40 ans et plus', starts_at: '2099-01-01T20:00:00Z', status: 'published', ticket_price_cents: 0 }]);
    if (url.includes('annonces')) return ok([{ ref: 12, status: 'publiee', user_id: null, email: 'kahina@exemple.fr', test: false }]);
    if (url.includes('profils_outil')) return ok([]);
    return ok([]);
  };
  return { fetcher, calls };
}

test('comptes : réservé à l’administratrice', async () => {
  const { fetcher } = fake({ user: { id: 'b', app_metadata: {} } });
  const r = await handleAdmin(post({ action: 'comptes_liste' }), { env, fetcher });
  assert.equal(r.status, 403);
});

test('comptes : la liste réunit profil, soirées et annonce (retrouvée par email)', async () => {
  const { fetcher } = fake();
  const d = await (await handleAdmin(post({ action: 'comptes_liste' }), { env, fetcher })).json();
  assert.equal(d.comptes.length, 1);
  const c = d.comptes[0];
  assert.equal(c.profil.real_first_name, 'Kahina');
  assert.equal(c.inscriptions[0].salon, 'Grand salon · 40 ans et plus');
  assert.deepEqual(c.annonces.map((a) => a.ref), [12]);
  assert.equal(c.source, 'tiktok');
  assert.equal(d.soirees.length, 1);
});

test('comptes : modifier le genre et la date de naissance, rien d’autre', async () => {
  const { fetcher, calls } = fake();
  const r = await handleAdmin(post({ action: 'comptes_modifier', user_id: U1, profil: { gender: 'homme', birth_date: '1986-07-31', user_id: 'pirate' } }), { env, fetcher });
  assert.equal(r.status, 200);
  const p = calls.find((c) => c.url.includes(`member_profiles?user_id=eq.${U1}`) && c.method === 'PATCH');
  assert.equal(p.body.gender, 'homme');
  assert.equal(p.body.birth_date, '1986-07-31');
  assert.equal(p.body.user_id, undefined);
});

test('comptes : valeurs refusées', async () => {
  assert.equal(profilPropre({ gender: 'autre' }).erreur, 'genre');
  assert.equal(profilPropre({ profile_status: 'x' }).erreur, 'statut');
  assert.equal(dateNaissance('2015-01-01').ok, false); // mineur
  assert.equal(dateNaissance('1990-02-31').ok, false); // date impossible
  assert.equal(dateNaissance('').value, null);
  const { fetcher } = fake();
  const r = await handleAdmin(post({ action: 'comptes_modifier', user_id: 'pas-un-id' }), { env, fetcher });
  assert.equal(r.status, 400);
  const inconnu = await handleAdmin(post({ action: 'comptes_modifier', user_id: '33333333-3333-4333-8333-333333333333', profil: { city: 'Paris' } }), { env, fetcher });
  assert.equal(inconnu.status, 404);
});

test('comptes : annuler une inscription existante, inscrire à une nouvelle soirée', async () => {
  const a = fake({ regs: [{ id: 'r1' }] });
  await handleAdmin(post({ action: 'comptes_inscription', user_id: U1, event_id: EV, statut: 'cancelled' }), { env, fetcher: a.fetcher });
  assert.equal(a.calls.find((c) => c.method === 'PATCH' && c.url.includes('event_registrations')).body.attendance_status, 'cancelled');
  assert.ok(!a.calls.some((c) => c.method === 'POST' && c.url.endsWith('/rest/v1/event_registrations')));

  const b = fake({ regs: [] });
  await handleAdmin(post({ action: 'comptes_inscription', user_id: U1, event_id: EV, statut: 'registered' }), { env, fetcher: b.fetcher });
  const ins = b.calls.find((c) => c.method === 'POST' && c.url.endsWith('/rest/v1/event_registrations'));
  assert.deepEqual(ins.body, { event_id: EV, user_id: U1, attendance_status: 'registered', payment_status: 'waived' });
});

test('comptes : assemblage sans profil', () => {
  const l = assembler({ users: [{ id: U1, email: 'a@b.fr', created_at: '2026-01-01' }], profils: [], inscriptions: [], soirees: [], annonces: [], fiches: [] });
  assert.equal(l[0].profil, null);
  assert.deepEqual(l[0].inscriptions, []);
});

test('comptes : les testeurs Google Play sont signalés', () => {
  const l = assembler({ users: [{ id: 'u1', email: 'a@b.fr', created_at: '2026-01-01' }, { id: 'u2', email: 'c@d.fr', created_at: '2026-01-02' }], profils: [], inscriptions: [], soirees: [], annonces: [], fiches: [], testeurs: [{ user_id: 'u1', demande_at: '2026-11-09', ajoute_at: null }] });
  assert.deepEqual(l.find((c) => c.id === 'u1').testeur_play, { demande_at: '2026-11-09', ajoute_at: null });
  assert.equal(l.find((c) => c.id === 'u2').testeur_play, null);
});
test('le tableau reprend genre, âge et ville du profil de rencontre quand la fiche du compte est vide', () => {
  const [c] = assembler({
    users: [{ id: 'u1', email: 'a@b.fr', created_at: '2026-01-01' }],
    profils: [{ user_id: 'u1', real_first_name: 'Nina', gender: null, birth_date: null, city: null, country: null, profile_status: 'draft' }],
    inscriptions: [], soirees: [], fiches: [],
    annonces: [{ ref: 7, status: 'publiee', user_id: 'u1', email: 'a@b.fr', test: false, prenom: 'Nina', genre: 'femme', birth_date: '1992-05-01', ville: 'Lyon', pays: 'France' }],
  });
  assert.equal(c.profil.gender, 'femme');
  assert.equal(c.profil.birth_date, '1992-05-01');
  assert.equal(c.profil.city, 'Lyon');
  assert.equal(c.profil.profile_status, 'active');
});
test('une fiche du live donne le genre et l’âge au tableau ; ce que le compte a déjà n’est pas remplacé', () => {
  const [c] = assembler({
    users: [{ id: 'u1', email: 'a@b.fr', created_at: '2026-01-01' }],
    profils: [{ user_id: 'u1', real_first_name: 'Idir', gender: 'homme', birth_date: null, city: 'Paris', country: null, profile_status: 'draft' }],
    inscriptions: [], soirees: [], annonces: [],
    fiches: [{ ref: 3, user_id: 'u1', genre: 'femme', age: 41, ville: 'Lille', pays: 'France' }],
  });
  assert.equal(c.profil.gender, 'homme');
  assert.equal(c.profil.city, 'Paris');
  assert.equal(c.age_fiche, 41);
  assert.equal(c.profil.profile_status, 'draft');
});

test('ancienne fiche confirmée sans annonce : le compte attend ses photos et conserve son accord historique', () => {
  const [c] = assembler({ users: [{ id: U1, email_confirmed_at: '2026-01-01' }], profils: [], inscriptions: [], soirees: [], annonces: [], fiches: [{ ref: 5012, user_id: U1, confirme_at: '2026-11-02' }] });
  assert.equal(c.etat, 'att_photos');
  assert.equal(c.validation_etat, 'att_photos');
  assert.equal(c.fiches[0].infos_confirmees, true);
  assert.equal(c.fiches[0].confirmee, false);
  assert.deepEqual(c.fiches[0].photos, { nombre: 0, requises: 2, etat: 'manquantes' });
});

test('comptes : deux photos distinctes sont requises, puis la publication reste une étape séparée', () => {
  const base = { users: [{ id: U1, email_confirmed_at: '2026-01-01' }], profils: [], inscriptions: [], soirees: [], fiches: [{ ref: 5012, user_id: U1, confirme_at: '2026-11-02' }] };
  const a = { id: 'annonce-photos', ref: 33, user_id: U1, status: 'a_verifier', photos_moderation: { reception_photos: { ids: ['photo-1', 'photo-2'], verifie_at: '2026-12-19T12:00:00Z' } } };
  const photo = (n) => ({ id: `photo-${n}`, annonce_id: a.id, kind: 'photo', storage_path: `${a.id}/${n}.jpg`, created_at: '2026-11-01' });
  const une = assembler({ ...base, annonces: [a], photos: [photo(1), photo(1), { ...photo(2), kind: 'video' }] })[0];
  assert.equal(une.etat, 'att_photos'); assert.equal(une.fiches[0].photos.nombre, 1);
  const deux = assembler({ ...base, annonces: [a], photos: [photo(1), photo(2)] })[0];
  assert.equal(deux.etat, 'en_cours'); assert.equal(deux.fiches[0].photos.etat, 'a_verifier'); assert.equal(deux.fiches[0].profil_valide, false);
  const valide = assembler({ ...base, annonces: [{ ...a, status: 'publiee' }], photos: [photo(1), photo(2)] })[0];
  assert.equal(valide.etat, 'valide'); assert.equal(valide.fiches[0].profil_valide, true);
  const sansPreuve = assembler({ ...base, annonces: [{ ...a, photos_moderation: {}, status: 'publiee' }], photos: [photo(1), photo(2)] })[0];
  assert.equal(sansPreuve.etat, 'photos_reception_a_verifier'); assert.equal(sansPreuve.fiches[0].photos.nombre, null);
  assert.equal(sansPreuve.fiches[0].profil_valide, false);
});

test('comptes : une panne photo garde un état inconnu, sans annoncer zéro photo ni un profil validé', () => {
  const [c] = assembler({ users: [{ id: U1, email_confirmed_at: '2026-01-01' }], profils: [], inscriptions: [], soirees: [], annonces: [], fiches: [{ ref: 5012, user_id: U1, confirme_at: '2026-11-02' }], photos: null });
  assert.equal(c.etat, 'photos_indisponibles');
  assert.equal(c.fiches[0].photos.nombre, null); assert.equal(c.fiches[0].photos.etat, 'indisponibles');
  assert.equal(c.fiches[0].profil_valide, false); assert.equal(c.fiches[0].confirmee, false);
});

import { etatCompte } from '../lib/comptes.mjs';
test('un seul état clair par compte : validé, en cours ou en attente d’une action précise', () => {
  const pub = { status: 'publiee', id: 'a1' };
  const base = { admin: false, emailConfirme: true, vraies: [], src: null, ann: [], fiche: {}, nbPhotos: 0 };
  assert.equal(etatCompte({ ...base, admin: true }), 'admin');
  assert.equal(etatCompte({ ...base, emailConfirme: false }), 'att_email');
  assert.equal(etatCompte(base), 'att_profil');
  assert.equal(etatCompte({ ...base, fiche: { ref: 5001 } }), 'att_fiche');
  assert.equal(etatCompte({ ...base, fiche: { ref: 5001, confirme_at: 'x' } }), 'att_photos');
  assert.equal(etatCompte({ ...base, ann: [{ status: 'retiree' }] }), 'retire');
  const avec = (src, nbPhotos) => etatCompte({ ...base, vraies: [src], src, ann: [src], nbPhotos });
  assert.equal(avec(pub, 2), 'valide');
  assert.equal(avec(pub, 1), 'att_photos');
  assert.equal(avec({ ...pub, photos_moderation: { etat: 'avertissement' } }, 2), 'att_corriger_photos');
  assert.equal(avec({ ...pub, photos_refusees_at: 'x' }, 2), 'suspendu_photos');
  assert.equal(avec({ ...pub, pause_at: 'x' }, 2), 'pause');
  assert.equal(avec({ status: 'a_verifier' }, 2), 'en_cours');
  assert.equal(avec({ ...pub, bloque_at: 'x' }, 2), 'retire');
});

import { COULEUR_ETAT, ETATS_COMPTE } from '../lib/comptes.mjs';
test('chaque état de compte a une couleur : vert, jaune, bleu, rouge ou gris ; une photo récente non validée est « à valider »', () => {
  for (const code of Object.keys(ETATS_COMPTE)) assert.ok(['vert', 'jaune', 'bleu', 'rouge', 'gris'].includes(COULEUR_ETAT[code]), code);
  assert.equal(COULEUR_ETAT.valide, 'vert');
  assert.equal(COULEUR_ETAT.photos_a_valider, 'jaune');
  assert.equal(COULEUR_ETAT.suspendu_photos, 'rouge');
  const base = { admin: false, emailConfirme: true, vraies: [{}], src: { status: 'publiee' }, ann: [], fiche: {}, nbPhotos: 2 };
  assert.equal(etatCompte({ ...base, photosAValider: true }), 'photos_a_valider');
  assert.equal(etatCompte({ ...base, photosAValider: false }), 'valide');
  assert.equal(etatCompte({ ...base, nbPhotos: 1, photosAValider: true }), 'att_photos');
});
