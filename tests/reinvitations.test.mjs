import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAnnonces, finDemande } from '../lib/annonces.mjs';

const uid = '10000000-0000-4000-8000-000000000001';
const aid = '20000000-0000-4000-8000-000000000001';
const iid = '30000000-0000-4000-8000-000000000001';
const cibleUid = '10000000-0000-4000-8000-000000000002';
const date = '2026-12-11T14:00:00.000Z';
const profil = (extra = {}) => ({ id: aid, ref: 21, user_id: uid, email: 'membre@example.test', prenom: 'Membre', genre: 'femme', status: 'publiee', birth_date: '1990-01-01', pays: 'France', profil: 'Relation sérieuse.', recherche: 'Un compagnon sérieux.', age_min: 25, age_max: 60, matching: { religion: 'islam', niveauEtudeCategorie: 'bac', situation: 'celibataire' }, test: false, ...extra });
const couper = (s) => { let profondeur = 0, morceau = ''; const out = []; for (const c of s) { if (c === '(') profondeur++; if (c === ')') profondeur--; if (c === ',' && !profondeur) { out.push(morceau); morceau = ''; } else morceau += c; } if (morceau) out.push(morceau); return out; };
const condition = (row, texte) => {
  if (texte.startsWith('or(')) return couper(texte.slice(3, -1)).some((x) => condition(row, x));
  if (texte.startsWith('and(')) return couper(texte.slice(4, -1)).every((x) => condition(row, x));
  const m = texte.match(/^([a-z_]+)\.(not\.is|is|eq|neq|in|gte)\.(.*)$/);
  if (!m) return true;
  const [, k, op, v] = m;
  if (op === 'is') return row[k] == null;
  if (op === 'not.is') return row[k] != null;
  if (op === 'eq') return String(row[k]) === v;
  if (op === 'neq') return String(row[k]) !== v;
  if (op === 'in') return v.slice(1, -1).split(',').includes(String(row[k]));
  return String(row[k] || '') >= v;
};

