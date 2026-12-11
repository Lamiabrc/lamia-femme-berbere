# Cœurs envoyés, reçus et réinvitation

La rubrique « Mes cœurs » regroupe les demandes envoyées et reçues. Le menu illustré TAYRI est le repère principal des pages célibataires ; l'ancien grand menu vertical est retiré. Les anciennes adresses d'onglets restent utilisables.

Le suivi distingue une demande en attente, une acceptation, un refus, une annulation et une mise en relation. Un accord n'est pas présenté comme une discussion déjà ouverte. Les entrées d'une même personne sont regroupées seulement lorsqu'un lien de compte est établi ; les données historiques ne sont pas supprimées.

## Annulation et relance

L'expéditeur peut annuler une demande encore en attente, sans réponse ni intérêt réciproque. Le serveur vérifie la propriété et effectue une mise à jour conditionnelle : une réponse simultanée empêche l'annulation. La demande reste dans l'historique.

Une réinvitation exige un refus actuel et une personne encore disponible. Les blocages et les dématchs restent respectés. Une demande déjà active ne peut pas être réenvoyée. Les anciens accords sont remis à zéro ; seule une nouvelle réponse constitue un consentement.

Le mot qui accompagne une réinvitation est facultatif, gratuit et limité à 200 caractères. Les numéros et liens sont masqués. Le prix rémunère une nouvelle invitation après refus, jamais un message ou une réponse.

Les relances déjà incluses dans Passion et Prestige sont conservées et utilisées avant un crédit acheté.

## Cœur animé à 2 €

L'offre `coeur_anime` vaut **200 centimes TTC pour un cœur**, avec ou sans mot. Le mot est gratuit et facultatif. Le cœur affiche son animation et le texte à l'intérieur ; la préférence système de réduction des animations est respectée.

Découverte ne distribue plus de nouveau cœur mensuel offert. Le nouveau parcours prévoit un crédit pour chaque envoi initial ; répondre à une invitation reçue reste une réponse, et ne déclenche pas un second paiement. Les avantages inclus des abonnements payants et les crédits déjà acquis sont conservés.

Le nouveau produit crédite le type existant `coeur_message` afin de conserver les achats antérieurs. `COEUR_ANIME_PAYANT_ACTIVE=true` active ensemble la vente à 2 € et le contrôle d'envoi correspondant dans Découverte. Il reste désactivé par défaut : le contrôle payant ne doit pas être publié seul avant que l'achat soit utilisable. Un paiement validé crédite le compte ; il n'envoie jamais automatiquement un cœur. Le membre retrouve son brouillon et confirme l'envoi.

## Offre à 3 €

L'offre `reinvitation` correspond à une nouvelle invitation, pour **300 centimes TTC**, indépendamment de la présence d'un mot. Le prix vient exclusivement du serveur. Le retour de paiement ne suffit pas à autoriser l'envoi : le crédit doit avoir été confirmé côté serveur, puis le membre confirme lui-même sa réinvitation. Les retours et notifications de paiement répétés ne créent pas de crédit supplémentaire.

Le nouveau paiement est protégé par `REINVITATION_PAYANTE_ACTIVE=true` et reste désactivé par défaut. La validation de cette offre par Stripe n'a pas été confirmée pendant l'intervention. Cette réserve porte sur la mise en vente de l'offre, pas sur le prix d'un message. Les [services de rencontres figurent parmi les activités restreintes Stripe](https://stripe.com/legal/restricted-businesses).

Avant activation, appliquer et vérifier la migration `20261211153543_achats_unite_reinvitation.sql`, puis valider le parcours dans l'environnement de test approprié. Cette migration ajoute uniquement le type de crédit et conserve les contraintes de quantité, les achats existants et la sécurité RLS. Aucune migration de production n'est nécessaire pour publier le suivi et l'annulation seuls.

## Vérification

Les tests couvrent les droits du propriétaire, les réponses concurrentes, les doublons, les blocages, les relances incluses, le décompte et la restitution des crédits, ainsi que l'absence de crédit sur un paiement non confirmé. La recette `tests/serve-coeurs-envoyes.mjs` utilise exclusivement des profils et paiements fictifs.

Validation du 11 décembre 2026 : 654 tests passent, y compris les corrections de photos publiées en parallèle. Construction de 151 pages. Recette locale sur profils fictifs : annulation et conservation de l’historique, onglets envoyés/reçus, présentation à 390 pixels, achat fictif à 2 €, brouillon conservé puis confirmation manuelle de l’envoi. Aucun paiement réel effectué.
