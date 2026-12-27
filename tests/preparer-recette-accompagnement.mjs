// Prépare uniquement le serveur de recette local, jamais un environnement réel.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { ENGAGEMENT_VERSION, QUESTIONNAIRE_VERSION } from '../lib/accompagnement-lamia.mjs';

const base = 'http://127.0.0.1:42881';
const etat = await (await fetch(`${base}/recette-etat`)).json();
assert.equal(etat.annonces.length, 2);
assert.ok(etat.annonces.every((a) => a.ref >= 99980 && a.email.endsWith('@example.invalid')));
const appel = async (role, body) => {
  const r = await fetch(`${base}/api/confidences/`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer recette-${role}` }, body: JSON.stringify(body) });
  const d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d)); assert.equal(d.ok, true); return d;
};
const gratuit = await appel('femme', { action: 'annonce_accompagnement_etat' });
assert.equal(gratuit.accompagnement_lamia.actif, false);
const questionnairePaye = await appel('homme', { action: 'annonce_lamia_questionnaire', engagement: true, engagement_version: ENGAGEMENT_VERSION,
  questionnaire: { version: QUESTIONNAIRE_VERSION, besoins: 'Dossier de recette : un projet de mariage et une recherche sérieuse.', criteres: 'Une personne disponible en France, avec un projet commun.', pourquoi_lamia: 'Je préfère être guidé dans ma recherche plutôt que swiper seul.', contexte: '' } });
assert.equal(questionnairePaye.questionnaire.valide, true);
assert.equal(questionnairePaye.accompagnement_lamia.actif, false);
assert.equal(questionnairePaye.conversation, null);
const payant = await appel('homme', { action: 'annonce_accompagnement', actif: true, voie: 'formule' });
assert.equal(payant.accompagnement_lamia.decision, 'accepte');
assert.equal(payant.accompagnement_lamia.decision_origine, 'abonnement');
assert.ok(payant.conversation);
const admin = await appel('admin', { action: 'annonce_accompagnement_admin', statut: 'a_faire', page: 0, taille: 24 });
assert.equal(admin.demandes.length, 1);
assert.equal(admin.demandes[0].questionnaire.besoins, payant.questionnaire.besoins);
const apres = await (await fetch(`${base}/recette-etat`)).json();
assert.equal(apres.propositions.length, 0);
const preuve = { environnement: base, production: false, date: new Date().toISOString(), gratuit: { actif: false, formulaireDisponible: true }, abonnement: { formule: 'passion', decision: payant.accompagnement_lamia.decision, origine: payant.accompagnement_lamia.decision_origine, discussionOuverte: Boolean(payant.conversation) }, console: { demandesDansActionsAFaire: admin.demandes.length, questionnaireVisible: true }, propositionsAutomatiques: apres.propositions.length };
await writeFile(new URL('../docs/prestations-lamia/recette-http.json', import.meta.url), JSON.stringify(preuve, null, 2));
console.log(JSON.stringify(preuve));
