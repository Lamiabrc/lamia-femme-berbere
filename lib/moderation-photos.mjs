import { createHash, randomUUID } from 'node:crypto';
import { json, isAdmin } from './event-tickets.mjs';
import { correctionPhotosEnCours } from '../content/moderation-photos.mjs';
import { PHOTOS_VUES_AVANT } from './comptes.mjs';
import { etatsConfirmationFiches } from './confirmation-photos.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const texte = (s) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 600);
const cheminSur = (a, p) => typeof p === 'string' && p.startsWith(`${a.id}/`) && !p.includes('..') && !p.includes('%') && /^[\w./-]+$/.test(p) && p.split('/').length === 2;
const activationFicheAutomatique = (a) => {
  const m = a.photos_moderation?.activation_fiche;
  return m?.automatique === true && Number.isSafeInteger(m.fiche_ref) && m.fiche_ref > 0 && Number.isFinite(Date.parse(m.active_at));
};
// La réception des fichiers peut évoluer sans nouvelle révision de contrôle.
// Comparer tout le JSON protège aussi cette preuve contre un écran devenu ancien.
const filtreEtat = (a) => `id=eq.${a.id}&status=eq.${a.status}&photos_moderation=${a.photos_moderation == null ? 'is.null' : `eq.${encodeURIComponent(JSON.stringify(a.photos_moderation))}`}`;

