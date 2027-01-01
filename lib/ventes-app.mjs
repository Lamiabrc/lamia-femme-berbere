// L'onglet Ventes de Lamia : tout ce qui se vend dans l'appli, à côté de la boutique.
// Abonnements (ce qui est réellement encaissé), achats à l'unité et places de soirées.
import { formule, unite } from '../content/abonnements.mjs';

const moisParis = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit' }).format(new Date(d)).slice(0, 7);

export async function ventesApp({ read, now = () => new Date() }) {
  const t = now();
  const [abos, enc, achats, regs, events] = await Promise.all([
    read('/rest/v1/abonnements?select=email,nom,formule,periode,statut,prix_centimes,stripe_subscription_id,created_at&order=created_at.desc&limit=1000'),
    read('/rest/v1/encaissements?select=stripe_subscription_id,email,montant_centimes,paye_at&order=paye_at.desc&limit=5000'),
    read('/rest/v1/achats_unite?select=id,email,nom,type,quantite,utilisees,montant_centimes,stripe_session_id,cible,demandeur_ref,photo_ref,acces_jusqu_a,photo_jusqu_a,applique_at,annule_at,created_at&order=created_at.desc&limit=5000').then((l) => l.filter((u) => !String(u.stripe_session_id || '').startsWith('offert-'))), // les cadeaux de Lamia ne sont pas des ventes
    read('/rest/v1/event_registrations?payment_status=eq.paid&select=event_id,user_id,attendance_status,created_at&limit=5000'),
    read('/rest/v1/speed_dating_events?ticket_price_cents=gt.0&select=id,title,ticket_price_cents&limit=1000'),
  ]);
  // Pour analyser chaque vente : le profil de l'acheteur·se (par email ou compte) et, s'il y en a un, le profil demandé.
  const [profils, discussions] = await Promise.all([
    read('/rest/v1/annonces?select=ref,prenom,email,user_id&status=neq.refusee&limit=5000').then((l) => l || []).catch(() => []),
    (() => { const ids = [...new Set(achats.filter((u) => /^[0-9a-f-]{36}$/i.test(String(u.cible || ''))).map((u) => u.cible))]; return ids.length ? read(`/rest/v1/discussions?id=in.(${ids.join(',')})&select=id,a_ref,b_ref`).then((l) => l || []).catch(() => []) : []; })(),
  ]);
  const parEmail = new Map(), parUser = new Map();
  for (const p of profils) { if (p.email) parEmail.set(String(p.email).toLowerCase(), p); if (p.user_id) parUser.set(p.user_id, p); }
  const discDe = new Map(discussions.map((d) => [d.id, d]));
  const qui = (email, userId) => { const p = (email && parEmail.get(String(email).toLowerCase())) || (userId && parUser.get(userId)); return p ? { ref: p.ref, prenom: p.prenom || '' } : null; };
  const demande = (u) => {
    const d = discDe.get(u.cible);
    if (d) return { discussion: [d.a_ref, d.b_ref] };
    const r = u.photo_ref || (/^\d+$/.test(String(u.cible || '')) ? Number(u.cible) : null);
    return r ? { ref: Number(r), demandeur_ref: u.demandeur_ref ? Number(u.demandeur_ref) : null } : null;
  };
  const etatUnite = (u, t) => u.annule_at ? 'annule' : (u.utilisees >= u.quantite && !u.acces_jusqu_a && !u.photo_jusqu_a) ? 'utilise' : ((u.acces_jusqu_a || u.photo_jusqu_a) && new Date(u.acces_jusqu_a || u.photo_jusqu_a) < t) ? 'expire' : 'actif';
  const aboDe = new Map(abos.map((a) => [a.stripe_subscription_id, a]));
  const evDe = new Map(events.map((e) => [e.id, e]));
  const lignes = [
    ...enc.map((e) => { const a = aboDe.get(e.stripe_subscription_id); return { date: e.paye_at, famille: 'abonnement', service: `Abonnement ${formule(a?.formule)?.nom || ''}`.trim(), client: a?.nom || a?.email || e.email || '', email: a?.email || e.email || '', montant: e.montant_centimes, acheteur: qui(a?.email || e.email), statut: a?.statut || '', periode: a?.periode || '', stripe: e.stripe_subscription_id || '' }; }),
    ...achats.map((u) => { const d = unite(u.type); return { id: u.id, date: u.created_at, famille: 'unite', type: u.type, service: u.type === 'coeur_message' ? (u.quantite === 1 ? 'Un cœur animé' : 'Cœurs animés') : d?.nom || u.type, quantite: u.quantite, utilisees: u.utilisees, client: u.nom && u.nom !== u.email ? u.nom : u.email, email: u.email, montant: u.montant_centimes ?? (d?.prix || 0) * u.quantite, acheteur: qui(u.email), demande: demande(u), etat: etatUnite(u, t), jusqu_a: u.acces_jusqu_a || u.photo_jusqu_a || null, annule_at: u.annule_at || null, stripe: u.stripe_session_id || '' }; }),
    ...regs.filter((r) => evDe.has(r.event_id)).map((r) => ({ date: r.created_at, famille: 'soiree', service: 'Place de soirée', detail: evDe.get(r.event_id).title, client: qui(null, r.user_id)?.prenom || '', montant: evDe.get(r.event_id).ticket_price_cents, acheteur: qui(null, r.user_id), statut: r.attendance_status || '' })),
  ].sort((x, y) => String(y.date).localeCompare(String(x.date)));

  const ce = moisParis(t);
  const somme = (l) => l.reduce((n, x) => n + (x.montant || 0), 0);
  const parService = new Map();
  for (const l of lignes) { const s = parService.get(l.service) || { service: l.service, ventes: 0, montant: 0, mois: 0 }; s.ventes += l.quantite || 1; s.montant += l.montant || 0; if (moisParis(l.date) === ce) s.mois += l.montant || 0; parService.set(l.service, s); }

  // Abonnés en cours et ce qu'ils rapportent par mois (une formule annuelle compte pour 1/12).
  const actifs = abos.filter((a) => a.statut === 'actif');
  const parMois = (a) => { const f = formule(a.formule); const p = a.prix_centimes ?? (a.periode === 'an' ? 0 : f?.mois || 0); return a.periode === 'an' ? Math.round(p / 12) : p; };
  const formules = ['passion', 'prestige'].map((id) => { const l = actifs.filter((a) => a.formule === id); return { id, nom: formule(id)?.nom, abonnes: l.length, par_mois: l.reduce((n, a) => n + parMois(a), 0) }; });

  return {
    total: somme(lignes), mois: somme(lignes.filter((l) => moisParis(l.date) === ce)),
    abonnes: actifs.length, par_mois: actifs.reduce((n, a) => n + parMois(a), 0), formules,
    a_traiter: abos.filter((a) => a.statut === 'impaye').length,
    services: [...parService.values()].sort((a, b) => b.montant - a.montant),
    lignes: lignes.slice(0, 300),
    // Ce que Lamia doit encore faire à la main.
    // « Lamia vous met en relation » (8 €) : à matcher par Lamia, avec les deux numéros.
    a_livrer: achats.filter((u) => ['live_priorite', 'live_photo', 'match_lamia'].includes(u.type) && u.utilisees < u.quantite).map((u) => ({ id: u.id, type: u.type, service: unite(u.type)?.nom, client: u.nom && u.nom !== u.email ? `${u.nom} · ${u.email}` : u.email, reste: u.quantite - u.utilisees, date: u.created_at, ...(u.type === 'match_lamia' ? { a: u.demandeur_ref || null, b: u.cible || null } : {}) })),
  };
}
