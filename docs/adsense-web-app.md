# Publicités de l’accueil web et de l’application installée

Préparation du 11 décembre 2026. La PWA installée depuis le site utilise les mêmes pages que le site web.

- Compte AdSense : `ca-pub-5154974143473189`.
- Bloc manuel créé : `3712748671`, « TAYRI · Accueil web et application ».
- L’emplacement est désactivé dans `content/publicites.mjs` pendant l’examen AdSense.
- Une seule bannière dans le flux de l’accueil. Les profils, discussions, comptes et paiements ne chargent pas cette intégration. La version Google Play est exclue au runtime.
- Les annonces automatiques sont désactivées dans AdSense. Les 13 catégories sensibles standards ainsi que l’alcool et les jeux d’argent sont bloqués pour `lamia-femme-berbere.com`.

## Avant l’activation

1. Vérifier que le site a l’état « Prêt » dans AdSense.
2. Terminer et publier le message européen Google pour ce domaine, avec un refus directement accessible et le français par défaut. L’activation de « Refuser » dans toutes les régions couvertes est en attente d’autorisation explicite ; ne pas la présumer acceptée.
3. Vérifier les liens de confidentialité, les fournisseurs et les choix du message. Le bandeau existant `lfb-cookies` concerne Analytics et Meta et ne constitue pas un consentement AdSense.
4. Adapter le texte de confidentialité, qui décrit actuellement un emplacement désactivé, au fonctionnement réellement activé.
5. Activer explicitement la configuration et tester sur le domaine : accepter, refuser, gérer et révoquer le consentement, absence d’annonce si le bloc n’est pas rempli, rendu mobile, absence de chargement dans les espaces privés et dans la version Play.

Le tag AdSense utilise le message Google publié pour le domaine. Ne pas ajouter de CMP concurrente ni transmettre de données de profil ou de discussion au tag.

Sources Google : [messages européens](https://support.google.com/adsense/answer/10960768?hl=fr), [API de confidentialité](https://developers.google.com/funding-choices/fc-api-docs), [révocation du consentement](https://support.google.com/adsense/answer/10959060?hl=fr).
