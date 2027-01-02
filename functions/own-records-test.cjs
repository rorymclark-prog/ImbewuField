const assert = require('node:assert/strict');
const { test } = require('node:test');
const { z } = require('zod');
const { MemoryFirestore } = require('./test-memory-firestore.cjs');
const { ConnectorStorage } = require('./lib/functions/src/connector/storage.js');
const { registerOwnRecords } = require('./lib/functions/src/connector/own-records.js');

const uid = 'synthetic-owner', other = 'somebody-else';
const row = fields => ({ profile_id: uid, org_id: null, garden_id: null, created_at: '2026-01-01T00:00:00.000Z', ...fields });
const seedRows = {
  'production_logs/h1': row({ crop: 'Spinach', kg: 4, quantity: 4, unit: 'kg', logged_at: '2026-02-01T06:00:00.000Z', photo_url: null }),
  'production_logs/h2': row({ crop: 'Eggs', kg: null, quantity: 12, unit: 'eggs', logged_at: '2026-02-03T06:00:00.000Z', photo_url: 'https://private.example/photo' }),
  'production_logs/theirs': row({ profile_id: other, crop: 'Secret', kg: 1, logged_at: '2026-02-02T06:00:00.000Z' }),
  'expense_logs/c1': row({ item: 'Twine', amount: 12.5, category: 'other', supplier: 'Village shop', spent_at: '2026-02-01T06:00:00.000Z' }),
  'expense_logs/foreign': row({ item: 'Import', amount: 9, currency: 'EUR', spent_at: '2026-02-01T06:00:00.000Z' }),
  'sales_logs/s1': row({ crop: 'Spinach', kg: 2, quantity: 2, unit: 'kg', amount: 40, buyer: 'Neighbour', sold_at: '2026-02-01T10:00:00.000Z' }),
  'sales_logs/inv': row({ crop: 'Spinach', kg: 2, amount: 80, buyer: 'Shop', sold_at: '2026-02-02T10:00:00.000Z', invoice_id: 'i1', invoice_line: 0 }),
};

async function fixture() {
  const store = new ConnectorStorage(new MemoryFirestore());
  const grant = { uid, clientId: 'synthetic', orgId: null, scopes: ['field:read', 'field:ledger'], siteIds: [],
    createdAt: Date.now() - 1000, expiresAt: Date.now() + 3_600_000, revoked: false };
  const context = { grantId: 'grant', profile: { role: 'farmer', org_id: null }, grant, operator: false };
  await store.db.doc(`profiles/${uid}`).set(context.profile);
  await store.put('grants', 'grant', grant);
  for (const [path, value] of Object.entries(seedRows)) await store.db.doc(path).set(value);
  const tools = new Map();
  registerOwnRecords((key, _d, scope, shape, write, run) => tools.set(key, { scope, write, schema: z.strictObject(shape), run }), store);
  const call = async (name, args, current = context) => tools.get(name).run(tools.get(name).schema.parse(args), current);
  const save = async (name, args) => {
    const preview = await call(name, args);
    assert.equal(preview.status, 'preview');
    const approved = { ...args, apply: true, previewId: preview.previewId };
    return { preview, approved, receipt: await call(name, approved) };
  };
  const find = async (kind, recordId) => (await call('list_my_records', { kind, limit: 50 })).records.find(r => r.recordId === recordId);
  const target = async (kind, recordId, retryKey = 'retry-key-one') => ({ kind, recordId, expectedRevision: (await find(kind, recordId)).revision, retryKey });
  const book = () => structuredClone(Object.fromEntries([...store.db.documents].filter(([key]) => /^(production|sales|expense)_logs/.test(key))));
  const read = async path => (await store.db.doc(path).get()).data();
  return { store, grant, context, tools, call, save, find, target, book, read };
}

