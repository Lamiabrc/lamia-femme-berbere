// La confirmation des informations reste un consentement historique.
// La complétude exige deux fichiers photo distincts, sans dispense ni exception test.
const CHAMPS = 'id,user_id,status,bloque_at,photos_refusees_at,photos_moderation';
const problemePhotos = (a) => Boolean(a.photos_refusees_at || ['avertissement', 'suspendu'].includes(a.photos_moderation?.etat));
const photosDistinctes = (a, fichiers) => [...new Map(fichiers.filter((f) => f.annonce_id === a.id && f.kind === 'photo' && typeof f.storage_path === 'string' && f.storage_path.startsWith(`${a.id}/`)).map((f) => [f.storage_path, f])).values()];
const idsReception = (a) => {
  const p = a.photos_moderation?.reception_photos;
  return p && Number.isFinite(Date.parse(p.verifie_at)) && Array.isArray(p.ids) ? new Set(p.ids) : new Set();
};
export const photosRecues = (a, fichiers) => photosDistinctes(a, fichiers).filter((f) => idsReception(a).has(f.id));

// Appel uniquement depuis la confirmation finale, après vérification Storage.
// Le statut et le marqueur changent ensemble ; un refus arrivé entre-temps gagne.
export async function publierFicheAutomatiquement(a, { call, now = () => new Date() }) {
  if (a.status !== 'a_verifier' || !a.user_id || !Number.isSafeInteger(a.fiche_ref) || a.fiche_ref < 5001 || a.test || a.pause_at || a.bloque_at || problemePhotos(a) || idsReception(a).size < 2) return null;
  const t = now().toISOString();
  const moderation = { ...(a.photos_moderation || {}), activation_fiche: { automatique: true, active_at: t, fiche_ref: a.fiche_ref } };
  const filtre = a.photos_moderation == null ? 'is.null' : `eq.${encodeURIComponent(JSON.stringify(a.photos_moderation))}`;
  const r = await call(`/rest/v1/annonces?id=eq.${a.id}&user_id=eq.${a.user_id}&status=eq.a_verifier&pause_at=is.null&bloque_at=is.null&photos_refusees_at=is.null&photos_moderation=${filtre}`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ status: 'publiee', published_at: a.published_at || t, photos_moderation: moderation, note_lamia: 'Activé automatiquement après confirmation du compte et réception de ses 2 photos.' }),
  });
  if (!r?.ok) throw Error('activation indisponible');
  const rows = await r.json();
  if (!Array.isArray(rows)) throw Error('activation non confirmée');
  return rows.find((row) => row.id === a.id && row.user_id === a.user_id && row.status === 'publiee') || null;
}

