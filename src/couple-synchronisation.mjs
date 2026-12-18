// État de navigation privé au compte ; aucune ancienne session ne décide du menu.
export const CLE_SESSION = 'sb-tybwvxinigahhntfeeur-auth-token';
export const CLE_COUPLE = 'lfb-en-couple';
const FRAICHEUR = 60_000;
export function sessionLocale(stockage = globalThis.localStorage) {
  try { const s = JSON.parse(stockage.getItem(CLE_SESSION) || 'null'); return s?.user?.id && s.access_token ? s : null; } catch { return null; }
}
export function effacerCouple(stockage = globalThis.localStorage) {
  try { stockage.removeItem(CLE_COUPLE); } catch { /* stockage indisponible */ }
}
export function lireCouple(userId, stockage = globalThis.localStorage, maintenant = Date.now()) {
  try {
    const c = JSON.parse(stockage.getItem(CLE_COUPLE) || 'null');
    if (!userId || c?.userId !== userId || !Number.isFinite(c.lu) || maintenant - c.lu < 0 || maintenant - c.lu >= FRAICHEUR) { effacerCouple(stockage); return null; }
    return c;
  } catch { effacerCouple(stockage); return null; }
}
export function garderCouple(userId, etat, stockage = globalThis.localStorage, maintenant = Date.now()) {
  if (!userId) return effacerCouple(stockage);
  try { stockage.setItem(CLE_COUPLE, JSON.stringify({ userId, v: Boolean(etat.v), duo: Boolean(etat.duo), lu: maintenant })); } catch { /* stockage indisponible */ }
  globalThis.window?.dispatchEvent(new Event('lfb-couple-change'));
}

// Une lecture actuelle au plus, jamais dans un onglet caché. Une action ou un changement de
// compte invalide les réponses déjà parties, même si elles reviennent plus tard.
export function creerActualisationCouple({ session, lire, appliquer, visible, autorise = () => true, erreur = () => {} }) {
  let revision = 0, lecture = null;
  const invalider = () => { revision += 1; lecture = null; };
  const actualiser = () => {
    if (!visible() || !autorise()) return Promise.resolve();
    if (lecture) return lecture;
    const tour = revision;
    const enCours = (async () => {
      try {
        const s = await session();
        if (!s?.user?.id || !s.access_token || tour !== revision || !visible() || !autorise()) return;
        const r = await lire(s);
        const courant = await session();
        if (tour !== revision || courant?.user?.id !== s.user.id || !courant?.access_token || !visible() || !autorise()) return;
        await appliquer(r, s.user.id);
      } catch (e) { if (tour === revision && visible() && autorise()) erreur(e); }
    })().finally(() => { if (lecture === enCours) lecture = null; });
    lecture = enCours;
    return lecture;
  };
  return { actualiser, invalider };
}

// On garde les vrais nœuds des formulaires modifiés : valeurs, sélection de
// fichier et position du curseur survivent à la mise à jour des autres cartes.
export function protegerSaisiesCouple(zone) {
  const modifies = new WeakSet();
  const marquer = (e) => { const f = e.target.closest('form, [data-couple-abo-box]'); if (f) modifies.add(f); };
  zone.addEventListener('input', marquer); zone.addEventListener('change', marquer);
  const cle = (el) => [...el.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `${a.name}=${a.value}`).sort().join('|');
  const panneaux = 'form, [data-couple-abo-box]';
  const affichages = '[data-demande-form], [data-demande-ouvrir], [data-mariage-form], [data-cadeau-form], [data-couple-abo-box]';
  const details = (el) => `${cle(el)}|${el.querySelector('summary')?.textContent.trim() || ''}`;
  const proteger = (rendre) => {
    const focus = zone.ownerDocument.activeElement;
    const gardes = [...zone.querySelectorAll(panneaux)].filter((f) => modifies.has(f) || f.contains(focus) || f.querySelector('[data-soiree-payer]:not([hidden])'));
    const ouverts = new Map([...zone.querySelectorAll('details')].map((d) => [details(d), d.open]));
    const visibles = new Map([...zone.querySelectorAll(affichages)].map((e) => [cle(e), e.hidden]));
    rendre();
    for (const f of gardes) {
      const nouveau = [...zone.querySelectorAll(panneaux)].find((n) => cle(n) === cle(f));
      if (nouveau) nouveau.replaceWith(f);
    }
    for (const d of zone.querySelectorAll('details')) if (ouverts.has(details(d))) d.open = ouverts.get(details(d));
    for (const e of zone.querySelectorAll(affichages)) if (visibles.has(cle(e))) e.hidden = visibles.get(cle(e));
    if (zone.contains(focus)) focus.focus({ preventScroll: true });
  };
  proteger.marquer = (formulaire) => { if (formulaire) modifies.add(formulaire); };
  return proteger;
}