function monde({ solde = 1, interet = {}, cible = {}, membre = {} } = {}) {
  const db = { annonces: [profil(membre), profil({ id: '20000000-0000-4000-8000-000000000002', ref: 31, user_id: cibleUid, email: 'cible@example.test', prenom: 'Cible', genre: 'homme', ...cible })],
    annonce_interets: [{ id: iid, demandeur_id: aid, cible_ref: 31, statut: 'pas_compatible', reponse: 'non', reciproque: false, relances: 0, created_at: '2026-12-01T10:00:00Z', ...interet }],
    profils_outil: [], blocages: [], discussions: [], alertes_membres: [], achats_unite: [] };
  const lectures = [], ecritures = [], mails = [];
  let debits = 0, remboursements = 0, erreurLecture = null, avantCas = null, panneCas = false, attendreDebit = null;
  const selection = (path) => {
    const url = new URL(path, 'https://fictif.invalid'), table = url.pathname.split('/').pop();
    let rows = db[table] || [];
    for (const [k, v] of url.searchParams) {
      if (['select', 'order', 'limit'].includes(k)) continue;
      rows = rows.filter((r) => condition(r, k === 'or' ? `or${v}` : k === 'and' ? `and${v}` : `${k}.${v}`));
    }
    return { table, rows };
  };
  const read = async (path) => {
    lectures.push(path);
    if (erreurLecture && path.includes(erreurLecture)) throw new Error('lecture indisponible');
    if (path.includes('/declarations_sincerite?')) return [{ user_id: uid }];
    if (path.includes('/annonce_files?')) return [{ id: 'p1', kind: 'photo' }, { id: 'p2', kind: 'photo' }];
    const { table, rows } = selection(path);
    return structuredClone(table === 'annonce_interets' ? rows.map((r) => ({ ...r, annonces: db.annonces.find((a) => a.id === r.demandeur_id) })) : rows);
  };
  const call = async (path, options = {}) => {
    ecritures.push([path, options]);
    if(path.startsWith('/rest/v1/annonce_interets?on_conflict=')&&options.method==='POST'){
      const row=JSON.parse(options.body);if(db.annonce_interets.some(i=>i.demandeur_id===row.demandeur_id&&i.cible_ref===row.cible_ref))return Response.json([]);
      const i={id:'30000000-0000-4000-8000-000000000003',statut:'a_traiter',reciproque:false,reponse:null,relances:0,created_at:date,...row};db.annonce_interets.push(i);return Response.json([i]);
    }
    if (path.startsWith('/rest/v1/annonce_interets?') && options.method === 'PATCH') {
      if (avantCas) { const f = avantCas; avantCas = null; await f(); }
      if (panneCas) return Response.json({}, { status: 503 });
      const { rows } = selection(path);
      for (const row of rows) Object.assign(row, JSON.parse(options.body));
      return Response.json(rows);
    }
    return Response.json([]);
  };
  const ctx = { env: {}, user: { id: uid, email: 'membre@example.test', app_metadata: {} }, admin: false, now: () => new Date(date), read, call,
    insert: async (table, row) => { (db[table] ||= []).push(row); return row; },
    patch: async (table, query, row) => { for (const r of selection(`/rest/v1/${table}?${query}`).rows) Object.assign(r, row); return { ok: true }; },
    email: async (...args) => { mails.push(args); return true; }, alerter: async () => {}, formuleDe: async () => 'decouverte',
    abonnementDe: async () => ({ unites: { reinvitation: solde } }),
    consommerCredit: async (email, type) => { assert.equal(email, ctx.user.email); assert.ok(['reinvitation','coeur_message'].includes(type)); if (solde < 1) return null; solde--; debits++; if (attendreDebit) await attendreDebit(); return `credit-${debits}`; },
    rendreCredit: async (_id, options) => { assert.equal(options.email, ctx.user.email); assert.ok(['reinvitation','coeur_message'].includes(options.type)); solde++; remboursements++; return true; },
  };
  const action = async (nom, b = {}, contexte = ctx) => { const r = await handleAnnonces(nom, b, contexte); return { status: r.status, ...await r.json() }; };
  return { db, ctx, action, mails, lectures, ecritures, etat: () => ({ solde, debits, remboursements }), panne: (texte) => { erreurLecture = texte; }, panneCas: () => { panneCas = true; }, avantCas: (f) => { avantCas = f; }, attendreDebit: (f) => { attendreDebit = f; } };
}

test('annuler son cœur en attente préserve la ligne et rejouer est sans effet', async () => {
  const m = monde({ interet: { statut: 'a_traiter', reponse: null, message: 'Premier message.' } });
  assert.equal((await m.action('annonce_interet_annuler', { id: iid })).ok, true);
  assert.equal(m.db.annonce_interets.length, 1);
  assert.equal(m.db.annonce_interets[0].annule_motif, 'demandeur');
  assert.equal(m.db.annonce_interets[0].message, 'Premier message.');
  assert.equal(finDemande(m.db.annonce_interets[0]), 'moi');
  assert.equal((await m.action('annonce_interet_annuler', { id: iid })).deja, true);
  assert.equal(m.ecritures.length, 1);
  assert.equal(m.etat().debits, 0);
});

test('annuler exige le propriétaire et refuse accord, réciprocité et match', async () => {
  for (const interet of [{ statut: 'a_traiter', reponse: 'oui' }, { statut: 'a_traiter', reponse: null, reciproque: true }, { statut: 'mis_en_relation', reponse: 'oui' }]) {
    const m = monde({ interet });
    assert.equal((await m.action('annonce_interet_annuler', { id: iid })).status, 409);
    assert.equal(m.ecritures.length, 0);
  }
  const m = monde({ interet: { statut: 'a_traiter', reponse: null } });
  assert.equal((await m.action('annonce_interet_annuler', { id: iid }, { ...m.ctx, user: { id: cibleUid } })).status, 404);
  assert.equal((await m.action('annonce_interet_annuler', { id: 'x&select=*' })).status, 400);
  assert.equal((await m.action('annonce_interet_annuler', { id: iid }, { ...m.ctx, user: null })).status, 401);
  assert.equal(m.ecritures.length, 0);
});

