// Lecture factuelle du profil pour Lamia. Aucun contact, nom privé, score ou note
// de modération n'est repris dans le texte qu'elle peut lire ou copier.
const normaliser = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const echapperRegex = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const INCONNUS = new Set(['', '-', '—', '?', 'inconnu', 'inconnue', 'non renseigne', 'non renseignee', 'a renseigner', 'je prefere ne pas dire', 'pas important']);
const objet = (v) => v && typeof v === 'object' && !Array.isArray(v) ? v : {};

function nettoyeur(profil) {
  const identites = [profil.prenom, profil.nom, profil.name, profil.pseudo]
    .filter((v) => typeof v === 'string' && v.trim().length > 1)
    .map((v) => v.trim()).sort((a, b) => b.length - a.length);
  return (value) => {
    if (typeof value !== 'string' && typeof value !== 'number') return '';
    let texte = String(value)
      .replace(/<(script|style|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\b[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+/g, ' ')
      .replace(/\b(?:https?:\/\/|www\.)[^\s<>]+/gi, ' ')
      .replace(/\b(?:tiktok\.com|instagram\.com|facebook\.com|wa\.me)\S*/gi, ' ')
      .replace(/@[\p{L}\p{N}_.-]+/gu, ' ')
      .replace(/\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/gi, ' ')
      .replace(/\+?\d(?:[\s()./-]*\d){7,}/g, ' ')
      .replace(/\b(?:profil|fiche|annonce)\s*n[°o]\s*\d+/gi, ' ');
    for (const nom of identites) {
      const motif = new RegExp(`(^|[^\\p{L}\\p{N}])${echapperRegex(nom)}(?=$|[^\\p{L}\\p{N}])`, 'giu');
      texte = texte.replace(motif, '$1');
    }
    return texte.replace(/\s+/g, ' ').replace(/\s+([,.;!?])/g, '$1').replace(/^[\s,;:.!-]+|[\s,;:.-]+$/g, '').trim();
  };
}

const ponctuer = (v) => /[.!?…]$/.test(v) ? v : `${v}.`;
const ageValide = (v) => (typeof v === 'number' || typeof v === 'string') && String(v).trim() !== '' && Number.isInteger(Number(v)) && Number(v) >= 18 && Number(v) <= 120 ? Number(v) : null;

export function lectureProfil(value = {}) {
  const p = objet(value), m = objet(p.matching), nettoyer = nettoyeur(p);
  const connu = (v) => { const t = nettoyer(v); return INCONNUS.has(normaliser(t)) ? '' : t; };
  const premier = (...valeurs) => valeurs.map(connu).find(Boolean) || '';
  const liste = (...valeurs) => {
    const valeur = valeurs.find((v) => Array.isArray(v) ? v.some((x) => connu(x)) : connu(v));
    return [...new Set((Array.isArray(valeur) ? valeur : [valeur]).map(connu).filter(Boolean))].join(', ');
  };
  const genre = normaliser(p.genre), feminin = genre === 'femme', masculin = genre === 'homme';
  const personne = feminin ? 'Elle' : masculin ? 'Il' : 'Cette personne';
  const age = ageValide(p.age);
  const lieu = [...new Set([premier(p.ville), premier(p.pays)].filter(Boolean))].join(', ');
  const identite = `${feminin ? 'Une femme' : masculin ? 'Un homme' : 'Une personne'}${age ? ` de ${age} ans` : ''}${lieu ? `, qui réside à ${lieu}` : ''}`;
  const presentation = [];
  if (feminin || masculin || age || lieu) presentation.push(ponctuer(identite));

  const situation = premier(m.situation, p.situation);
  if (situation) {
    const s = normaliser(situation);
    const libelle = /^(divorce|divorce\(e\))$/.test(s) ? (feminin ? 'divorcée' : masculin ? 'divorcé' : 'divorcée ou divorcé')
      : /^(veuf|veuve|veuf\/veuve|veuf\(ve\))$/.test(s) ? (feminin ? 'veuve' : masculin ? 'veuf' : 'veuve ou veuf')
      : situation.toLocaleLowerCase('fr-FR');
    presentation.push(ponctuer(`${personne} est ${libelle}`));
  }
  const enfants = normaliser(premier(m.enfants, p.enfants));
  const nombre = Number(m.nbEnfants ?? p.nbEnfants);
  if (enfants === 'non') presentation.push(`${personne} n’a pas d’enfant.`);
  else if (enfants === 'oui') presentation.push(Number.isInteger(nombre) && nombre > 0 && nombre < 30 ? `${personne} a ${nombre} enfant${nombre > 1 ? 's' : ''}.` : `${personne} a des enfants.`);
  const projet = premier(m.desirEnfants, p.desirEnfants);
  if (projet) presentation.push(ponctuer(normaliser(projet) === 'oui' ? `${personne} souhaite avoir des enfants` : normaliser(projet) === 'non' ? `${personne} ne souhaite pas avoir d’enfant` : `Projet d’enfants : ${projet}`));

  for (const [label, texte] of [
    ['Profession', premier(m.profession, p.profession, p.metier)],
    ['Études', premier(m.niveauEtudeDetail, m.niveauEtudeCategorie, p.etudes)],
    ['Origines', liste(m.origineTags, p.origine)],
    ['Religion', normaliser(premier(m.religion, p.religion)) === 'autre' ? premier(m.religionAutre, p.religion_texte) : premier(m.religion, p.religion)],
    ['Pratique', premier(m.pratique, p.pratique)],
  ]) if (texte) presentation.push(ponctuer(`${label} : ${texte}`));
  const traits = liste(m.caracteristiques, p.caracteristiques);
  if (traits) presentation.push(ponctuer(`${personne} se décrit ainsi : ${traits}`));
  const libre = connu(p.profil);
  if (libre) presentation.push(ponctuer(libre));

  const recherche = [];
  const souhait = connu(p.recherche);
  if (souhait) recherche.push(ponctuer(normaliser(souhait) === 'homme' ? 'Recherche un homme' : normaliser(souhait) === 'femme' ? 'Recherche une femme' : `Recherche : ${souhait}`));
  const min = ageValide(p.age_min ?? p.ageMin), max = ageValide(p.age_max ?? p.ageMax);
  if (min && max && min <= max) recherche.push(`Âge recherché : de ${min} à ${max} ans.`);
  else if (min && !max) recherche.push(`Âge recherché : à partir de ${min} ans.`);
  else if (max && !min) recherche.push(`Âge recherché : jusqu’à ${max} ans.`);
  const zoneBrute = [m.zoneGeo, p.secteur, p.zoneGeo].map(nettoyer).find(Boolean) || '';
  const zone = /^(n['’ ]?importe ou|pas important|peu importe|partout)$/.test(normaliser(zoneBrute)) ? 'n’importe où' : connu(zoneBrute);
  const precision = [...new Set([premier(m.paysRechercheDetail, p.paysRechercheDetail), premier(m.regionRechercheDetail, p.regionRechercheDetail)].filter(Boolean))].join(', ');
  if (zone || precision) recherche.push(ponctuer(`Secteur recherché : ${[zone, precision].filter(Boolean).join(' · ')}`));
  const attentes = liste(m.caracteristiquesRecherche, p.caracteristiquesRecherche);
  if (attentes) recherche.push(ponctuer(`Qualités recherchées : ${attentes}`));
  const religionRecherche = premier(m.religionRecherche, p.religion_recherche);
  if (religionRecherche) recherche.push(ponctuer(`Religion recherchée : ${normaliser(religionRecherche) === 'autre' ? premier(m.religionRechercheAutre) || religionRecherche : religionRecherche}`));
  const pratiqueRecherche = premier(m.pratiqueRecherche, p.pratique_recherche);
  if (pratiqueRecherche) recherche.push(ponctuer(`Pratique recherchée : ${pratiqueRecherche}`));
  const resultat = { presentation: presentation.join(' ') || 'Présentation à compléter.', recherche: recherche.join(' ') || 'Recherche à compléter.' };
  return { ...resultat, texte: `${resultat.presentation}\n\n${resultat.recherche}` };
}

const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const disponible = (p) => p && !p.retiree && !p.retire_at && !p.effacement_at && !['retiree', 'supprimee', 'refusee', 'suspendue', 'suspendu'].includes(p.status);

export function rendreLectureProfil(value = {}) {
  const d = objet(value);
  const annonces = (Array.isArray(d.annonces) ? d.annonces : []).filter(disponible);
  const fiches = (Array.isArray(d.fiches) ? d.fiches : []).filter(disponible);
  const profil = annonces.find((p) => p.status === 'publiee') || annonces[0] || fiches[0];
  if (!profil) return '';
  const { presentation, recherche } = lectureProfil(profil);
  return `<section class="tdb-carte lecture-profil" data-lecture-profil aria-label="À lire pendant le live">
  <div class="lecture-profil-entete"><h3>À lire pendant le live</h3><button type="button" class="btn btn-line" data-copier-lecture-profil>Copier la présentation</button></div>
  <div class="lecture-profil-texte"><h4>Présentation</h4><p data-lecture-presentation>${esc(presentation)}</p><h4>Recherche</h4><p data-lecture-recherche>${esc(recherche)}</p></div>
  <p class="aide" role="status" data-lecture-statut></p>
</section>`;
}
