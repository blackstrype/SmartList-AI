# SmartList AI 🛒✨

SmartList AI is a predictive, real-time grocery list assistant. It stores your list in Cloud Firestore, understands spoken commands with Gemini, and brings recurring items back on schedule.

---

## Key Features

- **Real-Time Sync**: Synced continuously with Cloud Firestore. Add, toggle, edit, or delete items, and watch them update instantly across devices.
- **Predictive Recurrence Engine**: Set item recurrences to standard intervals (3 days, 7 days, 14 days, or 30 days). Checked items automatically reappear on your list when their recurrence period elapses.
- **Time Travel (testing tool)**: Fast-forward the calendar by +1, +3 or +7 days to check that recurring items come back when they should.
- **Gemini Voice Commands**: Speak or type a command in English or French (e.g. *"add whole wheat bread every 7 days"* or *"ajoute une baguette tous les jours"*). The transcript goes to Gemini through a Cloud Function, which returns each item's name, category, shop and recurrence as structured JSON, and the app adds them to your list.
- **AI Categorisation**: Gemini makes an educated guess at the category and shop for every new item; there is no fixed keyword list. Each answer (from the add form or a voice command) is cached in the browser by item name, so the same item never costs a second call.
- **Location Sorting**: Orders your list by shop to shorten your route (Primeur first, then Boulangerie, Boucherie, Épicerie, Supermarché).
- **Dismissible Alerts**: Modern toast notification system and a welcome guide equipped with timeout-fading and instant dismissal options.

---

## Tech Stack

- **Framework**: React 19 + Vite 8
- **Styling**: TailwindCSS 4 (via `@tailwindcss/vite`)
- **Icons**: Lucide React
- **Database**: Firebase (Cloud Firestore)
- **Auth**: Firebase Authentication (Google, email, phone)
- **AI**: Gemini via the `@google/genai` SDK, called only from Cloud Functions for Firebase (Node.js 24)

---

## Architecture

