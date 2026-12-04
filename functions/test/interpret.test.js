import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  snapInterval,
  parseModelJson,
  normalizeVoiceResult,
  normalizeCategoryResult,
  buildVoicePrompt,
  MAX_ITEMS_PER_COMMAND,
} from '../lib/interpret.js';

test('snapInterval maps day counts to standard periods', () => {
  assert.equal(snapInterval(0), 0);
  assert.equal(snapInterval(-2), 0);
  assert.equal(snapInterval(undefined), 0);
  assert.equal(snapInterval('abc'), 0);
  assert.equal(snapInterval(1), 3);
  assert.equal(snapInterval(4), 3);
  assert.equal(snapInterval(5), 7);
  assert.equal(snapInterval('7'), 7);
  assert.equal(snapInterval(14), 14);
  assert.equal(snapInterval(28), 30);
  assert.equal(snapInterval(365), 30);
});

test('parseModelJson reads plain, fenced and wrapped JSON', () => {
  assert.deepEqual(parseModelJson('{"items":[]}'), { items: [] });
  assert.deepEqual(parseModelJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseModelJson('Here you go: [{"name":"Milk"}] thanks'), [{ name: 'Milk' }]);
  assert.throws(() => parseModelJson(''), /Empty/);
  assert.throws(() => parseModelJson('no json here'), /not JSON/);
});

test('normalizeVoiceResult keeps the example command intact', () => {
  const out = normalizeVoiceResult({
    items: [{ name: 'whole wheat bread', category: 'Bakery', location: 'Boulangerie', intervalDays: 7 }],
  });
  assert.deepEqual(out, {
    items: [{ name: 'Whole wheat bread', category: 'Bakery', location: 'Boulangerie', intervalDays: 7 }],
  });
});

test('normalizeVoiceResult repairs bad categories, locations and intervals', () => {
  const out = normalizeVoiceResult([
    { name: '  Baguette ', category: 'Bread', location: 'Boulangerie', intervalDays: 1 },
    { name: 'Pâtes', category: 'Pantry', location: 'Epicerie', intervalDays: 60 },
    { name: 'Mystery', category: 'Dairy & Eggs', location: 'Moon', intervalDays: 'weekly' },
  ]);
  assert.deepEqual(out.items, [
    { name: 'Baguette', category: 'Other', location: 'Boulangerie', intervalDays: 3 },
    { name: 'Pâtes', category: 'Pantry', location: 'Épicerie', intervalDays: 30 },
    { name: 'Mystery', category: 'Dairy & Eggs', location: 'Supermarché', intervalDays: 0 },
  ]);
});

test('normalizeVoiceResult drops empty names, duplicates and extra items', () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ name: `Item ${i}`, category: 'Other', location: 'Supermarché', intervalDays: 0 }));
  assert.equal(normalizeVoiceResult({ items: many }).items.length, MAX_ITEMS_PER_COMMAND);

  const out = normalizeVoiceResult({ items: [{ name: '' }, null, { name: 'Eggs' }, { name: 'eggs' }, { name: 42 }] });
  assert.deepEqual(out.items.map((i) => i.name), ['Eggs']);

  assert.deepEqual(normalizeVoiceResult({ nope: true }), { items: [] });
  assert.deepEqual(normalizeVoiceResult(null), { items: [] });
});

test('normalizeCategoryResult falls back to defaults', () => {
  assert.deepEqual(normalizeCategoryResult({ category: 'Produce', location: 'Primeur' }), { category: 'Produce', location: 'Primeur' });
  assert.deepEqual(normalizeCategoryResult({}), { category: 'Other', location: 'Supermarché' });
});

test('buildVoicePrompt quotes the transcript and names the language', () => {
  const prompt = buildVoicePrompt('ajoute du pain "tous les jours"', 'fr-FR');
  assert.match(prompt, /set to French/);
  assert.ok(prompt.includes(JSON.stringify('ajoute du pain "tous les jours"')));
  assert.match(buildVoicePrompt('x', 'de-DE'), /set to English/);
});
