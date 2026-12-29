# Deploy

> summary: How 52 Chaser goes online: every push to `main` deploys by itself after all tests pass. Secrets, first set-up, and what the server stores and for how long.
> The app runs at `52.chaser.page`. There is no other way to deploy (D57).

## Automatic deploy

`.github/workflows/ci.yml` deploys a push to `main` after the jobs `check`, `e2e` and `security` have passed. Do not run `wrangler deploy` by hand.

1. The job `build` builds the app and removes all source maps. It can read the Impressum and the Sentry values, not the Cloudflare token. It hands the folder `dist` to the next job as an artifact, kept for one day.
2. The job `deploy` stops with a message if a Cloudflare secret is missing. Nothing changes online.
3. It installs the packages without their install scripts and fetches the artifact. It does not build.
4. If the commit is no longer the newest on `main`, it skips the rest and says so. The run is green. This covers a late run and “Re-run”.
5. It applies the new D1 migrations, then deploys the build.
6. It checks that `https://52.chaser.page/api/health` answers 200. The answer holds no version, so this does not prove which version is online.

Only one deploy runs at a time. The others wait.

A failed run leaves the old version online, except when only the last check fails. If migrations were applied and the deploy then failed, the old Worker runs with the new tables. So a migration must work with the Worker before it. If the newest commit fails its checks, nothing is deployed until a later commit passes. After more than a day, use “Re-run all jobs”, because the artifact is gone.

The GitHub environment `production` holds these values. Limit the environment to the branch `main`.

| Name | Kind | Value |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | Secret | A custom token, see below |
| `CLOUDFLARE_ACCOUNT_ID` | Secret | The ID of the Cloudflare account |
| `SENTRY_AUTH_TOKEN` | Secret | A Sentry organisation token, for the source maps. Optional |
| `VITE_SENTRY_DSN` | Variable | The Sentry address (DSN) for the app and the server. It is not secret. Optional |
| `VITE_GOOGLE_CLIENT_ID` | Variable | The Google client for the app and the server, see “Backup to Google Drive”. It is not secret. Without it, the app does not offer that backup |
| `VITE_IMPRINT` | Secret | The Impressum: name, street, town and email, each on its own line. The app shows it to everyone. It is a secret only to keep it out of this public repository and its logs. Without it, the app shows no Impressum, and a build with an “Ad” link stops |

The Cloudflare token needs these permissions and no more. Do not use the template “Edit Cloudflare Workers”, which gives more.

| Permission | Resource | For |
| --- | --- | --- |
| Account, Workers Scripts, Edit | The one account | Upload the Worker and the files, custom domain, cron trigger |
| Account, D1, Edit | The one account | Apply migrations |
| Zone, Workers Routes, Edit | The zone `chaser.page` only | `routes` in `wrangler.jsonc` |

The Worker’s own secrets (the push keys and `GOOGLE_CLIENT_SECRET`) stay in Cloudflare. A deploy does not change them.

## First set-up

All nine steps are done. They are needed again only for a new Cloudflare account. Use Node 24. Run all commands in the repository folder.

1. Install the packages: `npm ci`.
2. Log in: `npx wrangler login`.
3. Create the database: `npx wrangler d1 create 52-challenges`.
4. Put the ID that the command prints into `database_id` in `wrangler.jsonc`.
5. Create the tables: `npx wrangler d1 migrations apply 52-challenges --remote`.
6. Build and deploy: `npm run build`, then `npx wrangler deploy`. The first deploy also connects `52.chaser.page` (`routes` in `wrangler.jsonc`). The domain must be in the same Cloudflare account.
7. Create the push keys: `node scripts/vapid-keys.mjs`. Do not save the output in the repository.
8. Set the three secrets. Each command asks for the value:
   - `npx wrangler secret put VAPID_PUBLIC_KEY`
   - `npx wrangler secret put VAPID_PRIVATE_KEY`
   - `npx wrangler secret put VAPID_SUBJECT` (a `mailto:` address or an `https:` URL that the push services can contact)
9. Check: open `/api/health` and `/api/push-key` on `https://52.chaser.page`.

Without the secrets, the app works and reminders answer “not set up”.

For local development, copy `.dev.vars.example` to `.dev.vars`, fill it in, and run `npx wrangler d1 migrations apply 52-challenges --local`.

## Error reports

Errors go to Sentry, organisation `ainabler`, project `52-chaser` (EU region). Three values control this. Without them, the app works and reports nothing. In GitHub, set only `VITE_SENTRY_DSN` and `SENTRY_AUTH_TOKEN`: the deploy job also gives `VITE_SENTRY_DSN` to the server as `SENTRY_DSN`.

