// Un message envoyé par Lamia doit décrire la personne qui a fait la demande,
// sans recopier son identité, ses coordonnées, ses notes ni ses photos.
export const LIEN_MATCHS_A_RELAYER = '/tableau-de-bord/#matchs-a-relayer';
export const CLE_MATCH_RELAYE = 'match-relaye:';

export const ficheSansCompteActive = (f) => Boolean(f && !f.user_id && f.visible !== false && !f.retire_at && !f.effacement_at && !f.bloque_at && !f.pause_at);
export const demandeActiveARelayer = (i) => Boolean(i && ['a_traiter', 'en_reserve'].includes(i.statut) && i.reponse !== 'non' && !i.annule_motif);
export const demandeurActif = (a) => Boolean(a && a.status === 'publiee' && !a.test && !a.pause_at && !a.bloque_at);

export function descriptionDemandeur(a, { age, sansContact }) {
  const nettoyer = (v, max = 1200) => {
    if (typeof v !== 'string') return '';
    let t = sansContact(v).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
    for (const nom of [a.prenom, a.nom].filter((n) => typeof n === 'string' && n.trim())) {
      const motif = nom.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${motif}(?![\\p{L}\\p{N}])`, 'giu'), '').replace(/\s+/g, ' ').trim();
    }
    return t.slice(0, max);
  };
  const genre = a.genre === 'femme' ? 'une femme' : a.genre === 'homme' ? 'un homme' : 'une personne';
  const n = Number(age);
  const lieu = [nettoyer(a.ville, 100), nettoyer(a.pays, 100)].filter(Boolean).join(', ');
  const debut = `Profil n° ${Number(a.ref)} : ${genre}${Number.isFinite(n) && n >= 18 && n <= 120 ? ` de ${n} ans` : ''}${lieu ? `, qui vit à ${lieu}` : ''}.`;
  const profil = nettoyer(a.profil), recherche = nettoyer(a.recherche);
  return [debut, profil, recherche ? `Ce que cette personne recherche : ${recherche}` : ''].filter(Boolean).join('\n\n');
}

export function presenterDemandeARelayer({ interet, demandeur, cible, contact, lien_fiche, age, sansContact, transmis_at = null }) {
  const description = descriptionDemandeur(demandeur, { age, sansContact });
  return {
    id: interet.id,
    created_at: interet.created_at || null,
    transmis_at,
    demandeur: { ref: demandeur.ref, description },
    cible: { ref: cible.ref, raison: 'sans_compte', reseau: contact.reseau || '', lien: contact.lien || '' },
    lien_fiche,
    message: `Salam ! C’est Lamia. Une personne s’intéresse à ta fiche n° ${cible.ref} sur TAYRI 💌\n\nVoici son profil :\n\n${description}\n\nSi ce profil t’intéresse, valide ta fiche pour lui répondre : ${lien_fiche}\nSi tu n’es plus disponible, dis-le-moi pour que je retire ta fiche.`,
  };
}
