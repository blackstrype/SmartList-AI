import { onCall } from 'firebase-functions/v2/https';
import { defineSecret, defineString } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
import { GoogleGenAI } from '@google/genai';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { handleInterpretVoiceCommand, handleCategorizeItem } from './lib/handlers.js';

// The Gemini API key lives in Cloud Secret Manager and is only ever read here,
// on the server. Set it once with: firebase functions:secrets:set GEMINI_API_KEY
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');
const GEMINI_MODEL = defineString('GEMINI_MODEL', { default: 'gemini-3.6-flash' });

const callOptions = {
  secrets: [GEMINI_API_KEY],
  region: 'us-central1',
  maxInstances: 10,
  timeoutSeconds: 30,
  memory: '256MiB',
};

let client;
function getClient() {
  client ??= new GoogleGenAI({ apiKey: GEMINI_API_KEY.value() });
  return client;
}

async function generateJson({ prompt, schema }) {
  const response = await getClient().models.generateContent({
    model: GEMINI_MODEL.value(),
    contents: prompt,
    config: {
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: schema,
    },
  });
  return response.text;
}

initializeApp();

// Writes run with admin rights, so every document carries the caller's uid
// (set in handlers.js from request.auth, never from client data).
async function saveItems(docs) {
  const db = getFirestore();
  const batch = db.batch();
  const refs = docs.map((doc) => {
    const ref = db.collection('items').doc();
    batch.set(ref, doc);
    return ref;
  });
  await batch.commit();
  return refs.map((ref) => ref.id);
}

const deps = { generateJson, saveItems, logger };

// Callable functions reject requests without a valid Firebase Auth ID token
// inside the handlers (request.auth is only set for signed-in users).
export const interpretVoiceCommand = onCall(callOptions, (request) => handleInterpretVoiceCommand(request, deps));

export const categorizeItem = onCall(callOptions, (request) => handleCategorizeItem(request, deps));