test('une réponse simultanée gagne contre une annulation', async () => {
  const m = monde({ interet: { statut: 'a_traiter', reponse: null } });
  m.avantCas(() => { m.db.annonce_interets[0].reponse = 'oui'; m.db.annonce_interets[0].reciproque = true; });
  assert.equal((await m.action('annonce_interet_annuler', { id: iid })).status, 409);
  assert.equal(m.db.annonce_interets[0].statut, 'a_traiter');
});

test('réinviter après un refus décompte le crédit dédié, nettoie le message et ne reprend aucun ancien accord', async () => {
  const m = monde({ interet: { accord_demande_at: '2026-11-01', avis_ok_demandeur: true, avis_ok_cible: true, avis_reponse: 'oui', bloque_alerte: 'ancienne alerte', relances: 12 } });
  const r = await m.action('annonce_relancer', { ref: 31, message: 'Bonjour, reparlons ? mon mail est test@example.com' });
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(r.reinvitations, 0);
  assert.deepEqual(m.etat(), { solde: 0, debits: 1, remboursements: 0 });
  const i = m.db.annonce_interets[0];
  assert.equal(i.statut, 'a_traiter'); assert.equal(i.reponse, null); assert.equal(i.reciproque, false); assert.equal(i.relances, 13);
  for (const k of ['accord_demande_at', 'avis_ok_demandeur', 'avis_ok_cible', 'avis_reponse', 'bloque_alerte']) assert.equal(i[k], null);
  assert.doesNotMatch(i.message, /test@example.com/);
  assert.equal(i.message_at, date);
  assert.equal(m.db.alertes_membres.length, 1);
  assert.match(m.db.alertes_membres[0].lien, new RegExp(iid));
  assert.equal((await m.action('annonce_relancer', { ref: 31, message: 'Encore un message.' })).status, 409);
  assert.equal(m.etat().debits, 1);
});

test('le mot de réinvitation est facultatif, gratuit et limité à 200 caractères',async()=>{
  for(const message of [undefined,'','a']){const m=monde();const r=await m.action('annonce_relancer',{ref:31,...(message===undefined?{}:{message})});assert.equal(r.status,200,JSON.stringify(r));assert.equal(m.db.annonce_interets[0].message,message||null);}
  const m=monde();assert.equal((await m.action('annonce_relancer',{ref:31,message:'a'.repeat(201)})).error,'message_trop_long');assert.equal(m.etat().debits,0);
});

test('les relances déjà incluses restent gratuites avant le crédit, même quand les paiements sont désactivés',async()=>{
  for(const [formule,nombre]of [['passion',2],['prestige',4]]){
    const m=monde();m.ctx.formuleDe=async()=>formule;
    for(let n=0;n<nombre;n++){Object.assign(m.db.annonce_interets[0],{statut:'pas_compatible',reponse:'non'});const r=await m.action('annonce_relancer',{ref:31});assert.equal(r.status,200);assert.equal(r.inclus,true);assert.equal(m.etat().debits,0);}
    Object.assign(m.db.annonce_interets[0],{statut:'pas_compatible',reponse:'non'});assert.equal((await m.action('annonce_relancer',{ref:31})).inclus,false);assert.equal(m.etat().debits,1);
  }
});

