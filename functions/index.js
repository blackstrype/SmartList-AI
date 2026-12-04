import { onCall } from 'firebase-functions/v2/https';
import { defineSecret, defineString } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
import { GoogleGenAI } from '@google/genai';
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

const deps = { generateJson, logger };

// Callable functions reject requests without a valid Firebase Auth ID token
// inside the handlers (request.auth is only set for signed-in users).
export const interpretVoiceCommand = onCall(callOptions, (request) => handleInterpretVoiceCommand(request, deps));

export const categorizeItem = onCall(callOptions, (request) => handleCategorizeItem(request, deps));
