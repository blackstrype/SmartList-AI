# Feature Specification: MCP server online

**Feature Branch**: `002-mcp-server-online`
**Created**: 2026-12-08
**Status**: Draft (awaiting Scott's approval)
**Input**: Architecture doc, "The MCP server becomes the main door": host it online so phone AI apps can reach it.

## Why

The MCP server (`mcp-server/`) runs only on Scott's Mac over stdio, so Claude or ChatGPT on Android can't use it.
Hosting it as a remote MCP server makes it the single door every client uses.

## User Scenarios & Testing

### User Story 1 - Use SmartList from an AI app on the phone (Priority: P1)

**Independent Test**: add the server's URL as a custom connector in Claude (web or Android), sign in, add an item.

1. **Given** Scott adds the SmartList connector URL in Claude on Android, **When** he signs in with his Firebase
   account, **Then** "I need oranges" adds oranges to his list, visible on the website.
2. **Given** someone without a SmartList account, **When** they connect, **Then** they can't read or change
   anyone's list.

### User Story 2 - Desktop keeps working (Priority: P2)

1. **Given** Claude Desktop uses the local stdio server today, **When** the remote server ships, **Then** the
   local mode still works (or Desktop switches to the remote URL with a documented step).

### Edge Cases

- Expired or revoked sign-in: the client is asked to sign in again; no data leaks.
- Several users at once: every request runs as its own user; Firestore rules apply.

## Requirements

- **FR-001**: Serve the existing tools over MCP's Streamable HTTP transport from a public HTTPS URL.
- **FR-002**: Sign-in with OAuth as the MCP authorization spec requires, backed by Firebase Auth; each request acts
  as the signed-in user (same model as today, no service account for user data).
- **FR-003**: Host on Google Cloud Run in project `smartlist-ai-fc1d3` (same project as Firebase).
- **FR-004**: Tools and behaviour stay identical to the local server; shared code, not a copy.
- **FR-005**: Deploy is added to the merge workflow only after Scott approves; first deploy is done with him.

## Success Criteria

- **SC-001**: Scott adds an item from Claude on Android and sees it on the website within 5 seconds.
- **SC-002**: Automated tests show a request without a valid token is refused.

## Open questions

- [NEEDS CLARIFICATION: also support ChatGPT connectors in v1, or Claude first?]
- [NEEDS CLARIFICATION: Cloud Run cost ceiling (min instances 0 means a few seconds' cold start)?]
