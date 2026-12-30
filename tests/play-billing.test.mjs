import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { lireAbonnementPlay, actionPlay, playConfigure } from '../lib/play-billing.mjs';

const maintenant = new Date('2026-12-30T20:00:00Z');
test('état Google → statut du site', () => {
  const g = (etat, fin = '2027-01-30T00:00:00Z') => ({ subscriptionState: etat, lineItems: [{ productId: 'passion', expiryTime: fin }], acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING' });
  assert.equal(lireAbonnementPlay(g('SUBSCRIPTION_STATE_ACTIVE'), maintenant).statut, 'actif');
  assert.equal(lireAbonnementPlay(g('SUBSCRIPTION_STATE_CANCELED'), maintenant).statut, 'actif', 'résilié mais payé jusqu’à la fin');
  assert.equal(lireAbonnementPlay(g('SUBSCRIPTION_STATE_CANCELED'), maintenant).resiliation_prevue, true);
  assert.equal(lireAbonnementPlay(g('SUBSCRIPTION_STATE_EXPIRED', '2026-12-01T00:00:00Z'), maintenant).statut, 'resilie');
  assert.equal(lireAbonnementPlay(g('SUBSCRIPTION_STATE_ON_HOLD'), maintenant).statut, 'suspendu');
  assert.equal(lireAbonnementPlay(g('SUBSCRIPTION_STATE_ACTIVE'), maintenant).a_accuser, true);
});

test('sans compte de service, l’appli Play reste sans offre', async () => {
  assert.equal(playConfigure({}), false);
  const r = await actionPlay({ sku: 'passion', token: 'x'.repeat(30) }, new Request('https://x/'), { env: {} });
  assert.equal(r.status, 503);
});

test('achat vérifié chez Google, enregistré, puis accusé de réception', async () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const env = { GOOGLE_PLAY_SA_JSON: JSON.stringify({ client_email: 'sa@x.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }), SUPABASE_SERVICE_ROLE_KEY: 'k' };
  const appels = [];
  const fetcher = async (url, init = {}) => {
    const u = String(url); appels.push([init.method || 'GET', u, init.body]);
    if (u.includes('/auth/v1/user')) return Response.json({ id: 'u1', email: 'Membre@Ex.fr', user_metadata: {} });
    if (u.includes('oauth2.googleapis.com')) return Response.json({ access_token: 'g', expires_in: 3600 });
    if (u.includes('subscriptionsv2')) return Response.json({ subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE', acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING', lineItems: [{ productId: 'passion', expiryTime: '2027-01-30T00:00:00Z' }] });
    if (u.includes('abonnements?play_token=eq.')) return Response.json([]);
    if (u.includes(':acknowledge')) return new Response('{}');
    return new Response('', { status: 201 });
  };
  const r = await actionPlay({ sku: 'passion', token: 't'.repeat(40) }, new Request('https://x/', { headers: { Authorization: 'Bearer jeton' } }), { env, fetcher, now: () => maintenant });
  assert.equal(r.status, 200, JSON.stringify(await r.clone().json()));
  const ecrit = appels.find(([m, u]) => m === 'POST' && u.includes('abonnements?on_conflict=play_token'));
  assert.ok(ecrit); const ligne = JSON.parse(ecrit[2]);
  assert.equal(ligne.email, 'membre@ex.fr'); assert.equal(ligne.formule, 'passion'); assert.equal(ligne.source, 'play'); assert.equal(ligne.statut, 'actif');
  assert.ok(appels.some(([, u]) => u.includes(':acknowledge')));
});
