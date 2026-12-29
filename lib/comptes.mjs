// Les comptes du site, vus et gérés par Lamia depuis son tableau de bord (onglet « Comptes »).
// Chaque compte : son profil (prénom, genre, date de naissance, ville…), ses inscriptions aux soirées,
// ses annonces et ses fiches de l'outil. Réservé au rôle admin (vérifié dans handleAdmin avant l'appel).
import { etatConfirmationFiche, photosRecues } from './confirmation-photos.mjs';

const UUID = /^[0-9a-f-]{36}$/i;
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
export const GENRES = ['femme', 'homme'];
export const STATUTS_PROFIL = ['draft', 'active', 'paused', 'suspended'];
const STATUTS_INSCRIPTION = ['registered', 'cancelled'];

// Une date de naissance AAAA-MM-JJ réelle, entre 18 et 110 ans.
export function dateNaissance(v, now = new Date()) {
  const s = clean(v, 10);
  if (!s) return { ok: true, value: null };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return { ok: false };
  const d = new Date(`${s}T12:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return { ok: false };
  const age = (now.getTime() - d.getTime()) / (365.25 * 864e5);
  if (age < 18 || age > 110) return { ok: false };
  return { ok: true, value: s };
}

// Ce que Lamia peut modifier dans un profil. Seuls les champs envoyés changent.
export function profilPropre(b, now = new Date()) {
  const p = {};
  if ('real_first_name' in b) p.real_first_name = clean(b.real_first_name, 60) || null;
  if ('display_name' in b) p.display_name = clean(b.display_name, 60) || null;
  if ('city' in b) p.city = clean(b.city, 80) || null;
  if ('country' in b) p.country = clean(b.country, 80) || null;
  if ('gender' in b) {
    const g = clean(b.gender, 10);
    if (g && !GENRES.includes(g)) return { erreur: 'genre' };
    p.gender = g || null;
  }
  if ('profile_status' in b) {
    const s = clean(b.profile_status, 12);
    if (!STATUTS_PROFIL.includes(s)) return { erreur: 'statut' };
    p.profile_status = s;
  }
  if ('birth_date' in b) {
    const d = dateNaissance(b.birth_date, now);
    if (!d.ok) return { erreur: 'naissance' };
    p.birth_date = d.value;
  }
  return { profil: p };
}

// 23 nov. 2026 (Lamia) : chaque compte a UN état clair — validé, en cours, ou en attente d'une action précise du membre.
export const ETATS_COMPTE = {
  valide: 'Validé', photos_a_valider: 'Photo à valider par toi', att_email: 'Attend : confirmer son e-mail', att_profil: 'Attend : créer son profil', att_photos: 'Attend : ses 2 photos',
  att_fiche: 'Attend : confirmer sa fiche du live', att_corriger_photos: 'Attend : corriger ses photos', suspendu_photos: 'Suspendu (photos)',
  en_cours: 'En cours : profil à vérifier', photos_indisponibles: 'Photos : vérification indisponible', photos_reception_a_verifier: 'Réception des photos à vérifier', pause: 'En pause', retire: 'Retiré ou bloqué', admin: 'Toi (admin)',
};
// Code couleur de la carte (Lamia, 23 nov. 2026) : vert tout est bon, jaune photo à valider (la personne peut swiper), bleu attend le membre, rouge suspendu ou bloqué, gris en pause.
export const COULEUR_ETAT = { valide: 'vert', photos_a_valider: 'jaune', att_email: 'bleu', att_profil: 'bleu', att_photos: 'bleu', att_fiche: 'bleu', att_corriger_photos: 'bleu', en_cours: 'bleu', photos_indisponibles: 'gris', photos_reception_a_verifier: 'gris', suspendu_photos: 'rouge', retire: 'rouge', pause: 'gris', admin: 'gris' };
// Les photos mises en ligne avant cette date sont considérées comme déjà vues : seules les nouvelles sont à valider.
export const PHOTOS_VUES_AVANT = '2026-11-23T14:00:00Z';
export function etatCompte({ admin, emailConfirme, vraies, src, ann, fiche, nbPhotos, photosAValider = false, photosDisponibles = true, receptionPhotosVerifiee = true }) {
  if (admin) return 'admin';
  if (src?.bloque_at || (!vraies.length && ann.some((a) => a.status === 'retiree' || a.bloque_at))) return 'retire';
  if (!vraies.length) {
    if (fiche?.ref) return fiche.bloque_at || fiche.retire_at ? 'retire' : fiche.pause_at ? 'pause' : !emailConfirme ? 'att_email' : !photosDisponibles ? 'photos_indisponibles' : fiche.confirme_at ? 'att_photos' : 'att_fiche';
    return emailConfirme ? 'att_profil' : 'att_email';
  }
  if (src.photos_refusees_at) return 'suspendu_photos';
  if (src.photos_moderation?.etat === 'avertissement') return 'att_corriger_photos';
  if (src.pause_at) return 'pause';
  if (!emailConfirme) return 'att_email';
  if (!photosDisponibles) return 'photos_indisponibles';
  if (!receptionPhotosVerifiee) return 'photos_reception_a_verifier';
  if (nbPhotos < 2) return 'att_photos';
  if (src.status === 'a_verifier') return 'en_cours';
  return photosAValider ? 'photos_a_valider' : 'valide';
}

// Assemble la fiche de chaque compte à partir des tables.
export function assembler({ users, profils, inscriptions, soirees, annonces, fiches, testeurs = [], relances = [], photos = [] }) {
  const photosDisponibles = Array.isArray(photos);
  if (!photosDisponibles) photos = [];
  photos = [...new Map(photos.filter((f) => f.kind === 'photo' && typeof f.storage_path === 'string' && f.storage_path.startsWith(`${f.annonce_id}/`)).map((f) => [f.storage_path, f])).values()];
  const nbPh = photos.reduce((m, f) => m.set(f.annonce_id, (m.get(f.annonce_id) || 0) + 1), new Map());
  const derniere = photos.reduce((m, f) => { if (String(f.created_at || '') > (m.get(f.annonce_id) || '')) m.set(f.annonce_id, f.created_at); return m; }, new Map());
  const rel = new Map(relances.map((r) => [r.user_id, r.envoyee_at]));
  const test = new Map(testeurs.map((t) => [t.user_id, t]));
  const ev = new Map(soirees.map((e) => [e.id, e]));
  const parUser = (list, key = 'user_id') => list.reduce((m, x) => { if (x[key]) { if (!m.has(x[key])) m.set(x[key], []); m.get(x[key]).push(x); } return m; }, new Map());
  const prof = new Map(profils.map((p) => [p.user_id, p]));
  const ins = parUser(inscriptions), fic = parUser(fiches);
  const annUser = parUser(annonces);
  const annMail = annonces.reduce((m, a) => { const k = String(a.email || '').toLowerCase(); if (k) { if (!m.has(k)) m.set(k, []); m.get(k).push(a); } return m; }, new Map());
  return users.map((u) => {
    const p = prof.get(u.id) || null;
    const mail = String(u.email || '').toLowerCase();
    const ann = [...new Map([...(annUser.get(u.id) || []), ...(annMail.get(mail) || [])].map((a) => [a.ref, a])).values()];
    const vraies = ann.filter((a) => !a.test && ['publiee', 'a_verifier'].includes(a.status));
    const src = vraies.find((a) => a.status === 'publiee') || vraies[0] || {};
    const fiche = (fic.get(u.id) || []).find((f) => !f.retire_at) || {};
    const declarees = nbPh.get(src.id) || 0, recues = fiche.ref || src.fiche_ref ? photosRecues(src, photos).length : declarees;
    const controle = { admin: u.app_metadata?.role === 'admin', emailConfirme: Boolean(u.email_confirmed_at), vraies, src: vraies.length ? src : null, ann, fiche, nbPhotos: recues, photosDisponibles, receptionPhotosVerifiee: recues === declarees, photosAValider: (derniere.get(src.id) || '') > (src.photos_moderation?.valide_at || PHOTOS_VUES_AVANT) };
    return {
      id: u.id,
      email: u.email || null,
      cree_le: u.created_at || null,
      // Vraie dernière visite (29 déc. 2026) : la connexion reste ouverte, donc on prend aussi la dernière ouverture de l'appli.
      vu_le: [u.last_sign_in_at, ...ann.map((a) => a.vu_at)].filter(Boolean).sort().at(-1) || null,
      email_confirme: Boolean(u.email_confirmed_at),
      admin: u.app_metadata?.role === 'admin',
      source: u.user_metadata?.source_inscription || null,
      // Le prénom peut être dans le profil, dans l'inscription ou dans l'annonce : on prend le premier trouvé.
      prenom: p?.real_first_name || p?.display_name || u.user_metadata?.first_name || ann.find((a) => a.prenom)?.prenom || null,
      // Genre, âge, ville : ce que la personne a déjà donné dans son profil de rencontre (ou sa fiche du live) complète la fiche du compte.
      profil: p && {
        real_first_name: p.real_first_name, display_name: p.display_name, gender: p.gender || src.genre || fiche.genre || null, birth_date: p.birth_date || src.birth_date || null,
        city: p.city || src.ville || fiche.ville || null, country: p.country || src.pays || fiche.pays || null,
        profile_status: p.profile_status === 'draft' && src.status === 'publiee' ? 'active' : p.profile_status,
      },
      // Sans profil : ni profil de rencontre (validé ou à vérifier), ni fiche du live. À relancer ou à supprimer.
      etat: etatCompte(controle),
      // La validation et le choix de faire une pause sont deux informations indépendantes.
      validation_etat: etatCompte({ ...controle, src: controle.src ? { ...src, pause_at: null } : null, fiche: { ...fiche, pause_at: null } }),
      en_pause: Boolean(vraies.length ? src.pause_at : fiche.pause_at),
      pause_at: (vraies.length ? src.pause_at : fiche.pause_at) || null,
      sans_profil: !vraies.length && !fiche.ref && u.app_metadata?.role !== 'admin',
      relance_le: rel.get(u.id) || null,
      age_fiche: Number.isFinite(Number.parseInt(fiche.age, 10)) ? Number.parseInt(fiche.age, 10) : null,
      inscriptions: (ins.get(u.id) || []).map((r) => {
        const e = ev.get(r.event_id) || {};
        return { event_id: r.event_id, titre: e.title || 'Soirée', salon: e.audience || null, date: e.starts_at || null, statut: r.attendance_status, paiement: r.payment_status };
      }).sort((a, c) => String(c.date).localeCompare(String(a.date))),
      annonces: ann.map((a) => ({ ref: a.ref, status: a.status, pause_at: a.pause_at || null, test: Boolean(a.test), prenom: a.prenom || null })),
      fiches: (fic.get(u.id) || []).map((f) => { const etat = etatConfirmationFiche(f, ann, photos, { indisponible: !photosDisponibles }); return { ref: f.ref, pseudo: f.pseudo || null, pause_at: f.pause_at || null, retiree: Boolean(f.retire_at), ...etat, confirmee: etat.confirme }; }),
      testeur_play: test.has(u.id) ? { demande_at: test.get(u.id).demande_at, ajoute_at: test.get(u.id).ajoute_at || null } : null,
    };
  }).sort((a, c) => String(c.cree_le).localeCompare(String(a.cree_le)));
}

export async function handleComptes(action, b, { call, read, json, now = () => new Date() }) {
  if (action === 'comptes_liste') {
    const chargerUsers = async () => {
      const users = [];
      for (let page = 1; page <= 10; page++) {
        const r = await call(`/auth/v1/admin/users?page=${page}&per_page=500`);
        if (!r?.ok) throw new Error('comptes_auth_indisponible');
        const liste = await r.json();
        if (!Array.isArray(liste?.users)) throw new Error('comptes_auth_invalide');
        users.push(...liste.users);
        if (liste.users.length < 500) break;
      }
      return users;
    };
    const [users, profils, inscriptions, soirees, annonces, fiches, matchs, relances, photos, abos, offertes, silencieuses] = await Promise.all([
      chargerUsers(),
      read('/rest/v1/member_profiles?select=user_id,real_first_name,display_name,gender,birth_date,city,country,profile_status'),
      read('/rest/v1/event_registrations?select=user_id,event_id,attendance_status,payment_status'),
      read('/rest/v1/speed_dating_events?select=id,title,audience,starts_at,status,ticket_price_cents&order=starts_at.desc&limit=200'),
      read('/rest/v1/annonces?select=id,ref,status,user_id,email,test,prenom,genre,birth_date,ville,pays,pause_at,bloque_at,photos_refusees_at,photos_moderation,fiche_ref,vu_at,lamia:matching->accompagnement_lamia->actif'),
      read('/rest/v1/profils_outil?select=ref,pseudo,user_id,confirme_at,retire_at,bloque_at,pause_at,genre,age,ville,pays&user_id=not.is.null'),
      // Matchs en cours (Lamia, 27 déc. 2026 : voir sur chaque carte si la personne est en match ou libre).
      read('/rest/v1/annonce_interets?statut=eq.mis_en_relation&select=id,cible_ref,annonces!inner(ref)&limit=5000').catch(() => []),
      read('/rest/v1/relances_compte?envoyee_at=not.is.null&select=user_id,envoyee_at').catch(() => []),
      read('/rest/v1/annonce_files?kind=eq.photo&select=id,annonce_id,kind,storage_path,created_at&limit=5000').catch(() => null),
      // Statut VIP (formule payée) / Ami (formule offerte), pour la recherche par critères (1er déc. 2026).
      read('/rest/v1/abonnements?statut=eq.actif&select=email,formule&limit=5000').catch(() => []),
      read('/rest/v1/formules_offertes?select=email,formule&limit=5000').catch(() => []),
      // Règle de Lamia (4 déc. 2026) : une discussion ouverte mais silencieuse ne prend pas de place.
      read('/rest/v1/discussions?engagee_at=is.null&or=(close_raison.is.null,close_raison.eq.doublon)&dematch_at=is.null&select=interet_id&limit=5000').catch(() => []),
    ]);
    const formuleDe = new Map(), offerte = new Set();
    for (const x of abos) formuleDe.set(String(x.email || '').toLowerCase(), x.formule);
    for (const x of offertes) { const e = String(x.email || '').toLowerCase(); offerte.add(e); if (!formuleDe.has(e)) formuleDe.set(e, x.formule); }
    const limite = new Date(now().getTime() - 864e5).toISOString();
    // Par n° : nombre de matchs en cours (chaque mise en relation compte pour les deux personnes).
    const enMatch = new Map(), plus = (r) => { if (r != null) enMatch.set(Number(r), (enMatch.get(Number(r)) || 0) + 1); };
    const libres = new Set(silencieuses.map((d) => d.interet_id));
    // Quand les deux se sont choisis, il y a deux lignes pour une seule rencontre : on compte chaque paire une fois (28 déc. 2026).
    const paires = new Set();
    for (const m of matchs) if (!libres.has(m.id)) { const a = Number(m.cible_ref), b = Number(m.annonces?.ref); const k = [a, b].sort((x, y) => x - y).join('-'); if (paires.has(k)) continue; paires.add(k); plus(a); plus(b); }
    const parLamia = new Set(annonces.filter((a) => a.lamia === true || a.lamia === 'true').map((a) => Number(a.ref)));
    return json({
      comptes: assembler({ users, profils, inscriptions, soirees, annonces, fiches, relances, photos }).map((c) => { const e = String(c.email || '').toLowerCase(); const refs = [...new Set([...c.annonces.map((a) => Number(a.ref)), ...c.fiches.map((f) => Number(f.ref))])]; return { ...c, matchs_en_cours: refs.reduce((n, r) => n + (enMatch.get(r) || 0), 0), propositions_lamia: refs.some((r) => parLamia.has(r)), formule: formuleDe.get(e) || 'decouverte', formule_offerte: offerte.has(e) && !abos.some((x) => String(x.email || '').toLowerCase() === e) }; }),
      // Soirées où Lamia peut inscrire quelqu'un à la main : publiées ou en brouillon, pas encore passées.
      soirees: soirees.filter((e) => e.starts_at >= limite && ['published', 'draft', 'sold_out'].includes(e.status))
        .map((e) => ({ id: e.id, titre: e.title, salon: e.audience, date: e.starts_at, statut: e.status })).reverse(),
    });
  }

  const userId = clean(b.user_id, 36);
  if (!UUID.test(userId)) return json({ error: 'bad_request' }, 400);
  const existe = await call(`/auth/v1/admin/users/${userId}`);
  if (!existe.ok) return json({ error: 'compte_introuvable' }, 404);

  // Le profil doit exister avant une modification ou une inscription (lien obligatoire en base).
  const assurerProfil = () => call('/rest/v1/member_profiles?on_conflict=user_id', {
    method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({ user_id: userId }),
  });

  if (action === 'comptes_modifier') {
    const { profil, erreur } = profilPropre(b.profil || {}, now());
    if (erreur) return json({ error: `bad_${erreur}` }, 400);
    if (!Object.keys(profil).length) return json({ ok: true });
    await assurerProfil();
    const r = await call(`/rest/v1/member_profiles?user_id=eq.${userId}`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ ...profil, updated_at: now().toISOString() }),
    });
    if (!r.ok) return json({ error: 'save_failed' }, 502);
    return json({ ok: true });
  }

  if (action === 'comptes_inscription') {
    const eventId = clean(b.event_id, 36), statut = clean(b.statut, 12);
    if (!UUID.test(eventId) || !STATUTS_INSCRIPTION.includes(statut)) return json({ error: 'bad_request' }, 400);
    const [ev] = await read(`/rest/v1/speed_dating_events?id=eq.${eventId}&select=id,ticket_price_cents`);
    if (!ev) return json({ error: 'event_unavailable' }, 404);
    // Inscription existante : on ne change que la présence. Sinon on la crée (offerte par Lamia).
    const r = await call(`/rest/v1/event_registrations?event_id=eq.${eventId}&user_id=eq.${userId}`, {
      method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ attendance_status: statut }),
    });
    const maj = r.ok ? await r.json() : [];
    if (!maj.length) {
      if (statut === 'cancelled') return json({ ok: true });
      await assurerProfil();
      const c = await call('/rest/v1/event_registrations', {
        method: 'POST', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ event_id: eventId, user_id: userId, attendance_status: 'registered', payment_status: 'waived' }),
      });
      if (!c.ok) return json({ error: 'save_failed' }, 502);
    }
    return json({ ok: true });
  }

  return json({ error: 'bad_request' }, 400);
}
