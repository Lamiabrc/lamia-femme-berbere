// Action card authoring: the generated JPGs are committed.
// Recreate the cards: npm ci (sharp@0.35.6), then node build/generate-og.mjs
// Windows/macOS/Linux: install Georgia and Arial, or use their serif/sans fallbacks.
import sharp from 'sharp';
import { cardSvg } from './og-card.mjs';
import { IMAGE_VERSION } from '../lib/partage.mjs';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT = join(ROOT, 'public/og');
const REVIEW = join(ROOT, 'docs/partage');
const WIDTH = 1200, HEIGHT = 630;
const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const CARDS = [
  { id: 'accueil', label: 'Accueil', text: 'TAYRI, trouve ton âme sœur kabyle', lines: ['TAYRI, trouve ton', 'âme sœur kabyle'], icon: 'heart', size: 69 },
  { id: 'annonce', label: 'Annonce', text: 'Annonce de mariage kabyle', lines: ['Annonce de', 'mariage kabyle'], icon: 'envelope', size: 76 },
  { id: 'live', label: 'Live', text: 'LIVE TAYRI d Zwadj, généralement le soir', lines: ['LIVE TAYRI', 'd Zwadj,'], secondary: 'généralement le soir', icon: 'live', size: 78 },
  { id: 'inscription', label: 'Inscription', text: 'Rejoins TAYRI, profils examinés par Lamia', lines: ['Rejoins TAYRI,', 'profils examinés', 'par Lamia'], icon: 'check', size: 64 },
  { id: 'agence', label: 'Agence', text: "L'agence matrimoniale de Lamia", lines: ["L'agence", 'matrimoniale', 'de Lamia'], icon: 'rings', size: 74 },
  { id: 'boutique', label: 'Boutique', text: 'La boutique de Lamia, bijoux kabyles et livres', lines: ['La boutique', 'de Lamia,'], secondary: 'bijoux kabyles et livres', icon: 'jewel', size: 78 },
  { id: 'couple', label: 'Couple', text: 'Notre espace de couple TAYRI', lines: ['Notre espace', 'de couple TAYRI'], icon: 'couple', size: 74 },
  { id: 'demande', label: 'Demande', text: 'Et si on se mariait ?', lines: ['Et si on', 'se mariait ?'], icon: 'ring', size: 84 },
  { id: 'histoire', label: 'Histoire', text: 'Lamia Femme Berbère, une mémoire, une transmission', lines: ['Lamia Femme Berbère,', 'une mémoire,', 'une transmission'], icon: 'book', size: 57 },
  { id: '404', label: 'Page introuvable', text: "Cette page s'est perdue en Kabylie", lines: ['Cette page', "s'est perdue", 'en Kabylie'], icon: 'mountains', size: 74 },
  { id: 'tayri', label: 'Secours TAYRI', text: 'TAYRI Lamia Femme Berbère', lines: ['TAYRI'], secondary: 'Lamia Femme Berbère', icon: 'heart', size: 120 },
];


await mkdir(OUTPUT, { recursive: true });
await mkdir(join(REVIEW, 'sources-visuels'), { recursive: true });
const manifest = [];
for (const card of CARDS) {
  if (card.lines.join(' ').split(/\s+/).length > 7) throw new Error(`Trop de mots en gros caractères : ${card.id}`);
  if ([...card.lines, card.secondary].filter(Boolean).join(' ') !== card.text) throw new Error(`Texte non conforme : ${card.id}`);
  const svg = cardSvg(card);
  await writeFile(join(REVIEW, 'sources-visuels', `${card.id}.svg`), svg);
  const jpg = await sharp(Buffer.from(svg)).jpeg({ quality: 87, mozjpeg: true, chromaSubsampling: '4:4:4' }).toBuffer();
  await writeFile(join(OUTPUT, `${card.id}.jpg`), jpg);
  const { width, height } = await sharp(jpg).metadata();
  if (width !== WIDTH || height !== HEIGHT) throw new Error(`Dimensions non conformes : ${card.id}`);
  manifest.push({ id: card.id, label: card.label, texte: card.text, grosCaracteres: card.lines.join(' '), complement: card.secondary || null, fichier: `/og/${card.id}.jpg?v=${IMAGE_VERSION}`, width, height, octets: jpg.length });
  console.log(`${card.id}.jpg : ${width}×${height}, ${(jpg.length / 1024).toFixed(1)} Kio`);
}
await writeFile(join(REVIEW, 'visuels.json'), JSON.stringify(manifest, null, 2) + '\n');

