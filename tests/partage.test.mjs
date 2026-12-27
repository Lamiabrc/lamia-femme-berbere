import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { ACTIONS, SITE_NAME, SITE_URL, IMAGE_VERSION, actionForPath, shareMetadata, metadataHtml, applyShareMetadata } from '../lib/partage.mjs';
import { shareRewriteUrl } from '../lib/partage-routing.mjs';
import { GET as serveSharePage, createShareHandler } from '../api/partage.mjs';

const cases = [
  ['/', '', 'accueil', 'TAYRI · Rencontres sérieuses et accompagnement', 'TAYRI : des rencontres sérieuses à ton rythme, des échanges privés et un accompagnement humain. Un espace à deux accompagne aussi la vie de couple.'],
  ['/rencontres/', '?profil=123', 'annonce', 'Annonce de mariage kabyle sur TAYRI', "Annonce anonyme examinée par Lamia. Découvre le profil et réponds en toute discrétion sur l'application TAYRI."],
  ['/salon/', '', 'live', 'Live TAYRI d Zwadj, amour et mariage kabyle', 'Annonces anonymes, débats couple et mariage sans filtre, généralement le soir sur toutes les plateformes avec Lamia Femme Berbère.'],
  ['/rencontres/', '', 'inscription', 'Inscription TAYRI, rencontre kabyle sérieuse', 'Crée ton profil, examiné par Lamia avant publication, et rencontre des Kabyles et Berbères sérieux, en vue du mariage, en France, en Algérie et dans la diaspora.'],
  ['/agence-matrimoniale/', '', 'agence', 'Agence matrimoniale kabyle, accompagnement par Lamia', "Lamia cherche pour toi, examine chaque profil et t'accompagne jusqu'aux familles. Rendez-vous découverte offert."],
  ['/boutique/', '', 'boutique', 'Boutique Lamia Femme Berbère, bijoux kabyles et livres', 'Bijoux kabyles, livres et trouvailles choisies par Lamia Femme Berbère.'],
  ['/espace-couple/', '', 'couple', 'Espace de couple TAYRI, météo du cœur et mots doux', "Jeux d'amour à distance, mots doux et le parcours jusqu'au mariage, pour les amoureux kabyles et berbères."],
  ['/notre-couple/', '?onglet=mariage', 'demande', 'Et si on se mariait ? La demande sur TAYRI', 'Prépare ta demande en mariage kabyle et partage ce moment avec la personne que tu aimes, en toute discrétion.'],
  ['/lamia-brechet/', '', 'histoire', 'Lamia Femme Berbère, créatrice de TAYRI', 'Découvre le parcours de Lamia Femme Berbère, fondatrice de TAYRI, et son travail autour des rencontres et de l’accompagnement humain.'],
  ['/404.html', '', '404', 'Page introuvable, TAYRI', "Cette page n'existe pas, mais ton âme sœur kabyle, elle, t'attend peut-être sur TAYRI."],
];

function parsed(html) {
  const result = { title: [], canonical: [] };
  for (const match of html.matchAll(/<title>([\s\S]*?)<\/title>/gi)) result.title.push(match[1]);
  for (const match of html.matchAll(/<link rel="canonical" href="([^"]*)">/gi)) result.canonical.push(match[1]);
  for (const match of html.matchAll(/<meta (?:name|property)="([^"]+)" content="([^"]*)">/gi)) (result[match[1]] ||= []).push(match[2]);
  return result;
}
const escaped = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