test('blocage dans les deux sens et entre fiches liées interdit tout débit et envoi', async () => {
  for (const inverse of [false, true]) {
    const m = monde();
    m.db.profils_outil.push({ ref: 6001, user_id: uid }, { ref: 6002, user_id: cibleUid });
    m.db.blocages.push({ auteur_ref: inverse ? 6002 : 6001, cible_ref: inverse ? 6001 : 6002 });
    assert.equal((await m.action('annonce_relancer', { ref: 31, message: 'Bonjour.' })).error, 'profil_indisponible');
    assert.equal(m.etat().debits, 0); assert.equal(m.db.alertes_membres.length, 0);
  }
});

test('dématch, profil retiré, en pause et lecture des blocages indisponible ne sont jamais facturés', async () => {
  for (const cible of [{ status: 'retiree' }, { pause_at: date }, { photos_refusees_at: date }]) {
    const m = monde({ cible });
    assert.equal((await m.action('annonce_relancer', { ref: 31, message: 'Bonjour.' })).status, 404);
    assert.equal(m.etat().debits, 0);
  }
  const m = monde(); m.db.discussions.push({ a_ref: 21, b_ref: 31, dematch_at: date });
  assert.equal((await m.action('annonce_relancer', { ref: 31, message: 'Bonjour.' })).status, 404);
  assert.equal(m.etat().debits, 0);
  const p = monde(); p.panne('/blocages?');
  assert.equal((await p.action('annonce_relancer', { ref: 31, message: 'Bonjour.' })).status, 503);
  assert.equal(p.etat().debits, 0);
});

test('un échec HTTP de réouverture restitue le crédit et ne notifie personne', async () => {
  const m = monde(); m.panneCas();
  const r = await m.action('annonce_relancer', { ref: 31, message: 'Bonjour.' });
  assert.equal(r.status, 503); assert.equal(r.credit_restitue, true);
  assert.deepEqual(m.etat(), { solde: 1, debits: 1, remboursements: 1 });
  assert.equal(m.db.annonce_interets[0].reponse, 'non'); assert.equal(m.db.alertes_membres.length, 0);
});

test('deux réinvitations concurrentes ne gardent qu’un débit et une notification', async () => {
  const m = monde({ solde: 2 });
  let n = 0, liberer; const barriere = new Promise((resolve) => { liberer = resolve; });
  m.attendreDebit(async () => { if (++n === 2) liberer(); await barriere; });
  const r = await Promise.all([m.action('annonce_relancer', { ref: 31, message: 'Bonjour.' }), m.action('annonce_relancer', { ref: 31, message: 'Bonjour.' })]);
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 409]);
  assert.deepEqual(m.etat(), { solde: 1, debits: 2, remboursements: 1 });
  assert.equal(m.db.alertes_membres.length, 1); assert.equal(m.db.annonce_interets[0].relances, 1);
});

test('le swipe avec message ne débite pas un cœur ordinaire après un refus', async () => {
  const m = monde();
  const r = await m.action('annonce_swipe', { ref: 31, choix: 'oui', message: 'Bonjour.' });
  assert.equal(r.error, 'reinvitation_requise'); assert.equal(r.status, 402); assert.equal(m.etat().debits, 0);
  assert.equal(m.ecritures.length, 0);
});

test('mon espace expose l’historique, les droits et le solde de réinvitation sans dévoiler un blocage', async () => {
  const m = monde({ solde: 2, interet: { message: 'Mon ancien message.' } });
  const r = await m.action('annonce_mon_profil', { discret: true });
  assert.equal(r.profil.reinvitations, 2);
  assert.equal(r.profil.reinvitation_payante_active, false);
  assert.equal(r.profil.interets[0].id, iid); assert.equal(r.profil.interets[0].message, 'Mon ancien message.');
  assert.equal(r.profil.interets[0].annulable, false); assert.ok(r.profil.interets[0].relancable);
  const b = monde(); b.db.blocages.push({ auteur_ref: 31, cible_ref: 21 });
  const rb = await b.action('annonce_mon_profil', { discret: true });
  assert.equal(rb.profil.interets[0].relancable, null);
  m.ctx.env.REINVITATION_PAYANTE_ACTIVE = 'true';
  assert.equal((await m.action('annonce_mon_profil', { discret: true })).profil.reinvitation_payante_active, true);
});


