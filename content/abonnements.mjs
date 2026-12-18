// Formules d'abonnement « Trouve ton âme sœur » (choisies par Lamia le 29/10/2026, ramenées à 3 le 31/10/2026 : prix de lancement).
// Prix en centimes, TTC. Partagé par le site (affichage) et le serveur (paiement) :
// le prix payé est toujours relu ici côté serveur, jamais repris du navigateur.
export const FORMULES = [
  // Grille nettoyée (Lamia, 28 nov. 2026) : 14 jours de discussion pour tous, plus de promesse de speed dating chaque mois.
  { id: 'decouverte', nom: 'Découverte', mois: 0, accroche: 'Pour commencer, sans rien payer',
    // Refonte de la page (12 déc. 2026) : une promesse et 4 points forts par formule, le reste replié.
    promesse: 'Pour commencer, sans rien payer.', forts: ['Swipe sans limite', '1 match à la fois, renouvelé dès qu’il se termine', '14 jours pour discuter'],
    avantages: ['Ton profil vérifié et affiché anonymement', 'Swipe sans limite, et tu peux revenir sur le dernier profil', 'Matchs gratuits, 1 à la fois : dès qu’il se termine, un autre peut commencer', '14 jours de discussion avec ton match', 'Le nombre de personnes qui t’ont choisi·e'],
    mises: 1, speedDatings: 0, swipesJour: null, matchs: 1, coeursMois: 0, discussionJours: 14, retourSwipe: 1 },
  { id: 'passion', nom: 'Passion', mois: 900, accroche: 'Le choix des cœurs sérieux', vedette: true,
    promesse: 'Vois qui tu rencontres, et qui t’a déjà choisi·e.', forts: ['Ses photos, dès que vous matchez', 'Qui t’a choisi·e, en tête de ta pile', '3 matchs en cours au lieu d’1', '3 cœurs avec ton mot, chaque mois'],
    avantages: ['Les photos de tes matchs, s’ils ou elles acceptent', 'Qui t’a choisi·e : les profils qui t’ont swipé·e, en tête de ta pile', 'Matchs illimités, 3 en cours en même temps', '3 cœurs animés, mot facultatif inclus, chaque mois', 'Les mots d’amour animés et la lettre scellée dans tes discussions', 'Seconde chance : après un cœur refusé, tu peux renvoyer ta demande, 2 fois par profil', 'Revenir en arrière dans le swipe, jusqu’à 10 profils', '1 speed dating par mois, quand une soirée est organisée', 'Échange de numéros avec votre accord à tous les deux, même si ton match n’est pas abonné·e', 'Tout ce que contient Découverte'],
    mises: null, speedDatings: 1, photoMatch: true, swipesJour: null, quiMaChoisi: true, relancesRefus: 2, matchs: 3, coeursMois: 3, discussionJours: 14, retourSwipe: 10 },
  { id: 'prestige', nom: 'Prestige', mois: 2900, lancement: { prix: 2200, places: 20 }, accroche: 'Le maximum de chances, en priorité',
    promesse: 'Sois vu·e en premier, en toute discrétion.', fortsTitre: 'Tout Passion, et en plus :', forts: ['Tes cœurs arrivent en premier', 'Ton profil mis en avant 31 jours chaque mois', 'Présenté·e en live par Lamia, 1 fois par mois', 'Mode discret : visible seulement par qui tu choisis'],
    // Refonte du 8 déc. 2026 (Lamia, après étude de Tinder Platinum, HingeX, Meetic) : 4 avantages que Passion n'a pas.
    avantages: ['Tes cœurs passent en premier : ton profil arrive en tête chez les personnes que tu choisis', 'Ton profil mis en avant 31 jours chaque mois, et en priorité dans le matching', 'Présenté·e en live par Lamia, une fois par mois', 'Mode discret : ton profil n’est visible que par les personnes que tu choisis', 'Matchs illimités, 6 en cours en même temps', '10 cœurs animés, mot facultatif inclus, chaque mois', 'Tout ce que contient Passion'],
    mises: null, speedDatings: 2, prioritaire: true, coeursPrioritaires: true, discret: true, presenteLive: true, avantJours: 31, coeursMois: 10, remiseCoaching: 20, photoMatch: true, swipesJour: null, quiMaChoisi: true, relancesRefus: 4, retourSwipe: null, matchs: 6, discussionJours: 14 },
];
// Les abonnés Prestige d'avant le 29 nov. 2026 gardent leurs discussions sans limite (Lamia, 28 nov. 2026).
export const PRESTIGE_SANS_LIMITE_AVANT = '2026-11-29T00:00:00+01:00';
// À l'année : 2 mois offerts (on paie 10 mois).
// Prix de lancement : valable pour les premiers abonnés, qui le gardent tant qu'ils restent abonnés (prix fixé chez Stripe à l'inscription).
export const prixMensuel = (f, pris = 0) => (f.lancement && pris < f.lancement.places ? f.lancement.prix : f.mois);
export const prixAnnuel = (f, pris = Infinity) => prixMensuel(f, pris) * 10;
export const UNITES = [
  // Plus vendue depuis le 28 nov. 2026 (aucune vente, fait concurrence à Passion) ; gardée pour lire les anciens achats et les cadeaux.
  { id: 'mise_en_relation', nom: 'Une place de match en plus', prix: 500, jours: 30, horsVente: true, texte: 'Un match en cours de plus, pendant 30 jours, sans changer de formule.' },
  { id: 'speed_dating', nom: 'Une soirée de speed dating', prix: 1200, court: 'Ta place au Bal masqué virtuel kabyle.', texte: 'Une place pour une soirée de speed dating en ligne, à utiliser quand tu veux.' },
  // Plus vendue depuis le 28 nov. 2026 (aucune vente) ; gardée pour les visios déjà achetées.
  { id: 'coaching', nom: 'Une visio de coaching avec Lamia', prix: 1500, horsVente: true, texte: '15 minutes en visio avec Lamia, sans enregistrement. Tu choisis ton créneau dans Mon espace après l’achat. -20 % avec Prestige.' },
  { id: 'coaching_30', nom: 'Coaching de 30 minutes et match manuel', prix: 3900, court: '30 minutes en visio avec Lamia, qui cherche avec toi et lance la mise en relation.', texte: '30 minutes en visio avec Lamia, sans enregistrement. Vous faites le point sur ta recherche, puis elle cherche avec toi, en direct, les profils qui te correspondent et lance la mise en relation tout de suite. Tu choisis ton créneau dans Mon espace après l’achat. -20 % avec Prestige.' },
  { id: 'sauver_couple', nom: 'Sauver mon couple', prix: 8900, texte: 'Une séance de love coaching : 1 heure en visio avec Lamia, à deux ou seul·e, sans enregistrement. Un accompagnement, sans garantie de résultat et sans remplacer une thérapie. Tu choisis ton créneau dans Mon espace après l’achat. -20 % avec Prestige.' },
  // Soirée à deux à distance (Lamia, 17 nov. 2026) : incluse dans les abonnements Couple, ou vendue seule.
  // 6 € la soirée (grille couples du 28 nov. 2026) : l'abonnement Amour à 9,90 € les inclut sans limite.
  { id: 'soiree_distance', nom: 'Une soirée à deux à distance', prix: 600, couple: true, texte: 'Votre salle virtuelle rien qu’à vous deux, pendant 2 heures, avec le fond de soirée que vous choisissez et le programme d’amour pour vous guider. Incluse avec l’abonnement Couple. Vous réservez dans Notre couple, onglet Moments.' },
  // Plus vendu depuis le 15 nov. 2026 (Lamia ne vend rien en live) ; gardé pour lire d'anciens achats.
  { id: 'live_priorite', nom: 'Passage en priorité en live', prix: 500, horsVente: true, texte: 'Lamia présente ton annonce en priorité à son prochain live.' },
  // S'achètent seulement depuis Mon espace : ils concernent un compte, un match ou une discussion.
  // Plus vendu depuis le 28 nov. 2026 : on ne fait pas payer pour prolonger une conversation.
  { id: 'prolonger_discussion', nom: 'Prolonger la discussion', prix: 300, jours: 7, horsVente: true, depuisEspace: true, texte: '7 jours de plus avec ton match, pour vous deux. Depuis ta discussion, dans Mon espace.' },
  { id: 'profil_avant', nom: 'Profil mis en avant', prix: 500, jours: 7, depuisEspace: true, court: 'En tête du swipe pendant 7 jours.', texte: 'Ton profil passe en tête du swipe pendant 7 jours, auprès des personnes qui correspondent à ses critères.' },
  { id: 'qui_choisi', nom: 'Voir qui t’a choisi·e', prix: 200, heures: 24, depuisEspace: true, texte: 'Les numéros anonymes des profils qui t’ont choisi·e, en tête de ton swipe, pendant 24 heures.' },
  // Vendus par 3 (Lamia, 28 nov. 2026) : 18 paiements ouverts pour 2 réussis à 2 € l'un.
  // Plus vendu depuis le 30 nov. 2026 (exigence Stripe : pas de paiement par message) : uniquement inclus chaque mois dans les formules.
  { id: 'coeur_message', nom: '3 cœurs avec message', prix: 500, lot: 3, horsVente: true, depuisEspace: true, lien: '/rencontres/swipe/', texte: 'Ton cœur arrive avec une phrase de toi : ton profil passe en tête de sa pile, ta phrase affichée. Anonyme, numéros et liens masqués. Depuis le swipe.' },
  // Nouvelle invitation après un refus ; le mot personnel reste facultatif et gratuit.
  // Vente fermée côté serveur tant que REINVITATION_PAYANTE_ACTIVE n'est pas explicitement activée.
  { id: 'reinvitation', nom: 'Une réinvitation', prix: 300, lot: 1, depuisEspace: true, lien: '/mon-espace/#coeurs-envoyes', texte: 'Une nouvelle invitation après un refus. Tu peux y joindre un mot, gratuitement, ou l’envoyer sans mot. La personne reste libre de répondre ou non.' },
  { id: 'coeur_anime', nom: 'Un cœur animé', prix: 200, lot: 1, depuisEspace: true, lien: '/rencontres/swipe/', texte: 'Un cœur animé pour inviter un profil. Tu peux y joindre un mot, gratuitement, ou l’envoyer sans mot. La personne reste libre de répondre ou non.' },
  // La Mini (Lamia, 2 déc. 2026) : petite formule d'essai de 7 jours, un seul paiement. Pas un paiement par message (règle Stripe) :
  // un accès limité dans le temps qui contient 1 cœur avec ton petit mot et « Qui m'a choisi·e » pendant 7 jours.
  // Ouverte le 2 déc. 2026 à la demande de Lamia (message envoyé à Stripe en parallèle).
  { id: 'mini', nom: 'Découvre ton match', prix: 500, jours: 7, horsVente: false, depuisEspace: true, lien: '/rencontres/swipe/', court: 'Un cœur avec ton mot doux, sa photo si vous matchez, et vos numéros. 7 jours, sans abonnement.', texte: 'Tu as un coup de cœur ? Avec « Découvre ton match », envoie-lui ton cœur TAYRI avec un mot doux ; si vous matchez, vois sa photo (s’il ou elle l’accepte) et échangez vos numéros. Pendant 7 jours, un seul paiement, sans abonnement.' },
  // Inviter Lamia dans sa discussion de match, comme une wali (Lamia, 16 nov. 2026).
  { id: 'inviter_lamia', nom: 'Inviter Lamia dans votre discussion', prix: 2000, horsVente: true, depuisEspace: true, texte: 'Lamia rejoint votre discussion, comme une wali : elle vous lit et vous conseille, tous les deux. Depuis ta discussion, dans Mon espace.' },
  // Lamia met en relation à la main, ou un membre lui demande de le faire : 8 € payés par celui qui demande (Lamia, 26 nov. 2026).
  { id: 'match_lamia', nom: 'Lamia vous met en relation', prix: 800, depuisEspace: true, lien: '/rencontres/swipe/', court: 'Tu choisis un profil, Lamia vous présente. Sans attendre son cœur.', texte: 'Tu choisis un profil. Lamia regarde vos deux profils et vous met en relation, sans attendre son cœur. Vous êtes prévenus tous les deux et une discussion privée s’ouvre. Depuis « Voir le profil », dans le swipe.' },
  // L'écrin des mots d'amour (12 déc. 2026) : accès de 7 jours aux mots d'amour animés des discussions, un seul paiement.
  // Pas un paiement par message (règle Stripe) : un accès limité dans le temps, comme « Découvre ton match ». Inclus dans Passion et Prestige.
  { id: 'ecrin', nom: 'L’écrin des mots d’amour', prix: 299, jours: 7, depuisEspace: true, lien: '/mon-espace/#discussion', court: 'Tous les mots d’amour animés et la lettre scellée dans tes discussions, pendant 7 jours.', texte: 'Tous les mots d’amour animés et la lettre scellée, dans toutes tes discussions, pendant 7 jours. Un seul paiement, sans abonnement. Inclus avec Passion et Prestige.' },
  { id: 'photo_match', nom: 'La photo de ton match', prix: 300, heures: 1, depuisEspace: true, texte: 'Visible pendant 1 heure, si ton match accepte de la transmettre. Depuis Mon espace, pendant le match.' },
];
// Visuel de chaque prestation de coaching.
export const FONDS_COACHING = { coaching: ['prestige', 'Salle de coaching, formule Prestige'], coaching_30: ['match-manuel', 'Coaching et match manuel'], sauver_couple: ['couple', 'Coaching couple'] };
// Prestige : -20 % sur le love coaching (Lamia, 15 nov. 2026).
export const COACHINGS = ['coaching', 'coaching_30', 'sauver_couple'];
export const prixCoaching = (u, f) => (COACHINGS.includes(u.id) && f?.remiseCoaching ? Math.round((u.prix * (100 - f.remiseCoaching)) / 100) : u.prix);
export const formule = (id) => FORMULES.find((f) => f.id === id) || null;
// Abonnements couple (grille de Lamia du 28 nov. 2026, en ligne le 12 déc.) : Amour 9,90 €, Union 14,90 €, pour vous deux.
// Les identifiants restent « couple » et « couple_prestige » (abonnements et code existants). Plus de lignes « Bientôt ».
export const COUPLE = { id: 'couple', nom: 'Amour', mois: 990, accroche: 'Pour vous deux', promesse: 'Tout l’espace couple, pour vous deux.',
  avantages: ['Tous les jeux, même « Un peu piquant » et « Coquin »', 'Tous les mots doux, animés, et ton mot à toi', 'Les soirées à deux à distance, sans limite', 'Un seul abonnement pour vous deux'] };
export const COUPLE_PRESTIGE = { id: 'couple_prestige', nom: 'Union', mois: 1490, accroche: 'Jusqu’au mariage', promesse: 'Pour préparer votre mariage ensemble.', remiseCoaching: 20,
  avantages: ['Tout Amour', '-20 % sur « Sauver mon couple » et le coaching avec Lamia', 'Un plus beau cadeau de Lamia le jour de votre mariage', 'Un seul abonnement pour vous deux'] };
export const FORMULES_COUPLE = [COUPLE, COUPLE_PRESTIGE];
export const formuleCouple = (id) => FORMULES_COUPLE.find((f) => f.id === id) || null;
export const unite = (id) => UNITES.find((u) => u.id === id) || null;
export const euros = (c) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: c % 100 ? 2 : 0 }).format(c / 100);