test('les dix actions portent les textes demandés dans toutes les balises de partage', () => {
  for (const [path, search, action, title, description] of cases) {
    const meta = shareMetadata({ path, search });
    const values = parsed(metadataHtml(meta));
    assert.equal(meta.action, action, path + search);
    for (const key of ['title', 'og:title', 'twitter:title']) assert.deepEqual(values[key], [escaped(title)], action + ': ' + key);
    for (const key of ['description', 'og:description', 'twitter:description']) assert.deepEqual(values[key], [escaped(description)], action + ': ' + key);
    for (const key of ['og:image', 'twitter:image']) assert.deepEqual(values[key], [`${SITE_URL}/og/${action}.jpg?v=${IMAGE_VERSION}`], action + ': ' + key);
    assert.deepEqual(values['og:site_name'], ['TAYRI']);
    assert.deepEqual(values['og:locale'], ['fr_FR']);
    assert.deepEqual(values['og:type'], ['website']);
    assert.deepEqual(values['twitter:card'], ['summary_large_image']);
    assert.deepEqual(values['og:image:width'], ['1200']);
    assert.deepEqual(values['og:image:height'], ['630']);
    assert.deepEqual(values.canonical, values['og:url']);
  }
});

test('le sélecteur conserve les adresses actuelles des annonces et de la demande', () => {
  for (const path of ['/rencontres/', '/rencontres/swipe/']) {
    assert.equal(actionForPath(path, new URLSearchParams('profil=123')), 'annonce');
    assert.equal(shareMetadata({ path, search: '?profil=123&utm_source=facebook' }).canonical, SITE_URL + path + '?profil=123');
  }
  assert.equal(actionForPath('/notre-couple/', new URLSearchParams('onglet=mariage')), 'demande');
  assert.equal(actionForPath('/notre-couple/', new URLSearchParams('onglet=jeux')), 'couple');
  for (const profil of ['0', '-1', '12345678901', '1<script>', 'Sara', '30-35']) {
    assert.notEqual(actionForPath('/rencontres/', new URLSearchParams({ profil })), 'annonce', profil);
  }
});

test('aucune information personnelle ou aucun code privé ne traverse l’aperçu', () => {
  const privateData = { prenom: 'PersonnePrivee', nom: 'NomPrive', email: 'secret@example.invalid', ville: 'VillePrivee', telephone: '0612345678', photo: 'https://example.invalid/portrait.jpg', code: 'INVITATIONSECRETE', token: 'TOKENPRIVE', message: 'MESSAGEPERSONNEL', genre: 'Femme', age: '30-35', pays: 'France' };
  for (const [path, actionQuery] of [['/rencontres/', { profil: '123' }], ['/notre-couple/', { onglet: 'mariage' }], ['/notre-couple/', {}]]) {
    const search = '?' + new URLSearchParams({ ...privateData, ...actionQuery });
    const meta = shareMetadata({ path, search });
    const serialized = JSON.stringify(meta);
    for (const value of Object.values(privateData)) assert.ok(!serialized.includes(value), `${path} : fuite de ${value}`);
    assert.ok(!meta.canonical.includes('code='));
    assert.ok(!meta.image.includes('profil='));
    assert.ok(!meta.image.includes('onglet='));
  }
});

test('les données de requête ne peuvent injecter de HTML ni sélectionner une image externe', () => {
  const payload = '\"><script>alert(1)</script><meta property="og:image" content="https://evil.invalid/x.jpg">';
  for (const path of ['/rencontres/', '/notre-couple/']) {
    const output = metadataHtml(shareMetadata({ path, search: '?' + new URLSearchParams({ profil: payload, onglet: payload, image: payload, title: payload }) }));
    assert.doesNotMatch(output, /evil\.invalid|alert\(1\)|<script/);
    assert.equal(parsed(output)['og:image'].length, 1);
  }
  for (const path of ['https://evil.invalid/', '//evil.invalid/', '/?email=secret@example.invalid', '/couple/#code-secret']) {
    const meta = shareMetadata({ path });
    assert.equal(meta.action, '404');
    assert.equal(meta.canonical, SITE_URL + '/404.html');
  }
});

