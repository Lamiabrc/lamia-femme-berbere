import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('réinvitation : migration conserve achats et RLS, accepte le nouveau crédit et rejette les types inconnus', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`create role anon;
    create table public.achats_unite(id integer primary key, type text not null,
      quantite integer not null check (quantite between 1 and 10),
      constraint achats_unite_type_check check (type in ('mise_en_relation', 'coeur_message')));
    alter table public.achats_unite enable row level security;
    grant select on public.achats_unite to anon;
    insert into public.achats_unite values (1, 'mise_en_relation', 1), (2, 'coeur_message', 3);`);
  const avant = (await db.query('select * from public.achats_unite order by id')).rows;
  const migration = await readFile(new URL('../supabase/migrations/20261211153543_achats_unite_reinvitation.sql', import.meta.url), 'utf8');
  await db.exec(migration);
  assert.deepEqual((await db.query('select * from public.achats_unite order by id')).rows, avant);
  assert.equal((await db.query("select relrowsecurity from pg_class where oid = 'public.achats_unite'::regclass")).rows[0].relrowsecurity, true);
  await db.exec('set role anon');
  assert.deepEqual((await db.query('select * from public.achats_unite')).rows, []);
  await db.exec('reset role');
  const existants = ['speed_dating', 'photo_match', 'coaching', 'coaching_30', 'sauver_couple', 'live_priorite', 'prolonger_discussion', 'profil_avant', 'qui_choisi', 'inviter_lamia', 'soiree_distance', 'match_lamia'];
  for (const [i, type] of existants.entries()) await db.query('insert into public.achats_unite values ($1, $2, 1)', [i + 10, type]);
  await db.exec("insert into public.achats_unite values (100, 'reinvitation', 1)");
  await assert.rejects(db.exec("insert into public.achats_unite values (101, 'inconnu', 1)"));
  await assert.rejects(db.exec("insert into public.achats_unite values (102, 'reinvitation', 0)"));
  await db.exec(migration);
  assert.equal((await db.query("select count(*)::int as n from public.achats_unite where type = 'reinvitation'")).rows[0].n, 1);
});
