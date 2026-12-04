// End to end through the MCP protocol, the way Claude Desktop talks to it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { buildServer } from '../lib/server.js';
import { createTools } from '../lib/tools.js';
import { fakeDb, fakeSession, parse } from './helpers.js';

async function connect(session = fakeSession()) {
  const db = fakeDb();
  const functions = { call: async () => ({ category: 'Produce', location: 'Primeur' }) };
  const server = buildServer(createTools({ db, functions, session }));
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '1' });
  await Promise.all([server.connect(a), client.connect(b)]);
  return { client, db };
}

test('Claude sees the tools, the buy prompt and interview instructions', async () => {
  const { client } = await connect();
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), [
    'add_grocery_item', 'clear_checked_items', 'delete_grocery_item', 'edit_grocery_item', 'get_grocery_list',
    'lookup_item', 'restock_due_items', 'suggest_item_details', 'toggle_grocery_item', 'whoami',
  ]);
  const add = tools.find((t) => t.name === 'add_grocery_item');
  assert.ok(add.inputSchema.properties.reminder);
  assert.match(client.getInstructions(), /lookup_item/);
  const prompt = await client.getPrompt({ name: 'buy', arguments: { item: 'oranges' } });
  assert.match(prompt.messages[0].content.text, /I need to buy oranges/);
});

test('add_grocery_item over MCP writes the item', async () => {
  const { client, db } = await connect();
  const result = await client.callTool({ name: 'add_grocery_item', arguments: { name: 'Oranges', quantity: '1 kg', intervalDays: 7 } });
  assert.equal(parse(result).added, true);
  assert.equal([...db.store.values()][0].quantity, '1 kg');
});

test('a sign-in problem comes back as a tool error, not a crash', async () => {
  const session = { getToken: async () => { throw new Error('not signed in: run npm run login'); }, whoami: async () => null };
  const { client } = await connect(session);
  const result = await client.callTool({ name: 'get_grocery_list', arguments: {} });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /npm run login/);
});