const fixture = '<!doctype html><html lang="fr"><head>\n<meta charset="utf-8"><title>Ancien titre</title><title>Doublon</title>\n<meta name="description" content="Ancienne description">\n<link rel="canonical" href="https://ancien.invalid/">\n<meta property="og:image" content="https://autre-projet.invalid/photo.jpg"><meta property="og:locale" content="en_GB">\n<meta name="twitter:card" content="summary"><meta property="og:locale" content="fr_FR">\n<meta name="robots" content="noindex, nofollow"><link rel="stylesheet" href="/assets/maison.css">\n<script src="/assets/lien-mot-de-passe.js"></script>\n</head><body class="tayri-shell"><h1>Écran existant</h1><form action="/api/prive"><input name="message"></form><script type="module">window.actionExistante = true;</script></body></html>';

test('le remplacement du head préserve exactement le body et les scripts existants', () => {
  const output = applyShareMetadata(fixture, { path: '/notre-couple/', search: '?onglet=mariage&code=SECRET' });
  assert.equal(output.slice(output.indexOf('<body')), fixture.slice(fixture.indexOf('<body')));
  assert.ok(output.includes('<script src="/assets/lien-mot-de-passe.js"></script>'));
  assert.ok(output.includes('<link rel="stylesheet" href="/assets/maison.css">'));
  assert.ok(output.includes('<meta name="robots" content="noindex, nofollow">'));
  assert.doesNotMatch(output, /autre-projet\.invalid|ancien\.invalid|Doublon|SECRET/);
  const values = parsed(output);
  for (const field of ['title', 'canonical', 'description', 'og:title', 'og:description', 'og:image', 'og:url', 'og:type', 'og:site_name', 'og:locale', 'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']) assert.equal(values[field].length, 1, field);
  assert.equal(applyShareMetadata(output, { path: '/notre-couple/', search: '?onglet=mariage' }), output);
});

test('le fallback reste TAYRI et les pages hors sélection gardent leur titre propre', () => {
  const availableImages = new Set(['tayri']);
  for (const [path, search] of cases) assert.equal(shareMetadata({ path, search, availableImages }).image, SITE_URL + `/og/tayri.jpg?v=${IMAGE_VERSION}`);
  const generic = shareMetadata({ path: '/guides/mariage-kabyle/', title: 'Un guide existant', description: 'Sa description existante' });
  assert.equal(generic.title, 'Un guide existant');
  assert.equal(generic.description, 'Sa description existante');
  assert.equal(generic.image, SITE_URL + `/og/tayri.jpg?v=${IMAGE_VERSION}`);
  const special = metadataHtml(shareMetadata({ path: '/guide/', title: 'Un titre <avec> & "guillemets"', description: 'Texte & détails' }));
  assert.deepEqual(parsed(special).title, ['Un titre &lt;avec&gt; &amp; &quot;guillemets&quot;']);
});

test('chaque produit conserve ses textes et sélectionne sa propre image seulement si elle existe', () => {
  const availableImages = new Set(['tayri', 'boutique', 'product-livre-kabyle']);
  for (const prefix of ['', '/en']) {
    const meta = shareMetadata({ path: `${prefix}/produit/livre-kabyle/`, title: 'Un livre du catalogue', description: 'Description publique du produit', availableImages });
    assert.equal(meta.title, 'Un livre du catalogue');
    assert.equal(meta.description, 'Description publique du produit');
    assert.equal(meta.image, SITE_URL + `/og/product-livre-kabyle.jpg?v=${IMAGE_VERSION}`);
    assert.equal(meta.canonical, SITE_URL + prefix + '/produit/livre-kabyle/');
  }
  assert.equal(shareMetadata({ path: '/produit/autre-livre/', availableImages }).image, SITE_URL + `/og/boutique.jpg?v=${IMAGE_VERSION}`);
  assert.equal(shareMetadata({ path: '/produit/autre-livre/', availableImages: new Set(['tayri']) }).image, SITE_URL + `/og/tayri.jpg?v=${IMAGE_VERSION}`);
});

