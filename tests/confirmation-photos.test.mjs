import test from 'node:test';
import assert from 'node:assert/strict';
import { etatsConfirmationFiches } from '../lib/confirmation-photos.mjs';
import { baseConfirmationPhotos, annoncePhotos, proprietairePhotos, U_PHOTOS, A_PHOTOS } from './helpers/confirmation-photos-base.mjs';

test('historique5012 : confirmation des informations conservée, aucun badge complet sans annonce ni photos', async () => {
  const f = baseConfirmationPhotos(); f.db.profils_outil[0].confirme_at = '2026-11-02T12:00:00Z';
  const avant = structuredClone(f.db), r = await f.run();
  assert.equal(r.status, 200); assert.equal(r.infos_confirmees, true); assert.equal(r.confirme, false); assert.equal(r.complet, false); assert.equal(r.profil_valide, false);
  assert.deepEqual(r.photos, { nombre: 0, requises: 2, etat: 'manquantes' }); assert.deepEqual(r.a_completer, ['photos']);
  assert.deepEqual(f.db, avant); assert.deepEqual(f.ecritures, []);
});

test('confirmation exige session propriétaire et email réellement confirmé avant tout effet', async () => {
  for (const [user, statut, code] of [[null, 401, 'login_required'], [{ id: U_PHOTOS, email: proprietairePhotos.email }, 403, 'email_non_confirme'], [{ ...proprietairePhotos, id: 'autre' }, 409, 'deja_liee']]) {
    const f = baseConfirmationPhotos({ annonces: [annoncePhotos()] }); f.ajouterPhotos();
    const r = await f.run('annonce_confirmer_outil', {}, { user });
    assert.equal(r.status, statut); assert.equal(r.error, code); assert.equal(f.db.profils_outil[0].confirme_at, null); assert.deepEqual(f.ecritures, []);
  }
});

test('zéro ou une photo : confirmation refusée sans confirme_at, même ancien test ou dispense', async () => {
  for (const nombre of [0, 1]) for (const extra of [{}, { test: true }, { photos_moderation: { dispense: true, etat: 'valide' } }]) {
    const f = baseConfirmationPhotos({ annonces: [annoncePhotos(extra)] }); f.ajouterPhotos(nombre);
    const r = await f.run('annonce_confirmer_outil');
    assert.equal(r.status, 409); assert.equal(r.error, 'photos_requises'); assert.equal(r.photos.nombre, nombre); assert.equal(r.confirme, false);
    assert.equal(f.db.profils_outil[0].confirme_at, null); assert.ok(f.ecritures.every(e=>e.table==='annonces'&&e.row.photos_moderation));
  }
});

test('deux lignes de dépôt sans deux objets Storage ne valent pas deux photos reçues', async () => {
  for (const presentes of [0, 1]) {
    const f = baseConfirmationPhotos({ annonces: [annoncePhotos()] }); f.ajouterPhotos(2, { presentes });
    const r = await f.run('annonce_confirmer_outil');
    assert.equal(r.status, 409); assert.equal(r.photos.nombre, presentes); assert.equal(f.db.profils_outil[0].confirme_at, null);
  }
  const f = baseConfirmationPhotos({ annonces: [annoncePhotos()] }); f.ajouterPhotos();
  f.stockage.set(`${A_PHOTOS}/photo-2.jpg`, { size: 0, mimetype: 'image/jpeg' });
  assert.equal((await f.run('annonce_confirmer_outil')).photos.nombre, 1);
});

test('photos refusées ou contrôle encore actif : deux fichiers ne contournent pas la modération', async () => {
  for (const extra of [{ photos_refusees_at: '2026-12-19' }, { photos_moderation: { etat: 'avertissement' } }, { photos_moderation: { etat: 'suspendu' } }]) {
    const f = baseConfirmationPhotos({ annonces: [annoncePhotos(extra)] }); f.ajouterPhotos();
    const r = await f.run('annonce_confirmer_outil');
    assert.equal(r.status, 409); assert.equal(r.error, 'photos_a_remplacer'); assert.equal(r.photos.etat, 'a_remplacer');
    assert.equal(f.db.profils_outil[0].confirme_at, null);
  }
});

