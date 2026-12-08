# Feature Specification: Website as one client

**Feature Branch**: `004-website-as-client`
**Created**: 2026-12-08
**Status**: Draft (awaiting Scott's approval)
**Input**: Architecture doc, "The website becomes one client among others".

## Why

The website builds typed items itself in `src/App.jsx`, while voice and MCP use `functions/lib/items.js`. Two
code paths drift apart. The website should use the same door and the same rules as every other client.

## User Scenarios & Testing

### User Story 1 - Same item whichever way it's added (Priority: P1)

**Independent Test**: add "oranges" by typing, by voice and through MCP; the three documents have the same shape.

1. **Given** a typed add, **Then** the item is built by the shared builder (and tidied per spec 003 once it exists).

### User Story 2 - Website shows what the brain knows (Priority: P2)

1. **Given** an item added through MCP with quantity, store, notes or a reminder, **Then** the website shows them.
2. **Given** a learned rhythm (spec 001), **Then** the website shows "usually every N days".

### Edge Cases

- Offline: typed adds still work and sync later (Firestore offline cache), as today.

## Requirements

- **FR-001**: Typed adds go through the shared item builder (via a callable function or a shared module).
- **FR-002**: Show `quantity`, `store`, `notes`, `reminder` on list items.
- **FR-003**: Remove logic from `App.jsx` that duplicates shared code; split `App.jsx` where it helps reading.
- **FR-004**: Replace the hard-coded Analytics tab demo data with real data or hide the tab.

## Success Criteria

- **SC-001**: One code path builds every new item (verified by tests on all three entry points).
- **SC-002**: No user-visible regressions on the preview (Scott checks the list, voice and editing).

## Open questions

- [NEEDS CLARIFICATION: hide the Analytics tab now, or wait for real habit data from spec 001?]