test('la version anglaise conserve son titre et ne reçoit qu’une locale', () => {
  const output = applyShareMetadata(fixture.replace('lang="fr"', 'lang="en"'), { path: '/en/salon/' });
  assert.deepEqual(parsed(output)['og:locale'], ['en_GB']);
  assert.deepEqual(parsed(output).title, ['Ancien titre']);
  assert.deepEqual(parsed(output).canonical, [SITE_URL + '/en/salon/']);
});

function jpegDimensions(bytes) {
  assert.equal(bytes.readUInt16BE(0), 0xffd8, 'signature JPEG');
  let offset = 2;
  while (offset + 8 < bytes.length) {
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xd9 || marker === 0xda) break;
    const length = bytes.readUInt16BE(offset);
    if ([0xc0, 0xc1, 0xc2].includes(marker)) return { width: bytes.readUInt16BE(offset + 5), height: bytes.readUInt16BE(offset + 3) };
    offset += length;
  }
  throw new Error('Dimensions JPEG introuvables');
}

test('tous les visuels sont des JPG légers de 1200 par 630 et le secours existe', () => {
  for (const image of [...new Set(Object.values(ACTIONS).map(a => a.image)), 'tayri']) {
    const bytes = readFileSync(new URL(`../public/og/${image}.jpg`, import.meta.url));
    assert.deepEqual(jpegDimensions(bytes), { width: 1200, height: 630 }, image);
    assert.ok(bytes.length < 250000, `${image}: ${bytes.length} octets`);
  }
  assert.equal(SITE_NAME, 'TAYRI');
});