// Une écriture conditionnelle empêche un second clic ou un ancien écran de devenir un second contrôle.
export async function enregistrerModeration(a, row, call, filtre = '') {
  const r = await call(`/rest/v1/annonces?${filtreEtat(a)}${filtre}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) });
  if (!r.ok) throw new Error('moderation_ecriture');
  return (await r.json())[0] || null;
}

export async function retirerPhotos(a, photos, call) {
  if (!photos.length) return;
  if (photos.some((p) => !UUID.test(p.id) || !cheminSur(a, p.storage_path))) throw new Error('photo_invalide');
  // L'API Storage retire aussi le fichier physique. La ligne n'est retirée qu'après son succès.
  const s = await call('/storage/v1/object/annonces', { method: 'DELETE', body: JSON.stringify({ prefixes: photos.map((p) => p.storage_path) }) });
  if (!s.ok) throw new Error('photo_suppression');
  const r = await call(`/rest/v1/annonce_files?annonce_id=eq.${a.id}&kind=eq.photo&id=in.(${photos.map((p) => p.id).join(',')})`, { method: 'DELETE' });
  if (!r.ok) throw new Error('photo_suppression');
}

export async function modererPhotos(b, { admin, user, read, call, now, prevenir }) {
  if (!admin || !isAdmin(user)) return json({ error: 'forbidden' }, 403);
  const ref = Number(b.ref), requete = String(b.requete_id || ''), operation = b.operation;
  if (!Number.isSafeInteger(ref) || ref <= 0 || !UUID.test(requete) || !['avertir', 'suspendre'].includes(operation) || (b.revision != null && !UUID.test(String(b.revision)))) return json({ error: 'bad_request' }, 400);
  const [a] = await read(`/rest/v1/annonces?ref=eq.${ref}&select=*&limit=1`);
  if (!a) return json({ error: 'not_found' }, 404);
  if (!['publiee', 'a_verifier', 'brouillon'].includes(a.status) || a.bloque_at) return json({ error: 'profil_inactif' }, 409);
  const selections = Array.isArray(b.photos) ? b.photos : [];
  if (selections.length > 2 || selections.some((p) => !UUID.test(String(p?.id))) || new Set(selections.map((p) => p.id)).size !== selections.length) return json({ error: 'photo_invalide' }, 400);
  const commande = { operation, immediat: b.immediat === true, commentaire: texte(b.commentaire), photos: selections.map((p) => ({ id: p.id, commentaire: texte(p.commentaire), supprimer: p.supprimer === true })).sort((x, y) => x.id.localeCompare(y.id)) };
  // Plus de commentaire à écrire : message automatique si Lamia n'en met pas.
  if (!commande.commentaire) commande.commentaire = operation === 'suspendre' ? 'Ton profil est masqué : une de tes photos n’est pas acceptée. Remplace-la pour tout débloquer.' : 'Une de tes photos n’est pas acceptée. Remplace-la par une photo nette de toi, visage visible, dans les 24 h.';
  for (const p of commande.photos) if (!p.commentaire) p.commentaire = 'À remplacer : photo nette de toi, visage visible.';
  const empreinte = createHash('sha256').update(JSON.stringify(commande)).digest('hex');
  // Les photos explicitement refusées suspendent immédiatement ce parcours déjà autoactivé.
  // L'empreinte reste celle de la commande d'origine pour reprendre une réponse perdue.
  const refusFiche = activationFicheAutomatique(a) && commande.photos.length > 0;
  const suspendre = operation === 'suspendre' || refusFiche;
  const commentaire = refusFiche && !texte(b.commentaire) ? 'Ton profil est masqué : une de tes photos n’est pas acceptée. Remplace-la pour reprendre les rencontres.' : commande.commentaire;
  let m = a.photos_moderation;
  if (m?.requete_id === requete) {
    if (m.empreinte !== empreinte) return json({ error: 'requete_modifiee' }, 409);
  } else {
    if ((m?.revision || null) !== (b.revision || null) || ((m?.revision || m?.requete_id) && !m.terminee_at)) return json({ error: 'controle_obsolete' }, 409);
    if (operation === 'suspendre' && !refusFiche && m?.etat !== 'avertissement' && b.immediat !== true) return json({ error: 'avertissement_requis' }, 409);
    if (operation === 'avertir' && a.photos_refusees_at && m?.etat !== 'suspendu') return json({ error: 'deja_suspendu' }, 409);
    const files = await read(`/rest/v1/annonce_files?annonce_id=eq.${a.id}&kind=eq.photo&select=id,kind,storage_path,position`);
    if (!commande.photos.length && operation === 'avertir' && !correctionPhotosEnCours(a)) return json({ error: 'selection_requise' }, 400);
    if (commande.photos.some((p) => !files.some((f) => f.id === p.id && f.kind === 'photo' && cheminSur(a, f.storage_path)))) return json({ error: 'photo_invalide' }, 400);
    const cibles = new Map(correctionPhotosEnCours(a) ? m.photos.map((p) => [p.id, p]) : []);
    for (const p of commande.photos) { const f = files.find((f) => f.id === p.id); cibles.set(p.id, { id: p.id, position: f.position, commentaire: p.commentaire, retiree: p.supprimer }); }
    const t = now().toISOString();
    m = { ...(m || {}), revision: randomUUID(), requete_id: requete, empreinte, etat: suspendre || m?.etat === 'suspendu' ? 'suspendu' : 'avertissement',
      averti_at: correctionPhotosEnCours(a) ? m.averti_at : t, controle_at: t, commentaire,
      photos: [...cibles.values()].sort((p, q) => p.position - q.position), retraits: commande.photos.filter((p) => p.supprimer).map((p) => { const f = files.find((f) => f.id === p.id); return { id: f.id, storage_path: f.storage_path }; }),
      status_avant: correctionPhotosEnCours(a) ? m.status_avant : a.status,
      suspendu_at: suspendre ? t : m?.suspendu_at || null, terminee_at: null, notification_at: null };
    const row = { photos_moderation: m, ...(suspendre ? { photos_refusees_at: t, ...(a.status === 'publiee' ? { status: 'a_verifier' } : {}) } : {}) };
    const ecrit = await enregistrerModeration(a, row, call);
    if (!ecrit) return json({ error: 'controle_obsolete' }, 409);
    Object.assign(a, row);
  }
  // Même requête après réponse perdue : reprendre seulement les retraits interrompus.
  if (!m.terminee_at) {
    try { await retirerPhotos(a, m.retraits || [], call); }
    catch { return json({ error: 'photo_suppression', message: 'Le contrôle est enregistré. Réessaie pour terminer le retrait des photos.', reprise: true }, 502); }
    const suivant = { ...m, terminee_at: now().toISOString() };
    const ecrit = await enregistrerModeration(a, { photos_moderation: suivant }, call, '&photos_moderation->>terminee_at=is.null');
    if (ecrit) { m = suivant; a.photos_moderation = m; }
    else { const [frais] = await read(`/rest/v1/annonces?ref=eq.${ref}&select=*&limit=1`); if (frais?.photos_moderation?.requete_id !== requete) return json({ error: 'controle_obsolete' }, 409); Object.assign(a, frais); m = a.photos_moderation; }
  }
  // Un seul gagnant revendique l'envoi. Le commentaire reste toujours lisible dans l'espace membre.
  if (!m.notification_at) {
    const suivant = { ...m, notification_at: now().toISOString() };
    const ecrit = await enregistrerModeration(a, { photos_moderation: suivant }, call, '&photos_moderation->>notification_at=is.null');
    if (ecrit) {
      const notes = m.photos.map((p) => `Photo ${p.position} : ${p.commentaire || 'à remplacer'}`).join('\n');
      await prevenir(a, { titre: m.etat === 'suspendu' ? 'Tes photos restent à corriger' : 'Un mot de Lamia sur tes photos',
        texte: `${m.commentaire}\n${notes}\n${m.etat === 'suspendu' ? 'Ton profil n’est plus montré aux autres et tu ne peux plus répondre. Tu peux te connecter et envoyer tes nouvelles photos ; Lamia les examine avant de remettre ton profil en ligne.' : 'Merci de remplacer les photos signalées dans les 24 h. Ton profil reste actif pendant ce temps. Passé ce délai, il sera masqué aux autres jusqu’au remplacement et à l’examen de Lamia.'}`,
        bouton: 'Corriger mes photos', lien: '/mon-espace/#photos', pied: 'Tes photos restent privées.' }).catch(() => {});
    }
  }
  return json({ ok: true, ref, etat: m.etat, effacees: (m.retraits || []).length });
}

// Appelée seulement après lecture des objets réellement présents dans Storage.
export async function constaterRemplacement(a, files, { call, now }) {
  const m = a.photos_moderation;
  if (!correctionPhotosEnCours(a) || !m.terminee_at || files.filter((f) => f.kind === 'photo').length < 2 || m.photos.some((p) => files.some((f) => f.id === p.id))) return null;
  const row = { photos_moderation: { ...m, revision: randomUUID(), etat: 'corrige', corrige_at: now().toISOString(), retraits: [] } };
  // Lever seulement la restriction créée par ce contrôle ; préserver pause, retrait et blocage.
  if (m.etat === 'suspendu' && a.photos_refusees_at && Number.isFinite(Date.parse(m.suspendu_at)) && new Date(a.photos_refusees_at).getTime() === Date.parse(m.suspendu_at)) {
    row.photos_refusees_at = null;
    // Les nouvelles photos retournent dans la file de Lamia ; leur réception ne republie pas le profil.
  }
  return enregistrerModeration(a, row, call);
}

const UNE_JOURNEE = 24 * 3600e3;
// « Photos OK » : Lamia a vu les photos. Rien n'est envoyé au membre. Les photos ajoutées ensuite seront à revoir.
export async function validerPhotos(b, { admin, user, read, call, now }) {
  if (!admin || !isAdmin(user)) return json({ error: 'forbidden' }, 403);
  const ref = Number(b.ref);
  if (!Number.isSafeInteger(ref) || ref <= 0) return json({ error: 'bad_request' }, 400);
  const [a] = await read(`/rest/v1/annonces?ref=eq.${ref}&select=*&limit=1`);
  if (!a) return json({ error: 'not_found' }, 404);
  if (!['publiee', 'a_verifier', 'brouillon'].includes(a.status) || a.bloque_at) return json({ error: 'profil_inactif' }, 409);
  if (activationFicheAutomatique(a)) {
    try {
      const controle = (await etatsConfirmationFiches([{ ref: a.photos_moderation.activation_fiche.fiche_ref, user_id: a.user_id }], { read, call, effectif: true, enregistrer: true, now, annonceId: a.id })).values().next().value;
      if (!controle || controle.photos.nombre === null) return json({ error: 'temporary_failure' }, 503);
      if (controle.photos.nombre < 2) return json({ error: 'photos_requises', photos: controle.photos }, 409);
      // La preuve a pu changer le JSON : repartir de la version confirmée avant le CAS.
      const [actuel] = await read(`/rest/v1/annonces?id=eq.${a.id}&select=*&limit=1`);
      if (!actuel) return json({ error: 'temporary_failure' }, 503);
      if (!['publiee', 'a_verifier', 'brouillon'].includes(actuel.status) || actuel.bloque_at) return json({ error: 'profil_inactif' }, 409);
      Object.assign(a, actuel);
    } catch { return json({ error: 'temporary_failure' }, 503); }
  }
  const m = a.photos_moderation || {}, t = now().toISOString();
  // Lamia peut changer d'avis pendant un avertissement : toutes les photos acceptées, l'avertissement s'arrête (15 déc. 2026).
  const row = { photos_moderation: { ...m, revision: randomUUID(), etat: 'valide', valide_at: t, retraits: [], terminee_at: m.terminee_at || t } };
  // Photos validées malgré une suspension : on la lève, comme après un remplacement.
  if (m.etat === 'suspendu' && a.photos_refusees_at && new Date(a.photos_refusees_at).getTime() === Date.parse(m.suspendu_at)) {
    row.photos_refusees_at = null;
    if (a.status === 'a_verifier' && m.status_avant === 'publiee') row.status = 'publiee';
  }
  const ecrit = await enregistrerModeration(a, row, call);
  if (!ecrit) return json({ error: 'controle_obsolete' }, 409);
  return json({ ok: true, ref, etat: 'valide' });
}

// File d'attente de Lamia : membres dont des photos n'ont pas encore été regardées (liens privés d'une heure).
export function photosNonVues(a, files) {
  const vu = a.photos_moderation?.valide_at || PHOTOS_VUES_AVANT;
  return files.filter((f) => f.kind === 'photo' && String(f.created_at || '') > vu);
}

// Passage automatique : 24 h après « À corriger », sans remplacement, le profil est masqué (suspension partielle).
export async function suspendreEnRetard({ read, call, now, prevenir }) {
  const lim = now().getTime() - UNE_JOURNEE;
  const lignes = await read('/rest/v1/annonces?photos_moderation->>etat=eq.avertissement&photos_refusees_at=is.null&bloque_at=is.null&status=in.(publiee,a_verifier)&select=*&limit=50');
  let n = 0;
  for (const a of lignes) {
    const m = a.photos_moderation;
    if (!m?.terminee_at || !(Date.parse(m.averti_at) <= lim)) continue;
    const files = await read(`/rest/v1/annonce_files?annonce_id=eq.${a.id}&kind=eq.photo&select=id,kind,storage_path,position,created_at`);
    // Photos déjà remplacées : pas de suspension, on constate simplement le remplacement.
    if (await constaterRemplacement(a, files, { call, now }).catch(() => null)) continue;
    const t = now().toISOString();
    const suivant = { ...m, revision: randomUUID(), etat: 'suspendu', suspendu_at: t, auto: true, notification_at: t };
    const ecrit = await enregistrerModeration(a, { photos_moderation: suivant, photos_refusees_at: t, ...(a.status === 'publiee' ? { status: 'a_verifier' } : {}) }, call).catch(() => null);
    if (!ecrit) continue;
    await prevenir(a, { titre: '{A}, ton profil est masqué pour le moment', texte: 'Les 24 h sont passées et tes photos n’ont pas été remplacées. Ton profil n’est plus montré aux autres et tu ne peux plus répondre. Tu peux te connecter : dès que tes photos sont remplacées, tout revient automatiquement.', bouton: 'Remplacer mes photos', lien: '/mon-espace/#photos', pied: 'Tes photos restent privées.' }).catch(() => {});
    n += 1;
  }
  return n;
}
