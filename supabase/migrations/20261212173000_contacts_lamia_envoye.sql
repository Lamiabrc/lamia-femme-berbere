-- Fiches du live relancées (Lamia, 12 déc. 2026) : le bouton « Envoyé » note le jour de la relance
-- et sort la fiche de la liste « à relancer ». Colonne ajoutée, rien n'est modifié ni supprimé.
-- Retour arrière : alter table public.contacts_lamia drop column envoye_at;
alter table public.contacts_lamia add column if not exists envoye_at timestamptz;
