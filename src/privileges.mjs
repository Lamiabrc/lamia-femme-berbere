// Privilèges des formules (Lamia, 30 déc. 2026) : chaque membre voit, en doré, ce que sa formule lui offre
// et ce qu'il rate avec la formule au-dessus. ★ = Passion, ★★ = Prestige.
// Jamais dans l'appli Play (pas d'offre payante dans l'appli). Depuis l'Algérie, pas de lien de paiement.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const PRIVILEGES = [
  { niveau: 'passion', titre: 'Voir qui t’a choisi·e', detail: 'Les profils qui t’ont envoyé un cœur passent en tête de ta pile.' },
  { niveau: 'passion', titre: '3 discussions à la fois', detail: 'Au lieu d’une seule rencontre à la fois.' },
  { niveau: 'passion', titre: 'Échanger téléphone ou réseaux', detail: 'Avec votre accord à tous les deux, même si ton match n’est pas abonné·e.' },
  { niveau: 'passion', titre: 'Les photos de tes matchs', detail: 'Dès que vous vous choisissez, avec leur accord.' },
  { niveau: 'passion', titre: '3 cœurs avec ton mot par mois', detail: 'Ton cœur animé arrive en tête, avec ta phrase.' },
  { niveau: 'passion', titre: 'Revenir sur 10 profils', detail: 'Tu as passé trop vite ? Reviens en arrière.' },
  { niveau: 'passion', titre: 'Aide de Lamia acceptée d’office', detail: 'Ta demande d’accompagnement est acceptée automatiquement.' },
  { niveau: 'prestige', titre: 'Appel vidéo avec tes matchs', detail: 'Voyez-vous sans donner ton numéro. Ton match te rejoint même sans abonnement.' },
  { niveau: 'prestige', titre: 'Profil en vitrine tout le mois', detail: 'En tête de Découvrir et prioritaire dans le matching.' },
  { niveau: 'prestige', titre: 'Tes cœurs arrivent en premier', detail: 'Chez les personnes que tu choisis.' },
  { niveau: 'prestige', titre: 'Mode discret', detail: 'Ton profil n’est visible que par les personnes que tu choisis.' },
  { niveau: 'prestige', titre: '6 discussions à la fois', detail: 'Et 10 cœurs avec ton mot chaque mois.' },
  { niveau: 'prestige', titre: 'Retour sans limite', detail: 'Reviens sur tous les profils passés.' },
];
const RANG = { decouverte: 0, coeur: 0, passion: 1, prestige: 2 };
const ETOILES = { passion: '★', prestige: '★★' };
const NOMS = { passion: 'Passion', prestige: 'Prestige' };

// Liste complète (Mon espace) : inclus en doré plein, à débloquer en doré cerclé.
export function vitrinePrivileges(formule = 'decouverte', { play = false, algerie = false } = {}) {
  if (play) return '';
  const rang = RANG[formule] ?? 0;
  const ligne = (p) => {
    const ok = rang >= RANG[p.niveau];
    const lien = !ok && !algerie ? ` href="/abonnement/?formule=${p.niveau}"` : '';
    const tag = ok ? 'span' : lien ? 'a' : 'span';
    return `<li><${tag} class="privilege-ligne ${ok ? 'is-inclus' : 'is-a-debloquer'}"${lien}><b class="privilege-etoiles" aria-hidden="true">${ok ? '✓' : ETOILES[p.niveau]}</b><span><strong>${esc(p.titre)}</strong><small>${esc(p.detail)}</small></span><em>${ok ? 'Inclus' : esc(NOMS[p.niveau])}</em></${tag}></li>`;
  };
  const rates = PRIVILEGES.filter((p) => rang < RANG[p.niveau]).length;
  return `<section class="privileges" aria-label="Privilèges des formules"><h3>★ ${rang ? 'Tes privilèges' : 'Les privilèges des formules'}</h3>${rates ? `<p class="privileges-rates">Tu rates <strong>${rates} privilège${rates > 1 ? 's' : ''}</strong> avec ta formule actuelle.</p>` : '<p class="privileges-rates">Tu as tous les privilèges. Merci de ta confiance.</p>'}<ul>${PRIVILEGES.map(ligne).join('')}</ul></section>`;
}

