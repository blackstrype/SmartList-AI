# Decision log

One line per settled decision, newest first. Agents add a line when Scott settles something in a PR or chat.

| Date | Decision |
| --- | --- |
| 2026-12-08 | Develop with an AI agent team using spec-kit specs and `AGENTS.md`; Scott's merge is the only gate (merge deploys). |
| 2026-12-08 | Architecture: SmartList is a "brain" behind an MCP door; habits are plain code; Gemini only for tidy-up. |
| 2026-12-08 | France first, maybe Europe later. |
| 2026-12-08 | SmartList sits on top of retailer apps (hand-off by store), no own basket or payment. |
| 2026-12-08 | MCP server signs in as the user (no service account for user data). |
| 2026-12-04 | Gemini is called only from Cloud Functions; the key stays in Secret Manager. |
| 2026-12-04 | No deploy to the live site without a preview and Scott's approval. |
