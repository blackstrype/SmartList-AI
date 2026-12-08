// Reads the Firebase web config (the same public values the website uses)
// and decides where the MCP server keeps your sign-in.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(here, '..', '..');

// Loads ../.env.local (the website's config file) if it exists.
// Node's built-in loader is used on purpose: anything printed to stdout
// would corrupt the MCP stdio channel.
export function loadEnvFile(file = path.join(REPO_ROOT, '.env.local')) {
  if (fs.existsSync(file)) process.loadEnvFile(file);
}

export function getFirebaseConfig(env = process.env) {
  const config = {
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    appId: env.VITE_FIREBASE_APP_ID,
    functionsRegion: env.SMARTLIST_FUNCTIONS_REGION || 'us-central1',
  };
  const missing = ['apiKey', 'authDomain', 'projectId'].filter((k) => !config[k]);
  if (missing.length) {
    throw new Error(
      `Missing Firebase settings (${missing.join(', ')}). Check that ${path.join(REPO_ROOT, '.env.local')} exists and has the VITE_FIREBASE_* values.`,
    );
  }
  return config;
}

// Where the "stay signed in" token is saved. Outside the repo so it can never
// be committed. Override with SMARTLIST_CREDENTIALS if you need to.
export function credentialsPath(env = process.env) {
  return env.SMARTLIST_CREDENTIALS || path.join(os.homedir(), '.smartlist-mcp', 'credentials.json');
}
