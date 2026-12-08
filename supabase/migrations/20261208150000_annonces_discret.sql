-- Mode discret (Prestige, 8 déc. 2026) : le profil n'est montré qu'aux personnes que la personne a choisies.
alter table public.annonces add column if not exists discret_at timestamptz;
