const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const ETATS_ACCOMPAGNEMENT = { a_voir: 'À voir', en_cours: 'En cours', propose: 'Proposition envoyée', traite: 'Traité' };
const JOUR = (v) => v && Number.isFinite(Date.parse(v)) ? new Date(v).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', year: 'numeric' }) : 'Date non renseignée';
const refValide = (v) => Number.isSafeInteger(Number(v)) && Number(v) > 0;
const erreur = (code) => Object.assign(new Error(code), { code });
const confirmer = (r) => { if (r?.ok !== true) throw erreur('temporary_failure'); return r; };
const ERREURS = {
  forbidden: 'Connecte-toi avec ton compte administratrice pour continuer.',
  login_required: 'Reconnecte-toi avec ton compte administratrice pour continuer.',
  demande_absente: 'Cette demande n’existe plus. Actualise la file.',
  demande_retiree: 'Demande retirée ou profil indisponible : actualise la file et consulte sa fiche.',
  preference_concurrente: 'La demande a changé entre-temps. Actualise la file avant de continuer.',
  pas_de_compte: 'Cette personne doit avoir un compte pour recevoir une proposition.',
  bad_request: 'Vérifie les deux numéros de profil : ils doivent être différents.',
};

export function rendreDemandeProfilsLamia(d) {
  const etat = d.accompagnement_lamia?.statut || 'a_voir';
  const profil = { publiee: 'Profil publié', a_verifier: 'Profil à vérifier', brouillon: 'Profil à compléter', retiree: 'Profil retiré' }[d.profil_statut] || 'Statut du profil à vérifier';
  return `<article class="tdb-carte profils-lamia-carte" data-lamia-demande="${esc(d.id)}">
    <header><h2>${esc(d.prenom || 'Membre')} · profil n° ${esc(d.ref)}</h2><span class="profils-lamia-etat" data-lamia-etat>${esc(ETATS_ACCOMPAGNEMENT[etat] || ETATS_ACCOMPAGNEMENT.a_voir)}</span></header>
    <p>${[d.genre === 'homme' ? 'Homme' : d.genre === 'femme' ? 'Femme' : '', d.age ? `${esc(d.age)} ans` : '', esc(d.ville), esc(d.pays)].filter(Boolean).join(' · ')}</p>
    <p class="aide">Demande du ${esc(JOUR(d.accompagnement_lamia?.demande_at))} · ${esc(profil)}${d.en_pause ? ' · Rencontres en pause' : ''}</p>
    <p><a class="btn btn-line" href="#profil-${esc(d.ref)}" data-voir-ref="${esc(d.ref)}">Voir le profil n° ${esc(d.ref)}</a></p>
    <form class="profils-lamia-suivi" data-lamia-suivi>
      <label>Suivi de la demande<select name="statut">${Object.entries(ETATS_ACCOMPAGNEMENT).map(([v, libelle]) => `<option value="${v}"${v === etat ? ' selected' : ''}${v === 'propose' ? ' disabled' : ''}>${libelle}</option>`).join('')}</select></label>
      <button type="submit" class="btn btn-line">Enregistrer le suivi</button>
    </form>
    <form class="profils-lamia-proposition" data-lamia-proposition>
      <h3>Proposer un profil à ${esc(d.prenom || 'cette personne')}</h3>
      <label>Numéro du profil à proposer<input name="cible" type="number" min="1" step="1" inputmode="numeric" required></label>
      <p><button type="button" class="link-button" data-lamia-voir-cible>Voir ce profil avant l’envoi</button></p>
      <label>Ton mot (facultatif, 300 caractères)<textarea name="message" rows="3" maxlength="300"></textarea></label>
      <p class="aide">La personne pourra accepter ou refuser dans son espace. Cette proposition n’ouvre pas de discussion.</p>
      <button type="submit" class="btn btn-ink">Envoyer la proposition</button>
    </form>
    <p class="form-status" role="status" data-lamia-carte-statut></p>
    <button type="button" class="btn btn-line" data-lamia-noter hidden>Réessayer d’enregistrer « Proposition envoyée »</button>
  </article>`;
}

