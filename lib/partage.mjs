// Source unique des aperçus : pré-rendu et réponse serveur, sans données de membre.
export const SITE_URL = 'https://lamia-femme-berbere.com';
export const SITE_NAME = 'TAYRI';
export const IMAGE_VERSION = '4';
export const ACTIONS = {
  accueil: {
    title: 'TAYRI · Rencontres sérieuses et accompagnement',
    description: 'TAYRI : des rencontres sérieuses à ton rythme, des échanges privés et un accompagnement humain. Un espace à deux accompagne aussi la vie de couple.',
    text: 'TAYRI, trouve ton âme sœur kabyle', image: 'accueil',
  },
  annonce: {
    title: 'Annonce de mariage kabyle sur TAYRI',
    description: "Annonce anonyme examinée par Lamia. Découvre le profil et réponds en toute discrétion sur l'application TAYRI.",
    text: 'Annonce de mariage kabyle', image: 'annonce',
  },
  live: {
    title: 'Live TAYRI d Zwadj, amour et mariage kabyle',
    description: 'Annonces anonymes, débats couple et mariage sans filtre, généralement le soir sur toutes les plateformes avec Lamia Femme Berbère.',
    text: 'LIVE TAYRI d Zwadj, généralement le soir', image: 'live',
  },
  inscription: {
    title: 'Inscription TAYRI, rencontre kabyle sérieuse',
    description: 'Crée ton profil, examiné par Lamia avant publication, et rencontre des Kabyles et Berbères sérieux, en vue du mariage, en France, en Algérie et dans la diaspora.',
    text: 'Rejoins TAYRI, profils examinés par Lamia', image: 'inscription',
  },
  agence: {
    title: 'Agence matrimoniale kabyle, accompagnement par Lamia',
    description: "Lamia cherche pour toi, examine chaque profil et t'accompagne jusqu'aux familles. Rendez-vous découverte offert.",
    text: "L'agence matrimoniale de Lamia", image: 'agence',
  },
  boutique: {
    title: 'Boutique Lamia Femme Berbère, bijoux kabyles et livres',
    description: 'Bijoux kabyles, livres et trouvailles choisies par Lamia Femme Berbère.',
    text: 'La boutique de Lamia, bijoux kabyles et livres', image: 'boutique',
  },
  couple: {
    title: 'Espace de couple TAYRI, météo du cœur et mots doux',
    description: "Jeux d'amour à distance, mots doux et le parcours jusqu'au mariage, pour les amoureux kabyles et berbères.",
    text: 'Notre espace de couple TAYRI', image: 'couple',
  },
  demande: {
    title: 'Et si on se mariait ? La demande sur TAYRI',
    description: 'Prépare ta demande en mariage kabyle et partage ce moment avec la personne que tu aimes, en toute discrétion.',
    text: 'Et si on se mariait ?', image: 'demande',
  },
  histoire: {
    title: 'Lamia Femme Berbère, créatrice de TAYRI',
    description: 'Découvre le parcours de Lamia Femme Berbère, fondatrice de TAYRI, et son travail autour des rencontres et de l’accompagnement humain.',
    text: 'Lamia Femme Berbère, une mémoire, une transmission', image: 'histoire',
  },
  '404': {
    title: 'Page introuvable, TAYRI',
    description: "Cette page n'existe pas, mais ton âme sœur kabyle, elle, t'attend peut-être sur TAYRI.",
    text: "Cette page s'est perdue en Kabylie", image: '404',
  },
};

const ROUTES = {
  '/': 'accueil', '/salon/': 'live', '/rencontres/': 'inscription',
  '/agence-matrimoniale/': 'agence', '/boutique/': 'boutique',
  '/espace-couple/': 'couple', '/notre-couple/': 'couple',
  '/lamia-brechet/': 'histoire', '/404.html': '404',
};
const ANNOUNCEMENT_PATHS = ['/rencontres/', '/rencontres/swipe/'];
export const SHARE_TEMPLATES = [...ANNOUNCEMENT_PATHS, '/notre-couple/'];
const LANG = /^\/(en|ar|kab)(?=\/)/;
const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

