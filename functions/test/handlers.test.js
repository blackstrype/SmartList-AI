import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleInterpretVoiceCommand, handleCategorizeItem } from '../lib/handlers.js';
import { VOICE_RESPONSE_SCHEMA, CATEGORY_RESPONSE_SCHEMA } from '../lib/interpret.js';

const signedIn = { uid: 'user-1' };
const quietLogger = { info() {}, error() {} };

function fakeModel(reply, { saveError } = {}) {
  const calls = [];
  const saved = [];
  const generateJson = async (args) => {
    calls.push(args);
    if (reply instanceof Error) throw reply;
    return typeof reply === 'string' ? reply : JSON.stringify(reply);
  };
  const saveItems = async (docs) => {
    if (saveError) throw saveError;
    saved.push(...docs);
    return docs.map((_, i) => `doc-${saved.length - docs.length + i}`);
  };
  return { generateJson, saveItems, calls, saved, logger: quietLogger };
}

async function rejectsWithCode(promise, code) {
  await assert.rejects(promise, (err) => {
    assert.equal(err.code, code);
    return true;
  });
}

test('interpretVoiceCommand rejects callers who are not signed in', async () => {
  const model = fakeModel({ items: [] });
  await rejectsWithCode(handleInterpretVoiceCommand({ data: { transcript: 'add milk' } }, model), 'unauthenticated');
  assert.equal(model.calls.length, 0, 'Gemini must not be called for anonymous requests');
});

test('interpretVoiceCommand validates the transcript', async () => {
  const model = fakeModel({ items: [] });
  await rejectsWithCode(handleInterpretVoiceCommand({ auth: signedIn, data: {} }, model), 'invalid-argument');
  await rejectsWithCode(handleInterpretVoiceCommand({ auth: signedIn, data: { transcript: '   ' } }, model), 'invalid-argument');
  await rejectsWithCode(
    handleInterpretVoiceCommand({ auth: signedIn, data: { transcript: 'a'.repeat(501) } }, model),
    'invalid-argument',
  );
  assert.equal(model.calls.length, 0);
});

test('interpretVoiceCommand adds the parsed items to the caller\'s list', async () => {
  const model = fakeModel({
    items: [{ name: 'Whole Wheat Bread', category: 'Bakery', location: 'Boulangerie', intervalDays: 7 }],
  });
  const now = 1_780_000_000_000;
  const result = await handleInterpretVoiceCommand(
    { auth: signedIn, data: { transcript: 'add whole wheat bread every 7 days', lang: 'en-US', now } },
    model,
  );
  assert.deepEqual(result, {
    items: [{ id: 'doc-0', name: 'Whole Wheat Bread', category: 'Bakery', location: 'Boulangerie', intervalDays: 7 }],
  });
  assert.deepEqual(model.saved, [{
    name: 'Whole Wheat Bread',
    checked: false,
    category: 'Bakery',
    location: 'Boulangerie',
    frequencyCount: 2,
    intervalDays: 7,
    lastAdded: now,
    autoAdded: true,
    createdAt: now,
    userId: 'user-1',
  }]);
  assert.equal(model.calls.length, 1);
  assert.equal(model.calls[0].schema, VOICE_RESPONSE_SCHEMA);
  assert.match(model.calls[0].prompt, /add whole wheat bread every 7 days/);
});

test('interpretVoiceCommand ignores unknown languages', async () => {
  const model = fakeModel({ items: [] });
  await handleInterpretVoiceCommand({ auth: signedIn, data: { transcript: 'add milk', lang: 'xx' } }, model);
  assert.match(model.calls[0].prompt, /set to English/);
});

test('interpretVoiceCommand maps model failures to callable errors', async () => {
  await rejectsWithCode(
    handleInterpretVoiceCommand({ auth: signedIn, data: { transcript: 'add milk' } }, fakeModel(new Error('quota'))),
    'unavailable',
  );
  await rejectsWithCode(
    handleInterpretVoiceCommand({ auth: signedIn, data: { transcript: 'add milk' } }, fakeModel('not json')),
    'internal',
  );
});

test('interpretVoiceCommand saves nothing when Gemini finds no items', async () => {
  const model = fakeModel({ items: [] });
  const result = await handleInterpretVoiceCommand({ auth: signedIn, data: { transcript: 'what time is it' } }, model);
  assert.deepEqual(result, { items: [] });
  assert.equal(model.saved.length, 0);
});

test('interpretVoiceCommand uses the server clock for a bogus client time', async () => {
  const model = fakeModel({ items: [{ name: 'Milk', category: 'Dairy & Eggs', location: 'Supermarché', intervalDays: 0 }] });
  const before = Date.now();
  await handleInterpretVoiceCommand({ auth: signedIn, data: { transcript: 'add milk', now: 'soon' } }, model);
  assert.ok(model.saved[0].createdAt >= before && model.saved[0].createdAt <= Date.now());
});

test('interpretVoiceCommand reports a Firestore failure', async () => {
  const model = fakeModel(
    { items: [{ name: 'Milk', category: 'Dairy & Eggs', location: 'Supermarché', intervalDays: 0 }] },
    { saveError: new Error('PERMISSION_DENIED') },
  );
  await rejectsWithCode(handleInterpretVoiceCommand({ auth: signedIn, data: { transcript: 'add milk' } }, model), 'internal');
});

test('categorizeItem requires sign-in and returns a category and location', async () => {
  const anon = fakeModel({ category: 'Produce', location: 'Primeur' });
  await rejectsWithCode(handleCategorizeItem({ data: { name: 'Dragonfruit' } }, anon), 'unauthenticated');

  const model = fakeModel({ category: 'Produce', location: 'Primeur' });
  const result = await handleCategorizeItem({ auth: signedIn, data: { name: 'Dragonfruit' } }, model);
  assert.deepEqual(result, { category: 'Produce', location: 'Primeur' });
  assert.equal(model.calls[0].schema, CATEGORY_RESPONSE_SCHEMA);
});
