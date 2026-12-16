import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../public/matchs-a-relayer.js', import.meta.url), 'utf8');
const { carteMatchARelayer, lienReseauRelais } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

const demande = {
  id: 'demande-1', created_at: '2026-12-16T15:00:00Z', transmis_at: null,
  demandeur: { ref: 207, description: 'Une femme de 45 ans, vivant en France.', prenom: 'Prénom privé', telephone: '0612345678' },
  cible: { ref: 100001, raison: 'sans_compte', reseau: 'TikTok', lien: 'https://www.tiktok.com/@destinataire' },
  message: 'Un profil n° 207 s’intéresse à toi. Une femme de 45 ans, vivant en France.',
};

test('la carte décrit le demandeur et ouvre le réseau du destinataire', () => {
  const html = carteMatchARelayer(demande);
  assert.match(html, /profil n° 207 s’intéresse à la fiche n° 100001/);
  assert.match(html, /https:\/\/www\.tiktok\.com\/@destinataire/);
  assert.match(html, /Ouvrir son TikTok/);
  assert.match(html, /Une femme de 45 ans/);
  assert.doesNotMatch(html, /Prénom privé|0612345678/);
  assert.match(html, /Copier le message/);
  assert.match(html, /J’ai transmis/);
});

test('texte et attributs ne permettent pas une injection dans la carte', () => {
  const html = carteMatchARelayer({ ...demande, id: '" onclick="alert(1)', message: '</textarea><script>alert(1)</script>', demandeur: { ref: '<img src=x>', description: '<b>Texte</b>' }, cible: { ...demande.cible, lien: 'javascript:alert(1)', reseau: '<img src=x>' } });
  assert.doesNotMatch(html, /<script>|<img|href="javascript:/);
  assert.match(html, /&lt;\/textarea&gt;/);
  assert.match(html, /Son TikTok manque/);
});

test('un réseau manquant garde le message disponible et une transmission se marque par demande', () => {
  const html = carteMatchARelayer({ ...demande, cible: { ...demande.cible, lien: '' }, transmis_at: '2026-12-16T16:00:00Z' });
  assert.match(html, /Copier le message/);
  assert.match(html, /Son TikTok manque/);
  assert.match(html, /Remettre à transmettre/);
  assert.match(html, /Transmission notée/);
});

test('seuls les liens HTTPS des réseaux reconnus sont ouverts', () => {
  for (const lien of ['javascript:alert(1)', 'https://tiktok.com.evil.example/@x', 'https://user:pass@www.tiktok.com/@x', 'http://www.tiktok.com/@x']) assert.equal(lienReseauRelais(lien), '');
  assert.equal(lienReseauRelais('https://www.tiktok.com/@x'), 'https://www.tiktok.com/@x');
  assert.equal(lienReseauRelais('https://instagram.com/x'), 'https://instagram.com/x');
});
