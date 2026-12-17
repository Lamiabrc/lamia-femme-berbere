// Vue de pilotage réservée à Lamia : événements et compteurs, sans échanges privés.
import { JALONS, PREPA, TYPES_ACTIVITE } from './couple.mjs';

const JOUR = 86400e3;
const PAGE = 500;
const MAX_LIGNES = 20000;
const erreur = (code) => Object.assign(new Error(code), { code });
const iso = (valeur) => {
  const t = Date.parse(valeur || '');
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};

async function lirePages(read, chemin) {
  const resultat = [];
  for (let offset = 0; offset <= MAX_LIGNES; offset += PAGE) {
    const lignes = await read(`${chemin}&limit=${PAGE}&offset=${offset}`);
    if (!Array.isArray(lignes)) throw erreur('couples_indisponibles');
    if (resultat.length + lignes.length > MAX_LIGNES) throw erreur('couples_limite');
    resultat.push(...lignes);
    if (lignes.length < PAGE) return resultat;
  }
  throw erreur('couples_limite');
}

async function selectionnerCouplesADeux(read, page, taille) {
  const qualifies = [], debut = page * taille, necessaires = debut + taille + 1;
  // PostgREST ne filtre pas le nombre de membres d'une relation embarquée.
  // On parcourt donc les métadonnées par lots, puis on pagine les vrais duos.
  // Les invitations ne consomment aucune place dans les pages administratrices.
  for (let offset = 0; offset < MAX_LIGNES; offset += PAGE) {
    const lignes = await read(`/rest/v1/couples?select=id,created_at,couple_membres!inner(user_id)&order=created_at.desc,id.asc&limit=${PAGE}&offset=${offset}`);
    if (!Array.isArray(lignes) || lignes.length > PAGE) throw erreur('couples_indisponibles');
    for (const c of lignes) {
      if (!Array.isArray(c.couple_membres) || c.couple_membres.some((m) => !/^[\da-f-]{36}$/i.test(m?.user_id || ''))) throw erreur('couples_indisponibles');
      if (new Set(c.couple_membres.map((m) => m.user_id)).size === 2) qualifies.push({ id: c.id, created_at: c.created_at });
    }
    if (qualifies.length >= necessaires || lignes.length < PAGE) return { selection: qualifies.slice(debut, debut + taille), suite: qualifies.length > debut + taille };
  }
  // Ne jamais annoncer une liste vide ou une dernière page sur un scan incomplet.
  throw erreur('couples_limite');
}

