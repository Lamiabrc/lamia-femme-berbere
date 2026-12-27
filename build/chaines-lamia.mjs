import { CHAINES_LAMIA, LIVE_REPERE } from '../content/chaines-lamia.mjs';
const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export function liensChainesLamia({ accueil = false } = {}) {
  return `<section class="lamia-chaines${accueil ? ' lamia-chaines-accueil' : ''}" aria-labelledby="${accueil ? 'accueil-chaines-titre' : 'reseaux-titre'}"><h2 id="${accueil ? 'accueil-chaines-titre' : 'reseaux-titre'}">${accueil ? 'Les lives TAYRI' : 'Retrouve-moi en live'}</h2><p>${LIVE_REPERE} Choisis ta plateforme.</p><nav class="lamia-chaines-liens" aria-label="Les chaînes de Lamia">${CHAINES_LAMIA.map(c=>`<a href="${esc(c.url)}" data-social="${c.id}" data-social-fallback rel="noopener" target="_blank"><strong>${esc(c.nom)}</strong><span aria-hidden="true">↗</span><span class="sr-only"> — chaîne de Lamia, nouvel onglet</span></a>`).join('')}</nav></section>`;
}
