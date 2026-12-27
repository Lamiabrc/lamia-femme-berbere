import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMULES, FORMULES_COUPLE, unite, euros } from '../content/abonnements.mjs';
import { legalPages } from '../content/legal.mjs';
import { traiterEvenementAbonnement, consommerUnite } from '../lib/abonnements.mjs';

const page = (path) => legalPages.find((p) => p.path === path);
const cgv = page('/cgv/').body;
const [decouverte, passion, prestige] = FORMULES;

test('les conditions des rencontres décrivent les limites et avantages réellement configurés', () => {
  assert.ok(cgv.includes(`${decouverte.matchs} en Découverte, ${passion.matchs} en Passion et ${prestige.matchs} en Prestige`));
  assert.equal(decouverte.coeursMois, 0);
  assert.match(cgv, /Découverte ne comprend aucun cœur animé mensuel offert/);
  assert.ok(cgv.includes(`Passion comprend ${passion.coeursMois} cœurs animés par mois et Prestige ${prestige.coeursMois}`));
  assert.ok(cgv.includes(`Prestige comprend aussi ${prestige.avantJours} jours de mise en avant`));
  // Le résumé met maintenant discrétion et live en premier ; le détail publié
  // doit toujours annoncer la durée réellement accordée par la formule.
  assert.ok(prestige.avantages.some((t) => t.includes(`${prestige.avantJours} jours chaque mois`)));
  assert.match(cgv, /première visite mensuelle, sans raccourcir une mise en avant déjà plus longue/);
});

test('les tarifs publiés des couples et des nouveaux accès sont ceux du paiement', () => {
  for (const f of FORMULES_COUPLE) {
    assert.ok(cgv.includes(`${f.nom} (${euros(f.mois)} par mois, ou ${euros(f.mois * 10)} par an)`));
  }
  for (const id of ['mini', 'ecrin', 'soiree_distance', 'coeur_anime']) assert.ok(cgv.includes(euros(unite(id).prix)));
  assert.doesNotMatch(cgv, /3 cœurs avec message, à envoyer/);
  assert.match(cgv, /lorsque leur achat est ouvert dans l’espace membre/);
});

test('les accès de sept jours démarrent au paiement et le cœur de la Mini reste un crédit distinct', async () => {
  const env = { SUPABASE_SERVICE_ROLE_KEY: 'test' };
  const now = () => new Date('2026-12-18T10:00:00Z');
  const lignes = [];
  const fetcher = async (_url, init = {}) => {
    if (init.method === 'POST' && init.body) lignes.push(JSON.parse(init.body));
    return { ok: true, json: async () => [{}] };
  };
  for (const type of ['mini', 'ecrin']) {
    await traiterEvenementAbonnement({ type: 'checkout.session.completed', data: { object: {
      id: `cs_${type}`, payment_status: 'paid', customer_email: 'membre@example.com',
      metadata: { kind: 'achat_unite', type, email: 'membre@example.com', quantite: '1' },
    } } }, { env, fetcher, now });
    const acces = lignes.find((l) => l.type === type);
    assert.equal(acces.acces_jusqu_a, '2026-12-25T10:00:00.000Z');
    assert.equal(acces.utilisees, 1);
  }
  const coeur = lignes.find((l) => l.stripe_session_id === 'cs_mini-mini-coeur');
  assert.equal(coeur.quantite, 1);
  assert.equal(coeur.utilisees, 0);
  assert.equal(coeur.acces_jusqu_a, undefined);
  assert.match(cgv, /à compter du paiement/);
  assert.match(cgv, /Le cœur fourni avec « Découvre ton match » reste disponible jusqu’à son utilisation/);
  assert.doesNotMatch(cgv, /Les achats à l’unité n’expirent pas/);
});

test('un ancien crédit de cœur non utilisé reste consommable sans filtre de date', async () => {
  const lectures = [];
  const fetcher = async (url, init = {}) => {
    lectures.push(String(url));
    return { ok: true, json: async () => init.method === 'PATCH' ? [{ id: 'ancien' }] : [
      { id: 'ancien', type: 'coeur_message', created_at: '2025-01-01T00:00:00Z', quantite: 1, utilisees: 0 },
    ] };
  };
  assert.equal(await consommerUnite('membre@example.com', 'coeur_message', { env: { SUPABASE_SERVICE_ROLE_KEY: 'test' }, fetcher }), 'ancien');
  assert.ok(lectures.every((url) => !/created_at=|acces_jusqu_a=/.test(url)));
});

test('les retours disposent d’une procédure sans publier de fausse adresse ni de champs à compléter', () => {
  const mentions = page('/mentions-legales/');
  const retours = page('/retours/');
  assert.doesNotMatch(mentions.body + retours.body, /À COMPLÉTER|particulière/);
  assert.match(mentions.body, /Localisation : Rennes, France/);
  assert.match(retours.body, /Contacte Lamia par email avant tout envoi/);
  assert.match(retours.body, /ce n’est pas une adresse postale de retour/);
  assert.equal(page('/cgv/').finale, true);
  assert.equal(retours.finale, true);
});
