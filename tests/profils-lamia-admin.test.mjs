import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../public/profils-lamia-admin.js', import.meta.url), 'utf8');
const { rendreDemandeProfilsLamia, proposerProfilLamia, monterProfilsLamiaAdmin, demandesUniques } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const demande = { id: '11111111-1111-4111-8111-111111111111', ref: 207, prenom: 'Sara', genre: 'femme', age: 30, ville: 'Rennes', pays: 'France', profil_statut: 'publiee', en_pause: false, accompagnement_lamia: { actif: true, demande_at: '2026-12-18T10:00:00Z', demande_version: 1, statut: 'a_voir', decision: 'accepte', decision_origine: 'lamia' } };
const suivi = (statut) => ({ ok: true, id: demande.id, ref: demande.ref, accompagnement_lamia: { ...demande.accompagnement_lamia, statut } });
const differe = () => { let resolve; const promise = new Promise((ok) => { resolve = ok; }); return { promise, resolve }; };

test('la carte admin montre le suivi, le lien profil et une proposition distincte de la discussion', () => {
  const html = rendreDemandeProfilsLamia(demande);
  assert.match(html, /Sara · profil n° 207/); assert.match(html, /href="#profil-207"/);
  assert.match(html, /data-lamia-algo-voir/, 'les propositions de l’algorithme remplacent la saisie du numéro');
  assert.match(html, /name="cible" type="hidden"/); assert.match(html, /name="cible_main" type="number" min="1"/);
  assert.match(html, /maxlength="300"/); assert.match(html, /n’ouvre pas de discussion/);
  assert.match(html, /value="propose" disabled/);
  assert.doesNotMatch(html, /outil_matcher|match_direct|live:|mailto:|paiement/);
});

test('noms, lieux et identifiants sont échappés sans ajouter de liens arbitraires', () => {
  const html = rendreDemandeProfilsLamia({ ...demande, prenom: '<script>privé</script>', ville: '<img src=x>', id: '" onclick="alert(1)' });
  assert.doesNotMatch(html, /<script>|<img|data-lamia-demande="" onclick=/);
  assert.match(html, /&lt;script&gt;/); assert.match(html, /&quot; onclick=&quot;/);
});

