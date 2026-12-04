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

// `generateJson({ prompt, schema })` is injected so tests can replace Gemini.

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

export async function handleInterpretVoiceCommand(request, { generateJson, logger }) {
  const uid = requireUser(request);
  const transcript = requireText(request.data?.transcript, 'transcript', MAX_TRANSCRIPT_LENGTH);
  const lang = Object.hasOwn(LANGUAGES, request.data?.lang) ? request.data.lang : 'en-US';

  const parsed = await callModel(generateJson, buildVoicePrompt(transcript, lang), VOICE_RESPONSE_SCHEMA, logger);
  const result = normalizeVoiceResult(parsed);
  logger?.info?.('Interpreted voice command', { uid, lang, itemCount: result.items.length });
  return result;
}

export async function handleCategorizeItem(request, { generateJson, logger }) {
  requireUser(request);
  const name = requireText(request.data?.name, 'name', MAX_ITEM_NAME_LENGTH);
  const parsed = await callModel(generateJson, buildCategoryPrompt(name), CATEGORY_RESPONSE_SCHEMA, logger);
  return normalizeCategoryResult(parsed);
}
