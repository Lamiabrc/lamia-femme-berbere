import test from 'node:test';
import assert from 'node:assert/strict';
import { traiterEvenementAbonnement } from '../lib/abonnements.mjs';

// 28 déc. 2026 : un renouvellement refusé arrête l'abonnement, sans relance.
test('renouvellement refusé : résiliation Stripe immédiate et abonnement résilié', async () => {
  const appels = [];
  const fetcher = async (url, o = {}) => { appels.push([String(url), o.method || 'GET', o.body]); return new Response('[]', { status: 200 }); };
  const env = { STRIPE_SECRET_KEY: 'sk_test_x', SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k' };
  const r = await traiterEvenementAbonnement({ type: 'invoice.payment_failed', data: { object: { id: 'in_1', subscription: 'sub_1', billing_reason: 'subscription_cycle' } } }, { env, fetcher });
  assert.equal(r.status, 'resilie');
  assert.ok(appels.some(([u, m]) => u === 'https://api.stripe.com/v1/subscriptions/sub_1' && m === 'DELETE'));
  assert.ok(appels.some(([u, m, b]) => u.includes('abonnements?stripe_subscription_id=eq.sub_1') && m === 'PATCH' && JSON.parse(b).statut === 'resilie'));
});
