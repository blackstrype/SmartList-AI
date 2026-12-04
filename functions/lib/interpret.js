// Pure helpers for turning a voice transcript into structured grocery items.
// Kept free of Firebase and network code so they can be unit tested directly.

export const CATEGORIES = [
  'Produce',
  'Dairy & Eggs',
  'Bakery',
  'Meat & Seafood',
  'Pantry',
  'Household',
  'Other',
];

export const LOCATIONS = ['Primeur', 'Boulangerie', 'Boucherie', 'Épicerie', 'Supermarché'];

export const STANDARD_INTERVALS = [0, 3, 7, 14, 30];

export const LANGUAGES = { 'en-US': 'English', 'fr-FR': 'French' };

export const MAX_TRANSCRIPT_LENGTH = 500;
export const MAX_ITEM_NAME_LENGTH = 80;
export const MAX_ITEMS_PER_COMMAND = 10;

const DEFAULT_CATEGORY = 'Other';
const DEFAULT_LOCATION = 'Supermarché';

// Snap any day count to the nearest standard recurrence period the app supports.
// Mirrors snapInterval in src/utils/voice.js so the client and server agree.
export function snapInterval(days) {
  const n = Number(days);
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (n <= 4) return 3;
  if (n <= 10) return 7;
  if (n <= 21) return 14;
  return 30;
}

// JSON schema handed to Gemini so it can only answer in the shape we expect.
// Uses the OpenAPI-style schema accepted by @google/genai's `responseSchema`.
export const VOICE_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    items: {
      type: 'ARRAY',
      description: 'Grocery items the user asked to add. Empty if the command is not about adding groceries.',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING', description: 'Capitalised item name in the language the user spoke.' },
          category: { type: 'STRING', enum: CATEGORIES },
          location: { type: 'STRING', enum: LOCATIONS },
          intervalDays: { type: 'INTEGER', description: 'Recurrence in days: one of 0, 3, 7, 14, 30.' },
        },
        required: ['name', 'category', 'location', 'intervalDays'],
        propertyOrdering: ['name', 'category', 'location', 'intervalDays'],
      },
    },
  },
  required: ['items'],
};

export const CATEGORY_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    category: { type: 'STRING', enum: CATEGORIES },
    location: { type: 'STRING', enum: LOCATIONS },
  },
  required: ['category', 'location'],
};

const LOCATION_GUIDE = `Store locations (French shops):
- "Primeur" (greengrocer): fruits, vegetables, salad, fresh herbs, raw eggs.
- "Boulangerie" (bakery): baguettes, croissants, breads, pastries.
- "Boucherie" (butcher): meat, chicken, beef, steaks, pork, fish, seafood.
- "Épicerie" (dry goods): pasta, rice, dry beans, spices, flour, sugar, coffee, tea, olive oil, canned food.
- "Supermarché" (supermarket): dairy (milk, cheese, butter, cream, yogurt), cleaning products, paper towels, toilet paper, soap, shampoo, detergent.`;

export function buildVoicePrompt(transcript, lang) {
  const language = LANGUAGES[lang] || 'English';
  return `You are a grocery list assistant. Read the voice command transcript and extract every grocery item the user wants added.

For each item give:
1. "name": the item, capitalised, in the language the user spoke (for example "Baguette" in French, "Whole Wheat Bread" in English). Drop filler like "some", "to my list", "hey Google".
2. "category": one of ${CATEGORIES.map((c) => `"${c}"`).join(', ')}. Make an educated guess for any food or household product, including brands, regional or unusual items; use "Other" only for things that fit none of them.
3. "location": one of ${LOCATIONS.map((l) => `"${l}"`).join(', ')}.
${LOCATION_GUIDE}
4. "intervalDays": how often the item should come back on the list. Use 0 when no recurrence is mentioned. Otherwise snap to the closest of 3, 7, 14, 30:
   - "daily", "every day", "every 2 days", "tous les jours" -> 3
   - "weekly", "every week", "every 7 days", "toutes les semaines" -> 7
   - "every two weeks", "biweekly", "toutes les deux semaines" -> 14
   - "monthly", "every month", "every 4 weeks", "tous les mois" -> 30

If the command names several items ("add eggs and bread"), return each one separately.
If the command is not a request to add groceries, return an empty "items" array.

The transcript came from speech recognition set to ${language}; the user may mix English and French.
Transcript: ${JSON.stringify(transcript)}`;
}

export function buildCategoryPrompt(name) {
  return `Categorise the grocery item ${JSON.stringify(name)}.
"category" must be one of ${CATEGORIES.map((c) => `"${c}"`).join(', ')}.
Make an educated guess even for brands, regional or unusual items; use "Other" only if it fits none of them.
"location" must be one of ${LOCATIONS.map((l) => `"${l}"`).join(', ')}.
${LOCATION_GUIDE}`;
}

// Parse model output, tolerating a markdown code fence around the JSON.
export function parseModelJson(text) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('Empty model response');
  }
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) return JSON.parse(fenced[1]);
    const braces = trimmed.match(/[[{][\s\S]*[\]}]/);
    if (braces) return JSON.parse(braces[0]);
    throw new Error('Model response was not JSON');
  }
}

function cleanName(raw) {
  if (typeof raw !== 'string') return '';
  const name = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_ITEM_NAME_LENGTH);
  if (!name) return '';
  return name.charAt(0).toLocaleUpperCase() + name.slice(1);
}

export function normalizeCategory(value) {
  return CATEGORIES.includes(value) ? value : DEFAULT_CATEGORY;
}

export function normalizeLocation(value) {
  if (LOCATIONS.includes(value)) return value;
  // Accept accent-less spellings such as "Epicerie" or "Supermarche".
  const plain = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (typeof value === 'string') {
    const match = LOCATIONS.find((l) => plain(l) === plain(value));
    if (match) return match;
  }
  return DEFAULT_LOCATION;
}

// Validate and clamp whatever the model returned into the shape the app stores.
// Accepts either { items: [...] } or a bare array.
export function normalizeVoiceResult(parsed) {
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.items) ? parsed.items : [];
  const seen = new Set();
  const items = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const name = cleanName(raw.name);
    if (!name) continue;
    const key = name.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({
      name,
      category: normalizeCategory(raw.category),
      location: normalizeLocation(raw.location),
      intervalDays: snapInterval(raw.intervalDays),
    });
    if (items.length >= MAX_ITEMS_PER_COMMAND) break;
  }
  return { items };
}

export function normalizeCategoryResult(parsed) {
  return {
    category: normalizeCategory(parsed?.category),
    location: normalizeLocation(parsed?.location),
  };
}
