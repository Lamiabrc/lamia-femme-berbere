// Présentation éditoriale ; prix et capacités restent lus dans la source du paiement.
import { FORMULES, unite, euros } from '../content/abonnements.mjs';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);

export const FORMULES_TITRE = 'Rencontre kabyle sérieuse : choisis ta formule';
export const FORMULES_INTRO = 'Tu peux découvrir les profils toi-même ou demander l’aide de Lamia. Tu complètes et valides d’abord ton questionnaire, puis tu choisis une formule ou la liste d’attente gratuite. Avec Passion ou Prestige actif après confirmation par TAYRI, ta demande d’accompagnement est acceptée automatiquement. En gratuit, Lamia décide ensuite selon ses disponibilités. Attendre son aide ne désactive pas le matching automatique de ton profil. Prestige ajoute la discrétion et la présentation en live par Lamia.';
export const OPTIONS_FORMULES_VISIBLES = ['match_lamia', 'profil_avant', 'coaching_30'];

export function tableauFormules() {
  const [d, pa, pr] = ['decouverte', 'passion', 'prestige'].map((id) => FORMULES.find((f) => f.id === id));
  const oui = '<span class="abo-oui" aria-label="Inclus">✓</span>', non = '<span class="abo-non" aria-label="Non inclus">—</span>';
  const lignes = [
    ['Matchs en cours en même temps', d.matchs, pa.matchs, pr.matchs],
    ['Discussion avec ton match', ...[d, pa, pr].map((f) => `${f.discussionJours} jours`)],
    ['Photos incluses de tes matchs, avec leur accord', non, pa.photoMatch ? 'Incluses' : non, pr.photoMatch ? 'Incluses' : non],
    ['Qui t’a choisi·e', 'Le nombre seulement', pa.quiMaChoisi ? 'Les profils' : 'Le nombre seulement', pr.quiMaChoisi ? 'Les profils' : 'Le nombre seulement'],
    ['Échange de numéros avec accord mutuel', 'Si ton match est abonné·e', 'Inclus', 'Inclus'],
    ['Accompagnement après validation du questionnaire', 'Liste d’attente gratuite, puis décision de Lamia', pa.accompagnementLamiaAuto ? 'Accepté avec formule active confirmée par TAYRI' : non, pr.accompagnementLamiaAuto ? 'Accepté avec formule active confirmée par TAYRI' : non],
    ['Présentation en live par Lamia', non, non, pr.presenteLive ? '1 fois par mois, sans nom ni coordonnées, avec ton accord' : non],
    ['Mode discret', non, non, pr.discret ? oui : non],
    ['Profil prioritaire et mis en avant', non, non, pr.prioritaire && pr.avantJours ? oui : non],
    ['Speed datings par mois, quand une soirée est organisée', d.speedDatings || non, pa.speedDatings || non, pr.speedDatings || non],
    ['Cœurs avec ton mot', ...[d, pa, pr].map((f) => f.coeursMois ? `${f.coeursMois} par mois` : non)],
    ['Coaching avec Lamia', 'À l’unité', 'À l’unité', pr.remiseCoaching ? `-${pr.remiseCoaching} %` : 'À l’unité'],
  ];
  return `<details class="abo-comparer"><summary>Comparer les formules</summary><div class="abo-tableau-cadre" tabindex="0" role="region" aria-label="Tableau récapitulatif des formules"><table class="abo-tableau"><thead><tr><th scope="col">Ce qui est inclus</th>${[d, pa, pr].map((f) => `<th scope="col"${f.vedette ? ' class="is-vedette"' : ''}>${esc(f.nom)}</th>`).join('')}</tr></thead><tbody>${lignes.map(([titre, ...cases]) => `<tr><th scope="row">${esc(titre)}</th>${cases.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
}

export function accompagnementFormules() {
  return `<section class="patio-etapes" aria-labelledby="abo-lamia-titre"><h2 id="abo-lamia-titre">Tu préfères que je te propose des profils ?</h2><p>Tu complètes puis valides ton questionnaire : tes besoins et tes attentes, tes critères, et pourquoi tu souhaites mon aide plutôt que choisir seul les profils. Le contexte personnel de ta recherche reste facultatif.</p><p>Tu peux ensuite choisir Passion ou Prestige, ou rejoindre la liste d’attente gratuite. Avec une formule active après confirmation par TAYRI, ta demande est acceptée automatiquement pour l’accompagnement. En gratuit, j’étudie ensuite ta demande et je peux l’accepter ou la refuser selon mes disponibilités.</p><p>Être sur ma liste d’attente ne met pas ton profil en pause. Lorsqu’il est publié et éligible, il reste pris en compte par le matching automatique de TAYRI selon les critères de recherche et les disponibilités.</p><p>Je passe les profils disponibles en revue pendant mes lives ou selon mes disponibilités. Tu restes libre de chaque proposition. Cet accompagnement ne prévoit pas de rendez-vous individuel, de délai ou de nombre de propositions promis. Aucun match, aucune rencontre ni aucun résultat amoureux n’est garanti.</p><p><a class="po-btn-verre" href="/profils-par-lamia/">Demander l’aide de Lamia</a></p></section>`;
}

export function faqFormules() {
  const [d, pa, pr] = ['decouverte', 'passion', 'prestige'].map((id) => FORMULES.find((f) => f.id === id));
  const items = [
    ['C’est quoi, un match ?', 'Vous vous êtes choisis tous les deux. Une discussion privée s’ouvre ; ton numéro reste caché jusqu’à ce que tu décides de le donner, avec l’accord de l’autre personne.'],
    ['Plusieurs matchs en même temps, ça veut dire quoi ?', `${d.matchs} en Découverte, ${pa.matchs} en Passion, ${pr.matchs} en Prestige. Quand tu mets fin à un match, une place se libère. TAYRI est fait pour les rencontres sérieuses : mieux vaut quelques discussions vraies que des dizaines de conversations sans suite.`],
    ['Comment les profils sont-ils examinés ?', 'Chaque nouveau profil est examiné par Lamia avant sa publication. Le badge « Identité vérifiée » n’apparaît qu’après un contrôle spécifique de l’identité. Ces contrôles protègent le sérieux de la communauté, mais personne ne peut garantir les intentions d’une personne ni promettre un mariage.'],
    ['Puis-je demander gratuitement l’aide de Lamia ?', 'Oui. Complète et valide ton questionnaire sur tes besoins, tes critères et les raisons de ta demande, puis choisis la liste d’attente gratuite. Le contexte personnel reste facultatif. Lamia accepte ou refuse ensuite l’accompagnement selon ses disponibilités. Avec Passion ou Prestige actif après confirmation par TAYRI, ta demande est acceptée automatiquement. Un profil publié et éligible reste pris en compte par le matching automatique même pendant cette attente. L’accompagnement ne prévoit ni rendez-vous individuel, ni délai, ni nombre de propositions promis, ni résultat amoureux garanti. Son acceptation ne publie pas ton profil et ne crée pas de match.'],
    ['Comment se passe le coaching ?', `Dans ton espace, tu choisis un créneau parmi ceux ouverts par Lamia : coaching de 30 minutes à ${euros(unite('coaching_30').prix)}, non enregistré, avec recherche de match en direct, et « Sauver mon couple », 1 heure à ${euros(unite('sauver_couple').prix)}. Annulation possible jusqu’à 24 heures avant.`],
    ['Et les speed datings inclus ?', 'Ta place aux soirées de speed dating en visio, dans la limite de ta formule, quand une soirée est organisée.'],
    ['Je peux arrêter quand je veux ?', 'Oui, dans ton espace, « Gérer mon abonnement », en un clic. Ton abonnement reste actif jusqu’à la fin de la période payée.'],
    ['Je suis en Algérie, je peux payer ?', 'Pas encore en ligne depuis l’Algérie. Un proche en France peut payer pour toi. Et viens au live, généralement le soir sur toutes les plateformes : ta présence et ton annonce anonyme comptent autant.'],
  ];
  return `<div class="patio-etapes"><h2>Questions fréquentes</h2><ol>${items.map(([question, reponse]) => `<li><strong>${esc(question)}</strong><span>${esc(reponse)}</span></li>`).join('')}</ol></div>`;
}
