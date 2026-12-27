import { FORMULES, euros } from './abonnements.mjs';

export const COMPTE_UNIQUE = 'Un seul compte TAYRI pour les rencontres, tes achats, tes soirées et ton espace de couple.';
export const CONFIDENTIALITE = 'Ton e-mail et ton téléphone ne sont jamais publics. Tes photos ne sont partagées qu’avec ton accord.';
// Lamia, 27 déc. 2026 : cet encadré ressemblait à un champ à remplir ; l'information est donnée à l'inscription.
export const compteUniqueHtml = () => '';
export const confidentialiteHtml = () => `<p class="parcours-confidentialite">${CONFIDENTIALITE} <a href="/confidentialite/">Consulte la Politique de confidentialité.</a></p>`;
export function tarifsParcoursHtml() {
  const passion = FORMULES.find(f => f.id === 'passion');
  const prestige = FORMULES.find(f => f.id === 'prestige');
  return `<aside class="parcours-tarifs" data-parcours-tarifs aria-label="Prix et limites"><p><strong>Gratuit pour commencer.</strong> Passion : ${euros(passion.mois)}/mois. <span data-parcours-prix>Prestige : ${euros(prestige.lancement.prix)}/mois pour les ${prestige.lancement.places} premiers abonnés, puis ${euros(prestige.mois)}/mois pour les nouveaux abonnés.</span></p><p data-parcours-regle>Les premiers abonnés Prestige gardent leur tarif tant que leur abonnement reste actif.</p><p>Paiement par carte, pas encore disponible depuis l’Algérie. <a href="/abonnement/">Voir les formules et leurs limites</a>.</p></aside>`;
}