test('les cartes générées et leurs textes alternatifs reflètent l’examen humain et les horaires validés', () => {
  const visuels=JSON.parse(readFileSync(new URL('../docs/partage/visuels.json',import.meta.url),'utf8'));
  for(const [action,preset] of Object.entries(ACTIONS)){
    const visuel=visuels.find(v=>v.id===action);
    assert.ok(visuel,action);assert.equal(visuel.texte,preset.text);
    assert.equal(visuel.fichier,`/og/${preset.image}.jpg?v=${IMAGE_VERSION}`);
    const svg=readFileSync(new URL(`../docs/partage/sources-visuels/${preset.image}.svg`,import.meta.url),'utf8');
    assert.doesNotMatch(svg,/<image|https?:\/\/[^"\s]+\.(?:jpg|jpeg|png|webp)/i);
  }
  assert.equal(ACTIONS.live.text,'LIVE TAYRI d Zwadj, généralement le soir');
  assert.equal(ACTIONS.inscription.text,'Rejoins TAYRI, profils examinés par Lamia');
  assert.doesNotMatch(JSON.stringify(ACTIONS),/ce soir|profils? vérifiés?|vérifie chaque personne/i);
});

test('le routage serveur sélectionne uniquement les actions existantes et assainit sa destination', () => {
  for (const path of ['/rencontres/', '/rencontres/swipe/']) {
    const target = shareRewriteUrl(SITE_URL + path + '?profil=123&code=SECRET&token=PRIVE&email=secret@example.invalid&utm_source=facebook');
    assert.equal(target.origin, SITE_URL);
    assert.equal(target.pathname, '/api/partage/');
    assert.equal(target.searchParams.get('route'), path);
    assert.equal(target.searchParams.get('profil'), '123');
    assert.deepEqual([...target.searchParams.keys()].sort(), ['profil', 'route']);
  }
  const demande = shareRewriteUrl(SITE_URL + '/notre-couple/?onglet=mariage&code=SECRET&message=PRIVE');
  assert.equal(demande.searchParams.get('route'), '/notre-couple/');
  assert.equal(demande.searchParams.get('onglet'), 'mariage');
  assert.deepEqual([...demande.searchParams.keys()].sort(), ['onglet', 'route']);
  for (const suffix of ['/', '/salon/?profil=123', '/notre-couple/?code=SECRET', '/notre-couple/?onglet=jeux', '/rencontres/?profil=0', '/rencontres/?profil=123abc', '/api/confidences/?profil=123', '/admin.html?profil=123', '/une-page-absente/?profil=123']) {
    assert.equal(shareRewriteUrl(SITE_URL + suffix), null, suffix);
  }
});

test('l’API refuse les chemins arbitraires sans lire de template ni de donnée membre', () => {
  let reads = 0;
  const handler = createShareHandler(() => { reads++; throw new Error('Lecture interdite'); });
  for (const route of ['', '/admin.html', '/confidences-lamia/', '/api/confidences/', '/../package.json', '../../package.json', 'https://evil.invalid/', '/notre-couple/?code=SECRET']) {
    const request = new Request(SITE_URL + '/api/partage?' + new URLSearchParams({ route }));
    assert.equal(handler(request).status, 404, route);
    assert.equal(serveSharePage(request).status, 404, route);
  }
  assert.equal(reads, 0);
});

test('les réponses HTTP dynamiques contiennent le head complet avant JavaScript et conservent les écrans', async (t) => {
  const templates = { pages: { '/': fixture, '/rencontres/': fixture, '/rencontres/swipe/': fixture, '/notre-couple/': fixture }, images: ['tayri', 'annonce', 'demande'] };
  let reads = 0;
  const handler = createShareHandler(() => { reads++; return templates; });
  const server = createServer(async (req, res) => {
    try {
      const input = new URL(req.url, 'http://127.0.0.1');
      const target = shareRewriteUrl(input);
      const response = target ? handler(new Request(target)) : new Response('Introuvable', { status: 404 });
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(await response.text());
    } catch (error) {
      res.writeHead(500);
      res.end(error.message);
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const normalizeBody = (html) => html.slice(html.indexOf('<body')).replace(/([?&]v=)[^"'&<>\s]+/g, '$1VERSION');
  for (const [path, search, action] of [
    ['/rencontres/', '?profil=123&email=secret@example.invalid', 'annonce'],
    ['/rencontres/swipe/', '?profil=123&prenom=PRIVE', 'annonce'],
    ['/notre-couple/', '?onglet=mariage&code=SECRET', 'demande'],
  ]) {
    const response = await fetch(origin + path + search, { headers: { 'User-Agent': 'facebookexternalhit/1.1' } });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^text\/html; charset=utf-8/);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    const html = await response.text();
    const values = parsed(html.slice(0, html.indexOf('</head>')));
    assert.deepEqual(values['og:title'], [ACTIONS[action].title]);
    assert.deepEqual(values['og:image'], [`${SITE_URL}/og/${action}.jpg?v=${IMAGE_VERSION}`]);
    assert.doesNotMatch(html.slice(0, html.indexOf('</head>')), /PRIVE|SECRET|secret@example/);
    assert.equal(normalizeBody(html), normalizeBody(templates.pages[path]), path);
  }
  assert.equal((await fetch(origin + '/une-page-absente/?profil=123')).status, 404);
  assert.equal(reads, 1, 'le squelette public est chargé une fois, sans session membre');
});

test('le serveur utilise le secours TAYRI quand une image manque au snapshot et conserve un statut 404 pour un template absent', async () => {
  const handler = createShareHandler(() => ({ pages: { '/rencontres/': fixture }, images: ['tayri'] }));
  const response = handler(new Request(SITE_URL + '/api/partage?route=%2Frencontres%2F&profil=123'));
  assert.equal(response.status, 200);
  assert.deepEqual(parsed(await response.text())['og:image'], [SITE_URL + `/og/tayri.jpg?v=${IMAGE_VERSION}`]);
  const absent = handler(new Request(SITE_URL + '/api/partage?route=%2Fnotre-couple%2F&onglet=mariage'));
  assert.equal(absent.status, 404);
});
