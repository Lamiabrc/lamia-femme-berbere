const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const ETATS_ACCOMPAGNEMENT = { a_voir: 'À voir', en_cours: 'En cours', propose: 'Proposition envoyée', traite: 'Traité' };
const DECISIONS = { en_attente: 'À décider · aide gratuite', accepte: 'Accompagnement accepté', refuse: 'Aide gratuite non retenue' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const QUESTIONS = { besoins: 'Ses besoins et attentes', criteres: 'Ses critères précis', pourquoi_lamia: 'Pourquoi l’aide de Lamia', contexte: 'Son parcours de recherche (facultatif)' };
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
  accompagnement_non_accepte: 'Accepte d’abord l’accompagnement gratuit avant de proposer un profil.',
  acceptation_requise: 'Accepte d’abord l’accompagnement gratuit avant de proposer un profil.',
  acceptation_abonnement: 'L’abonnement actif inclut l’acceptation de l’accompagnement. Les contrôles et restrictions du profil restent indépendants.',
  engagement_requis: 'Cette personne doit confirmer son engagement de sérieux dans son parcours avant l’accompagnement. Tu peux lui expliquer dans la discussion privée.',
};
const gardeDemande = (d) => ({ demande_at: d.accompagnement_lamia?.demande_at, demande_version: d.accompagnement_lamia?.demande_version ?? 0 });
const dansFiltre = (filtre, suivi) => !filtre || (filtre === 'a_faire' ? ['a_voir', 'en_cours'].includes(suivi.statut) : filtre === 'a_marier' ? ['a_voir', 'en_cours', 'propose'].includes(suivi.statut) : filtre === suivi.statut);

export function demandesUniques(demandes) {
  const uniques = new Map();
  for (const d of demandes) {
    if (!d || typeof d.id !== 'string' || !refValide(d.ref)) throw erreur('temporary_failure');
    const ancienne = uniques.get(d.id), a = ancienne?.accompagnement_lamia, b = d.accompagnement_lamia;
    if (!ancienne || Number(b?.demande_version || 0) > Number(a?.demande_version || 0) || (Number(b?.demande_version || 0) === Number(a?.demande_version || 0) && Date.parse(b?.demande_at) > Date.parse(a?.demande_at))) uniques.set(d.id, d);
  }
  return [...uniques.values()];
}

function prochaineAction(d) {
  const a = d.accompagnement_lamia || {}, decision = a.decision || 'en_attente';
  if (decision === 'en_attente' && d.engagement_a_confirmer) return 'Attendre que la personne confirme son engagement de sérieux dans l’appli. Tu peux le lui rappeler dans sa discussion.';
  if (decision === 'en_attente') return 'Lire ses réponses et sa discussion, puis accepter ou refuser l’aide gratuite.';
  if (decision === 'refuse') return 'Demande non retenue. La discussion privée reste accessible pour expliquer ta décision.';
  if (d.en_pause) return 'Les rencontres sont en pause : aucune proposition pendant cette pause.';
  if (d.profil_statut !== 'publiee') return 'Examiner le profil avant sa publication. L’acceptation de l’accompagnement ne le publie pas.';
  if (a.statut === 'propose') return 'Suivre la proposition envoyée. Chaque personne garde le choix de sa réponse.';
  if (a.statut === 'traite') return 'Suivi terminé pour cette demande.';
  return 'Passer les profils disponibles en revue et choisir une proposition adaptée.';
}

