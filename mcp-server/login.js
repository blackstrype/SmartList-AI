#!/usr/bin/env node
// One-time sign-in for the MCP server: `npm run login`.
//
// Opens a small page on http://localhost in your browser. You sign in there
// with the same account you use on the SmartList website (Google or email +
// password). The page hands your "stay signed in" token back to this script,
// which saves it to ~/.smartlist-mcp/credentials.json (readable only by you).
// Nothing is sent anywhere except Google's own sign-in servers.
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { loadEnvFile, getFirebaseConfig, credentialsPath } from './lib/config.js';
import { exchangeRefreshToken, writeCredentials } from './lib/auth.js';
import { loginPage } from './lib/loginPage.js';

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 20_000) reject(new Error('Too large'));
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function openBrowser(url) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
  try {
    spawn(cmd, [url], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  } catch {
    /* the URL is printed anyway */
  }
}

async function main() {
  loadEnvFile();
  const config = getFirebaseConfig();
  const file = credentialsPath();
  const state = crypto.randomBytes(16).toString('hex');

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method === 'GET' && req.url === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(loginPage({ config, state }));
      }
      if (req.method === 'POST' && req.url === '/callback') {
        const body = JSON.parse(await readBody(req));
        if (body.state !== state) throw new Error('Sign-in session mismatch. Reload the page.');
        // Prove the token works and belongs to the user before saving it.
        const fresh = await exchangeRefreshToken({ apiKey: config.apiKey, refreshToken: body.refreshToken });
        if (fresh.uid !== body.uid) throw new Error('Token does not match the signed-in user.');
        writeCredentials(file, {
          uid: fresh.uid,
          email: body.email || null,
          refreshToken: fresh.refreshToken || body.refreshToken,
          projectId: config.projectId,
          savedAt: new Date().toISOString(),
        });
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('ok');
        console.log(`\nSigned in as ${body.email || fresh.uid}. Saved to ${file}`);
        console.log('Restart Claude Desktop (or reload the server) to use it.');
        setTimeout(() => process.exit(0), 300);
        return;
      }
      res.writeHead(404).end();
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      res.end(err.message);
      console.error('Sign-in failed:', err.message);
    }
  });

  // "localhost" (not 127.0.0.1) because it is on Firebase Auth's list of
  // authorized domains by default.
  server.listen(0, 'localhost', () => {
    const url = `http://localhost:${server.address().port}/`;
    console.log(`Opening ${url} to sign in to SmartList…`);
    console.log('If no browser opens, copy that address into your browser.');
    openBrowser(url);
  });
  setTimeout(() => {
    console.error('Timed out after 10 minutes without a sign-in.');
    process.exit(1);
  }, 10 * 60 * 1000).unref();
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
