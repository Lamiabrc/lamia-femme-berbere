// Product cards are generated at build time from the already-public active catalogue.
// No image download, private profile data, or network request is performed here.
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cardSvg } from './og-card.mjs';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Conservative widths for Georgia bold/Arial. Long words are split, never allowed
// to flow into the pictogram or outside the image. Only the headline is shortened.
function emWidth(text) {
  return [...text].reduce((n, c) => n + (/[MWŒœ@%]/u.test(c) ? .98 : /[ilI1.,:;'!|]/u.test(c) ? .34 : c === ' ' ? .32 : /[A-ZÀ-Þ]/u.test(c) ? .77 : .63), 0);
}

function wrap(text, maxEm) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && emWidth(line + ' ' + word) > maxEm) { lines.push(line); line = ''; }
    if (emWidth(word) <= maxEm) { line = line ? `${line} ${word}` : word; continue; }
    for (const char of word) {
      if (line && emWidth(line + char) > maxEm) { lines.push(line); line = ''; }
      line += char;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function productCard(product) {
  if (!product || typeof product.slug !== 'string' || !SLUG.test(product.slug) || product.slug.length > 120 || (product.status && product.status !== 'active')) return null;
  if (typeof product.name !== 'string' || /[\u0000-\u001f\u007f]/u.test(product.name)) return null;
  const name = product.name.trim().replace(/\s+/gu, ' ');
  if (!name || [...name].length > 200) return null;
  let headline = name.split(' ').slice(0, 7).join(' ');
  // Keep the headline within three short lines, with at most seven large words.
  while (wrap(headline, 10.4).length > 3) {
    const words = headline.split(' ');
    headline = words.length > 1 ? words.slice(0, -1).join(' ') : [...headline].slice(0, -1).join('');
  }
  if (headline !== name) headline = headline.replace(/[.,;:!?…]+$/u, '') + '…';
  while (wrap(headline, 10.4).length > 3) headline = [...headline].slice(0, -2).join('') + '…';
  const lines = wrap(headline, 10.4);
  const detail = headline === name ? 'La boutique de Lamia' : name;
  let secondarySize = 28;
  let secondaryLines = wrap(detail, 665 / secondarySize);
  while (secondaryLines.length > 4 && secondarySize > 20) {
    secondarySize -= 2;
    secondaryLines = wrap(detail, 665 / secondarySize);
  }
  // An extreme catalogue title uses the normal boutique fallback. No cropped name.
  if (secondaryLines.length > 4) return null;
  return {
    id: `product-${product.slug}`, title: name, text: name,
    lines, secondaryLines, secondarySize, secondaryTop: 414,
    top: lines.length === 3 ? 225 : lines.length === 2 ? 270 : 293,
    size: 62, icon: /livre|book/u.test(product.product_type || '') ? 'book' : 'jewel',
  };
}

/**
 * Generate JPGs into an explicitly supplied build staging directory.
 * Returns Map<slug, stem>, e.g. "bague-kabyle" -> "product-bague-kabyle".
 * Missing entries must use the existing /og/boutique.jpg?v=2 fallback.
 * The manifest preserves the full product name alongside its emitted image.
 */
export async function generateProductOg(products, outputDir) {
  const images = new Map();
  const manifest = [];
  if (!Array.isArray(products) || !products.length) return images;
  try { await mkdir(outputDir, { recursive: true }); } catch { return images; }
  for (const product of products) {
    const card = productCard(product);
    if (!card || images.has(product.slug)) continue;
    try {
      const jpg = await sharp(Buffer.from(cardSvg(card))).jpeg({ quality: 87, mozjpeg: true, chromaSubsampling: '4:4:4' }).toBuffer();
      const { width, height, format } = await sharp(jpg).metadata();
      if (format !== 'jpeg' || width !== 1200 || height !== 630) continue;
      await writeFile(join(outputDir, `${card.id}.jpg`), jpg);
      images.set(product.slug, card.id);
      manifest.push({ slug: product.slug, name: product.name, displayedName: card.text, headline: card.lines.join(' '), image: `/og/${card.id}.jpg?v=2`, width, height, bytes: jpg.length });
    } catch { /* Per-product failure uses the brand's boutique fallback. */ }
  }
  // The manifest is useful for review, but its failure cannot break the page build.
  await writeFile(join(outputDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n').catch(() => {});
  return images;
}
