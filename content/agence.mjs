// L'agence matrimoniale de Lamia (3 déc. 2026). Activité réglementée (Code de la consommation, art. L224-90 à L224-92) :
// contrat écrit, 1 an au plus, jamais de renouvellement automatique, rétractation, aucun paiement avant la fin du délai.
// Le contrat se signe à distance : délai de rétractation de 14 jours, le paiement s'ouvre le 15e jour.

export const RETRACTATION_JOURS = 14;
export const ECART_ECHEANCES_JOURS = 30;

export const FORMULES_AGENCE = [
  {
    id: 'essentiel', nom: 'Essentiel', mois: 6, prix: 79000,
    presentations: '2 présentations par mois en moyenne, choisies par Lamia',
    inclus: ['Rendez-vous découverte offert', '2 présentations par mois, profils examinés par Lamia', '1 séance de coaching avec Lamia'],
  },
  {
    id: 'engagement', nom: 'Engagement', mois: 12, prix: 129000,
    presentations: '2 à 3 présentations par mois en moyenne, choisies par Lamia',
    inclus: ['Rendez-vous découverte offert', '2 à 3 présentations par mois, profils examinés par Lamia', '3 séances de coaching avec Lamia', 'Un point avec Lamia après chaque rencontre'],
  },
  {
    id: 'sur_mesure', nom: 'Sur-mesure', mois: 12, prix: 249000,
    presentations: '3 présentations par mois en moyenne, avec une recherche active de Lamia, y compris en Algérie et au Canada',
    inclus: ['Rendez-vous découverte offert', 'Recherche active, y compris au bled et au Canada', 'Rencontre avec les familles', 'Coaching avec Lamia à volonté, sur rendez-vous', 'Accompagnement jusqu’aux fiançailles'],
  },
];
// Le Dossier Diaspora (1er janv. 2027) : une offre courte, à part de la grille Matching VIP. Même contrat, même rétractation,
// mais sans la garantie de poursuite gratuite, et toujours en un seul paiement.
export const DOSSIER_DIASPORA = {
  id: 'diaspora', nom: 'Dossier Diaspora', mois: 3, prix: 14900, sansGarantie: true,
  presentations: 'Jusqu’à 5 profils choisis par Lamia sur la durée du contrat, d’abord dans ton pays ou ta région, puis dans les pays que tu acceptes',
  inclus: ['Rendez-vous découverte offert', 'Jusqu’à 5 profils examinés et choisis par Lamia', 'Lamia organise chaque mise en relation, avec l’accord des deux'],
};
// Garantie Matching VIP (Lamia, 1er janv. 2027, « garantie 2 ») : pas de garantie de résultat (interdit de promettre un mariage),
// mais une garantie tenable : si la personne n'a pas trouvé à la fin du contrat, Lamia continue gratuitement, même durée,
// par un nouveau contrat écrit et gratuit (jamais de renouvellement automatique, art. L224-90 s. du Code de la consommation).
export const GARANTIE_VIP = 'Pas trouvé à la fin ? Lamia continue de chercher gratuitement, pendant la même durée';
export const formuleAgence = (id) => [...FORMULES_AGENCE, DOSSIER_DIASPORA].find((f) => f.id === id) || null;
export const eurosAgence = (c) => `${(c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 0 })} €`;
export const nbEcheances = (paiement) => (paiement === '3x' ? 3 : 1);
// Montants des échéances : le total exact, réparti en centimes (la dernière prend l'arrondi).
export function echeances(prix, paiement) {
  const n = nbEcheances(paiement);
  const base = Math.floor(prix / n / 100) * 100;
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? prix - base * (n - 1) : base));
}
const JOUR = 86400e3;
// Date à partir de laquelle l'échéance n° k (0, 1, 2) peut être payée : jamais avant la fin de la rétractation.
export const echeanceDue = (signeAt, k) => new Date(new Date(signeAt).getTime() + (RETRACTATION_JOURS + 1) * JOUR + k * ECART_ECHEANCES_JOURS * JOUR);
export const finRetractation = (signeAt) => new Date(new Date(signeAt).getTime() + RETRACTATION_JOURS * JOUR);
export function finContrat(signeAt, mois) {
  const d = new Date(signeAt);
  d.setUTCMonth(d.getUTCMonth() + mois);
  return d;
}

const dateFr = (d) => new Date(d).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', year: 'numeric' });

