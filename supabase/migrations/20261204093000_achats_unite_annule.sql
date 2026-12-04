-- Lamia peut annuler un achat à l'unité depuis l'onglet Ventes : le service s'arrête, le remboursement se fait dans Stripe.
alter table public.achats_unite add column if not exists annule_at timestamptz;
