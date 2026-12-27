// Pont ESM pour les consommateurs existants ; le proxy charge le CJS nativement.
import routing from './partage-routing.cjs';

export const shareRewriteUrl = routing.shareRewriteUrl;
