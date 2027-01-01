// « Le débat de Lamia ce soir » : tout le monde vote ; les résultats détaillés et l'avis écrit sont pour les membres.
import { api, esc, PUBLIC_KEY } from './confidences-commun.js';
import { createClient } from '/vendor/supabase.mjs';

const CHOIX = [['oui', 'Oui'], ['non', 'Non'], ['nuance', 'Nuancé']];
const ERREURS = { debat_ferme: 'Ce débat est terminé. Recharge la page pour voir le nouveau.', trop_de_votes: 'Beaucoup de votes depuis cette connexion. Connecte-toi pour voter.', login_required: 'Reconnecte-toi pour envoyer ton avis.', empty: 'Écris ton avis en quelques mots.', trop_d_avis: 'Lamia a déjà reçu tes deux avis pour ce soir.' };
let secours = null;
function appareil() {
  try { let v = localStorage.getItem('tayri-debat'); if (!v) { v = crypto.randomUUID(); localStorage.setItem('tayri-debat', v); } return v; }
  catch { return (secours ||= crypto.randomUUID()); }
}
const barres = (r) => `<div class="debat-resultats">${r.parts.map((p) => `<p><span>${CHOIX.find(([c]) => c === p.choix)[1]}</span><i aria-hidden="true"><b style="inline-size:${Number(p.pct)}%"></b></i><strong>${Number(p.pct)} %</strong></p>`).join('')}<small>${Number(r.total)} <span>${r.total > 1 ? 'votes' : 'vote'}</span></small></div>`;

async function monter(bloc) {
  let token = null, e;
  try { token = (await createClient('https://tybwvxinigahhntfeeur.supabase.co', PUBLIC_KEY).auth.getSession()).data.session?.access_token || null; } catch { /* visiteur */ }
  const corps = bloc.querySelector('[data-debat-corps]');
  const charger = async () => { e = await api({ action: 'debat_etat', appareil: appareil() }, token); };
  const dire = (t) => { const s = corps.querySelector('[role=status]'); if (s) s.textContent = t; };
  function afficher() {
    if (!e.debat) { bloc.hidden = true; return; }
    const suite = !e.mon_vote ? '' : e.membre
      ? `${e.resultats ? barres(e.resultats) : ''}<form data-debat-avis><label>Ton avis pour le live de ce soir <small>(lu sans ton nom)</small><textarea name="texte" rows="2" maxlength="400" required></textarea></label><button class="po-btn-verre" type="submit">Envoyer à Lamia</button></form>`
      : '<div class="debat-invite"><p><strong>Ton vote est compté.</strong> <span>Crée ta fiche gratuite pour voir les résultats, donner ton avis et rencontrer des personnes qui partagent tes valeurs.</span></p><a class="po-btn" href="/rencontres/#confier">Créer ma fiche gratuite (2 min)</a><a class="text-link" href="/mon-espace/">J’ai déjà un compte</a></div>';
    corps.innerHTML = `<p class="debat-question">${esc(e.debat.question)}</p><div class="debat-votes" role="group" aria-label="Ton vote">${CHOIX.map(([c, t]) => `<button type="button" data-debat-choix="${c}" aria-pressed="${e.mon_vote === c}">${t}</button>`).join('')}</div>${suite}<p class="form-status" role="status"></p>`;
    bloc.hidden = false;
  }
  bloc.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-debat-choix]'); if (!b) return;
    const tous = corps.querySelectorAll('[data-debat-choix]'); tous.forEach((x) => { x.disabled = true; });
    try { const r = await api({ action: 'debat_vote', debat: e.debat.id, choix: b.dataset.debatChoix, appareil: appareil() }, token); e = { ...e, ...r }; window.lfbEvent?.('debat_vote'); afficher(); corps.querySelector(`[data-debat-choix="${r.mon_vote}"]`)?.focus(); }
    catch (err) { tous.forEach((x) => { x.disabled = false; }); dire(ERREURS[err.code] || 'Ton vote n’est pas passé. Réessaie.'); }
  });
  bloc.addEventListener('submit', async (ev) => {
    const f = ev.target.closest('[data-debat-avis]'); if (!f) return; ev.preventDefault();
    const b = f.querySelector('button'); b.disabled = true;
    try { await api({ action: 'debat_avis', debat: e.debat.id, texte: f.texte.value }, token); f.remove(); dire('Ton avis est arrivé chez Lamia. Merci !'); }
    catch (err) { b.disabled = false; dire(ERREURS[err.code] || 'Ton avis n’est pas parti. Réessaie.'); }
  });
  try { await charger(); afficher(); } catch { bloc.hidden = true; }
  if (!bloc.hidden && location.hash === '#debat') bloc.scrollIntoView();
}
document.querySelectorAll('[data-debat]').forEach(monter);
