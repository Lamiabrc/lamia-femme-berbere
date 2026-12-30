-- Abonnements Google Play (30 déc. 2026)
alter table public.abonnements add column if not exists source text not null default 'stripe', add column if not exists play_token text, add column if not exists user_id uuid;
create unique index if not exists abonnements_play_token_key on public.abonnements (play_token);
