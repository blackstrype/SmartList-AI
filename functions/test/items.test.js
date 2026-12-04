import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildNewItem, resolveCategory } from '../lib/items.js';

test('resolveCategory keeps valid values and never guesses from the name', () => {
  assert.deepEqual(resolveCategory('Bakery', 'Boulangerie'), { category: 'Bakery', location: 'Boulangerie' });
  assert.deepEqual(resolveCategory('Pantry', undefined), { category: 'Pantry', location: 'Supermarché' });
  assert.deepEqual(resolveCategory(undefined, undefined), { category: 'Other', location: 'Supermarché' });
  assert.deepEqual(resolveCategory('Snacks', 'Mars'), { category: 'Other', location: 'Supermarché' });
});

test('buildNewItem builds an MCP-style document', () => {
  const doc = buildNewItem({ name: '  Coffee beans ', intervalDays: 12, category: 'Pantry', location: 'Epicerie', now: 1000 });
  assert.deepEqual(doc, {
    name: 'Coffee beans',
    checked: false,
    category: 'Pantry',
    location: 'Épicerie',
    frequencyCount: 1,
    intervalDays: 14,
    lastAdded: 1000,
    autoAdded: false,
    createdAt: 1000,
  });
});

test('buildNewItem marks voice items and sets the owner', () => {
  const doc = buildNewItem({ name: 'Eggs', userId: 'u1', now: 5, source: 'voice' });
  assert.equal(doc.userId, 'u1');
  assert.equal(doc.autoAdded, true);
  assert.equal(doc.frequencyCount, 2);
});

test('buildNewItem rejects an empty name', () => {
  assert.throws(() => buildNewItem({ name: '   ' }), /required/);
});
