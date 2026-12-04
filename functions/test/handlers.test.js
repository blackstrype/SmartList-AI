import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleInterpretVoiceCommand, handleCategorizeItem } from '../lib/handlers.js';
import { VOICE_RESPONSE_SCHEMA, CATEGORY_RESPONSE_SCHEMA } from '../lib/interpret.js';

const signedIn = { uid: 'user-1' };
const quietLogger = { info() {}, error() {} };

function fakeModel(reply) {
  const calls = [];
  const generateJson = async (args) => {
    calls.push(args);
    if (reply instanceof Error) throw reply;
    return typeof reply === 'string' ? reply : JSON.stringify(reply);
  };
  return { generateJson, calls, logger: quietLogger };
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

test('interpretVoiceCommand returns structured items from Gemini', async () => {
  const model = fakeModel({
    items: [{ name: 'Whole Wheat Bread', category: 'Bakery', location: 'Boulangerie', intervalDays: 7 }],
  });
  const result = await handleInterpretVoiceCommand(
    { auth: signedIn, data: { transcript: 'add whole wheat bread every 7 days', lang: 'en-US' } },
    model,
  );
  assert.deepEqual(result, {
    items: [{ name: 'Whole Wheat Bread', category: 'Bakery', location: 'Boulangerie', intervalDays: 7 }],
  });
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

test('categorizeItem requires sign-in and returns a category and location', async () => {
  const anon = fakeModel({ category: 'Produce', location: 'Primeur' });
  await rejectsWithCode(handleCategorizeItem({ data: { name: 'Dragonfruit' } }, anon), 'unauthenticated');

  const model = fakeModel({ category: 'Produce', location: 'Primeur' });
  const result = await handleCategorizeItem({ auth: signedIn, data: { name: 'Dragonfruit' } }, model);
  assert.deepEqual(result, { category: 'Produce', location: 'Primeur' });
  assert.equal(model.calls[0].schema, CATEGORY_RESPONSE_SCHEMA);
});
