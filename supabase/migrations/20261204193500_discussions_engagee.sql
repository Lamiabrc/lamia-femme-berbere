-- Règle de Lamia (4 déc. 2026) : la place de match n'est prise qu'au premier échange réciproque
-- (chacun a écrit au moins un message). Avant, la discussion est ouverte mais la place reste libre.
alter table public.discussions add column if not exists engagee_at timestamptz;
update public.discussions d set engagee_at = (
  select max(premier) from (
    select min(m.created_at) as premier from public.discussion_messages m
    where m.discussion_id = d.id and m.auteur in (d.a_user, d.b_user) group by m.auteur
  ) x having count(*) = 2)
where d.engagee_at is null;
