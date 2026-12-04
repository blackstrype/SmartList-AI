// Signs the MCP server in as you, the same way the website does.
//
// `npm run login` saves a Firebase refresh token (the "stay signed in" token
// your browser also keeps). Here we trade it for a short-lived ID token
// (about 1 hour) whenever we need one. Firestore and the Cloud Functions
// check that ID token, so your normal security rules apply: the server can
// only see and change your own items.
import fs from 'node:fs';
import path from 'node:path';

export class NotSignedInError extends Error {
  constructor(message = 'The SmartList MCP server is not signed in. In a terminal, run: cd mcp-server && npm run login') {
    super(message);
    this.name = 'NotSignedInError';
  }
}

export function readCredentials(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!data.refreshToken || !data.uid) return null;
    return data;
  } catch {
    return null;
  }
}

export function writeCredentials(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.chmodSync(file, 0o600);
}

export function deleteCredentials(file) {
  fs.rmSync(file, { force: true });
}

// Exchange a refresh token for a fresh ID token (Firebase Secure Token API).
export async function exchangeRefreshToken({ apiKey, refreshToken, fetchImpl = fetch }) {
  const res = await fetchImpl(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }).toString(),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason = body?.error?.message || `HTTP ${res.status}`;
    if (/TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|USER_DISABLED|USER_NOT_FOUND/.test(reason)) {
      throw new NotSignedInError(`Your saved sign-in is no longer valid (${reason}). Run: cd mcp-server && npm run login`);
    }
    if (/referer|referrer/i.test(reason)) {
      throw new Error(
        `Google refused the sign-in refresh because the Firebase API key only allows requests from your website (${reason}). ` +
          'See "API key restrictions" in mcp-server/README.md.',
      );
    }
    throw new Error(`Could not refresh your sign-in: ${reason}`);
  }
  return {
    idToken: body.id_token,
    refreshToken: body.refresh_token,
    uid: body.user_id,
    expiresAt: Date.now() + Number(body.expires_in || 3600) * 1000,
  };
}

// Keeps one ID token in memory and refreshes it a minute before it expires.
export function createSession({ apiKey, credentialsFile, fetchImpl = fetch, now = () => Date.now() }) {
  let cached = null;

  async function getToken() {
    if (cached && cached.expiresAt - 60_000 > now()) return cached;
    const creds = readCredentials(credentialsFile);
    if (!creds) throw new NotSignedInError();
    const fresh = await exchangeRefreshToken({ apiKey, refreshToken: creds.refreshToken, fetchImpl });
    if (fresh.uid !== creds.uid) throw new NotSignedInError('Saved sign-in does not match its account. Run: npm run login');
    if (fresh.refreshToken && fresh.refreshToken !== creds.refreshToken) {
      writeCredentials(credentialsFile, { ...creds, refreshToken: fresh.refreshToken });
    }
    cached = { ...fresh, email: creds.email };
    return cached;
  }

  return {
    getToken,
    async whoami() {
      const creds = readCredentials(credentialsFile);
      return creds ? { uid: creds.uid, email: creds.email || null } : null;
    },
  };
}
