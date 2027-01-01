// Où la personne veut construire sa vie : une zone large, jamais une ville.
const PROJETS = { France: 'Cherche en France', Algerie: 'Cherche en Algérie', 'Autre que Algerie': 'Cherche hors d’Algérie', Europe: 'Cherche en Europe', Canada: 'Cherche au Canada', USA: 'Cherche aux États-Unis', Amerique: 'Cherche en Amérique', Golfe: 'Cherche dans le Golfe', "N'importe ou": 'Ouvert à tous les pays' };
// Projection publique minimale : aucun texte libre ou fichier personnel transmis.
import { O, lib } from '../content/matching-options.mjs';

const PRESENTATION = 'Une démarche de rencontre sérieuse, en vue du mariage.';
const dateValide = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) && Number.isFinite(Date.parse(v));

export function profilExamine(a) {
  const examen = a?.photos_moderation?.examen_profil;
  return Boolean((examen?.par === 'lamia' && dateValide(examen.at)) || dateValide(a?.identite_verifiee_at));
}

export function apercuPublic(a, date = new Date()) {
  if (!a || a.status !== 'publiee' || a.visible_anonyme !== true || a.anonyme_ok !== true || a.test !== false
      || a.en_match !== false || a.pause_at || a.bloque_at || a.photos_refusees_at || a.discret_at
      || ['averti', 'suspendu'].includes(a.photos_moderation?.etat) || !profilExamine(a)) return null;
  if (!['femme', 'homme'].includes(a.genre) || !Number.isSafeInteger(a.ref) || a.ref <= 0) return null;
  const naissance = new Date(a.birth_date);
  if (!dateValide(a.birth_date) || !Number.isFinite(date.getTime())) return null;
  let age = date.getUTCFullYear() - naissance.getUTCFullYear();
  if (date.getUTCMonth() < naissance.getUTCMonth() || (date.getUTCMonth() === naissance.getUTCMonth() && date.getUTCDate() < naissance.getUTCDate())) age--;
  if (age < 18 || age > 99) return null;
  return { ref: a.ref, genre: a.genre, age,
    pays: O.pays.includes(a.pays) ? lib(a.pays) : 'Pays non précisé',
    projet: Object.hasOwn(PROJETS, a.zone) ? PROJETS[a.zone] : '',
    presentation: PRESENTATION, examine: true, identite_verifiee: dateValide(a.identite_verifiee_at) };
}

export async function lireApercusPublics({ read, now = () => new Date() }) {
  const champs = 'ref,genre,birth_date,pays,status,visible_anonyme,anonyme_ok,test,en_match,pause_at,bloque_at,photos_refusees_at,photos_moderation,identite_verifiee_at,discret_at,zone:matching->>zoneGeo';
  // Badge de l'accueil : nombre réel de profils publiés (sans les comptes de test). Son échec ne cache pas les aperçus.
  const inscrits = read('/rest/v1/annonces?status=eq.publiee&test=eq.false&select=ref&limit=1000').then((l) => (Array.isArray(l) ? l.length : 0)).catch(() => 0);
  const lignes = await read(`/rest/v1/annonces?status=eq.publiee&visible_anonyme=eq.true&anonyme_ok=eq.true&test=eq.false&en_match=eq.false&pause_at=is.null&bloque_at=is.null&photos_refusees_at=is.null&select=${champs}&order=published_at.desc&limit=500`);
  const date = now();
  const annonces = (Array.isArray(lignes) ? lignes : []).map((a) => apercuPublic(a, date)).filter(Boolean);
  return { ok: true, inscrits: await inscrits, annonces, totaux: { femme: annonces.filter((a) => a.genre === 'femme').length, homme: annonces.filter((a) => a.genre === 'homme').length } };
}