test('deux photos présentes : confirmation idempotente, publication et compte attendent Lamia', async () => {
  const f = baseConfirmationPhotos({ annonces: [annoncePhotos()] }); f.ajouterPhotos();
  let alertes = 0; const mails=[];
  for (let n = 0; n < 2; n++) {
    const r = await f.run('annonce_confirmer_outil', {}, { alerter: async () => alertes++,email:async(...a)=>mails.push(a) });
    assert.equal(r.status, 200); assert.equal(r.confirme, true); assert.equal(r.complet, true); assert.equal(r.infos_confirmees, true); assert.equal(r.profil_valide, false);
    assert.equal(r.examen_en_attente, true); assert.deepEqual(r.photos, { nombre: 2, requises: 2, etat: 'a_verifier' });
  }
  assert.equal(alertes, 0); assert.equal(f.db.annonces[0].status, 'a_verifier');assert.equal(mails.length,0);
  assert.equal(f.db.annonces[0].photos_moderation.activation_fiche,undefined);
  assert.equal(f.ecritures.filter((e) => e.row?.confirme_at).length, 1);
  assert.equal(f.db.member_profiles[0].profile_status,'draft');
});

test('lier puis uploader AVANT confirmation : même la finale complète attend l’examen humain', async () => {
  const f = baseConfirmationPhotos(); f.db.profils_outil[0].user_id = null;
  assert.equal((await f.run('annonce_lier_fiche_outil')).status, 200);
  assert.equal(f.db.profils_outil[0].confirme_at, null);
  const prepare = await f.run('annonce_ajouter_medias', { medias: [{ type: 'image/jpeg', size: 10000 }, { type: 'image/jpeg', size: 10000 }] });
  assert.equal(prepare.status, 200); assert.equal(prepare.uploads.length, 2);
  assert.equal(f.db.annonces[0].user_id, U_PHOTOS); assert.equal(f.db.annonces[0].status, 'a_verifier'); assert.equal(f.db.annonces[0].published_at, null);
  assert.equal(f.db.profils_outil[0].confirme_at, null);
  for (const up of prepare.uploads) f.deposer(up.path);
  const fin = await f.run('annonce_medias_verifier');
  assert.equal(fin.status, 200); assert.equal(fin.medias_ok, true); assert.equal(fin.photos, 2);
  assert.equal(f.db.annonces[0].status, 'a_verifier'); assert.equal(f.db.profils_outil[0].confirme_at, null);
  assert.equal((await f.run('annonce_confirmer_outil')).confirme, true);
  assert.equal(f.db.annonces[0].status, 'a_verifier');
  assert.equal(f.db.member_profiles[0].profile_status, 'draft');
});

test('propriétaire différent : dépôt avant confirmation ne crée aucun profil ni signature d’upload', async () => {
  const f = baseConfirmationPhotos();
  const r = await f.run('annonce_ajouter_medias', { medias: [{ type: 'image/jpeg', size: 10000 }] }, { user: { ...proprietairePhotos, id: 'autre' } });
  assert.equal(r.status, 409); assert.equal(r.error, 'deja_liee'); assert.deepEqual(f.ecritures, []);
  assert.equal(f.appels.filter((a) => a.path.includes('/upload/sign/')).length, 0);
});

test('deux appels concurrents de liaison ne peuvent pas prendre la fiche d’un autre compte', async () => {
  const f = baseConfirmationPhotos(); f.db.profils_outil[0].user_id = null;
  const rs = await Promise.all([f.run('annonce_lier_fiche_outil'), f.run('annonce_lier_fiche_outil', {}, { user: { ...proprietairePhotos, id: 'autre' } })]);
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409]);
  assert.ok([U_PHOTOS, 'autre'].includes(f.db.profils_outil[0].user_id));
});

test('panne annonces/fichiers/Storage : indisponible ne signifie jamais zéro et confirmation non enregistrée', async () => {
  for (const panne of ['annonces', 'annonce_files', 'storage']) {
    const f = baseConfirmationPhotos({ annonces: [annoncePhotos()] }); f.ajouterPhotos();
    const ctx = { read: async (p) => { if (p.includes(`/rest/v1/${panne}?`)) throw Error('panne'); return f.read(p); }, call: async (p, o) => p.startsWith('/storage/') && panne === 'storage' ? Response.json({}, { status: 503 }) : f.call(p, o) };
    const lecture = await f.run('annonce_fiche_outil', {}, ctx);
    assert.equal(lecture.status, 200); assert.deepEqual(lecture.photos, { nombre: null, requises: 2, etat: 'indisponibles' }); assert.equal(lecture.confirme, false);
    const confirmation = await f.run('annonce_confirmer_outil', {}, ctx);
    assert.equal(confirmation.status, 503); assert.equal(confirmation.error, 'temporary_failure'); assert.equal(f.db.profils_outil[0].confirme_at, null);
  }
});

