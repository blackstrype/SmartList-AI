// A tiny Firestore client that talks to the Firestore REST API with your
// ID token, so every request is checked by firestore.rules exactly like the
// website's requests are. (The Firebase web SDK has no way to reuse a saved
// sign-in in Node, which is why we use REST here.)

// --- Converting between plain JS values and Firestore's typed JSON ---------

export function toFirestoreValue(value) {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (typeof value === 'string') return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(toFirestoreValue) } };
  if (typeof value === 'object') return { mapValue: { fields: toFirestoreFields(value) } };
  throw new Error(`Unsupported value type: ${typeof value}`);
}

export function toFirestoreFields(obj) {
  const fields = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) fields[key] = toFirestoreValue(value);
  }
  return fields;
}

export function fromFirestoreValue(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromFirestoreValue);
  if ('mapValue' in v) return fromFirestoreFields(v.mapValue.fields || {});
  return null;
}

export function fromFirestoreFields(fields = {}) {
  const out = {};
  for (const [key, value] of Object.entries(fields)) out[key] = fromFirestoreValue(value);
  return out;
}

export function docId(name) {
  return name.split('/').pop();
}

// --- The client -------------------------------------------------------------

export function createFirestoreClient({ projectId, session, fetchImpl = fetch }) {
  const base = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;

  async function request(method, url, body) {
    const { idToken } = await session.getToken();
    const res = await fetchImpl(url, {
      method,
      headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : {};
    if (!res.ok) {
      const err = Array.isArray(data) ? data[0]?.error : data.error;
      const status = err?.status || res.status;
      if (status === 'PERMISSION_DENIED' || res.status === 403) {
        throw new Error('Firestore refused the request (permission denied). The item may belong to another account.');
      }
      if (status === 'NOT_FOUND' || res.status === 404) throw new Error('That item does not exist.');
      throw new Error(`Firestore error: ${err?.message || status}`);
    }
    return data;
  }

  const itemUrl = (id) => `${base}/items/${encodeURIComponent(id)}`;

  return {
    // All of the signed-in user's items. The where-clause is required: the
    // rules only allow queries that are limited to your own userId.
    async listItems(uid) {
      const rows = await request('POST', `${base}:runQuery`, {
        structuredQuery: {
          from: [{ collectionId: 'items' }],
          where: { fieldFilter: { field: { fieldPath: 'userId' }, op: 'EQUAL', value: { stringValue: uid } } },
        },
      });
      return rows
        .filter((row) => row.document)
        .map((row) => ({ id: docId(row.document.name), ...fromFirestoreFields(row.document.fields) }));
    },

    async getItem(id) {
      const doc = await request('GET', itemUrl(id));
      return { id: docId(doc.name), ...fromFirestoreFields(doc.fields) };
    },

    async createItem(data) {
      const doc = await request('POST', `${base}/items`, { fields: toFirestoreFields(data) });
      return docId(doc.name);
    },

    // Only the listed fields change; the document must already exist.
    async updateItem(id, updates) {
      const params = new URLSearchParams({ 'currentDocument.exists': 'true' });
      for (const key of Object.keys(updates)) params.append('updateMask.fieldPaths', key);
      await request('PATCH', `${itemUrl(id)}?${params}`, { fields: toFirestoreFields(updates) });
    },

    async deleteItem(id) {
      await request('DELETE', itemUrl(id));
    },
  };
}

// Calls one of the app's callable Cloud Functions (e.g. categorizeItem) as
// you. Gemini's key stays inside the function; we only send your ID token.
export function createFunctionsClient({ projectId, region, session, fetchImpl = fetch, baseUrl }) {
  const root = baseUrl || `https://${region}-${projectId}.cloudfunctions.net`;
  return {
    async call(name, data) {
      const { idToken } = await session.getToken();
      const res = await fetchImpl(`${root}/${name}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ data }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.error) {
        throw new Error(`Cloud Function ${name} failed: ${body.error?.message || `HTTP ${res.status}`}`);
      }
      return body.result;
    },
  };
}
