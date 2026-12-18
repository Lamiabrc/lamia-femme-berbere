-- Le match et les messages restent intacts pour les deux membres.
alter table public.discussions
  add column a_efface_avant timestamptz,
  add column b_efface_avant timestamptz;
