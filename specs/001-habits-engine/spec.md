# Feature Specification: Habits engine (plain code)

**Feature Branch**: `001-habits-engine`
**Created**: 2026-12-08
**Status**: Draft (awaiting Scott's approval)
**Input**: Architecture doc, "The habits layer is new": learn each item's rhythm and bring recurring items back
on time, as plain code over the purchase history.

## Why

Today recurring items only come back when someone presses the Time Travel test button
(`handleTimeTravel` in `src/App.jsx`), and the rhythm is whatever the user typed (3, 7, 14 or 30 days).
The list should learn rhythms from what the household actually buys and bring items back by itself.

## User Scenarios & Testing

### User Story 1 - Due items come back on their own (Priority: P1)

**Independent Test**: with a fixed clock, an item bought 7 days ago with a 7-day rhythm is back on the list.

1. **Given** "bread" was checked off 7 days ago with a 7-day rhythm, **When** any client reads the list
   (website, MCP), **Then** bread is unchecked, marked `autoAdded`, and its clock restarts.
2. **Given** an item with no rhythm, **When** time passes, **Then** it never comes back by itself.

### User Story 2 - Rhythm learned from history (Priority: P2)

**Independent Test**: feed purchase dates, get the suggested rhythm.

1. **Given** milk was bought on days 0, 6, 13 and 20, **When** the engine computes its rhythm,
   **Then** it suggests about 7 days and says how sure it is.
2. **Given** fewer than 3 purchases, **Then** no rhythm is suggested.

### User Story 3 - Likely duplicates flagged (Priority: P3)

1. **Given** "Whole wheat bread" and "whole-wheat bread" on the list, **Then** the engine flags them as a likely
   duplicate (exact merge across languages is spec 003's job).

### Edge Cases

- Item checked off early or late; long gaps (holidays) must not wreck the learned rhythm.
- Two clients restocking at the same time must not double-count.
- Time zones: "days" are counted in the household's local time (Europe/Paris by default).

## Requirements

- **FR-001**: Record a purchase event (item, date, store if known) each time an item is checked off.
- **FR-002**: A pure function computes each item's rhythm (median gap) and confidence from its purchase events.
- **FR-003**: A pure function decides which items are due at a given time; website and MCP `restock_due_items`
  both use it (one shared module, like `functions/lib/items.js`).
- **FR-004**: Due items are restocked without the Time Travel button; the button stays as a test tool only.
- **FR-005**: Existing items keep working (no migration that loses `intervalDays`).
- **FR-006**: No AI calls. All logic is covered by unit tests with a fixed clock.

## Success Criteria

- **SC-001**: A recurring item returns within one list refresh of becoming due, with no button press.
- **SC-002**: Rhythm suggestion is within 1 day of the true gap on test histories of 4+ purchases.
- **SC-003**: Engine module has full unit-test coverage of the scenarios above.

## Open questions

- [NEEDS CLARIFICATION: should a learned rhythm replace the user's chosen one automatically, or be offered as a
  suggestion first?]
- [NEEDS CLARIFICATION: where does restocking run: when a client reads the list (simple) or on a schedule
  (Cloud Scheduler, needed later for reminders)?]
