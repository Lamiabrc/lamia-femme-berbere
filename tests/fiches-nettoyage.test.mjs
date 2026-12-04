import test from 'node:test';
import assert from 'node:assert/strict';
import { actionFichesAdmin } from '../lib/fiches-admin.mjs';

const ADMIN = { id: 'a', app_metadata: { role: 'admin' } };
function monde({ suppressionOk = true, userId = null } = {}) {
  const patchs = [], deletes = [];
  const ctx = { admin: true, user: ADMIN, now: () => new Date('2026-12-01T10:00:00Z'),
    read: async (p) => (p.includes('profils_outil?ref=eq.46628') ? [{ ref: 46628, user_id: userId, retire_at: null }] : []),
    patch: async (t, f, row) => { patchs.push({ t, f, row }); return [row]; },
    call: async (p, o) => { deletes.push(p); return new Response(null, { status: p.includes('profils_outil') && !suppressionOk ? 409 : 204 }); },
    insert: async () => true, ligneFiche: () => ({}), lienFiche: () => '' };
  const act = async (a, b, c = ctx) => { const r = await actionFichesAdmin(a, b, c); return { status: r.status, ...(await r.json()) }; };
  return { patchs, deletes, act, ctx };
}

test('Supprimer l’annonce : masquée du site, rien d’effacé', async () => {
  const m = monde();
  const r = await m.act('annonce_fiche_admin_masquer', { ref: 46628 });
  assert.equal(r.status, 200); assert.equal(r.masquee, true);
  assert.deepEqual(m.patchs[0].row, { visible: false }); assert.equal(m.deletes.length, 0);
});

test('Supprimer le profil : confirmation exigée, puis fiche, contacts et demandes effacés', async () => {
  const m = monde();
  assert.equal((await m.act('annonce_fiche_admin_supprimer', { ref: 46628 })).status, 400);
  const r = await m.act('annonce_fiche_admin_supprimer', { ref: 46628, confirmation: 'SUPPRIMER' });
  assert.equal(r.supprimee, true);
  assert.ok(m.deletes.some((p) => p.includes('contacts_lamia?ref=eq.46628')));
  assert.ok(m.deletes.some((p) => p.includes('profils_outil?ref=eq.46628')));
});

test('Fiche encore reliée : retirée et marquée effacée ; membre refusé ; fiche inconnue', async () => {
  const m = monde({ suppressionOk: false });
  const r = await m.act('annonce_fiche_admin_supprimer', { ref: 46628, confirmation: 'supprimer' });
  assert.equal(r.supprimee, false); assert.ok(m.patchs.some((p) => p.row.effacement_at));
  assert.equal((await m.act('annonce_fiche_admin_masquer', { ref: 46628 }, { ...m.ctx, user: { id: 'b' } })).status, 403);
  assert.equal((await m.act('annonce_fiche_admin_masquer', { ref: 9999 })).status, 404);
});

test('Relances : si la personne a créé son compte, aucune suppression ni modification', async () => {
  const m = monde({ userId: 'membre-fictif' });
  const r = await m.act('annonce_fiche_admin_supprimer', { ref: 46628, sans_compte: true, confirmation: 'SUPPRIMER' });
  assert.equal(r.status, 409); assert.equal(r.error, 'fiche_avec_compte');
  assert.equal(m.patchs.length, 0); assert.equal(m.deletes.length, 0);
});

test('Relances : suppression ciblée d’une fiche sans compte après confirmation', async () => {
  const m = monde();
  const r = await m.act('annonce_fiche_admin_supprimer', { ref: 46628, sans_compte: true, confirmation: 'SUPPRIMER' });
  assert.equal(r.supprimee, true);
  assert.deepEqual(m.deletes, [
    '/rest/v1/contacts_lamia?ref=eq.46628',
    '/rest/v1/annonce_interets?cible_ref=eq.46628',
    '/rest/v1/profils_outil?ref=eq.46628',
  ]);
});
