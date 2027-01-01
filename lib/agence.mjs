// L'agence matrimoniale de Lamia (3 déc. 2026).
// Parcours : rendez-vous découverte demandé sur la page → Lamia envoie le contrat après la visio → la personne le signe en ligne
// → 14 jours pour se rétracter, sans rien payer → le paiement s'ouvre le 15e jour (en 1 ou 3 fois) → Lamia suit les présentations.
// Le paiement n'est enregistré qu'à la notification signée de Stripe, et la base refuse tout paiement pendant la rétractation.

import { DATABASE_URL, json, serviceHeaders, CGV_VERSION } from './event-tickets.mjs';
import { formuleAgence, texteContrat, echeances, echeanceDue, finRetractation, finContrat, nbEcheances, eurosAgence, RETRACTATION_JOURS } from '../content/agence.mjs';

export const KIND_AGENCE = 'agence_matrimoniale';
const SITE = 'https://lamia-femme-berbere.com';
const TABLE = '/rest/v1/agence_contrats';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>"]{1,64}@[^\s@<>"]{1,180}\.[a-z]{2,24}$/i;
const CHAMPS = 'id,created_at,jeton,prenom,nom,email,telephone,message,formule,paiement,prix_centimes,recherche,statut,contrat_envoye_at,signe_at,signature_nom,contrat_texte,retracte_at,fin_at,echeances_payees,relance_echeance,paye_centimes,presentations,notes';
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, '').trim().slice(0, max);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
const dateFr = (d) => new Date(d).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long' });
export const lienContrat = (c) => `${SITE}/agence-matrimoniale/contrat/?c=${c.id}&t=${c.jeton}`;

// Où en est le contrat, vu par la personne : ce qu'elle peut faire maintenant.
export function etatContrat(c, t = new Date()) {
  const n = nbEcheances(c.paiement);
  const montants = c.prix_centimes ? echeances(c.prix_centimes, c.paiement) : [];
  const e = { statut: c.statut, peut_signer: c.statut === 'contrat_envoye', peut_retracter: false, paiement: null };
  if (c.signe_at) {
    e.fin_retractation = finRetractation(c.signe_at).toISOString();
    e.peut_retracter = c.statut === 'signe' && t < finRetractation(c.signe_at);
    if (['signe', 'en_cours'].includes(c.statut) && c.echeances_payees < n) {
      const due = echeanceDue(c.signe_at, c.echeances_payees);
      e.paiement = { numero: c.echeances_payees + 1, sur: n, montant: montants[c.echeances_payees], a_partir_du: due.toISOString(), ouvert: t >= due };
    }
  }
  return e;
}

const vueContrat = (c, adresse, t) => ({
  prenom: c.prenom, formule: formuleAgence(c.formule)?.nom || c.formule, prix: c.prix_centimes, paiement: c.paiement,
  signe_at: c.signe_at, retracte_at: c.retracte_at, fin_at: c.fin_at, recherche: c.recherche || '', nom: c.signature_nom || c.nom || '',
  sections: c.contrat_texte || (c.prix_centimes ? texteContrat(c, { adresse }) : []),
  ...etatContrat(c, t),
});

function emailHtml(prenom, lignes, bouton, lien) {
  return `<div style="font-family:Georgia,serif;color:#3b2f33;max-width:560px"><h2 style="font-weight:normal;color:#9c6b78">Bonjour ${esc(prenom)},</h2>${lignes.map((l) => `<p>${esc(l)}</p>`).join('')}${bouton ? `<p><a href="${lien}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#9c6b78;color:#fff;text-decoration:none">${esc(bouton)}</a></p>` : ''}<p>Lamia<br>Agence matrimoniale de Lamia · TAYRI</p></div>`;
}
const emailTexte = (prenom, lignes, bouton, lien) => `Bonjour ${prenom},\n\n${lignes.join('\n\n')}${bouton ? `\n\n${bouton} : ${lien}` : ''}\n\nLamia\nAgence matrimoniale de Lamia · TAYRI`;
const contratEnTexte = (sections) => sections.map(([titre, ps]) => `${titre.toUpperCase()}\n${ps.join('\n')}`).join('\n\n');

