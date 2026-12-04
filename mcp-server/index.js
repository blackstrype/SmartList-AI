#!/usr/bin/env node
// SmartList MCP server for Claude Desktop (stdio).
// Signs in as you (see lib/auth.js and `npm run login`), reads and writes your
// items through Firestore with your normal security rules, and reaches Gemini
// only through the app's Cloud Functions.
// Never write to stdout here: stdout is the MCP channel. Log with console.error.
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { loadEnvFile, getFirebaseConfig, credentialsPath } from './lib/config.js';
import { createSession } from './lib/auth.js';
import { createFirestoreClient, createFunctionsClient } from './lib/firestore.js';
import { createTools } from './lib/tools.js';
import { buildServer } from './lib/server.js';

async function main() {
  loadEnvFile();
  const config = getFirebaseConfig();
  const session = createSession({ apiKey: config.apiKey, credentialsFile: credentialsPath() });
  const db = createFirestoreClient({ projectId: config.projectId, session });
  const functions = createFunctionsClient({
    projectId: config.projectId,
    region: config.functionsRegion,
    session,
    baseUrl: process.env.SMARTLIST_FUNCTIONS_URL,
  });
  const server = buildServer(createTools({ db, functions, session }));
  await server.connect(new StdioServerTransport());
  const who = await session.whoami();
  console.error(`SmartList MCP server running (${who ? `signed in as ${who.email || who.uid}` : 'NOT signed in: run npm run login'})`);
}

main().catch((err) => {
  console.error('SmartList MCP server failed to start:', err.message);
  process.exit(1);
});