export function rendreDemandeProfilsLamia(d) {
  const a = d.accompagnement_lamia || {}, etat = a.statut || 'a_voir', decision = a.decision || 'en_attente';
  const profil = { publiee: 'Profil publié', a_verifier: 'Profil à vérifier', brouillon: 'Profil à compléter', retiree: 'Profil retiré' }[d.profil_statut] || 'Statut du profil à vérifier';
  const fil = a.conversation_id || d.conversation?.id, conversation = UUID.test(String(fil || '')) ? `/confidences-lamia/#${fil}` : '';
  const questionnaire = d.questionnaire || {};
  const reponses = Object.entries(QUESTIONS).filter(([k]) => typeof questionnaire[k] === 'string' && questionnaire[k].trim());
  const accepte = decision === 'accepte', peutProposer = accepte && d.profil_statut === 'publiee' && !d.en_pause;
  return `<article class="tdb-carte profils-lamia-carte" data-lamia-demande="${esc(d.id)}">
    <header><h2>${esc(d.prenom || 'Membre')} · profil n° ${esc(d.ref)}</h2><span class="profils-lamia-etat" data-lamia-etat>${esc(ETATS_ACCOMPAGNEMENT[etat] || ETATS_ACCOMPAGNEMENT.a_voir)}</span></header>
    <p>${[d.genre === 'homme' ? 'Homme' : d.genre === 'femme' ? 'Femme' : '', d.age ? `${esc(d.age)} ans` : '', esc(d.ville), esc(d.pays)].filter(Boolean).join(' · ')}</p>
    <p class="profils-lamia-badges">${{ payant: '<span class="lamia-badge lamia-badge-payant">💳 A payé</span>', live: '<span class="lamia-badge lamia-badge-live">🔴 Coché en live</span>', gratuit: '<span class="lamia-badge">🤝 Demande gratuite</span>' }[d.source] || ''} ${d.en_match ? '<span class="lamia-badge lamia-badge-match">💞 En match</span>' : ''} <span class="lamia-badge">${d.propositions ? `${esc(d.propositions)} proposition${d.propositions > 1 ? 's' : ''} envoyée${d.propositions > 1 ? 's' : ''}` : 'Jamais proposé'}</span></p>
    <p class="aide">Demande du ${esc(JOUR(a.demande_at))} · ${esc(profil)}${d.en_pause ? ' · Rencontres en pause' : ''}</p>
    <p class="profils-lamia-decision">${esc(decision === 'en_attente' && d.engagement_a_confirmer ? 'En attente de son engagement de sérieux' : DECISIONS[decision] || DECISIONS.en_attente)}${a.decision_origine === 'abonnement' ? ' · acceptation obtenue par abonnement' : ''}</p>
    <p class="profils-lamia-prochaine"><strong>Action à faire</strong><br>${esc(prochaineAction(d))}</p>
    <p class="tdb-raccourcis">${conversation ? `<a class="btn btn-ink" href="${esc(conversation)}" target="_blank" rel="noopener">Lire / répondre à sa discussion</a>` : '<span class="aide">Discussion non disponible dans cette lecture : actualise la file.</span>'}<a class="btn btn-line" href="#profil-${esc(d.ref)}" data-voir-ref="${esc(d.ref)}">Voir le profil n° ${esc(d.ref)}</a><a class="btn btn-line" href="#photos-profil-${esc(d.ref)}">Voir ses photos</a></p>
    <details class="profils-lamia-questionnaire"><summary>Ses attentes et ses critères${reponses.length ? '' : ' · à préciser en discussion'}</summary>${reponses.length ? `<dl>${reponses.map(([k, titre]) => `<div><dt>${esc(titre)}</dt><dd>${esc(questionnaire[k])}</dd></div>`).join('')}</dl>` : '<p class="aide">Aucune réponse au questionnaire. La personne peut préciser sa recherche dans la discussion privée.</p>'}</details>
    ${a.motif_refus ? `<p class="aide"><strong>Ton retour à la personne :</strong> ${esc(a.motif_refus)}</p>` : ''}
    ${decision === 'en_attente' ? `<form class="profils-lamia-decision-form" data-lamia-decision><label>Si tu refuses, ton explication à la personne (facultatif)<textarea name="motif" rows="2" maxlength="1000"></textarea></label><div class="tdb-raccourcis"><button type="submit" class="btn btn-ink" name="decision" value="accepte">Accepter l’aide gratuite</button><button type="submit" class="btn btn-line" name="decision" value="refuse">Ne pas retenir cette demande</button></div></form>` : ''}
    ${accepte ? `<details class="profils-lamia-outils"${etat === 'traite' ? '' : ' open'}><summary>Recherche et proposition</summary>
    <form class="profils-lamia-suivi" data-lamia-suivi>
      <label>Suivi de la demande<select name="statut">${Object.entries(ETATS_ACCOMPAGNEMENT).map(([v, libelle]) => `<option value="${v}"${v === etat ? ' selected' : ''}${v === 'propose' ? ' disabled' : ''}>${libelle}</option>`).join('')}</select></label>
      <button type="submit" class="btn btn-line">Enregistrer le suivi</button>
    </form>
    ${peutProposer ? `<form class="profils-lamia-proposition" data-lamia-proposition>
      <h3>Matcher ${esc(d.prenom || 'cette personne')} avec l’algorithme</h3>
      <label>Ton mot avec la proposition (facultatif, 300 caractères)<textarea name="message" rows="2" maxlength="300"></textarea></label>
      <div class="lamia-algo" data-lamia-algo="${esc(d.ref)}"><p><button type="button" class="btn btn-ink" data-lamia-algo-voir>💞 Voir les propositions de l’algorithme</button></p><div data-lamia-algo-zone></div></div>
      <input name="cible" type="hidden">
      <p class="aide">La personne pourra accepter ou refuser dans son espace. Cette proposition n’ouvre pas de discussion.</p>
      <details class="lamia-algo-main"><summary>Proposer un autre numéro à la main</summary>
        <label>Numéro du profil<input name="cible_main" type="number" min="1" step="1" inputmode="numeric"></label>
        <p><button type="button" class="link-button" data-lamia-voir-cible>Voir ce profil avant l’envoi</button> <button type="submit" class="btn btn-line" data-lamia-main>Envoyer la proposition</button></p>
      </details>
    </form>` : '<p class="aide">Une proposition sera possible après publication du profil et reprise des rencontres.</p>'}
    </details>` : ''}
    <p class="form-status" role="status" data-lamia-carte-statut></p>
    <button type="button" class="btn btn-line" data-lamia-noter hidden>Réessayer d’enregistrer « Proposition envoyée »</button>
  </article>`;
}

