import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const code = await readFile(new URL('../public/match-manuel-tiktok.js', import.meta.url), 'utf8');
const { monterRelaisManuel, rendreRelaisManuel, lienTikTokManuel } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
const reponse = (a = 61997, b = 169) => ({
  ok: true, mode: 'preparation_manuelle', discussion: null, notifications: [],
  messages: [
    { pour: a, texte: `Salam ! Voici un profil anonyme qui pourrait te correspondre. Donne-moi ton accord. Ton inscription : https://exemple.test/inscription/${a}`, tiktok: 'https://www.tiktok.com/@destinataire.fictif', lien: `https://exemple.test/inscription/${a}`, sans_compte: true },
    { pour: b, texte: `Salam ! Une personne pourrait te correspondre. Veux-tu découvrir son profil anonyme ? Ton espace : https://exemple.test/espace/${b}`, tiktok: null, lien: `https://exemple.test/espace/${b}`, sans_compte: false },
  ],
});
const differer = () => { let resolve, reject; const promise = new Promise((ok, non) => { resolve = ok; reject = non; }); return { promise, resolve, reject }; };

// Petit DOM de contrôle : un remplacement HTML détache les anciens boutons.
function ecran(appel, copier = async () => {}) {
  const ecouteurs = new Map(), zones = new Set(), copies = [], profils = [];
  const racine = { contains: (zone) => zones.has(zone) && zone.isConnected, addEventListener: (type, f) => ecouteurs.set(type, f) };
  const relais = monterRelaisManuel({ appel, racine, copier: async (texte) => { copies.push(texte); await copier(texte); }, voirProfil: async (ref) => profils.push(ref) });
  function zone() {
    let html = '', version = 0;
    const z = { hidden: true, isConnected: true, parentCache: false, cartes: new Map(), attributs: new Map(), defilements: 0,
      setAttribute: (k, v) => z.attributs.set(k, v), closest: () => z.hidden || z.parentCache ? z : null,
      scrollIntoView: () => { z.defilements++; }, contains: (b) => b.zone === z && b.version === version,
      get innerHTML() { return html; }, set innerHTML(v) {
        html = v; version++; z.cartes.clear();
        for (const m of html.matchAll(/<article[^>]*data-relais-tiktok-carte="(\d+)"[^>]*>([\s\S]*?)<\/article>/g)) {
          const pour = Number(m[1]), contenu = m[2], statut = { textContent: '' }, texte = { selections: 0, select() { this.selections++; } };
          const carte = { dataset: { relaisTiktokCarte: String(pour) }, querySelector: (s) => s.includes('statut') ? statut : texte, statut, texte };
          carte.bouton = (type) => {
            const attribut = `data-relais-tiktok-${type}`;
            assert.ok(contenu.includes(`${attribut}="${pour}"`), `bouton ${type} absent de la carte ${pour}`);
            const b = { zone: z, version, disabled: false, href: contenu.match(/href="([^"]+)"[^>]*data-relais-tiktok-ouvrir/)?.[1],
              closest: (s) => s === '[data-relais-tiktok-carte]' ? carte : s.includes(`[${attribut}]`) ? b : null,
              hasAttribute: (a) => a === attribut };
            return b;
          };
          z.cartes.set(pour, carte);
        }
      },
    };
    zones.add(z); return z;
  }
  const clic = async (bouton) => {
    let annule = false;
    await ecouteurs.get('click')({ target: bouton, preventDefault: () => { annule = true; } });
    return { annule };
  };
  return { relais, zone, clic, copies, profils };
}

test('préparer ne copie, n’ouvre et n’envoie rien automatiquement ; deux cartes pour les bons destinataires', async () => {
  const appels = [], e = ecran(async (b) => { appels.push(b); return reponse(); }), z = e.zone();
  assert.equal(appels.length, 0); assert.equal(e.copies.length, 0);
  assert.equal(await e.relais.ouvrir({ a: 61997, b: 169, zone: z }), true);
  assert.deepEqual(appels, [{ action: 'match_direct_message_tiktok', a: 61997, b: 169 }]);
  assert.deepEqual([...z.cartes.keys()], [61997, 169]);
  assert.match(z.innerHTML, /Proposition à transmettre sur TikTok/);
  assert.match(z.innerHTML, /Aucune discussion n’est ouverte/); assert.match(z.innerHTML, /accord de chaque personne/);
  assert.match(z.innerHTML, /Copier le message ne signifie pas qu’il a été envoyé/);
  assert.match(z.innerHTML, /readonly data-relais-tiktok-message/); assert.equal(z.attributs.get('aria-busy'), 'false');
  assert.equal(z.defilements, 1); assert.equal(e.copies.length, 0); assert.equal(e.profils.length, 0);
});

