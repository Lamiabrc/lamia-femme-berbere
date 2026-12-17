const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const DATE = (v) => v && Number.isFinite(Date.parse(v)) ? new Date(v).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const ETATS = { invitation: 'Partenaire attendu', en_couple: 'En couple', fiances: 'Fiancés' };
const JALONS = { demande: 'Date de demande renseignée', familles: 'Présentation des familles', fiancailles: 'Fiançailles prévues', henne: 'Henné prévu', tenues: 'Tenues', civil: 'Mariage civil prévu', mariage: 'Date de mariage renseignée', voyage: 'Voyage de noces prévu' };
const ALERTES = { partenaire_attendu: 'Le ou la partenaire n’a pas encore rejoint l’espace.', sans_activite_7j: 'Aucun nouvel ajout partagé ces 7 derniers jours.' };

export function rendreCouples(couples) {
  if (!couples.length) return '<p class="tdb-carte">Aucun espace de couple sur cette page.</p>';
  return couples.map((c) => `<article class="tdb-carte tdb-couple">
    <header><h2>${c.membres.map((m) => esc(m.prenom)).join(' et ') || 'Espace de couple'}</h2><span class="tdb-couple-etat">${esc(ETATS[c.statut] || 'Espace de couple')}</span></header>
    <ul class="tdb-couple-membres">${c.membres.map((m) => `<li><strong>${esc(m.prenom)}</strong>${m.test ? ' · compte de test' : ''}${m.refs.length ? ` · ${m.refs.map((r) => `<button type="button" class="link-button" data-voir-ref="${esc(r)}">Profil n° ${esc(r)}</button>`).join(' · ')}` : ' · sans profil de rencontre'}</li>`).join('')}</ul>
    <dl class="tdb-couple-chiffres">
      <div><dt>Espace créé</dt><dd>${DATE(c.cree_le)}</dd></div>
      <div><dt>Dernier ajout partagé sur 30 jours</dt><dd>${c.derniere_activite_le ? DATE(c.derniere_activite_le) : 'Aucun sur cette période'}</dd></div>
      <div><dt>Nouveaux gestes partagés ces 7 jours</dt><dd>${esc(c.activites_7j)}</dd></div>
      <div><dt>Moments prévus</dt><dd>${esc(c.planning.a_venir)}${c.planning.prochaine_le ? ` · prochain le ${DATE(c.planning.prochaine_le)}` : ''}</dd></div>
      <div><dt>Moments réalisés ces 7 jours</dt><dd>${esc(c.planning.faites_7j)}</dd></div>
      <div><dt>Préparatifs cochés</dt><dd>${esc(c.preparation_faites)}</dd></div>
    </dl>
    ${Object.keys(c.jalons).length ? `<ul class="tdb-couple-jalons">${Object.entries(c.jalons).filter(([k]) => Object.hasOwn(JALONS, k)).map(([k, d]) => `<li>${esc(JALONS[k])} : <strong>${DATE(d)}</strong></li>`).join('')}</ul>` : ''}
    ${c.demande_en_cours ? '<p class="aide">Demande en mariage en cours de réponse.</p>' : ''}
    ${c.alertes.length ? `<ul class="tdb-couple-alertes">${c.alertes.filter((k) => Object.hasOwn(ALERTES, k)).map((k) => `<li>${esc(ALERTES[k])}</li>`).join('')}</ul>` : ''}
  </article>`).join('');
}

export function monterCouplesAdmin({ appel, racine = document }) {
  const panel = racine.querySelector('[data-panel="couples"]');
  if (!panel) return { charger() {}, effacer() {} };
  const $ = (s) => panel.querySelector(s);
  const liste = $('[data-couples-liste]'), statut = $('[data-couples-statut]');
  let page = 0, suite = false, chargement = false, generation = 0;
  const boutons = () => {
    $('[data-couples-actualiser]').disabled = chargement;
    $('[data-couples-precedents]').disabled = chargement || page === 0;
    $('[data-couples-suivants]').disabled = chargement || !suite;
  };
  async function charger(cible = page) {
    if (chargement) return;
    const g = ++generation;
    chargement = true; boutons(); panel.setAttribute('aria-busy', 'true');
    statut.classList.remove('is-error'); statut.textContent = 'Actualisation des espaces de couple…';
    try {
      const d = await appel({ action: 'lamia_couples', page: cible, taille: 24 });
      if (g !== generation) return;
      if (!d.ok || d.version !== 1 || !Array.isArray(d.couples)) throw new Error('couples_indisponibles');
      page = d.page; suite = Boolean(d.suite);
      liste.innerHTML = rendreCouples(d.couples);
      const duos = d.couples.filter((c) => c.membres.length >= 2).length;
      $('[data-couples-resume]').textContent = `${d.couples.length} espace(s) sur cette page · ${duos} à deux · ${d.couples.length - duos} en attente du partenaire`;
      $('[data-couples-page]').textContent = `Page ${page + 1}`;
      statut.textContent = `Relevé actualisé le ${DATE(d.genere_le)} à ${new Date(d.genere_le).toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' })}.`;
    } catch (e) {
      if (g !== generation) return;
      const acces = ['forbidden', 'login_required'].includes(e.code);
      if (acces) { liste.innerHTML = ''; $('[data-couples-resume]').textContent = ''; }
      statut.classList.add('is-error');
      statut.textContent = acces ? 'Connecte-toi avec ton compte administratrice pour voir le suivi des couples.' : 'Le suivi des couples n’a pas pu être actualisé. Réessaie avec le bouton Actualiser.';
    } finally {
      if (g === generation) { chargement = false; panel.setAttribute('aria-busy', 'false'); boutons(); }
    }
  }
  panel.addEventListener('click', (e) => {
    if (e.target.closest('[data-couples-actualiser]')) void charger();
    if (e.target.closest('[data-couples-precedents]') && page > 0) void charger(page - 1);
    if (e.target.closest('[data-couples-suivants]') && suite) void charger(page + 1);
  });
  // Le relevé n'est gardé qu'en mémoire dans la session administratrice.
  const intervalle = setInterval(() => { if (!panel.hidden && !racine.hidden) void charger(); }, 60000);
  intervalle.unref?.();
  return {
    charger,
    effacer() { generation += 1; chargement = false; page = 0; suite = false; liste.innerHTML = ''; statut.textContent = ''; $('[data-couples-resume]').textContent = ''; $('[data-couples-page]').textContent = ''; panel.setAttribute('aria-busy', 'false'); boutons(); },
  };
}
