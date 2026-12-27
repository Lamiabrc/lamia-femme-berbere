// Pictogrammes de « Notre couple » : traits sobres, sans médaillon ni dégradé.
// Les libellés accessibles restent dans les titres, boutons et champs appelants.
const COEUR = 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z';
const ALLIANCES = '<circle cx="8.5" cy="14" r="5.5"/><circle cx="15.5" cy="14" r="5.5"/><path d="m15.5 3 2 2.5-2 2.5-2-2.5Z"/>';
const CADEAU = '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13M12 8H8.5A3 3 0 1 1 12 5.5Zm0 0h3.5A3 3 0 1 0 12 5.5Z"/>';
const FEUILLE = '<path d="M4 20C3 10 8 4 20 4c0 12-6 17-16 16ZM4 20 15 9"/>';
const BULLE = '<path d="M5 3h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-6 4v-4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/>';
const SOLEIL = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>';

const PICTOGRAMMES = {
  // La météo du cœur garde cinq états distincts et leurs libellés existants.
  h1: '<path d="M6 15a4 4 0 1 1 1.2-7.8A6 6 0 0 1 19 9a3 3 0 0 1 0 6ZM7 18l-1 3m6-3-1 3m6-3-1 3"/>',
  h2: '<path d="M6 18a4 4 0 1 1 1.2-7.8A6 6 0 0 1 19 12a3 3 0 0 1 0 6Z"/>',
  h3: '<circle cx="15" cy="8" r="4"/><path d="M15 1v1m7 6h1m-2.4-5.6-.7.7M7.5 8H8M5 20a4 4 0 1 1 1.2-7.8A5 5 0 0 1 16 14a3 3 0 0 1 0 6Z"/>',
  h4: SOLEIL,
  h5: '<circle cx="12" cy="12" r="7"/><path d="M12 1v1m0 20v1M1 12h1m20 0h1M4 4l1 1m14 14 1 1M4 20l1-1M19 5l1-1"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  // Onglets et rubriques.
  nous: `<path d="${COEUR}"/>`,
  douceurs: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  jeux: '<rect x="3" y="5" width="13" height="16" rx="2"/><path d="M8 3h11a2 2 0 0 1 2 2v12"/><path d="m9.5 9 3 4-3 4-3-4Z"/>',
  planning: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 11h18M7 15h3m4 0h3m-10 3h3"/>',
  mariage: ALLIANCES,
  aide: '<path d="M8 15h7a2 2 0 0 0 0-4h-4L8 9H4v10h3l8 2 6-7a2 2 0 0 0-3-2l-3 3M4 9H2v11h2"/>',
  // Activités.
  rendez_vous: '<path d="M4 3h5l-.5 7a2 2 0 0 1-4 0ZM6.5 12v8M4 20h5M15 3h5l-.5 7a2 2 0 0 1-4 0Zm2.5 9v8M15 20h5"/>',
  balade: FEUILLE,
  repas: '<circle cx="12" cy="12" r="5"/><path d="M3 3v6a2 2 0 0 0 4 0V3M5 3v18M21 3c-3 2-3 8 0 9v9"/>',
  rituel: '<path d="M8 11h8v10H8ZM12 11V8m0-7c-4 4-4 6 0 7 4-1 4-3 0-7Z"/>',
  gratitude: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9Z"/>',
  famille: '<path d="m3 11 9-8 9 8M5 10v11h14V10M9 21v-7h6v7"/>',
  coaching: `${BULLE}<path d="M7 8h10M7 12h6"/>`,
  autre: '<path d="M12 4v16M4 12h16"/>',
  // Cadeaux.
  bijou: '<path d="M3 4c1 10 5 14 9 14s8-4 9-14m-9 14 3 3-3 3-3-3Z" transform="translate(0 -1)"/>',
  parfum: '<rect x="5" y="9" width="14" height="12" rx="2"/><path d="M9 9V5h6v4M12 2v3M5 13h14"/>',
  fleurs: '<path d="M12 21V10m0 11L6 10m6 11 6-11M8 18h8"/><circle cx="12" cy="6" r="3"/><circle cx="5" cy="8" r="3"/><circle cx="19" cy="8" r="3"/>',
  chocolat: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 9h16M4 15h16M12 3v18"/>',
  diner: '<path d="M2 19h20M4 17a8 8 0 0 1 16 0ZM12 6V3m-2 0h4"/>',
  spa: '<path d="M12 21C6 17 6 9 12 3c6 6 6 14 0 18ZM12 21C5 21 2 16 2 11c5 0 8 3 10 7m0 3c7 0 10-5 10-10-5 0-8 3-10 7"/>',
  weekend: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V3h8v4M7 7v14M17 7v14"/>',
  coffret: CADEAU,
  photo: '<path d="M8 6 10 3h4l2 3h4a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="4"/>',
  cadeau: CADEAU,
  // Question du jour, souvenirs et défi.
  question: `${BULLE}<path d="M10 8a2 2 0 1 1 3 1.7c-.7.4-1 .9-1 1.8M12 14h.01"/>`,
  bocal: '<path d="M7 3h10v4H7ZM8 7v2l-2 3v7a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-7l-2-3V7M6 13h12"/>',
  defi: '<path d="M12 21V10M12 14C6 14 3 10 3 5c6 0 9 3 9 9Zm0-4c0-5 3-8 9-8 0 5-3 8-9 8Z"/>',
  // Jeux : chaque action conserve son symbole et son nom dans le bouton.
  preferes: '<path d="M12 21V11M12 12 5 5m7 7 7-7M3 9V3h6m6 0h6v6"/>',
  verites: `${BULLE}<path d="m8 10 3 3 5-6"/>`,
  piquant: '<path d="M12 2c1 5 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 4-7 0 3 1 4 2 4 2-2 2-5 0-9Z"/>',
  coquin: `<path d="${COEUR}"/><path d="m7 12 3 3 7-7"/>`,
  quiz: '<path d="M9 18h6M9 21h6M8 16c0-2-3-3-3-7a7 7 0 0 1 14 0c0 4-3 5-3 7ZM10 7a2 2 0 1 1 3 1.7c-.7.4-1 .8-1 1.8M12 13h.01"/>',
  defis: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="m12 12 8-8M17 3h4v4"/>',
  // Parcours vers le mariage.
  demande: '<path d="M4 13h16v8H4ZM4 13l2-7h12l2 7"/><circle cx="12" cy="10" r="3"/><path d="m12 2 2 2-2 2-2-2Z"/>',
  fiancailles: ALLIANCES,
  henne: '<path d="M5 12V6a1.5 1.5 0 0 1 3 0v5-8a1.5 1.5 0 0 1 3 0v8-9a1.5 1.5 0 0 1 3 0v9-7a1.5 1.5 0 0 1 3 0v10l2-2a1.5 1.5 0 0 1 2 2l-4 6a5 5 0 0 1-4 2h-2c-4 0-6-4-6-8Z"/><path d="m12 13 2 2-2 2-2-2Z"/>',
  civil: '<path d="M5 2h10l4 4v16H5ZM15 2v5h4M8 11h8m-8 4h8m-8 4h5"/>',
  voyage: '<path d="m2 12 20-9-9 19-3-9-8-1Zm8 1 12-10"/>',
};
PICTOGRAMMES.familles = PICTOGRAMMES.famille;
PICTOGRAMMES.tenues = PICTOGRAMMES.bijou;
PICTOGRAMMES.mariage_jour = PICTOGRAMMES.mariage;

// Conservé pour les appels existants ; les pictogrammes n'ont plus de définitions
// ni de ressources communes à insérer dans le document.
export function preparerImages() {}

export function img(nom, classe = '') {
  const trait = PICTOGRAMMES[nom] || PICTOGRAMMES.cadeau;
  return `<svg class="ci ${classe}" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><g transform="translate(5 5) scale(1.58)" fill="none" stroke="#7A1F35" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${trait}</g></svg>`;
}