export async function enregistrerReceptionPhotos(a, fichiers, { call, read, now = () => new Date() }) {
  const ids = [...new Set(photosDistinctes(a, fichiers).map((f) => f.id))].sort();
  const anciens = [...idsReception(a)].sort();
  if (!ids.length && !a.photos_moderation?.reception_photos) return;
  if (a.photos_moderation?.reception_photos && JSON.stringify(ids) === JSON.stringify(anciens)) return;
  const moderation = { ...(a.photos_moderation || {}), reception_photos: { ids, verifie_at: now().toISOString() } };
  const filtre = a.photos_moderation == null ? 'is.null' : `eq.${encodeURIComponent(JSON.stringify(a.photos_moderation))}`;
  const r = await call(`/rest/v1/annonces?id=eq.${a.id}&photos_moderation=${filtre}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ photos_moderation: moderation }) });
  if (!r?.ok) throw Error('reception non enregistrée');
  const rows = await r.json();
  if (!Array.isArray(rows)) throw Error('reception non confirmée');
  if (!rows.length) {
    const [actuel] = await read(`/rest/v1/annonces?id=eq.${a.id}&select=id,photos_moderation&limit=1`);
    if (!actuel || JSON.stringify([...idsReception(actuel)].sort()) !== JSON.stringify(ids)) throw Error('reception concurrente');
    a.photos_moderation = actuel.photos_moderation;
  } else a.photos_moderation = moderation;
}

export function etatConfirmationFiche(f, annonces = [], fichiers = [], { indisponible = false, effectif = false } = {}) {
  const infos_confirmees = Boolean(f.confirme_at);
  if (indisponible) return { infos_confirmees, photos: { nombre: null, requises: 2, etat: 'indisponibles' }, profil_valide: false, complet: false, confirme: false, a_completer: [] };
  const propres = annonces.filter((a) => f.user_id && a.user_id === f.user_id && ['publiee', 'a_verifier', 'brouillon'].includes(a.status));
  const classes = propres.map((a) => { const declarees = photosDistinctes(a, fichiers), recues = effectif ? declarees : photosRecues(a, fichiers); return { a, nombre: !effectif && recues.length !== declarees.length ? null : Math.min(2, recues.length) }; });
  classes.sort((a, b) => Number(b.nombre >= 2 && !problemePhotos(b.a) && !b.a.bloque_at) - Number(a.nombre >= 2 && !problemePhotos(a.a) && !a.a.bloque_at) || Number(b.a.status === 'publiee') - Number(a.a.status === 'publiee') || b.nombre - a.nombre);
  const meilleur = classes[0];
  if (meilleur?.nombre === null) return { infos_confirmees, photos: { nombre: null, requises: 2, etat: 'reception_a_verifier' }, profil_valide: false, complet: false, confirme: false, a_completer: ['photos_a_verifier'] };
  const nombre = meilleur?.nombre || 0;
  const refus = meilleur && problemePhotos(meilleur.a);
  const complet = Boolean(f.user_id && nombre >= 2 && !refus && !meilleur.a.bloque_at && !f.retire_at && !f.effacement_at && !f.bloque_at);
  const profil_valide = Boolean(complet && meilleur.a.status === 'publiee');
  const etat = refus ? 'a_remplacer' : nombre < 2 ? 'manquantes' : profil_valide ? 'validees' : 'a_verifier';
  return { infos_confirmees, photos: { nombre, requises: 2, etat }, profil_valide, complet, confirme: infos_confirmees && complet,
    a_completer: [...(!f.user_id ? ['compte'] : []), ...(refus ? ['photos_a_remplacer'] : nombre < 2 ? ['photos'] : [])] };
}

export async function etatsConfirmationFiches(fiches, { read, call, effectif = false, enregistrer = false, now, annonceId = null }) {
  if (!fiches.length) return new Map();
  try {
    const users = [...new Set(fiches.map((f) => f.user_id).filter(Boolean))], annonces = [], fichiers = [];
    for (let n = 0; n < users.length; n += 100) annonces.push(...await read(`/rest/v1/annonces?user_id=in.(${users.slice(n, n + 100).join(',')})&status=in.(publiee,a_verifier,brouillon)${annonceId ? `&id=eq.${annonceId}` : ''}&select=${CHAMPS}`));
    for (let n = 0; n < annonces.length; n += 100) fichiers.push(...await read(`/rest/v1/annonce_files?annonce_id=in.(${annonces.slice(n, n + 100).map((a) => a.id).join(',')})&kind=eq.photo&select=id,annonce_id,kind,storage_path,mime`));
    let certains = fichiers;
    if (effectif) {
      certains = [];
      for (const a of annonces) for (const f of photosDistinctes(a, fichiers)) {
        const nom = f.storage_path.slice(a.id.length + 1);
        if (!nom || nom.includes('/')) continue;
        const r = await call('/storage/v1/object/list/annonces', { method: 'POST', body: JSON.stringify({ prefix: `${a.id}/`, search: nom, limit: 100 }) });
        if (!r?.ok) throw Error('storage indisponible');
        const objets = await r.json();
        if (!Array.isArray(objets)) throw Error('storage invalide');
        if (objets.some((o) => o.name === nom && Number(o.metadata?.size) > 0 && /^image\//i.test(String(o.metadata?.mimetype || f.mime || '')))) certains.push(f);
      }
      if (enregistrer) for (const a of annonces) await enregistrerReceptionPhotos(a, certains, { call, read, now });
    }
    return new Map(fiches.map((f) => [f.ref, etatConfirmationFiche(f, annonces, certains, { effectif })]));
  } catch {
    return new Map(fiches.map((f) => [f.ref, etatConfirmationFiche(f, [], [], { indisponible: true })]));
  }
}
