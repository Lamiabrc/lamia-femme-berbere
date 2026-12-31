import test from 'node:test';
import assert from 'node:assert/strict';
import { lireCleService } from '../lib/play-billing.mjs';

const json = '{\n  "type": "service_account",\n  "client_email": "a@b.iam.gserviceaccount.com",\n  "private_key": "-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----\\n"\n}';

test('clé collée normalement', () => {
  assert.equal(lireCleService({ GOOGLE_PLAY_SA_JSON: json }).cle.client_email, 'a@b.iam.gserviceaccount.com');
});
test('clé entre guillemets ou en base64', () => {
  assert.ok(lireCleService({ GOOGLE_PLAY_SA_JSON: `'${json}'` }).cle);
  assert.ok(lireCleService({ GOOGLE_PLAY_SA_JSON: Buffer.from(json).toString('base64') }).cle);
});
test('vrais retours à la ligne dans private_key', () => {
  const k = lireCleService({ GOOGLE_PLAY_SA_JSON: json.replace(/\\n/g, '\n') });
  assert.ok(k.cle.private_key.includes('\nABC\n'));
});
test('raisons sans rien dévoiler', () => {
  assert.equal(lireCleService({}).raison, 'absente');
  assert.equal(lireCleService({ GOOGLE_PLAY_SA_JSON: '{"type":"x"' }).raison, 'json_incomplet');
  assert.equal(lireCleService({ GOOGLE_PLAY_SA_JSON: '{"type":"x"}' }).raison, 'champs_manquants');
});
