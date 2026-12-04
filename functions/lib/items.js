// Shared "add a grocery item" logic.
// Used by the interpretVoiceCommand Cloud Function and by the MCP server's
// add_grocery_item tool (mcp-server imports this file), so both build the
// exact same Firestore document. Keep this file free of dependencies.

import { snapInterval, normalizeCategory, normalizeLocation } from './interpret.js';

// Keyword -> category/location defaults, matching the web app's built-in map.
export const CATEGORY_MAP = {
  milk: { category: 'Dairy & Eggs', location: 'Supermarché' },
  egg: { category: 'Dairy & Eggs', location: 'Primeur' },
  cheese: { category: 'Dairy & Eggs', location: 'Supermarché' },
  butter: { category: 'Dairy & Eggs', location: 'Supermarché' },
  yogurt: { category: 'Dairy & Eggs', location: 'Supermarché' },
  cream: { category: 'Dairy & Eggs', location: 'Supermarché' },
  bread: { category: 'Bakery', location: 'Boulangerie' },
  croissant: { category: 'Bakery', location: 'Boulangerie' },
  bagel: { category: 'Bakery', location: 'Boulangerie' },
  apple: { category: 'Produce', location: 'Primeur' },
  banana: { category: 'Produce', location: 'Primeur' },
  berry: { category: 'Produce', location: 'Primeur' },
  spinach: { category: 'Produce', location: 'Primeur' },
  tomato: { category: 'Produce', location: 'Primeur' },
  avocado: { category: 'Produce', location: 'Primeur' },
  steak: { category: 'Meat & Seafood', location: 'Boucherie' },
  chicken: { category: 'Meat & Seafood', location: 'Boucherie' },
  salmon: { category: 'Meat & Seafood', location: 'Boucherie' },
  shrimp: { category: 'Meat & Seafood', location: 'Boucherie' },
  paper: { category: 'Household', location: 'Supermarché' },
  napkin: { category: 'Household', location: 'Supermarché' },
  soap: { category: 'Household', location: 'Supermarché' },
  shampoo: { category: 'Household', location: 'Supermarché' },
  pasta: { category: 'Pantry', location: 'Épicerie' },
  sauce: { category: 'Pantry', location: 'Épicerie' },
  rice: { category: 'Pantry', location: 'Épicerie' },
  cereal: { category: 'Pantry', location: 'Épicerie' },
  coffee: { category: 'Pantry', location: 'Épicerie' },
};

const CATEGORY_ENTRIES = Object.entries(CATEGORY_MAP);

export { snapInterval };

// Fill in a missing category/location from the keyword map, then fall back
// to "Other" / "Supermarché". Values given explicitly are kept (if valid).
export function resolveCategory(name, category, location) {
  let resolvedCategory = category;
  let resolvedLocation = location;
  if (!resolvedCategory || !resolvedLocation) {
    const lowerName = name.toLowerCase();
    const match = CATEGORY_ENTRIES.find(([key]) => lowerName.includes(key));
    if (match) {
      resolvedCategory ||= match[1].category;
      resolvedLocation ||= match[1].location;
    }
  }
  return {
    category: normalizeCategory(resolvedCategory),
    location: normalizeLocation(resolvedLocation),
  };
}

// Build the Firestore document for a new list item.
// `source` is 'voice' for Gemini voice commands, 'mcp' for the MCP server.
export function buildNewItem({ name, intervalDays = 0, category, location, userId, now = Date.now(), source = 'mcp' }) {
  const itemName = typeof name === 'string' ? name.trim() : '';
  if (!itemName) throw new Error('Item name is required.');
  const isVoice = source === 'voice';
  const item = {
    name: itemName,
    checked: false,
    ...resolveCategory(itemName, category, location),
    frequencyCount: isVoice ? 2 : 1,
    intervalDays: snapInterval(intervalDays),
    lastAdded: now,
    autoAdded: isVoice,
    createdAt: now,
  };
  if (userId) item.userId = userId;
  return item;
}
