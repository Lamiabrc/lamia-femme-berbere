// Le point de vue de la personne qui a envoyé le cœur.
export function etatCoeurEnvoye(i) {
  if (i.statut === 'dematche' || ['termine', 'au_revoir'].includes(i.etat_affiche?.code)) return { code: 'termine', titre: 'Match terminé', detail: i.etat_affiche?.libelle || 'Votre mise en relation est terminée.' };
  if (i.statut === 'pas_compatible') {
    if (i.fin === 'moi') return { code: 'annule', titre: 'Annulé', detail: 'Tu as retiré cette demande.' };
    if (i.reponse === 'non' || i.fin === 'autre') return { code: 'refuse', titre: 'Refusé', detail: 'La personne a répondu non.' };
    return { code: 'termine', titre: 'Sans suite', detail: 'Cette demande n’est plus disponible.' };
  }
  if (i.statut === 'mis_en_relation') return { code: 'relation', titre: 'Mise en relation', detail: i.etat_affiche?.libelle || 'Ta mise en relation est enregistrée. Retrouve son état dans tes discussions.' };
  if (i.reponse === 'non') return { code: 'refuse', titre: 'Refusé', detail: 'La personne a répondu non.' };
  if (i.reponse === 'oui' || i.reciproque) return { code: 'accepte', titre: 'Accepté', detail: i.statut === 'en_reserve' ? 'Intérêt réciproque, en attente de disponibilité.' : 'Intérêt réciproque, en attente de mise en relation.' };
  return { code: 'attente', titre: 'En attente', detail: i.sans_compte ? 'Cette personne n’a pas encore de compte pour te répondre.' : 'La personne n’a pas encore répondu.' };
}

let numeroCoeur = 0;
/** Le texte reste dans le cœur et est échappé comme tout autre contenu membre. */
export function rendreCoeurAnime(texte = '') {
  const mot = String(texte || '').slice(0, 200);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const id = `coeur-tayri-${++numeroCoeur}`;
  return `<div class="coeur-anime${mot.length > 70 ? ' is-long' : ''}">
    <span class="coeur-anime__etincelle is-un" aria-hidden="true">♥</span><span class="coeur-anime__etincelle is-deux" aria-hidden="true">♥</span>
    <svg class="coeur-anime__dessin" viewBox="0 0 240 220" aria-hidden="true" focusable="false"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b52355"/><stop offset=".55" stop-color="#812867"/><stop offset="1" stop-color="#423274"/></linearGradient></defs><path d="M120 210C98 190 16 144 16 82C16 20 88 8 120 58C152 8 224 20 224 82C224 144 142 190 120 210Z" fill="url(#${id})" stroke="#d5ae59" stroke-width="3"/><path d="M33 76C37 43 70 30 93 47" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="5" stroke-linecap="round"/></svg>
    <span class="coeur-anime__mot">${esc(mot || 'Un cœur pour toi')}</span>
  </div>`;
}