A snapshot of how the pieces fit together (December 2026; expect it to change). An interactive version with step-by-step routes is kept as the [architecture map](https://claude.ai/artifact/7t2uADH6kJpvUFRPx3YL9T).

```mermaid
flowchart LR
  subgraph Devices["Your devices"]
    Web["Web app (React, in the browser)"]
    Claude["Claude Desktop"] -->|tool calls, stdio| MCP["MCP server (Node, local)"]
  end
  subgraph Firebase["Firebase project smartlist-ai-fc1d3"]
    Hosting["Hosting"]
    Auth["Auth"]
    Fn["Cloud Functions<br/>interpretVoiceCommand<br/>categorizeItem"]
    FS[("Firestore: items")]
    Secret["Secret Manager<br/>GEMINI_API_KEY"]
  end
  Gemini["Gemini API"]
  GH["GitHub Actions"]

  Hosting -->|serves the app| Web
  Web <-->|sign in| Auth
  MCP <-->|sign in as you| Auth
  Web -->|callable + ID token| Fn
  MCP -->|categorizeItem| Fn
  Web <-->|live listener + direct writes| FS
  MCP <-->|reads/writes, same rules| FS
  Fn -->|writes voice items| FS
  Secret --> Fn
  Fn <-->|prompt + JSON schema| Gemini
  GH -->|deploy dist/| Hosting
  GH -->|deploy if functions/ changed| Fn
```

| Piece | What it does | Main files |
| --- | --- | --- |
| Web app | Sign-in, the list, Voice and Analytics tabs. Holds most logic: adds, ticks, edits and deletes items by writing to Firestore directly, sorts by shop, and runs Time Travel (the only code that re-adds recurring items today). | `src/App.jsx`, `src/components/`, `src/services/ai.js` |
| Firebase Hosting | Serves the built app (`dist/`); runs no code. | `firebase.json` |
| Firebase Auth | Google, email and phone sign-in. Its ID token is checked by the Firestore rules and the functions. | `src/firebase.js`, `src/components/Login.jsx` |
| Firestore | One `items` collection; each document carries a `userId`, and the rules only let you touch your own. | `firestore.rules` |
| Cloud Functions | The only server API, and the only place Gemini is called. `interpretVoiceCommand` turns a transcript into items and saves them; `categorizeItem` returns a category and shop for one name. | `functions/index.js`, `functions/lib/` |
| Gemini + Secret Manager | Gemini answers in a fixed JSON schema; the key never leaves the server. | `functions/lib/interpret.js`, `functions/.env` |
| MCP server | Lets Claude Desktop read and edit your list. Signs in as you, so the same rules apply, and shares the item builder `functions/lib/items.js`. | `mcp-server/` |
| GitHub Actions | PRs: lint, test, build, preview link. Merges to `main`: deploy functions (when changed), then Hosting. | `.github/workflows/` |

---

## Local Setup & Development

Follow these steps to run the application locally on your machine.

### 1. Prerequisites

[Node.js](https://nodejs.org/) 24 or newer (see [.nvmrc](.nvmrc)) and the [Firebase CLI](https://firebase.google.com/docs/cli) (`npm install -g firebase-tools`).

### 2. Clone the Repository

```bash
git clone https://github.com/blackstrype/SmartList-AI.git
cd smartlist-ai
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Configure Firebase

SmartList AI uses Cloud Firestore for database storage. 

1. Go to the [Firebase Console](https://console.firebase.google.com/) and click **Add project** to create a new project.
2. In your Project Overview screen, click the **Web icon (`</>` )** to register a web app and copy the `firebaseConfig` credentials object.
3. In the left-hand navigation menu of the console, click **Build -> Firestore Database** and click **Create database**. 
4. Start the database in **Test mode** (or configure custom security rules) and select your database location.
5. Create a file named `.env.local` in the root of your project and populate it with your credentials:

```properties
# Duplicate .env.example as .env.local and fill in your keys:
VITE_FIREBASE_API_KEY=YOUR_API_KEY
VITE_FIREBASE_AUTH_DOMAIN=YOUR_PROJECT_ID.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=YOUR_PROJECT_ID
VITE_FIREBASE_STORAGE_BUCKET=YOUR_PROJECT_ID.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=YOUR_SENDER_ID
VITE_FIREBASE_APP_ID=YOUR_APP_ID
VITE_FIREBASE_MEASUREMENT_ID=YOUR_MEASUREMENT_ID
```

*(You can refer to [.env.example](.env.example) as a guide).*

### 5. Run the Local Server

Launch the Vite local dev server:

```bash
npm run dev
```

The application will start, typically running on [http://localhost:5173](http://localhost:5173).

### 6. Build for Production

To compile production-optimized assets:

```bash
npm run build
```

The build output will be stored in the `/dist` folder, ready for deployment.

### 7. Run the tests

```bash
npm test                     # React app (Vitest)
npm test --prefix functions  # Cloud Functions (node:test)
npm test --prefix mcp-server # Claude Desktop MCP server (node:test)
npm run lint
```

GitHub Actions runs all of them on every pull request before building the preview.

---

## Gemini voice commands (Cloud Functions)

Voice and AI categorisation run through two callable Cloud Functions in [`functions/`](functions):

| Function | Input | Output |
| --- | --- | --- |
| `interpretVoiceCommand` | `{ transcript, lang, now? }` (`lang` is `en-US` or `fr-FR`) | Adds the items to the caller's list and returns `{ items: [{ id, name, category, location, intervalDays }] }` |
| `categorizeItem` | `{ name }` | `{ category, location }` |

How it fits together:

1. The browser turns speech into text with the Web Speech API (or you type the command).
2. The app calls `interpretVoiceCommand` with the Firebase SDK, which attaches the signed-in user's ID token. Requests without a signed-in user are rejected with `unauthenticated`.
3. The function asks Gemini for JSON that matches a fixed schema, then validates it: categories and shops must come from the app's lists, recurrence is snapped to 0, 3, 7, 14 or 30 days, and at most 10 items are returned.
4. The function adds the items to the signed-in user's list in Firestore. It builds each document with [`functions/lib/items.js`](functions/lib/items.js), the same code the MCP server's `add_grocery_item` tool uses, so voice and MCP items look identical (MCP items can also carry a quantity, a specific store, notes and a reminder). The app shows them through its live Firestore listener and caches each item's category and shop locally.
5. If the function can't be reached, a simple offline parser handles basic "add X every N days" commands so the list still works.

The Gemini API key is stored in Cloud Secret Manager and is only read by the functions. It never ships to the browser.

### Deploying the functions

Cloud Functions need the project on the **Blaze** (pay as you go) plan.

1. Create a Gemini API key in [Google AI Studio](https://aistudio.google.com/apikey).
2. Store it as a secret (you'll be prompted to paste it):

   ```bash
   firebase functions:secrets:set GEMINI_API_KEY
   ```

3. Install and deploy:

   ```bash
   npm ci --prefix functions
   firebase deploy --only functions
   ```

The model is set by `GEMINI_MODEL` in [`functions/.env`](functions/.env) (currently `gemini-3.6-flash`). Change it there, for example to `gemini-3.5-flash-lite`, and deploy again.

On every merge to `main`, GitHub Actions redeploys the functions automatically when `functions/` or `firebase.json` changed, then deploys Hosting. It uses the same `FIREBASE_SERVICE_ACCOUNT_SMARTLIST_AI_FC1D3` service account as Hosting, which needs these extra IAM roles (one-time setup, replace `SA_EMAIL` with the account's email from the IAM page):

```bash
for role in roles/cloudfunctions.admin roles/run.admin roles/iam.serviceAccountUser \
            roles/secretmanager.viewer roles/artifactregistry.reader \
            roles/firebaseextensions.viewer roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding smartlist-ai-fc1d3 \
    --member="serviceAccount:SA_EMAIL" --role="$role" --condition=None
done
```

To redeploy everything by hand, open **Actions → Deploy to Firebase on merge → Run workflow** on `main`.

Pull request previews still deploy Hosting only, against the live functions.

### Running the functions locally

```bash
echo "GEMINI_API_KEY=your-key" > functions/.secret.local
firebase emulators:start --only functions
# in another terminal
VITE_USE_FUNCTIONS_EMULATOR=true npm run dev
```

---

## Claude Desktop (MCP server)

[`mcp-server/`](mcp-server) lets Claude Desktop manage your list in conversation: say "I need to buy oranges" and Claude checks your history, asks what's missing (quantity, shop or store, how often, a reminder) and adds the item. It signs in as you with `npm run login`, so the same Firestore rules apply as on the website, and it reaches Gemini only through the `categorizeItem` Cloud Function. Setup steps are in [mcp-server/README.md](mcp-server/README.md).

---

## Working with AI agents

This repo is set up for a team of AI coding agents (Claude, Gemini, opencode with Venice) using spec-driven development with [GitHub Spec Kit](https://github.github.com/spec-kit/):

- [AGENTS.md](AGENTS.md) is the briefing every agent reads (`CLAUDE.md` and `GEMINI.md` point to it).
- [The constitution](.specify/memory/constitution.md) holds the rules no agent breaks.
- Feature specs live in [specs/](specs); vision, architecture and decisions in [docs/](docs).
- Agents work one task per pull request. Merging to `main` deploys, so only Scott merges.

---

## Database Initialization & Security

- **Auto-Seeding**: When the application runs for the first time with an empty Firestore database, it automatically seeds default items (Milk, Bread, Bananas, Yogurt, etc.) with pre-configured recurrence properties.
- **Security Rules**: Security rules for the prototype are defined in [firestore.rules](firestore.rules) and can be deployed using the Firebase CLI.
