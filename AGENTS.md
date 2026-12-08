# AGENTS.md

Briefing for every AI coding agent working on SmartList-AI (Claude, Gemini, opencode with Venice, or any other).
Read this file, then [the constitution](.specify/memory/constitution.md), before you change anything.

## What SmartList is

A per-household shopping "brain": a knowledge base of what you buy, when and where, that any AI assistant or app
reads and writes through one door (the MCP server). It does not compete with AI models or retailer apps; it feeds them.
France first. Details: [docs/product.md](docs/product.md) and [docs/architecture.md](docs/architecture.md).
Settled decisions: [docs/decisions.md](docs/decisions.md).

## How we work

1. **Specs first for features.** A feature starts as `specs/NNN-name/spec.md` (what and why, about one page).
   Scott approves the spec in a pull request before anyone builds it. Fixes that take under a day skip the spec
   and go straight to an issue.
2. **One task, one branch, one pull request.** Plan and tasks live next to the spec (`plan.md`, `tasks.md`),
   made with the spec-kit commands (`/speckit-plan`, `/speckit-tasks` in Claude; `/speckit.plan`, `/speckit.tasks`
   in Gemini CLI and opencode). For a spec written by hand (like 001 to 004), tell the scripts which one you mean:
   `SPECIFY_FEATURE_DIRECTORY=specs/NNN-name` (the "current feature" file `.specify/feature.json` is not committed).
3. **Every PR** fills in the PR template: a plain-English summary for a non-expert, the spec it implements,
   tests added, and the Firebase preview link that GitHub posts on the PR.
4. **Review by a different model** than the one that wrote the code, as PR comments.
5. **Scott merges.** Merging to `main` deploys to the live site, so merging is the only gate. Agents never merge.

## Hard rules

- Never push to `main`, merge a PR, or run `firebase deploy`. Never change GitHub settings, secrets or IAM.
- API keys stay server-side (Cloud Functions secrets). Nothing secret goes in the browser bundle or the repo.
- Every behaviour change comes with tests. All of `npm run lint` and the three test commands below must pass.
- Explain code and decisions in plain English: Scott is not a TypeScript specialist.
- Leave the legacy files `fix_*.cjs` and `src/App-smart.jsx` alone unless a spec says otherwise.

## Repository map

| Path | What it is |
| --- | --- |
| `src/` | React 19 + Vite website (one client among several). `App.jsx` holds most logic today. |
| `functions/` | Cloud Functions (Node 24): `interpretVoiceCommand`, `categorizeItem`. Gemini is called only here. |
| `functions/lib/items.js` | Shared builder for new item documents, also used by the MCP server. |
| `mcp-server/` | MCP server (tools: `get_grocery_list`, `add_grocery_item`, `restock_due_items`, ...). Signs in as the user. |
| `firestore.rules` | Firestore security rules. |
| `specs/` | Feature specs (spec-kit layout). |
| `docs/` | Product vision, architecture, decision log. |
| `.specify/` | spec-kit templates, scripts and the constitution. |
| `.claude/`, `.gemini/`, `.opencode/` | spec-kit commands for each agent. |
| `.agents/skills/` | Firebase how-to skills any agent can load. |

## Commands

Node 24 (`.nvmrc`).

```bash
npm ci                                   # install website deps
npm run lint
npm test                                 # website tests (Vitest)
npm ci --prefix functions && npm test --prefix functions
npm ci --prefix mcp-server && npm test --prefix mcp-server
npm run dev                              # local site on http://localhost:5173 (needs .env.local)
```

Previews: every PR gets a Firebase Hosting preview channel from GitHub Actions (Hosting only; it uses the live
Cloud Functions). Changes to `functions/` can't be previewed that way: say so in the PR and test with the
Functions emulator (see README).

## Data model (Firestore `items`)

`name`, `checked`, `category`, `location` (one of five shop types), `intervalDays` (0, 3, 7, 14 or 30),
`frequencyCount`, `lastAdded`, `autoAdded`, `createdAt`, `userId`; MCP items may add `quantity`, `store`,
`notes`, `reminder`. Build new items with `functions/lib/items.js`.
