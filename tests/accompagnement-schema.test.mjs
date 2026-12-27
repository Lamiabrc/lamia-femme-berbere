import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const migration = await readFile(new URL('../supabase/migrations/20261226153149_accompagnement_lamia_prive.sql', import.meta.url), 'utf8');

test('migration privée : privilèges limités, aucun rattachement par email et suppression des réponses avec le compte', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create schema auth;
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create table auth.users (id uuid primary key);
      create table public.confidence_threads (id uuid primary key, email text, last_message_at timestamptz default now());
      insert into public.confidence_threads (id,email) values ('10000000-0000-4000-8000-000000000001','recette@example.invalid');
      alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
    `);
    await db.exec(migration);
    await db.exec(migration);
    const [{ rows: droits }, { rows: proprietaires }, { rows: rls }] = await Promise.all([
      db.query(`select has_table_privilege('anon','public.confidence_questionnaires','SELECT') anonyme,
        has_table_privilege('authenticated','public.confidence_questionnaires','SELECT') membre,
        has_table_privilege('service_role','public.confidence_questionnaires','SELECT') serveur_lire,
        has_table_privilege('service_role','public.confidence_questionnaires','INSERT') serveur_creer,
        has_table_privilege('service_role','public.confidence_questionnaires','DELETE') serveur_effacer,
        has_table_privilege('service_role','public.confidence_questionnaires','UPDATE') serveur_modifier`),
      db.query('select owner_user_id from public.confidence_threads'),
      db.query("select relrowsecurity from pg_class where oid='public.confidence_questionnaires'::regclass"),
    ]);
    assert.deepEqual(droits[0], { anonyme: false, membre: false, serveur_lire: true, serveur_creer: true, serveur_effacer: true, serveur_modifier: false });
    assert.equal(proprietaires[0].owner_user_id, null);
    assert.equal(rls[0].relrowsecurity, true);
    await db.exec(`
      insert into auth.users values ('20000000-0000-4000-8000-000000000001');
      update public.confidence_threads set owner_user_id='20000000-0000-4000-8000-000000000001';
      set role service_role;
      insert into public.confidence_questionnaires (id,owner_user_id,reponses)
      values ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','{"besoins":"Réponse de recette"}');
      reset role;
    `);
    await assert.rejects(db.exec(`set role authenticated; select * from public.confidence_questionnaires`), (e) => e.code === '42501');
    await db.exec('reset role');
    await db.exec("delete from auth.users where id='20000000-0000-4000-8000-000000000001'");
    assert.equal((await db.query('select * from public.confidence_questionnaires')).rows.length, 0);
    assert.equal((await db.query('select owner_user_id from public.confidence_threads')).rows[0].owner_user_id, '20000000-0000-4000-8000-000000000001');
  } finally { await db.close(); }
});
