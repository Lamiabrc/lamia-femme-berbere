const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ERREURS = {
  forbidden: 'Reconnecte-toi avec ton compte administratrice.',
  journal_indisponible: 'Le journal n’a pas pu être confirmé. Actualise la prévisualisation avant de continuer.',
  campagne_incompatible: 'Le contenu enregistré de cette campagne diffère. Aucun nouvel envoi n’est autorisé.',
  push_non_configure: 'La configuration Push existante est indisponible. Aucun envoi effectué.',
  identites_indisponibles: 'Les comptes destinataires n’ont pas pu être vérifiés. Réessaie la prévisualisation.',
};
export function rendreBilanNotification(c) {
  if (!c?.existe) return '<p>Cette campagne n’a pas encore commencé.</p>';
  return `<p>Audience enregistrée : <strong>${esc(c.total)} appareils, ${esc(c.comptes)} comptes</strong>.</p><ul>
    <li>${esc(c.acceptee)} accepté(s) par le service Push</li><li>${esc(c.a_traiter)} restant(s) à traiter</li>
    <li>${esc(c.echec)} échec(s) confirmé(s), ${esc(c.expiree)} abonnement(s) expiré(s), ${esc(c.ignoree)} devenu(s) non admissible(s)</li>
    <li>${esc(c.en_cours)} en cours ou à vérifier, ${esc(c.incertaine)} résultat(s) réseau incertain(s)</li></ul>
    <p class="aide">L’acceptation par le service Push ne prouve ni l’affichage ni la lecture. Les résultats incertains et les envois déjà acceptés ne sont pas renvoyés automatiquement.</p>`;
}
export function monterNotificationParcours({ appel, racine = document, confirmer = (t) => window.confirm(t) }) {
  const carte = racine.querySelector('[data-notification-parcours]');
  if (!carte) return { effacer() {} };
  const $ = (s) => carte.querySelector(s);
  let apercu = null, occupe = false, generation = 0;
  const regler = () => {
    carte.setAttribute('aria-busy', String(occupe));
    $('[data-notif-parcours-apercu]').disabled = occupe;
    $('[data-notif-parcours-envoi]').disabled = occupe || !apercu?.push_configure || !(apercu.campagne?.existe ? apercu.campagne.a_traiter : apercu.audience?.appareils);
    $('[data-notif-parcours-reessayer]').hidden = !(apercu?.campagne?.echec > 0);
    $('[data-notif-parcours-reessayer]').disabled = occupe;
  };
  const dire = (texte) => { $('[data-notif-parcours-statut]').textContent = texte; };
  const afficher = () => {
    const n = apercu.notification, a = apercu.audience;
    $('[data-notif-parcours-contenu]').innerHTML = `<h3>${esc(n.titre)}</h3><p>${esc(n.texte)}</p><p><a href="${esc(n.lien)}" target="_blank" rel="noopener">Vérifier le lien vers le choix du parcours</a></p>
      <p>Admissibles actuellement : <strong>${esc(a.appareils)} appareils, ${esc(a.comptes)} comptes</strong>.</p>
      <p class="aide">Notifications Push acceptées, actus autorisées ; comptes administrateurs, modérateurs, tests et couples connus exclus. Aucun filtre de paiement, aucun email.</p>
      ${Object.keys(a.exclus || {}).length ? `<p class="aide">Exclusions par appareil : ${Object.entries(a.exclus).map(([k, v]) => `${esc(k)} : ${esc(v)}`).join(' · ')}</p>` : ''}
      ${rendreBilanNotification(apercu.campagne)}`;
    regler();
  };
  async function charger() {
    if (occupe) return;
    const g = ++generation; occupe = true; regler(); dire('Vérification des destinataires et du journal…');
    try {
      const r = await appel({ action: 'annonce_parcours_push_apercu' });
      if (g !== generation) return;
      if (r?.ok !== true || !r.notification || !r.audience || !r.campagne) throw new Error('apercu');
      apercu = r; afficher(); dire('Prévisualisation prête. Aucune notification envoyée.');
    } catch (e) { if (g === generation) { apercu = null; dire(ERREURS[e.code] || 'La prévisualisation est indisponible. Aucun nouvel envoi lancé.'); } }
    finally { if (g === generation) { occupe = false; regler(); } }
  }
  async function envoyer(reessayer = false) {
    if (occupe || !apercu?.push_configure) return;
    const n = apercu.notification;
    if (!confirmer(`${reessayer ? 'Réessayer un lot des échecs confirmés' : 'Envoyer cette campagne aux destinataires admissibles'} ?\n\n${n.titre}\n${n.texte}\n${n.lien}\n\nAucun email. Les envois déjà acceptés sont ignorés.`)) return;
    const g = ++generation; occupe = true; regler();
    try {
      do {
        dire(reessayer ? 'Reprise d’un lot d’échecs confirmés…' : 'Envoi de la campagne par lots…');
        const r = await appel({ action: 'annonce_parcours_push_envoyer', confirmer: n.id, reessayer });
        if (g !== generation) return;
        if (r?.ok !== true || !r.campagne) throw new Error('envoi');
        apercu.campagne = r.campagne; afficher();
        if (reessayer || !r.lot || !r.campagne.a_traiter) break;
      } while (g === generation);
      dire('Journal actualisé. Consulte les acceptations et les résultats à vérifier ci-dessus.');
    } catch (e) { if (g === generation) dire(ERREURS[e.code] || 'Le résultat de ce lot n’est pas confirmé. Actualise la prévisualisation ; aucun renvoi automatique de ce lot.'); }
    finally { if (g === generation) { occupe = false; regler(); } }
  }
  $('[data-notif-parcours-apercu]').addEventListener('click', charger);
  $('[data-notif-parcours-envoi]').addEventListener('click', () => envoyer());
  $('[data-notif-parcours-reessayer]').addEventListener('click', () => envoyer(true));
  regler();
  return { charger, effacer() { generation += 1; apercu = null; occupe = false; $('[data-notif-parcours-contenu]').innerHTML = ''; dire(''); regler(); } };
}