| Name | Where | Secret | Effect |
| --- | --- | --- | --- |
| `SENTRY_DSN` | Set by the deploy job. Empty in `wrangler.jsonc`, so that tests report nothing | No | The server reports its own faults, and passes on those of the app |
| `VITE_SENTRY_DSN` | Environment of `npm run build` | No | The settings show “Send error reports”. `SENTRY_DSN` gets the same value |
| `SENTRY_AUTH_TOKEN` | Environment of `npm run build` | Yes | Source maps are uploaded, so reports name the right place in the code |

In the Sentry project, turn on “Prevent Storing of IP Addresses” (Settings, Security & Privacy).

## Private sync

Sync is on since 29 December 2026 (D80). Two switches belong together:

1. `SYNC_ENABLED` in `wrangler.jsonc`: `"true"` lets the server store copies.
2. `PRIVATE_SYNC` in `src/config.ts`: `true` shows “Private sync” in the settings and its section in the privacy text.

To turn sync off, set both to `false` and change the tests that name D80. People can still delete their copy.

Each person has one copy, and a new version replaces the old one. The free plan has 500 MB for the whole database, so the server refuses a new copy above 400 MB and a change above 450 MB (`SYNC_ROOM` in `src/net/contract.ts`, D81). With a paid plan, raise the numbers. If somebody fills the database with made-up copies, delete the ones that were never updated: `DELETE FROM sync WHERE version = 1`. A real phone then makes a new copy after sync is turned off and on again.

## Backup to Google Drive

The app offers this backup (D87) only when both values below are set. The phone sends the file straight to Google. The server only completes the sign-in and stores nothing.

In the [Google Cloud console](https://console.cloud.google.com):

1. Make a project, for example “52 Chaser”. In the API library, turn on “Google Drive API”.
2. Open “Google Auth Platform” and set it up: name `52 Chaser`, a support email, audience “External”. Everyone who connects sees the support email. Google offers only the address of the signed-in account and its Google Groups, so we use a group.
3. In “Branding”, enter the home page `https://52.chaser.page`, the privacy text `https://52.chaser.page/?sheet=privacy` and the authorised domain `chaser.page`.
4. In “Data access”, add the scope `https://www.googleapis.com/auth/drive.file` and no other. It is not a sensitive scope, so Google does not have to verify the app.
5. In “Audience”, publish the app. While its status is “Testing”, only listed people can sign in, and each permission ends after seven days.
6. In “Clients”, make a client of the type “Web application” with the redirect address `https://52.chaser.page/`. The slash at the end is needed.

Then set the two values and deploy again:

1. The secret goes to Cloudflare: `npx wrangler secret put GOOGLE_CLIENT_SECRET`. The command asks for the value. Never put it in the repository.
2. The ID goes to GitHub: `gh variable set VITE_GOOGLE_CLIENT_ID --env production`. The deploy job gives it to the server as `GOOGLE_CLIENT_ID`.
3. Push a commit, or use “Re-run all jobs” on the newest run.

To stop offering the backup, delete the variable and deploy again. The files stay in people’s Drives, and they can load them as normal backup files.

To test it on the computer, add `http://localhost:4173/` as a second redirect address, fill in `.dev.vars`, and run `VITE_GOOGLE_CLIENT_ID=… npm run build`, then `npm run preview`.

## What the server stores

| Data | Content | Deleted |
| --- | --- | --- |
| Reminders | Push address, times, time zone, “quiet until” date, next send time, time of the last contact with the app, failed days in a row and the last of them, hash of the secret | When the person turns reminders off, when the push service says the address is gone (404 or 410) or refuses it on three days in a row, or after 14 months without contact |
| Sync | Sync ID, hash of the token, encrypted blob, version, time of last use | When the person deletes it, or after 12 months without a read or a write |
| Usage counts | One number for each day (UTC) and counter | Not deleted. It holds no personal data |
| Error reports (kept by Sentry, not by our server) | Kind of error, place in the code, app version, browser, and for the server the method and API area. No message, ID, card, text, name or IP address | By Sentry after its retention time |

D1 keeps its own restore history (Time Travel) for up to 30 days. Deleted rows stay in it for that time.

The server stores and logs no IP address and no user agent. The rate limit uses the address, or the network part of an IPv6 address, as a counter key inside Cloudflare. Request logs are off (`observability` in `wrangler.jsonc`). Keep them off.

## Limits

- The cron job runs each minute and sends at most 20 reminders in one run. This fits the free plan. A reminder that waits more than 4 hours is not sent. For more people, use a paid plan and raise `BATCH_SIZE` in `worker/reminders.ts`.
- Each network (an IPv4 address, or the first 64 bits of an IPv6 address) can make 10 writes and 60 other requests in a minute to each API, and send 5 error reports (`ratelimits` in `wrangler.jsonc`).
