// L'agence matrimoniale de Lamia : la demande de rendez-vous découverte (page de l'agence)
// et le contrat personnel (lecture, signature, rétractation, paiement à partir du 15e jour).
import { api, esc } from './confidences-commun.js';

const euros = (c) => `${(c / 100).toLocaleString('fr-FR')} €`;
const date = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const ERREURS = {
  invalid_contact: 'Vérifie ton prénom et ton email.',
  majeur_requis: 'Coche la case : l’agence est réservée aux personnes majeures.',
  deja_demande: 'Ta demande est déjà arrivée : Lamia te recontacte très vite.',
  lien_invalide: 'Ce lien ne fonctionne pas. Vérifie que tu l’as copié en entier, ou écris à Lamia pour qu’elle te le renvoie.',
  nom_requis: 'Écris ton prénom et ton nom pour signer.',
  recherche_requise: 'Décris en quelques mots la personne que tu recherches.',
  lecture_requise: 'Coche la case pour confirmer que tu as lu le contrat.',
  deja_signe: 'Ce contrat est déjà signé.',
  retractation_terminee: 'Le délai de rétractation est terminé.',
  pas_encore: 'Le paiement n’est pas encore ouvert.',
  paiement_indisponible: 'Le paiement en ligne est momentanément indisponible. Réessaie plus tard.',
  contrat_indisponible: 'Le contrat n’est pas encore prêt. Lamia te prévient dès qu’il l’est.',
};
const erreur = (e) => ERREURS[e?.code] || 'Ça n’a pas fonctionné. Réessaie dans un instant.';

// ---------------------------------------------------------------- page de l'agence : rendez-vous découverte
const form = document.querySelector('[data-agence-form]');
if (form) {
  const statut = form.querySelector('[data-agence-statut]');
  document.querySelectorAll('[data-agence-choisir]').forEach((b) => b.addEventListener('click', () => {
    form.formule.value = b.dataset.agenceChoisir;
    form.hidden = false;
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    form.prenom.focus({ preventScroll: true });
  }));
  form.querySelector('[data-agence-annuler]').addEventListener('click', () => { form.hidden = true; });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const bouton = form.querySelector('[type=submit]');
    bouton.disabled = true; statut.textContent = 'Envoi…';
    try {
      await api({ action: 'agence_decouverte', prenom: form.prenom.value, email: form.email.value, telephone: form.telephone.value, formule: form.formule.value, message: form.message.value, disponibilites: form.disponibilites?.value || '', majeur: form.majeur.checked, website: form.website.value });
      form.innerHTML = '<h2>Demande enregistrée</h2><p class="annonce-aide">Ta demande de rendez-vous a bien été enregistrée. Lamia te recontacte pour confirmer l’horaire. Aucune réservation n’est confirmée pour le moment.</p>';
    } catch (err) { statut.textContent = erreur(err); bouton.disabled = false; }
  });
}

