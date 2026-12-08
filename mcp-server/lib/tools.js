// What each MCP tool actually does. Kept separate from the MCP wiring
// (index.js) so it can be tested with a fake Firestore.
import { buildNewItem, snapInterval } from '../../functions/lib/items.js';
import { CATEGORIES, LOCATIONS, normalizeCategory, normalizeLocation } from '../../functions/lib/interpret.js';

export { CATEGORIES, LOCATIONS };
export const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_TEXT = 200;

const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

function cleanText(value, field) {
  if (value === undefined || value === null) return undefined;
  const text = String(value).trim();
  if (text.length > MAX_TEXT) throw new Error(`"${field}" must be at most ${MAX_TEXT} characters.`);
  return text;
}

// A reminder is stored on the item as { at, near, note }:
//   at   - ISO date/time to be reminded (e.g. "2026-12-06T09:00")
//   near - a place to be reminded near (e.g. "Day-by-Day, Rue de Rivoli")
// Nothing in the app sends these yet; they are saved for later features.
export function cleanReminder(reminder) {
  if (reminder === undefined) return undefined;
  if (reminder === null) return null;
  const out = {};
  if (reminder.at) {
    if (Number.isNaN(Date.parse(reminder.at))) throw new Error(`Reminder time "${reminder.at}" is not a valid date.`);
    out.at = String(reminder.at);
  }
  const near = cleanText(reminder.near, 'reminder.near');
  const note = cleanText(reminder.note, 'reminder.note');
  if (near) out.near = near;
  if (note) out.note = note;
  return Object.keys(out).length ? out : null;
}

// The optional "smart" details Claude gathers in conversation.
export function extraFields({ quantity, store, notes, reminder } = {}) {
  const out = {};
  const q = cleanText(quantity, 'quantity');
  const s = cleanText(store, 'store');
  const n = cleanText(notes, 'notes');
  if (q !== undefined) out.quantity = q;
  if (s !== undefined) out.store = s;
  if (n !== undefined) out.notes = n;
  const r = cleanReminder(reminder);
  if (r !== undefined) out.reminder = r;
  return out;
}

// A recurring item that was bought (checked) comes back once its interval has
// passed. Same rule as the app's Time Travel button (src/App.jsx).
export function isDueForRestock(item, now) {
  return item.intervalDays > 0 && item.checked === true && now - (item.lastAdded || 0) >= item.intervalDays * DAY_MS;
}

export function describeItem(item, now) {
  const out = {
    id: item.id,
    name: item.name,
    status: item.checked ? 'bought' : 'to buy',
    category: item.category,
    location: item.location,
    recurrence: item.intervalDays > 0 ? `every ${item.intervalDays} days` : 'one-time',
  };
  for (const key of ['quantity', 'store', 'notes', 'reminder']) {
    if (item[key] !== undefined && item[key] !== null && item[key] !== '') out[key] = item[key];
  }
  if (item.intervalDays > 0 && item.checked) {
    out.nextRestock = new Date((item.lastAdded || 0) + item.intervalDays * DAY_MS).toISOString().slice(0, 10);
    if (isDueForRestock(item, now)) out.dueForRestock = true;
  }
  if (item.lastAdded) out.lastAddedOrBought = new Date(item.lastAdded).toISOString().slice(0, 10);
  return out;
}

const text = (value) => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] });

