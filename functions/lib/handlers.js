import { HttpsError } from 'firebase-functions/v2/https';
import {
  LANGUAGES,
  MAX_ITEM_NAME_LENGTH,
  MAX_TRANSCRIPT_LENGTH,
  VOICE_RESPONSE_SCHEMA,
  CATEGORY_RESPONSE_SCHEMA,
  buildVoicePrompt,
  buildCategoryPrompt,
  parseModelJson,
  normalizeVoiceResult,
  normalizeCategoryResult,
} from './interpret.js';
import { buildNewItem } from './items.js';

// Dependencies are injected so tests can replace Gemini and Firestore:
//   generateJson({ prompt, schema }) -> model text
//   saveItems(docs) -> array of new document ids, in order

function requireUser(request) {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Sign in to use voice commands.');
  }
  return request.auth.uid;
}

function requireText(value, field, maxLength) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new HttpsError('invalid-argument', `"${field}" must be a non-empty string.`);
  }
  const text = value.trim();
  if (text.length > maxLength) {
    throw new HttpsError('invalid-argument', `"${field}" must be at most ${maxLength} characters.`);
  }
  return text;
}

async function callModel(generateJson, prompt, schema, logger) {
  let text;
  try {
    text = await generateJson({ prompt, schema });
  } catch (err) {
    logger?.error?.('Gemini request failed', err);
    throw new HttpsError('unavailable', 'The AI service is unavailable. Try again shortly.');
  }
  try {
    return parseModelJson(text);
  } catch (err) {
    logger?.error?.('Gemini returned invalid JSON', { text, err: String(err) });
    throw new HttpsError('internal', 'The AI service returned an unreadable answer.');
  }
}

// The client may pass its own clock (the app has a time-travel testing mode).
// Only accept something that looks like a real epoch-ms timestamp.
function pickNow(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 1e12 && n < 1e14 ? Math.round(n) : Date.now();
}

export async function handleInterpretVoiceCommand(request, { generateJson, saveItems, logger }) {
  const uid = requireUser(request);
  const transcript = requireText(request.data?.transcript, 'transcript', MAX_TRANSCRIPT_LENGTH);
  const lang = Object.hasOwn(LANGUAGES, request.data?.lang) ? request.data.lang : 'en-US';

  const parsed = await callModel(generateJson, buildVoicePrompt(transcript, lang), VOICE_RESPONSE_SCHEMA, logger);
  const { items } = normalizeVoiceResult(parsed);

  // Add the items to the signed-in user's list, using the same document shape
  // as the MCP server's add_grocery_item tool.
  const now = pickNow(request.data?.now);
  const docs = items.map((item) => buildNewItem({ ...item, userId: uid, now, source: 'voice' }));
  let ids = [];
  if (docs.length > 0) {
    try {
      ids = await saveItems(docs);
    } catch (err) {
      logger?.error?.('Saving voice items failed', err);
      throw new HttpsError('internal', 'Could not save the items to your list.');
    }
  }

  logger?.info?.('Interpreted voice command', { uid, lang, itemCount: docs.length, items: docs.map((d) => d.name) });
  return {
    items: docs.map((doc, i) => ({
      id: ids[i],
      name: doc.name,
      category: doc.category,
      location: doc.location,
      intervalDays: doc.intervalDays,
    })),
  };
}

export async function handleCategorizeItem(request, { generateJson, logger }) {
  requireUser(request);
  const name = requireText(request.data?.name, 'name', MAX_ITEM_NAME_LENGTH);
  const parsed = await callModel(generateJson, buildCategoryPrompt(name), CATEGORY_RESPONSE_SCHEMA, logger);
  return normalizeCategoryResult(parsed);
}
