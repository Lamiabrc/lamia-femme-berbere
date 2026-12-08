-- Lamia (8 déc. 2026) : seulement une petite tendance quotidienne dans le tableau de bord ; l'analytique complète est dans Google Analytics.
create or replace function public.visites_tendance(p_today date, p_days integer default 14)
returns json language sql stable security definer set search_path = public as $$
  with j as (select generate_series(p_today - (p_days - 1), p_today, interval '1 day')::date as day),
  v as (select day, count(distinct visitor) as visiteurs, count(*) as vues from page_views
        where day between p_today - (p_days - 1) and p_today and event is null group by day)
  select json_build_object(
    'aujourdhui', json_build_object('visiteurs', coalesce((select visiteurs from v where day = p_today), 0), 'vues', coalesce((select vues from v where day = p_today), 0)),
    'hier', coalesce((select visiteurs from v where day = p_today - 1), 0),
    'jours', coalesce((select json_agg(json_build_object('day', j.day, 'visiteurs', coalesce(v.visiteurs, 0)) order by j.day) from j left join v using (day)), '[]'::json));
$$;
revoke all on function public.visites_tendance(date, integer) from public, anon, authenticated;
grant execute on function public.visites_tendance(date, integer) to service_role;
