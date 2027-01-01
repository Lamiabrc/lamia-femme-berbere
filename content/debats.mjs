// Le débat de Lamia ce soir (1er janv. 2027) : choix de vote et réserve de thèmes, proposés dans le tableau de bord.
// Jamais de vraie personne ni de profil dans une question.
export const VOTES = [['oui', 'Oui'], ['non', 'Non'], ['nuance', 'Nuancé']];
export const THEMES = {
  tous: [
    'Faut-il présenter la personne à sa famille avant d’être sûr de soi ?',
    'La belle-mère a-t-elle son mot à dire dans votre couple ?',
    'Peut-on se marier sans être amoureux ?',
    'Dans un couple, faut-il tout partager à 50/50 ?',
    'Peut-on refaire sa vie après un divorce sans être jugé ?',
    'Faut-il avoir un logement avant de se marier ?',
    'Les parents doivent-ils valider ton choix ?',
    'Un grand mariage vaut-il la peine de s’endetter ?',
    'La différence de pratique religieuse est-elle un obstacle au mariage ?',
    'Peut-on épouser quelqu’un qui a déjà des enfants ?',
    'Faut-il habiter avec sa belle-famille au début du mariage ?',
    'Faut-il se montrer en couple sur les réseaux sociaux ?',
  ],
  diaspora: [
    'Faut-il vivre loin de la belle-famille, en France ou à Montréal, pour sauver son couple ?',
    'La dot a-t-elle encore un sens quand les deux travaillent à Paris ou au Québec ?',
    'Mariage diaspora-bled : peut-on être sûr que ce n’est pas pour les papiers ?',
    'Tes enfants seront-ils encore kabyles s’ils grandissent à l’étranger ?',
    'Faut-il parler kabyle à la maison quand on vit à l’étranger ?',
    'Épouser quelqu’un du bled : plus de chances de réussir son couple ?',
    'Quitterais-tu Paris pour suivre ton conjoint à Montréal ou à New York ?',
    'Travailler dans le Golfe pendant que son couple reste en France : est-ce tenable ?',
    'Le mariage doit-il se fêter au village même si on vit en France ?',
    'Un mariage mixte fait-il perdre la culture kabyle ?',
    'Faut-il envoyer de l’argent au bled quand on est marié ?',
    'Prendre sa retraite en Kabylie : un projet à décider avant de se marier ?',
  ],
};
// « Autres idées » : trois thèmes à la fois, sans répéter avant la fin de la réserve.
export function tirerThemes(genre, depart = 0, n = 3) {
  const l = THEMES[genre] || THEMES.tous;
  return Array.from({ length: Math.min(n, l.length) }, (_, i) => l[(depart + i) % l.length]);
}
