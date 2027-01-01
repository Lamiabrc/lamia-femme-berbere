-- Autorise les achats déjà vendus par l'appli mais refusés par la base (mini, écrin, réinvitation)
-- et le nouveau passage en live avec photo. Aucun achat existant n'est modifié.
begin;
set local lock_timeout = '3s';

alter table public.achats_unite drop constraint if exists achats_unite_type_check;
alter table public.achats_unite add constraint achats_unite_type_check check (
  type = any (array[
    'mise_en_relation', 'speed_dating', 'photo_match', 'coaching', 'coaching_30',
    'sauver_couple', 'live_priorite', 'prolonger_discussion', 'profil_avant',
    'qui_choisi', 'coeur_message', 'inviter_lamia', 'soiree_distance',
    'match_lamia', 'reinvitation', 'mini', 'ecrin', 'live_photo'
  ])
);

commit;