// Aucun suivi anticipé : l'envoi normal doit d'abord être confirmé par le serveur.
// Une erreur de suivi est rendue séparément pour reprendre ce seul suivi, sans renvoyer.
export async function proposerProfilLamia(appel, demande, { cible, message = '' }, courant = () => true) {
  if (!refValide(demande?.ref) || !refValide(cible) || Number(cible) === Number(demande.ref)) throw erreur('bad_request');
  confirmer(await appel({ action: 'annonce_proposer', demande_id: demande.id, demande_at: demande.accompagnement_lamia?.demande_at, pour: Number(demande.ref), cible: Number(cible), message: String(message).trim().slice(0, 300) }));
  if (!courant()) throw erreur('login_required');
  try {
    const r = confirmer(await appel({ action: 'annonce_accompagnement_suivi', id: demande.id, demande_at: demande.accompagnement_lamia?.demande_at, statut: 'propose' }));
    if (r.accompagnement_lamia?.statut !== 'propose') throw erreur('temporary_failure');
    return { envoye: true, suivi: r.accompagnement_lamia };
  } catch (e) { return { envoye: true, erreurSuivi: e }; }
}

export function monterProfilsLamiaAdmin({ appel, racine = document, voirProfil = () => {} }) {
  const panel = racine.querySelector('[data-panel="profils-lamia"]');
  if (!panel) return { charger() {}, effacer() {} };
  const $ = (s) => panel.querySelector(s);
  const liste = $('[data-lamia-liste]'), statut = $('[data-lamia-statut]'), filtre = $('[data-lamia-filtre]');
  const compteur = $('[data-lamia-compteur]');
  let demandes = [], page = 0, suivante = false, occupe = false, generation = 0;
  let verrouilles = new Map();
  const pagination = () => {
    $('[data-lamia-precedents]').disabled = occupe || page === 0;
    $('[data-lamia-suivants]').disabled = occupe || !suivante;
    $('[data-lamia-actualiser]').disabled = occupe; filtre.disabled = occupe;
  };
  const verrouiller = (oui) => {
    occupe = oui; panel.setAttribute('aria-busy', String(oui));
    if (oui) { verrouilles = new Map([...panel.querySelectorAll('input, textarea, select, button')].map((e) => [e, e.disabled])); verrouilles.forEach((_v, e) => { e.disabled = true; }); }
    else {
      verrouilles.forEach((v, e) => { e.disabled = v; }); verrouilles.clear();
      panel.querySelectorAll('[data-lamia-proposition] [type="submit"]').forEach((b) => { b.disabled = b.closest('form').hasAttribute('data-lamia-envoi-confirme'); });
    }
    pagination();
  };
  const compter = () => { compteur.textContent = `${demandes.length} demande${demandes.length > 1 ? 's' : ''} sur cette page`; $('[data-lamia-page]').textContent = `Page ${page + 1}${suivante ? ' · autres demandes à la page suivante' : ''}`; };
  const dire = (texte, echec = false) => { statut.textContent = texte; statut.classList.toggle('is-error', echec); };
  const messageErreur = (e) => ERREURS[e?.code] || 'La demande n’a pas pu être actualisée. Réessaie dans un instant.';
  function vider() {
    demandes = []; page = 0; suivante = false; liste.innerHTML = ''; compteur.textContent = ''; $('[data-lamia-page]').textContent = '';
  }
  async function charger(cible = page) {
    if (occupe) return;
    const g = ++generation; verrouiller(true); dire('Chargement des demandes de profils par Lamia…');
    try {
      const d = confirmer(await appel({ action: 'annonce_accompagnement_admin', page: cible, taille: 24, ...(filtre.value ? { statut: filtre.value } : {}) }));
      if (g !== generation) return;
      if (!Array.isArray(d.demandes) || !Number.isSafeInteger(d.page) || d.page < 0 || typeof d.suivante !== 'boolean') throw erreur('temporary_failure');
      demandes = d.demandes; page = d.page; suivante = d.suivante;
      liste.innerHTML = demandes.map(rendreDemandeProfilsLamia).join('') || '<p class="tdb-carte">Aucune demande dans ce suivi.</p>';
      compter(); dire('File actualisée.');
    } catch (e) {
      if (g !== generation) return;
      if (['forbidden', 'login_required'].includes(e.code)) vider();
      dire(ERREURS[e.code] || 'La file n’a pas pu être actualisée. Les demandes déjà affichées sont conservées.', true);
    } finally { if (g === generation) verrouiller(false); }
  }
  function noter(demande, carte, suivi) {
    demande.accompagnement_lamia = suivi;
    carte.querySelector('[data-lamia-etat]').textContent = ETATS_ACCOMPAGNEMENT[suivi.statut];
    carte.querySelector('[data-lamia-suivi]').elements.statut.value = suivi.statut;
    if (filtre.value && filtre.value !== suivi.statut) {
      demandes = demandes.filter((d) => d.id !== demande.id); carte.remove(); compter();
      if (!demandes.length) liste.innerHTML = '<p class="tdb-carte">Aucune autre demande sur cette page. Actualise ou consulte la page suivante.</p>';
    }
  }
  async function envoyerSuivi(demande, carte, nouveau) {
    if (!Object.hasOwn(ETATS_ACCOMPAGNEMENT, nouveau)) throw erreur('bad_request');
    const r = confirmer(await appel({ action: 'annonce_accompagnement_suivi', id: demande.id, demande_at: demande.accompagnement_lamia?.demande_at, statut: nouveau }));
    if (r.accompagnement_lamia?.statut !== nouveau) throw erreur('temporary_failure');
    return r.accompagnement_lamia;
  }
  panel.addEventListener('submit', async (e) => {
    const f = e.target, suivi = f.matches('[data-lamia-suivi]'), proposition = f.matches('[data-lamia-proposition]');
    if (!suivi && !proposition) return;
    e.preventDefault(); if (occupe || f.hasAttribute('data-lamia-envoi-confirme')) return;
    const carte = f.closest('[data-lamia-demande]'), demande = demandes.find((d) => d.id === carte?.dataset.lamiaDemande);
    if (!demande) return;
    const st = carte.querySelector('[data-lamia-carte-statut]'), g = generation;
    const nouveau = suivi ? f.elements.statut.value : null;
    if (suivi && nouveau === 'propose') { st.textContent = 'Le statut « Proposition envoyée » est enregistré après un envoi confirmé.'; return; }
    verrouiller(true); st.textContent = proposition ? 'Envoi de la proposition…' : 'Enregistrement du suivi…';
    try {
      if (proposition) {
        const r = await proposerProfilLamia(appel, demande, { cible: f.elements.cible.value, message: f.elements.message.value }, () => g === generation);
        if (g !== generation) return;
        if (r.erreurSuivi) {
          f.setAttribute('data-lamia-envoi-confirme', ''); carte.querySelector('[data-lamia-noter]').hidden = false;
          st.textContent = `Proposition envoyée. Son suivi n’a pas été enregistré. ${messageErreur(r.erreurSuivi)} Utilise le bouton de reprise du suivi, sans renvoyer la proposition.`;
        } else {
          noter(demande, carte, r.suivi); f.reset(); st.textContent = 'Proposition envoyée et suivi enregistré. La personne reste libre de répondre.';
          dire('Proposition envoyée et suivi enregistré.');
        }
      } else {
        const etat = await envoyerSuivi(demande, carte, nouveau); if (g !== generation) return;
        noter(demande, carte, etat); st.textContent = 'Suivi enregistré.'; dire('Suivi enregistré.');
      }
    } catch (err) {
      if (g !== generation) return;
      st.textContent = ERREURS[err.code] || (proposition ? 'L’envoi n’a pas été confirmé. Vérifie les propositions dans sa fiche avant de réessayer.' : 'Le suivi n’a pas été enregistré. Réessaie.');
    } finally { if (g === generation) verrouiller(false); }
  });
  panel.addEventListener('click', async (e) => {
    if (occupe) return;
    if (e.target.closest('[data-lamia-actualiser]')) return void charger();
    if (e.target.closest('[data-lamia-precedents]') && page > 0) return void charger(page - 1);
    if (e.target.closest('[data-lamia-suivants]') && suivante) return void charger(page + 1);
    const voir = e.target.closest('[data-lamia-voir-cible]'), reprise = e.target.closest('[data-lamia-noter]');
    if (!voir && !reprise) return;
    const carte = e.target.closest('[data-lamia-demande]'), demande = demandes.find((d) => d.id === carte?.dataset.lamiaDemande);
    if (!demande) return;
    const f = carte.querySelector('[data-lamia-proposition]'), st = carte.querySelector('[data-lamia-carte-statut]');
    if (voir) { const ref = f.elements.cible.value; if (refValide(ref)) voirProfil(Number(ref)); else st.textContent = 'Indique le numéro du profil à consulter.'; return; }
    const g = generation; verrouiller(true); st.textContent = 'Enregistrement du suivi de la proposition déjà envoyée…';
    try {
      const etat = await envoyerSuivi(demande, carte, 'propose'); if (g !== generation) return;
      noter(demande, carte, etat); f.removeAttribute('data-lamia-envoi-confirme'); f.reset(); reprise.hidden = true;
      st.textContent = 'Suivi enregistré. Aucun nouvel envoi.'; dire('Suivi enregistré. Aucun nouvel envoi.');
    } catch (err) { if (g === generation) st.textContent = messageErreur(err); }
    finally { if (g === generation) verrouiller(false); }
  });
  filtre.addEventListener('change', () => void charger(0));
  return { charger, effacer() { generation += 1; verrouiller(false); vider(); dire(''); } };
}