export function actionForPath(path, query = new URLSearchParams()) {
  const fr = path.replace(LANG, '') || '/';
  if (ANNOUNCEMENT_PATHS.includes(fr) && /^[1-9]\d{0,9}$/.test(query.get('profil') || '')) return 'annonce';
  if (fr === '/notre-couple/' && query.get('onglet') === 'mariage') return 'demande';
  return ROUTES[fr] || null;
}

export function shareMetadata({ path, search = '', title = SITE_NAME, description = '', availableImages } = {}) {
  // Ne jamais répercuter nom, email, message, photo, token ou code d'invitation.
  if (typeof path !== 'string' || !/^\/(?!\/)[^?#]*$/.test(path)) path = '/404.html';
  const query = new URLSearchParams(search);
  const action = actionForPath(path, query);
  const locale = ({ en: 'en_GB', ar: 'ar_DZ', kab: 'fr_FR' })[path.match(LANG)?.[1]] || 'fr_FR';
  const preset = action ? ACTIONS[action] : null;
  const fr = path.replace(LANG, '') || '/';
  let canonical = SITE_URL + path;
  if (action === 'annonce') canonical += `?profil=${query.get('profil')}`;
  if (action === 'demande') canonical += '?onglet=mariage';
  const image = preset?.image || (fr.startsWith('/produit/') ? 'boutique' : 'tayri');
  const slug = fr.match(/^\/produit\/([a-z0-9-]+)\/$/)?.[1];
  const productImage = slug && `product-${slug}`;
  const selected = productImage && availableImages?.has(productImage) ? productImage
    : availableImages && !availableImages.has(image) ? 'tayri' : image;
  return {
    action, title: !path.match(LANG) && preset ? preset.title : title,
    description: !path.match(LANG) && preset ? preset.description : description,
    canonical, locale, image: `${SITE_URL}/og/${selected}.jpg?v=${IMAGE_VERSION}`,
    alt: preset?.text || SITE_NAME,
  };
}

export function metadataHtml(meta) {
  const tag = (kind, key, value) => `<meta ${kind}="${key}" content="${escape(value)}">`;
  return [
    `<title>${escape(meta.title)}</title>`,
    tag('name', 'description', meta.description),
    `<link rel="canonical" href="${escape(meta.canonical)}">`,
    tag('property', 'og:title', meta.title), tag('property', 'og:description', meta.description),
    tag('property', 'og:image', meta.image), tag('property', 'og:image:secure_url', meta.image),
    tag('property', 'og:image:type', 'image/jpeg'),
    tag('property', 'og:image:width', '1200'), tag('property', 'og:image:height', '630'),
    tag('property', 'og:image:alt', meta.alt), tag('property', 'og:url', meta.canonical),
    tag('property', 'og:type', 'website'), tag('property', 'og:site_name', SITE_NAME),
    tag('property', 'og:locale', meta.locale), tag('name', 'twitter:card', 'summary_large_image'),
    tag('name', 'twitter:title', meta.title), tag('name', 'twitter:description', meta.description),
    tag('name', 'twitter:image', meta.image), tag('name', 'twitter:image:alt', meta.alt),
  ].join('\n');
}

export function applyShareMetadata(html, options) {
  // Ne transforme que le head : aucun changement de mise en page, texte visible ou script.
  return html.replace(/<head\b[^>]*>([\s\S]*?)<\/head>/i, (head, inside) => {
    const title = decode(inside.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || SITE_NAME);
    const description = decode(inside.match(/<meta\s+name="description"\s+content="([^"]*)"/i)?.[1] || '');
    const meta = shareMetadata({ title, description, ...options });
    const cleaned = inside.replace(/<title\b[^>]*>[\s\S]*?<\/title>\s*/gi, '')
      .replace(/<meta\b[^>]*(?:name|property)="(?:description|og:[^"]+|twitter:[^"]+)"[^>]*>\s*/gi, '')
      .replace(/<link\b[^>]*rel="canonical"[^>]*>\s*/gi, '');
    return `<head>${cleaned}${metadataHtml(meta)}\n</head>`;
  });
}
