# Callout

A dashboard for heating and cooling companies, from the first call to the paid invoice.
React 19, TypeScript and Vite. There is no backend: records live in the browser.

## Run it

```
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run build` | Type-checks and builds to `dist` |
| `npm test` | Data and business-rule tests |
| `npm run e2e` | Browser tests against the build (run `npm run build` first; uses installed Chrome) |

## Where things are

| Path | Contents |
| --- | --- |
| `src/data/config.ts` | Company, job types, prices, plans, map. Start here to make it yours |
| `src/data/seed.ts`, `seed-office.ts` | Sample records, generated the same way every time |
| `src/data/actions.ts` | Every change to the data. Replace these with API calls to connect a server |
| `src/data/select.ts` | Rules worked out from the data: late, going cold, open slots, totals |
| `src/data/access.ts` | Roles and permissions: who can see and do what |
| `src/data/scope.ts` | The branch filter that every page reads |
| `src/ai` | The assistant: what it understands, suggests and may do, and the optional Claude connection |
| `src/app/nav.ts` | The one list of pages: sidebar, phone tabs, search and shortcuts |
| `src/scene` | The isometric buildings, map and cut-open view |
| `src/features` | One folder per page |
| `src/ui`, `src/styles` | Shared components and design tokens |
| `docs/REQUIREMENTS.md` | What was built, from what evidence, and the checklist |

## The assistant

Open it with `Ctrl J`. It answers from the records and prepares bookings, reminders,
follow-ups, orders, jobs and draft quotes. **Nothing changes until a person approves it**,
and an approved step can be undone.

- **Built-in answers** are the default. They are rules (`src/ai/local.ts`), not a language
  model, and run in the browser.
- **Claude** is optional. Add an Anthropic API key in Settings, Assistant. It uses
  `claude-opus-5-6` through the Messages API with the tools in `src/ai/tools.ts`. That
  model needs 30-day data retention on the Anthropic account.
- With Claude connected, questions and the records needed to answer them go to Anthropic,
  and the key is billed. If Claude declines a question, Anthropic may pass it to another
  Claude model (`fallbacks` in `src/ai/claude.ts`).
- The key sits in the browser: until the tab closes, or on the device if asked. **Before a
  team uses this, move the calls in `src/ai/claude.ts` behind a server that holds the key.**
- The browser tests play the part of Anthropic's service. They never call it.

## Good to know

- The demo clock is fixed at Thursday 14 January 2027, 10:40 (`src/lib/dates.ts`).
- Sending quotes, invoices and reminders only marks them as sent. Nothing leaves the
  browser unless you connect Claude.
- Settings, Data puts the sample records back.
- Light mode is the default. Dark mode is in the account menu and in Settings, Appearance.
- The account menu lets you view the app as another person. Nora is an admin, Devon a
  dispatcher and Mira a bookkeeper.
- **Roles only shape the interface.** There is no sign-in and no server, so they are not
  security. Check the same permissions on the server when you connect one.
- Press `?` for the keyboard shortcuts.
