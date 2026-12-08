# Feature Specification: Gemini for tidy-up only

**Feature Branch**: `003-gemini-tidy-up`
**Created**: 2026-12-08
**Status**: Draft (awaiting Scott's approval)
**Input**: Architecture doc, "The Gemini functions stay as the small server-side AI": categorising already runs
there; name cleaning and duplicate merging join it.

## Why

Users write the same thing many ways ("pain complet", "whole wheat bread", "Pain Complet x2"). A small model
can clean that up cheaply when an item arrives, so the habits engine (spec 001) counts one item, not three.

## User Scenarios & Testing

### User Story 1 - Clean names on arrival (Priority: P1)

**Independent Test**: call the tidy-up function with a messy name, get a clean name, quantity and category.

1. **Given** "2 baguettes tradi" is added from any client, **Then** the item is stored as "Baguette tradition",
   quantity 2, category Bakery, shop Boulangerie.

### User Story 2 - Same item, different words (Priority: P2)

1. **Given** "whole wheat bread" exists, **When** "pain complet" is added, **Then** it is matched to the existing
   item (its history continues) and the user can undo the match.

### Edge Cases

- Gemini unavailable or slow: the item is saved as typed and tidied later; adding never fails because of AI.
- Brand names and very local products (e.g. "comté 18 mois") are kept, not generalised.

## Requirements

- **FR-001**: One callable Cloud Function (extend `categorizeItem` or add `tidyItem`) returns clean name,
  quantity, category, shop and a possible match among the user's existing items.
- **FR-002**: Uses the existing `GEMINI_MODEL` setting and secret; structured JSON output validated as today.
- **FR-003**: Called from the shared item builder path so website, voice and MCP all get it.
- **FR-004**: Results cached per exact input name (as the categorisation cache does today).
- **FR-005**: No conversation or planning in this function.

## Success Criteria

- **SC-001**: On a test set of 50 French and English item names, 90% get the expected clean name and category.
- **SC-002**: Gemini calls per new item stay at 1 or fewer (cache hits: 0).

## Open questions

- [NEEDS CLARIFICATION: store the clean name only, or keep what the user typed alongside it?]
