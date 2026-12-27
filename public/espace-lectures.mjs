const erreurSession = () => Object.assign(new Error('session_changee'), { code: 'session_changee', locale: true });
const cleDe = s => s?.user?.id && s?.access_token ? `${s.user.id}\u0000${s.access_token}` : null;

// Aucun corps privé n'est conservé au-delà du compte, du jeton et de sa génération.
export function creerLecturesEspace({ direct, actionsGroupees, maintenant = () => Date.now(), duree = 30000 }) {
  const groupees = new Set(actionsGroupees), lectures = new Set([...groupees, 'annonce_mon_profil']);
  let cle = null, generation = 0, groupe = null;
  const vols = new Map(), zones = new Map();

  function synchroniser(session, { forcer = false } = {}) {
    const suivante = cleDe(session);
    if (!forcer && suivante === cle) return false;
    cle = suivante; generation++; groupe = null; vols.clear(); zones.clear();
    return true;
  }
  function capturer(session) {
    const attendue = cleDe(session), version = generation;
    const courante = () => Boolean(attendue && attendue === cle && version === generation);
    return { courante, verifier() { if (!courante()) throw erreurSession(); } };
  }
  function commencer(session, zone) {
    const lecture = capturer(session), version = (zones.get(zone) || 0) + 1;
    if (lecture.courante()) zones.set(zone, version);
    return { courante: () => lecture.courante() && zones.get(zone) === version };
  }
  function lancerGroupe(session, forcer = false) {
    const lecture = capturer(session); lecture.verifier();
    if (!forcer && groupe && maintenant() - groupe.t < duree) return groupe;
    const nouveau = { t: maintenant(), consommes: new Set(), pret: null };
    nouveau.pret = Promise.resolve().then(() => { lecture.verifier(); return direct({ action: 'annonce_espace' }, session); }).then(r => {
      lecture.verifier();
      if (!r?.reponses || typeof r.reponses !== 'object') throw new Error('lecture_indisponible');
      return r.reponses;
    });
    nouveau.pret.catch(() => {}); // Le profil peut réussir même si les autres blocs ne sont pas disponibles.
    groupe = nouveau;
    return nouveau;
  }
  function lire(body, session, { forcer = false } = {}) {
    const lecture = capturer(session);
    try { lecture.verifier(); } catch (e) { return Promise.reject(e); }
    const action = body?.action, lectureSimple = lectures.has(action) && Object.keys(body).length === 1;
    if (lectureSimple && !forcer && vols.has(action)) return vols.get(action);
    if (action === 'annonce_mon_profil') lancerGroupe(session, forcer);
    const lot = groupe;
    const utiliserGroupe = lectureSimple && !forcer && groupees.has(action) && lot && maintenant() - lot.t < duree && !lot.consommes.has(action);
    if (utiliserGroupe) lot.consommes.add(action);
    let demande;
    demande = Promise.resolve().then(async () => {
      lecture.verifier();
      if (utiliserGroupe) {
        const r = (await lot.pret)[action];
        lecture.verifier();
        if (!r || r.status !== 200 || r.body?.error) throw Object.assign(new Error(r?.body?.error || 'lecture_indisponible'), { code: r?.body?.error || 'lecture_indisponible' });
        return r.body;
      }
      const r = await direct(body, session);
      lecture.verifier();
      return r;
    }).finally(() => { if (vols.get(action) === demande) vols.delete(action); });
    if (lectureSimple) vols.set(action, demande);
    return demande;
  }
  function charger(session, nom, calcul, { forcer = false } = {}) {
    const lecture = capturer(session), cleVol = `externe:${nom}`;
    try { lecture.verifier(); } catch (e) { return Promise.reject(e); }
    if (!forcer && vols.has(cleVol)) return vols.get(cleVol);
    let demande;
    demande = Promise.resolve().then(() => { lecture.verifier(); return calcul(); }).then(r => { lecture.verifier(); return r; })
      .finally(() => { if (vols.get(cleVol) === demande) vols.delete(cleVol); });
    vols.set(cleVol, demande);
    return demande;
  }
  return { synchroniser, capturer, commencer, lire, charger };
}