test('une annulation couvre les deux références liées, sans supprimer leur historique',async()=>{
  const m=monde({interet:{statut:'a_traiter',reponse:null}});m.db.profils_outil.push({ref:6002,user_id:cibleUid,visible:true});
  m.db.annonce_interets.push({...m.db.annonce_interets[0],id:'30000000-0000-4000-8000-000000000002',cible_ref:6002});
  assert.equal((await m.action('annonce_interet_annuler',{id:iid})).ok,true);
  assert.equal(m.db.annonce_interets.length,2);assert.ok(m.db.annonce_interets.every(i=>i.annule_motif==='demandeur'));
  const r=await m.action('annonce_mon_profil',{discret:true});assert.equal(r.profil.interets.length,1);assert.equal(r.profil.interets[0].fin,'moi');
});

test('un accord sur une référence liée empêche toute annulation ou nouvelle invitation',async()=>{
  const m=monde({interet:{statut:'a_traiter',reponse:null}});m.db.profils_outil.push({ref:6002,user_id:cibleUid,visible:true});
  m.db.annonce_interets.push({...m.db.annonce_interets[0],id:'30000000-0000-4000-8000-000000000002',cible_ref:6002,reponse:'oui',reciproque:true});
  assert.equal((await m.action('annonce_interet_annuler',{id:iid})).status,409);assert.equal(m.ecritures.length,0);
  Object.assign(m.db.annonce_interets[0],{statut:'pas_compatible',reponse:'non'});
  assert.equal((await m.action('annonce_relancer',{ref:31})).status,409);assert.equal(m.etat().debits,0);
});

test('une nouvelle attente est affichée à la place d’une vieille relation terminée sur une référence liée',async()=>{
  const m=monde({interet:{statut:'mis_en_relation',reponse:'oui'}});m.db.profils_outil.push({ref:6002,user_id:cibleUid,visible:true});
  m.db.discussions.push({interet_id:iid,a_user:uid,b_user:cibleUid,a_ref:21,b_ref:31,ferme_at:'2026-11-01T00:00:00Z'});
  m.db.annonce_interets.push({...m.db.annonce_interets[0],id:'30000000-0000-4000-8000-000000000002',cible_ref:6002,statut:'a_traiter',reponse:null,reciproque:false,created_at:date});
  const r=await m.action('annonce_mon_profil',{discret:true});assert.equal(r.profil.interets.length,1);assert.equal(r.profil.interets[0].statut,'a_traiter');
});

test('les intérêts reçus provenant d’une même personne liée sont uniques et gardent son accord',async()=>{
  const m=monde();const source=m.db.annonces[1];m.db.profils_outil.push({ref:6001,user_id:uid,visible:true});
  m.db.annonce_interets=[{id:iid,demandeur_id:source.id,cible_ref:21,statut:'a_traiter',reponse:null,reciproque:false,created_at:date},{id:'30000000-0000-4000-8000-000000000002',demandeur_id:source.id,cible_ref:6001,statut:'a_traiter',reponse:'oui',reciproque:true,created_at:date,message:'Bonjour.'}];
  const r=await m.action('annonce_interets_recus');assert.equal(r.interets.length,1);assert.equal(r.interets[0].reponse,'oui');assert.equal(r.interets[0].message,'Bonjour.');
});

test('cent refus se chargent par lots avec un nombre borné de lectures',async()=>{
  const m=monde(),c=m.db.annonces[1];
  for(let n=1;n<100;n++){m.db.annonces.push({...c,id:'cible-'+n,ref:31+n,user_id:'compte-'+n});m.db.annonce_interets.push({...m.db.annonce_interets[0],id:'interet-'+n,cible_ref:31+n});}
  const r=await m.action('annonce_mon_profil',{discret:true});assert.equal(r.profil.interets.length,100);assert.ok(r.profil.interets.every(i=>i.relancable));assert.ok(m.lectures.length<50,`${m.lectures.length} lectures`);
});

