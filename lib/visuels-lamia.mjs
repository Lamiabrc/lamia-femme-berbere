// Visuels de marque retirés à la demande de Lamia. Cette liste vise uniquement
// les ressources identifiées de l'application : jamais les photos des membres,
// les fiches produits, la couverture de Werdi ni le personnage Yemma.
export const PORTRAIT_LAMIA = '/images/lamia/lamia-live-amour-421.webp';
export const LOGO_TAYRI = '/images/marque/tayri-coeur.webp';

const portraits = [
  ...[240, 480].map(n => `/images/lamia/lamia-tatouages-${n}.webp`),
  ...['noir', 'creme'].flatMap(c => [320, 480, 960].map(n => `/images/lamia/lamia-portrait-tatouages-${c}-${n}.webp`)),
  '/images/lamia/lamia-portrait-tatouages-rond-480.webp',
  '/images/lamia/lamia-detouree-480.webp',
  '/images/lamia/lamia-live-robe-kabyle-480.webp',
  // Ancien emplacement optionnel, décrit dans le gabarit comme un visage tatoué.
  '/images/lamia/lamia-live-900.webp',
  ...[900, 1672].map(n => `/images/lamia/lamia-venise-${n}.webp`),
  ...['ecrit', 'pensive', 'debout'].flatMap(c => [480, 800].map(n => `/images/marque/lamia-illu-${c}-${n}.webp`)),
  ...[560, 900].map(n => `/images/marque/lamia-illu-banquette-${n}.webp`),
];

const logos = [
  ...['lamia-logo', 'lamia-logo-net'].flatMap(c => [160, 600].map(n => `/images/marque/${c}-${n}.webp`)),
  // Ces affiches contiennent aussi le logo facial retiré.
  ...[600, 1024].map(n => `/images/lamia/boudoir-speed-dating-${n}.webp`),
  ...[560, 1149].map(n => `/images/lamia/affiche-boudoir-venise-${n}.webp`),
];

const remplacements = new Map([
  ...portraits.map(src => [src, PORTRAIT_LAMIA]),
  ...logos.map(src => [src, LOGO_TAYRI]),
  ['/images/marque/lamia-logo-original.png', '/images/marque/tayri-icone-512.png'],
  ...[180, 192, 512].flatMap(n => [
    [`/images/marque/maison-icone-${n}.png`, `/images/marque/tayri-icone-${n}.png`],
    [`/images/marque/confidences-icone-${n}.png`, `/images/marque/tayri-icone-${n}.png`],
  ]),
  ['/images/marque/maison-icone-maskable-512.png', '/images/marque/tayri-icone-maskable-512.png'],
  ...['lfb', 'live', 'boutique', 'article', 'actu'].map(n => [`/images/marque/notif-${n}.png`, '/images/marque/tayri-icone-192.png']),
  ['/images/marque/badge-lfb.png', '/images/marque/tayri-icone-192.png'],
]);

export const VISUELS_LAMIA_RETIRES = Object.freeze([...remplacements.keys()]);

const echapperRegExp = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Le document peut être du HTML, du CSS, du JS ou du JSON. Garder sa syntaxe,
// son origine absolue, ses paramètres et ses fragments, plutôt que réécrire
// les balises ou décoder l'ensemble du document.
const representations = [
  s => s,
  s => s.replaceAll('/', '\\/'),
  s => s.replaceAll('/', '\\u002f'),
  s => encodeURIComponent(s),
  s => encodeURIComponent(encodeURIComponent(s)),
].map(encoder => {
  const valeurs = new Map([...remplacements].map(([src, dst]) => [encoder(src).toLowerCase(), encoder(dst)]));
  const regex = new RegExp(`(?:${[...valeurs.keys()].map(echapperRegExp).join('|')})(?![a-z0-9_.-]|%(?:2e|2d|5f|25(?:2e|2d|5f)))`, 'gi');
  return { valeurs, regex };
});

export function remplacerVisuelsLamiaRetires(texte) {
  if (typeof texte !== 'string') return texte;
  return representations.reduce((resultat, { valeurs, regex }) => resultat.replace(regex, src => valeurs.get(src.toLowerCase())), texte);
}

export function estVisuelLamiaRetire(uri) {
  if (typeof uri !== 'string') return false;
  let valeur = uri.trim().replace(/\\u002f/gi, '/').replace(/\\\//g, '/');
  for (let i = 0; i < 3; i++) {
    try { const decoded = decodeURIComponent(valeur); if (decoded === valeur) break; valeur = decoded; }
    catch { break; }
  }
  try { return remplacements.has(new URL(valeur, 'https://lamia-femme-berbere.com').pathname.toLowerCase()); }
  catch { return false; }
}
