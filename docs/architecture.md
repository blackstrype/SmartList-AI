# SmartList architecture: who does what

SmartList is a per-household "brain" that any AI assistant or app reads and writes through one door.

```
 Clients:   AI assistants (Claude, ChatGPT, Gemini)   Phone app (reminders)   Website
                          \                              |                    /
 Door:                     MCP server and API, signed in as the user
                                         |
 Brain:     Items, purchase history, habits, places (Firestore)
                    /                                   \
 Workers:   Plain code (rhythms, due dates,          Small server-side AI (Gemini, Cloud Functions):
            store per category, reminders)            clean names, categories, duplicate merging
```

| Part | Its job | Not its job | AI cost |
| --- | --- | --- | --- |
| User's AI assistant | Conversation and planning | Remembering between chats | The user's own subscription |
| Phone app | Location reminders, one-tap check-off | Planning or chat | None |
| Retailer apps and drives | Basket, payment, pickup or delivery | Knowing habits across stores | None |
| MCP server and API | One set of tools for every client, signed in as the user | Thinking | None |
| The brain | Items, history, habits, places, readable by an AI at a glance | Talking to anyone | None |
| Plain code | Rhythm per item, weekday patterns, store per category, reminder triggers | Language | None |
| Small server-side AI | Tidy-up when items arrive | Conversation | A few cheap calls per item |

## Why no big model of our own

- Most of the "intelligence" is counting and averaging over history; plain code does it exactly and for free.
- MCP sampling (the server borrowing the user's model) was deprecated in the MCP spec of 2026-07-28 and was
  never enabled in ChatGPT, so we don't build on it.
- The server-side model stays small and never chats with the user.

## Where the current code stands

1. **The MCP server becomes the main door.** It signs in as the user and has tools such as `restock_due_items`,
   but runs only on Scott's Mac. It needs hosting online (spec 002).
2. **The habits layer is new.** Recurring items are only re-added by the Time Travel button in `src/App.jsx`,
   and shops are five fixed types (spec 001).
3. **Gemini functions stay as the small AI.** Categorising runs there; name cleaning and duplicate merging
   join it (spec 003).
4. **The website becomes one client among others** (spec 004).
