# Mesure d’acquisition : périmètre et lecture des chiffres

Le compteur anonyme distingue désormais une vue de page, une action connue et une action inconnue. Une action inconnue est ignorée ; elle ne devient plus une vue. Les événements déjà utilisés par les sources et ceux du parcours fiche sont définis dans `public/mesure-acquisition.mjs`, partagé par le navigateur et l’API.

Les deux domaines publics `lamia-femme-berbere.com` et `tayri.app` utilisent ce même contrat. La provenance initiale de la session est conservée comme catégorie (Facebook, TikTok, accès direct, etc.), sans recopier une URL de provenance ni une valeur UTM libre dans le compteur.

## Actions du parcours

| Événement | Ce qu’il signifie |
| --- | --- |
| `parcours_libre_choisi` | Clic sur le choix public de découvrir les profils. |
| `parcours_lamia_choisi` | Clic sur le choix public des propositions de Lamia. |
| `fiche_parcours_ouvert` | Le guide de confirmation est monté. |
| `fiche_infos_confirmees` | Le serveur a confirmé les informations de la fiche. |
| `fiche_email_valide` | Le formulaire de l’étape email a passé sa validation locale ; ce n’est pas une preuve de vérification de l’adresse. |
| `fiche_acces_confirme` | La connexion a renvoyé une session valide. |
| `fiche_photos_ouvertes` | L’étape photos a été affichée avec un accès connecté. |
| `fiche_activation_confirmee` | La réponse finale du serveur confirme l’activation et les deux photos reçues. |

Les étapes du guide sont comptées une fois par montage du guide. Une reprise ou un rechargement peut constituer une nouvelle tentative. Ce sont des volumes d’actions anonymes, pas des personnes ni des conversions dédupliquées. Les créations de comptes, les annonces activées et les encaissements restent à rapprocher des états métier du cockpit et de l’onglet Ventes.

## Données et consentement

Les nouveaux événements ne portent aucun email, nom, date de naissance, numéro de fiche, identifiant de compte, photo ou jeton. L’API retire query et fragment du chemin, masque les segments numériques et classe la provenance dans une liste fixe. Les autres champs du formulaire ne sont pas repris dans l’écriture analytique.

Le compteur maison reste anonyme et sans cookie, comme auparavant. Google Analytics et Meta restent soumis au choix existant `lfb-cookies=oui` ; les événements manuels ne leur sont plus transmis après refus du consentement. Les liens personnels, espaces privés et retours de paiement ne chargent pas ces tags.

Google Analytics reçoit une adresse de page sans query ni fragment, un titre générique et une provenance sans query. Seules les valeurs prévues de source, de support, de campagne (`parcours_7j`) et de contenu (`choix`, `video_1` à `video_5`, `live_a`, `live_b`) sont reprises dans les champs de campagne. Un paramètre inconnu ou un fragment non prévu empêche le chargement tiers. Le pixel Meta, qui calcule ses URL lui-même, est en outre exclu lorsqu’une query, un fragment ou une provenance privée risquerait de lui transmettre un lien personnel.

Les sources du compteur restent des catégories de plateforme ; le détail de campagne est disponible dans Google Analytics seulement pour les visites qui y consentent. Aucun lien individuel compte → campagne n’est créé. Les visiteurs du compteur changent d’empreinte chaque jour : additionner les visiteurs journaliers ne donne pas une audience unique sur sept jours.

## Schéma et historique

Inspection du schéma hébergé effectuée en lecture seule : `page_views.event` accepte des textes d’au plus 40 caractères, sans enum SQL. Tous les événements du contrat respectent cette limite. Aucun changement de schéma, migration, écriture de recette en production ou recalcul historique n’est nécessaire.

Les anciennes actions déjà enregistrées comme des vues restent dans l’historique ; ce correctif ne peut pas les reconnaître rétroactivement. Comparer les périodes en conservant la date de publication du correctif. Les résumés existants distinguent déjà les lignes `event is null` des actions, donc les nouvelles actions ne gonflent plus leurs vues.

Références : [configuration GA4](https://developers.google.com/analytics/devguides/collection/ga4/reference/config), [mesure des pages vues](https://developers.google.com/analytics/devguides/collection/ga4/views).