test('listes batch : chemins uniques, aucune requête Storage et indisponibilité explicite', async () => {
  const f = baseConfirmationPhotos({ annonces: [annoncePhotos({ status: 'publiee' })] }); f.ajouterPhotos();
  f.db.annonce_files[1].storage_path = f.db.annonce_files[0].storage_path;
  f.db.annonces[0].photos_moderation = { reception_photos:{ids:['photo-1','photo-2'],verifie_at:'2026-12-19T12:00:00Z'} };
  let etats = await etatsConfirmationFiches(f.db.profils_outil, { read: f.read, call: () => { throw Error('Storage interdit en liste'); } });
  assert.equal(etats.get(5012).photos.nombre, 1); assert.equal(etats.get(5012).profil_valide, false);
  etats = await etatsConfirmationFiches(f.db.profils_outil, { read: async () => { throw Error('panne'); } });
  assert.equal(etats.get(5012).photos.nombre, null); assert.equal(etats.get(5012).photos.etat, 'indisponibles');
});

test('réservations de dépôt : les listes ne prétendent jamais recevoir des photos sans preuve durable', async () => {
  const f=baseConfirmationPhotos({annonces:[annoncePhotos({status:'publiee'})]});f.ajouterPhotos(2,{presentes:0});f.db.profils_outil[0].confirme_at='2026-11-02';
  let e=(await etatsConfirmationFiches(f.db.profils_outil,{read:f.read})).get(5012);
  assert.equal(e.photos.nombre,null);assert.equal(e.photos.etat,'reception_a_verifier');assert.equal(e.profil_valide,false);assert.equal(e.confirme,false);
  for(const file of f.db.annonce_files)f.deposer(file.storage_path);
  const v=await f.run('annonce_medias_verifier');assert.equal(v.status,200);
  e=(await etatsConfirmationFiches(f.db.profils_outil,{read:f.read})).get(5012);assert.equal(e.photos.nombre,2);assert.equal(e.profil_valide,true);
  assert.deepEqual(f.db.annonces[0].photos_moderation.reception_photos.ids,['photo-1','photo-2']);
});

test('annonce classique existante : rattachement durable, vérifications répétées silencieuses et cron sans publication', async () => {
  const f=baseConfirmationPhotos({annonces:[annoncePhotos({fiche_ref:null,outil_id:null,matching:{religion:'islam',niveauEtudeCategorie:'bac',situation:'celibataire',zoneGeo:'France'},age_min:25,age_max:45})]});
  let alertes=0,mails=0;
  const extra={alerter:async()=>alertes++,email:async()=>mails++};
  const r=await f.run('annonce_ajouter_medias',{medias:[{type:'image/jpeg',size:10000},{type:'image/jpeg',size:10000}]},extra);
  assert.equal(r.status,200);assert.equal(f.db.annonces[0].fiche_ref,5012);
  for(const up of r.uploads)f.deposer(up.path);
  for(let n=0;n<3;n++)assert.equal((await f.run('annonce_medias_verifier',{},extra)).status,200);
  assert.equal(alertes,0);assert.equal(mails,0);assert.equal(f.db.annonces[0].status,'a_verifier');
  // Le vrai point d'entrée de cron appelle autoValiderEnAttente avant les rappels suivants.
  await f.run('annonce_rappels_cron',{}, {...extra,cron:true});
  assert.equal(f.db.annonces[0].status,'a_verifier');assert.equal(mails,0);
});

test('association existante conservée : le parcours refuse une autre fiche sans écraser ses références', async () => {
  const f=baseConfirmationPhotos({annonces:[annoncePhotos({fiche_ref:5013,outil_id:'fiche-5013'})]});
  const avant=structuredClone(f.db.annonces);
  const r=await f.run('annonce_medias_verifier');assert.equal(r.status,409);assert.equal(r.error,'fiche_deja_associee');assert.deepEqual(f.db.annonces,avant);
});

