import { FORMULES, FORMULES_COUPLE, unite, euros } from './abonnements.mjs';

// Les droits décrits ici reprennent la même configuration que le paiement et le service.
const [decouverte, passion, prestige] = FORMULES;
const [amour, union] = FORMULES_COUPLE;
const prixUnite = (id) => euros(unite(id).prix);

export const legalPages = [
  {
    path: '/mentions-legales/',
    finale: true,
    title: 'Mentions légales',
    body: `
<h2>Éditrice du site</h2>
<p>Lamia Bréchet Ighil<br>
Identifiant SIREN : 843 543 836<br>
Localisation : Rennes, France<br>
Email : <a href="mailto:lamia.brechet@outlook.fr">lamia.brechet@outlook.fr</a></p>
<p>Directrice de la publication : Lamia Bréchet Ighil</p>
<h2>Hébergement</h2>
<p>Site hébergé par Vercel Inc., 440 N Barranca Avenue #4133, Covina, CA 91723, États-Unis.<br>
Données stockées par Supabase, centre de données de Paris (Union européenne).</p>
<h2>Propriété intellectuelle</h2>
<p>Les textes, illustrations, photographies, logos et la marque Lamia Femme Berbère sont la propriété de leur autrice, sauf les ressources de tiers créditées ci-dessous, qui conservent leurs licences respectives. Toute reproduction des contenus de Lamia sans autorisation écrite est interdite.</p>
<p>Crédits : photographies de paysages de Kabylie et de silhouettes issues de Pexels (licence Pexels, usage libre) ; icônes inspirées de Lucide (licence ISC).</p>
<h2 id="credits-photos">Crédits photographiques</h2>
<p>Paysages disponibles dans TAYRI : <a href="https://commons.wikimedia.org/wiki/File:Djurdura_mountains_and_autumns_trees.jpg">Djurdjura vu depuis Larbaa Nath Irathen</a>, photographie d’Ameene.med ; <a href="https://commons.wikimedia.org/wiki/File:Massif_of_The_Djurdjura_from_kabylie.jpg">Massif du Djurdjura</a>, photographie de Ghiles Allali. Ces deux photographies sont proposées sous licence <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>. Elles ont été redimensionnées, converties en WebP et recadrées à l’affichage ; aucune génération ni retouche de leur contenu. Les variantes sont disponibles sous la même licence. Les droits de leurs auteurs respectifs sont conservés.</p>
<p>Photographies d’ambiance : <a href="https://unsplash.com/photos/man-and-woman-hands-holding-XRzUf1SGWEI">Mains dans la lumière</a>, par aranprime, et <a href="https://unsplash.com/photos/two-chairs-sitting-next-to-each-other-in-front-of-a-window-29LCTXSGg6A">Deux places près d’une fenêtre</a>, par Simon Maage, sous <a href="https://unsplash.com/license">licence Unsplash</a>. Ces photographies ne présentent pas des membres de TAYRI. La boucle silencieuse d’accueil anime le cadrage d’une photographie ; elle n’anime pas les personnes.</p>`,
  },
  {
    path: '/cgv/',
    finale: true,
    title: 'Conditions générales de vente',
    body: `
<p>Les présentes conditions s'appliquent aux ventes conclues sur ce site entre Lamia Bréchet Ighil, Rennes, France (« la Maison ») et toute personne agissant comme consommatrice (« la cliente »).</p>
<h2>1. Ce qui est vendu</h2>
<ul>
<li>des bijoux et objets (pièces uniques ou en petite série) ;</li>
<li>le livre <em>Werdi, ouvre les yeux !</em> en version papier et en version numérique ;</li>
<li>des places pour des soirées de rencontre en ligne (« soirées ») ;</li>
<li>des abonnements et des achats à l’unité « Trouve ton âme sœur » (mises en relation, speed datings).</li>
<li>l’accompagnement de l’agence matrimoniale de Lamia, régi par un contrat écrit signé en ligne (durée d’un an au plus, sans renouvellement automatique, 14 jours de rétractation, aucun paiement avant le 15e jour). Ce contrat impose le consentement libre et exprès de chaque candidat·e et exclut toute contrainte : voir le <a href="/agence-matrimoniale/contrat-type/">modèle de contrat</a>.</li>
</ul>
<h2>2. Prix</h2>
<p>Les prix sont indiqués en euros. {{TVA}} Les frais de livraison sont indiqués avant la validation de la commande. Le prix des livres respecte la loi sur le prix unique du livre.</p>
<h2>3. Commande et paiement</h2>
<p>Le paiement se fait par carte bancaire via Stripe, prestataire de paiement sécurisé. La Maison n'a jamais accès aux données de carte. La commande est ferme après confirmation du paiement.</p>
<h2>4. Achat et disponibilité</h2>
<p>L'achat se fait directement sur le site : la commande est ferme dès que le paiement est accepté, et la cliente reçoit un reçu par email. Les pièces uniques (notamment celles du Grenier) ne sont plus disponibles une fois achetées ; pendant qu'une cliente paie, la pièce lui est réservée 30 minutes au plus. Les bijoux des collections et les livres sont vendus dans la limite des quantités indiquées. Le livre broché en précommande est expédié dès réception des exemplaires imprimés.</p>
<h2>4 bis. Livraison des bijoux, objets et livres papier</h2>
<p>{{LIVRAISON}} Remise en main propre gratuite à Rennes, sur rendez-vous. Délais : les bijoux sont réalisés par un artisan et le délai dépend de lui, entre 2 et 6 semaines après l'achat ; les pièces du Grenier, déjà disponibles, sont expédiées après l'achat et livrées dans le délai habituel de Colissimo (2 à 3 jours ouvrés en général) ; les livres papier sont expédiés sous 3 jours ouvrés après paiement. Pour une livraison hors de France métropolitaine, écrire à lamia.brechet@outlook.fr. Détails sur la page <a href="/retours/">Livraison, retours et remboursements</a>.</p>
<h2>5. Livre numérique</h2>
<p>Le fichier est mis à disposition dans l'espace membre dès la confirmation du paiement. En demandant ce téléchargement immédiat, la cliente donne son accord exprès et renonce à son droit de rétractation, conformément à l'article L221-28 du Code de la consommation.</p>
<h2>6. Soirées</h2>
<p>Une soirée est une prestation de loisirs fournie à une date déterminée : elle n'ouvre pas de droit de rétractation (article L221-28 du Code de la consommation). Le lien de la salle vidéo est envoyé par email avant la soirée. Les soirées sont réservées aux personnes majeures. La participation suppose le respect de la <a href="/conditions-utilisation/#charte">charte des soirées</a> et des règles de la Maison : respect, sérieux de la démarche, aucun propos ou contenu déplacé. La Maison peut exclure une personne qui ne les respecte pas, sans remboursement.</p>
<p>Une place payée n'est pas remboursable, y compris en cas d'absence. Si la Maison annule une soirée, la place est remboursée intégralement. Les soirées gratuites ne donnent lieu à aucun paiement.</p>
<h2 id="abonnement">6 bis. Abonnements « Trouve ton âme sœur »</h2>
<p><strong>Profils proposés par Lamia.</strong> Le membre choisit expressément ce parcours et complète puis valide son questionnaire : ses besoins et ses attentes, ses critères et les raisons de sa demande d’aide à Lamia. Le contexte personnel de sa recherche reste facultatif. Après cette validation, il peut choisir une formule ou la liste d’attente gratuite. Valider le questionnaire ne déclenche aucun achat ni abonnement. Avec un abonnement Passion ou Prestige actif après confirmation par TAYRI, la demande d’accompagnement est acceptée automatiquement. En gratuit, Lamia étudie ensuite la demande et accepte ou refuse l’accompagnement selon ses disponibilités. La liste d’attente ne met pas le profil en pause : lorsqu’il est publié et éligible, il reste pris en compte par le matching automatique selon les critères de recherche et les disponibilités. L’acceptation de l’accompagnement ne vaut ni validation ni publication du profil, ni vérification d’identité, ni mise en relation automatique. Lamia examine les profils disponibles pendant ses lives ou selon ses disponibilités. Ce parcours n’inclut aucun rendez-vous individuel, aucun délai ni nombre de propositions promis. Aucun match, aucune rencontre ni aucun résultat amoureux n’est garanti. Chaque personne reste libre d’accepter ou de refuser une proposition ; les règles de sécurité et de consentement s’appliquent à toutes les formules.</p>
<p><strong>Les formules.</strong> Découverte (gratuite) ; Passion (${euros(passion.mois)} par mois) ; Prestige (${euros(prestige.lancement.prix)} par mois pour les ${prestige.lancement.places} premiers abonnés, qui gardent ce prix tant qu’ils restent abonnés ; ${euros(prestige.mois)} par mois pour les inscriptions suivantes). À l’année, le prix correspond à 10 mois (2 mois offerts). <strong>Essai gratuit</strong> : la formule Passion peut être essayée 7 jours gratuitement, une seule fois par personne (adresse email jamais abonnée). Une carte bancaire est demandée, rien n’est prélevé pendant l’essai ; un rappel est envoyé par email 3 jours avant la fin. Sans résiliation avant la fin des 7 jours (depuis Mon espace), l’abonnement Passion mensuel commence et ${euros(passion.mois)} sont prélevés, puis chaque mois. Le contenu de chaque formule est décrit sur la page <a href="/abonnement/">Abonnement</a>. Aucun coaching individuel avec Lamia n’est inclus dans ces abonnements. Découverte ne comprend aucun cœur animé mensuel offert ; Passion comprend ${passion.coeursMois} cœurs animés par mois et Prestige ${prestige.coeursMois}, avec un mot facultatif inclus. Ces cœurs sont ajoutés une fois par mois, lors de la première visite du swipe de ce mois. Prestige comprend aussi ${prestige.avantJours} jours de mise en avant du profil, accordés à cette première visite mensuelle, sans raccourcir une mise en avant déjà plus longue, ainsi que ${prestige.remiseCoaching} % de réduction sur le love coaching. Les speed datings inclus dans Passion (${passion.speedDatings} par mois) et Prestige (${prestige.speedDatings} par mois) valent pour les soirées effectivement organisées. La discussion avec un match dure ${decouverte.discussionJours} jours pour toutes les formules ; les abonnés Prestige inscrits avant le 29 novembre 2026 gardent des discussions sans limite de durée.</p>
<p><strong>Les formules pour couples.</strong> L’espace Notre couple est gratuit. Amour (${euros(amour.mois)} par mois, ou ${euros(amour.mois * 10)} par an) et Union (${euros(union.mois)} par mois, ou ${euros(union.mois * 10)} par an) sont chacun un seul abonnement pour les deux partenaires. Amour comprend tous les jeux, les mots doux animés et les soirées à deux à distance sans limite ; Union comprend aussi ${union.remiseCoaching} % de réduction sur le coaching avec Lamia et un cadeau de mariage plus important. Le détail figure sur la page <a href="/abonnement/#couple">Abonnement</a>. Les mêmes règles de renouvellement et de résiliation ci-dessous s’appliquent.</p>
<p><strong>Les achats à l’unité.</strong> Les offres disponibles et leurs prix sont affichés avant paiement : une place de speed dating ${prixUnite('speed_dating')} ; un coaching de 30 minutes avec recherche de match manuelle et mise en relation en direct ${prixUnite('coaching_30')} ; « Sauver mon couple », une heure en visio à deux ou seul·e, ${prixUnite('sauver_couple')} ; une soirée à deux à distance de deux heures ${prixUnite('soiree_distance')} ; une mise en relation manuelle par Lamia ${prixUnite('match_lamia')} ; sept jours de profil mis en avant ${prixUnite('profil_avant')} ; une présentation en priorité au prochain live, sans photo ${prixUnite('live_priorite')} ou avec photo ${prixUnite('live_photo')} ; 24 heures d’accès aux numéros anonymes des profils qui ont choisi le membre ${prixUnite('qui_choisi')} ; « Découvre ton match », sept jours d’accès et un cœur animé, ${prixUnite('mini')} ; « L’écrin des mots d’amour », sept jours d’accès, ${prixUnite('ecrin')} ; une heure d’accès à la photo du match, pendant le match et avec son consentement, ${prixUnite('photo_match')}. Un cœur animé à ${prixUnite('coeur_anime')} ou une réinvitation à ${prixUnite('reinvitation')} peuvent être proposés lorsque leur achat est ouvert dans l’espace membre ; le mot personnel reste facultatif et gratuit. Les anciens achats retirés de la vente restent utilisables selon leurs conditions d’origine. Les visios de coaching, non enregistrées, se réservent depuis l’espace membre et peuvent être annulées jusqu’à 24 heures avant. Le coaching est un accompagnement sans garantie de résultat ; il ne remplace ni une thérapie, ni un suivi médical, ni l’aide d’un professionnel en cas de violence. Pour la photo, la mise en relation, la mise en avant et l’accès de 24 heures, la personne demande que le service commence dès le paiement et renonce pour cet achat à son droit de rétractation.</p>
<p><strong>Le service.</strong> Lamia vérifie les profils, les passe dans son outil de matching et propose des mises en relation entre personnes compatibles. Une mise en relation ouvre une discussion privée ; les numéros restent cachés jusqu’à l’accord des deux personnes. Lamia ne peut garantir ni une rencontre, ni un mariage : elle s’engage sur le sérieux de la vérification, du matching et du suivi. Le swipe est sans limite. Le nombre de matchs en cours en même temps est de ${decouverte.matchs} en Découverte, ${passion.matchs} en Passion et ${prestige.matchs} en Prestige ; quand un match se termine, une place se libère. Les places de speed dating incluses valent pour le mois d’abonnement et ne se reportent pas. En live, Lamia peut offrir un match supplémentaire, au maximum une fois toutes les deux semaines par personne.</p>
<p><strong>Crédits et durées d’accès.</strong> Les crédits non utilisés, notamment les séances de coaching, les places de speed dating et les cœurs, n’ont pas de date d’expiration. Ils sont décomptés lorsqu’ils sont utilisés. Cela ne prolonge pas les accès numériques limités : la photo du match dure ${unite('photo_match').heures} heure, « Voir qui t’a choisi·e » ${unite('qui_choisi').heures} heures, et « Découvre ton match » comme « L’écrin des mots d’amour » ${unite('mini').jours} jours, à compter du paiement. Le cœur fourni avec « Découvre ton match » reste disponible jusqu’à son utilisation. La mise en avant achetée ajoute ${unite('profil_avant').jours} jours à une mise en avant encore en cours ; sinon elle commence au paiement. Une soirée à deux à distance donne accès à une salle pour deux heures au créneau réservé.</p>
<p><strong>Durée et résiliation.</strong> L’abonnement est sans engagement. Il se renouvelle automatiquement à chaque échéance (mois ou année) jusqu’à résiliation. La résiliation se fait à tout moment, en un clic, depuis l’espace membre (« Gérer mon abonnement ») ou en écrivant à lamia.brechet@outlook.fr ; elle prend effet à la fin de la période déjà payée, sans autre frais. Un abonnement annuel peut être résilié à tout moment pour l’échéance suivante.</p>
<p><strong>Paiement.</strong> Par carte bancaire via Stripe, prélevée à la souscription puis à chaque échéance. En cas d’échec de paiement, les mises en relation sont suspendues jusqu’à régularisation.</p>
<p><strong>Droit de rétractation.</strong> La cliente dispose de 14 jours à compter de la souscription pour se rétracter, en écrivant à lamia.brechet@outlook.fr. En cochant la case prévue, elle demande que le service commence immédiatement : si elle se rétracte, elle paie la part du service déjà fournie jusqu’à sa rétractation (article L221-25 du Code de la consommation). Une mise en relation déjà réalisée est un service pleinement exécuté et n’ouvre plus droit à rétractation (article L221-28).</p>
<p><strong>Comportement.</strong> Les règles de la Maison et la <a href="/conditions-utilisation/#charte">charte des rencontres</a> s’appliquent. En cas de manquement grave (fausse identité, propos déplacés, demande d’argent), Lamia peut mettre fin à l’abonnement sans remboursement de la période en cours.</p>
<h2>7. Droit de rétractation (bijoux, objets, livres papier)</h2>
<p>La cliente dispose de 14 jours à compter de la réception pour se rétracter, sans avoir à se justifier, en écrivant à lamia.brechet@outlook.fr. Le produit est retourné à ses frais, complet et dans son état d'origine. Le remboursement intervient sous 14 jours après réception du retour. La marche à suivre et le modèle de formulaire de rétractation figurent sur la page <a href="/retours/">Livraison, retours et remboursements</a>.</p>
<h2>8. Garanties</h2>
<p>Les produits bénéficient de la garantie légale de conformité (articles L217-3 et suivants du Code de la consommation) et de la garantie des vices cachés (articles 1641 et suivants du Code civil). Les bijoux artisanaux peuvent présenter de légères variations de couleur ou de forme, qui ne constituent pas un défaut.</p>
<h2>9. Médiation</h2>
<p>En cas de litige, la cliente ou le client écrit d’abord à Lamia (lamia.brechet@outlook.fr). Sans solution amiable, il ou elle peut recourir gratuitement au médiateur de la consommation : <strong>Médiateur des professionnels du courtage matrimonial</strong>, 7 avenue Sidi-Brahim, 06130 Grasse, <a href="https://www.mediateurconso-courtagematrimonial.org" rel="noopener" target="_blank">www.mediateurconso-courtagematrimonial.org</a>, contact@mediateurconso-courtagematrimonial.org.</p>
<p class="fine">Version du 18 décembre 2026.</p>`,
  },
  {
    path: '/confidentialite/',
    finale: true,
    title: 'Politique de confidentialité',
    body: `
<p>Responsable du traitement : Lamia Bréchet Ighil, Rennes, France, <a href="mailto:lamia.brechet@outlook.fr">lamia.brechet@outlook.fr</a>.</p>
<h2>Les données collectées et pourquoi</h2>
<ul>
<li><strong>Espace membre</strong> : prénom, adresse email et mot de passe (chiffré, la Maison ne le voit jamais), pour te connecter, suivre tes soirées et tes achats, et modifier ton profil confié à Lamia. Chaque profil confié est lié à un compte.</li>
<li><strong>Débat du soir</strong> : ton vote, gardé sans nom ni compte sous une empreinte technique propre à chaque débat, pour compter une voix par personne ; l’avis que tu écris, relié à ton compte et lu par Lamia sans ton nom en direct.</li>
<li><strong>Soirées de rencontre</strong> : prénom, email, genre, date de naissance, ville, zone de recherche et salon choisi, pour te placer dans le bon salon et la bonne tranche d’âge ; l’état de ton inscription ; après la soirée, les personnes que tu souhaites revoir et ton avis, pour les mises en relation réciproques et l’amélioration des soirées. Base légale : ton inscription (exécution du service).</li>
<li><strong>Vidéo des soirées et du coaching Prestige</strong> : l’image et le son passent en direct par Daily, notre prestataire vidéo. <strong>Ils ne sont jamais enregistrés</strong>, ni par la Maison ni par Daily. Pour le coaching, la Maison garde seulement le créneau réservé, ton prénom et ton email.</li>
<li><strong>Confidences</strong> : ton prénom ou pseudonyme, ton email, ton téléphone si tu le donnes, tes messages, vocaux, images et documents, pour que Lamia puisse te lire et te répondre. Ils sont gardés dans un espace privé, accessible seulement à toi (après connexion par lien email) et à Lamia, jusqu’à ce que tu demandes leur suppression (bouton « supprimer cette conversation » ou email), et au plus 3 ans après le dernier message. Lamia reçoit une notification sans contenu et, si elle l’a activé, un email d’alerte.</li>
<li><strong>Alertes</strong> : le contenu de ton alerte et l’éventuel message audio, pour assurer ta sécurité. La personne signalée ne connaît jamais ton identité.</li>
<li><strong>Commandes et précommandes</strong> : nom, adresse de livraison, téléphone éventuel et email, pour livrer, facturer et te tenir informée. Les données de carte bancaire sont traitées uniquement par Stripe ; la Maison n’y a jamais accès.</li>
<li><strong>Abonnements et achats à l’unité</strong> : nom, email, formule choisie, statut et dates de l’abonnement, achats à l’unité et leur utilisation, pour fournir le service et le facturer (base : le contrat). La carte bancaire et la résiliation sont gérées par Stripe ; la Maison n’a jamais accès aux données de carte.</li>
</ul>
<p>Le salon que tu choisis (par exemple Algérie–France) peut laisser deviner une origine. Cette information sert uniquement à organiser les soirées : elle n’est jamais publiée, vendue ni utilisée pour de la publicité.</p>
<h2>Profils confiés à Lamia (trouver son âme sœur)</h2>
<p><strong>Demande d’accompagnement par Lamia.</strong> Si tu choisis ce parcours, tu renseignes puis valides tes besoins et tes attentes, tes critères et les raisons de ta demande. Ces trois réponses sont nécessaires pour valider le questionnaire ; le contexte personnel de tes démarches reste facultatif. Tes réponses restent privées : elles servent à Lamia pour comprendre ta recherche et préparer vos échanges et les éventuelles propositions. Ne communique pas de pièce d’identité, de données de santé ou de détails intimes dans ces réponses. Le choix du parcours, de la formule ou de la liste d’attente gratuite, la date de ta demande, l’engagement de sérieux, la décision d’accompagnement et son suivi sont conservés avec ton profil. Les réponses initiales sont liées à ton compte et effacées à sa suppression. Retirer ton profil ou revenir au swipe n’efface pas votre discussion : les réponses et échanges copiés dans celle-ci suivent les règles de conservation et de suppression des Confidences. Ces informations ne figurent ni dans les annonces publiques, ni sur les cartes de profils montrées aux autres membres. Base : ta demande de service.</p>
<p>Quand tu crées ton profil, nous recevons ton prénom, ton genre, ta date de naissance, ta ville et ton pays, tes réponses sur ta situation, tes études, tes valeurs et la personne que tu cherches, tes textes, tes photos ou ta vidéo, ton email (celui de ton compte, obligatoire pour créer un profil ou dire qu’un profil t’intéresse), ton lien de réseau social ou, si tu n’en as aucun, ton numéro de téléphone (jamais affiché ni transmis, il reste chez Lamia), ainsi qu’une photo de ta pièce d’identité dont le numéro est caché par ta main, si tu choisis de la donner (elle est facultative et donne au profil le badge « vérifié avec pièce d’identité »). Ces données servent uniquement à vérifier ton profil, à le passer dans l’outil de matching de Lamia et à te proposer des mises en relation (base : ton consentement).</p>
<p><strong>Ton identité n’apparaît pas dans les aperçus publics.</strong> Si tu l’acceptes (case facultative), un aperçu <strong>anonyme</strong> peut être affiché dans les Rencontres du site : âge, pays, zone recherchée, situation, textes et caractéristiques, sans prénom, photo, ville ni contact. Les critères de ton profil et tes choix servent à rechercher des compatibilités et à préparer des propositions. Ton profil publié et disponible reste inclus dans le matching automatique, y compris en gratuit et lorsque ta demande d’accompagnement personnel par Lamia est sur liste d’attente. Cette inclusion ne garantit ni proposition, ni match, ni rencontre. Les règles de partage avec un match restent soumises aux accords prévus dans ton espace. <strong>La photo de la pièce d’identité est supprimée dès que Lamia valide ou refuse ton profil.</strong></p>
<p>Tu peux retirer ton profil à tout moment grâce au lien reçu par email, ou en écrivant à Lamia : tes textes, photos et vidéo sont alors effacés du site, et Lamia le retire de son outil.</p>
<p><strong>Brouillon d’inscription.</strong> Tes réponses et tes photos peuvent être gardées sur ton appareil pour reprendre pendant sept jours, sans enregistrer ton mot de passe ni ton email. Lorsque la reprise entre appareils est activée, les réponses sont aussi conservées dans un brouillon privé lié à ton compte pendant sept jours. Les photos restent sur ton appareil jusqu’à l’envoi du profil : sur un autre appareil, tu devras les choisir de nouveau. Le brouillon en ligne est retiré après l’envoi terminé ou lors de la purge des brouillons expirés.</p>
<p><strong>Profil créé en live.</strong> Si tu indiques avoir créé ton profil en live avec Lamia, ton pseudo TikTok sert à retrouver ta fiche. Pour cela, le site compare une <strong>empreinte chiffrée</strong> de ce pseudo avec celles des fiches de Lamia, et rien n’est affiché.</p>
<p><strong>Photo transmise au match (facultatif).</strong> Si tu l’acceptes (case du formulaire ou de ton espace), Lamia peut transmettre ta photo à la seule personne avec qui elle te met en relation, après un match qui vous convient à tous les deux. Base : ton consentement, retirable à tout moment depuis ton espace ; sans ce consentement, ta photo n’est transmise à personne. Elle s’affiche alors dans l’espace personnel de ton match, pendant le match uniquement, si sa formule inclut la photo du match (Passion, Prestige) ou, pendant 1 heure, si la personne l’a achetée.</p>
<p><strong>Bêta-test de l’appli.</strong> Si Lamia t’y invite et que tu acceptes, l’adresse Google que tu donnes sert uniquement à t’inscrire au test de l’appli sur Google Play, et Google la reçoit pour cela. Tu peux répondre non, et elle est effacée avec ton compte.</p>
<p><strong>Swipe.</strong> Quand tu swipes les profils, tes choix (« ça m’intéresse » ou « pas pour moi ») sont enregistrés pour ne plus te reproposer les mêmes profils et pour que Lamia repère les intérêts réciproques. Ton identité n’est jamais révélée : ni prénom, ni photo, ni contact. Les membres des formules Passion et Prestige voient seulement le <strong>numéro anonyme</strong> des profils qui les ont choisis ; les autres membres voient seulement combien de personnes les ont choisis. Le swipe est sans limite pour tous. Le nombre de matchs (intérêts réciproques ou mises en relation) en cours en même temps dépend de la formule : ${decouverte.matchs} en Découverte, ${passion.matchs} en Passion, ${prestige.matchs} en Prestige ; Lamia peut offrir un match de plus en live, une fois toutes les deux semaines. Tes choix sont effacés avec ton profil.</p>
<p><strong>Match en cours.</strong> Quand Lamia vous met en relation, ton profil n’apparaît plus dans les profils anonymes et ne peut plus matcher jusqu’à ce que le match prenne fin (depuis ton espace ou par Lamia).</p>
<p><strong>Profils venus de l’outil de Lamia.</strong> Certains profils anonymes viennent des personnes que Lamia accompagne en live ou en message privé, avec leur accord. Pour eux, seuls sont affichés l’âge, la ville, le village d’origine, le pays, le secteur recherché, la situation, les caractéristiques et quelques mots-clés : jamais le prénom, la photo, le pseudo, le téléphone ni les notes de Lamia. Le pseudo de réseau social est conservé à part, visible par Lamia seule, pour qu’elle puisse écrire à la personne au sujet de sa fiche. Une personne peut demander à tout moment le retrait de sa fiche à Lamia ; elle disparaît du site à la publication suivante, et son pseudo est alors effacé du site.</p>
<h2>Qui y a accès</h2>
<p>Seule Lamia, et les prestataires techniques ci-dessous dans la limite de leur mission. Les autres participantes et participants ne voient que ton prénom pendant la soirée. Ton email n’est communiqué à une autre personne qu’en cas de souhait réciproque, et seulement avec ton accord.</p>
<h2>Prestataires et lieux de stockage</h2>
<ul>
<li>Supabase : base de données, hébergée à Paris (Union européenne).</li>
<li>Vercel : hébergement du site (États-Unis, avec garanties contractuelles de la Commission européenne).</li>
<li>Daily : vidéo en direct des soirées et du coaching (États-Unis, avec garanties contractuelles), sans enregistrement.</li>
<li>Stripe : paiement sécurisé et gestion des abonnements.</li>
<li>Resend et, en secours lorsqu’il est configuré, Brevo : envoi des emails du site (confirmations, résultats, alertes).</li>
<li>Google Analytics (Google Ireland) : mesure d’audience, <strong>uniquement si tu l’acceptes</strong>.</li>
<li>Meta (Meta Platforms Ireland) : pixel de mesure des publicités Facebook et Instagram, <strong>uniquement si tu l’acceptes</strong>.</li>
</ul>
<p>Les polices de caractères et les bibliothèques techniques sont hébergées sur le site lui-même : ta visite n’envoie aucune donnée à Google Fonts ni à un autre service tiers tant que tu n’as rien accepté.</p>
<h2>Durée de conservation</h2>
<ul>
<li>Compte membre : jusqu’à sa suppression, ou 3 ans après ta dernière connexion.</li>
<li>Inscriptions et souhaits des soirées : 1 an après la soirée.</li>
<li>Alertes : 3 ans, puis suppression.</li>
<li>Signalements de profils : 1 an, puis suppression.</li>
<li>Profils confiés à Lamia : jusqu’à ce que tu les retires, et au plus 2 ans sans nouvelle de ta part. La photo de pièce d’identité est supprimée dès la validation ou le refus du profil.</li>
<li>Abonnements : pendant l’abonnement, puis 3 ans après sa fin.</li>
<li>Commandes et factures : 10 ans (obligation comptable).</li>
<li>Mesure d’audience : 13 mois.</li>
</ul>
<h2>Cookies et stockage dans ton navigateur</h2>
<p>Sans ton accord, le site ne dépose <strong>aucun cookie de mesure ni de publicité</strong>. Ton navigateur garde ce qui est nécessaire au fonctionnement, sans demande d’accord : ta connexion à ton espace, ton panier, ton passage au bal (le temps de la soirée), tes réglages de musique et de flou, et ton choix concernant les cookies.</p>
<p><strong>Google Analytics</strong> : si tu cliques sur « Accepter » dans le bandeau, des cookies de mesure d’audience Google (_ga) sont déposés pour 13 mois au maximum, avec une adresse IP anonymisée, afin de savoir quelles pages sont consultées. Si tu refuses, rien n’est déposé. Tu peux changer d’avis à tout moment avec le lien « Gérer les cookies » en bas de chaque page.</p>
<p><strong>Pixel Meta</strong> : avec le même accord, le pixel Meta dépose des cookies (_fbp, _fbc) pour 90 jours au maximum. Il indique à Meta les pages visitées et les actions importantes (inscription, dépôt d’annonce, paiement) afin de mesurer et d’améliorer les publicités de la Maison sur Facebook et Instagram. Aucun contenu d’annonce, aucun prénom ni aucune adresse email n’est transmis. Si tu refuses, rien n’est déposé.</p>
<p>Mesure d’audience interne, sans cookie : pour savoir quelles pages sont lues et d’où viennent les visites, le site compte les pages vues sans cookie. Il enregistre la page, la provenance (réseau social, lien direct…), le type d’appareil, l’heure, ainsi que le pays, la région et la ville approximatifs déduits du réseau internet. L’adresse IP n’est jamais enregistrée, et l’empreinte technique utilisée pour compter les visiteurs change chaque jour : elle ne permet pas de suivre une personne dans le temps.</p>
<h2>Tes droits</h2>
<p><strong>Discussion avec ton match.</strong> Après une mise en relation par Lamia, une discussion privée de 14 jours s’ouvre entre vous deux dans ton espace. Ton prénom reste caché : c’est toi qui choisis de le partager, quand tu veux. Tant que vous n’avez pas échangé vos numéros, les numéros, liens et emails écrits dans les messages sont masqués. Chacun donne son numéro s’il le veut : il n’est montré à l’autre que quand vous l’avez donné tous les deux. Lamia ne lit pas vos messages, sauf si l’un de vous signale la discussion. Tes messages sont effacés si tu supprimes ton compte.</p>
<p><strong>Supprimer ton compte.</strong> Tu peux le faire toi-même à tout moment dans Mon espace : profil, photos, demandes, discussions et notifications sont effacés, et Lamia efface ta fiche de son outil. Les factures sont conservées le temps prévu par la loi.</p>
<p>Tu peux accéder à tes données, les corriger, les supprimer, en obtenir une copie, ou t’opposer à leur traitement en écrivant à <a href="mailto:lamia.brechet@outlook.fr">lamia.brechet@outlook.fr</a>. Réponse sous un mois. Tu peux aussi saisir la CNIL (<a href="https://www.cnil.fr" rel="noopener" target="_blank">cnil.fr</a>).</p>
<p class="fine">Version du 29 octobre 2026.</p>`,
  },
  {
    path: '/retours/',
    finale: true,
    title: 'Livraison, retours et remboursements',
    body: `
<h2>Livraison</h2>
<p>{{LIVRAISON}} Remise en main propre gratuite à Rennes, sur rendez-vous. Un numéro de suivi t’est envoyé par email à l’expédition.</p>
<ul>
<li><strong>Bijoux (L’Écrin)</strong> : chaque bijou est réalisé par un artisan. Le délai dépend de lui : <strong>entre 2 et 6 semaines</strong> après ton achat.</li>
<li><strong>Trouvailles du Grenier</strong> : les pièces sont déjà là. Elles partent après ton achat, le temps d’une livraison Colissimo (2 à 3 jours ouvrés en général).</li>
<li><strong>Livres papier</strong> : expédiés sous 3 jours ouvrés après le paiement.</li>
</ul>
<p> Pour une livraison hors de France métropolitaine, écris à <a href="mailto:lamia.brechet@outlook.fr">lamia.brechet@outlook.fr</a> pour connaître le tarif.</p>
<p>Un colis abîmé à la réception ? Note-le auprès du livreur si possible, prends une photo et écris-nous sous 48 heures : nous trouvons une solution.</p>
<h2>Retourner un article (droit de rétractation)</h2>
<p>Pour les bijoux, objets et livres papier, tu as <strong>14 jours après la réception</strong> pour changer d’avis, sans avoir à te justifier.</p>
<ol>
<li>Écris à <a href="mailto:lamia.brechet@outlook.fr">lamia.brechet@outlook.fr</a> en indiquant ton numéro de commande (tu peux utiliser le modèle ci-dessous).</li>
<li>Renvoie l’article dans les 14 jours suivants, complet, dans son état d’origine et bien protégé. Les frais de retour sont à ta charge ; pour un bijou, un envoi suivi et assuré est conseillé.</li>
<li>Tu es remboursée sous 14 jours après réception du retour, frais d’envoi initiaux compris (sur la base de la livraison standard), avec le même moyen de paiement.</li>
</ol>
<p><strong>Où envoyer le retour ?</strong> Contacte Lamia par email avant tout envoi : elle te communiquera l’adresse de retour adaptée à ta commande. La localisation publique de la Maison est Rennes, France ; ce n’est pas une adresse postale de retour.</p>
<h2>Ce qui ne peut pas être retourné</h2>
<ul>
<li><strong>Le livre numérique</strong>, une fois le téléchargement demandé (article L221-28 du Code de la consommation).</li>
<li><strong>Les places de soirée</strong>, prestation de loisirs à une date fixée (article L221-28). Si la Maison annule une soirée, elle est remboursée intégralement.</li>
<li>Les pièces réalisées sur mesure ou personnalisées à ta demande.</li>
</ul>
<h2>Un article défectueux ?</h2>
<p>Tu bénéficies de la garantie légale de conformité (2 ans) et de la garantie des vices cachés. Écris-nous avec une photo : réparation, remplacement ou remboursement, à nos frais.</p>
<h2>Paiement</h2>
<p>Le paiement se fait sur la page sécurisée de Stripe (carte bancaire, Apple Pay, Google Pay, avec 3D Secure). Tes coordonnées bancaires ne passent jamais par la Maison.</p>
<h2>Modèle de formulaire de rétractation</h2>
<div class="modele">
<p>À envoyer par email à Lamia Bréchet Ighil, Lamia Femme Berbère, Rennes, France : <a href="mailto:lamia.brechet@outlook.fr">lamia.brechet@outlook.fr</a>. Pour un envoi postal, demande l’adresse complète à cette même adresse email.</p>
<p>Je vous notifie par la présente ma rétractation du contrat portant sur la vente du bien ci-dessous :<br>
Commandé le / reçu le : …<br>
Numéro de commande : …<br>
Nom : …<br>
Adresse : …<br>
Date : …<br>
Signature (si envoi papier) : …</p>
</div>`,
  },
  {
    path: '/suppression-compte/',
    finale: true,
    title: 'Supprimer ton compte TAYRI',
    body: `
<p>Cette page concerne l’appli <strong>TAYRI · Lamia Femme Berbère</strong> et le site lamia-femme-berbere.com. Le compte est le même dans les deux. La développeuse est Lamia Bréchet Ighil.</p>

<h2>Comment supprimer ton compte</h2>
<ol>
<li>Ouvre l’appli ou le site, puis connecte-toi à <a href="/mon-espace/">Mon espace</a>.</li>
<li>Ouvre la rubrique « Supprimer mon compte ».</li>
<li>Confirme : la suppression est immédiate et définitive.</li>
</ol>
<p>Si tu as un abonnement en cours, résilie-le d’abord dans « Mon abonnement », puis reviens supprimer ton compte.</p>
<p>Tu ne peux plus te connecter ? Écris depuis l’adresse de ton compte à <a href="mailto:lamia.brechet@outlook.fr">lamia.brechet@outlook.fr</a> en demandant la suppression de ton compte TAYRI.</p>

<h2>Ce qui est supprimé</h2>
<ul>
<li>ton compte et tes identifiants de connexion ;</li>
<li>ton profil, tes photos et ta vidéo ;</li>
<li>tes demandes et tes choix de swipe ;</li>
<li>les messages que tu as écrits dans tes discussions, et tes notifications ;</li>
<li>ta fiche dans l’outil de Lamia.</li>
</ul>

<h2>Ce qui est conservé</h2>
<ul>
<li>les commandes et les factures : 10 ans (obligation comptable) ;</li>
<li>les données d’abonnement : 3 ans après sa fin ;</li>
<li>les alertes de sécurité : 3 ans ;</li>
<li>les inscriptions et souhaits des soirées : 1 an après la soirée.</li>
</ul>
<p>Le détail se trouve dans la <a href="/confidentialite/">politique de confidentialité</a>.</p>`,
  },
  {
    path: '/autorites/',
    finale: true,
    title: 'Demandes des autorités',
    body: `
<p>Cette page s’adresse aux forces de l’ordre et aux autorités judiciaires ou administratives. Elle explique comment demander des informations sur un compte du site lamia-femme-berbere.com ou de l’appli TAYRI, édités par Lamia Bréchet Ighil (entreprise individuelle, France).</p>

<h2>Comment faire une demande</h2>
<ul>
<li>Écrivez à <a href="mailto:lamia.brechet@outlook.fr">lamia.brechet@outlook.fr</a>, avec pour objet « Demande des autorités ».</li>
<li>Joignez la réquisition judiciaire ou la demande légale, signée, ainsi que vos nom, service et coordonnées professionnelles.</li>
<li>Précisez le compte concerné (adresse email, prénom affiché, lien du profil) et les informations demandées.</li>
</ul>
<p>Chaque demande est vérifiée avant toute réponse.</p>

<h2>Ce qui peut être transmis</h2>
<p>Les données ne sont communiquées que sur réquisition judiciaire ou demande légalement fondée, dans les limites du droit français, et seulement pour les informations demandées. La Maison ne communique rien sur simple demande informelle.</p>
<p>Les données de paiement (carte bancaire) ne sont pas conservées par la Maison : elles sont traitées par Stripe.</p>

<h2>Durées de conservation</h2>
<ul>
<li>commandes et factures : 10 ans ;</li>
<li>données d’abonnement : 3 ans après sa fin ;</li>
<li>alertes de sécurité : 3 ans ;</li>
<li>signalements de profils : 1 an ;</li>
<li>inscriptions aux soirées : 1 an après la soirée.</li>
</ul>
<p>Un compte supprimé par son titulaire est effacé : son profil, ses photos et ses messages ne peuvent plus être fournis. Le détail figure dans la <a href="/confidentialite/">politique de confidentialité</a>.</p>

<h2>Urgences</h2>
<p>Les demandes qui concernent un danger immédiat pour une personne ou un mineur sont traitées en priorité. Indiquez « URGENT » dans l’objet du message.</p>

<h2>Information de l’utilisateur</h2>
<p>La personne concernée peut être informée de la demande, sauf si la loi ou l’autorité demande expressément de ne pas le faire.</p>
<p class="fine">Version du 30 novembre 2026.</p>`,
  },
  {
    path: '/conditions-utilisation/',
    finale: true,
    title: 'Conditions générales d’utilisation',
    body: `
<p>Ces conditions s’appliquent à tout le site lamia-femme-berbere.com (« la Maison »), édité par Lamia Bréchet Ighil. En naviguant sur le site, en créant ton espace, en passant commande ou en t’inscrivant à une soirée, tu les acceptes.</p>

<h2>1. Ce que propose la Maison</h2>
<ul>
<li>des pages de présentation et de transmission autour de la culture berbère et kabyle ;</li>
<li>les Rencontres de Lamia (TAYRI) : des profils anonymes, des cœurs, des matchs et des discussions privées, avec des formules d’abonnement ;</li>
<li>une boutique : bijoux, objets, livres et brocante (les ventes sont régies par les <a href="/cgv/">conditions générales de vente</a>) ;</li>
<li>des soirées de rencontre en visio (le Boudoir des Rencontres), régies par la charte ci-dessous ;</li>
<li>un espace membre (« Mon espace ») ;</li>
<li>les Confidences avec Lamia, pour alerter Lamia en toute discrétion ;</li>
<li>des liens vers les lives et réseaux de Lamia (TikTok, Facebook…).</li>
</ul>

<h2>2. Accès au site</h2>
<p>Le site est accessible gratuitement. La Maison fait de son mieux pour qu’il fonctionne en permanence, mais il peut être interrompu pour maintenance ou en cas de panne, sans que sa responsabilité soit engagée. Les rubriques marquées « bientôt » ne sont pas encore ouvertes.</p>

<h2>3. Ton espace membre</h2>
<ul>
<li>Tu donnes des informations exactes et tu les tiens à jour.</li>
<li>Ton mot de passe est personnel : ne le partage pas. Tu peux le modifier depuis <a href="/mon-espace/">Mon espace</a>.</li>
<li>Tu peux demander la suppression de ton compte à tout moment par email.</li>
<li>La Maison peut suspendre ou supprimer un compte en cas de non-respect de ces conditions, de fausse identité ou de comportement dangereux pour les autres.</li>
</ul>

<h2 id="utilisation-acceptable">4. Politique d’utilisation acceptable</h2>
<p>Ces règles valent partout dans la Maison : site, appli TAYRI, profils, photos, cœurs, discussions, lives et soirées. Les rencontres sont réservées aux personnes majeures (18 ans et plus).</p>
<h3>Interdit, sans exception</h3>
<ul>
<li><strong>Exploitation sexuelle des mineurs (CSAM).</strong> Tout contenu pédopornographique ou qui sexualise un mineur, tout lien vers un tel contenu, et toute prise de contact avec un mineur à des fins sexuelles.</li>
<li><strong>Violences sexuelles.</strong> Toute agression, contrainte, menace ou chantage à caractère sexuel, toute diffusion d’images intimes sans l’accord de la personne, et toute apologie de ces actes.</li>
<li><strong>Traite des êtres humains.</strong> Recruter, transporter, héberger ou exploiter une personne, notamment par la prostitution, le proxénétisme, le travail forcé ou le mariage forcé. Proposer ou demander des services sexuels contre de l’argent ou un avantage est aussi interdit.</li>
<li><strong>Arnaques et fraude.</strong> Toute arnaque ou activité destinée à tromper ou à escroquer les membres de la plateforme : faux profil, usurpation d’identité, arnaque sentimentale, demande d’argent, de cadeaux, de cartes prépayées, de cryptomonnaie ou de coordonnées bancaires, faux placements, liens frauduleux.</li>
<li><strong>Contenus sexuellement explicites en public.</strong> Aucun contenu sexuellement explicite (nudité, photo ou vidéo sexuelle, propos sexuels crus) n’est autorisé dans les espaces publics de la Maison : profils, photos, annonces, pseudos, lives, soirées et commentaires. Ces contenus restent interdits dans les discussions privées.</li>
<li><strong>Aider ou faciliter.</strong> Il est interdit d’aider, de favoriser, d’encourager ou de faciliter, de quelque manière que ce soit, l’abus ou l’exploitation de toute personne, y compris lorsque l’on n’en est pas l’auteur principal : mettre en contact, servir d’intermédiaire, héberger, transporter, fournir de l’argent, des informations ou un moyen de communication. La Maison agit contre ces personnes comme contre les auteurs.</li>
</ul>
<p><strong>Respect de la loi.</strong> Il est interdit d’utiliser la Maison pour commettre un acte illégal, ou d’une manière contraire à toute loi ou réglementation locale, nationale ou internationale applicable, même si cet acte ne figure pas dans les listes ci-dessus. Ces listes donnent des exemples ; elles ne sont pas limitatives.</p>
<p>Il est aussi interdit d’utiliser le site pour :</p>
<ul>
<li>tenir des propos insultants, haineux, racistes, sexistes, menaçants ou à caractère sexuel ;</li>
<li>usurper l’identité d’une autre personne ;</li>
<li>harceler, démarcher, faire de la publicité ou demander de l’argent ;</li>
<li>envoyer de fausses alertes aux Confidences avec Lamia ;</li>
<li>tenter de perturber le fonctionnement du site ou d’accéder aux données d’autres personnes.</li>
</ul>
<h3>Ce que fait la Maison</h3>
<p>Un contenu interdit est retiré, et le compte qui l’a publié est suspendu ou supprimé, sans remboursement. Les contenus d’exploitation sexuelle de mineurs, les violences sexuelles, la traite des êtres humains et les escroqueries sont signalés aux autorités compétentes, en France sur la plateforme PHAROS (internet-signalement.gouv.fr). Les autorités peuvent écrire à la Maison : voir la page <a href="/autorites/">Demandes des autorités</a>.</p>
<p><strong>Bloquer et signaler.</strong> Tu peux bloquer ou signaler un profil depuis sa fiche, le swipe, ta discussion ou Mon espace. Un blocage vaut dans les deux sens : vous ne vous voyez plus et vous ne pouvez plus vous écrire, et la personne n’en est pas prévenue. Lamia reçoit une alerte à chaque blocage et chaque signalement, et peut retirer un profil qui ne respecte pas ces règles.</p>
<p><strong>La raison du signalement.</strong> Pour signaler, tu choisis une raison dans une liste (par exemple : comportement insistant, contenu à caractère sexuel, personne pas sérieuse, soupçon de recherche de papiers, faux profil ou demande d’argent, insultes, personne mineure) et tu peux décrire ce qui s’est passé. Ce que tu déclares est une impression, pas un fait établi : seule Lamia le lit, la personne signalée n’en est pas prévenue et ne sait jamais qui l’a signalée, et aucune décision n’est prise automatiquement. Lamia vérifie avant d’agir. Un signalement est effacé au bout d’un an. La personne signalée peut demander à Lamia d’accéder aux informations qui la concernent ou de les corriger, sans que l’auteur du signalement lui soit révélé.</p>

<h2>5. Les Confidences avec Lamia</h2>
<p>Les alertes sont lues par Lamia seule. L’identité de la personne qui alerte n’est jamais communiquée à la personne signalée. Le Cabinet n’est pas un service d’urgence : <strong>en cas de danger immédiat, appelle le 17 (police) ou le 112</strong>.</p>

<h2>6. Propriété intellectuelle</h2>
<p>Les textes, photographies, illustrations, vidéos, logos et la marque Lamia Femme Berbère appartiennent à leur autrice. Toute reproduction, même partielle, sans autorisation écrite est interdite. Tu peux partager les liens des pages librement.</p>

<h2>7. Liens vers d’autres sites</h2>
<p>Le site contient des liens vers TikTok, Facebook et d’autres services. La Maison n’est pas responsable de leur contenu ni de leurs pratiques ; leurs propres conditions s’appliquent.</p>

<h2>8. Responsabilité</h2>
<p>Les contenus du site sont donnés à titre d’information et de transmission culturelle. Chaque nouveau profil est examiné par Lamia avant sa publication. Le badge Identité vérifiée indique un contrôle spécifique. Ces contrôles ne garantissent ni les intentions d’une personne, ni le résultat d’une rencontre.</p>

<h2>9. Données personnelles</h2>
<p>Voir la <a href="/confidentialite/">politique de confidentialité et cookies</a>.</p>

<h2 id="charte">10. Charte des soirées de rencontre</h2>
<h3>Qui peut participer</h3>
<ul>
<li>Les soirées sont réservées aux personnes <strong>majeures (18 ans et plus)</strong>.</li>
<li>On vient pour une rencontre sérieuse, dans le respect des valeurs de la Maison.</li>
<li>Tu donnes des informations exactes (prénom, âge, ville). Une fausse identité entraîne l’exclusion.</li>
</ul>
<h3>Pendant la soirée</h3>
<ul>
<li>Caméra allumée, dans un endroit calme, avec une tenue correcte.</li>
<li>Respect, courtoisie et bienveillance envers chacune et chacun.</li>
<li><strong>Il est interdit d’enregistrer, de filmer ou de faire des captures d’écran</strong> des autres participants, et de diffuser leur image ou leurs propos.</li>
<li>Ne communique pas tes coordonnées (téléphone, réseaux sociaux) pendant les tête-à-tête : les mises en relation se font après la soirée, uniquement si le souhait est réciproque.</li>
</ul>
<h3>Après la soirée</h3>
<p>Tes choix dans le carnet de bal sont privés. Si deux personnes souhaitent se revoir, Lamia les met en relation. Une personne qui n’a pas souhaité te revoir n’est jamais informée de ton choix, et inversement.</p>
<h3>Signaler et exclure</h3>
<p>Le bouton « Signaler à Lamia » et <a href="/confidences/">les Confidences avec Lamia</a> permettent d’alerter Lamia. Lamia peut exclure, pendant la soirée ou pour les suivantes, toute personne qui ne respecte pas cette charte, sans remboursement.</p>
<h3>Prudence</h3>
<p>Pour une première rencontre en vrai, choisis un lieu public, préviens un proche, et ne donne jamais d’argent à une personne rencontrée en ligne.</p>

<h2>11. Modification et droit applicable</h2>
<p>Ces conditions peuvent évoluer ; la version en ligne est celle qui s’applique. Elles sont soumises au droit français. Contact : <a href="mailto:lamia.brechet@outlook.fr">lamia.brechet@outlook.fr</a>.</p>
<p class="fine">Version du 2 décembre 2026.</p>`,
  },
];

// Textes qui dépendent des réglages de la boutique (tableau de bord → Livraison et TVA).
const eur = (c) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(c / 100);
export function livraisonTexte(t) {
  return `Envoi suivi Colissimo en France métropolitaine, sans signature, selon le poids du colis : jusqu’à 250 g ${eur(t.g250)}, 500 g ${eur(t.g500)}, 750 g ${eur(t.g750)}, 1 kg ${eur(t.g1000)}, 2 kg ${eur(t.g2000)}, 5 kg ${eur(t.g5000)}. Les cartes postales et objets plats partent en Lettre verte : ${eur(t.lettre20)} jusqu’à 20 g, ${eur(t.lettre100)} jusqu’à 100 g. Le montant exact est affiché avant le paiement.`;
}
export function tvaTexte(tva) {
  if (tva?.active) return `Ils s’entendent toutes taxes comprises (TVA ${String(tva.taux).replace('.', ',')} % incluse).${tva.mention ? ` ${tva.mention}` : ''}`;
  return tva?.mention ? `${tva.mention}` : '';
}
