// Page Abonnement : choix mois / année, formulaire, ouverture du paiement Stripe.
import { rafraichirTarifs } from './parcours.js';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
let periode = 'mois', choix = null;

$$('[data-periode]').forEach((b) => b.addEventListener('click', () => {
  periode = b.dataset.periode;
  $$('[data-periode]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
  $$('[data-prix-mois]').forEach((x) => { x.hidden = periode !== 'mois'; });
  $$('[data-prix-an]').forEach((x) => { x.hidden = periode !== 'an'; });
  if (choix?.formule) resume();
}));

const form = $('[data-abo-form]');
function resume() {
  const carte = $(`[data-formule="${choix.formule}"]`);
  $('[data-abo-titre]').textContent = `Formule ${carte.querySelector('h3').textContent}`;
  $('[data-abo-resume]').textContent = `${carte.querySelector(periode === 'an' ? '[data-prix-an]' : '[data-prix-mois]').textContent.replace('soit', ', soit')}. Sans engagement, résiliable à tout moment.`;
}
// Membre connecté (12 déc. 2026) : nom et email déjà connus, on ne les redemande pas (un champ de moins avant de payer).
function moi() {
  try {
    const u = JSON.parse(localStorage.getItem('sb-tybwvxinigahhntfeeur-auth-token') || 'null')?.user;
    if (!u?.email) return null;
    const m = u.user_metadata || {};
    return { email: u.email, nom: [m.first_name, m.last_name].filter(Boolean).join(' ') || m.full_name || m.name || u.email.split('@')[0] };
  } catch { return null; }
}
function preRemplir() {
  const m = moi(), grille = form.querySelector('.annonce-grille');
  if (!m || form.dataset.moi) return;
  form.dataset.moi = '1';
  form.nom.value = m.nom.length >= 2 ? m.nom : `${m.nom} ·`;
  form.email.value = m.email;
  [form.nom, form.email].forEach((x) => { x.closest('label').hidden = true; });
  const p = document.createElement('p'); p.setAttribute('data-abo-moi', '');
  p.innerHTML = `Pour ton compte <strong></strong> · <button type="button" class="link-button">changer</button>`;
  p.querySelector('strong').textContent = m.email;
  p.querySelector('button').addEventListener('click', () => { [form.nom, form.email].forEach((x) => { x.closest('label').hidden = false; }); p.remove(); form.email.focus(); });
  grille.before(p);
}
async function ouvrir(c) {
  if (c.formule === 'prestige') {
    try { await rafraichirTarifs({ force: true }); }
    catch { const a = $('[data-abo-alerte]'); a.textContent = 'Le tarif Prestige n’a pas pu être confirmé. Réessaie avant de choisir cette formule.'; a.hidden = false; return; }
  }
  choix = c;
  form.hidden = false;
  preRemplir();
  $('[data-abo-qte]').hidden = !c.unite;
  if (c.formule) resume();
  else { const carte = $(`[data-unite="${c.unite}"]`).closest('.abo-carte'); $('[data-abo-titre]').textContent = carte.querySelector('h3').textContent; $('[data-abo-resume]').textContent = `${carte.querySelector('.abo-prix').textContent} l’unité.`; }
  form.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => form.nom.focus(), 400);
}
$$('[data-choisir]').forEach((b) => b.addEventListener('click', () => ouvrir({ formule: b.dataset.choisir })));
$$('[data-unite]').forEach((b) => b.addEventListener('click', () => ouvrir({ unite: b.dataset.unite })));
$('[data-abo-annuler]').addEventListener('click', () => { form.hidden = true; choix = null; });

const ERREURS = {
  cgv_required: 'Coche la case des conditions de vente pour continuer.',
  invalid_contact: 'Vérifie ton nom et ton adresse email.',
  deja_abonne: 'Tu as déjà un abonnement en cours. Pour le changer, va dans ton espace, « Gérer mon abonnement ».',
  paiement_indisponible: 'Le paiement en ligne est momentanément indisponible. Réessaie plus tard ou écris à lamia.brechet@outlook.fr.',
};
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const st = $('[data-abo-statut]'), btn = form.querySelector('[type=submit]');
  st.classList.remove('is-error');
  if (!form.cgv.checked) { st.textContent = ERREURS.cgv_required; st.classList.add('is-error'); form.cgv.focus(); return; }
  btn.disabled = true; st.textContent = 'Ouverture du paiement sécurisé…';
  try {
    const carte = choix.formule && $(`[data-formule="${choix.formule}"]`);
    const prix = carte?.querySelector(periode === 'an' ? '[data-prix-an]' : '[data-prix-mois]');
    const prixAttendu = prix ? Number(prix.dataset.prixCentimes) : undefined;
    const r = await fetch('/api/preorder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'abonnement_payer', cgv_accepted: true, nom: form.nom.value, email: form.email.value, periode, quantite: form.quantite.value, ...(Number.isInteger(prixAttendu) ? { prix_attendu: prixAttendu } : {}), ...choix }) });
    const d = await r.json().catch(() => ({}));
    if (d.error === 'prix_modifie') {
      await rafraichirTarifs({ force: true }); resume();
      throw new Error('Le tarif a changé depuis ton choix. Le nouveau prix est affiché : vérifie-le puis confirme à nouveau pour continuer.');
    }
    if (r.ok && d.url) { location.href = d.url; return; }
    throw new Error(ERREURS[d.error] || 'Le paiement n’a pas pu s’ouvrir. Réessaie dans un instant.');
  } catch (err) { st.textContent = err.message; st.classList.add('is-error'); btn.disabled = false; }
});

// Venue d'une carte « Choisir … » ailleurs sur le site : le formulaire de cette formule s'ouvre.
const voulue = new URLSearchParams(location.search).get('formule');
if (voulue && document.querySelector(`[data-choisir="${CSS.escape(voulue)}"]`)) ouvrir({ formule: voulue });

if (new URLSearchParams(location.search).get('paiement') === 'annule') {
  const a = $('[data-abo-alerte]'); a.textContent = 'Le paiement a été annulé : rien n’a été débité. Tu peux choisir à nouveau quand tu veux.'; a.hidden = false;
}

// Arrivée sur un service précis (depuis l'accueil) : on l'amène à l'écran une fois la page en place.
if (location.hash.startsWith('#unite-')) {
  // Une offre rangée ailleurs (couple, speed dating…) s'affiche quand on arrive par son lien.
  const cible = document.querySelector(location.hash); if (cible?.hasAttribute('data-unite-ailleurs')) cible.hidden = false;
  window.addEventListener('load', () => document.querySelector(location.hash)?.scrollIntoView({ block: 'start' }));
}