test('deux confirmations concurrentes : même consentement conservé sans publication ni alerte d’activation', async () => {
  const f=baseConfirmationPhotos({annonces:[annoncePhotos()]});f.ajouterPhotos();let alertes=0;
  const rs=await Promise.all([f.run('annonce_confirmer_outil',{}, {alerter:async()=>alertes++}),f.run('annonce_confirmer_outil',{}, {alerter:async()=>alertes++})]);
  assert.deepEqual(rs.map(r=>r.status),[200,200]);assert.equal(alertes,0);assert.ok(rs.every(r=>r.confirme&&!r.profil_valide&&r.examen_en_attente));
  assert.equal(f.db.profils_outil.length,1);assert.equal(f.db.profils_outil[0].confirme_at,'2026-12-19T12:00:00.000Z');assert.equal(f.db.annonces[0].status,'a_verifier');
  assert.ok(!f.ecritures.some(e=>e.row?.status==='publiee'));
});

test('une autre annonce du compte avec photos ne valide pas l’annonce ciblée vide', async () => {
  const f=baseConfirmationPhotos({annonces:[annoncePhotos(),annoncePhotos({id:'autre-annonce',ref:602,fiche_ref:null})]});
  for(let n=1;n<=2;n++){const path=`autre-annonce/photo-${n}.jpg`;f.db.annonce_files.push({id:`autre-${n}`,annonce_id:'autre-annonce',kind:'photo',storage_path:path,mime:'image/jpeg'});f.deposer(path);}
  const admin={id:'admin',app_metadata:{role:'admin'}};
  const r=await f.run('annonce_admin_valider',{ref:601,forcer:true},{admin:true,user:admin});
  assert.equal(r.status,409);assert.equal(r.error,'photos_requises');assert.equal(f.db.annonces[0].status,'a_verifier');
  const confirmation=await f.run('annonce_confirmer_outil');assert.equal(confirmation.status,409);assert.equal(f.db.profils_outil[0].confirme_at,null);
});

test('preuve de réception conserve les décisions de modération et refuse une écriture concurrente', async () => {
  const f=baseConfirmationPhotos({annonces:[annoncePhotos({photos_moderation:{etat:'valide',dispense:true,commentaire:'Historique conservé'}})]});f.ajouterPhotos();
  assert.equal((await f.run('annonce_medias_verifier')).status,200);
  assert.equal(f.db.annonces[0].photos_moderation.commentaire,'Historique conservé');assert.equal(f.db.annonces[0].photos_moderation.dispense,true);
  const g=baseConfirmationPhotos({annonces:[annoncePhotos()]});g.ajouterPhotos();
  const r=await g.run('annonce_medias_verifier',{}, {call:async(p,o)=>p.startsWith('/rest/v1/annonces?')&&o?.method==='PATCH'?Response.json([]):g.call(p,o)});
  assert.equal(r.status,503);assert.equal(g.db.profils_outil[0].confirme_at,null);
});

test('validation admin forcée d’une annonce de fiche : deux objets sont obligatoires, dispense historique intacte', async () => {
  const f = baseConfirmationPhotos({ annonces: [annoncePhotos({ photos_moderation: { dispense: true, etat: 'valide' } })] });
  f.ajouterPhotos(2, { presentes: 1 });
  const r = await f.run('annonce_admin_valider', { ref: 601, forcer: true }, { admin: true, user: { id: 'admin', app_metadata: { role: 'admin' } } });
  assert.equal(r.status, 409); assert.equal(r.error, 'photos_requises');
  assert.equal(f.db.annonces[0].status, 'a_verifier'); assert.equal(f.db.annonces[0].photos_moderation.dispense, true);
});

test('premier clic signé sans compte : seul le consentement est enregistré, sans profil ni publication', async () => {
  const f=baseConfirmationPhotos();Object.assign(f.db.profils_outil[0],{user_id:null,visible:false,outil_id:'site-admin-fiche-5012'});
  let alertes=0,mails=0;
  for(let n=0;n<2;n++){
    const r=await f.run('annonce_confirmer_infos_outil',{}, {user:null,alerter:async()=>alertes++,email:async()=>mails++});
    assert.deepEqual(r,{status:200,ok:true,ref:5012,infos_confirmees:true,compte:false});
  }
  assert.equal(f.db.annonces.length,0);assert.equal(f.db.annonce_files.length,0);assert.equal(f.db.profils_outil[0].visible,false);
  assert.equal(f.ecritures.filter(e=>e.row?.confirme_at).length,1);assert.equal(alertes,0);assert.equal(mails,0);
  assert.ok(f.appels.every(a=>!a.path.startsWith('/storage/')));
  assert.equal((await f.run('annonce_confirmer_infos_outil',{t:'invalide'},{user:null})).status,403);
});

