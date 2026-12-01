-- Membres actifs (Lamia, 1er déc. 2026) : l'appli ne s'occupe que des personnes venues récemment.
-- Activité = connexion, swipe ou choix fait soi-même (pas ceux créés par l'appli ou Lamia), message envoyé ou alerte lue. Réservé au serveur (service_role).
create or replace function public.membres_actifs(jours integer default 14)
returns table (user_id uuid)
language sql stable security definer set search_path = public, auth
as $$
  with depuis as (select now() - make_interval(days => greatest(1, least(jours, 365))) as t)
  select distinct x.uid from (
    select u.id as uid from auth.users u, depuis where u.last_sign_in_at >= depuis.t
    union select a.user_id from public.annonce_interets i join public.annonces a on a.id = i.demandeur_id, depuis where i.via in ('swipe','bouton','reponse') and i.created_at >= depuis.t
    union select a.user_id from public.annonce_passes p join public.annonces a on a.id = p.demandeur_id, depuis where p.created_at >= depuis.t
    union select m.auteur from public.discussion_messages m, depuis where m.created_at >= depuis.t
    union select al.user_id from public.alertes_membres al, depuis where al.vu_at >= depuis.t
  ) x where x.uid is not null;
$$;
revoke all on function public.membres_actifs(integer) from public, anon, authenticated;
grant execute on function public.membres_actifs(integer) to service_role;
