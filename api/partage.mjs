import { readFileSync } from 'node:fs';
import { applyShareMetadata, SHARE_TEMPLATES } from '../lib/partage.mjs';

// HTML identique au pré-rendu, métadonnées choisies avant envoi au robot ou navigateur.
// Aucune session ni lecture de données personnelles pour produire l'aperçu.
export function createShareHandler(loadSnapshot) {
  let templates;
  return function serveSharePage(request) {
    const url = new URL(request.url);
    const path = url.searchParams.get('route');
    const fr = path?.replace(/^\/(en|ar|kab)(?=\/)/, '');
    if (!SHARE_TEMPLATES.includes(fr)) return new Response('Page introuvable', { status: 404 });
    templates ||= loadSnapshot();
    if (!templates.pages[path]) return new Response('Page introuvable', { status: 404 });
    const html = applyShareMetadata(templates.pages[path], { path, search: url.search, availableImages: new Set(templates.images) });
    return new Response(html, { headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    } });
  };
}

const serveGeneratedPage = createShareHandler(() => JSON.parse(readFileSync(new URL('../lib/share-pages.generated.json', import.meta.url), 'utf8')));
export function GET(request) { return serveGeneratedPage(request); }
