// Ville, région et région d'origine : obligatoires pour tous (Lamia, 29 déc. 2026).
// Si l'une manque, une fenêtre la demande à l'ouverture de Mon espace ou de Découvrir, jusqu'à ce que ce soit rempli.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const lieuxManquants = (l) => !l || ['ville', 'region', 'origine'].some((k) => String(l[k] || '').trim().length < 2);
export function demanderLieux(lieux, enregistrer) {
  if (!lieuxManquants(lieux) || document.querySelector('dialog.lieux-obligatoires')) return false;
  const d = document.createElement('dialog'); d.className = 'lieux-obligatoires';
  d.innerHTML = `<form method="dialog" novalidate>
    <h2>Où vis-tu, et d’où viens-tu ?</h2>
    <p>Ces trois informations aident les autres à te trouver avec les filtres. Ta ville n’est jamais affichée sur ton profil.</p>
    <label>Ta ville<input name="ville" maxlength="80" autocomplete="address-level2" required value="${esc(lieux?.ville)}" placeholder="Lyon, Tizi Ouzou, Montréal…"></label>
    <label>Ta région<input name="region" maxlength="80" required value="${esc(lieux?.region)}" placeholder="Île-de-France, Kabylie, Québec…"></label>
    <label>Ta région ou ton village d’origine<input name="origine" maxlength="80" required value="${esc(lieux?.origine)}" placeholder="Azazga, Béjaïa, Aït Yenni…"></label>
    <p class="lieux-statut" role="status"></p>
    <p><button type="submit" class="btn btn-ink">Enregistrer</button></p>
  </form>`;
  document.body.append(d);
  const f = d.querySelector('form'), st = d.querySelector('.lieux-statut');
  d.addEventListener('cancel', (e) => e.preventDefault()); // obligatoire : pas de fermeture sans réponse
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = { ville: f.ville.value.trim(), region: f.region.value.trim(), origine: f.origine.value.trim() };
    const vide = Object.entries(v).find(([, x]) => x.length < 2);
    if (vide) { st.textContent = 'Remplis les trois champs, s’il te plaît.'; f[vide[0]].focus(); return; }
    const b = f.querySelector('button'); b.disabled = true; st.textContent = 'Enregistrement…';
    try { await enregistrer(v); d.close(); d.remove(); }
    catch { st.textContent = 'Ça n’a pas pu être enregistré. Réessaie dans un instant.'; b.disabled = false; }
  });
  try { d.showModal(); } catch { d.setAttribute('open', ''); }
  return true;
}