// Bandeau court (Découvrir) : les privilèges à débloquer, en pastilles dorées.
export function bandeauPrivileges(formule = 'decouverte', { play = false, algerie = false } = {}) {
  if (play) return '';
  const rang = RANG[formule] ?? 0;
  const manquants = PRIVILEGES.filter((p) => rang < RANG[p.niveau]).slice(0, 4);
  if (!manquants.length) return '';
  const lien = (p) => (algerie ? '' : ` href="/abonnement/?formule=${p.niveau}"`);
  return `<div class="privileges-bandeau" aria-label="Privilèges à débloquer">${manquants.map((p) => `<${algerie ? 'span' : 'a'} class="privilege-pastille"${lien(p)}><b aria-hidden="true">${ETOILES[p.niveau]}</b> ${esc(p.titre)}</${algerie ? 'span' : 'a'}>`).join('')}</div>`;
}

// Bouton doré de l'essai et sa fenêtre (conditions claires avant le paiement).
export const boutonEssai = (texte = 'Essayer Passion 7 jours offerts') => `<button type="button" class="btn btn-privilege" data-essai-passion>${esc(texte)}</button>`;
export function brancherEssai(jeton) {
  if (typeof document === 'undefined' || document.__essaiBranche) return;
  document.__essaiBranche = true;
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-essai-passion]')) return;
    const d = document.createElement('dialog'); d.className = 'avis-contact essai-passion';
    d.innerHTML = `<h2>★ 7 jours de Passion offerts</h2><ul><li>Vois qui t’a choisi·e</li><li>3 discussions à la fois</li><li>Échange de téléphone ou réseaux avec tes matchs</li><li>Les photos de tes matchs, avec leur accord</li></ul><p><strong>0 € aujourd’hui.</strong> Ensuite 9 € par mois, sans engagement. Tu peux résilier à tout moment avant la fin des 7 jours depuis Mon espace : rien ne sera prélevé. On te prévient 3 jours avant.</p><label class="cl-case"><input type="checkbox" data-essai-cgv> J’accepte les <a href="/cgv/" target="_blank" rel="noopener">conditions de vente</a></label><p class="form-status" role="status" data-essai-statut></p><p class="bal-actions"><button type="button" class="btn btn-privilege" data-essai-go>Commencer mon essai gratuit</button><button type="button" class="btn btn-line" data-essai-fermer>Plus tard</button></p>`;
    document.body.append(d);
    d.addEventListener('close', () => d.remove());
    d.addEventListener('click', async (ev) => {
      if (ev.target.closest('[data-essai-fermer]')) return d.close();
      const go = ev.target.closest('[data-essai-go]'); if (!go) return;
      const st = d.querySelector('[data-essai-statut]');
      if (!d.querySelector('[data-essai-cgv]').checked) { st.textContent = 'Coche les conditions de vente pour continuer.'; return; }
      go.disabled = true; st.textContent = 'Ouverture du paiement sécurisé…';
      try {
        const r = await fetch('/api/preorder', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await jeton()}` }, body: JSON.stringify({ action: 'abonnement_payer', essai: true, cgv_accepted: true }) });
        const j = await r.json().catch(() => ({}));
        if (r.ok && j.url) { location.href = j.url; return; }
        st.textContent = j.error === 'essai_deja_utilise' ? 'Tu as déjà profité d’un essai ou d’un abonnement : retrouve les formules sur la page Abonnement.' : j.error === 'login_required' ? 'Reconnecte-toi pour commencer ton essai.' : 'Le paiement n’a pas pu s’ouvrir. Réessaie dans un instant.';
      } catch { st.textContent = 'Le paiement n’a pas pu s’ouvrir. Réessaie dans un instant.'; }
      go.disabled = false;
    });
    try { d.showModal(); } catch { d.setAttribute('open', ''); }
  });
}
