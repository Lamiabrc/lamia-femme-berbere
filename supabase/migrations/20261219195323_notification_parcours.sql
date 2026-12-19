-- Campagne Push versionnée : aucune adresse, clé Push ou pièce privée dans le journal.
create table public.notification_parcours_campagnes (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{0,100}$'),
  titre text not null check (length(titre) between 1 and 120),
  texte text not null check (length(texte) between 1 and 200),
  lien text not null check (lien like '/%' and lien not like '//%' and length(lien) <= 300),
  audience jsonb not null check (jsonb_typeof(audience) = 'array' and jsonb_array_length(audience) <= 100000),
  cree_par uuid not null,
  created_at timestamptz not null default now()
);

create table public.notification_parcours_envois (
  campagne_id text not null references public.notification_parcours_campagnes(id),
  -- Pas de FK vers push_subscriptions : une désinscription ne doit pas effacer la preuve d'envoi.
  subscription_id uuid not null,
  user_id uuid not null,
  etat text not null check (etat in ('en_cours', 'acceptee', 'echec', 'expiree', 'ignoree', 'incertaine')),
  tentatives integer not null check (tentatives >= 1),
  execution_id uuid not null,
  commence_at timestamptz not null default now(),
  termine_at timestamptz,
  statut_http integer check (statut_http between 100 and 599),
  motif text check (length(motif) <= 80),
  primary key (campagne_id, subscription_id),
  check ((etat = 'en_cours' and termine_at is null) or (etat <> 'en_cours' and termine_at is not null))
);

alter table public.notification_parcours_campagnes enable row level security;
alter table public.notification_parcours_envois enable row level security;
revoke all on public.notification_parcours_campagnes, public.notification_parcours_envois from public, anon, authenticated, service_role;
-- L'audience et le contenu d'une campagne existante sont immuables pour l'application.
grant select, insert on public.notification_parcours_campagnes to service_role;
grant select, insert, update on public.notification_parcours_envois to service_role;

comment on table public.notification_parcours_campagnes is 'Campagnes privées, contenu et audience figés par version ; aucun email.';
comment on table public.notification_parcours_envois is 'Revendication atomique par abonnement ; succès et résultats incertains exclus de la reprise automatique.';
notify pgrst, 'reload schema';
