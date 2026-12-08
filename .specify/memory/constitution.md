# SmartList-AI Constitution

The rules every agent and every spec follows. If a spec or a task conflicts with this file, this file wins;
raise the conflict in the PR instead of working around it.

## Core Principles

### I. The brain is the product
SmartList is a per-household knowledge base of what is bought, when and where. Website, phone app and AI
assistants are clients of it. New capability goes into the brain or the MCP server first, then clients use it.
Features outside "personalised logistics of what to buy, where and when" need Scott's explicit approval.

### II. Plain code before AI
Habits, rhythms, due dates, store choice and reminders are arithmetic over history: write them as plain,
tested code. Server-side AI (Gemini via Cloud Functions) is limited to tidy-up: cleaning names, categorising,
suggesting duplicates. No chat or planning model runs on our servers; the user's own assistant does that.

### III. Scott is the gate (NON-NEGOTIABLE)
Agents never push to `main`, merge pull requests, deploy, or change GitHub settings, secrets or IAM.
Merging to `main` deploys to the live site, so Scott's merge is the approval. Every PR that changes what users
see has a Firebase preview link and a short "how to try it" note.

### IV. Tests with every change
Every behaviour change ships with tests that fail without it. `npm run lint` and the website, functions and
mcp-server test suites all pass before a PR is ready for review. Never skip or delete a test to get green.

### V. Small, explained changes
One task per PR. Keep PRs reviewable in about 15 minutes. Each PR opens with a plain-English summary a
non-specialist can follow, and code comments explain why, not what. Prefer the simplest design that meets
the spec.

## Security and data

- API keys live in Cloud Functions secrets; nothing secret reaches the browser or the repository.
- Every request on behalf of a user runs as that user (Firebase Auth); Firestore rules apply. No service
  account shortcuts for user data.
- Users own their data: anything we store about habits must be visible and deletable by the user.

## Product constraints

- France first (French and English UI and voice; French shop types, markets and drives).
- Sit on top of retailer apps; don't build baskets or payments.
- Spec features that need a phone (location reminders) as a thin app; the planning stays in AI assistants.

## Development workflow

1. Feature: `specs/NNN-name/spec.md` approved by Scott in a PR, then `plan.md` and `tasks.md` (spec-kit),
   then one PR per task. Fix under a day: issue, then PR.
2. A different model from the author reviews each PR.
3. Settled decisions are added as one line to `docs/decisions.md`.

## Governance

Scott amends this file through a PR. Agents may propose amendments but not merge them.

**Version**: 1.0.0 | **Ratified**: 2026-12-08 | **Last Amended**: 2026-12-08
