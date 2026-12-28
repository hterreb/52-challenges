# Deploy

> summary: How a person deploys 52 Chaser to Cloudflare: D1 database, migrations, VAPID keys, secrets, and what the server stores and for how long.
> The app runs at `52.chaser.page`. Nothing is deployed automatically.

## Steps

Use Node 24. Run all commands in the repository folder.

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

Steps 1 to 6 were done on 28 December 2026. For an update, repeat step 6. If there is a new file in `worker/migrations`, do step 5 first.

## Error reports

Errors go to Sentry, organisation `ainabler`, project `52-chaser` (EU region). Three values control this. Without them, the app works and reports nothing.

| Name | Where | Secret | Effect |
| --- | --- | --- | --- |
| `SENTRY_DSN` | `vars` in `wrangler.jsonc` | No | The server reports its own faults, and passes on those of the app |
| `VITE_SENTRY_DSN` | Environment of `npm run build` | No | The settings show “Send error reports”. Use the same value as `SENTRY_DSN` |
| `SENTRY_AUTH_TOKEN` | Environment of `npm run build` | Yes | Source maps are uploaded, so reports name the right place in the code |

In the Sentry project, turn on “Prevent Storing of IP Addresses” (Settings, Security & Privacy).

## Private sync

Sync is off: `SYNC_ENABLED` is `"false"` in `wrangler.jsonc`. Do not set it to `"true"` before a legal review (D14).

## What the server stores

| Data | Content | Deleted |
| --- | --- | --- |
| Reminders | Push address, times, time zone, next send time, hash of the secret | When the person turns reminders off, or the push service says the address is gone (404 or 410) |
| Sync | Sync ID, hash of the token, encrypted blob, version, time of last use | When the person deletes it, or after 12 months without a read or a write |
| Usage counts | One number for each day (UTC) and counter | Not deleted. It holds no personal data |
| Error reports (kept by Sentry, not by our server) | Kind of error, place in the code, app version, browser, and for the server the method and API area. No message, ID, card, text, name or IP address | By Sentry after its retention time |

D1 keeps its own restore history (Time Travel) for up to 30 days. Deleted rows stay in it for that time.

The server stores and logs no IP address and no user agent. The rate limit uses the address as a counter key inside Cloudflare. Request logs are off (`observability` in `wrangler.jsonc`). Keep them off.

## Limits

- The cron job runs each minute and sends at most 20 reminders in one run. This fits the free plan. A reminder that waits more than 4 hours is not sent. For more people, use a paid plan and raise `BATCH_SIZE` in `worker/reminders.ts`.
- Each client address can make 60 requests in a minute to each API (`ratelimits` in `wrangler.jsonc`).
