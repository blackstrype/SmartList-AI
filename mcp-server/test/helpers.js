// Test doubles: an in-memory Firestore, a fake session and a fake fetch.
export function fakeSession(uid = 'user-1') {
  return { getToken: async () => ({ idToken: 'id-token', uid }), whoami: async () => ({ uid, email: 'me@example.com' }) };
}

export function fakeDb(items = []) {
  const store = new Map(items.map((i) => [i.id, { ...i }]));
  let next = 1;
  return {
    store,
    async listItems(uid) { return [...store.values()].filter((i) => i.userId === uid).map((i) => ({ ...i })); },
    async getItem(id) {
      if (!store.has(id)) throw new Error('That item does not exist.');
      return { ...store.get(id) };
    },
    async createItem(data) { const id = `new-${next++}`; store.set(id, { id, ...data }); return id; },
    async updateItem(id, updates) { store.set(id, { ...store.get(id), ...updates }); },
    async deleteItem(id) { store.delete(id); },
  };
}

export function fakeFetch(handler) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url, ...init });
    const { status = 200, body = {} } = (await handler(url, init)) || {};
    return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) };
  };
  fn.calls = calls;
  return fn;
}

export const parse = (result) => JSON.parse(result.content[0].text);