export async function actionAgence(action, b, { read, insert, patch, call, admin, user, ipHash = '', now, setting, saveSetting, email, alerter, stripe = null, env = {} }) {
  const t = now();
  const adresse = async () => clean(await setting('agence_adresse'), 300);
  const contrat = async (id, jeton) => {
    if (!UUID.test(String(id)) || !UUID.test(String(jeton))) return null;
    const [c] = await read(`${TABLE}?id=eq.${id}&jeton=eq.${jeton}&select=${CHAMPS}`);
    return c || null;
  };
  const maj = (id, row) => patch('agence_contrats', `id=eq.${id}`, { ...row, updated_at: t.toISOString() });
  const ecrire = (c, sujet, lignes, bouton = '', lien = lienContrat(c)) => email(c.email, sujet, emailHtml(c.prenom, lignes, bouton, lien), emailTexte(c.prenom, lignes, bouton, lien), true).catch(() => false);
  const prevenir = (titre, lignes) => alerter({ titre, lignes, lien: '/tableau-de-bord/#agence', tag: 'inscription' }).catch(() => {});

  // ---------------------------------------------------------------- public : demander le rendez-vous découverte (gratuit)
  if (action === 'agence_decouverte') {
    if (b.website) return json({ ok: true });
    const prenom = clean(b.prenom, 60), mail = clean(b.email, 254).toLowerCase(), telephone = clean(b.telephone, 30);
    if (prenom.length < 2 || !EMAIL.test(mail)) return json({ error: 'invalid_contact' }, 400);
    if (b.majeur !== true) return json({ error: 'majeur_requis' }, 400);
    if (!formuleAgence(b.formule)) return json({ error: 'formule_inconnue' }, 400);
    const hier = encodeURIComponent(new Date(t.getTime() - 86400e3).toISOString());
    const recents = await read(`${TABLE}?email=eq.${encodeURIComponent(mail)}&created_at=gte.${hier}&select=id&limit=3`).catch(() => []);
    if (recents.length >= 2) return json({ error: 'deja_demande' }, 429);
    const disponibilites = clean(b.disponibilites, 300);
    const preferences = disponibilites ? `Préférences horaires non confirmées :\n${disponibilites}` : '';
    const message = [clean(b.message, 1500), preferences].filter(Boolean).join('\n\n');
    await insert('agence_contrats', { prenom, email: mail, telephone: telephone || null, message: message || null, formule: b.formule, user_id: user?.id || null, signature_ip: ipHash || null });
    await prevenir(`Agence : ${prenom} demande un rendez-vous découverte`, [`Formule envisagée : ${formuleAgence(b.formule).nom}`, telephone ? `Téléphone : ${telephone}` : `Email : ${mail}`, ...(preferences ? [preferences] : [])]);
    return json({ ok: true, reservation_confirmee: false });
  }

  // ---------------------------------------------------------------- public : le contrat (lien personnel)
  if (['agence_contrat', 'agence_signer', 'agence_retracter', 'agence_payer'].includes(action)) {
    const c = await contrat(b.c, b.t);
    if (!c || c.statut === 'decouverte') return json({ error: 'lien_invalide' }, 404);

    if (action === 'agence_contrat') return json({ ok: true, contrat: vueContrat(c, await adresse(), t) });

    if (action === 'agence_signer') {
      if (c.statut !== 'contrat_envoye') return json({ error: 'deja_signe' }, 409);
      const nom = clean(b.nom, 120), recherche = clean(b.recherche, 1500);
      if (nom.length < 3) return json({ error: 'nom_requis' }, 400);
      if (recherche.length < 10) return json({ error: 'recherche_requise' }, 400);
      if (b.lu !== true) return json({ error: 'lecture_requise' }, 400);
      const adr = await adresse();
      if (!adr) return json({ error: 'contrat_indisponible' }, 503);
      const signe = { ...c, nom, recherche, signe_at: t.toISOString() };
      const sections = texteContrat(signe, { adresse: adr });
      const r = await call(`${TABLE}?id=eq.${c.id}&statut=eq.contrat_envoye`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ nom, recherche, signature_nom: nom, signe_at: signe.signe_at, signature_ip: ipHash || null, contrat_texte: sections, fin_at: finContrat(signe.signe_at, formuleAgence(c.formule).mois).toISOString(), statut: 'signe', updated_at: t.toISOString() }) });
      if (!r.ok || !(await r.json().catch(() => [])).length) return json({ error: 'deja_signe' }, 409);
      // L'exemplaire du contrat, remis par email (obligatoire).
      await ecrire(signe, 'Ton contrat · Agence matrimoniale de Lamia', [
        `Merci pour ta confiance. Voici ton exemplaire du contrat, signé le ${dateFr(t)}.`,
        `Tu as ${RETRACTATION_JOURS} jours pour te rétracter, jusqu’au ${dateFr(finRetractation(t))}, sans rien payer. Rien ne t’est demandé avant.`,
        contratEnTexte(sections),
      ], 'Voir mon contrat');
      await prevenir(`Agence : ${c.prenom} a signé son contrat`, [`${formuleAgence(c.formule).nom}, ${eurosAgence(c.prix_centimes)}`, `Paiement possible à partir du ${dateFr(echeanceDue(t, 0))}`]);
      return json({ ok: true, contrat: vueContrat({ ...signe, contrat_texte: sections, statut: 'signe', signature_nom: nom }, adr, t) });
    }

    if (action === 'agence_retracter') {
      if (!etatContrat(c, t).peut_retracter) return json({ error: 'retractation_terminee' }, 409);
      const r = await call(`${TABLE}?id=eq.${c.id}&statut=eq.signe`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ statut: 'retracte', retracte_at: t.toISOString(), updated_at: t.toISOString() }) });
      if (!r.ok || !(await r.json().catch(() => [])).length) return json({ error: 'retractation_terminee' }, 409);
      await ecrire(c, 'Ta rétractation est enregistrée', ['Ta rétractation est bien enregistrée. Le contrat est annulé et tu ne dois rien.', 'Si tu changes d’avis plus tard, tu peux reprendre un rendez-vous découverte.'], '', '');
      await prevenir(`Agence : ${c.prenom} s’est rétracté·e`, [formuleAgence(c.formule).nom]);
      return json({ ok: true, contrat: vueContrat({ ...c, statut: 'retracte', retracte_at: t.toISOString() }, await adresse(), t) });
    }

    // agence_payer : jamais avant le 15e jour, et seulement l'échéance attendue.
    const p = etatContrat(c, t).paiement;
    if (!p) return json({ error: 'rien_a_payer' }, 409);
    if (!p.ouvert) return json({ error: 'pas_encore', a_partir_du: p.a_partir_du }, 409);
    if (env.CHECKOUT_ENABLED !== 'true' || !stripe) return json({ error: 'paiement_indisponible' }, 503);
    const f = formuleAgence(c.formule);
    const metadata = { kind: KIND_AGENCE, contrat_id: c.id, echeance: String(p.numero), montant: String(p.montant), email: c.email, cgv_version: CGV_VERSION };
    const session = await stripe.checkout.sessions.create({
      mode: 'payment', locale: 'fr', customer_email: c.email,
      line_items: [{ quantity: 1, price_data: { currency: 'eur', unit_amount: p.montant, product_data: { name: `Agence matrimoniale de Lamia · ${f.nom}${p.sur > 1 ? ` · échéance ${p.numero}/${p.sur}` : ''}` } } }],
      metadata, payment_intent_data: { metadata, description: `Agence matrimoniale ${f.nom} (${p.numero}/${p.sur})` },
      success_url: `${lienContrat(c)}&paye=1`, cancel_url: lienContrat(c),
    });
    return json({ ok: true, url: session.url });
  }

  // ---------------------------------------------------------------- tâche du soir : paiements ouverts, contrats finis
  if (action === 'agence_cron') {
    const liste = await read(`${TABLE}?statut=in.(signe,en_cours)&select=${CHAMPS}&limit=200`).catch(() => []);
    let relances = 0, finis = 0;
    for (const c of liste) {
      if (c.fin_at && new Date(c.fin_at) <= t) { await maj(c.id, { statut: 'termine' }); finis += 1; continue; }
      const p = etatContrat(c, t).paiement;
      if (!p?.ouvert || c.relance_echeance >= p.numero) continue;
      await ecrire(c, p.sur > 1 ? `Ton paiement ${p.numero}/${p.sur} est disponible` : 'Ton paiement est disponible', [
        p.numero === 1 ? 'Ton délai de rétractation est terminé : ton accompagnement peut commencer.' : 'Ton accompagnement continue.',
        `Tu peux régler ${p.sur > 1 ? `ton échéance ${p.numero}/${p.sur}` : 'ta formule'} : ${eurosAgence(p.montant)}, par carte, sur la page de ton contrat.`,
      ], 'Payer en sécurité');
      await maj(c.id, { relance_echeance: p.numero });
      relances += 1;
    }
    return json({ ok: true, relances, finis });
  }

  // ---------------------------------------------------------------- Lamia (tableau de bord)
  if (!admin) return json({ error: 'forbidden' }, 403);

  if (action === 'agence_admin_liste') {
    const liste = await read(`${TABLE}?select=${CHAMPS}&order=created_at.desc&limit=200`);
    return json({ ok: true, adresse: await adresse(), contrats: liste.map((c) => ({ ...c, contrat_texte: undefined, lien: c.statut === 'decouverte' ? null : lienContrat(c), etat: etatContrat(c, t) })) });
  }
  if (action === 'agence_admin_adresse') {
    const a = clean(b.adresse, 300);
    if (a.length < 10) return json({ error: 'adresse_requise' }, 400);
    await saveSetting('agence_adresse', a);
    return json({ ok: true, adresse: a });
  }
  const [c] = UUID.test(String(b.id)) ? await read(`${TABLE}?id=eq.${b.id}&select=${CHAMPS}`) : [];
  if (!c) return json({ error: 'not_found' }, 404);

  if (action === 'agence_admin_envoyer') {
    if (!['decouverte', 'contrat_envoye'].includes(c.statut)) return json({ error: 'deja_signe' }, 409);
    const f = formuleAgence(b.formule || c.formule);
    if (!f) return json({ error: 'formule_inconnue' }, 400);
    if (!(await adresse())) return json({ error: 'adresse_requise' }, 409);
    const row = { formule: f.id, paiement: b.paiement === '3x' && f.id !== 'diaspora' ? '3x' : '1x', prix_centimes: f.prix, statut: 'contrat_envoye', contrat_envoye_at: t.toISOString() };
    await maj(c.id, row);
    const pret = { ...c, ...row };
    await ecrire(pret, 'Ton contrat est prêt · Agence matrimoniale de Lamia', [
      `Merci pour notre échange. Comme convenu, voici ton contrat pour la formule ${f.nom} (${f.mois} mois, ${eurosAgence(f.prix)}${row.paiement === '3x' ? ', en 3 fois sans frais' : ''}).`,
      `Lis-le tranquillement, puis signe-le en ligne. Tu auras ensuite ${RETRACTATION_JOURS} jours pour changer d’avis, sans rien payer.`,
    ], 'Lire et signer mon contrat');
    return json({ ok: true, lien: lienContrat(pret) });
  }
  if (action === 'agence_admin_maj') {
    const row = {};
    if (b.presentation === true) {
      if (c.statut !== 'en_cours') return json({ error: 'pas_en_cours' }, 409);
      row.presentations = (c.presentations || 0) + 1;
    }
    if (typeof b.notes === 'string') row.notes = clean(b.notes, 2000) || null;
    if (b.statut === 'annule' && ['decouverte', 'contrat_envoye'].includes(c.statut)) row.statut = 'annule';
    if (b.statut === 'termine' && c.statut === 'en_cours') row.statut = 'termine';
    if (!Object.keys(row).length) return json({ error: 'bad_request' }, 400);
    await maj(c.id, row);
    return json({ ok: true, ...row });
  }
  return json({ error: 'bad_request' }, 400);
}

/** Notification signée de Stripe : l'échéance est enregistrée une seule fois (et jamais pendant la rétractation). */
export async function traiterPaiementAgence(o, { env = process.env, fetcher = fetch } = {}) {
  const m = o.metadata || {};
  if (m.kind !== KIND_AGENCE || o.payment_status !== 'paid' || !UUID.test(String(m.contrat_id))) return { ok: true, ignore: true };
  const r = await fetcher(`${DATABASE_URL}/rest/v1/rpc/agence_paiement`, { method: 'POST', headers: serviceHeaders(env, { 'Content-Type': 'application/json' }), body: JSON.stringify({ p_id: m.contrat_id, p_echeance: Number(m.echeance) || 0, p_montant: Number(o.amount_total) || Number(m.montant) || 0 }), signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('agence_paiement');
  return { ok: true, enregistre: await r.json().catch(() => false) };
}