// ---------------------------------------------------------------- page du contrat (lien personnel)
const zone = document.querySelector('[data-agence-contrat]');
if (zone) {
  const q = new URLSearchParams(location.search);
  const cle = { c: q.get('c'), t: q.get('t') };

  const texte = (sections) => `<article class="confirmer-fiche agence-contrat">${sections.map(([titre, ps]) => `<h3>${esc(titre)}</h3>${ps.map((p) => `<p>${esc(p)}</p>`).join('')}`).join('')}</article>`;

  function etape(c) {
    if (c.statut === 'retracte') return `<div class="confirmer-etat"><p><strong>Ta rétractation est enregistrée.</strong> Le contrat est annulé et tu ne dois rien.</p></div>`;
    if (c.statut === 'annule') return `<div class="confirmer-etat"><p>Ce contrat a été annulé. Écris à Lamia si tu veux reprendre.</p></div>`;
    if (c.peut_signer) return `<form class="confirmer-modif" data-signer>
      <p><strong>Pour signer</strong>, décris la personne que tu recherches (elle figure dans ton contrat), puis écris ton prénom et ton nom.</p>
      <label>La personne que je recherche<textarea name="recherche" rows="4" maxlength="1500" required>${esc(c.recherche)}</textarea></label>
      <label>Mon prénom et mon nom<input name="nom" autocomplete="name" required minlength="3" value="${esc(c.nom)}"></label>
      <label class="annonce-case"><input type="checkbox" name="lu" required> <span>J’ai lu mon contrat et je l’accepte. Je sais que j’ai 14 jours pour me rétracter sans rien payer.</span></label>
      <button type="submit" class="po-btn">Je signe mon contrat</button>
      <p class="form-status" role="status" data-statut></p></form>`;
    const lignes = [`<p><strong>Contrat signé le ${date(c.signe_at)}</strong> · formule ${esc(c.formule)}, ${euros(c.prix)}${c.paiement === '3x' ? ' en 3 fois sans frais' : ''}.</p>`];
    if (c.statut === 'termine') lignes.push('<p>Ton accompagnement est terminé. Merci pour ta confiance.</p>');
    if (c.paiement) lignes.push(c.paiement.ouvert
      ? `<p>${c.paiement.sur > 1 ? `Échéance ${c.paiement.numero}/${c.paiement.sur}` : 'Ton paiement'} : <strong>${euros(c.paiement.montant)}</strong>.</p><p><button type="button" class="po-btn" data-payer>Payer en sécurité</button></p>`
      : `<p>Rien à payer pour l’instant. ${c.paiement.numero === 1 ? 'Le paiement s’ouvrira' : 'La prochaine échéance s’ouvrira'} le <strong>${date(c.paiement.a_partir_du)}</strong> : tu recevras un email.</p>`);
    else if (c.statut === 'en_cours') lignes.push('<p>Tout est réglé. Lamia s’occupe de tes présentations.</p>');
    if (c.peut_retracter) lignes.push(`<p class="confirmer-note">Tu peux te rétracter jusqu’au ${date(c.fin_retractation)}, sans te justifier. <button type="button" class="confirmer-lien" data-retracter>Je me rétracte</button></p>`);
    return `<div class="confirmer-etat">${lignes.join('')}<p class="form-status" role="status" data-statut></p></div>`;
  }

  function afficher(c) {
    zone.innerHTML = `<p class="confirmer-intro">Salam ${esc(c.prenom)} ! Voici ton contrat avec l’agence matrimoniale de Lamia.</p>${q.get('paye') ? '<p class="confirmer-intro"><strong>Merci, ton paiement est bien parti.</strong> Il apparaît ici dans quelques instants.</p>' : ''}${etape(c)}${c.sections.length ? `<details class="agence-details"${c.peut_signer ? ' open' : ''}><summary>Lire mon contrat</summary>${texte(c.sections)}</details>` : ''}`;
    const statut = zone.querySelector('[data-statut]');
    zone.querySelector('[data-signer]')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.currentTarget, bouton = f.querySelector('[type=submit]');
      bouton.disabled = true; statut.textContent = 'Signature…';
      try { const r = await api({ action: 'agence_signer', ...cle, nom: f.nom.value, recherche: f.recherche.value, lu: f.lu.checked }); afficher(r.contrat); window.scrollTo({ top: 0, behavior: 'smooth' }); }
      catch (err) { statut.textContent = erreur(err); bouton.disabled = false; }
    });
    zone.querySelector('[data-retracter]')?.addEventListener('click', async (e) => {
      if (!confirm('Te rétracter annule ton contrat. Tu ne dois rien. Tu confirmes ?')) return;
      e.currentTarget.disabled = true;
      try { afficher((await api({ action: 'agence_retracter', ...cle })).contrat); }
      catch (err) { statut.textContent = erreur(err); e.currentTarget.disabled = false; }
    });
    zone.querySelector('[data-payer]')?.addEventListener('click', async (e) => {
      e.currentTarget.disabled = true; statut.textContent = 'Ouverture du paiement sécurisé…';
      try { location.href = (await api({ action: 'agence_payer', ...cle })).url; }
      catch (err) { statut.textContent = erreur(err); e.currentTarget.disabled = false; }
    });
  }

  api({ action: 'agence_contrat', ...cle }).then((r) => afficher(r.contrat)).catch((err) => { zone.innerHTML = `<p class="annonce-vide">${esc(erreur(err))}</p>`; });
}
