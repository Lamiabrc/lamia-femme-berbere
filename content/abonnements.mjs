// Formules d'abonnement « Trouve ton âme sœur » (choisies par Lamia le 29/10/2026, ramenées à 3 le 31/10/2026 : prix de lancement).
// Prix en centimes, TTC. Partagé par le site (affichage) et le serveur (paiement) :
// le prix payé est toujours relu ici côté serveur, jamais repris du navigateur.
export const FORMULES = [
  // Grille nettoyée (Lamia, 28 nov. 2026) : 14 jours de discussion pour tous, plus de promesse de speed dating chaque mois.
  { id: 'decouverte', nom: 'Découverte', mois: 0, accroche: 'Pour découvrir TAYRI et faire ta première rencontre sérieuse',
    // Refonte de la page (12 déc. 2026) : une promesse et 4 points forts par formule, le reste replié.
    promesse: 'Pour découvrir TAYRI et faire ta première rencontre sérieuse.', forts: ['Swipe sans limite parmi les profils examinés par Lamia', '1 match en cours à la fois : tu choisis, tu discutes, tu avances', '14 jours pour discuter avec ton match', 'Tu vois combien de personnes t’ont choisi·e'],
    avantages: ['Ton profil examiné par Lamia et affiché anonymement avec ton accord', 'Swipe sans limite, et tu peux revenir sur le dernier profil', '1 match en cours à la fois : tu choisis, tu discutes, tu avances', '14 jours pour discuter avec ton match', 'Tu vois combien de personnes t’ont choisi·e', 'Après validation de ton questionnaire, liste d’attente gratuite pour l’aide de Lamia ; elle accepte ou refuse ensuite l’accompagnement selon ses disponibilités'],
    mises: 1, speedDatings: 0, swipesJour: null, matchs: 1, coeursMois: 0, discussionJours: 14, retourSwipe: 1 },
  { id: 'passion', nom: 'Passion', mois: 900, accroche: 'Le choix des cœurs sérieux', vedette: true,
    promesse: 'Vois qui t’a choisi·e, et confie ta recherche à Lamia si tu le souhaites.', forts: ['Après validation de ton questionnaire, ta demande d’accompagnement acceptée automatiquement avec ta formule active confirmée par TAYRI', 'Les photos de tes matchs, dès que vous vous choisissez tous les deux et avec leur accord', 'Qui t’a choisi·e : les profils qui t’ont envoyé un cœur, en tête de ta pile', '3 matchs en cours en même temps, au lieu d’1', 'Échange de numéros avec votre accord à tous les deux, même si ton match n’est pas abonné·e'],
    avantages: ['Après validation de ton questionnaire, ta demande d’accompagnement à Lamia acceptée automatiquement avec ta formule active confirmée par TAYRI : échanges privés et propositions selon ses disponibilités et les profils disponibles, sans rendez-vous individuel ni résultat garanti', 'Les photos de tes matchs, dès que vous vous choisissez tous les deux et avec leur accord', 'Qui t’a choisi·e : les profils qui t’ont envoyé un cœur, en tête de ta pile', '3 matchs en cours en même temps, au lieu d’1', 'Échange de numéros avec votre accord à tous les deux, même si ton match n’est pas abonné·e', '1 speed dating en visio par mois, quand une soirée est organisée', '3 cœurs avec ton mot chaque mois, les mots d’amour animés et la lettre scellée', 'Revenir en arrière dans le swipe, jusqu’à 10 profils', 'Tout ce que contient Découverte, avec acceptation automatique de ta demande d’accompagnement après validation de ton questionnaire'],
    accompagnementLamiaAuto: true, mises: null, speedDatings: 1, photoMatch: true, swipesJour: null, quiMaChoisi: true, relancesRefus: 2, matchs: 3, coeursMois: 3, discussionJours: 14, retourSwipe: 10 },
  { id: 'prestige', nom: 'Prestige', mois: 2900, lancement: { prix: 2200, places: 20 }, accroche: 'Le maximum de chances, en priorité',
    promesse: 'Sois vu·e en premier, en toute discrétion, avec Lamia à tes côtés.', fortsTitre: 'Tout Passion, et en plus :', forts: ['Appel vidéo privé avec tes matchs, sans donner ton numéro : ton match le rejoint même sans abonnement', 'Mode discret : ton profil n’est visible que par les personnes que tu choisis', 'Tes cœurs arrivent en premier chez les personnes que tu choisis', 'Ton profil mis en avant et prioritaire dans le matching'],
    // Refonte du 8 déc. 2026 (Lamia, après étude de Tinder Platinum, HingeX, Meetic) : 4 avantages que Passion n'a pas.
    avantages: ['Appel vidéo privé avec tes matchs (2 heures par appel, rien n’est enregistré), sans donner ton numéro : ton match le rejoint même sans abonnement', 'Présenté·e en live par Lamia, 1 fois par mois, sans nom ni coordonnées, uniquement avec ton accord', 'Mode discret : ton profil n’est visible que par les personnes que tu choisis', 'Tes cœurs arrivent en premier chez les personnes que tu choisis', 'Ton profil mis en avant 31 jours chaque mois et prioritaire dans le matching', '6 matchs en cours en même temps', '2 speed datings en visio par mois, quand des soirées sont organisées', '10 cœurs avec ton mot chaque mois', 'Revenir en arrière dans le swipe sans limite', '-20 % sur le coaching avec Lamia', 'Tout ce que contient Passion'],
    accompagnementLamiaAuto: true, mises: null, speedDatings: 2, appelVideo: true, prioritaire: true, coeursPrioritaires: true, discret: true, presenteLive: true, avantJours: 31, coeursMois: 10, remiseCoaching: 20, photoMatch: true, swipesJour: null, quiMaChoisi: true, relancesRefus: 4, retourSwipe: null, matchs: 6, discussionJours: 14 },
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
  { id: 'coaching_30', nom: 'Coaching de 30 minutes et match manuel', prix: 3900, court: '30 minutes en visio avec Lamia pour faire le point et examiner les profils disponibles, sans match garanti.', texte: '30 minutes en visio avec Lamia, sans enregistrement. Vous faites le point sur ta recherche, puis elle examine avec toi les profils disponibles. Une proposition reste soumise à l’accord de chaque personne ; aucun match ni résultat amoureux n’est garanti. Tu choisis ton créneau dans Mon espace après l’achat. Ce coaching à l’unité est distinct du parcours « Profils par Lamia », sans rendez-vous individuel. -20 % avec Prestige.' },
  { id: 'sauver_couple', nom: 'Sauver mon couple', prix: 8900, texte: 'Une séance de love coaching : 1 heure en visio avec Lamia, à deux ou seul·e, sans enregistrement. Un accompagnement, sans garantie de résultat et sans remplacer une thérapie. Tu choisis ton créneau dans Mon espace après l’achat. -20 % avec Prestige.' },
  // Soirée à deux à distance (Lamia, 17 nov. 2026) : incluse dans les abonnements Couple, ou vendue seule.
  // 6 € la soirée (grille couples du 28 nov. 2026) : l'abonnement Amour à 9,90 € les inclut sans limite.
  { id: 'soiree_distance', nom: 'Une soirée à deux à distance', prix: 600, couple: true, texte: 'Votre salle virtuelle rien qu’à vous deux, pendant 2 heures, avec le fond de soirée que vous choisissez et le programme d’amour pour vous guider. Incluse avec l’abonnement Couple. Vous réservez dans Notre couple, onglet Moments.' },
  // Remis en vente le 1er janv. 2027 (Lamia) : visible dans l'appli à côté de la mise en avant, même si elle présente
  // encore gratuitement en live tant que la demande est faible. Sans photo, ou avec photo (consentement dans le texte).
  { id: 'live_priorite', nom: 'Présenté·e dans le live, sans photo', prix: 500, depuisEspace: true, court: 'Lamia présente ton profil à son prochain live, sans photo, sans prénom ni contact.', texte: 'Lamia présente ton profil en priorité à son prochain live, anonymement : sans photo, sans prénom ni contact, seulement ton numéro de profil et ce que tu cherches.' },
  { id: 'live_photo', nom: 'Présenté·e dans le live avec ta photo', prix: 900, depuisEspace: true, court: 'Lamia présente ton profil à son prochain live avec ta photo, sans prénom ni contact.', texte: 'Lamia présente ton profil en priorité à son prochain live avec une de tes photos, à l’écran, sans prénom ni contact. En achetant, tu acceptes que cette photo soit montrée pendant le live ; tu peux écrire à Lamia pour annuler avant le passage.' },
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
  { id: 'match_lamia', nom: 'Lamia vous met en relation', prix: 800, depuisEspace: true, lien: '/rencontres/swipe/', court: 'Tu as repéré un profil ? Demande à Lamia d’examiner votre mise en relation. Chacun garde le choix.', texte: 'Tu choisis un profil et demandes à Lamia d’examiner votre mise en relation. Elle consulte vos deux recherches selon ses disponibilités ; chacun reste libre d’accepter ou de refuser. La demande n’ouvre pas automatiquement une discussion et aucun match n’est garanti. Depuis « Voir le profil », dans le swipe.' },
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
  avantages: ['Tout Amour', '-20 % sur « Sauver mon couple » et le coaching avec Lamia', 'Un seul abonnement pour vous deux'] };
export const FORMULES_COUPLE = [COUPLE, COUPLE_PRESTIGE];
export const formuleCouple = (id) => FORMULES_COUPLE.find((f) => f.id === id) || null;
export const unite = (id) => UNITES.find((u) => u.id === id) || null;
export const euros = (c) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: c % 100 ? 2 : 0 }).format(c / 100);
