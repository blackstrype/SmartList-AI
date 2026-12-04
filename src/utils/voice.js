// Client-side helpers shared by the voice flow and the manual add form.

// Snap any day count to the nearest standard recurrence period [0, 3, 7, 14, 30].
// Mirrors snapInterval in functions/lib/interpret.js so the client and server agree.
export const snapInterval = (days) => {
  const n = Number(days);
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (n <= 4) return 3;
  if (n <= 10) return 7;
  if (n <= 21) return 14;
  return 30;
};

// Offline fallback used when the Gemini function cannot be reached.
// Returns { name, intervalDays } or null when nothing usable was said.
export const parseVoiceCommandFallback = (text) => {
  const lower = (text || '').toLowerCase().trim();
  if (!lower) return null;

  let itemName;
  let intervalDays;

  const everyDaysMatch = lower.match(/(?:add|put|buy)\s+(.*?)\s+every\s+(\d+)\s+days?/i);
  const weeklyMatch = lower.match(/(?:add|put|buy)\s+(.*?)\s+(?:weekly|every week)/i);
  const dailyMatch = lower.match(/(?:add|put|buy)\s+(.*?)\s+(?:daily|every day)/i);
  const simpleMatch = lower.match(/(?:add|put|buy)\s+(.*)/i);

  if (everyDaysMatch) {
    itemName = everyDaysMatch[1];
    intervalDays = snapInterval(parseInt(everyDaysMatch[2], 10));
  } else if (weeklyMatch) {
    itemName = weeklyMatch[1];
    intervalDays = 7;
  } else if (dailyMatch) {
    itemName = dailyMatch[1];
    intervalDays = snapInterval(1);
  } else if (simpleMatch) {
    itemName = simpleMatch[1];
    intervalDays = 0;
  } else {
    itemName = lower;
    intervalDays = 0;
  }

  itemName = itemName.replace(/^(to my list|on my list|to the list|on the list|to buy|some)\s+/, '');
  itemName = itemName.replace(/\s+(on my list|to my list|on the list|to the list)$/, '').trim();

  if (!itemName) return null;
  return { name: itemName.charAt(0).toUpperCase() + itemName.slice(1), intervalDays };
};
