-- Débat du soir (votes et avis) et formule « Dossier Diaspora » de l'agence. Ajouts seulement : aucune donnée modifiée.
begin;
set local lock_timeout = '3s';

create table if not exists public.debat_votes (
  debat_id uuid not null,
  votant text not null,
  reseau text not null,
  choix text not null check (choix in ('oui', 'non', 'nuance')),
  created_at timestamptz not null default now(),
  primary key (debat_id, votant)
);
create index if not exists debat_votes_reseau on public.debat_votes (debat_id, reseau);
alter table public.debat_votes enable row level security;
revoke all on public.debat_votes from anon, authenticated;
grant all on public.debat_votes to service_role;
comment on table public.debat_votes is 'Votes du débat du soir. Empreintes propres à chaque débat, jamais de nom ni de compte.';

create table if not exists public.debat_avis (
  id uuid primary key default gen_random_uuid(),
  debat_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  texte text not null check (char_length(texte) between 5 and 400),
  created_at timestamptz not null default now()
);
create index if not exists debat_avis_debat on public.debat_avis (debat_id, created_at desc);
create index if not exists debat_avis_user on public.debat_avis (user_id);
alter table public.debat_avis enable row level security;
revoke all on public.debat_avis from anon, authenticated;
grant all on public.debat_avis to service_role;
comment on table public.debat_avis is 'Avis écrits par les membres pour le débat du soir. Lus par Lamia seulement, sans le nom.';

alter table public.agence_contrats drop constraint if exists agence_contrats_formule_check;
alter table public.agence_contrats add constraint agence_contrats_formule_check check (formule in ('essentiel', 'engagement', 'sur_mesure', 'diaspora'));
commit;
