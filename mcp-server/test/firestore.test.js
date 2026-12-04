import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toFirestoreFields, fromFirestoreFields, createFirestoreClient, createFunctionsClient } from '../lib/firestore.js';
import { fakeFetch, fakeSession } from './helpers.js';

test('values round-trip through Firestore typed JSON', () => {
  const item = { name: 'Oranges', checked: false, intervalDays: 7, price: 2.5, reminder: { near: 'Day-by-Day' }, tags: ['a'], gone: null };
  const fields = toFirestoreFields({ ...item, skipped: undefined });
  assert.deepEqual(fields.intervalDays, { integerValue: '7' });
  assert.deepEqual(fields.price, { doubleValue: 2.5 });
  assert.equal('skipped' in fields, false);
  assert.deepEqual(fromFirestoreFields(fields), item);
});

test('listItems only asks for the signed-in user\'s items, with their ID token', async () => {
  const fetchImpl = fakeFetch(() => ({
    body: [
      { document: { name: 'projects/p/databases/(default)/documents/items/abc', fields: { name: { stringValue: 'Milk' }, userId: { stringValue: 'user-1' } } } },
      { readTime: 'x' },
    ],
  }));
  const db = createFirestoreClient({ projectId: 'p', session: fakeSession(), fetchImpl });
  const items = await db.listItems('user-1');
  assert.deepEqual(items, [{ id: 'abc', name: 'Milk', userId: 'user-1' }]);
  const call = fetchImpl.calls[0];
  assert.match(call.url, /projects\/p\/databases\/\(default\)\/documents:runQuery$/);
  assert.equal(call.headers.Authorization, 'Bearer id-token');
  assert.deepEqual(JSON.parse(call.body).structuredQuery.where.fieldFilter.value, { stringValue: 'user-1' });
});

test('updateItem sends an update mask and requires the document to exist', async () => {
  const fetchImpl = fakeFetch(() => ({ body: {} }));
  const db = createFirestoreClient({ projectId: 'p', session: fakeSession(), fetchImpl });
  await db.updateItem('abc', { checked: true, quantity: '1 kg' });
  const url = new URL(fetchImpl.calls[0].url);
  assert.equal(fetchImpl.calls[0].method, 'PATCH');
  assert.deepEqual(url.searchParams.getAll('updateMask.fieldPaths'), ['checked', 'quantity']);
  assert.equal(url.searchParams.get('currentDocument.exists'), 'true');
});

test('a rules refusal becomes a readable error', async () => {
  const fetchImpl = fakeFetch(() => ({ status: 403, body: { error: { status: 'PERMISSION_DENIED', message: 'Missing or insufficient permissions.' } } }));
  const db = createFirestoreClient({ projectId: 'p', session: fakeSession(), fetchImpl });
  await assert.rejects(db.deleteItem('abc'), /permission denied/);
});

test('callable functions are called with the ID token and unwrap result', async () => {
  const fetchImpl = fakeFetch(() => ({ body: { result: { category: 'Produce', location: 'Primeur' } } }));
  const fns = createFunctionsClient({ projectId: 'p', region: 'us-central1', session: fakeSession(), fetchImpl });
  assert.deepEqual(await fns.call('categorizeItem', { name: 'Oranges' }), { category: 'Produce', location: 'Primeur' });
  assert.equal(fetchImpl.calls[0].url, 'https://us-central1-p.cloudfunctions.net/categorizeItem');
  assert.deepEqual(JSON.parse(fetchImpl.calls[0].body), { data: { name: 'Oranges' } });
  assert.equal(fetchImpl.calls[0].headers.Authorization, 'Bearer id-token');
});