test('le cœur initial Découverte reste gratuit pendant le live lorsque le nouveau paiement est désactivé',async()=>{
  const m=monde({solde:0});m.db.annonce_interets=[];
  const r=await m.action('annonce_swipe',{ref:31,choix:'oui'});assert.equal(r.status,200);assert.equal(m.etat().debits,0);assert.equal(m.db.annonce_interets.length,1);
});

test('le cœur initial Découverte requiert le crédit existant quand le paiement est activé, même sans signal client',async()=>{
  for(const action of ['annonce_swipe','annonce_interet']){const m=monde({solde:0});m.db.annonce_interets=[];m.ctx.env.COEUR_ANIME_PAYANT_ACTIVE='true';const r=await m.action(action,{ref:31,choix:'oui'});assert.equal(r.error,'coeur_requis');assert.equal(m.db.annonce_interets.length,0);}
  const m=monde();m.db.annonce_interets=[];m.ctx.env.COEUR_ANIME_PAYANT_ACTIVE='true';
  const r=await m.action('annonce_swipe',{ref:31,choix:'oui'});assert.equal(r.status,200);assert.equal(r.coeur_consomme,true);assert.equal(m.etat().debits,1);assert.equal(m.db.annonce_interets[0].message,null);assert.equal(m.db.annonce_interets[0].message_at,date);
  assert.equal((await m.action('annonce_swipe',{ref:31,choix:'oui'})).deja,true);assert.equal(m.etat().debits,1);
});

test('deux clics initiaux concurrents ne gardent qu’un crédit consommé et un intérêt',async()=>{
  const m=monde({solde:2});m.db.annonce_interets=[];m.ctx.env.COEUR_ANIME_PAYANT_ACTIVE='true';
  let n=0,liberer;const barriere=new Promise(r=>{liberer=r;});m.attendreDebit(async()=>{if(++n===2)liberer();await barriere;});
  const r=await Promise.all([m.action('annonce_swipe',{ref:31,choix:'oui'}),m.action('annonce_swipe',{ref:31,choix:'oui'})]);assert.ok(r.every(x=>x.ok),JSON.stringify(r));assert.deepEqual(m.etat(),{solde:1,debits:2,remboursements:1});assert.equal(m.db.annonce_interets.length,1);
});

test('répondre à un cœur reçu depuis le swipe ne fait pas payer une deuxième fois',async()=>{
  const m=monde({solde:0});m.ctx.env.COEUR_ANIME_PAYANT_ACTIVE='true';m.db.annonce_interets=[{id:iid,demandeur_id:m.db.annonces[1].id,cible_ref:21,statut:'a_traiter',reponse:null,reciproque:false,created_at:date}];
  const r=await m.action('annonce_swipe',{ref:31,choix:'oui'});assert.equal(r.status,200,JSON.stringify(r));assert.equal(m.etat().debits,0);
});


test('un cœur animé sans mot arrive dans le swipe avec la même priorité qu’un cœur avec mot', async () => {
  for (const message of [null, 'Bonjour !']) {
    const visible = { test: true, visible_anonyme: true, anonyme_ok: true, en_match: false };
    const m = monde({ membre: visible, cible: visible });
    m.db.annonce_interets.length = 0;
    m.db.annonce_interets.push({ id: iid, demandeur_id: m.db.annonces[1].id, cible_ref: 21, statut: 'a_traiter', reponse: null, reciproque: false, message, message_at: date });
    const r = await m.action('annonce_swipe_liste');
    assert.equal(r.status, 200);
    assert.equal(r.profils[0]?.ref, 31);
    assert.equal(r.profils[0]?.ta_choisi, true);
    assert.equal(r.profils[0]?.coeur_message, message);
  }
});
