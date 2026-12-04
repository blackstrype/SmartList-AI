// Shared "add a grocery item" logic.
// Used by the interpretVoiceCommand Cloud Function and by the MCP server's
// add_grocery_item tool (mcp-server imports this file), so both build the
// exact same Firestore document. Keep this file free of dependencies.

import { snapInterval, normalizeCategory, normalizeLocation } from './interpret.js';

export { snapInterval };

// Categories come from Gemini (voice commands) or from the calling agent (MCP).
// There is deliberately no keyword map: anything missing or invalid falls back
// to "Other" / "Supermarché" rather than a hard-coded guess.
export function resolveCategory(category, location) {
  return {
    category: normalizeCategory(category),
    location: normalizeLocation(location),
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
    ...resolveCategory(category, location),
    frequencyCount: isVoice ? 2 : 1,
    intervalDays: snapInterval(intervalDays),
    lastAdded: now,
    autoAdded: isVoice,
    createdAt: now,
  };
  if (userId) item.userId = userId;
  return item;
}
