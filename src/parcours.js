// Prix publics relus dans la même action serveur que le calcul du paiement.
let lecture = null, dateLecture = 0;
const euros = c => `${(c / 100).toLocaleString('fr-FR')} €`;
export async function rafraichirTarifs({ force = false } = {}) {
  if (!lecture || force || Date.now() - dateLecture > 15000) {
    dateLecture = Date.now();
    lecture = fetch('/api/preorder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'abonnement_places' }), signal: AbortSignal.timeout(10000) })
      .then(async r => { const d = await r.json(); if (!r.ok || !d.ok || !Number.isInteger(d.prix) || !Number.isInteger(d.prix_an)) throw new Error('tarif_indisponible'); return d; })
      .catch(e => { lecture = null; throw e; });
  }
  const d = await lecture;
  document.querySelectorAll('[data-parcours-prix]').forEach(p => { p.textContent = `Prestige : ${euros(d.prix)}/mois actuellement pour les nouveaux abonnés.`; });
  document.querySelectorAll('[data-parcours-regle]').forEach(p => { p.textContent = `Prestige : 22 €/mois pour les 20 premiers abonnés, puis 29 €/mois pour les nouveaux abonnés. Les premiers gardent leur tarif tant que leur abonnement reste actif.`; });
  document.querySelectorAll('[data-prestige-prix]').forEach(p => {
    const an = p.dataset.prestigePrix === 'an', em = p.querySelector('em');
    p.innerHTML = `${euros(an ? d.prix_an : d.prix)}<small> / ${an ? 'an' : 'mois'}</small>${em ? em.outerHTML : ''}`;
    p.dataset.prixCentimes = String(an ? d.prix_an : d.prix);
  });
  document.querySelectorAll('[data-prestige-places]').forEach(p => { p.hidden = false; p.textContent = '22 €/mois pour les 20 premiers abonnés, puis 29 €/mois pour les nouveaux abonnés. Les premiers gardent leur tarif tant que leur abonnement reste actif.'; });
  document.querySelectorAll('[data-prestige-jour]').forEach(p => {
    const an = p.dataset.prestigeJour === 'an';
    p.textContent = `soit ${euros(an ? Math.round(d.prix_an / 12) : Math.floor(d.prix / 30))} par ${an ? 'mois' : 'jour'}`;
  });
  document.dispatchEvent(new CustomEvent('tayri:tarifs', { detail: d }));
  return d;
}
function monter() {
  if (!document.querySelector('[data-parcours-tarifs], [data-prestige-prix]')) return;
  rafraichirTarifs().catch(() => {
    document.querySelectorAll('[data-parcours-prix]').forEach(p => { p.textContent = 'Prestige : 22 €/mois pour les 20 premiers abonnés, puis 29 €/mois. Le tarif disponible sera confirmé avant le paiement.'; });
  });
}
monter();
document.addEventListener('tayri:parcours-monte', monter);