export async function chargerCouplesPilotage({ read, now = () => new Date() }, options = {}) {
  const page = options.page ?? 0, taille = options.taille ?? 24;
  if (!Number.isInteger(page) || page < 0 || page > 10000 || !Number.isInteger(taille) || taille < 1 || taille > 50) throw erreur('bad_request');
  const t = now(), genereLe = t.toISOString();
  const depuis7j = new Date(t.getTime() - 7 * JOUR).toISOString();
  const depuis30j = new Date(t.getTime() - 30 * JOUR).toISOString();
  // Pas d'annonce exigée : deux comptes peuvent former un couple sans utiliser
  // les rencontres. Les identifiants lus pour compter ne sont jamais exportés.
  const { selection, suite } = await selectionnerCouplesADeux(read, page, taille);
  const base = { ok: true, version: 1, genere_le: genereLe, jours_observation: 30, page, taille, suite };
  if (!selection.length) return { ...base, couples: [] };
  const ids = selection.map((c) => c.id).filter((id) => /^[\da-f-]{36}$/i.test(id));
  if (ids.length !== selection.length) throw erreur('couples_indisponibles');
  const filtre = `couple_id=in.(${ids.join(',')})`;
  const [membres, recentes, jalons, demandes, planning, realisees] = await Promise.all([
    lirePages(read, `/rest/v1/couple_membres?${filtre}&select=couple_id,user_id,prenom,joined_at&order=couple_id.asc,user_id.asc`),
    // On ne lit même pas le titre : une météo, une réponse ou un mot doux ne
    // sortent jamais vers l'administration, et les gestes « pour moi » sont exclus.
    lirePages(read, `/rest/v1/couple_activites?${filtre}&visibilite=eq.nous&created_at=gte.${depuis30j}&select=id,couple_id,type,created_at,fait_at&order=created_at.desc,id.asc`),
    lirePages(read, `/rest/v1/couple_activites?${filtre}&visibilite=eq.nous&type=in.(jalon,prepa)&select=id,couple_id,type,titre,quand,created_at&order=created_at.desc,id.asc`),
    // fait_at prouve un « oui ». Le message de la demande n'est pas nécessaire.
    lirePages(read, `/rest/v1/couple_activites?${filtre}&visibilite=eq.nous&type=eq.demande&select=id,couple_id,fait_at,created_at&order=created_at.desc,id.asc`),
    lirePages(read, `/rest/v1/couple_activites?${filtre}&visibilite=eq.nous&type=in.(${Object.keys(TYPES_ACTIVITE).join(',')})&fait_at=is.null&quand=gte.${genereLe}&select=id,couple_id,quand&order=quand.asc,id.asc`),
    // Un moment peut avoir été préparé il y a plusieurs mois et coché hier.
    lirePages(read, `/rest/v1/couple_activites?${filtre}&visibilite=eq.nous&type=in.(${Object.keys(TYPES_ACTIVITE).join(',')})&fait_at=gte.${depuis7j}&select=id,couple_id,fait_at&order=fait_at.desc,id.asc`),
  ]);
  const users = [...new Set(membres.map((m) => m.user_id))];
  const annonces = [], fiches = [];
  for (let i = 0; i < users.length; i += 100) {
    const us = users.slice(i, i + 100).filter((id) => /^[\da-f-]{36}$/i.test(id));
    if (us.length !== users.slice(i, i + 100).length) throw erreur('couples_indisponibles');
    const [a, f] = await Promise.all([
      lirePages(read, `/rest/v1/annonces?user_id=in.(${us.join(',')})&select=user_id,ref,test&order=ref.asc`),
      lirePages(read, `/rest/v1/profils_outil?user_id=in.(${us.join(',')})&select=user_id,ref&order=ref.asc`),
    ]);
    annonces.push(...a); fiches.push(...f);
  }
  const couples = selection.map((c) => {
    const gens = [...new Map(membres.filter((m) => m.couple_id === c.id).map((m) => [m.user_id, m])).values()];
    const actes = recentes.filter((a) => a.couple_id === c.id && a.visibilite !== 'moi');
    const dernieres = actes.map((a) => iso(a.created_at)).filter(Boolean).sort().reverse();
    const semaine = actes.filter((a) => iso(a.created_at) >= depuis7j && iso(a.created_at) <= genereLe);
    const jal = jalons.filter((a) => a.couple_id === c.id && a.visibilite !== 'moi');
    const dates = {};
    for (const a of jal.filter((x) => x.type === 'jalon')) {
      if (Object.hasOwn(JALONS, a.titre) && !Object.hasOwn(dates, a.titre) && iso(a.quand)) dates[a.titre] = iso(a.quand).slice(0, 10);
    }
    const prepa = new Set(jal.filter((a) => a.type === 'prepa' && Object.hasOwn(PREPA, a.titre)).map((a) => a.titre));
    const demande = demandes.find((a) => a.couple_id === c.id && a.visibilite !== 'moi');
    const avenir = planning.filter((a) => a.couple_id === c.id && a.visibilite !== 'moi' && iso(a.quand) >= genereLe);
    const duo = gens.length >= 2;
    const statut = !duo ? 'invitation' : iso(demande?.fait_at) ? 'fiances' : 'en_couple';
    return {
      id: c.id, cree_le: iso(c.created_at), statut,
      membres: gens.map((m) => {
        const ann = annonces.filter((a) => a.user_id === m.user_id);
        const refs = [...new Set([...ann, ...fiches.filter((f) => f.user_id === m.user_id)].map((a) => a.ref).filter((r) => Number.isSafeInteger(r) && r > 0))];
        return { prenom: String(m.prenom || 'Partenaire').slice(0, 60), refs, sans_profil_rencontre: !refs.length, rejoint_le: iso(m.joined_at), test: ann.length > 0 && ann.every((a) => a.test === true) };
      }),
      derniere_activite_le: dernieres[0] || null,
      activites_7j: semaine.length,
      activites_30j: actes.length,
      planning: { a_venir: avenir.length, prochaine_le: iso(avenir[0]?.quand), faites_7j: realisees.filter((a) => a.couple_id === c.id && a.visibilite !== 'moi' && iso(a.fait_at) >= depuis7j && iso(a.fait_at) <= genereLe).length },
      jalons: dates, preparation_faites: prepa.size,
      demande_en_cours: duo && Boolean(demande) && !iso(demande.fait_at),
      // Une date de mariage planifiée ne suffit pas à affirmer qu'ils sont mariés.
      alertes: [!duo ? 'partenaire_attendu' : null, duo && !semaine.length ? 'sans_activite_7j' : null].filter(Boolean),
    };
  });
  // Un membre peut aussi avoir quitté l'espace entre les deux lectures.
  return { ...base, couples: couples.filter((c) => c.membres.length === 2) };
}
