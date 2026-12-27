// Date civile en UTC : le même contrôle s'applique dans le formulaire et sur le serveur.
// La date reste privée ; seuls les âges calculés sont projetés dans les profils publics.
export function ageDepuisNaissance(iso, maintenant = new Date()) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [annee, mois, jour] = iso.split('-').map(Number);
  const d = new Date(`${iso}T12:00:00Z`);
  if (!Number.isFinite(d.getTime()) || d.getUTCFullYear() !== annee || d.getUTCMonth() + 1 !== mois || d.getUTCDate() !== jour || !Number.isFinite(maintenant.getTime())) return null;
  const date = maintenant.toISOString().slice(0, 10);
  if (iso > date) return null;
  let age = maintenant.getUTCFullYear() - annee;
  if (maintenant.getUTCMonth() + 1 < mois || maintenant.getUTCMonth() + 1 === mois && maintenant.getUTCDate() < jour) age -= 1;
  return age;
}
export function verifierNaissance(iso, maintenant = new Date()) {
  const age = ageDepuisNaissance(iso, maintenant);
  if (age === null || age > 99) return { ok: false, age, error: 'invalid_birth_date' };
  if (age < 18) return { ok: false, age, error: 'mineur' };
  return { ok: true, age };
}
export function dateMajorite(maintenant = new Date()) {
  const annee = maintenant.getUTCFullYear() - 18, mois = maintenant.getUTCMonth();
  const jour = Math.min(maintenant.getUTCDate(), new Date(Date.UTC(annee, mois + 1, 0)).getUTCDate());
  return `${annee}-${String(mois + 1).padStart(2, '0')}-${String(jour).padStart(2, '0')}`;
}
