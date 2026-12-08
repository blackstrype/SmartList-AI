import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSession, exchangeRefreshToken, readCredentials, writeCredentials, NotSignedInError } from '../lib/auth.js';
import { fakeFetch } from './helpers.js';

const tmpFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'smartlist-')), 'creds', 'credentials.json');
const tokenReply = (over = {}) => ({ body: { id_token: 'id-1', refresh_token: 'refresh-1', user_id: 'u1', expires_in: '3600', ...over } });

test('credentials are saved readable only by the owner', () => {
  const file = tmpFile();
  writeCredentials(file, { uid: 'u1', refreshToken: 'r' });
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.deepEqual(readCredentials(file), { uid: 'u1', refreshToken: 'r' });
});

test('exchangeRefreshToken posts the refresh token to the Secure Token API', async () => {
  const fetchImpl = fakeFetch(() => tokenReply());
  const out = await exchangeRefreshToken({ apiKey: 'KEY', refreshToken: 'refresh-1', fetchImpl });
  assert.equal(out.idToken, 'id-1');
  assert.equal(out.uid, 'u1');
  assert.match(fetchImpl.calls[0].url, /securetoken\.googleapis\.com\/v1\/token\?key=KEY/);
  assert.match(fetchImpl.calls[0].body, /grant_type=refresh_token&refresh_token=refresh-1/);
});

test('an expired sign-in tells the user to log in again', async () => {
  const fetchImpl = fakeFetch(() => ({ status: 400, body: { error: { message: 'TOKEN_EXPIRED' } } }));
  await assert.rejects(exchangeRefreshToken({ apiKey: 'K', refreshToken: 'x', fetchImpl }), NotSignedInError);
});

test('session without saved credentials is not signed in', async () => {
  const session = createSession({ apiKey: 'K', credentialsFile: tmpFile(), fetchImpl: fakeFetch(() => tokenReply()) });
  await assert.rejects(session.getToken(), /npm run login/);
  assert.equal(await session.whoami(), null);
});

test('session caches the ID token until it nearly expires and saves rotated refresh tokens', async () => {
  const file = tmpFile();
  writeCredentials(file, { uid: 'u1', email: 'me@x', refreshToken: 'refresh-0' });
  let clock = 1_000_000;
  const fetchImpl = fakeFetch(() => tokenReply());
  const session = createSession({ apiKey: 'K', credentialsFile: file, fetchImpl, now: () => clock });
  // expiresAt uses the real clock; make the fake clock line up with it.
  clock = Date.now();
  await session.getToken();
  await session.getToken();
  assert.equal(fetchImpl.calls.length, 1);
  assert.equal(readCredentials(file).refreshToken, 'refresh-1');
  clock += 3600_000;
  await session.getToken();
  assert.equal(fetchImpl.calls.length, 2);
});

test('session refuses a token for a different account', async () => {
  const file = tmpFile();
  writeCredentials(file, { uid: 'someone-else', refreshToken: 'r' });
  const session = createSession({ apiKey: 'K', credentialsFile: file, fetchImpl: fakeFetch(() => tokenReply()) });
  await assert.rejects(session.getToken(), NotSignedInError);
});
