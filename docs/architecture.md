# Architecture

> summary: How the 52 Challenges web app is built: stack, folders, data flow, who owns which file, and the contracts between the parts.
> The shared types are in `src/domain/types.ts`. Read that file together with this one.

## Stack

- Vite, React and TypeScript (strict), npm, Node 24. No router and no state library.
- Dexie (IndexedDB) for all data on the device. `vite-plugin-pwa` with `injectManifest`, because the service worker handles push.
- One Cloudflare Worker (`worker/`) with D1 and a cron trigger. It serves the static files and three small APIs: reminders, sync and usage counts.
- Plain CSS with custom properties. Fonts are self-hosted.
- Vitest for logic, Playwright with axe for the app.

## Data flow

```
screen -> dispatch(command) -> engine.reduce(state, command, now) -> changes -> Dexie
screen <- view model        <- engine.todayView(state, now) ...   <- state   <- Dexie (live query)
```

- The engine is pure. It never reads the clock, storage or the network. `now` is always passed in.
- Only `src/store/` touches Dexie. Only `src/net/` calls `fetch`.
- Screens hold no rules. If a screen needs to know something, the engine puts it in a view model.
- Records are never edited in place by a screen. Every record has `updatedAt`, and a delete is a tombstone, so sync can merge record by record (the later `updatedAt` wins).
- The boon balance is always the sum of the ledger. Ledger IDs are built from what caused them, so a merge cannot count a boon twice.

## Folders and owners

| Folder | Holds | Rule |
| --- | --- | --- |
| `src/domain/types.ts` | Shared contract | Change it only for a real gap. Say so in your report |
| `src/domain/engine/` | Rules, view models, suggestions, badges | Pure functions, tested |
| `src/domain/library/` | The 52 challenges | Data only |
| `src/domain/safety/` | Safety checks, word detection, support contacts | Data and pure functions |
| `src/store/` | Dexie, `dispatch`, hooks, backup, merge | Exports from `src/store/index.ts` |
| `src/ui/` | Tokens, fonts, card, buttons and other shared components | No data access |
| `src/screens/<name>/` | One folder per screen group | Uses `src/ui` and `src/store` |
| `src/net/` | Clients for reminders, sync and usage counts | Works with the server missing |
| `src/pwa/` | Service worker, install state, icon badge | |
| `worker/` | The Cloudflare Worker and D1 migrations | Shares only `src/net/contract.ts` (which reads the library and safety data) and the date helpers |
| `e2e/` | Playwright tests | |

`src/App.tsx` chooses the screen from `TodayView.mode` and the open tab. Detail screens open as full-screen sheets.

## Time

- A day is the local calendar day, written as `YYYY-MM-DD`. Never use `toISOString()` for a day.
- `now` can be set in tests and in development with `?now=2027-01-02T08:00` (development and e2e builds only).

## Hosting

Nothing is deployed from this repository yet. `wrangler.jsonc` holds placeholder IDs. Push keys are Worker secrets and are never committed.
