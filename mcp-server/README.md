# SmartList MCP server (Claude Desktop)

This server lets Claude Desktop work with your SmartList shopping list in conversation. Say *"I need to buy oranges"* and Claude:

1. checks whether oranges are already on your list, or how you bought them last time,
2. asks SmartList's AI (Gemini, through the app's `categorizeItem` Cloud Function) for the category and shop type,
3. asks you only for what's still missing: quantity, shop type or a specific store, one-time or every 3/7/14/30 days, and whether you want a reminder,
4. adds the item and confirms.

It runs on your Mac, started by Claude Desktop over stdio.

---

## How sign-in works

The server **signs in as you**, exactly like the website:

- `npm run login` opens a small page on `http://localhost` in your browser. You sign in with the same Google account (or email and password) you use on the website.
- The page hands your Firebase "stay signed in" token (a refresh token) back to the script, which saves it to `~/.smartlist-mcp/credentials.json`, readable only by your Mac user. It is outside the repository, so it can't be committed.
- While Claude Desktop runs, the server swaps that token for a short-lived ID token (valid about an hour) and sends it with every request.
- Firestore checks the ID token against [`firestore.rules`](../firestore.rules), so the server can only read and change **your** items, the same as the website. No admin key or service account is involved.
- For AI suggestions it calls the app's `categorizeItem` Cloud Function with the same ID token. The Gemini API key stays in Google Secret Manager; it is never on your Mac.
- `npm run logout` deletes the saved token. You can also revoke it by signing out everywhere from your Google account.

Why not a service account? A service account key is an admin password for the whole Firebase project that skips the security rules. For a server that only ever acts for you, on your own Mac, signing in as you is safer and needs no extra roles.

---

## Tools

| Tool | What it does |
| --- | --- |
| `whoami` | Shows which account the server is signed in as. |
| `get_grocery_list` | Items to buy, plus bought items with the date recurring ones come back. |
| `lookup_item` | Finds an item by (part of) its name, with its past shop, store, quantity and recurrence. |
| `suggest_item_details` | Category and shop type from Gemini, via the `categorizeItem` Cloud Function. |
| `add_grocery_item` | Adds an item: `name`, `category`, `location` (shop type), `store`, `quantity`, `intervalDays`, `notes`, `reminder` `{ at, near, note }`. Re-adding a bought item puts it back on the list. |
| `edit_grocery_item` | Changes any of those details by id (`reminder: null` removes the reminder). |
| `toggle_grocery_item` | Marks bought or back to buy. Marking bought restarts the recurrence clock, like the app's checkbox. |
| `delete_grocery_item` | Deletes an item and its history. |
| `clear_checked_items` | Deletes bought one-time items. Bought recurring items are kept so they can come back. |
| `restock_due_items` | Puts bought recurring items back on the list once their interval has passed (what the app's Time Travel button does). |

There is also a **`buy`** prompt (in Claude Desktop's **+** menu) that starts the "I need to buy…" conversation, and server instructions that tell Claude to run that interview whenever you mention needing something.

**About reminders:** they are saved on the item (`reminder.at` for a time, `reminder.near` for a place), but SmartList does not send notifications yet. If Claude Desktop also has a calendar connector, Claude will offer to put timed reminders in your calendar.

The extra fields (`quantity`, `store`, `notes`, `reminder`) are stored on the item in Firestore. The website doesn't show them yet.

---

## Setup on your Mac

### 1. Prerequisites

- Node.js 24 or newer (`node -v`).
- The repository's `.env.local` file with the `VITE_FIREBASE_*` values (the same file the website uses for local development). The server reads it from the folder above `mcp-server/`.
- Keep the `functions/` folder next to `mcp-server/`: the server reuses `functions/lib/items.js` so its items look exactly like voice-command items.

### 2. Install and sign in

```bash
cd ~/Documents/git/smartlist-ai/mcp-server
npm install
npm run login
```

Your browser opens a "Connect Claude Desktop to SmartList" page. Sign in with the account you use on the website. The terminal prints `Signed in as …` when it's done.

### 3. Add it to Claude Desktop

Open **Claude Desktop → Settings → Developer → Edit Config**. That opens `~/Library/Application Support/Claude/claude_desktop_config.json`. Add (or replace) the `smartlist-mcp-server` entry:

```json
{
  "mcpServers": {
    "smartlist-mcp-server": {
      "command": "/absolute/path/to/node",
      "args": ["/Users/smessner/Documents/git/smartlist-ai/mcp-server/index.js"]
    }
  }
}
```

For `command`, use the output of `which node` in your terminal (for example `/opt/homebrew/bin/node`). Claude Desktop doesn't load your shell profile, so a bare `node` may pick up an older Node or none at all.

### 4. Restart Claude Desktop

Quit it completely (⌘Q) and open it again. Then try:

- *"Am I signed in to SmartList?"* (runs `whoami`)
- *"I need to buy oranges."*
- *"What do I need this week?"* (restocks due items and reads the list)
- *"I bought the bread."*

### Troubleshooting

- **"not signed in"**: run `npm run login` again, then restart Claude Desktop.
- **"permission denied"**: the item belongs to a different account than the one you signed in with. Check `whoami` against the account you use on the website.
- **Server doesn't appear**: check the logs at `~/Library/Logs/Claude/mcp-server-smartlist-mcp-server.log`, and that `command` points to Node 24+.
- **API key restrictions**: if you ever restrict the Firebase web API key to your website in Google Cloud Console, sign-in refreshes from the server will be refused. Add the "Token Service API" and "Cloud Firestore API" without a website restriction, or use a separate key in `.env.local`.

---

## Development

```bash
npm test        # node:test, uses fakes for Firestore, sign-in and the Cloud Function
```

| File | Role |
| --- | --- |
| `index.js` | Starts the server for Claude Desktop. |
| `login.js`, `lib/loginPage.js` | `npm run login`: local sign-in page that saves the token. |
| `logout.js` | `npm run logout`. |
| `lib/auth.js` | Saved token → short-lived ID token, refreshed automatically. |
| `lib/firestore.js` | Small Firestore REST client and Cloud Function caller, both sending your ID token. |
| `lib/tools.js` | What each tool does. |
| `lib/server.js` | The tool list, the `buy` prompt and the instructions Claude sees. |

Never `console.log` in the server: stdout is the channel Claude Desktop talks over. Use `console.error` for logs.
