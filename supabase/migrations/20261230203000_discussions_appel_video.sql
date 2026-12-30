-- Appel vidéo dans les discussions (30 déc. 2026)
alter table public.discussions add column if not exists video_at timestamptz, add column if not exists video_par text check (video_par in ('a','b'));