test('a farmer sees only their own single records, newest first and a page at a time', async () => {
  const f = await fixture();
  assert.deepEqual([...f.tools].map(([name, t]) => [name, t.scope, t.write]),
    [['list_my_records', 'field:ledger', false], ['update_record', 'field:ledger', true], ['delete_record', 'field:ledger', true], ['record_sale', 'field:ledger', true]]);
  const all = await f.call('list_my_records', { kind: 'harvest' });
  assert.deepEqual(all.records.map(r => r.recordId), ['h2', 'h1']);
  assert.doesNotMatch(JSON.stringify(all), /Secret|private\.example|synthetic-owner/);
  assert.deepEqual([all.records[0].hasPhoto, all.records[0].unit, all.records[0].quantity], [true, 'eggs', 12]);
  const first = await f.call('list_my_records', { kind: 'harvest', limit: 1 });
  await f.store.db.doc('production_logs/h3').set(row({ crop: 'New', kg: 1, logged_at: '2026-02-09T06:00:00.000Z' }));
  const second = await f.call('list_my_records', { kind: 'harvest', limit: 1, cursor: first.nextCursor });
  assert.deepEqual(second.records.map(r => r.recordId), ['h1'], 'a new record does not repeat or skip a neighbour');
  assert.equal(second.nextCursor, null);
  const ranged = await f.call('list_my_records', { kind: 'harvest', from: '2026-02-02T00:00:00Z', through: '2026-02-04T00:00:00Z' });
  assert.deepEqual(ranged.records.map(r => r.recordId), ['h2']);
  const sales = await f.call('list_my_records', { kind: 'sale' });
  assert.deepEqual(sales.records.map(r => [r.recordId, r.canChange]), [['inv', false], ['s1', true]]);
  await assert.rejects(f.call('list_my_records', { kind: 'sale', cursor: 'nonsense' }), { status: 400 });
});

test('a correction changes only what was asked and keeps the record’s owner', async () => {
  const f = await fixture();
  const args = { ...await f.target('cost', 'c1'), changes: { amountCents: 1999, supplier: null } };
  const before = f.book();
  const { preview, approved, receipt } = await f.save('update_record', args);
  assert.deepEqual([preview.before.amountCents, preview.after.amountCents, preview.after.supplier], [1250, 1999, null]);
  assert.deepEqual(f.book(), { ...before, 'expense_logs/c1': { ...before['expense_logs/c1'], amount: 19.99, supplier: null } });
  assert.equal((await f.find('cost', 'c1')).revision, receipt.revision);
  const after = f.book();
  assert.deepEqual(await f.call('update_record', approved), receipt);
  assert.deepEqual(f.book(), after, 'a retry changes nothing more');
  await assert.rejects(f.call('update_record', { ...approved, changes: { amountCents: 1 } }), { status: 409 });
});

test('a correction is refused when it is stale, unclear or would invent a figure', async () => {
  const f = await fixture();
  const harvest = await f.target('harvest', 'h1');
  const before = f.book();
  for (const [changes, status] of [
    [{}, 400], [{ amountCents: 100 }, 400], [{ unit: 'crates' }, 400], [{ quantity: 1.5, unit: 'eggs' }, 400],
    [{ date: new Date(Date.now() + 86_400_000).toISOString() }, 400], [{ crop: 'Spinach' }, 400],
  ]) await assert.rejects(f.call('update_record', { ...harvest, changes }), { status }, JSON.stringify(changes));
  await assert.rejects(f.call('update_record', { ...harvest, changes: { profile_id: other } }), z.ZodError);
  const args = { ...harvest, changes: { quantity: 5 } };
  const { previewId } = await f.call('update_record', args);
  await assert.rejects(f.call('update_record', { ...args, apply: true }), { status: 409 });
  await assert.rejects(f.call('update_record', { ...args, apply: true, previewId, changes: { quantity: 50 } }), { status: 409 });
  assert.deepEqual(f.book(), before);
  await f.store.db.doc('production_logs/h1').update({ quantity: 6, kg: 6 });
  await assert.rejects(f.call('update_record', { ...args, apply: true, previewId }), { status: 409 }, 'the phone changed it first');
  assert.equal((await f.read('production_logs/h1')).quantity, 6);
});

test('invoice sales, other currencies and harvests linked to a crop cycle are protected', async () => {
  const f = await fixture();
  const invoice = await f.target('sale', 'inv');
  await assert.rejects(f.call('update_record', { ...invoice, changes: { amountCents: 1 } }), { status: 409 });
  await assert.rejects(f.call('delete_record', invoice), { status: 409 });
  await assert.rejects(f.call('update_record', { ...await f.target('cost', 'foreign'), changes: { amountCents: 1 } }), { status: 409 });
  await f.store.map(uid, 'cycle-harvest-link-h1').set({ recordId: 'h1' });
  const linked = await f.target('harvest', 'h1');
  await assert.rejects(f.call('delete_record', linked), { status: 409 });
  await assert.rejects(f.call('update_record', { ...linked, changes: { crop: 'Kale' } }), { status: 409 });
  assert.match((await f.call('update_record', { ...linked, changes: { quantity: 5 } })).warnings[0], /crop cycle/);
});