/** Le contrat, en sections (titre, paragraphes). Même texte sur la page, dans l'email et dans la copie gardée. */
export function texteContrat(c, { adresse }) {
  const f = formuleAgence(c.formule);
  const montants = echeances(c.prix_centimes, c.paiement);
  const debut = c.signe_at || new Date().toISOString();
  return [
    ['Les parties', [
      `Lamia Bréchet Ighil, entreprise individuelle, exerçant l’activité d’agence matrimoniale sous le nom « Matching VIP by Lamia · TAYRI », ${adresse}, lamia.brechet@outlook.fr (ci-après « Lamia »).`,
      `Et ${c.nom || c.prenom}, ${c.email} (ci-après « le client » ou « la cliente »), qui déclare être majeur·e, célibataire, veuf·ve ou divorcé·e, et rechercher une union durable.`,
    ]],
    ['Ce que Lamia fait pour toi', [
      `Formule ${f.nom}. ${f.presentations}.`,
      ...f.inclus.map((x) => `· ${x}.`),
      'Lamia s’engage à mettre tous les moyens raisonnables en œuvre pour te présenter des personnes compatibles (obligation de moyens). Elle ne garantit pas de résultat, ni de mariage.',
      'Une présentation, c’est une personne dont Lamia a vérifié l’identité et le sérieux, qui a accepté de te rencontrer, avec qui Lamia organise le premier contact.',
    ]],
    ...(f.sansGarantie ? [] : [['La garantie Matching VIP', [
      `Si, à la fin de ce contrat, tu n’as pas trouvé la personne avec qui construire ta vie, Lamia continue de chercher pour toi gratuitement pendant ${f.mois} mois de plus, avec les mêmes prestations.`,
      'Cette poursuite se fait par un nouveau contrat écrit, entièrement gratuit, que tu signes seulement si tu le souhaites : rien ne se renouvelle automatiquement.',
      'Conditions : avoir réglé le prix du contrat, et avoir répondu aux présentations de Lamia (accepter ou refuser chaque personne présentée, et rencontrer celles que tu as acceptées). « Avoir trouvé », c’est t’être engagé·e dans une relation sérieuse avec une personne présentée par Lamia ou rencontrée pendant le contrat.',
      'Cette garantie ne change pas l’engagement de Lamia : une obligation de moyens, sans garantie de mariage.',
    ]]]),
    ['La personne que tu recherches', [c.recherche || 'À préciser avec Lamia.']],
    ['Consentement libre et refus de toute contrainte', [
      'Chaque personne présentée, toi compris·e, doit être majeure et agir de sa propre volonté. Lamia vérifie l’identité et l’âge de chaque candidat·e, et s’assure lors d’un entretien individuel, sans la famille, que la démarche est personnelle et librement choisie.',
      'Aucune rencontre, aucun échange de coordonnées et aucune suite ne se fait sans l’accord exprès des deux personnes. Chacun·e peut dire non, arrêter une rencontre ou mettre fin au contrat à tout moment, sans justification et sans pénalité.',
      'Lamia refuse ou arrête immédiatement l’accompagnement de toute personne qui subit ou exerce une pression, une contrainte, une menace ou un chantage, de la famille ou de toute autre personne, et de toute démarche liée à un mariage forcé, à un mariage blanc, à l’obtention de papiers ou à une contrepartie financière. Ces situations peuvent être signalées aux autorités. Aucun remboursement n’est dû à la personne qui en est à l’origine.',
    ]],
    ['Durée', [
      `${f.mois} mois à compter de la signature, soit jusqu’au ${dateFr(finContrat(debut, f.mois))}.`,
      'Le contrat ne se renouvelle jamais automatiquement. S’il est renouvelé, ce sera par un nouveau contrat écrit et signé.',
    ]],
    ['Prix et paiement', [
      `Prix total : ${eurosAgence(c.prix_centimes)} TTC.`,
      montants.length === 1
        ? 'Paiement en une fois, par carte bancaire (Stripe).'
        : `Paiement en ${montants.length} fois sans frais, par carte bancaire (Stripe) : ${montants.map((m) => eurosAgence(m)).join(' + ')}, à 30 jours d’intervalle.`,
      `Aucun paiement ni dépôt n’est demandé avant la fin du délai de rétractation. Le premier paiement s’ouvre le ${RETRACTATION_JOURS + 1}e jour après la signature.`,
    ]],
    ['Ton droit de rétractation', [
      `Tu peux te rétracter pendant ${RETRACTATION_JOURS} jours après la signature, sans donner de raison et sans rien payer : un bouton « Je me rétracte » est sur la page de ton contrat. Tu peux aussi l’écrire à lamia.brechet@outlook.fr.`,
    ]],
    ['Arrêter en cours de route', [
      'Si Lamia ne fournit pas les prestations prévues, tu peux arrêter le contrat par écrit. Les sommes déjà payées pour la période non réalisée te sont rendues.',
      'Si tu trouves ton âme sœur pendant le contrat, préviens Lamia : les présentations s’arrêtent.',
    ]],
    ['Tes informations', [
      'Tes informations et tes photos ne sont jamais publiées. Lamia ne les montre qu’aux personnes qu’elle te présente, avec ton accord. Tu peux les faire effacer à tout moment.',
    ]],
    ['Litiges', [
      'En cas de désaccord, écris d’abord à Lamia. Sans solution, tu peux recourir gratuitement au médiateur de la consommation : Médiateur des professionnels du courtage matrimonial, 7 avenue Sidi-Brahim, 06130 Grasse, www.mediateurconso-courtagematrimonial.org. Le contrat est soumis au droit français.',
    ]],
  ];
}
