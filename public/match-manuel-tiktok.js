// Préparation privée pour Lamia : copier un message ne l'envoie à personne.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const refValide = (v) => Number.isSafeInteger(Number(v)) && Number(v) > 0;
const erreur = (code) => Object.assign(new Error(code), { code });
const ERREURS = {
  forbidden: 'Reconnecte-toi avec ton compte administratrice pour préparer ces messages.',
  login_required: 'Reconnecte-toi avec ton compte administratrice pour préparer ces messages.',
  bad_request: 'Choisis deux numéros de profil différents.',
  numeros_invalides: 'Choisis deux numéros de profil différents.',
  profil_absent: 'Un profil est absent ou retiré. Consulte sa fiche avant de continuer.',
  profil_indisponible: 'Un profil est indisponible. Consulte sa fiche avant de continuer.',
  paire_bloquee: 'Cette paire ne peut pas être proposée. Consulte les fiches avant de continuer.',
};

export function lienTikTokManuel(valeur) {
  if (typeof valeur !== 'string') return '';
  let u;
  try { u = new URL(valeur); } catch { return ''; }
  if (u.protocol !== 'https:' || !['tiktok.com', 'www.tiktok.com', 'm.tiktok.com'].includes(u.hostname)
    || u.username || u.password || u.port || !/^\/@[A-Za-z0-9._]{2,30}\/?$/.test(u.pathname)) return '';
  return `https://www.tiktok.com${u.pathname.replace(/\/$/, '')}`;
}

function messagesConfirmes(d, attendus) {
  if (d?.ok !== true || d.mode !== 'preparation_manuelle' || d.discussion !== null || !Array.isArray(d.notifications) || d.notifications.length
    || !Array.isArray(d.messages) || d.messages.length !== 2) throw erreur('reponse_non_confirmee');
  const messages = d.messages.map((m) => {
    if (!refValide(m?.pour) || typeof m.texte !== 'string' || !m.texte.trim() || m.texte.length > 20000) throw erreur('reponse_non_confirmee');
    return { pour: Number(m.pour), message: m.texte, tiktok: lienTikTokManuel(m.tiktok) };
  });
  if (messages[0].pour === messages[1].pour || (attendus && !attendus.every((ref) => messages.some((m) => m.pour === ref)))) throw erreur('reponse_non_confirmee');
  return attendus ? attendus.map((ref) => messages.find((m) => m.pour === ref)) : messages;
}

function cartesRelais(messages) {
  return `<section class="tdb-carte" data-relais-tiktok aria-label="Proposition à transmettre sur TikTok">
    <h3>Proposition à transmettre sur TikTok</h3>
    <p class="aide">Aucune discussion n’est ouverte par cette préparation. Demande l’accord de chaque personne avant une mise en relation. Copier le message ne signifie pas qu’il a été envoyé.</p>
    ${messages.map((m) => `<article class="tdb-carte" data-relais-tiktok-carte="${m.pour}">
      <h4>Pour la personne n° ${m.pour}</h4>
      <label>Message à lui transmettre<textarea rows="8" readonly data-relais-tiktok-message>${esc(m.message)}</textarea></label>
      <p class="actions"><button type="button" class="btn btn-ink" data-relais-tiktok-copier="${m.pour}">Copier le message</button>
        ${m.tiktok ? `<a class="btn btn-line" href="${esc(m.tiktok)}" target="_blank" rel="noopener noreferrer" data-relais-tiktok-ouvrir="${m.pour}">Ouvrir son TikTok</a>` : '<span class="aide">TikTok manquant</span>'}
        <button type="button" class="btn btn-line" data-relais-tiktok-profil="${m.pour}">Voir sa fiche</button></p>
      <p class="aide" role="status" data-relais-tiktok-statut></p>
    </article>`).join('')}
  </section>`;
}

export function rendreRelaisManuel(d) { return cartesRelais(messagesConfirmes(d)); }

