// Les mots d'amour animés des discussions (Lamia, 12 déc. 2026 : « dans les discussions, c'est ce qui travaille le plus »).
// Élégants et pudiques entre célibataires (valeurs kabyles : pudeur, discrétion, respect) : rien de coquin ici,
// le piquant reste dans l'espace des couples. Partagé par le serveur (vérification) et Mon espace (affichage).
// 3 gratuits pour tous ; les autres avec Passion, Prestige ou « L'écrin des mots d'amour » (7 jours).
export const MOTS_AMOUR = [
  { cle: 'azul', texte: 'Azul ! Belle journée à toi', anim: 'soleil', libre: true },
  { cle: 'sourire', texte: 'J’ai souri en lisant ton message', anim: 'coeur', libre: true },
  { cle: 'nuit', texte: 'Douce nuit à toi', anim: 'lune', libre: true },
  { cle: 'pensees', texte: 'Tu occupes mes pensées', anim: 'petales' },
  { cle: 'voix', texte: 'J’aimerais entendre ta voix', anim: 'onde' },
  { cle: 'manque', texte: 'Tu me manques déjà', anim: 'deux-coeurs' },
  { cle: 'endormir', texte: 'Je pense à toi en m’endormant', anim: 'lune' },
  { cle: 'ul', texte: 'Azul a ul-iw', anim: 'soleil' },
  { cle: 'plais', texte: 'Je crois que tu me plais', anim: 'rougir' },
  { cle: 'savoir', texte: 'J’ai envie d’en savoir plus sur toi', anim: 'etincelles' },
  { cle: 'rencontre', texte: 'Tu es une belle rencontre', anim: 'bougie' },
  // La lettre scellée : un mot écrit soi-même, sous un cachet de cire que l'autre brise d'un geste.
  { cle: 'lettre', texte: 'Une lettre scellée', anim: 'lettre', ecrit: true },
];
export const motAmour = (cle) => MOTS_AMOUR.find((m) => m.cle === cle) || null;
// Un mot d'amour est rangé dans le texte du message : [[tayri:cle]] (ou [[tayri:lettre]]le mot écrit).
const MARQUE = /^\[\[tayri:([a-z-]+)\]\]([\s\S]*)$/;
export const encoderMot = (cle, ecrit = '') => `[[tayri:${cle}]]${ecrit}`;
export const lireMot = (texte) => { const m = MARQUE.exec(String(texte || '')); const mot = m && motAmour(m[1]); return mot ? { ...mot, ecrit: m[2] || '' } : null; };
// Un message ordinaire ne peut pas se faire passer pour un mot d'amour.
export const neutraliser = (texte) => String(texte || '').replace(/^\[\[tayri:/, '[ [tayri:');
export const ECRIN = 'ecrin';