export function createTools({ db, functions, session, now = () => Date.now() }) {
  async function me() {
    const { uid } = await session.getToken();
    return uid;
  }

  async function myItem(uid, id) {
    const item = await db.getItem(id);
    if (item.userId !== uid) throw new Error('That item does not belong to you.');
    return item;
  }

  return {
    async whoami() {
      const who = await session.whoami();
      if (!who) return text('Not signed in. Run `npm run login` in the mcp-server folder.');
      await session.getToken(); // proves the saved sign-in still works
      return text({ signedInAs: who.email || who.uid, uid: who.uid });
    },

    async getList({ includeBought = true } = {}) {
      const uid = await me();
      const t = now();
      const items = (await db.listItems(uid)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      const toBuy = items.filter((i) => !i.checked).map((i) => describeItem(i, t));
      const bought = items.filter((i) => i.checked).map((i) => describeItem(i, t));
      return text({
        toBuy,
        ...(includeBought ? { bought } : {}),
        dueForRestockCount: bought.filter((i) => i.dueForRestock).length,
      });
    },

    // Everything we know about an item before adding it: is it already on the
    // list, and how was it bought before (shop, store, interval, quantity)?
    async lookupItem({ name }) {
      const uid = await me();
      const t = now();
      const needle = String(name || '').trim().toLowerCase();
      if (!needle) throw new Error('Give an item name.');
      const matches = (await db.listItems(uid)).filter((i) => String(i.name || '').toLowerCase().includes(needle));
      if (!matches.length) return text({ found: false, message: `No "${name}" on the list or in its history.` });
      return text({ found: true, matches: matches.map((i) => describeItem(i, t)) });
    },

    // Same Gemini suggestion the website uses, through the categorizeItem
    // Cloud Function (the Gemini key never leaves Google's servers).
    async suggestDetails({ name }) {
      const result = await functions.call('categorizeItem', { name });
      return text({ name, suggestedCategory: result.category, suggestedLocation: result.location, source: 'Gemini via categorizeItem' });
    },

    async addItem(args) {
      const uid = await me();
      const t = now();
      const extras = extraFields(args);
      const existing = (await db.listItems(uid)).find((i) => sameName(i.name, args.name));

      if (existing && !existing.checked) {
        return text({
          added: false,
          message: `"${existing.name}" is already on the list. Use edit_grocery_item with its id to change details.`,
          item: describeItem(existing, t),
        });
      }

      if (existing) {
        // Bought before: put it back on the list and apply any new details.
        const updates = {
          checked: false,
          lastAdded: t,
          autoAdded: false,
          ...extras,
        };
        if (args.category !== undefined) updates.category = normalizeCategory(args.category);
        if (args.location !== undefined) updates.location = normalizeLocation(args.location);
        if (args.intervalDays !== undefined) updates.intervalDays = snapInterval(args.intervalDays);
        await db.updateItem(existing.id, updates);
        return text({ added: true, reactivated: true, item: describeItem({ ...existing, ...updates }, t) });
      }

      const doc = { ...buildNewItem({ ...args, userId: uid, now: t, source: 'mcp' }), ...extras };
      const id = await db.createItem(doc);
      return text({ added: true, item: describeItem({ id, ...doc }, t) });
    },

    async editItem({ id, ...changes }) {
      const uid = await me();
      const item = await myItem(uid, id);
      const updates = extraFields(changes);
      if (changes.name !== undefined) {
        const name = String(changes.name).trim();
        if (!name) throw new Error('Name cannot be empty.');
        updates.name = name;
      }
      if (changes.intervalDays !== undefined) updates.intervalDays = snapInterval(changes.intervalDays);
      if (changes.category !== undefined) updates.category = normalizeCategory(changes.category);
      if (changes.location !== undefined) updates.location = normalizeLocation(changes.location);
      if (!Object.keys(updates).length) throw new Error('No changes given.');
      await db.updateItem(id, updates);
      return text({ updated: true, item: describeItem({ ...item, ...updates }, now()) });
    },

    // Mirrors the app's checkbox: checking counts a purchase and restarts the
    // recurrence clock.
    async toggleItem({ id, checked }) {
      const uid = await me();
      const item = await myItem(uid, id);
      const isChecking = !!checked;
      const updates = isChecking
        ? { checked: true, frequencyCount: (item.frequencyCount || 0) + 1, lastAdded: now(), autoAdded: false }
        : { checked: false };
      await db.updateItem(id, updates);
      return text({ item: describeItem({ ...item, ...updates }, now()) });
    },

    async deleteItem({ id }) {
      const uid = await me();
      const item = await myItem(uid, id);
      await db.deleteItem(id);
      return text(`Deleted "${item.name}".`);
    },

    async clearChecked() {
      const uid = await me();
      const bought = (await db.listItems(uid)).filter((i) => i.checked && !(i.intervalDays > 0));
      await Promise.all(bought.map((i) => db.deleteItem(i.id)));
      return text(`Removed ${bought.length} bought one-time item(s). Recurring items were kept so they can come back.`);
    },

    // Puts bought recurring items back on the list once their interval has
    // passed (what the Time Travel button does in the app).
    async restockDue() {
      const uid = await me();
      const t = now();
      const due = (await db.listItems(uid)).filter((i) => isDueForRestock(i, t));
      await Promise.all(
        due.map((i) =>
          db.updateItem(i.id, { checked: false, lastAdded: t, autoAdded: true, frequencyCount: (i.frequencyCount || 0) + 1 }),
        ),
      );
      return text({ restocked: due.map((i) => i.name) });
    },
  };
}