test('la demande gratuite en attente affiche ses réponses privées et une décision avant toute proposition', async () => {
  const pending = { ...demande, conversation: { id: '22222222-2222-4222-8222-222222222222' }, questionnaire: { besoins: 'Relation sérieuse', criteres: '<Toulouse>', pourquoi_lamia: 'Je préfère être guidée.' }, accompagnement_lamia: { ...demande.accompagnement_lamia, decision: 'en_attente', decision_origine: null } };
  const html = rendreDemandeProfilsLamia(pending);
  assert.match(html, /data-lamia-decision/); assert.doesNotMatch(html, /data-lamia-proposition|data-lamia-suivi/);
  assert.match(html, /href="\/confidences-lamia\/#22222222-2222-4222-8222-222222222222"/);
  assert.match(html, /&lt;Toulouse&gt;/); assert.match(html, /Je préfère être guidée/);
  let appels = 0;
  await assert.rejects(proposerProfilLamia(async () => { appels++; }, pending, { cible: 301 }), { code: 'accompagnement_non_accepte' });
  assert.equal(appels, 0);
  const payante = rendreDemandeProfilsLamia({ ...pending, accompagnement_lamia: { ...pending.accompagnement_lamia, decision: 'accepte', decision_origine: 'abonnement' } });
  assert.match(payante, /acceptation obtenue par abonnement/); assert.doesNotMatch(payante, /data-lamia-decision/); assert.match(payante, /data-lamia-proposition/);
  assert.doesNotMatch(rendreDemandeProfilsLamia({ ...pending, conversation: { id: 'https://exemple.invalid/' } }), /href="https:\/\/exemple/);
});

test('les doubles lignes de lecture gardent un seul dossier, à sa version la plus récente', () => {
  const ancienne = structuredClone(demande), recente = { ...structuredClone(demande), accompagnement_lamia: { ...demande.accompagnement_lamia, demande_version: 3, decision: 'refuse', statut: 'traite' } };
  assert.deepEqual(demandesUniques([ancienne, recente, ancienne]), [recente]);
  assert.throws(() => demandesUniques([{ ref: 207 }]), /temporary_failure/);
});

test('proposition NONLIVE confirmée avant enregistrement du suivi', async () => {
  const appels = [];
  const r = await proposerProfilLamia(async (b) => { appels.push(b); return b.action === 'annonce_proposer' ? { ok: true } : suivi('propose'); }, demande, { cible: '301', message: '  Je vous propose ce profil.  ' });
  assert.deepEqual(appels, [{ action: 'annonce_proposer', demande_id: demande.id, demande_at: demande.accompagnement_lamia.demande_at, demande_version: 1, pour: 207, cible: 301, message: 'Je vous propose ce profil.' }, { action: 'annonce_accompagnement_suivi', id: demande.id, demande_at: demande.accompagnement_lamia.demande_at, demande_version: 1, statut: 'propose' }]);
  assert.equal(r.envoye, true); assert.equal(r.suivi.statut, 'propose');
});

test('aucun suivi après échec, refus ou réponse non confirmée de proposition', async () => {
  for (const resultat of [async () => { throw new Error('réseau'); }, async () => ({ ok: false }), async () => ({})]) {
    let appels = 0;
    await assert.rejects(proposerProfilLamia(async () => { appels++; return resultat(); }, demande, { cible: 301 }));
    assert.equal(appels, 1);
  }
  let appels = 0;
  for (const cible of ['', 0, -1, 207, '3x', 1.5]) await assert.rejects(proposerProfilLamia(async () => { appels++; }, demande, { cible }), /bad_request/);
  assert.equal(appels, 0);
});

test('une demande retirée fait refuser la proposition sans avancer le suivi', async () => {
  const appels = [];
  await assert.rejects(proposerProfilLamia(async (b) => { appels.push(b); assert.equal(b.demande_id, demande.id); throw Object.assign(new Error('demande retirée'), { code: 'demande_retiree' }); }, demande, { cible: 301 }), { code: 'demande_retiree' });
  assert.equal(appels.length, 1); assert.equal(appels[0].action, 'annonce_proposer');
});

test('la date de la carte accompagne chaque écriture et une demande réactivée est refusée', async () => {
  const appels = [];
  await assert.rejects(proposerProfilLamia(async (b) => { appels.push(b); assert.equal(b.demande_at, demande.accompagnement_lamia.demande_at); throw Object.assign(new Error('nouvelle demande'), { code: 'preference_concurrente' }); }, demande, { cible: 301 }), { code: 'preference_concurrente' });
  assert.equal(appels.length, 1);
  const e = ecran(async (b) => { if (b.action === 'annonce_accompagnement_admin') return lecture(b); assert.equal(b.demande_at, demande.accompagnement_lamia.demande_at); return suivi('en_cours'); });
  await e.ui.charger(); e.fs.elements.statut.value = 'en_cours';
  await e.panel.listeners.submit({ target: e.fs, preventDefault() {} }); assert.equal(e.fs.elements.statut.value, 'en_cours');
});

test('un échec du suivi distingue une proposition déjà envoyée et ne la renvoie pas', async () => {
  const appels = [];
  const r = await proposerProfilLamia(async (b) => { appels.push(b); if (b.action === 'annonce_proposer') return { ok: true }; throw Object.assign(new Error('panne'), { code: 'temporary_failure' }); }, demande, { cible: 301 });
  assert.equal(r.envoye, true); assert.equal(r.suivi, undefined); assert.equal(r.erreurSuivi.code, 'temporary_failure'); assert.equal(appels.length, 2);
});

test('la déconnexion pendant l’envoi empêche tout suivi dans la session suivante', async () => {
  const attente = differe(), appels = []; let courant = true;
  const envoi = proposerProfilLamia(async (b) => { appels.push(b); return attente.promise; }, demande, { cible: 301 }, () => courant);
  courant = false; attente.resolve({ ok: true }); await assert.rejects(envoi, /login_required/);
  assert.equal(appels.length, 1);
});

const element = () => ({ innerHTML: '', textContent: '', value: '', hidden: false, disabled: false, attrs: new Set(), listeners: {}, classList: { toggle() {} }, setAttribute(k) { this.attrs.add(k); }, removeAttribute(k) { this.attrs.delete(k); }, hasAttribute(k) { return this.attrs.has(k); }, addEventListener(k, fn) { this.listeners[k] = fn; } });
function ecran(appel) {
  const liste = element(), statut = element(), filtre = element(), compteur = element(), page = element(), precedent = element(), suivant = element(), actualiser = element();
  const f = { ...element(), elements: { cible: { value: '301' }, message: { value: 'Un mot pour Sara' } }, matches: (q) => q === '[data-lamia-proposition]', reset() { this.elements.cible.value = ''; this.elements.message.value = ''; } };
  const fs = { ...element(), elements: { statut: { value: 'a_voir' } }, matches: (q) => q === '[data-lamia-suivi]' };
  const fd = { ...element(), elements: { motif: { value: '' } }, matches: (q) => q === '[data-lamia-decision]' };
  const st = element(), etat = element(), reprise = element(), envoyer = element(); reprise.hidden = true;
  envoyer.closest = () => f;
  const carte = { dataset: { lamiaDemande: demande.id }, querySelector: (q) => ({ '[data-lamia-proposition]': f, '[data-lamia-suivi]': fs, '[data-lamia-decision]': fd, '[data-lamia-carte-statut]': st, '[data-lamia-etat]': etat, '[data-lamia-noter]': reprise })[q], remove() { this.retiree = true; } };
  f.closest = () => carte; fs.closest = () => carte; fd.closest = () => carte;
  const noeuds = { '[data-lamia-liste]': liste, '[data-lamia-statut]': statut, '[data-lamia-filtre]': filtre, '[data-lamia-compteur]': compteur, '[data-lamia-page]': page, '[data-lamia-precedents]': precedent, '[data-lamia-suivants]': suivant, '[data-lamia-actualiser]': actualiser };
  const panel = { ...element(), querySelector: (q) => noeuds[q], querySelectorAll: (q) => q.startsWith('[data-lamia-proposition]') ? [envoyer] : [filtre, precedent, suivant, actualiser, envoyer] };
  const racine = { querySelector: () => panel };
  const ui = monterProfilsLamiaAdmin({ racine, appel });
  return { ui, liste, statut, filtre, compteur, page, panel, f, fs, fd, carte, st, etat, reprise, envoyer, cible: (selecteur, cible) => ({ target: { closest: (q) => q === selecteur ? cible : q === '[data-lamia-demande]' ? carte : null } }) };
}
const lecture = (b, lignes = [demande]) => ({ ok: true, page: b.page, taille: 24, suivante: b.page === 0, demandes: structuredClone(lignes) });

test('la file demande des pages de 100 (classées sur place) et le filtre repart à la première page', async () => {
  const appels = [], e = ecran(async (b) => { appels.push(b); return lecture(b); });
  await e.ui.charger(); assert.deepEqual(appels[0], { action: 'annonce_accompagnement_admin', page: 0, taille: 100 });
  assert.match(e.compteur.textContent, /1 demande sur cette page/); assert.match(e.page.textContent, /Page 1/);
  await e.panel.listeners.click(e.cible('[data-lamia-suivants]', {})); assert.equal(appels.at(-1).page, 1);
  e.filtre.value = 'en_cours'; e.filtre.listeners.change(); await new Promise(setImmediate);
  assert.deepEqual(appels.at(-1), { action: 'annonce_accompagnement_admin', page: 0, taille: 100, statut: 'en_cours' });
});

test('une panne de lecture conserve les demandes et le logout invalide une réponse tardive', async () => {
  let panne = false, attente;
  const e = ecran(async (b) => { if (panne) throw new Error('panne'); return attente ? attente.promise : lecture(b); });
  await e.ui.charger(); const avant = e.liste.innerHTML;
  panne = true; await e.ui.charger(); assert.equal(e.liste.innerHTML, avant); assert.match(e.statut.textContent, /conservées/);
  panne = false; attente = differe(); const enCours = e.ui.charger(); e.ui.effacer(); attente.resolve(lecture({ page: 0 })); await enCours;
  assert.equal(e.liste.innerHTML, ''); assert.equal(e.compteur.textContent, '');
});

test('reprise du suivi après envoi : aucun second appel annonce_proposer', async () => {
  const appels = []; let reprise = false;
  const e = ecran(async (b) => { appels.push(b); if (b.action === 'annonce_accompagnement_admin') return lecture(b); if (b.action === 'annonce_proposer') return { ok: true }; if (!reprise) throw new Error('suivi indisponible'); return suivi('propose'); });
  await e.ui.charger();
  await e.panel.listeners.submit({ target: e.f, preventDefault() {} });
  assert.equal(e.reprise.hidden, false); assert.equal(e.envoyer.disabled, true); assert.equal(e.fs.elements.statut.value, 'a_voir');
  assert.match(e.st.textContent, /Proposition envoyée/); assert.equal(e.f.elements.cible.value, '301');
  reprise = true; await e.panel.listeners.click(e.cible('[data-lamia-noter]', e.reprise));
  assert.equal(appels.filter((b) => b.action === 'annonce_proposer').length, 1);
  assert.equal(appels.filter((b) => b.action === 'annonce_accompagnement_suivi').length, 2);
  assert.equal(e.fs.elements.statut.value, 'propose'); assert.equal(e.reprise.hidden, true); assert.equal(e.f.elements.cible.value, '');
  assert.equal(e.envoyer.disabled, false, 'une autre proposition peut être préparée après la reprise réussie');
});

test('un échec d’envoi garde la saisie et le suivi précédent dans la carte', async () => {
  const appels = [], e = ecran(async (b) => { appels.push(b); if (b.action === 'annonce_accompagnement_admin') return lecture(b); throw new Error('panne simulée'); });
  await e.ui.charger(); await e.panel.listeners.submit({ target: e.f, preventDefault() {} });
  assert.equal(appels.filter((b) => b.action === 'annonce_accompagnement_suivi').length, 0);
  assert.equal(e.fs.elements.statut.value, 'a_voir'); assert.equal(e.f.elements.cible.value, '301'); assert.equal(e.f.elements.message.value, 'Un mot pour Sara');
  assert.equal(e.envoyer.disabled, false); assert.match(e.st.textContent, /n’a pas été confirmé/);
});

test('le suivi Proposition envoyée ne peut pas être avancé à la main', async () => {
  const appels = [], e = ecran(async (b) => { appels.push(b); return lecture(b); }); await e.ui.charger();
  e.fs.elements.statut.value = 'propose'; await e.panel.listeners.submit({ target: e.fs, preventDefault() {} });
  assert.equal(appels.length, 1); assert.match(e.st.textContent, /après un envoi confirmé/);
});

test('accepter une demande attend le serveur et remplace la version utilisée pour la proposition suivante', async () => {
  const attente = differe(), appels = [], pending = { ...demande, accompagnement_lamia: { ...demande.accompagnement_lamia, decision: 'en_attente', decision_origine: null } };
  const e = ecran(async (b) => {
    appels.push(b);
    if (b.action === 'annonce_accompagnement_admin') return lecture(b, [pending]);
    if (b.action === 'annonce_accompagnement_decider') return attente.promise;
    if (b.action === 'annonce_proposer') return { ok: true };
    return { ...suivi('propose'), accompagnement_lamia: { ...demande.accompagnement_lamia, demande_version: 3, statut: 'propose' } };
  });
  await e.ui.charger(); e.fd.elements.motif.value = 'Je peux regarder ta recherche.';
  const action = e.panel.listeners.submit({ target: e.fd, submitter: { value: 'accepte' }, preventDefault() {} });
  assert.equal(e.carte.outerHTML, undefined);
  assert.equal(appels.at(-1).demande_version, 1);
  attente.resolve({ ok: true, accompagnement_lamia: { ...demande.accompagnement_lamia, demande_version: 2 } }); await action;
  assert.match(e.carte.outerHTML, /Accompagnement accepté/);
  await e.panel.listeners.submit({ target: e.f, preventDefault() {} });
  assert.equal(appels.find((b) => b.action === 'annonce_proposer').demande_version, 2);
});

test('une panne de lecture ou un conflit gèle les écritures jusqu’à une nouvelle lecture réussie', async () => {
  const appels = []; let panne = false, conflit = false;
  const e = ecran(async (b) => {
    appels.push(b);
    if (b.action === 'annonce_accompagnement_admin') { if (panne) throw new Error('panne'); return lecture(b); }
    if (conflit) throw Object.assign(new Error('conflit'), { code: 'preference_concurrente' });
    return suivi('en_cours');
  });
  await e.ui.charger(); panne = true; await e.ui.charger();
  let avant = appels.length; await e.panel.listeners.submit({ target: e.fs, preventDefault() {} }); assert.equal(appels.length, avant);
  panne = false; await e.ui.charger(); conflit = true;
  e.fs.elements.statut.value = 'en_cours'; await e.panel.listeners.submit({ target: e.fs, preventDefault() {} });
  avant = appels.length; await e.panel.listeners.submit({ target: e.f, preventDefault() {} }); assert.equal(appels.length, avant);
  assert.match(e.statut.textContent, /Actualise la file/);
  conflit = false; await e.ui.charger(); await e.panel.listeners.submit({ target: e.fs, preventDefault() {} }); assert.equal(appels.at(-1).action, 'annonce_accompagnement_suivi');
});

test('Actions à faire conserve une demande acceptée en cours et retire une demande terminée', async () => {
  const appels = [], e = ecran(async (b) => {
    appels.push(b);
    if (b.action === 'annonce_accompagnement_admin') return lecture(b);
    return { ok: true, accompagnement_lamia: { ...demande.accompagnement_lamia, statut: b.statut, demande_version: b.demande_version + 1 } };
  });
  e.filtre.value = 'a_faire'; await e.ui.charger();
  assert.equal(appels[0].statut, 'a_faire');
  e.fs.elements.statut.value = 'en_cours'; await e.panel.listeners.submit({ target: e.fs, preventDefault() {} });
  assert.notEqual(e.carte.retiree, true); assert.match(e.carte.outerHTML, /Passer les profils disponibles en revue/);
  e.fs.elements.statut.value = 'traite'; await e.panel.listeners.submit({ target: e.fs, preventDefault() {} });
  assert.equal(appels.at(-1).demande_version, 2);
  assert.equal(e.carte.retiree, true);
});

test('chaque appel admin vérifie une session fraîche et ignore un compte changé pendant la réponse', async () => {
  const tableau = await readFile(new URL('../public/tableau.js', import.meta.url), 'utf8');
  const debut = tableau.indexOf('async function appelProfilsLamia('), fin = tableau.indexOf('const profilsLamiaAdmin', debut);
  assert.ok(debut >= 0 && fin > debut);
  let session = { access_token: 'fixture-admin', user: { id: 'admin', app_metadata: { role: 'admin' } } }, appels = 0, changer = false;
  const contexte = vm.createContext({ supabase: { auth: { getSession: async () => ({ data: { session } }) } }, AbortSignal, fetch: async (_url, init) => { appels++; assert.equal(init.headers.Authorization, 'Bearer fixture-admin'); if (changer) session = { access_token: 'fixture-autre', user: { id: 'autre', app_metadata: { role: 'admin' } } }; return Response.json({ ok: true }); } });
  vm.runInContext(tableau.slice(debut, fin), contexte);
  await contexte.appelProfilsLamia({ action: 'annonce_accompagnement_admin' }); assert.equal(appels, 1);
  changer = true; await assert.rejects(contexte.appelProfilsLamia({ action: 'annonce_accompagnement_admin' }), /forbidden/);
  session = { user: { id: 'membre', app_metadata: {} }, access_token: 'fixture-membre' };
  await assert.rejects(contexte.appelProfilsLamia({ action: 'annonce_accompagnement_admin' }), /forbidden/); assert.equal(appels, 2);
});

test('propositions de l’algorithme : photos des deux, compatibles d’abord, puis exigences à alléger (27 déc. 2026)', async () => {
  const { rendrePropositionsAlgo, exigenceDe } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  assert.equal(exigenceDe('Age demande non respecte').nom, 'l’âge recherché');
  assert.equal(exigenceDe('Secteur demande non respecte en retour').chezLautre, true);
  const r = { cible: { ref: 36, prenom: 'Belkacem', manques: [] },
    compatibles: [{ ref: 41, prenom: 'Radia', age: 40, pays: 'Algérie', score: 82, raisons: ['même religion'] }],
    unCritere: [{ ref: 52, prenom: 'Nora', age: 45, blocages: ['Age demande non respecte'] }, { ref: 53, prenom: 'Lila', age: 46, blocages: ['Age demande non respecte'] }] };
  const html = rendrePropositionsAlgo(r, { 36: 'https://x/36.webp', 41: 'https://x/41.webp' });
  assert.match(html, /src="https:\/\/x\/36\.webp"/); assert.match(html, /src="https:\/\/x\/41\.webp"/);
  assert.match(html, /Compatibilité 82\/100/); assert.match(html, /data-lamia-algo-proposer="41"/);
  assert.match(html, /Son exigence sur <b>l’âge recherché<\/b> : 2 profils en plus/);
  assert.match(html, /Proposer quand même/);
  assert.match(rendrePropositionsAlgo({ cible: {}, compatibles: [], unCritere: [] }), /Aucun nouveau profil compatible/);
});
