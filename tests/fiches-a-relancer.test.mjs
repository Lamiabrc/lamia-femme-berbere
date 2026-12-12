import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAnnonces } from '../lib/annonces.mjs';

// Fiches du live à relancer : jamais contactées d'abord, lien TikTok venu de l'outil, message email + 2 photos.
test('liste des fiches du live à relancer', async () => {
  const fiches = Array.from({ length: 25 }, (_, i) => ({ ref: 6000 + i, genre: i % 2 ? 'homme' : 'femme', age: 30, ville: 'Lyon', pays: 'France' }));
  const contacts = fiches.filter((f) => f.ref !== 6003).map((f) => ({ ref: f.ref, reseau: 'tiktok', pseudo: `p${f.ref}`, dernier_at: f.ref === 6024 ? '2026-11-20T10:00:00Z' : null }));
  const read = async (url) => (url.startsWith('/rest/v1/profils_outil') ? fiches : url.startsWith('/rest/v1/contacts_lamia') ? contacts : []);
  const env = { SUPABASE_SERVICE_ROLE_KEY: 'x'.repeat(40), ANNONCE_SECRET: 'y'.repeat(40) };
  const opts = { env, read, call: async () => ({ ok: true }), insert: async () => [], patch: async () => [], admin: true, user: { id: 'a', email: 'admin@example.invalid' }, now: () => new Date('2026-11-26T12:00:00Z') };
  const r = await handleAnnonces('annonce_fiches_a_relancer', { page: 0 }, opts);
  const d = await r.json();
  assert.equal(d.total, 24);
  assert.equal(d.a_faire, 23);
  assert.equal(d.fiches.length, 20);
  assert.equal(d.fiches[0].ref, 6023);
  assert.ok(!d.fiches.some((f) => f.ref === 6024), 'la fiche déjà contactée est en fin de liste');
  assert.equal(d.fiches[0].lien, 'https://www.tiktok.com/@p6023');
  assert.match(d.fiches[0].message, /email et 2 photos/);
  assert.match(d.fiches[0].message, /rencontres\/confirmer\/\?n=6023/);
  const p2 = await (await handleAnnonces('annonce_fiches_a_relancer', { page: 1 }, opts)).json();
  assert.equal(p2.fiches.length, 4);
  assert.equal(p2.fiches.at(-1).ref, 6024);
});

test('les relances conservent le suivi et utilisent le lien corrigé, y compris pour une nouvelle fiche sans ancien contact',async()=>{
 const read=async path=>path.includes('/profils_outil?')?[{ref:8366,lien_reseau:'https://www.tiktok.com/@corrige'},{ref:8367,lien_reseau:'https://www.tiktok.com/@nouvelle'}]:path.includes('/contacts_lamia?')?[{ref:8366,reseau:'tiktok',pseudo:'ancien',dernier_at:'2026-11-20T10:00:00Z'}]:[];
 const r=await handleAnnonces('annonce_fiches_a_relancer',{}, {env:{SUPABASE_SERVICE_ROLE_KEY:'fixture'},read,admin:true,user:{app_metadata:{role:'admin'}},now:()=>new Date('2026-11-26T12:00:00Z')});const d=await r.json();
 assert.equal(d.total,2);assert.equal(d.fiches.find(f=>f.ref===8366).lien,'https://www.tiktok.com/@corrige');assert.equal(d.fiches.find(f=>f.ref===8366).dernier_at,'2026-11-20T10:00:00Z');assert.equal(d.fiches[0].lien,'https://www.tiktok.com/@nouvelle');
});

// Bouton « Envoyé » (12 déc. 2026) : la fiche sort de « à relancer » et passe dans « Envoyées », les plus anciennes d'abord.
test('fiches envoyées : séparées de la liste à relancer, et le bouton note le jour', async () => {
  const fiches = [{ ref: 7001, lien_reseau: 'https://www.tiktok.com/@fichea' }, { ref: 7002, lien_reseau: 'https://www.tiktok.com/@ficheb' }, { ref: 7003, lien_reseau: 'https://www.tiktok.com/@fichec' }];
  const contacts = [{ ref: 7002, envoye_at: '2026-12-10T10:00:00Z', dernier_at: '2026-12-10T10:00:00Z' }, { ref: 7003, envoye_at: '2026-12-01T10:00:00Z' }];
  const appels = [];
  const read = async (url) => (url.startsWith('/rest/v1/profils_outil') ? fiches : url.startsWith('/rest/v1/contacts_lamia') ? contacts : []);
  const opts = { env: { SUPABASE_SERVICE_ROLE_KEY: 'x'.repeat(40), ANNONCE_SECRET: 'y'.repeat(40) }, read, call: async (u, o) => { appels.push([u, o?.body]); return { ok: true }; }, insert: async () => [], patch: async () => [], admin: true, user: { id: 'a' }, now: () => new Date('2026-12-12T12:00:00Z') };
  const a = await (await handleAnnonces('annonce_fiches_a_relancer', {}, opts)).json();
  assert.deepEqual(a.fiches.map((f) => f.ref), [7001]);
  assert.deepEqual([a.nb_a_relancer, a.nb_envoyees], [1, 2]);
  const e = await (await handleAnnonces('annonce_fiches_a_relancer', { vue: 'envoyees' }, opts)).json();
  assert.deepEqual(e.fiches.map((f) => f.ref), [7003, 7002]);
  assert.equal(e.fiches[0].envoye_at, '2026-12-01T10:00:00Z');
  await handleAnnonces('annonce_contact_envoye', { ref: 7001 }, opts);
  assert.deepEqual(JSON.parse(appels.at(-1)[1]), { ref: 7001, envoye_at: '2026-12-12T12:00:00.000Z', dernier_at: '2026-12-12T12:00:00.000Z' });
  await handleAnnonces('annonce_contact_envoye', { ref: 7001, annuler: true }, opts);
  assert.deepEqual(JSON.parse(appels.at(-1)[1]), { ref: 7001, envoye_at: null });
});
