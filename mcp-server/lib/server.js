// MCP wiring: the tools and prompt Claude Desktop sees. The logic behind each
// tool lives in tools.js.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { CATEGORIES, LOCATIONS } from './tools.js';

export const INSTRUCTIONS = `SmartList is the user's personal shopping list: what to buy, where, and when.

When the user says they need or want to buy something ("I need oranges"), run a short interview before adding it:
1. Call lookup_item first. If it is already on the list, say so. If it was bought before, reuse its past shop, store, quantity and recurrence as the default ("Same as last time: 1 kg from the Primeur, every 7 days?").
2. For a new item, call suggest_item_details to get the app's own category and shop suggestion.
3. Ask, in one friendly message, only about details that are still unknown and matter: quantity, which shop type or specific store (e.g. "Day-by-Day"), whether it is a one-time buy or recurring (every 3, 7, 14 or 30 days), and whether they want a reminder (a date/time, or near a place). Offer sensible defaults so the user can just say "yes".
4. Then call add_grocery_item with everything gathered and confirm in one line.
Do not ask about details the user already gave. If the user says "just add it", add it with the suggestions.
Reminders are saved on the item but SmartList does not send notifications yet. If the user wants a timed reminder and a calendar tool is available, offer to create a calendar event too.
Categories: ${CATEGORIES.join(', ')}. Shop types (location): ${LOCATIONS.join(', ')}.`;

const reminderSchema = z
  .object({
    at: z.string().optional().describe('When to remind, as an ISO date/time in the user\'s local time, e.g. "2026-12-06T09:00".'),
    near: z.string().optional().describe('A place to be reminded near, e.g. "Day-by-Day Rue de Rivoli".'),
    note: z.string().optional().describe('Short reminder text.'),
  })
  .describe('Optional reminder. Saved on the item; SmartList does not send notifications yet.');

const detailFields = {
  category: z.enum(CATEGORIES).optional().describe('Item category.'),
  location: z.enum(LOCATIONS).optional().describe('Shop type: Primeur (fruit, veg, eggs), Boulangerie (bread), Boucherie (meat, fish), Épicerie (dry goods), Supermarché (dairy, household).'),
  store: z.string().optional().describe('A specific store the user prefers, e.g. "Day-by-Day" or "Carrefour City Bastille".'),
  quantity: z.string().optional().describe('How much to buy, e.g. "1 kg", "6", "2 bottles".'),
  intervalDays: z.number().int().min(0).optional().describe('Recurrence in days: 0 = one-time; otherwise snapped to 3, 7, 14 or 30.'),
  notes: z.string().optional().describe('Anything else worth remembering, e.g. "organic", "for Sunday lunch".'),
  reminder: reminderSchema.optional(),
};

export function buildServer(tools) {
  const server = new McpServer({ name: 'smartlist', version: '2.0.0' }, { instructions: INSTRUCTIONS });

  const wrap = (fn) => async (args) => {
    try {
      return await fn(args || {});
    } catch (err) {
      return { isError: true, content: [{ type: 'text', text: err.message }] };
    }
  };
  const readOnly = { readOnlyHint: true, openWorldHint: false };

  server.registerTool('whoami', {
    title: 'Who am I signed in as',
    description: 'Shows which SmartList account this server is signed in as. Use it if other tools report a sign-in problem.',
    annotations: readOnly,
  }, wrap(() => tools.whoami()));

  server.registerTool('get_grocery_list', {
    title: 'Get shopping list',
    description: 'Lists the items to buy, and (optionally) the bought items with when recurring ones come back.',
    inputSchema: { includeBought: z.boolean().optional().describe('Include bought items. Default true.') },
    annotations: readOnly,
  }, wrap((a) => tools.getList(a)));

  server.registerTool('lookup_item', {
    title: 'Look up an item',
    description: 'Finds an item on the list or in its history by (part of) its name, with its past shop, store, quantity and recurrence. Call this before adding.',
    inputSchema: { name: z.string().describe('Item name, e.g. "oranges".') },
    annotations: readOnly,
  }, wrap((a) => tools.lookupItem(a)));

  server.registerTool('suggest_item_details', {
    title: 'Suggest category and shop',
    description: 'Asks SmartList\'s AI (Gemini, through the app\'s Cloud Function) for the category and shop type of an item.',
    inputSchema: { name: z.string().describe('Item name.') },
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, wrap((a) => tools.suggestDetails(a)));

  server.registerTool('add_grocery_item', {
    title: 'Add an item',
    description: 'Adds an item to the shopping list with its details. If it was bought before, it is put back on the list with the new details. Gather details with the user first (see server instructions).',
    inputSchema: { name: z.string().describe('Item name, capitalised, e.g. "Oranges".'), ...detailFields },
  }, wrap((a) => tools.addItem(a)));

  server.registerTool('edit_grocery_item', {
    title: 'Edit an item',
    description: 'Changes details of an existing item by id. Pass reminder: null to remove a reminder.',
    inputSchema: {
      id: z.string().describe('Item id from get_grocery_list or lookup_item.'),
      name: z.string().optional(),
      ...detailFields,
      reminder: reminderSchema.nullable().optional(),
    },
  }, wrap((a) => tools.editItem(a)));

  server.registerTool('toggle_grocery_item', {
    title: 'Mark bought / not bought',
    description: 'Marks an item as bought (checked: true) or back to buy (checked: false). Marking bought restarts the recurrence clock.',
    inputSchema: { id: z.string(), checked: z.boolean() },
  }, wrap((a) => tools.toggleItem(a)));

  server.registerTool('delete_grocery_item', {
    title: 'Delete an item',
    description: 'Deletes an item and its history permanently. Prefer toggle_grocery_item for "I bought it".',
    inputSchema: { id: z.string() },
    annotations: { destructiveHint: true },
  }, wrap((a) => tools.deleteItem(a)));

  server.registerTool('clear_checked_items', {
    title: 'Clear bought one-time items',
    description: 'Deletes bought one-time items. Bought recurring items are kept so they can come back.',
    annotations: { destructiveHint: true },
  }, wrap(() => tools.clearChecked()));

  server.registerTool('restock_due_items', {
    title: 'Restock due items',
    description: 'Puts bought recurring items back on the list when their interval has passed. Good to run when the user asks what they need this week.',
  }, wrap(() => tools.restockDue()));

  server.registerPrompt('buy', {
    title: 'I need to buy…',
    description: 'Add something to SmartList, with Claude asking about shop, quantity, recurrence and reminders.',
    argsSchema: { item: z.string().describe('What you need to buy') },
  }, ({ item }) => ({
    messages: [{
      role: 'user',
      content: { type: 'text', text: `I need to buy ${item}. Help me add it to SmartList: check what you already know about it, then ask me only what's missing (quantity, shop or store, how often, reminder) before adding it.` },
    }],
  }));

  return server;
}
