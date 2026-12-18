// Petites règles du parcours swipe, sans accès aux données des membres.
export function actionClavierSwipe(e, racine = globalThis.document) {
  if (e.defaultPrevented || e.isComposing || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return null;
  const action = { ArrowRight: 'oui', ArrowLeft: 'non', Backspace: 'annuler' }[e.key];
  if (!action) return null;
  const controles = 'input,textarea,select,button,a,[role="textbox"],[role="combobox"],[role="spinbutton"],[role="slider"],[contenteditable]:not([contenteditable="false"])';
  const saisie = (el) => el?.isContentEditable || el?.closest?.(controles);
  if (saisie(e.target) || saisie(racine?.activeElement)) return null;
  if (racine?.querySelector?.('.swipe-fenetre,dialog[open],[role="dialog"]:not([hidden]):not([aria-hidden="true"]),[aria-modal="true"]:not([hidden]):not([aria-hidden="true"]),[data-filtres]:not([hidden])')) return null;
  return action;
}

export function bornerHistoriqueSwipe(historique, max = 1) {
  const propres = (Array.isArray(historique) ? historique : []).filter((d) =>
    d?.profil && Number.isSafeInteger(Number(d.profil.ref)) && Number(d.profil.ref) > 0 && ['oui', 'non'].includes(d.choix),
  );
  const limite = max === 0 ? 0 : Number.isSafeInteger(max) && max > 0 ? max : 1;
  return limite ? propres.slice(-limite) : propres;
}

const cleHistorique = (compte) => compte ? `lfb-swipe-historique:${encodeURIComponent(compte)}` : null;
export function lireHistoriqueSwipe(stockage, compte, max) {
  const cle = cleHistorique(compte);
  if (!cle) return [];
  try { return bornerHistoriqueSwipe(JSON.parse(stockage.getItem(cle) || '[]'), max); }
  catch { return []; }
}
export function ecrireHistoriqueSwipe(stockage, compte, historique, max) {
  const cle = cleHistorique(compte);
  if (!cle) return;
  try { stockage.setItem(cle, JSON.stringify(bornerHistoriqueSwipe(historique, max).slice(-50))); }
  catch { /* L'annulation reste utilisable pendant cette ouverture. */ }
}

const sessionErreur = (code) => Object.assign(new Error(code), { code });
const erreurLecture = (e) => sessionErreur(e?.status === 0 || e?.status >= 500 || e?.name === 'AuthRetryableFetchError' ? 'session_indisponible' : 'login_required');

export function creerLecteurSessionSwipe(auth, { compte = () => null, maintenant = Date.now } = {}) {
  let lecture = null;
  return function lireSession() {
    // Deux boutons peuvent demander le jeton ensemble : un seul renouvellement.
    if (lecture) return lecture;
    lecture = (async () => {
      let r;
      try { r = await auth.getSession(); }
      catch { throw sessionErreur('session_indisponible'); }
      if (r.error) throw erreurLecture(r.error);
      let session = r.data?.session;
      if (!session?.access_token || !session.user?.id) throw sessionErreur('login_required');
      if (compte() && session.user.id !== compte()) throw sessionErreur('session_changee');
      if (Number.isFinite(session.expires_at) && session.expires_at * 1000 <= maintenant() + 30000) {
        try { r = await auth.refreshSession(); }
        catch { throw sessionErreur('session_indisponible'); }
        if (r.error) throw erreurLecture(r.error);
        session = r.data?.session;
      }
      if (!session?.access_token || !session.user?.id || (Number.isFinite(session.expires_at) && session.expires_at * 1000 <= maintenant())) throw sessionErreur('login_required');
      if (compte() && session.user.id !== compte()) throw sessionErreur('session_changee');
      return session;
    })().finally(() => { lecture = null; });
    return lecture;
  };
}
