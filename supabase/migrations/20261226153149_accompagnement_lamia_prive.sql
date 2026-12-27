-- Additif, sans reprise par email : un nouveau compte ne doit pas hériter des
-- réponses privées d'un ancien compte dont il réutilise l'adresse.
alter table public.confidence_threads add column if not exists owner_user_id uuid;
create index if not exists confidence_threads_owner_idx
  on public.confidence_threads (owner_user_id, last_message_at desc)
  where owner_user_id is not null;
comment on column public.confidence_threads.owner_user_id is
  'Compte propriétaire des conversations liées et questionnaires privés. Aucun backfill par email ; liaison historique uniquement par profil possédé et écriture conditionnelle. Pas de remise à NULL lors de la suppression du compte.';
-- RLS et révocations existantes restent en place : écritures serveur seulement.

-- Réponses privées hors de annonces.matching : les CAS du profil gardent une
-- URL courte, y compris pour quatre réponses de 2000 caractères Unicode.
create table if not exists public.confidence_questionnaires (
  id uuid primary key,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  reponses jsonb not null check (jsonb_typeof(reponses) = 'object'),
  created_at timestamptz not null default now()
);
create index if not exists confidence_questionnaires_owner_idx
  on public.confidence_questionnaires (owner_user_id, created_at desc);
alter table public.confidence_questionnaires enable row level security;
revoke all on public.confidence_questionnaires from public, anon, authenticated, service_role;
grant select, insert, delete on public.confidence_questionnaires to service_role;
comment on table public.confidence_questionnaires is
  'Réponses privées initiales, immuables par l API ; seules leurs références sont dans le matching du profil. Propriété par compte, jamais par email.';
