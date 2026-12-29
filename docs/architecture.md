# Architecture

> summary: How the 52 Chaser web app is built: stack, folders, data flow, who owns which file, and the contracts between the parts.
> The shared types are in `src/domain/types.ts`. Read that file together with this one.

## Stack

- Vite, React and TypeScript (strict), npm, Node 24. No router and no state library.
- Dexie (IndexedDB) for all data on the device. `vite-plugin-pwa` with `injectManifest`, because the service worker handles push.
- One Cloudflare Worker (`worker/`) with D1 and a cron trigger. It serves the static files and four small APIs: reminders, usage counts, error reports and the sign-in for the Google Drive backup. It stores no copy of anyone’s data (D91).
- Plain CSS with custom properties. Fonts are self-hosted.
- Vitest for logic, Playwright with axe for the app.

## Data flow

```
screen -> dispatch(command) -> engine.reduce(state, command, now) -> changes -> Dexie
screen <- view model        <- engine.todayView(state, now) ...   <- state   <- Dexie (live query)
```

- The engine is pure. It never reads the clock, storage or the network. `now` is always passed in.
- Only `src/store/` touches Dexie. Only `src/net/` calls `fetch`.
- Screens hold no rules. If a screen needs to know something, the engine puts it in a view model. One exception is left: `browsable()` in `src/screens/cards/` decides which cards can be browsed (D17).
- Records are never edited in place by a screen. Every record has `updatedAt`, and a delete leaves a tombstone without content. Both date from private sync, which is gone (D91).
- The boon balance is always the sum of the ledger. Ledger IDs are built from what caused them, so nothing can count a boon twice.

## Folders and owners

| Folder | Holds | Rule |
| --- | --- | --- |
| `src/domain/types.ts` | Shared contract | Change it only for a real gap. Say so in your report |
| `src/domain/engine/` | Rules, view models, the year plan, badges | Pure functions, tested |
| `src/domain/library/` | The challenges | Data only |
| `src/domain/safety/` | Safety checks, word detection, support contacts | Data and pure functions |
| `src/i18n/` | The German texts and the functions `t`, `tn` and `tr` | See “Languages” |
| `src/store/` | Dexie, `dispatch`, hooks, backup | Exports from `src/store/index.ts` |
| `src/ui/` | Tokens, fonts, card, buttons and other shared components | No data access |
| `src/screens/<name>/` | One folder per screen group | Uses `src/ui` and `src/store` |
| `src/net/` | Clients for reminders, the backup to Google Drive and usage counts | Works with the server missing |
| `src/pwa/` | Service worker, install state, icon badge | |
| `src/monitoring/` | Error reports of the app, see below | The SDK is only in `sentry.ts`, loaded with `import()` |
| `worker/` | The Cloudflare Worker and D1 migrations | Shares only `src/net/contract.ts` (which reads the library and safety data), the date helpers and `src/monitoring/scrub.ts` |
| `e2e/` | Playwright tests | |

`src/App.tsx` chooses the screen from `TodayView.mode` and the open tab. Detail screens open as full-screen sheets.

## Languages (D79)

- The English text is the key: `t('Not today')`. `src/i18n/de.ts` holds the German one. A text without a German version does not compile, because `t` takes only keys of that file.
- `tn(n, one, many)` chooses between a text for 1 and one for every other number. `tr(text)` translates data, such as the title of a card, and leaves the person’s own words as they are.
- State, view models’ IDs and backups hold English. Only the sentences of a view model, such as `CardView.label`, are in the language of the app.
- `Main` in `src/App.tsx` sets the language before it draws. The service worker sets it before it writes a reminder.
- A text after “|” in a key is for the translator only: `t('Light|theme')`.

## Error reports (D56)

- App: `src/monitoring/index.ts` loads the SDK only if the build has `VITE_SENTRY_DSN` and `errorReports` is on in the device settings. The service worker does not fetch that file ahead. The setting is read again for each report, so turning it off stops at once.
- The app sends to `POST /api/errors` (Sentry’s `tunnel`). `worker/errors.ts` accepts only one error event for our own DSN and sends it on with nothing about the client.
- `src/monitoring/scrub.ts` lists what a report may hold. The app and the Worker both use it. A new field is dropped until it is added there.
- Server: `worker/sentry.ts` reports faults of requests and of the cron job, with the path cut to the API area. Expected answers (4xx, a push address that is gone) are not faults.
- The version (`__APP_VERSION__`, from `vite.config.ts`) is the release name in Sentry. Settings shows it.

## Time

- A day is the local calendar day, written as `YYYY-MM-DD`. Never use `toISOString()` for a day.
- `now` can be set in tests and in development with `?now=2027-01-02T08:00` (development and e2e builds only).

## Hosting

One Cloudflare Worker at `52.chaser.page` with the D1 database `52-challenges`; `wrangler.jsonc` holds their real names and IDs, which are not secret. A push to `main` deploys after all checks have passed (D57, see `deploy.md`). Push keys are Worker secrets and are never committed.