test('chaque copie utilise le texte de son seul destinataire ; voir sa fiche ne consulte pas l’autre', async () => {
  const d = reponse(), e = ecran(async () => d), z = e.zone(); await e.relais.ouvrir({ a: 61997, b: 169, zone: z });
  const a = z.cartes.get(61997), b = z.cartes.get(169);
  await e.clic(a.bouton('copier')); await e.clic(b.bouton('copier'));
  assert.deepEqual(e.copies, d.messages.map((m) => m.texte));
  assert.match(b.statut.textContent, /l’envoi reste à faire/);
  await e.clic(b.bouton('profil')); assert.deepEqual(e.profils, [169]);
  assert.equal(z.innerHTML, ''); assert.equal(z.hidden, true);
});

test('sans TikTok : message copiable et fiche consultable, sans lien réseau inventé', () => {
  const d = reponse(); d.messages[0].tiktok = null;
  const html = rendreRelaisManuel(d);
  assert.equal((html.match(/TikTok manquant/g) || []).length, 2);
  assert.doesNotMatch(html, /data-relais-tiktok-ouvrir/);
  assert.equal((html.match(/data-relais-tiktok-copier=/g) || []).length, 2);
});

test('seuls les profils TikTok HTTPS stricts peuvent s’ouvrir ; texte HTML et fermeture textarea sont échappés', () => {
  assert.equal(lienTikTokManuel('https://m.tiktok.com/@Destinataire.fictif/?lang=fr#profil'), 'https://www.tiktok.com/@Destinataire.fictif');
  for (const lien of ['javascript:alert(1)', 'http://www.tiktok.com/@fictif', '//www.tiktok.com/@fictif', 'https://www.tiktok.com.evil.invalid/@fictif', 'https://fictif:secret@www.tiktok.com/@fictif', 'https://vm.tiktok.com/abcd/', 'https://www.tiktok.com/@fictif/video/123', 'https://www.tiktok.com:8443/@fictif', 'https://www.instagram.com/fictif/']) assert.equal(lienTikTokManuel(lien), '');
  const d = reponse(); d.messages[0].texte = '</textarea><script>alert("test")</script>&'; d.messages[0].tiktok = 'javascript:alert(1)';
  const html = rendreRelaisManuel(d);
  assert.doesNotMatch(html, /<script>|href="javascript:/); assert.match(html, /&lt;\/textarea&gt;&lt;script&gt;/);
});

test('un lien réseau modifié après rendu est bloqué ; le lien confirmé conserve le geste manuel du navigateur', async () => {
  const e = ecran(async () => reponse()), z = e.zone(); await e.relais.ouvrir({ a: 61997, b: 169, zone: z });
  const lien = z.cartes.get(61997).bouton('ouvrir'); assert.equal((await e.clic(lien)).annule, false);
  lien.href = 'https://www.tiktok.com.evil.invalid/@fictif'; assert.equal((await e.clic(lien)).annule, true);
  assert.equal(e.copies.length, 0);
});

test('panne ou réponse incohérente : aucun texte personnel ni faux succès n’est conservé', async () => {
  const incorrectes = [
    { ...reponse(), ok: false }, { ...reponse(), mode: 'match_ouvert' }, { ...reponse(), discussion: { id: 'autre' } }, { ...reponse(), notifications: [{}] },
    { ...reponse(), messages: [reponse().messages[0]] },
    { ...reponse(), messages: [reponse().messages[0], { ...reponse().messages[1], pour: 61997 }] },
    reponse(7, 8), { ...reponse(), messages: [reponse().messages[0], { ...reponse().messages[1], texte: '' }] },
  ];
  for (const d of incorrectes) {
    const e = ecran(async () => d), z = e.zone(); assert.equal(await e.relais.ouvrir({ a: 61997, b: 169, zone: z }), false);
    assert.match(z.innerHTML, /role="alert"/); assert.doesNotMatch(z.innerHTML, /data-relais-tiktok-message|Salam|Proposition à transmettre/);
  }
  const e = ecran(async () => { throw Object.assign(new Error(), { code: 'paire_bloquee' }); }), z = e.zone();
  await e.relais.ouvrir({ a: 61997, b: 169, zone: z }); assert.match(z.innerHTML, /Cette paire ne peut pas être proposée/);
});

test('numéros invalides : aucune lecture du serveur', async () => {
  let appels = 0; const e = ecran(async () => { appels++; }), z = e.zone();
  for (const refs of [[0, 169], [61997, 61997], [1.5, 169], ['non', 169]]) {
    assert.equal(await e.relais.ouvrir({ a: refs[0], b: refs[1], zone: z }), false);
    assert.match(z.innerHTML, /deux numéros/);
  }
  assert.equal(appels, 0);
});

test('fermeture ou changement de compte : une réponse tardive ne restaure aucune donnée', async () => {
  const attente = differer(), e = ecran(() => attente.promise), z = e.zone();
  const lecture = e.relais.ouvrir({ a: 61997, b: 169, zone: z }); e.relais.effacer(); attente.resolve(reponse());
  assert.equal(await lecture, false); assert.equal(z.innerHTML, ''); assert.equal(z.hidden, true); assert.equal(z.defilements, 0);
});

test('une nouvelle paire gagne sur une ancienne lecture et efface les zones précédentes', async () => {
  const ancien = differer(), e = ecran(({ a }) => a === 61997 ? ancien.promise : reponse(88, 99)), z = e.zone(), nouvelle = e.zone();
  const lecture = e.relais.ouvrir({ a: 61997, b: 169, zone: z });
  assert.equal(await e.relais.ouvrir({ a: 88, b: 99, zone: nouvelle }), true);
  ancien.resolve(reponse()); assert.equal(await lecture, false); assert.equal(z.innerHTML, ''); assert.equal(z.hidden, true);
  assert.deepEqual([...nouvelle.cartes.keys()], [88, 99]);
});

test('une zone détachée ou dans un onglet masqué ne reçoit pas de résultat privé', async () => {
  for (const masquer of [(z) => { z.isConnected = false; }, (z) => { z.parentCache = true; }]) {
    const attente = differer(), e = ecran(() => attente.promise), z = e.zone();
    const lecture = e.relais.ouvrir({ a: 61997, b: 169, zone: z }); masquer(z); attente.resolve(reponse());
    assert.equal(await lecture, false); assert.doesNotMatch(z.innerHTML, /Salam|data-relais-tiktok-message/);
  }
});

test('double copie bloquée ; effacement pendant la copie ignore son résultat tardif', async () => {
  const attente = differer(), e = ecran(async () => reponse(), () => attente.promise), z = e.zone();
  await e.relais.ouvrir({ a: 61997, b: 169, zone: z }); const carte = z.cartes.get(61997), bouton = carte.bouton('copier');
  const copie = e.clic(bouton); assert.equal(bouton.disabled, true); await e.clic(bouton); assert.equal(e.copies.length, 1);
  e.relais.effacer(); attente.resolve(); await copie;
  assert.equal(carte.statut.textContent, ''); assert.equal(z.innerHTML, '');
  await e.clic(bouton); assert.equal(e.copies.length, 1);
});

test('presse-papiers refusé : sélection manuelle et aucune affirmation de copie réussie', async () => {
  const e = ecran(async () => reponse(), async () => { throw new Error('refuse'); }), z = e.zone();
  await e.relais.ouvrir({ a: 61997, b: 169, zone: z }); const carte = z.cartes.get(169), bouton = carte.bouton('copier');
  await e.clic(bouton); assert.equal(carte.texte.selections, 1); assert.match(carte.statut.textContent, /Copie indisponible/);
  assert.doesNotMatch(carte.statut.textContent, /Message copié/); assert.equal(bouton.disabled, false);
});
