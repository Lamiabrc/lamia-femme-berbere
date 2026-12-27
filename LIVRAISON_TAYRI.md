# Sources de la version TAYRI en ligne

Cette livraison sauvegarde le code déployé sur `https://lamia-femme-berbere.com` par Vercel, version `dpl_EgxSV8eEaKMaAsBiPrQbN5K384M7`, ainsi que les tests et migrations nécessaires à sa maintenance.

Elle comprend notamment l’accueil immersif et l’identité bleu roi/argent/rouge, le parcours de mise en relation avec Lamia, les contrôles de publication et de photos, les corrections de chargement de la console, les statistiques et le formulaire administrateur avec genre, âge et pays modifiables pendant la préparation.

Les nouveaux profils restent liés à un compte réel et soumis à examen avant publication. Le serveur compare le genre et l’âge préparés aux informations du compte avant de créer un profil. Aucun compte réel, consentement ou état de publication n’est modifié par la sauvegarde GitHub.

## Vérification locale

Utiliser Node.js 24 et les dépendances verrouillées dans `package-lock.json` :

```sh
npm ci
node --test --test-concurrency=2 tests/*.test.mjs
npm run build
```

La version en ligne a passé 1 210 tests. Les tests utilisent des données de recette. Les seuls documents ajoutés comme dépendances des tests sont les cartes de partage publiques et la galerie de leurs aperçus.

## Périmètre de la sauvegarde

Les sources et ressources approuvées correspondent au déploiement précité. La branche de sauvegarde repose sur la base de travail `2dda8db6fe6d1445a997c62e219e2070618b52bd`. Les quatre commits supplémentaires présents sur `main` au moment de la publication restent conservés sur `main` ; cette sauvegarde ne les fusionne pas et ne remplace pas la branche principale.

Les secrets restent dans l’environnement serveur. Les fichiers `.env`, identifiants locaux, captures de la console, rapports comportant des données de membres et anciennes vidéos sont exclus. Les migrations SQL décrivent le schéma ; elles ne contiennent aucun export des données et leur présence dans GitHub ne les exécute pas.
