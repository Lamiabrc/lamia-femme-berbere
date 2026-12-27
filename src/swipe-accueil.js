// Aperçus publics : choix explicite, cartes minimales et aucun intérêt envoyé sans compte.
import { api, PUBLIC_KEY } from './confidences-commun.js';
import { createClient } from '/vendor/supabase.mjs';
import { CLE_RECHERCHE, CLE_INTENTION, REASSURANCE_INTERET, selectionApercus, carteApercu, compteApercus } from './apercus-profils.mjs';

const preference = () => { try { const g = localStorage.getItem(CLE_RECHERCHE); return ['femme', 'homme'].includes(g) ? g : null; } catch { return null; } };
const retenir = (g) => { try { localStorage.setItem(CLE_RECHERCHE, g); } catch { /* Stockage facultatif. */ } };

function inviter(ref, retourFocus) {
  try { localStorage.setItem(CLE_INTENTION, String(ref)); } catch { /* Intention facultative, aucun envoi. */ }
  document.querySelector('[data-apercu-dialogue]')?.remove();
  const d = document.createElement('dialog');
  d.className = 'apercu-dialogue'; d.dataset.apercuDialogue = ''; d.setAttribute('aria-labelledby', 'apercu-dialogue-titre');
  d.innerHTML = `<h2 id="apercu-dialogue-titre">Ce profil t’intéresse ?</h2><p>${REASSURANCE_INTERET}</p><div class="swipe-invite-liens"><a class="po-btn" href="/rencontres/#confier">Créer mon profil gratuitement</a><a class="po-btn-verre" href="/mon-espace/">J’ai déjà un compte</a><button type="button" class="confirmer-lien" data-apercu-fermer>Continuer à regarder</button></div>`;
  document.body.append(d);
  const fermer = () => { d.close?.(); d.remove(); retourFocus?.focus(); };
  d.querySelector('[data-apercu-fermer]').addEventListener('click', fermer);
  // Sur /rencontres/, le lien ne change que l'ancre : fermer aussi le dialogue.
  d.querySelectorAll('a').forEach(lien => lien.addEventListener('click', () => { d.close?.(); d.remove(); }));
  d.addEventListener('cancel', (e) => { e.preventDefault(); fermer(); });
  d.addEventListener('click', (e) => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) fermer(); } });
  d.showModal();
}

