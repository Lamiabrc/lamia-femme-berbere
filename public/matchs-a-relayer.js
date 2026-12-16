const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function lienReseauRelais(value) {
  try {
    const url = new URL(value);
    const domaines = ['tiktok.com', 'instagram.com', 'facebook.com'];
    return url.protocol === 'https:' && !url.username && !url.password && domaines.some((d) => url.hostname === d || url.hostname.endsWith('.' + d)) ? url.href : '';
  } catch { return ''; }
}

export function carteMatchARelayer(d) {
  const lien = lienReseauRelais(d.cible?.lien);
  const jour = (v) => v && Number.isFinite(new Date(v).getTime()) ? new Date(v).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'medium', timeStyle: 'short' }) : '';
  return `<article class="tdb-carte match-relai" data-match-relai="${esc(d.id)}">
    <h2>Le profil n° ${esc(d.demandeur?.ref)} s’intéresse à la fiche n° ${esc(d.cible?.ref)}</h2>
    <p class="aide">Demande du ${esc(jour(d.created_at))} · La fiche du live n’a pas encore de compte sur le site.</p>
    <h3>La personne intéressée</h3>
    <p class="match-relai-description">${esc(d.demandeur?.description || 'La présentation n’est pas disponible.')}</p>
    <p class="actions"><button type="button" class="btn btn-line" data-voir-ref="${esc(d.demandeur?.ref)}">Voir le profil n° ${esc(d.demandeur?.ref)}</button><button type="button" class="btn btn-line" data-voir-ref="${esc(d.cible?.ref)}">Voir la fiche n° ${esc(d.cible?.ref)}</button></p>
    <label>Message à transmettre à la fiche n° ${esc(d.cible?.ref)}<textarea rows="7" data-match-relai-message>${esc(d.message)}</textarea></label>
    <div class="actions match-relai-actions">
      <button type="button" class="btn btn-ink" data-match-relai-copier>Copier le message</button>
      ${lien ? `<a class="btn btn-line" href="${esc(lien)}" target="_blank" rel="noopener noreferrer">Ouvrir son ${esc(d.cible?.reseau || 'réseau')}</a>` : '<span class="aide">Son TikTok manque : ouvre sa fiche pour ajouter son réseau.</span>'}
      <button type="button" class="btn btn-line" data-match-relai-transmis>${d.transmis_at ? 'Remettre à transmettre' : 'J’ai transmis'}</button>
    </div>
    <p class="aide" data-match-relai-statut role="status">${d.transmis_at ? `Transmission notée le ${esc(jour(d.transmis_at))}.` : 'Copie le message, ouvre son réseau, puis colle et envoie le texte.'}</p>
  </article>`;
}

