// « Match en direct » : liste des profils + compatibles selon le moteur de Quick Pair Pro.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function ordonnerProfilsDirect(profils, { lamiaSeulement = false } = {}) {
  return profils.map((profil, index) => ({ profil, index }))
    .filter(({ profil }) => !lamiaSeulement || profil.parcoursLamia === true)
    .sort((a, b) => Number(b.profil.parcoursLamia === true) - Number(a.profil.parcoursLamia === true)
      || Number(b.profil.payant) - Number(a.profil.payant) || Number(b.profil.live) - Number(a.profil.live)
      || String(a.profil.prenom).localeCompare(String(b.profil.prenom), 'fr') || a.index - b.index)
    .map(({ profil }) => profil);
}
export const badgeParcoursLamia = (p) => p.parcoursLamia === true ? ` <span class="md-badge md-lamia">Parcours Lamia</span>${p.engagementAConfirmer === true ? ' <span class="md-badge md-gris">Engagement à confirmer</span>' : ''}` : '';

export function monterMatchDirect({ appel, voirProfil }) {
  const panel = document.querySelector('[data-panel="match-direct"]');
  if (!panel) return { ouvrir() {}, matcher() {} };
  const $ = (s) => panel.querySelector(s);
  let profils = [], charge = false, cibleCourante = { ref: 0, prenom: '' };

  const remplir = (sel, valeurs) => { const cur = sel.value; sel.querySelectorAll('option:not(:first-child)').forEach((o) => o.remove()); valeurs.forEach((v) => sel.insertAdjacentHTML('beforeend', `<option value="${esc(v)}">${esc(v)}</option>`)); sel.value = cur; };
  const uniques = (k) => [...new Set(profils.map((p) => p[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));

  const badgesMatch = (p) => `${badgeParcoursLamia(p)}${p.placesPleines ? ' <span class="md-badge md-rouge">En match</span>' : ''}${p.matchLive === 'refuse' ? ' <span class="md-badge md-gris">Non au live</span>' : p.matchLive === 'accepte' ? ' <span class="md-badge md-vert">OK pour le live</span>' : ''}`;
  const carte = (p) => `<article class="md-carte${p.payant ? ' md-payant' : ''}">
    <div><b>${esc(p.prenom)}</b> · ${esc(p.age ?? '?')} ans${p.payant ? ' <span class="md-badge">Abonné</span>' : ''}${p.live ? ' <span class="md-badge md-live">Live</span>' : ''}${badgesMatch(p)}
    <br><small>n° ${esc(p.ref)} · ${esc([p.ville, p.pays].filter(Boolean).join(', '))}${p.religion ? ' · ' + esc(p.religion) : ''}</small></div>
    <span class="md-actions"><button type="button" class="btn md-direct" data-md-direct="${esc(p.ref)}" data-md-prenom="${esc(p.prenom)}" title="Lui écrire en direct pendant le live">🔴 En direct</button>${p.ref < 5001 ? `<button type="button" class="btn btn-line" data-md-accompagner="${esc(p.ref)}" title="L’ajouter à Profils par Lamia">🤝 Accompagner</button>` : ''}<button type="button" class="btn btn-line" data-md-profil="${esc(p.ref)}">Profil</button><button type="button" class="btn" data-md-matcher="${esc(p.ref)}">Matcher</button></span></article>`;

  const filtrer = () => {
    const q = norm($('[data-md-q]').value), sexe = $('[data-md-sexe]').value, src = $('[data-md-source]')?.value || '', pays = $('[data-md-pays]').value, rel = $('[data-md-religion]').value, enf = $('[data-md-enfants]').value;
    const mn = Number($('[data-md-age-min]').value) || 0, mx = Number($('[data-md-age-max]').value) || 200, pay = $('[data-md-payants]').checked;
    const mots = q.split(/\s+/).filter(Boolean);
    // Chaque mot doit se retrouver quelque part : « karim j » trouve Karim de Juvisy ou @karim.j.
    const r = ordonnerProfilsDirect(profils.filter((p) => (!mots.length || mots.every((m) => norm(`${p.prenom} ${p.ville} ${p.pays} ${p.ref} ${p.mots || ''} ${p.ref < 5001 ? 'appli site' : 'live fiche'}`).includes(m))) && (!sexe || p.sexe === sexe) && (!src || (src === 'appli') === (p.ref < 5001)) && (!pays || p.pays === pays) && (!rel || p.religion === rel)
      && (!enf || p.enfants === enf) && (p.age == null || (p.age >= mn && p.age <= mx)) && (!pay || p.payant)), { lamiaSeulement: Boolean($('[data-md-parcours-lamia]')?.checked) });
    $('[data-md-etat]').textContent = `${r.length} profil${r.length > 1 ? 's' : ''}${r.length > 60 ? ' (les 60 premiers affichés : précise ta recherche)' : ''}`;
    $('[data-md-liste]').innerHTML = r.slice(0, 60).map(carte).join('');
  };

  const DEJA = { relation: 'Déjà en relation avec lui/elle', dematche: 'A déjà matché puis dématché', pas_compatible: 'Déjà jugé non compatible', propose: 'Déjà proposé' };
  const CTRL = { ok: '✓', hors: '✗', inconnu: '?' };
  const controles = (m) => (m.controles ? `<br><small class="md-ctrl">Âge (±2 ans) ${CTRL[m.controles.age.etat]} · Secteur ${CTRL[m.controles.secteur.etat]}${m.controles.age.etat === 'inconnu' || m.controles.secteur.etat === 'inconnu' ? ' <span class="md-non">(information manquante)</span>' : ''}</small>` : '');
  const manques = (m) => (m.manques?.length ? `<br><small class="md-alerte">Infos manquantes (valeur par défaut utilisée) : ${esc(m.manques.join(', '))} — <a href="#" data-md-profil="${esc(m.ref)}">compléter</a></small>` : '');
  const ligne = (m, tag) => `<li class="md-match${m.deja ? ' md-deja' : ''}" data-ref="${esc(m.ref)}"><div><b>${esc(m.prenom)}</b> · ${esc(m.age ?? '?')} ans${m.payant ? ' <span class="md-badge">Abonné</span>' : ''}${badgesMatch(m)} <span class="md-score">${esc(m.score)} %</span>${m.deja ? ` <span class="md-badge md-orange">${esc(DEJA[m.deja] || 'Déjà matché')}</span>` : ''}
    <br><small>n° ${esc(m.ref)} · ${esc([m.ville, m.pays].filter(Boolean).join(', '))}${m.palier ? ' · ' + esc(m.palier) : ''}</small>
    ${controles(m)}${manques(m)}
    ${(tag ? m.blocages : m.raisons).length ? `<br><small class="${tag ? 'md-non' : 'md-oui'}">${tag ? 'Bloque : ' : ''}${esc((tag ? m.blocages : m.raisons).join(' · '))}</small>` : ''}
    ${!tag && m.reserves?.length ? `<br><small class="md-non">À voir : ${esc(m.reserves.join(' · '))}</small>` : ''}
    ${tag ? '' : `<p class="md-envoi"><button type="button" class="btn btn-ink" data-md-envoyer data-pour="${esc(m.ref)}" data-cible="${esc(cibleCourante.ref)}"${m.deja ? ' disabled' : ''}>Envoyer à ${esc(m.prenom)}${m.placesPleines ? ' (en match)' : ''}</button> <button type="button" class="btn btn-line" data-md-envoyer data-pour="${esc(cibleCourante.ref)}" data-cible="${esc(m.ref)}"${m.deja ? ' disabled' : ''}>Envoyer à ${esc(cibleCourante.prenom)}</button></p>`}
    </div>
    <span class="md-actions"><button type="button" class="btn btn-line" data-md-profil="${esc(m.ref)}">Profil</button><button type="button" class="btn btn-line" data-md-matcher="${esc(m.ref)}">Matcher</button><button type="button" class="btn btn-line" data-md-ecarter="${esc(m.ref)}">Enlever ce match</button></span></li>`;

  const MSG = { pas_de_compte: 'Cette personne n’a pas de compte : impossible de lui envoyer la proposition. Contacte-la sur ses réseaux.', refuse_match_live: 'Cette personne a dit non au match en live tant qu’elle est en match.', deja_repondu: 'Cette personne a déjà répondu pour ce profil.' };
  async function envoyer(btn) {
    const pour = Number(btn.dataset.pour), cible = Number(btn.dataset.cible);
    const nom = (r) => (r === cibleCourante.ref ? cibleCourante.prenom : (panel.querySelector(`[data-md-resultat] [data-md-matcher="${r}"]`)?.closest('li')?.querySelector('b')?.textContent || `n° ${r}`));
    if (!confirm(`Envoyer la compatibilité à ${nom(pour)} (n° ${pour}) ?\n\nElle/il reçoit une notification, voit la fiche anonyme de ${nom(cible)} (n° ${cible}) et répond : oui, non, ou « laisse-moi le temps de dématcher ». Si c'est oui, une discussion s'ouvre tout de suite.`)) return;
    btn.disabled = true;
    try { await appel({ action: 'match_direct_proposer', pour, cible }); btn.textContent = '✓ Envoyée'; }
    catch (e) { btn.disabled = false; alert(e.texte || MSG[e.code] || 'L’envoi n’a pas abouti. Réessaie dans un instant.'); }
  }
  async function ecarter(ref, annuler) {
    try {
      await appel({ action: 'match_direct_ecarter', pour: cibleCourante.ref, cible: Number(ref), annuler: Boolean(annuler) });
      if (annuler) return matcher(cibleCourante.ref);
      panel.querySelector(`[data-md-resultat] li[data-ref="${ref}"]`)?.remove();
    } catch { alert('L’opération n’a pas abouti. Réessaie dans un instant.'); }
  }
  async function demander(envoi) {
    const zone = $('[data-md-demande]');
    try {
      const d = await appel({ action: 'match_direct_demander', confirmer: envoi });
      if (!envoi) { zone.innerHTML = d.personnes ? `<p><b>${d.personnes} personne${d.personnes > 1 ? 's' : ''} en match</b> n’${d.personnes > 1 ? 'ont' : 'a'} pas encore été interrogée${d.personnes > 1 ? 's' : ''}${d.exemples.length ? ` (par exemple : ${esc(d.exemples.map((x) => x.prenom).join(', '))})` : ''}.</p><p><button type="button" class="btn btn-ink" data-md-demander="envoi">Envoyer la question à ${d.personnes} personne${d.personnes > 1 ? 's' : ''}</button></p>` : '<p>Tout le monde a déjà reçu la question.</p>'; return; }
      zone.innerHTML = `<p>✓ Question envoyée à ${d.envoyes} personne${d.envoyes > 1 ? 's' : ''}.</p>`;
    } catch { zone.innerHTML = '<p class="is-error">L’opération n’a pas abouti. Réessaie dans un instant.</p>'; }
  }
  async function matcher(ref) {
    const box = $('[data-md-resultat]'); box.hidden = false; box.innerHTML = '<p>Recherche en cours…</p>'; box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    try {
      const d = await appel({ action: 'match_direct_compatibles', ref: Number(ref) });
      cibleCourante = { ref: d.cible.ref, prenom: d.cible.prenom, placesPleines: d.cible.placesPleines, matchLive: d.cible.matchLive };
      box.innerHTML = `<h2>Pour ${esc(d.cible.prenom)}${d.cible.age ? `, ${esc(d.cible.age)} ans` : ''} <small>(n° ${esc(d.cible.ref)})</small></h2>
        <p><button type="button" class="btn btn-line" data-md-profil="${esc(d.cible.ref)}">Voir son profil</button> ${badgesMatch(d.cible)}</p>
        ${d.cible.placesPleines ? `<p class="md-non"><b>${esc(d.cible.prenom)} est en match.</b> ${d.cible.matchLive === 'refuse' ? 'Elle/il a dit non au match en live : ne lui envoie rien.' : d.cible.matchLive === 'accepte' ? 'Elle/il a accepté d’être prévenu(e) en live.' : 'Elle/il n’a pas encore répondu à la question « match en direct ».'} Veux-tu lui envoyer la compatibilité ? Utilise « Envoyer à ${esc(d.cible.prenom)} » sur un match ci-dessous.</p>` : ''}
        ${d.cible.manques?.length ? `<p class="md-alerte"><b>Infos manquantes pour ${esc(d.cible.prenom)}</b> (l’outil a pris une valeur par défaut) : ${esc(d.cible.manques.join(', '))}. <a href="#" data-md-profil="${esc(d.cible.ref)}">Compléter son profil</a></p>` : ''}
        <p class="aide">${d.total} profils examinés. Règles strictes : âge à ±2 ans de ce qui est demandé, et secteur recherché.</p>
        <h3>Compatibles (${d.compatibles.length})</h3>${d.compatibles.length ? `<ul class="md-ul">${d.compatibles.map((m) => ligne(m, false)).join('')}</ul>` : '<p>Personne de compatible pour le moment.</p>'}
        ${d.refusent?.length ? `<p class="aide">${d.refusent.length} personne${d.refusent.length > 1 ? 's' : ''} en match ${d.refusent.length > 1 ? 'ont' : 'a'} dit non au live (jamais proposée${d.refusent.length > 1 ? 's' : ''}) : ${esc(d.refusent.map((x) => x.prenom).join(', '))}.</p>` : ''}
        ${d.horsRegles?.length ? `<p class="aide">${d.horsRegles.length} profil${d.horsRegles.length > 1 ? 's' : ''} écarté${d.horsRegles.length > 1 ? 's' : ''} car hors âge (±2 ans) ou hors secteur : ${esc(d.horsRegles.map((x) => x.prenom).join(', '))}.</p>` : ''}
        ${d.ecartes?.length ? `<p class="aide">Enlevés par toi : ${d.ecartes.map((x) => `${esc(x.prenom)} <button type="button" class="btn btn-line" data-md-remettre="${esc(x.ref)}">Remettre</button>`).join(' ')}</p>` : ''}
        ${d.unCritere.length ? `<h3>À un critère près (${d.unCritere.length})</h3><ul class="md-ul">${d.unCritere.map((m) => ligne(m, true)).join('')}</ul>` : ''}`;
    } catch (e) { box.innerHTML = `<p class="is-error">${e.code === 'not_found' ? 'Ce profil n’est pas dans la liste (retiré ou pas encore validé).' : 'Le calcul n’a pas abouti. Réessaie dans un instant.'}</p>`; }
  }

  panel.addEventListener('input', (e) => { if (e.target.closest('.md-recherche')) filtrer(); });
  panel.addEventListener('change', (e) => { if (e.target.closest('.md-recherche')) filtrer(); });
  panel.addEventListener('click', (e) => {
    const pr = e.target.closest('[data-md-profil]'); if (pr) { e.preventDefault(); } if (pr) return voirProfil?.(pr.dataset.mdProfil);
    const en = e.target.closest('[data-md-envoyer]'); if (en) return envoyer(en);
    const ec = e.target.closest('[data-md-ecarter]'); if (ec) return ecarter(ec.dataset.mdEcarter, false);
    const re = e.target.closest('[data-md-remettre]'); if (re) return ecarter(re.dataset.mdRemettre, true);
    const dm = e.target.closest('[data-md-demander]'); if (dm) return demander(dm.dataset.mdDemander === 'envoi');
    const ac = e.target.closest('[data-md-accompagner]');
    if (ac) { ac.disabled = true; appel({ action: 'annonce_accompagnement_live', ref: Number(ac.dataset.mdAccompagner) }).then(() => { ac.textContent = '✓ Dans Profils par Lamia'; }).catch(() => { ac.textContent = 'Pas possible (profil sans compte ?)'; ac.disabled = false; }); return; }
    const di = e.target.closest('[data-md-direct]'); if (di) return direct.ouvrir(Number(di.dataset.mdDirect), di.dataset.mdPrenom || '');
    const b = e.target.closest('[data-md-matcher]'); if (b) matcher(b.dataset.mdMatcher);
  });
  const direct = monterDiscussionDirecte({ appel });

  async function ouvrir(ref) {
    {
      try {
        // À l'ouverture directe de la page, la session peut ne pas être prête : on réessaie (8 déc. 2026, « 0 profil »).
        let d = null;
        for (let essai = 0; essai < 3; essai += 1) {
          try { d = await appel({ action: 'match_direct_liste' }); } catch { d = null; }
          if (d?.profils?.length) break;
          $('[data-md-etat]').textContent = 'Chargement des profils…';
          await new Promise((r) => setTimeout(r, 1500 * (essai + 1)));
        }
        if (!d?.profils?.length) throw new Error('vide');
        profils = d.profils; charge = true;
        remplir($('[data-md-pays]'), uniques('pays')); remplir($('[data-md-religion]'), uniques('religion'));
      } catch { $('[data-md-etat]').textContent = 'La liste n’a pas pu être chargée. Réessaie dans un instant.'; return; }
    }
    filtrer();
    if (ref) matcher(ref);
  }
  return { ouvrir, matcher, recharger() { charge = false; } };
}

// Discussion en direct pendant le live (Lamia, 27 déc. 2026) : Lamia retrouve une personne par son n° ou son prénom,
// la prévient (« Lamia est en live sur ton profil ») et lui écrit dans sa conversation privée ; les réponses s'affichent ici.
// Un seul email (au premier message), ensuite des notifications seulement. La conversation est relue toutes les 8 s,
// seulement tant que le panneau est ouvert et l'onglet visible, 30 minutes au plus.
export const MESSAGE_DIRECT = (prenom) => `🔴 ${prenom ? `${prenom}, j` : 'J'}e suis en live et je parle de ton profil en direct ! Réponds-moi ici : je lis tes messages pendant le live.`;
export function monterDiscussionDirecte({ appel, doc = document, minuterie = { set: (f, t) => setInterval(f, t), clear: (t) => clearInterval(t) } }) {
  const box = doc.createElement('aside');
  box.className = 'md-chat'; box.hidden = true; box.setAttribute('aria-label', 'Discussion en direct');
  doc.body.append(box);
  let ref = 0, prenom = '', thread = null, timer = null, debut = 0, vus = '';
  const arreter = () => { if (timer) minuterie.clear(timer); timer = null; };
  const dessinerMessages = (messages = []) => {
    const cle = messages.map((m) => m.id).join(); if (cle === vus) return; vus = cle;
    const liste = box.querySelector('[data-chat-fil]');
    liste.innerHTML = messages.slice(-40).map((m) => `<p class="md-chat-msg ${m.author === 'lamia' ? 'is-lamia' : 'is-membre'}"><span>${esc(m.body || '(fichier)')}</span><small>${esc(new Date(m.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }))}</small></p>`).join('') || '<p class="aide">Pas encore de message.</p>';
    liste.scrollTop = liste.scrollHeight;
  };
  const relire = async () => {
    if (!thread || doc.hidden) return;
    if (Date.now() - debut > 30 * 60e3) { arreter(); box.querySelector('[data-chat-etat]').textContent = 'Actualisation en pause : envoie un message pour la relancer.'; return; }
    try { const d = await appel({ action: 'lamia_fil', thread_id: thread }); dessinerMessages(d.thread?.messages || []); } catch { /* nouvel essai au prochain tour */ }
  };
  const suivre = () => { debut = Date.now(); arreter(); timer = minuterie.set(relire, 8000); };
  const envoyer = async (texte, suite) => {
    const etat = box.querySelector('[data-chat-etat]');
    etat.textContent = 'Envoi…';
    try {
      const d = await appel({ action: 'live_outil_membre_ecrire', ref, texte, direct: true, suite });
      thread = d.thread_id || thread;
      etat.textContent = suite ? 'Envoyé.' : `${prenom || 'La personne'} est prévenu·e${d.telephones ? ` sur ${d.telephones} téléphone${d.telephones > 1 ? 's' : ''}` : ' (pas de notification activée : elle verra le message en ouvrant l’appli)'}.`;
      box.querySelector('[data-chat-debut]').hidden = true; box.querySelector('[data-chat-ecrire]').hidden = false;
      await relire(); suivre();
      return true;
    } catch (err) { etat.textContent = err?.texte || 'Le message n’est pas parti. Réessaie.'; return false; }
  };
  box.addEventListener('click', async (e) => {
    if (e.target.closest('[data-chat-fermer]')) { box.hidden = true; arreter(); return; }
    const go = e.target.closest('[data-chat-commencer]');
    if (go) { go.disabled = true; await envoyer(box.querySelector('[data-chat-premier]').value.trim(), false); go.disabled = false; }
  });
  box.addEventListener('submit', async (e) => {
    e.preventDefault();
    const zone = e.target.elements.texte, texte = zone.value.trim(); if (!texte) return;
    if (await envoyer(texte, true)) zone.value = '';
  });
  return {
    ouvrir(n, nom) {
      ref = n; prenom = nom; thread = null; vus = ''; arreter();
      box.innerHTML = `<header><h2>🔴 En direct avec ${esc(prenom || 'ce membre')} <small>n° ${esc(ref)}</small></h2><button type="button" class="btn btn-line" data-chat-fermer aria-label="Fermer la discussion">✕</button></header>
        <div class="md-chat-fil" data-chat-fil aria-live="polite"><p class="aide">Le premier message lui annonce que tu es en live sur son profil.</p></div>
        <div data-chat-debut><label>Premier message<textarea data-chat-premier rows="3" maxlength="1500">${esc(MESSAGE_DIRECT(prenom))}</textarea></label><button type="button" class="btn md-direct" data-chat-commencer>Prévenir ${esc(prenom || 'la personne')} et commencer</button></div>
        <form data-chat-ecrire hidden><label class="sr-only" for="md-chat-texte">Ton message</label><textarea id="md-chat-texte" name="texte" rows="2" maxlength="1500" placeholder="Ton message en direct…" required></textarea><button type="submit" class="btn md-direct">Envoyer</button></form>
        <p class="aide" data-chat-etat role="status"></p>`;
      box.hidden = false;
      box.querySelector('[data-chat-premier]').focus();
    },
    fermer() { box.hidden = true; arreter(); },
  };
}
