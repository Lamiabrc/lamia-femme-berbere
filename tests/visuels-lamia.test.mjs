import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { PORTRAIT_LAMIA, LOGO_TAYRI, VISUELS_LAMIA_RETIRES, estVisuelLamiaRetire, remplacerVisuelsLamiaRetires } from '../lib/visuels-lamia.mjs';

const portrait = '/images/lamia/lamia-tatouages-480.webp';

test('portrait retiré : src et srcset remplacés sans toucher aux attributs ni aux hooks', () => {
  const html = `<img data-photo-lamia width="240" height="240" src="${portrait}?v=7#cadre" srcset="/images/lamia/lamia-portrait-tatouages-noir-320.webp 320w, /images/lamia/lamia-portrait-tatouages-noir-960.webp 960w" alt="Lamia">`;
  assert.equal(remplacerVisuelsLamiaRetires(html), `<img data-photo-lamia width="240" height="240" src="${PORTRAIT_LAMIA}?v=7#cadre" srcset="${PORTRAIT_LAMIA} 320w, ${PORTRAIT_LAMIA} 960w" alt="Lamia">`);
});

test('CSS, chaînes JS et JSON à slashs échappés gardent une syntaxe utilisable', () => {
  assert.equal(remplacerVisuelsLamiaRetires(`.portrait{background:url('${portrait}')}`), `.portrait{background:url('${PORTRAIT_LAMIA}')}`);
  const json = `{"photo":"${portrait.replaceAll('/', '\\/')}"}`;
  assert.equal(JSON.parse(remplacerVisuelsLamiaRetires(json)).photo, PORTRAIT_LAMIA);
  const unicode = portrait.replaceAll('/', '\\u002f');
  assert.equal(JSON.parse(remplacerVisuelsLamiaRetires(`{"photo":"${unicode}"}`)).photo, PORTRAIT_LAMIA);
});

test('métadonnées et URLs absolues : origine, paramètres et encodage conservés', () => {
  const ancienne = `https://lamia-femme-berbere.com${portrait}?v=3#portrait`;
  const nouvelle = `https://lamia-femme-berbere.com${PORTRAIT_LAMIA}?v=3#portrait`;
  assert.equal(remplacerVisuelsLamiaRetires(`<meta property="og:image" content="${ancienne}">`), `<meta property="og:image" content="${nouvelle}">`);
  for (const encoder of [encodeURIComponent, s => encodeURIComponent(encodeURIComponent(s))]) {
    assert.equal(remplacerVisuelsLamiaRetires(encoder(ancienne)), encoder(nouvelle));
  }
});

test('logos et ressources PNG : aucun format MIME de manifeste ou notification changé', () => {
  assert.equal(remplacerVisuelsLamiaRetires('/images/marque/lamia-logo-net-160.webp'), LOGO_TAYRI);
  const manifeste = { icons: [{ src: '/images/marque/confidences-icone-192.png', sizes: '192x192', type: 'image/png' }] };
  assert.deepEqual(JSON.parse(remplacerVisuelsLamiaRetires(JSON.stringify(manifeste))), { icons: [{ src: '/images/marque/tayri-icone-192.png', sizes: '192x192', type: 'image/png' }] });
  assert.equal(remplacerVisuelsLamiaRetires('/images/marque/badge-lfb.png'), '/images/marque/tayri-icone-192.png');
});

test('recette : chaque ressource retirée est reconnue et son remplacement existe sur disque', async () => {
  assert.ok(VISUELS_LAMIA_RETIRES.length > 30);
  for (const src of VISUELS_LAMIA_RETIRES) {
    assert.equal(estVisuelLamiaRetire(src), true, src);
    assert.equal(estVisuelLamiaRetire(`https://lamia-femme-berbere.com${src}?v=7`), true, src);
    assert.equal(estVisuelLamiaRetire(encodeURIComponent(src)), true, src);
    const dst = remplacerVisuelsLamiaRetires(src);
    assert.notEqual(dst, src, src);
    assert.equal(estVisuelLamiaRetire(dst), false, dst);
    assert.equal(remplacerVisuelsLamiaRetires(dst), dst);
    const chemin = new URL(`../public${dst}`, import.meta.url);
    await access(chemin);
    if (dst.endsWith('.png')) {
      const fichier = await readFile(chemin);
      assert.deepEqual([...fichier.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], dst);
      const taille = Number(dst.match(/-(\d+)\.png$/)?.[1]);
      assert.equal(fichier.readUInt32BE(16), taille, dst);
      assert.equal(fichier.readUInt32BE(20), taille, dst);
    }
  }
});

test('photos de membres, vrais produits, personnage Yemma et autres visuels conservés', () => {
  const conserves = [
    'https://storage.example/annonces/une-personne/photo.jpg',
    '/images/couvertures/werdi-320.webp',
    '/images/couvertures/werdi-640.webp',
    '/images/couvertures/werdi-1120.webp',
    '/images/marque/yemma-werdi-accueil-560.webp',
    '/images/marque/yemma-portrait-700.webp',
    '/images/collier/collier-mannequin-robe-kabyle-640.webp',
    '/images/lamia/lamia-salon-560.webp',
    '/images/marque/notif-lfb-2.png',
    '/images/marque/lfb-icone-192.png',
    '/favicon.ico',
    '/apple-touch-icon.png',
    `${portrait}.original`,
  ];
  for (const src of conserves) {
    assert.equal(estVisuelLamiaRetire(src), false, src);
    assert.equal(remplacerVisuelsLamiaRetires(src), src, src);
  }
});

test('les anciennes images ne reviennent pas par les champs éditables', async () => {
  const { defaults, applyOverrides } = await import('../content/editable.mjs');
  const d = defaults();
  assert.equal(d['images.hall-arch'], LOGO_TAYRI);
  const images = applyOverrides({ 'images.salle-accueil': portrait, 'images.lamia-portrait': `https://lamia-femme-berbere.com${portrait}?v=2` });
  assert.equal(images['salle-accueil'], PORTRAIT_LAMIA);
  assert.equal(images['lamia-portrait'], `https://lamia-femme-berbere.com${PORTRAIT_LAMIA}?v=2`);
});

test('les ressources injectées à l’exécution sont également remplacées', async () => {
  for (const fichier of ['../src/membre.js', '../public/menu-admin.js', '../public/sw.js', '../public/confidences-lamia.webmanifest', '../lib/live.mjs']) {
    const contenu = await readFile(new URL(fichier, import.meta.url), 'utf8');
    assert.equal(remplacerVisuelsLamiaRetires(contenu), contenu, fichier);
  }
});
