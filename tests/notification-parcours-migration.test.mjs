import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('migration locale : tables privées, audience immuable et une seule revendication par abonnement', async () => {
  const db = new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
    const sql = await readFile(new URL('../supabase/migrations/20261219195323_notification_parcours.sql', import.meta.url), 'utf8');
    await db.exec(sql);
    const { rows } = await db.query(`select relname, relrowsecurity,
      has_table_privilege('anon', oid, 'SELECT') as anon_lit,
      has_table_privilege('authenticated', oid, 'INSERT') as membre_ecrit,
      has_table_privilege('service_role', oid, 'SELECT') as serveur_lit,
      has_table_privilege('service_role', oid, 'UPDATE') as serveur_modifie
      from pg_class where relname in ('notification_parcours_campagnes','notification_parcours_envois') order by relname`);
    assert.equal(rows.length, 2);
    for (const r of rows) { assert.equal(r.relrowsecurity, true); assert.equal(r.anon_lit, false); assert.equal(r.membre_ecrit, false); assert.equal(r.serveur_lit, true); }
    assert.equal(rows[0].serveur_modifie, false); assert.equal(rows[1].serveur_modifie, true);
    await db.exec(`insert into public.notification_parcours_campagnes(id,titre,texte,lien,audience,cree_par)
      values ('parcours-tayri-2026-12-v1','Choisis ton parcours','Deux choix','/rencontres/#parcours','[]','10000000-0000-4000-8000-000000000001')`);
    const claim = `insert into public.notification_parcours_envois(campagne_id,subscription_id,user_id,etat,tentatives,execution_id)
      values ('parcours-tayri-2026-12-v1','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','en_cours',1,'30000000-0000-4000-8000-000000000001')
      on conflict (campagne_id,subscription_id) do nothing returning subscription_id`;
    assert.equal((await db.query(claim)).rows.length, 1);
    assert.equal((await db.query(claim)).rows.length, 0);
    await assert.rejects(db.exec("update public.notification_parcours_envois set etat='acceptee'"), /check constraint/);
    await db.exec("update public.notification_parcours_envois set etat='acceptee',termine_at=now(),statut_http=201");
    assert.equal((await db.query("select count(*)::int as n from public.notification_parcours_envois where etat='acceptee'")).rows[0].n, 1);
  } finally { await db.close(); }
});