// Propositions de l'algorithme (Lamia, 27 déc. 2026) : les profils compatibles avec leur photo et celle de la personne,
// puis, s'il en manque, ceux « à un critère près » avec l'exigence à alléger pour avoir plus de choix.
const EXIGENCES = [[/^age/i, 'l’âge recherché'], [/secteur|algerie/i, 'le secteur (pays) recherché'], [/enfant/i, 'les enfants'], [/taille/i, 'la taille minimum'],
  [/situation administrative/i, 'la situation administrative'], [/situation matrimoniale/i, 'la situation matrimoniale'], [/sexe|duo/i, 'le sexe recherché'], [/etude|diplome|education/i, 'le niveau d’études'], [/.*/, 'l’hygiène de vie (tabac, alcool…)']];
export const exigenceDe = (blocage) => { const t = String(blocage || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''); const nom = EXIGENCES.find(([re]) => re.test(t))[1]; return { nom, chezLautre: /en retour/i.test(t) }; };
const DEJA = { relation: 'déjà en relation', dematche: 'déjà dématchés', pas_compatible: 'jugés pas compatibles', propose: 'déjà proposé' };
// État du profil en clair, lisible sur téléphone (Lamia, 30 déc. 2026) : déjà en match, déjà proposé (quand, réponse), propositions en attente.
const jourCourt = (d) => { try { return new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Europe/Paris' }); } catch { return ''; } };
const REPONSES = { oui: 'a dit oui', non: 'a dit non', temps: 'demande du temps' };
export function etatsProfil(m) {
  const p = [];
  if (m.enMatch || m.placesPleines) p.push(`<span class="lamia-etat is-match">💞 Déjà en match${m.enMatch > 1 ? ` (${m.enMatch})` : ''}${m.placesPleines ? ' · plus de place' : ''}</span>`);
  if (m.proposition) p.push(`<span class="lamia-etat is-propose">✉️ Déjà proposé le ${esc(jourCourt(m.proposition.le))}${m.proposition.reponse ? ` · ${esc(REPONSES[m.proposition.reponse] || m.proposition.reponse)}` : ' · sans réponse'}</span>`);
  else if (m.deja && m.deja !== 'propose') p.push(`<span class="lamia-etat is-propose">${esc(DEJA[m.deja] || 'déjà vu')}</span>`);
  if (m.enAttente) p.push(`<span class="lamia-etat">📨 ${m.enAttente} proposition${m.enAttente > 1 ? 's' : ''} en attente</span>`);
  return p.length ? `<span class="lamia-etats">${p.join('')}</span>` : '';
}
export function rendrePropositionsAlgo(r, photos = {}) {
  const img = (ref, alt) => photos[ref] ? `<img src="${esc(photos[ref])}" alt="${esc(alt)}" width="64" height="64" loading="lazy">` : `<span class="lamia-algo-sans" aria-hidden="true">?</span>`;
  const moi = r.cible || {};
  const ligne = (m, unCritere = false) => `<li class="lamia-algo-ligne${m.deja ? ' is-deja' : ''}">
    <span class="lamia-algo-duo">${img(moi.ref, moi.prenom || 'Photo')}<b aria-hidden="true">💞</b>${img(m.ref, m.prenom || 'Photo')}</span>
    <span class="lamia-algo-qui"><strong>${esc(m.prenom || 'Profil')} · ${esc(m.age ?? '?')} ans</strong> <small>n° ${esc(m.ref)} · ${esc([m.ville, m.pays].filter(Boolean).join(', '))}</small>
      <small>${unCritere ? `<em>Bloque sur : ${esc(exigenceDe(m.blocages?.[0]).nom)}${exigenceDe(m.blocages?.[0]).chezLautre ? ' (exigence de l’autre personne)' : ''}</em>` : `Compatibilité ${esc(m.score)}/100${m.raisons?.length ? ` · ${esc(m.raisons.slice(0, 2).join(' · '))}` : ''}`}</small>
      ${etatsProfil(m)}</span>
    <span class="lamia-algo-actions"><button type="button" class="btn ${unCritere ? 'btn-line' : 'btn-ink'}" data-lamia-algo-proposer="${esc(m.ref)}"${m.deja ? ' disabled' : ''}>${unCritere ? 'Proposer quand même' : '💞 Proposer ce match'}</button><button type="button" class="link-button" data-lamia-algo-fiche="${esc(m.ref)}">Voir</button></span>
  </li>`;
  const compat = r.compatibles || [], proches = r.unCritere || [];
  const libres = compat.filter((m) => !m.deja);
  // Les exigences qui bloquent le plus souvent : ce qu'il faudrait alléger pour avoir plus de choix.
  const compte = new Map(); for (const m of proches) { const x = exigenceDe(m.blocages?.[0]); const k = `${x.nom}|${x.chezLautre}`; compte.set(k, (compte.get(k) || 0) + 1); }
  const alleger = [...compte.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => { const [nom, autre] = k.split('|'); return `<li>${autre === 'true' ? `L’exigence des autres sur ${esc(nom)}` : `Son exigence sur <b>${esc(nom)}</b>`} : ${n} profil${n > 1 ? 's' : ''} en plus</li>`; }).join('');
  return `${moi.enMatch ? `<p class="lamia-etat is-match">💞 ${esc(moi.prenom || 'Cette personne')} est déjà en match${moi.enMatch > 1 ? ` (${moi.enMatch})` : ''}.</p>` : ''}${moi.manques?.length ? `<p class="aide">Infos manquantes chez ${esc(moi.prenom || 'cette personne')} (l’algorithme les ignore) : ${esc(moi.manques.join(', '))}.</p>` : ''}
    <p class="lamia-algo-titre">${libres.length ? `${libres.length} profil${libres.length > 1 ? 's' : ''} compatible${libres.length > 1 ? 's' : ''}, du plus au moins compatible` : 'Aucun nouveau profil compatible pour le moment.'}</p>
    ${compat.length ? `<ul class="lamia-algo-liste">${compat.map((m) => ligne(m)).join('')}</ul>` : ''}
    ${libres.length < 3 && proches.length ? `<div class="lamia-algo-alleger"><p><strong>Pour avoir plus de choix</strong>, il faudrait alléger :</p><ul>${alleger}</ul><p class="aide">Tu peux le lui proposer dans sa discussion, ou proposer dès maintenant un profil à un critère près :</p>
      <ul class="lamia-algo-liste">${proches.map((m) => ligne(m, true)).join('')}</ul></div>` : ''}`;
}

// Aucun suivi anticipé : l'envoi normal doit d'abord être confirmé par le serveur.
// Une erreur de suivi est rendue séparément pour reprendre ce seul suivi, sans renvoyer.
export async function proposerProfilLamia(appel, demande, { cible, message = '' }, courant = () => true) {
  if (demande?.accompagnement_lamia?.decision !== 'accepte') throw erreur('accompagnement_non_accepte');
  if (!refValide(demande?.ref) || !refValide(cible) || Number(cible) === Number(demande.ref)) throw erreur('bad_request');
  confirmer(await appel({ action: 'annonce_proposer', demande_id: demande.id, ...gardeDemande(demande), pour: Number(demande.ref), cible: Number(cible), message: String(message).trim().slice(0, 300) }));
  if (!courant()) throw erreur('login_required');
  try {
    const r = confirmer(await appel({ action: 'annonce_accompagnement_suivi', id: demande.id, ...gardeDemande(demande), statut: 'propose' }));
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
  // Classement et filtres (Lamia, 29 déc. 2026) : payé d'abord, puis cochés en live, puis demandes gratuites.
  const fSource = $('[data-lamia-source]'), fMatchs = $('[data-lamia-matchs]');
  const RANG = { payant: 0, live: 1, gratuit: 2 };
  // Recherche (Lamia, 30 déc. 2026) : prénom, n°, ville, pays, sans accents.
  const fRecherche = $('[data-lamia-recherche]');
  const sansAccent = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const correspond = (d) => { const q = sansAccent(fRecherche?.value).trim(); if (!q) return true; const t = sansAccent([d.prenom, d.ref, `n° ${d.ref}`, d.ville, d.pays].join(' ')); return q.split(/\s+/).every((m) => t.includes(m.replace(/^n°?/, ''))); };
  // Les propositions de l'algorithme restent affichées après une actualisation (elles disparaissaient).
  const algoCache = new Map();
  const restaurerAlgo = () => { if (!algoCache.size) return; panel.querySelectorAll('[data-lamia-algo]').forEach((z) => { const h = algoCache.get(z.dataset?.lamiaAlgo); const zone = h && z.querySelector?.('[data-lamia-algo-zone]'); if (zone) zone.innerHTML = h; }); };
  const garder = (d) => correspond(d) && (!fSource?.value || d.source === fSource.value) && (!fMatchs?.value || (fMatchs.value === 'jamais' ? !d.propositions && !d.en_match : fMatchs.value === 'propose' ? d.propositions > 0 : d.en_match));
  const classer = (l) => l.filter(garder).sort((a, b) => (RANG[a.source] ?? 3) - (RANG[b.source] ?? 3) || (a.en_match - b.en_match) || (a.propositions - b.propositions) || String(a.accompagnement_lamia?.demande_at || '').localeCompare(String(b.accompagnement_lamia?.demande_at || '')));
  let toutes = [];
  const afficher = () => { demandes = classer(toutes); liste.innerHTML = demandes.map(rendreDemandeProfilsLamia).join('') || `<p class="tdb-carte">${fRecherche?.value.trim() ? 'Personne ne correspond à cette recherche dans cette liste. Choisis « Tous les suivis » pour chercher partout.' : 'Aucune demande avec ces filtres.'}</p>`; restaurerAlgo(); compter(); };
  fSource?.addEventListener('change', afficher); fMatchs?.addEventListener('change', afficher); fRecherche?.addEventListener('input', afficher);
  let demandes = [], page = 0, suivante = false, occupe = false, generation = 0, perime = false;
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
      if (perime) panel.querySelectorAll('[data-lamia-demande] input, [data-lamia-demande] textarea, [data-lamia-demande] select, [data-lamia-demande] button').forEach((b) => { b.disabled = true; });
    }
    pagination();
  };
  const compter = () => { compteur.textContent = `${demandes.length} demande${demandes.length > 1 ? 's' : ''} sur cette page`; $('[data-lamia-page]').textContent = `Page ${page + 1}${suivante ? ' · autres demandes à la page suivante' : ''}`; };
  const dire = (texte, echec = false) => { statut.textContent = texte; statut.classList.toggle('is-error', echec); };
  const messageErreur = (e) => ERREURS[e?.code] || 'La demande n’a pas pu être actualisée. Réessaie dans un instant.';
  function vider() {
    demandes = []; page = 0; suivante = false; perime = false; liste.innerHTML = ''; compteur.textContent = ''; $('[data-lamia-page]').textContent = '';
  }
  async function charger(cible = page) {
    if (occupe) return;
    const g = ++generation; verrouiller(true); dire('Chargement des demandes de profils par Lamia…');
    try {
      const d = confirmer(await appel({ action: 'annonce_accompagnement_admin', page: cible, taille: 100, ...(filtre.value ? { statut: filtre.value } : {}) }));
      if (g !== generation) return;
      if (!Array.isArray(d.demandes) || !Number.isSafeInteger(d.page) || d.page < 0 || typeof d.suivante !== 'boolean') throw erreur('temporary_failure');
      toutes = demandesUniques(d.demandes); page = d.page; suivante = d.suivante; perime = false;
      afficher(); dire(`File actualisée à ${new Date().toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' })}.`);
    } catch (e) {
      if (g !== generation) return;
      if (['forbidden', 'login_required'].includes(e.code)) vider();
      else perime = true;
      dire(ERREURS[e.code] || 'La file n’a pas pu être actualisée. Les demandes déjà affichées sont conservées ; les actions attendent une actualisation réussie.', true);
    } finally { if (g === generation) verrouiller(false); }
  }
  function noter(demande, carte, suivi) {
    demande.accompagnement_lamia = suivi;
    carte.querySelector('[data-lamia-etat]').textContent = ETATS_ACCOMPAGNEMENT[suivi.statut];
    const formulaire = carte.querySelector('[data-lamia-suivi]'); if (formulaire) formulaire.elements.statut.value = suivi.statut;
    if (!dansFiltre(filtre.value, suivi)) {
      demandes = demandes.filter((d) => d.id !== demande.id); carte.remove(); compter();
      if (!demandes.length) liste.innerHTML = '<p class="tdb-carte">Aucune autre demande sur cette page. Actualise ou consulte la page suivante.</p>';
    } else { carte.outerHTML = rendreDemandeProfilsLamia(demande); restaurerAlgo(); }
  }
  async function envoyerSuivi(demande, carte, nouveau) {
    if (!Object.hasOwn(ETATS_ACCOMPAGNEMENT, nouveau)) throw erreur('bad_request');
    const r = confirmer(await appel({ action: 'annonce_accompagnement_suivi', id: demande.id, ...gardeDemande(demande), statut: nouveau }));
    if (r.accompagnement_lamia?.statut !== nouveau) throw erreur('temporary_failure');
    return r.accompagnement_lamia;
  }
  panel.addEventListener('submit', async (e) => {
    const f = e.target, suivi = f.matches('[data-lamia-suivi]'), proposition = f.matches('[data-lamia-proposition]'), decision = f.matches('[data-lamia-decision]');
    if (!suivi && !proposition && !decision) return;
    e.preventDefault(); if (occupe || perime || f.hasAttribute('data-lamia-envoi-confirme')) return;
    const carte = f.closest('[data-lamia-demande]'), demande = demandes.find((d) => d.id === carte?.dataset.lamiaDemande);
    if (!demande) return;
    const st = carte.querySelector('[data-lamia-carte-statut]'), g = generation;
    const nouveau = suivi ? f.elements.statut.value : decision ? e.submitter?.value : null;
    if (decision && !['accepte', 'refuse'].includes(nouveau)) { st.textContent = 'Choisis « Accepter » ou « Ne pas retenir cette demande ».'; return; }
    if (suivi && nouveau === 'propose') { st.textContent = 'Le statut « Proposition envoyée » est enregistré après un envoi confirmé.'; return; }
    verrouiller(true); st.textContent = proposition ? 'Envoi de la proposition…' : 'Enregistrement du suivi…';
    try {
      if (decision) {
        const r = confirmer(await appel({ action: 'annonce_accompagnement_decider', id: demande.id, ...gardeDemande(demande), decision: nouveau, motif: String(f.elements.motif.value || '').trim().slice(0, 1000) }));
        if (g !== generation) return;
        if (r.accompagnement_lamia?.decision !== nouveau) throw erreur('temporary_failure');
        demande.accompagnement_lamia = r.accompagnement_lamia;
        if (!dansFiltre(filtre.value, r.accompagnement_lamia)) {
          demandes = demandes.filter((d) => d.id !== demande.id); carte.remove(); compter();
          if (!demandes.length) liste.innerHTML = '<p class="tdb-carte">Aucune autre demande sur cette page. Actualise ou consulte la page suivante.</p>';
        } else carte.outerHTML = rendreDemandeProfilsLamia(demande);
        dire(nouveau === 'accepte' ? 'Accompagnement gratuit accepté. Tu peux examiner les profils disponibles.' : 'Demande non retenue. Ton retour est visible dans son suivi.');
      } else if (proposition) {
        const cible = e.submitter?.hasAttribute('data-lamia-main') ? f.elements.cible_main.value : f.elements.cible.value;
        const r = await proposerProfilLamia(appel, demande, { cible, message: f.elements.message.value }, () => g === generation);
        if (g !== generation) return;
        if (r.erreurSuivi) {
          f.setAttribute('data-lamia-envoi-confirme', ''); carte.querySelector('[data-lamia-noter]').hidden = false;
          st.textContent = `Proposition envoyée. Son suivi n’a pas été enregistré. ${messageErreur(r.erreurSuivi)} Utilise le bouton de reprise du suivi, sans renvoyer la proposition.`;
          if (['preference_concurrente', 'demande_retiree', 'demande_absente'].includes(r.erreurSuivi.code)) { perime = true; dire('Proposition envoyée ; la demande a changé. Actualise pour reprendre le suivi sans renvoyer.', true); }
        } else {
          // La carte reste là (Lamia, 30 déc. 2026) : on peut proposer un autre profil tout de suite.
          demande.accompagnement_lamia = r.suivi; demande.propositions = (demande.propositions || 0) + 1;
          carte.querySelector('[data-lamia-etat]').textContent = ETATS_ACCOMPAGNEMENT[r.suivi.statut] || '';
          const ligneAlgo = carte.querySelector(`[data-lamia-algo-proposer="${CSS.escape(String(cible))}"]`)?.closest('.lamia-algo-ligne');
          if (ligneAlgo) { ligneAlgo.classList.add('is-deja'); ligneAlgo.querySelector('.lamia-algo-qui')?.insertAdjacentHTML('beforeend', '<span class="lamia-etats"><span class="lamia-etat is-propose">✉️ Proposé à l’instant</span></span>'); ligneAlgo.querySelector('[data-lamia-algo-proposer]').disabled = true; const z = carte.querySelector('[data-lamia-algo]'); if (z) algoCache.set(z.dataset.lamiaAlgo, z.querySelector('[data-lamia-algo-zone]').innerHTML); }
          f.reset(); st.textContent = `Proposition du n° ${cible} envoyée. La personne reste libre de répondre. Tu peux en proposer une autre.`;
          dire('Proposition envoyée et suivi enregistré.');
        }
      } else {
        const etat = await envoyerSuivi(demande, carte, nouveau); if (g !== generation) return;
        noter(demande, carte, etat); st.textContent = 'Suivi enregistré.'; dire('Suivi enregistré.');
      }
    } catch (err) {
      if (g !== generation) return;
      st.textContent = ERREURS[err.code] || (proposition ? 'L’envoi n’a pas été confirmé. Vérifie les propositions dans sa fiche avant de réessayer.' : 'Le suivi n’a pas été enregistré. Réessaie.');
      if (['forbidden', 'login_required'].includes(err.code)) { vider(); dire(messageErreur(err), true); }
      else if (['preference_concurrente', 'demande_retiree', 'demande_absente', 'acceptation_abonnement'].includes(err.code)) { perime = true; dire('La demande a changé. Actualise la file avant toute nouvelle action.', true); }
    } finally { if (g === generation) verrouiller(false); }
  });
  panel.addEventListener('click', async (e) => {
    if (occupe) return;
    if (e.target.closest('[data-lamia-actualiser]')) { algoCache.clear(); return void charger(); }
    if (e.target.closest('[data-lamia-precedents]') && page > 0) return void charger(page - 1);
    if (e.target.closest('[data-lamia-suivants]') && suivante) return void charger(page + 1);
    const algo = e.target.closest('[data-lamia-algo-voir]'), choix = e.target.closest('[data-lamia-algo-proposer]'), fiche = e.target.closest('[data-lamia-algo-fiche]');
    if (fiche) return void voirProfil(Number(fiche.dataset.lamiaAlgoFiche));
    if (choix) {
      const f = choix.closest('[data-lamia-proposition]'); f.elements.cible.value = choix.dataset.lamiaAlgoProposer;
      return void f.requestSubmit();
    }
    if (algo) {
      const zone = algo.closest('[data-lamia-algo]'), ref = Number(zone.dataset.lamiaAlgo), sortie = zone.querySelector('[data-lamia-algo-zone]');
      algo.disabled = true; sortie.innerHTML = '<p class="aide">L’algorithme cherche les profils compatibles…</p>';
      try {
        const r = await appel({ action: 'match_direct_compatibles', ref, limite: 12 });
        const refs = [ref, ...(r.compatibles || []).map((m) => m.ref), ...(r.unCritere || []).map((m) => m.ref)];
        const photos = (await appel({ action: 'annonce_photos_miniatures', refs }).catch(() => ({ photos: {} }))).photos || {};
        sortie.innerHTML = rendrePropositionsAlgo(r, photos); algoCache.set(String(ref), sortie.innerHTML);
      } catch (err) { sortie.innerHTML = `<p class="aide">${esc(ERREURS[err?.code] || 'L’algorithme ne répond pas pour le moment. Réessaie dans un instant.')}</p>`; }
      algo.disabled = false; return;
    }
    const voir = e.target.closest('[data-lamia-voir-cible]'), reprise = e.target.closest('[data-lamia-noter]');
    if (!voir && !reprise) return;
    if (perime && reprise) return;
    const carte = e.target.closest('[data-lamia-demande]'), demande = demandes.find((d) => d.id === carte?.dataset.lamiaDemande);
    if (!demande) return;
    const f = carte.querySelector('[data-lamia-proposition]'), st = carte.querySelector('[data-lamia-carte-statut]');
    if (voir) { const ref = f.elements.cible_main.value; if (refValide(ref)) voirProfil(Number(ref)); else st.textContent = 'Indique le numéro du profil à consulter.'; return; }
    const g = generation; verrouiller(true); st.textContent = 'Enregistrement du suivi de la proposition déjà envoyée…';
    try {
      const etat = await envoyerSuivi(demande, carte, 'propose'); if (g !== generation) return;
      noter(demande, carte, etat); f.removeAttribute('data-lamia-envoi-confirme'); f.reset(); reprise.hidden = true;
      st.textContent = 'Suivi enregistré. Aucun nouvel envoi.'; dire('Suivi enregistré. Aucun nouvel envoi.');
    } catch (err) { if (g === generation) st.textContent = messageErreur(err); }
    finally { if (g === generation) verrouiller(false); }
  });
  filtre.addEventListener('change', () => void charger(0));
  return { charger, rafraichir() {
    // Un rafraîchissement automatique ne doit pas effacer un mot ou une cible en cours de saisie.
    if ([...panel.querySelectorAll('textarea,input')].some((e) => String(e.value || '').trim())) return;
    // Pendant que Lamia travaille sur des propositions, pas d'actualisation automatique (le bouton Actualiser reste là).
    if (algoCache.size) return;
    return charger();
  }, effacer() { generation += 1; perime = false; verrouiller(false); vider(); dire(''); } };
}