const TILE_W = 600, TILE_H = 352, COLS = 2, ROWS = Math.ceil(CARDS.length / COLS);
const composites = [];
for (let i = 0; i < CARDS.length; i++) {
  const card = CARDS[i];
  const img = await sharp(await readFile(join(OUTPUT, `${card.id}.jpg`))).resize(TILE_W, 315).toBuffer();
  const label = Buffer.from(`<svg width="600" height="37"><rect width="600" height="37" fill="#fffaf3"/><text x="16" y="25" font-family="Arial, sans-serif" font-size="18" fill="#4c1325">${escape(card.label)} · /og/${card.id}.jpg</text></svg>`);
  composites.push({ input: img, top: Math.floor(i / COLS) * TILE_H, left: (i % COLS) * TILE_W });
  composites.push({ input: label, top: Math.floor(i / COLS) * TILE_H + 315, left: (i % COLS) * TILE_W });
}
await sharp({ create: { width: COLS * TILE_W, height: ROWS * TILE_H, channels: 3, background: '#f0e6dc' } }).composite(composites).jpeg({ quality: 90 }).toFile(join(REVIEW, 'planche-visuels.jpg'));
await writeFile(join(REVIEW, 'visuels.html'), `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Visuels TAYRI — validation avant publication</title><style>
body{margin:0;background:#f8f2eb;color:#392b34;font:17px/1.5 system-ui,sans-serif}main{max-width:1280px;margin:auto;padding:32px}h1{color:#7a1f35;font-family:Georgia,serif}header p{max-width:950px}article{background:white;border:1px solid #e5d7cd;border-radius:12px;overflow:hidden;margin:22px 0}article img{width:100%;display:block}article div{padding:18px 22px}h2{font-size:20px;margin:0 0 8px}p{margin:6px 0}code{font-size:14px}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:22px}@media(max-width:800px){.grid{grid-template-columns:1fr}main{padding:18px}}</style></head>
<body><main><header><h1>Aperçus de partage TAYRI</h1><p>Proposition à valider avant toute mise en production. Bordeaux <code>#7a1f35</code>, or <code>#bc9149</code>, motifs géométriques amazighs discrets et cœur doré. Aucune personne photographiée. Les textes demandés sont reproduits intégralement ; pour le live et la boutique, le complément apparaît plus petit afin de limiter le grand titre à sept mots.</p><p>Chaque fichier JPG mesure 1200 × 630 pixels. Les images présentées ici sont locales ; les URLs publiques versionnées ne seront disponibles qu'après un déploiement autorisé.</p></header><section class="grid">${manifest.map((m) => `<article><img src="../../public/og/${m.id}.jpg" width="1200" height="630" alt="${escape(m.texte)}"><div><h2>${escape(m.label)}</h2><p>Texte exact : « ${escape(m.texte)} »</p><p><code>${m.fichier}</code> · ${(m.octets / 1024).toFixed(1)} Kio</p>${m.complement ? `<p>Complément en caractères plus petits : « ${escape(m.complement)} ».</p>` : ''}${m.id === 'annonce' ? '<p>Version générique : aucune donnée de personne n’est incluse. Toute déclinaison nécessite un consentement spécifique.</p>' : ''}</div></article>`).join('')}</section></main></body></html>`);
