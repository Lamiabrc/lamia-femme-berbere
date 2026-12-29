import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { ageDepuisNaissance, verifierNaissance } from '../public/majorite.mjs';

const source = await readFile(new URL('../src/annonces.js', import.meta.url), 'utf8');
const maintenant = new Date('2026-12-23T12:00:00Z');
const verifier = (date) => verifierNaissance(date, maintenant);
const age = (date) => ageDepuisNaissance(date, maintenant);

// Exécuter les vrais blocs du formulaire : une variable mal nommée dans le callback
// de reprise doit échouer ici, même si les assertions de texte restent satisfaites.
function entre(debut, fin, apres = 0) {
  const a = source.indexOf(debut, apres);
  const b = source.indexOf(fin, a + debut.length);
  assert.ok(a >= 0 && b > a, `bloc UI introuvable : ${debut}`);
  return source.slice(a, b);
}
const validation = entre('const calculerManques = () => {', '  const afficherManques =', source.indexOf('const court = composerInscription'));
const calculAge = entre('const calculerAge = () => {', '  F.birth_date.addEventListener');
const marqueurReprise = "    $('[data-reprendre]',choix).addEventListener('click',async()=>{";
const debutReprise = source.indexOf(marqueurReprise);
assert.ok(debutReprise >= 0, 'callback de reprise introuvable');
const reprise = source.slice(debutReprise + marqueurReprise.length, source.indexOf('\n    });', debutReprise));

const champ = (value) => ({ value, type: 'text', checked: true, closest() { return this; } });
for (const [cas, date, bloque] of [
  ['date absente', '', true],
  ['personne mineure', '2015-01-01', true],
  ['personne adulte', '1990-01-01', false],
]) {
  test(`inscription courte : ${cas} contrôlée avant de quitter la première carte`, () => {
    const f = Object.fromEntries(Object.entries({
      prenom: 'Nina', birth_date: date, origineCourte: 'Kabyle (Algerie)', ville: 'Ville fictive', regionResidence: 'Région fictive', villageOrigine: 'Village fictif', pays: 'France',
      age_min: '25', age_max: '45', zoneGeo: 'France', recherche: 'Une personne douce pour une rencontre sincère.',
      email: 'nina@example.test', inscription_password: 'mot-de-passe-fictif', majeur: '', publication: '', identite_ok: '',
    }).map(([nom, valeur]) => [nom, champ(valeur)]));
    const contexte = {
      form: { elements: f, querySelector: () => ({}) }, estLive: () => false, verifierNaissance: verifier,
      medias: [{}, {}], identite: [], sessionInitiale: null, sansReseau: () => false,
      manquesEssentiels: () => [], texteCredible: () => true,
    };
    vm.runInNewContext(`${validation}\nglobalThis.manques = calculerManques();`, contexte);
    const manqueDate = contexte.manques.find((m) => m.el === f.birth_date);
    assert.equal(Boolean(manqueDate), bloque);
    assert.equal(contexte.manques.length, bloque ? 1 : 0);
    if (date && bloque) assert.match(manqueDate.texte, /18 ans ou plus/);
  });
}

for (const [cas, date, etape, ageAttendu] of [
  ['ancien brouillon sans date', '', 0, ''],
  ['brouillon avec date mineure', '2015-01-01', 0, 11],
  ['brouillon avec date adulte', '1990-01-01', 2, 36],
]) {
  test(`reprise : ${cas}, étape et âge issus de la date saisie`, async () => {
    const F = { birth_date: champ(''), age: champ('99') }, indices = [], indication = { textContent: '' };
    let apercus = 0, choixRetire = false;
    const contexte = {
      F, form: { hidden: true, querySelector: (s) => s === '[name="birth_date"]' ? F.birth_date : null },
      reprise: { valeurs: date ? { birth_date: date } : { age: '36' }, medias: [new Blob(['photo fictive'])], etape: 2 },
      court: { origine: { dispatchEvent() {} } }, Event, Blob, CSS: { escape: (v) => v },
      etapes: { montrer: (n) => indices.push(n) }, choix: { remove() { choixRetire = true; } },
      verifierNaissance: verifier, ageDepuisNaissance: age, $: () => indication,
      restaurerValeursBrouillon: (_f, v) => { if (v.birth_date !== undefined) F.birth_date.value = v.birth_date; },
      majMedias() { apercus++; }, historique: null, medias: [], envoi: null,
    };
    await vm.runInNewContext(`${calculAge}\n(async () => {${reprise}})()`, contexte);
    assert.deepEqual(indices, [etape]);
    assert.equal(F.birth_date.value, date);
    assert.equal(F.age.value, ageAttendu);
    assert.equal(indication.textContent, ageAttendu === '' ? '' : `${ageAttendu} ans`);
    assert.equal(contexte.form.hidden, false);
    assert.equal(choixRetire, true);
    assert.equal(apercus, 1);
    assert.equal(contexte.medias.length, 1, 'la reprise conserve les photos locales');
  });
}
