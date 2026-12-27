'use strict';

const ANNOUNCEMENT_PATHS = new Set(['/rencontres/', '/rencontres/swipe/']);
const PROFILE_REF = /^[1-9]\d{0,9}$/;

function shareRewriteUrl(input) {
  const url = new URL(input);
  const profil = url.searchParams.get('profil');
  const annonce = ANNOUNCEMENT_PATHS.has(url.pathname) && PROFILE_REF.test(profil || '');
  const demande = url.pathname === '/notre-couple/' && url.searchParams.get('onglet') === 'mariage';
  if (!annonce && !demande) return null;

  const target = new URL('/api/partage/', url.origin);
  target.searchParams.set('route', url.pathname);
  if (annonce) target.searchParams.set('profil', profil);
  else target.searchParams.set('onglet', 'mariage');
  return target;
}

module.exports = { shareRewriteUrl };
