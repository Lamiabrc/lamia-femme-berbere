// Préparation privée pour Lamia. Cette action ne crée ni intérêt, ni accord,
// ni discussion et ne prévient personne : Lamia choisit elle-même quoi envoyer.
import { json, isAdmin } from './event-tickets.mjs';
import { descriptionDemandeur } from './matchs-a-relayer.mjs';

const REF_OUTIL = 5001;
const ESPACE = 'https://lamia-femme-berbere.com/mon-espace/';
const reference = (v) => (typeof v === 'number' || typeof v === 'string' && /^[1-9]\d*$/.test(v)) && Number.isSafeInteger(Number(v)) && Number(v) > 0 && Number(v) <= 2147483647 ? Number(v) : null;

export const numerosManuels = (b) => {
  const a = reference(b?.a), c = reference(b?.b);
  return a && c && a !== c ? [a, c] : null;
};

export async function actionMessageManuelTiktok(b, { admin, user, read, lienFiche, ageAu, sansContact, normLien, now = () => new Date() }) {
  if (!admin || !isAdmin(user)) return json({ error: 'forbidden' }, 403);
  const refs = numerosManuels(b);
  if (!refs) return json({ error: 'numeros_invalides', message: 'Écris deux numéros de profil différents.' }, 400);
  try {
    const profils = await Promise.all(refs.map(async (ref) => {
      const fiche = ref >= REF_OUTIL;
      const champs = fiche
        ? 'ref,user_id,prenom,pseudo,genre,age,ville,pays,profil,recherche,retire_at,effacement_at,bloque_at,pause_at,lien_reseau,matching'
        : 'ref,user_id,prenom,genre,birth_date,ville,pays,profil,recherche,status,bloque_at,pause_at,test,matching';
      const [p] = await read(`/rest/v1/${fiche ? 'profils_outil' : 'annonces'}?ref=eq.${ref}&select=${champs}&limit=1`);
      return p ? { ...p, ref, fiche, age: fiche ? p.age : ageAu(p.birth_date, now()) } : null;
    }));
    if (profils.some((p) => !p)) return json({ error: 'profil_absent', message: 'Un des profils n’existe plus.' }, 404);
    const indisponible = (p) => p.retire_at || p.effacement_at || p.bloque_at || p.pause_at || p.test === true || p.matching?.test === true || !(Number(p.age) >= 18 && Number(p.age) <= 120) || (!p.fiche && !['publiee', 'a_verifier'].includes(p.status));
    if (profils.some(indisponible)) return json({ error: 'profil_indisponible', message: 'Un des profils est indisponible ou sa majorité n’est pas confirmée.' }, 409);
    if (profils[0].user_id && profils[0].user_id === profils[1].user_id) return json({ error: 'numeros_invalides', message: 'Ces deux fiches appartiennent au même compte.' }, 400);

    // Les blocages valent aussi pour les anciennes références du même compte.
    // Lectures strictes : une panne ne permet jamais de préparer le contact.
    const familles = await Promise.all(profils.map(async (p) => {
      if (!p.user_id) return [p.ref];
      const [ann, fiches] = await Promise.all([
        read(`/rest/v1/annonces?user_id=eq.${p.user_id}&select=ref,status,test,bloque_at,pause_at`),
        read(`/rest/v1/profils_outil?user_id=eq.${p.user_id}&select=ref`),
      ]);
      if (ann.some((a) => ['publiee', 'a_verifier'].includes(a.status) && (a.test || a.bloque_at || a.pause_at))) return null;
      return [...new Set([p.ref, ...ann.map((a) => a.ref), ...fiches.map((f) => f.ref)])];
    }));
    if (familles.some((f) => !f)) return json({ error: 'profil_indisponible' }, 409);
    const [a, c] = familles.map((f) => f.join(','));
    const [blocages, dematchs] = await Promise.all([
      read(`/rest/v1/blocages?or=(and(auteur_ref.in.(${a}),cible_ref.in.(${c})),and(auteur_ref.in.(${c}),cible_ref.in.(${a})))&select=id&limit=1`),
      read(`/rest/v1/discussions?and=(or(and(a_ref.in.(${a}),b_ref.in.(${c})),and(a_ref.in.(${c}),b_ref.in.(${a}))),or(dematch_at.not.is.null,close_raison.in.(dematch,bloque,signalee)))&select=id&limit=1`),
    ]);
    if (blocages.length || dematchs.length) return json({ error: 'paire_bloquee', message: 'Ces deux personnes ne peuvent pas être reproposées ensemble.' }, 409);
    const contacts = await read(`/rest/v1/contacts_lamia?ref=in.(${refs.join(',')})&select=ref,reseau,pseudo`);
    const messages = profils.map((p, index) => {
      const autre = profils[1 - index];
      const description = descriptionDemandeur({ ...autre, nom: autre.pseudo }, { age: autre.age, sansContact });
      const lien = p.user_id ? ESPACE : p.fiche ? lienFiche(p.ref) : ESPACE;
      const contact = contacts.find((r) => Number(r.ref) === p.ref && r.reseau === 'tiktok');
      // Aucun pseudo n'est deviné à partir d'un prénom ou du numéro de fiche.
      const candidats = [p.lien_reseau, p.matching?.contactReseau, p.matching?.tiktokLive, contact?.pseudo ? `https://www.tiktok.com/@${contact.pseudo}` : ''];
      const identite = candidats.map((s) => normLien(s)).find((s) => s.startsWith('tiktok:'));
      const tiktok = identite ? `https://www.tiktok.com/@${identite.slice(7)}` : null;
      const texte = `Salam ! C’est Lamia. Pour ta fiche n° ${p.ref}, je te propose de découvrir ce profil sur TAYRI :\n\n${description}\n\nC’est une proposition à confirmer : aucun accord de ta part ni de l’autre personne n’est présumé. Cette préparation ne crée aucune discussion. Si ce profil t’intéresse, réponds-moi pour me le confirmer.\n\n${p.user_id ? 'Tu peux retrouver ton espace personnel ici' : 'Tu peux vérifier et compléter ta propre fiche ici'} : ${lien}\nSi tu n’es plus disponible, dis-le-moi pour que je retire ta fiche.`;
      return { pour: p.ref, texte, tiktok, lien, sans_compte: !p.user_id };
    });
    return json({ ok: true, mode: 'preparation_manuelle', discussion: null, notifications: [], messages });
  } catch {
    return json({ error: 'temporary_failure', message: 'Les profils n’ont pas pu être vérifiés. Réessaie dans un instant.' }, 503);
  }
}
