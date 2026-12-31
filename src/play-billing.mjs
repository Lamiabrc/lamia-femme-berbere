// Paiement Google Play dans l'appli Android TAYRI (30 déc. 2026).
// Ne s'affiche que dans l'appli Play, quand Google répond avec les abonnements créés dans la console :
// tant qu'ils n'existent pas, rien n'apparaît (l'appli reste sans offre, conforme aux règles de Google).
const MAGASIN = 'https://play.google.com/billing';
const SKUS = ['passion', 'prestige'];
const NOMS = { passion: '★ Passion', prestige: '★★ Prestige' };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let produits = null;
export async function offresPlay() {
  if (produits) return produits;
  produits = (async () => {
    if (typeof window === 'undefined' || !window.LFB_PLAY || !('getDigitalGoodsService' in window)) return [];
    try {
      const st = await fetch('/api/preorder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'abonnement_play_statut' }) }).then((r) => r.json()).catch(() => null);
      if (!st?.actif) return [];
      const service = await window.getDigitalGoodsService(MAGASIN);
      if (!service) return [];
      const details = await service.getDetails(SKUS);
      return (details || []).filter((d) => SKUS.includes(d.itemId)).map((d) => ({ sku: d.itemId, prix: d.price ? new Intl.NumberFormat('fr-FR', { style: 'currency', currency: d.price.currency }).format(Number(d.price.value)) : '' }));
    } catch { return []; }
  })();
  return produits;
}

export function offresPlayHtml(liste, formuleActuelle = 'decouverte') {
  const rang = { decouverte: 0, passion: 1, prestige: 2 }[formuleActuelle] ?? 0;
  const utiles = liste.filter((o) => ({ passion: 1, prestige: 2 }[o.sku] > rang));
  if (!utiles.length) return '';
  return `<p class="play-offres">${utiles.map((o) => `<button type="button" class="btn btn-privilege" data-play-sku="${esc(o.sku)}">${NOMS[o.sku]}${o.prix ? ` · ${esc(o.prix)} par mois` : ''}</button>`).join(' ')}</p><p class="aide play-offres-aide" data-play-statut role="status">Paiement sécurisé par Google Play. Sans engagement : tu résilies quand tu veux dans Google Play.</p>`;
}

// Achat : Google ouvre sa fenêtre de paiement, puis le serveur vérifie l'achat avant d'activer la formule.
export function brancherPlay(jeton, apres = () => location.reload()) {
  if (typeof document === 'undefined' || document.__playBranche) return;
  document.__playBranche = true;
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-play-sku]'); if (!b) return;
    const st = b.closest('.play-offres')?.nextElementSibling;
    b.disabled = true;
    try {
      const demande = new PaymentRequest([{ supportedMethods: MAGASIN, data: { sku: b.dataset.playSku } }], { total: { label: 'Total', amount: { currency: 'EUR', value: '0' } } });
      const reponse = await demande.show();
      const token = reponse.details?.purchaseToken || reponse.details?.token;
      const r = await fetch('/api/preorder', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await jeton()}` }, body: JSON.stringify({ action: 'abonnement_play', sku: b.dataset.playSku, token }) });
      await reponse.complete(r.ok ? 'success' : 'fail');
      if (r.ok) { if (st) st.textContent = 'Merci ! Ta formule est active.'; apres(); return; }
      if (st) st.textContent = 'Ton paiement est enregistré chez Google, mais sa vérification n’a pas abouti. Rouvre l’appli dans un instant.';
    } catch (err) {
      if (st && err?.name !== 'AbortError') st.textContent = 'Le paiement n’a pas abouti. Rien n’a été prélevé.';
    }
    b.disabled = false;
  });
}

// À l'ouverture de l'appli : un achat payé mais pas encore enregistré (réseau coupé…) est renvoyé au serveur.
export async function restaurerAchatsPlay(jeton) {
  if (typeof window === 'undefined' || !window.LFB_PLAY || !('getDigitalGoodsService' in window)) return;
  try {
    const service = await window.getDigitalGoodsService(MAGASIN);
    const achats = service ? await service.listPurchases() : [];
    for (const a of achats || []) {
      if (!SKUS.includes(a.itemId) || !a.purchaseToken) continue;
      await fetch('/api/preorder', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await jeton()}` }, body: JSON.stringify({ action: 'abonnement_play', sku: a.itemId, token: a.purchaseToken }) }).catch(() => {});
    }
  } catch { /* Google Play indisponible : rien à faire */ }
}
