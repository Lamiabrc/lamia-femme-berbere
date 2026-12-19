import { json, isAdmin } from './event-tickets.mjs';

export const CLE_ACCOMPAGNEMENT = 'accompagnement_lamia';
const STATUTS = ['a_voir', 'en_cours', 'propose', 'traite'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHAMPS = 'id,ref,user_id,prenom,genre,birth_date,ville,pays,email,status,pause_at,bloque_at,matching';
export const ACTIONS_ACCOMPAGNEMENT = new Set(['annonce_accompagnement', 'annonce_accompagnement_etat', 'annonce_accompagnement_admin', 'annonce_accompagnement_suivi']);

export function etatAccompagnement(matching) {
  const v = matching?.[CLE_ACCOMPAGNEMENT];
  return {
    actif: v?.actif === true,
    demande_at: typeof v?.demande_at === 'string' && Number.isFinite(Date.parse(v.demande_at)) ? v.demande_at : null,
    statut: STATUTS.includes(v?.statut) ? v.statut : v?.actif === true ? 'a_voir' : null,
  };
}
const objet = (v) => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
export const filtreMatching = (v) => v == null ? 'matching=is.null' : `matching=eq.${encodeURIComponent(JSON.stringify(v))}`;
const majPossible = (a) => ['a_verifier', 'publiee'].includes(a.status) && !a.bloque_at;
function dateMajorite(t) {
  const an = t.getUTCFullYear() - 18, mois = t.getUTCMonth();
  const jour = Math.min(t.getUTCDate(), new Date(Date.UTC(an, mois + 1, 0)).getUTCDate());
  return new Date(Date.UTC(an, mois, jour)).toISOString().slice(0, 10);
}

export async function actionAccompagnement(action, b, { read, call, user, admin, now, ageAu }) {
  const suivi = action === 'annonce_accompagnement_suivi';
  const administration = suivi || action === 'annonce_accompagnement_admin';
  if (administration ? !(admin && isAdmin(user)) : !user?.id || !user?.email) return json({ error: administration ? 'forbidden' : 'login_required' }, administration ? 403 : 401);
  const t = now();
  try {
    // Une mise à jour concurrente du profil ne peut pas être écrasée par ce choix.
    const enregistrer = async (a, etat) => {
      const ancien = objet(a.matching), matching = { ...ancien, [CLE_ACCOMPAGNEMENT]: etat };
      const r = await call(`/rest/v1/annonces?id=eq.${a.id}&user_id=eq.${a.user_id}&${filtreMatching(a.matching)}&select=id,ref,matching`, {
        method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ matching, modifiee_at: t.toISOString() }),
      });
      if (!r.ok) throw new Error('ecriture_indisponible');
      const rows = await r.json();
      if (!Array.isArray(rows) || rows.length !== 1) return json({ error: 'preference_concurrente' }, 409);
      if (rows[0].id !== a.id || JSON.stringify(etatAccompagnement(rows[0].matching)) !== JSON.stringify(etat)) throw new Error('ecriture_non_confirmee');
      return null;
    };

    if (action === 'annonce_accompagnement_admin') {
      if (b.statut !== undefined && !STATUTS.includes(b.statut)) return json({ error: 'bad_request' }, 400);
      const page = b.page === undefined ? 0 : Number(b.page), taille = b.taille === undefined ? 24 : Number(b.taille);
      if (!Number.isSafeInteger(page) || page < 0 || page > 10000 || !Number.isSafeInteger(taille) || taille < 1 || taille > 100) return json({ error: 'bad_request' }, 400);
      const filtre = `matching->${CLE_ACCOMPAGNEMENT}->>actif=eq.true${b.statut ? `&matching->${CLE_ACCOMPAGNEMENT}->>statut=eq.${b.statut}` : ''}`;
      const rows = await read(`/rest/v1/annonces?${filtre}&status=in.(a_verifier,publiee)&bloque_at=is.null&user_id=not.is.null&test=eq.false&birth_date=lte.${dateMajorite(t)}&select=${CHAMPS}&order=matching->${CLE_ACCOMPAGNEMENT}->>demande_at.asc,id.asc&limit=${taille + 1}&offset=${page * taille}`);
      return json({ ok: true, demandes: rows.slice(0, taille).map((a) => ({
        id: a.id, ref: a.ref, prenom: a.prenom || '', age: ageAu(a.birth_date, t), genre: a.genre || '', ville: a.ville || '', pays: a.pays || '', email: a.email || '', profil_statut: a.status, en_pause: Boolean(a.pause_at), accompagnement_lamia: etatAccompagnement(a.matching),
      })), page, taille, suivante: rows.length > taille });
    }

    if (suivi) {
      if (!UUID.test(String(b.id || '')) || !STATUTS.includes(b.statut) || typeof b.demande_at !== 'string' || !Number.isFinite(Date.parse(b.demande_at))) return json({ error: 'bad_request' }, 400);
      const [a] = await read(`/rest/v1/annonces?id=eq.${b.id}&select=${CHAMPS}`);
      if (!a) return json({ error: 'demande_absente' }, 404);
      const avant = etatAccompagnement(a.matching);
      if (!avant.actif || !majPossible(a) || !a.user_id) return json({ error: 'demande_retiree' }, 409);
      if (b.demande_at !== avant.demande_at) return json({ error: 'preference_concurrente' }, 409);
      const etat = { ...avant, statut: b.statut };
      if (avant.statut !== b.statut) { const echec = await enregistrer(a, etat); if (echec) return echec; }
      return json({ ok: true, id: a.id, ref: a.ref, accompagnement_lamia: etat });
    }

    if (action === 'annonce_accompagnement' && typeof b.actif !== 'boolean') return json({ error: 'bad_request' }, 400);
    // Pas de rapprochement par email : seule l'annonce liée au compte authentifié est modifiée.
    const [a] = await read(`/rest/v1/annonces?user_id=eq.${user.id}&status=in.(a_verifier,publiee,refusee)&select=${CHAMPS}&order=submitted_at.desc&limit=1`);
    if (!a) return json({ error: 'pas_de_profil' }, 404);
    if (a.user_id !== user.id) return json({ error: 'forbidden' }, 403);
    const avant = etatAccompagnement(a.matching);
    if (action === 'annonce_accompagnement_etat') return json({ ok: true, ref: a.ref, accompagnement_lamia: avant });
    if (b.actif) {
      const age = ageAu(a.birth_date, t);
      if (age === null || age < 18) return json({ error: 'mineur' }, 403);
      if (!majPossible(a)) return json({ error: 'profil_indisponible' }, 409);
    }
    const etat = b.actif === avant.actif ? avant : b.actif ? { actif: true, demande_at: t.toISOString(), statut: 'a_voir' } : { ...avant, actif: false };
    if (etat !== avant) { const echec = await enregistrer(a, etat); if (echec) return echec; }
    return json({ ok: true, ref: a.ref, accompagnement_lamia: etat });
  } catch { return json({ error: 'temporary_failure' }, 503); }
}
