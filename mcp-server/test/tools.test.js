import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTools, isDueForRestock, cleanReminder, DAY_MS } from '../lib/tools.js';
import { fakeDb, fakeSession, parse } from './helpers.js';

const NOW = Date.parse('2026-12-04T12:00:00Z');
const make = (items, functions) => {
  const db = fakeDb(items);
  return { db, tools: createTools({ db, functions, session: fakeSession('user-1'), now: () => NOW }) };
};
const item = (over) => ({ userId: 'user-1', checked: false, category: 'Produce', location: 'Primeur', intervalDays: 0, frequencyCount: 1, lastAdded: NOW, createdAt: NOW, ...over });

test('adds a new item with all gathered details, owned by the signed-in user', async () => {
  const { db, tools } = make([]);
  const out = parse(await tools.addItem({
    name: ' Oranges ', category: 'Produce', location: 'Primeur', intervalDays: 6, quantity: '1 kg', store: 'Day-by-Day',
    reminder: { at: '2026-12-06T09:00', near: 'Day-by-Day' },
  }));
  assert.equal(out.added, true);
  const saved = db.store.get(out.item.id);
  assert.equal(saved.userId, 'user-1');
  assert.equal(saved.name, 'Oranges');
  assert.equal(saved.intervalDays, 7);
  assert.equal(saved.quantity, '1 kg');
  assert.equal(saved.store, 'Day-by-Day');
  assert.deepEqual(saved.reminder, { at: '2026-12-06T09:00', near: 'Day-by-Day' });
  assert.equal(saved.checked, false);
});

test('does not duplicate an item that is already on the list', async () => {
  const { db, tools } = make([item({ id: 'a', name: 'Oranges' })]);
  const out = parse(await tools.addItem({ name: 'oranges' }));
  assert.equal(out.added, false);
  assert.equal(db.store.size, 1);
});

test('re-adding a bought item puts it back on the list with new details', async () => {
  const { db, tools } = make([item({ id: 'a', name: 'Oranges', checked: true, lastAdded: NOW - 3 * DAY_MS })]);
  const out = parse(await tools.addItem({ name: 'Oranges', quantity: '2 kg' }));
  assert.equal(out.reactivated, true);
  assert.equal(db.store.get('a').checked, false);
  assert.equal(db.store.get('a').quantity, '2 kg');
  assert.equal(db.store.get('a').lastAdded, NOW);
});

test('lookup finds past purchases by partial name, only for this user', async () => {
  const { tools } = make([
    item({ id: 'a', name: 'Blood oranges', checked: true, intervalDays: 7, store: 'Day-by-Day' }),
    item({ id: 'b', name: 'Oranges', userId: 'someone-else' }),
  ]);
  const out = parse(await tools.lookupItem({ name: 'orange' }));
  assert.equal(out.matches.length, 1);
  assert.equal(out.matches[0].store, 'Day-by-Day');
  assert.equal(out.matches[0].status, 'bought');
});

test('suggest_item_details uses the categorizeItem Cloud Function', async () => {
  const calls = [];
  const functions = { call: async (name, data) => { calls.push([name, data]); return { category: 'Produce', location: 'Primeur' }; } };
  const { tools } = make([], functions);
  const out = parse(await tools.suggestDetails({ name: 'Oranges' }));
  assert.deepEqual(calls, [['categorizeItem', { name: 'Oranges' }]]);
  assert.equal(out.suggestedLocation, 'Primeur');
});

test('marking bought counts a purchase and restarts the recurrence clock', async () => {
  const { db, tools } = make([item({ id: 'a', name: 'Milk', frequencyCount: 3, lastAdded: 0, autoAdded: true })]);
  await tools.toggleItem({ id: 'a', checked: true });
  assert.deepEqual(
    { checked: db.store.get('a').checked, frequencyCount: db.store.get('a').frequencyCount, lastAdded: db.store.get('a').lastAdded, autoAdded: db.store.get('a').autoAdded },
    { checked: true, frequencyCount: 4, lastAdded: NOW, autoAdded: false },
  );
});

test('editing or deleting another user\'s item is refused', async () => {
  const { tools } = make([item({ id: 'x', name: 'Theirs', userId: 'someone-else' })]);
  await assert.rejects(tools.editItem({ id: 'x', quantity: '2' }), /does not belong/);
  await assert.rejects(tools.deleteItem({ id: 'x' }), /does not belong/);
});

test('edit can remove a reminder and snaps intervals', async () => {
  const { db, tools } = make([item({ id: 'a', name: 'Milk', reminder: { near: 'Shop' } })]);
  await tools.editItem({ id: 'a', reminder: null, intervalDays: 13 });
  assert.equal(db.store.get('a').reminder, null);
  assert.equal(db.store.get('a').intervalDays, 14);
  await assert.rejects(tools.editItem({ id: 'a' }), /No changes/);
});

test('restock puts due recurring items back and leaves the rest', async () => {
  const { db, tools } = make([
    item({ id: 'due', name: 'Bread', checked: true, intervalDays: 7, lastAdded: NOW - 8 * DAY_MS, frequencyCount: 2 }),
    item({ id: 'early', name: 'Milk', checked: true, intervalDays: 7, lastAdded: NOW - 2 * DAY_MS }),
    item({ id: 'once', name: 'Candles', checked: true, intervalDays: 0, lastAdded: 0 }),
  ]);
  assert.deepEqual(parse(await tools.restockDue()).restocked, ['Bread']);
  assert.equal(db.store.get('due').checked, false);
  assert.equal(db.store.get('due').autoAdded, true);
  assert.equal(db.store.get('due').frequencyCount, 3);
  assert.equal(db.store.get('early').checked, true);
});

test('clearing bought items keeps recurring ones', async () => {
  const { db, tools } = make([
    item({ id: 'once', name: 'Candles', checked: true }),
    item({ id: 'weekly', name: 'Bread', checked: true, intervalDays: 7 }),
    item({ id: 'todo', name: 'Eggs' }),
  ]);
  await tools.clearChecked();
  assert.deepEqual([...db.store.keys()].sort(), ['todo', 'weekly']);
});

test('get_grocery_list splits to-buy and bought, with restock dates', async () => {
  const { tools } = make([
    item({ id: 'a', name: 'Eggs', createdAt: 2 }),
    item({ id: 'b', name: 'Bread', checked: true, intervalDays: 7, lastAdded: NOW - 8 * DAY_MS, createdAt: 1 }),
  ]);
  const out = parse(await tools.getList({}));
  assert.deepEqual(out.toBuy.map((i) => i.name), ['Eggs']);
  assert.equal(out.bought[0].dueForRestock, true);
  assert.equal(out.bought[0].nextRestock, '2026-12-03');
  assert.equal(out.dueForRestockCount, 1);
  assert.equal(parse(await tools.getList({ includeBought: false })).bought, undefined);
});

test('reminder validation', () => {
  assert.throws(() => cleanReminder({ at: 'next tuesday-ish' }), /not a valid date/);
  assert.equal(cleanReminder({}), null);
  assert.equal(isDueForRestock({ intervalDays: 0, checked: true, lastAdded: 0 }, NOW), false);
});