test('fiche préparée invisible : consentement et finale complète ne la publient pas sans Lamia', async () => {
  const f=baseConfirmationPhotos({annonces:[annoncePhotos()]});Object.assign(f.db.profils_outil[0],{visible:false,outil_id:'site-admin-fiche-5012'});f.db.annonces[0].outil_id='site-admin-fiche-5012';
  assert.equal((await f.run('annonce_confirmer_infos_outil',{}, {user:null})).infos_confirmees,true);assert.equal(f.db.profils_outil[0].visible,false);
  f.ajouterPhotos();assert.equal((await f.run('annonce_medias_verifier')).status,200);assert.equal(f.db.annonces[0].status,'a_verifier');
  await f.run('annonce_rappels_cron',{}, {cron:true});assert.equal(f.db.annonces[0].status,'a_verifier');
  const r=await f.run('annonce_confirmer_outil');assert.equal(r.status,200);assert.equal(r.profil_valide,false);assert.equal(r.examen_en_attente,true);assert.equal(f.db.profils_outil[0].visible,false);assert.equal(f.db.member_profiles[0].profile_status,'draft');
});

test('panne de consentement au fallback final direct : aucune activation ni alerte ni email', async () => {
  const f=baseConfirmationPhotos({annonces:[annoncePhotos()]});f.ajouterPhotos();let alertes=0,mails=0;
  const r=await f.run('annonce_confirmer_outil',{}, {alerter:async()=>alertes++,email:async()=>mails++,call:async(p,o)=>p.startsWith('/rest/v1/profils_outil?')&&o?.method==='PATCH'?Response.json({}, {status:503}):f.call(p,o)});
  assert.equal(r.status,502);assert.equal(f.db.profils_outil[0].confirme_at,null);assert.equal(f.db.annonces[0].status,'a_verifier');assert.equal(f.db.annonces[0].photos_moderation.activation_fiche,undefined);assert.equal(alertes,0);assert.equal(mails,0);assert.equal(f.db.member_profiles[0].profile_status,'draft');
});

test('la confirmation complète ne tente aucune écriture de publication automatique', async () => {
  const f=baseConfirmationPhotos({annonces:[annoncePhotos()]});f.ajouterPhotos();await f.run('annonce_confirmer_infos_outil');let publications=0,alertes=0,mails=0;
  const r=await f.run('annonce_confirmer_outil',{}, {alerter:async()=>alertes++,email:async()=>mails++,call:async(p,o)=>{if(o?.method==='PATCH'&&JSON.parse(o.body).status==='publiee'){publications++;throw new Error('Publication automatique interdite');}return f.call(p,o);}});
  assert.equal(r.status,200);assert.equal(r.examen_en_attente,true);assert.equal(r.profil_valide,false);
  assert.equal(publications,0);assert.equal(f.db.annonces[0].status,'a_verifier');assert.equal(f.db.annonces[0].photos_moderation.activation_fiche,undefined);assert.equal(alertes,0);assert.equal(mails,0);
  assert.ok(!f.ecritures.some(e=>e.row?.status==='publiee'));
});

test('conditions normales de compte et de complétude restent obligatoires à la finale', async () => {
  const f=baseConfirmationPhotos({annonces:[annoncePhotos({email:'adresse-invalide'})]});f.ajouterPhotos();
  let r=await f.run('annonce_confirmer_outil');assert.equal(r.status,409);assert.equal(r.error,'profil_incomplet');assert.ok(r.manques.includes('email valide'));assert.equal(f.db.annonces[0].status,'a_verifier');
  r=await f.run('annonce_confirmer_outil',{}, {user:{...proprietairePhotos,banned_until:'2027-01-01'}});assert.equal(r.status,403);assert.equal(r.error,'compte_bloque');
});