test('deleting one record needs approval of that record, keeps no copy and leaves a marker', async () => {
  const f = await fixture();
  const args = await f.target('sale', 's1');
  const before = f.book();
  const preview = await f.call('delete_record', args);
  assert.deepEqual([preview.saved, preview.permanent, preview.record.buyer], [false, true, 'Neighbour']);
  await assert.rejects(f.call('delete_record', { ...args, apply: true }), { status: 409 });
  await assert.rejects(f.call('delete_record', { ...await f.target('cost', 'c1'), apply: true, previewId: preview.previewId }), { status: 409 });
  assert.deepEqual(f.book(), before);
  const approved = { ...args, apply: true, previewId: preview.previewId };
  const receipt = await f.call('delete_record', approved);
  const { 'sales_logs/s1': _gone, ...rest } = before;
  assert.deepEqual(f.book(), rest);
  assert.equal((await f.read('record_deletions/sales_logs_s1')).uid, uid);
  assert.deepEqual(await f.call('delete_record', approved), receipt, 'a lost answer can be asked for again');
  const kept = JSON.stringify([...f.store.db.documents].filter(([key]) => /receipts|audit|deletions/.test(key)));
  assert.doesNotMatch(kept, /Neighbour|Spinach/);
  await assert.rejects(f.call('delete_record', { ...args, retryKey: 'another-key' }), { status: 404 });
});

test('a record changed after the preview is not deleted', async () => {
  const f = await fixture();
  const args = await f.target('cost', 'c1');
  const { previewId } = await f.call('delete_record', args);
  await f.store.db.doc('expense_logs/c1').update({ amount: 99 });
  await assert.rejects(f.call('delete_record', { ...args, apply: true, previewId }), { status: 409 });
  assert.equal((await f.read('expense_logs/c1')).amount, 99);
});

test('a sale is recorded once, without an invoice, and a likely double is pointed out', async () => {
  const f = await fixture();
  const sale = { crop: 'Kale', quantity: 3, unit: 'bunches', amountCents: 4500, soldAt: '2026-02-05T12:00:00+02:00', retryKey: 'sale-key-one' };
  const { preview, approved, receipt } = await f.save('record_sale', sale);
  assert.deepEqual(preview.warnings, []);
  const saved = await f.read('sales_logs/' + receipt.recordId);
  assert.deepEqual([saved.profile_id, saved.kg, saved.quantity, saved.unit, saved.amount, saved.buyer, saved.sold_at, saved.invoice_id],
    [uid, null, 3, 'bunches', 45, null, '2026-02-05T10:00:00.000Z', undefined]);
  const after = f.book();
  assert.deepEqual(await f.call('record_sale', approved), receipt);
  assert.deepEqual(f.book(), after);
  assert.equal((await f.call('record_sale', { ...sale, retryKey: 'sale-key-two' })).warnings.length, 1);
  await assert.rejects(f.call('record_sale', { ...sale, soldAt: new Date(Date.now() + 86_400_000).toISOString() }), { status: 400 });
  // Once deleted, the same approval cannot bring the sale back after its receipt is gone.
  await f.save('delete_record', await f.target('sale', receipt.recordId, 'delete-the-sale'));
  for (const key of [...f.store.db.documents.keys()]) if (key.startsWith('assistant_receipts/')) f.store.db.documents.delete(key);
  await assert.rejects(f.call('record_sale', approved), { status: 409 });
});

test('another person’s record looks exactly like one that does not exist', async () => {
  const f = await fixture();
  const ask = recordId => f.call('delete_record', { kind: 'harvest', recordId, expectedRevision: '0'.repeat(64), retryKey: 'guessing-ids' })
    .then(() => assert.fail('must be refused'), error => [error.status, error.message]);
  assert.deepEqual(await ask('theirs'), await ask('never-existed'));
  for (const recordId of ['../profiles/x', 'a/b', '..', '__all__', ''])
    await assert.rejects(f.call('delete_record', { kind: 'harvest', recordId, expectedRevision: '0'.repeat(64), retryKey: 'guessing-ids' }), z.ZodError);
});

test('a revoked, narrowed or different connection cannot finish an approved deletion', async () => {
  const f = await fixture();
  const args = await f.target('cost', 'c1');
  const { previewId } = await f.call('delete_record', args);
  const before = f.book();
  await f.store.put('grants', 'second', f.grant);
  await assert.rejects(f.call('delete_record', { ...args, apply: true, previewId }, { ...f.context, grantId: 'second' }), { status: 409 });
  for (const fields of [{ revoked: true }, { expiresAt: 1 }, { scopes: ['field:read', 'field:records', 'field:costs'] }, { orgId: 'elsewhere' }]) {
    await f.store.put('grants', 'grant', { ...f.grant, ...fields });
    await assert.rejects(f.call('delete_record', { ...args, apply: true, previewId }), e => e.status === 401 || e.status === 403, JSON.stringify(fields));
  }
  assert.deepEqual(f.book(), before);
});