// Appeler effacer à la fermeture/navigation ou au changement de compte admin.
// L'appel injecté doit aussi vérifier la session avant et après sa lecture.
export function monterRelaisManuel({ appel, racine = document, voirProfil, copier = (texte) => navigator.clipboard.writeText(texte) }) {
  let generation = 0;
  const zones = new Set(), contenus = new Map();
  const presente = (zone) => zone?.isConnected !== false && (!racine.contains || racine.contains(zone)) && !zone.closest?.('[hidden]');
  const courant = (zone, g) => g === generation && contenus.get(zone)?.generation === g && presente(zone);
  function effacer() {
    generation += 1;
    for (const zone of zones) { zone.innerHTML = ''; zone.hidden = true; zone.setAttribute('aria-busy', 'false'); }
    zones.clear(); contenus.clear();
  }
  async function ouvrir({ a, b, zone }) {
    effacer();
    if (!zone || !racine.contains?.(zone)) return false;
    zones.add(zone); zone.hidden = false;
    const g = generation, refs = [Number(a), Number(b)];
    contenus.set(zone, { generation: g, messages: [] });
    if (!refs.every(refValide) || refs[0] === refs[1]) {
      zone.innerHTML = `<p class="aide" role="alert">${ERREURS.bad_request}</p>`; return false;
    }
    zone.setAttribute('aria-busy', 'true');
    zone.innerHTML = '<p class="aide" role="status">Préparation des deux messages TikTok…</p>';
    try {
      const d = await appel({ action: 'match_direct_message_tiktok', a: refs[0], b: refs[1] });
      if (!courant(zone, g)) return false;
      const messages = messagesConfirmes(d, refs);
      contenus.set(zone, { generation: g, messages });
      zone.innerHTML = cartesRelais(messages);
      zone.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      return true;
    } catch (e) {
      if (courant(zone, g)) zone.innerHTML = `<p class="aide" role="alert">${esc(ERREURS[e?.code] || 'Les messages n’ont pas pu être confirmés. Réessaie dans un instant.')}</p>`;
      return false;
    } finally { if (courant(zone, g)) zone.setAttribute('aria-busy', 'false'); }
  }
  racine.addEventListener('click', async (e) => {
    const bouton = e.target.closest?.('[data-relais-tiktok-copier], [data-relais-tiktok-profil], [data-relais-tiktok-ouvrir]');
    if (!bouton) return;
    const zone = [...zones].find((z) => z.contains(bouton)), g = generation;
    const carte = bouton.closest('[data-relais-tiktok-carte]'), pour = Number(carte?.dataset.relaisTiktokCarte);
    const message = contenus.get(zone)?.messages.find((m) => m.pour === pour);
    if (!zone || !message || !courant(zone, g)) { e.preventDefault(); return; }
    if (bouton.hasAttribute('data-relais-tiktok-ouvrir')) {
      if (!message.tiktok || lienTikTokManuel(bouton.href) !== message.tiktok) e.preventDefault();
      return;
    }
    e.preventDefault();
    if (bouton.hasAttribute('data-relais-tiktok-profil')) { effacer(); try { await voirProfil?.(pour); } catch { /* La fiche peut être rouverte depuis le tableau. */ } return; }
    if (bouton.disabled) return;
    const statut = carte.querySelector('[data-relais-tiktok-statut]');
    bouton.disabled = true;
    try {
      await copier(message.message);
      if (courant(zone, g)) statut.textContent = 'Message copié. Colle-le dans TikTok ; l’envoi reste à faire.';
    } catch {
      if (courant(zone, g)) {
        carte.querySelector('[data-relais-tiktok-message]')?.select();
        statut.textContent = 'Copie indisponible. Sélectionne le message pour le copier manuellement.';
      }
    } finally { if (courant(zone, g)) bouton.disabled = false; }
  });
  return { ouvrir, effacer };
}
