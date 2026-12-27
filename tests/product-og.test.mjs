import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { cardSvg } from '../build/og-card.mjs';
import { generateProductOg, productCard } from '../build/product-og.mjs';

test('product previews keep exact Unicode titles, escape markup, and limit large headings', () => {
  const name = 'Bijoux kabyles à offrir & livre « Mémoire de Yemma » <script>';
  const card = productCard({ slug: 'bijoux-yemma', name });
  assert.ok(card);
  assert.ok(card.lines.join(' ').split(/\s+/u).length <= 7);
  assert.equal(card.secondaryLines.join(' '), name);
  const svg = cardSvg(card);
  assert.ok(svg.includes('<title>Bijoux kabyles à offrir &amp; livre « Mémoire de Yemma » &lt;script&gt;</title>'));
  assert.ok(!svg.includes('<script>'));
  assert.ok(svg.includes('Mémoire'));
  assert.equal(productCard({ slug: '../outside', name: 'Bijoux' }), null);
  assert.equal(productCard({ slug: 'broken', name: 'A'.repeat(201) }), null);
  assert.equal(productCard({ slug: 'archive', name: 'Archive', status: 'draft' }), null);
});

test('product cards emit unique small 1200×630 JPEGs and a review manifest in the supplied directory', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tayri-product-og-'));
  try {
    const products = [
      { slug: 'bague-kabyle', name: 'Bague kabyle dorée' },
      { slug: 'livre-yemma', name: 'La mémoire de Yemma, un livre à transmettre à nos enfants', product_type: 'livre' },
      { slug: 'archive', name: 'Archive', status: 'draft' },
      { slug: '../outside', name: 'Hors dossier' },
    ];
    const images = await generateProductOg(products, dir);
    assert.deepEqual([...images], [['bague-kabyle', 'product-bague-kabyle'], ['livre-yemma', 'product-livre-yemma']]);
    const files = await readdir(dir);
    assert.deepEqual(files.sort(), ['manifest.json', 'product-bague-kabyle.jpg', 'product-livre-yemma.jpg']);
    const jpgs = await Promise.all([...images.values()].map((stem) => readFile(join(dir, `${stem}.jpg`))));
    for (const jpg of jpgs) {
      const meta = await sharp(jpg).metadata();
      assert.equal(meta.width, 1200);
      assert.equal(meta.height, 630);
      assert.equal(meta.format, 'jpeg');
      assert.ok(jpg.length < 150_000);
    }
    assert.ok(!jpgs[0].equals(jpgs[1]));
    const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
    assert.equal(manifest[1].name, products[1].name);
    assert.equal(manifest[1].displayedName, products[1].name);
    assert.equal(manifest[1].image, '/og/product-livre-yemma.jpg?v=2');
    assert.equal((await generateProductOg(null, dir)).size, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
