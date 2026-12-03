-- Agence matrimoniale de Lamia (3 déc. 2026) : demandes de rendez-vous découverte, contrats, rétractation, paiements, suivi.
create table if not exists public.agence_contrats (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  jeton uuid not null default gen_random_uuid(),
  user_id uuid,
  prenom text not null,
  nom text,
  email text not null,
  telephone text,
  message text,
  formule text not null check (formule in ('essentiel', 'engagement', 'sur_mesure')),
  paiement text not null default '1x' check (paiement in ('1x', '3x')),
  prix_centimes integer,
  recherche text,
  statut text not null default 'decouverte' check (statut in ('decouverte', 'contrat_envoye', 'signe', 'en_cours', 'termine', 'retracte', 'annule')),
  contrat_envoye_at timestamptz,
  signe_at timestamptz,
  signature_nom text,
  signature_ip text,
  contrat_texte jsonb,
  retracte_at timestamptz,
  fin_at timestamptz,
  echeances_payees integer not null default 0,
  relance_echeance integer not null default 0,
  paye_centimes integer not null default 0,
  presentations integer not null default 0,
  notes text
);
create index if not exists agence_contrats_statut on public.agence_contrats (statut, created_at desc);
alter table public.agence_contrats enable row level security;
revoke all on public.agence_contrats from anon, authenticated;
grant all on public.agence_contrats to service_role;

-- Paiement d'une échéance : enregistré une seule fois (rejouable sans doublon), jamais pendant la rétractation.
create or replace function public.agence_paiement(p_id uuid, p_echeance integer, p_montant integer)
returns boolean language sql security definer set search_path = public as $$
  with m as (
    update agence_contrats set echeances_payees = p_echeance, paye_centimes = paye_centimes + p_montant,
      statut = case when statut = 'signe' then 'en_cours' else statut end, updated_at = now()
    where id = p_id and echeances_payees = p_echeance - 1 and statut in ('signe', 'en_cours')
      and signe_at < now() - interval '14 days'
    returning 1)
  select exists (select 1 from m);
$$;
revoke all on function public.agence_paiement(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.agence_paiement(uuid, integer, integer) to service_role;
