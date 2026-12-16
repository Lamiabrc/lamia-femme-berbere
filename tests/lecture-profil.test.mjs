import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../public/lecture-profil.js', import.meta.url), 'utf8');
const { lectureProfil, rendreLectureProfil } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

test('la lecture rassemble les faits de l’annonce et sa recherche dans deux paragraphes', () => {
  const p = lectureProfil({ age: 45, genre: 'femme', ville: 'Paris', pays: 'France', age_min: 50, age_max: 60,
    profil: 'Je souhaite construire une relation durable.', recherche: 'Un homme attentionné.',
    matching: { situation: 'Divorce(e)', enfants: 'Oui', nbEnfants: 2, profession: 'Fonctionnaire', niveauEtudeCategorie: 'Bac + 3', origineTags: ['Kabyle'], religion: 'Islam', pratique: 'Pratiquante', caracteristiques: ['Calme', 'Famille'], zoneGeo: "N'importe ou", caracteristiquesRecherche: ['Sincère'] } });
  assert.match(p.presentation, /Une femme de 45 ans, qui réside à Paris, France/);
  assert.match(p.presentation, /Elle est divorcée\. Elle a 2 enfants/);
  for (const fait of ['Fonctionnaire', 'Bac + 3', 'Kabyle', 'Islam', 'Pratiquante', 'Calme', 'relation durable']) assert.ok(p.presentation.includes(fait), fait);
  assert.match(p.recherche, /de 50 à 60 ans/);
  assert.match(p.recherche, /n’importe où/);
  assert.match(p.recherche, /Sincère/);
  assert.equal(p.texte, `${p.presentation}\n\n${p.recherche}`);
});

test('une valeur absente ne devient ni sans enfant, ni libre de contraintes, ni un âge nul', () => {
  const p = lectureProfil({ age: 0, nbEnfants: 0, matching: { enfants: '', accepteEnfants: false, zoneGeo: '' } });
  assert.equal(p.presentation, 'Présentation à compléter.');
  assert.equal(p.recherche, 'Recherche à compléter.');
  assert.doesNotMatch(p.texte, /sans enfant|n’a pas d’enfant|0 ans|n’importe où|pas de contrainte/);
  assert.match(lectureProfil({ genre: 'homme', matching: { enfants: 'Non' } }).presentation, /Il n’a pas d’enfant/);
  assert.doesNotMatch(lectureProfil({ matching: { enfants: 'Oui', nbEnfants: 0 } }).presentation, /0 enfant|pas d’enfant/);
});

test('la description de la fiche du live garde les données présentes sans inventer un partenaire', () => {
  const p = lectureProfil({ age: 38, ville: 'Lyon', pays: 'France', situation: 'Célibataire', enfants: 'Non', metier: 'Artisan', religion: 'Islam', pratique: 'Pratiquant', age_min: 30, secteur: 'France', recherche: 'Une relation sérieuse' });
  assert.match(p.presentation, /Une personne de 38 ans/);
  assert.match(p.presentation, /Artisan/);
  assert.match(p.recherche, /à partir de 30 ans/);
  assert.match(p.recherche, /Secteur recherché : France/);
  assert.doesNotMatch(p.recherche, /Recherche une femme|Recherche un homme/);
});

test('les noms, coordonnées, notes, identifiants et photos privés sont exclus du texte copiable', () => {
  const p = lectureProfil({ prenom: 'Malika', nom: 'Privée', pseudo: 'malika_secret', email: 'secret@example.com', phone: '+33612345678', id: 'a0a9c219-ded4-4f2c-9a97-e943fa4b2929', notes: 'NOTE PRIVÉE', medias: [{ url: 'https://storage.example/photo.jpg?token=SECRET' }],
    profil: 'Malika, 45 ans, disponible. Contact secret@example.com, @malika_secret ou +33 6 12 34 56 78. https://tiktok.com/@malika_secret',
    recherche: 'Entre 35 et 45 ans, un projet commun.', matching: { profession: 'Privée', impressionEchange: 'NOTE PRIVÉE' } });
  for (const prive of ['Malika', 'Privée', 'malika_secret', 'secret@example.com', '612345678', 'NOTE PRIVÉE', 'a0a9c219', 'photo.jpg', 'token=', '@', 'https://']) assert.ok(!p.texte.includes(prive), prive);
  assert.match(p.recherche, /35 et 45 ans/);
});

test('le rendu choisit un seul profil non retiré et donne au bouton uniquement les paragraphes publics', () => {
  const html = rendreLectureProfil({ annonces: [
    { status: 'retiree', age: 25, profil: 'PROFIL RETIRÉ' },
    { status: 'a_verifier', age: 32, profil: 'ANNONCE EN ATTENTE' },
    { status: 'publiee', age: 41, profil: 'ANNONCE PUBLIÉE' },
  ], fiches: [{ age: 51, profil: 'FICHE LIÉE' }] });
  assert.match(html, /ANNONCE PUBLIÉE/);
  assert.doesNotMatch(html, /PROFIL RETIRÉ|ANNONCE EN ATTENTE|FICHE LIÉE/);
  for (const attribut of ['data-lecture-profil', 'data-lecture-presentation', 'data-lecture-recherche', 'data-copier-lecture-profil', 'data-lecture-statut']) assert.ok(html.includes(attribut), attribut);
  assert.equal((html.match(/data-lecture-profil\b/g) || []).length, 1);
  assert.equal(rendreLectureProfil({ annonces: [{ status: 'supprimee' }], fiches: [{ retiree: true }] }), '');
  assert.match(rendreLectureProfil({ fiches: [{ age: 51, profil: 'FICHE ACTIVE' }] }), /FICHE ACTIVE/);
});

test('du HTML de profil ne peut créer de balise ni de gestionnaire dans la fiche', () => {
  const html = rendreLectureProfil({ annonces: [{ status: 'publiee', ville: 'A & B', profil: '<img src=x onerror="alert(1)"><script>alert("danger")</script>Une relation <b>sérieuse</b>.', recherche: 'Une personne "bien" <svg onload=alert(1)>' }] });
  assert.doesNotMatch(html, /<img|<script|<svg|onerror=|onload=|alert\(/);
  assert.match(html, /A &amp; B/);
  assert.match(html, /Une relation sérieuse/);
  assert.match(html, /&quot;bien&quot;/);
});