export async function monterApercuPublic(bloc, { membre = false } = {}) {
  if (!bloc || bloc.dataset.apercuMonte) return;
  bloc.dataset.apercuMonte = '1';
  let genre = preference(), annonces = [], limite = 6, charge = false, echec = false, version = 0;
  const passes = new Set();
  const pile = bloc.querySelector('[data-inv-pile]');
  if (!pile) return;
  pile.classList.remove('swipe-pile'); pile.classList.add('apercus-grille');
  const ancienBoutons = bloc.querySelector('[data-inv-boutons]'); if (ancienBoutons) ancienBoutons.hidden = true;
  const titre = bloc.querySelector('[data-inv-titre]'); if (titre) titre.textContent = 'Découvre les annonces anonymes';
  if (!bloc.querySelector('[data-apercu-choix]')) pile.insertAdjacentHTML('beforebegin', `<fieldset class="apercu-choix" data-apercu-choix><legend>Qui souhaites-tu rencontrer ?</legend><button type="button" class="po-btn-verre" data-apercu-genre="femme" aria-pressed="false">Je cherche une femme</button><button type="button" class="po-btn-verre" data-apercu-genre="homme" aria-pressed="false">Je cherche un homme</button></fieldset><p class="apercu-compte" role="status" data-apercu-compte></p><p class="apercu-statut" role="status" data-apercu-statut></p>`);
  if (!bloc.querySelector('[data-apercu-compte]')) pile.insertAdjacentHTML('beforebegin', '<p class="apercu-compte" role="status" data-apercu-compte></p>');
  if (!bloc.querySelector('[data-apercu-statut]')) pile.insertAdjacentHTML('beforebegin', '<p class="apercu-statut" role="status" data-apercu-statut></p>');
  if (!bloc.querySelector('[data-apercu-plus]')) pile.insertAdjacentHTML('afterend', '<p class="apercu-suite"><button type="button" class="po-btn-verre" data-apercu-plus hidden>Voir plus d’annonces</button></p>');
  const compte = bloc.querySelector('[data-apercu-compte]'), statut = bloc.querySelector('[data-apercu-statut]');
  const changer = bloc.querySelector('[data-inv-changer]'); if (changer) changer.hidden = true;
  const formulaire = bloc.querySelector('[data-cherche-profil]');

  function afficher() {
    bloc.querySelectorAll('[data-apercu-genre]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.apercuGenre === genre)));
    compte.textContent = echec ? 'Nombre d’annonces indisponible pour le moment.' : !charge && genre ? 'Chargement des profils…' : compteApercus(annonces, genre);
    const cartes = selectionApercus(annonces, genre, passes, limite);
    const dejaParcouru = !cartes.length && selectionApercus(annonces, genre, new Set(), Infinity).length > 0;
    if (echec) pile.innerHTML = '<p class="apercu-vide">Les annonces n’ont pas pu être chargées. Réessaie dans un instant.</p>';
    else if (!genre) pile.innerHTML = '<p class="apercu-vide">Choisis « Je cherche une femme » ou « Je cherche un homme ». Aucun compte n’est nécessaire pour regarder.</p>';
    else if (!charge) pile.innerHTML = '<p class="apercu-vide">Chargement des profils…</p>';
    else if (!cartes.length) pile.innerHTML = dejaParcouru
      ? '<p class="apercu-vide">Tu as parcouru les annonces disponibles.</p><p><button type="button" class="po-btn-verre" data-apercu-revoir>Revoir les annonces</button></p>'
      : '<p class="apercu-vide">Aucune annonce publique autorisée ne correspond à ce choix pour le moment.</p>';
    else pile.innerHTML = cartes.map(carteApercu).join('');
    bloc.querySelector('[data-apercu-plus]').hidden = echec || !charge || !genre || selectionApercus(annonces, genre, passes, Infinity).length <= limite;
  }
  const choisirGenre = (g) => { if (!['femme', 'homme'].includes(g)) return; genre = g; retenir(g); limite = 6; afficher(); };
  function chercher(valeur) {
    const st = formulaire?.querySelector('[data-cherche-statut]');
    if (!/^\d{1,10}$/.test(String(valeur || '').trim())) { if (st) st.textContent = 'Écris le numéro du profil.'; return; }
    const ref = Number(valeur), a = annonces.find((p) => p.ref === ref);
    if (!a) { if (st) st.textContent = `Le profil n° ${ref} n’est pas visible dans cet aperçu public.`; return; }
    if (st) st.textContent = '';
    annonces = [a, ...annonces.filter((p) => p !== a)]; passes.delete(ref); choisirGenre(a.genre);
    pile.querySelector(`[data-apercu-ref="${ref}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  formulaire?.addEventListener('submit', (e) => { e.preventDefault(); chercher(formulaire.elements.ref.value); });
  bloc.addEventListener('click', (e) => {
    const choix = e.target.closest('[data-apercu-genre]'); if (choix) return choisirGenre(choix.dataset.apercuGenre);
    const passer = e.target.closest('[data-apercu-passer]'); if (passer) { passes.add(Number(passer.dataset.apercuPasser)); afficher(); return; }
    if (e.target.closest('[data-apercu-revoir]')) {
      for (const a of annonces) if (a.genre === genre) passes.delete(a.ref);
      limite = 6; afficher(); return;
    }
    const interet = e.target.closest('[data-apercu-interet]'); if (interet) {
      const ref = Number(interet.dataset.apercuInteret);
      if (membre) { location.assign(`/rencontres/swipe/?profil=${ref}`); return; }
      inviter(ref, interet); return;
    }
    if (e.target.closest('[data-apercu-plus]')) { limite += 6; afficher(); }
    if (e.target.closest('[data-apercu-reessayer]')) charger();
  });
  async function charger() {
    const requete = ++version;
    let minuteur;
    charge = false; echec = false; statut.textContent = 'Chargement des profils…'; afficher();
    try {
      const r = await Promise.race([api({ action: 'annonces_apercus' }), new Promise((_, rejeter) => { minuteur = setTimeout(() => rejeter(new Error('delai')), 15000); })]);
      if (requete !== version) return;
      if (!Array.isArray(r.annonces)) throw new Error('reponse_apercus_invalide');
      annonces = r.annonces; charge = true; statut.textContent = ''; afficher();
      const ref = new URLSearchParams(location.search).get('profil'); if (ref) chercher(ref);
    } catch {
      if (requete !== version) return;
      charge = true; echec = true; annonces = []; afficher();
      statut.innerHTML = 'Le chargement des profils n’a pas abouti. <button type="button" class="confirmer-lien" data-apercu-reessayer>Réessayer</button>';
    } finally { clearTimeout(minuteur); }
  }
  afficher();
  await charger();
}

const bloc = document.querySelector('[data-swipe-accueil]');
if (bloc) {
  (async () => {
    let membre = false;
    try { const s = createClient('https://tybwvxinigahhntfeeur.supabase.co', PUBLIC_KEY); membre = Boolean((await s.auth.getSession()).data.session); } catch { /* Public sans session. */ }
    await monterApercuPublic(bloc, { membre });
  })();
}

const deplier = () => { try { const el = location.hash.length > 1 && document.querySelector(location.hash); const d = el?.closest('details'); if (d) d.open = true; } catch { /* Ancre sans cible. */ } };
deplier(); addEventListener('hashchange', deplier);
