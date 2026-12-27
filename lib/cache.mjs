// Petit cache en mémoire (instance chaude) pour les calculs lourds du tableau de bord.
const CACHE = new Map();
export async function enCache(cle, calcul, ms = 10 * 60e3) {
  const x = CACHE.get(cle);
  if (x && Date.now() - x.t < ms) return x.v;
  const v = await calcul();
  if (v !== null && v !== undefined) CACHE.set(cle, { t: Date.now(), v });
  return v;
}

export async function enCacheHorodate(cle, calcul, ms = 10 * 60e3, now = () => new Date()) {
  return enCache(cle, async () => {
    const valeur = await calcul();
    return valeur === null || valeur === undefined ? null : { valeur, calcule_at: now().toISOString() };
  }, ms);
}