export function monterMatchsARelayer({ appel, racine = document }) {
  const liste = racine.querySelector('[data-matchs-relayer-liste]');
  const statut = racine.querySelector('[data-matchs-relayer-statut]');
  const tout = racine.querySelector('[data-matchs-relayer-tout]');
  const documentRacine = racine.ownerDocument || racine;
  const pagination = liste ? documentRacine.createElement('nav') : null;
  if (pagination) {
    pagination.className = 'match-relai-pagination actions';
    pagination.setAttribute('aria-label', 'Pages des demandes à transmettre');
    liste.after(pagination);
  }
  let demandes = [], empreinte = '', numero = 0, enChargement = false;
  let offset = 0, totalFiltres = 0;
  const limite = 20;
  const afficher = () => {
    if (!liste) return;
    const visibles = demandes.filter((d) => tout?.checked || !d.transmis_at);
    liste.innerHTML = visibles.map(carteMatchARelayer).join('') || '<p class="tdb-carte">Aucune demande à transmettre pour le moment.</p>';
    pagination.innerHTML = totalFiltres > limite ? `<button type="button" class="btn btn-line" data-match-relai-page="precedente" ${offset === 0 ? 'disabled' : ''}>Précédentes</button><span>Demandes ${offset + 1} à ${Math.min(offset + limite, totalFiltres)} sur ${totalFiltres}</span><button type="button" class="btn btn-line" data-match-relai-page="suivante" ${offset + limite >= totalFiltres ? 'disabled' : ''}>Suivantes</button>` : '';
  };
  async function charger({ forcer = false, pageOffset = offset } = {}) {
    if (!liste || (enChargement && !forcer)) return;
    const n = ++numero; enChargement = true;
    if (statut && (!empreinte || forcer)) statut.textContent = 'Chargement des demandes…';
    try {
      const d = await appel({ action: 'annonce_matchs_a_relayer', offset: pageOffset, limite, inclure_transmis: Boolean(tout?.checked) });
      if (n !== numero) return;
      const lignes = Array.isArray(d.demandes) ? d.demandes : [];
      const aFaire = d.total_a_transmettre ?? lignes.filter((x) => !x.transmis_at).length;
      offset = Number.isSafeInteger(d.offset) ? d.offset : offset;
      totalFiltres = d.total_filtres ?? lignes.length;
      racine.querySelectorAll('[data-matchs-relayer-nombre]').forEach((el) => { el.textContent = String(aFaire); el.hidden = !aFaire; });
      racine.querySelectorAll('[data-matchs-relayer-raccourci]').forEach((el) => { el.hidden = !aFaire; });
      const version = JSON.stringify({ lignes, offset, totalFiltres });
      if (forcer || version !== empreinte) {
        if (!forcer && liste.contains(racine.activeElement) && racine.activeElement?.matches('textarea')) {
          if (statut) statut.textContent = 'La liste a changé. Actualise quand ton message est prêt.';
          return;
        }
        demandes = lignes; empreinte = version; afficher();
      }
      if (statut) statut.textContent = `${aFaire} demande${aFaire > 1 ? 's' : ''} à transmettre${d.total > aFaire ? ` · ${d.total - aFaire} déjà transmise${d.total - aFaire > 1 ? 's' : ''}` : ''}.`;
    } catch {
      if (n === numero && statut) statut.textContent = 'Les demandes ne se chargent pas. Réessaie avec Actualiser.';
    } finally { if (n === numero) enChargement = false; }
  }
  racine.querySelector('[data-matchs-relayer-actualiser]')?.addEventListener('click', () => void charger({ forcer: true }));
  tout?.addEventListener('change', () => { void charger({ forcer: true, pageOffset: 0 }); });
  racine.addEventListener('click', async (e) => {
    const page = e.target.closest('[data-match-relai-page]');
    if (page && !page.disabled && !enChargement) {
      const pageOffset = page.dataset.matchRelaiPage === 'suivante' ? offset + limite : Math.max(0, offset - limite);
      await charger({ forcer: true, pageOffset });
      liste.scrollIntoView({ block: 'start' });
      return;
    }
    const copier = e.target.closest('[data-match-relai-copier]');
    const transmis = e.target.closest('[data-match-relai-transmis]');
    const bouton = copier || transmis;
    if (!bouton || bouton.disabled) return;
    const carte = bouton.closest('[data-match-relai]');
    if (!carte) return;
    const st = carte.querySelector('[data-match-relai-statut]');
    const texte = carte.querySelector('[data-match-relai-message]');
    bouton.disabled = true;
    try {
      if (copier) {
        let ok = false;
        try { await navigator.clipboard.writeText(texte.value); ok = true; } catch {
          texte.focus(); texte.select();
          try { ok = racine.execCommand('copy'); } catch { /* sélection manuelle disponible */ }
        }
        st.textContent = ok ? 'Message copié. Ouvre son réseau, colle le texte puis envoie-le.' : 'Le texte est sélectionné : copie-le manuellement, puis colle-le dans son réseau.';
      } else {
        const demande = demandes.find((d) => d.id === carte.dataset.matchRelai);
        if (!demande) throw new Error('demande_absente');
        const note = await appel({ action: 'annonce_match_a_relayer_note', id: demande.id, transmis: !demande.transmis_at });
        demande.transmis_at = note.transmis_at || null;
        empreinte = ''; afficher();
        await charger({ forcer: true });
      }
    } catch { st.textContent = 'Ce n’est pas enregistré. Actualise la liste puis réessaie.'; }
    finally { bouton.disabled = false; }
  });
  return { charger, effacer() { numero++; enChargement = false; demandes = []; empreinte = ''; offset = 0; totalFiltres = 0; if (liste) liste.innerHTML = ''; if (pagination) pagination.innerHTML = ''; } };
}
