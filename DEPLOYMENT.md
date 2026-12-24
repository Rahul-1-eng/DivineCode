# DivineCode deployment

## V7 rollout

Release the API and web client from the same reviewed commit. The API now grades the daily logic puzzles and interview practice after each submission. V6 clients expect answers in the catalog, so refresh open tabs once both deployments finish. On rollback, restore both services together.

1. Run the unit suite and production builds. Check the integration suite only against an isolated local database. The two practice checks and the home summary need no new database columns.
2. Deploy the API first. Confirm `/api/v2/release` reports contract 7 and includes `practice-grading` and `home-summary`. Redeploy the web project immediately and compare revisions at `/status`.
3. Run `npm run check:production` and check a normal member sign-in, one puzzle, interview feedback, team chat and a private results page. Avoid testing real purchases or sending real OTPs during automation.
4. For a repeatable local measurement, start a disposable API with its test database and run `node tests/integration/home-benchmark.cjs` with the same local environment as the member test. It creates a temporary member with 2,000 submissions, warms each view three times, measures 20 alternating requests per view, and removes the fixtures. Latencies include local HTTP, not a remote network.

## Resolve missing API routes

The web client and API are separate services. A successful Vercel build can coexist with a previous API build. A plain HTML 404 also occurs when a request goes to the wrong host. A private resource can legitimately return a JSON 404.

1. Open browser developer tools, select Network, then build a set on Daily Practice. Inspect only the request URL, method and status. Keep cookies, form contents and authorization headers private.
2. Confirm the public origin of the existing Render API. For this project the expected request is `POST https://divinecode-xbfb.onrender.com/api/v2/training/plan`. The hostname must be your API service. A request to the Vercel web host usually means the public API variable was missing when it built. Repeated path prefixes indicate a bad origin.
3. In the existing Render API and worker, check the linked repository, branch, root, build and last successful commit. For the release before V6 the merged main commit was `60b3dab`. Use the intended current main revision for production. Resolve build and migration failures before using Manual Deploy. No new paid service is necessary for an existing stack.
4. Confirm API health and routes first. Update production environment values in Vercel, then redeploy the web project. Hard refresh an existing tab and sign in again. If preview access shows a Vercel sign-in page, use the production origin or an authorised preview account. Keep preview access controls enabled.
5. Run `npm run check:production` from the V7 checkout. It uses public endpoints, empty inputs and no credentials. Set `CHECK_API_ORIGIN` and `CHECK_WEB_ORIGIN` only if your HTTPS origins differ. The release probe requires V6. Earlier builds can still pass individual route checks.

| Observation | Interpretation and action |
| --- | --- |
| `GET /health` returns 200 | Database, Redis and queue calls responded. Check worker execution separately. |
| `GET /health` returns 404 | Check `HEALTH_ENDPOINT_ENABLED`, target host and deployed commit. |
| `GET /api/v2/release` returns contract 7 | In V7 compare the API revision with the intended build. The browser at `/status` displays the actual target and web revision. |
| 400 on the empty training plan, 401 for anonymous results, mentor, résumé and interview requests | The validators and authentication handlers are reachable. This does not exercise providers. |
| 401 on a signed-in request | Check the session, matching signing secret and shared database. Try a fresh login. |
| 403 | Check account restrictions or role. An ordinary candidate does not need admin privileges. |
| 404 on multiple service routes | Check the target, API release, root and start command. A single missing contest may be private or deleted. |
| 429 or 503 | Respect the cooldown or inspect dependency health, worker logs and provider availability. |

## 1. Render backend settings

Use the repository root for both services. Leave the Render Root Directory field blank so the workspace lockfile, Prisma schema and migrations are available. Check the existing service settings even when `render.yaml` is present.

| Setting | Value |
| --- | --- |
| Branch | `main` for production after review |
| Build | `npm ci --include=dev && npm run build --workspace apps/api` |
| API pre-deploy | `npm run prisma:deploy` |
| API start | `npm run start --workspace apps/api` |
| API health | `/health` |
| Background worker start | `npm run worker:start --workspace apps/api` |

Back up PostgreSQL before changing production. Check `npx prisma migrate status` against the intended database. For a previously managed database with a migration history, apply pending migrations once before activating new processes. If the service has no pre-deploy hook, run the migration from a trusted release environment. A database originally created with db push may require an audited baseline. Stop on drift or migration errors. Do not reset the database or mark unknown migrations as applied.

The API and worker require the same PostgreSQL, Redis, signing and job secrets. Disable in-process workers only when a separate worker actually runs. If `AI_QUEUE_ENABLED=true`, start the AI worker with `npm run worker:ai --workspace apps/api` and configure its provider. Keep build-time and runtime environments separate from untrusted previews.

## 2. Vercel frontend settings

Vercel URL:

```txt
https://divine-code-web.vercel.app
```

Settings:

- Framework: Next.js
- Root directory is `apps/web`. Include source files outside this root in the build because the incident engine is shared with the API.
- Build command: `npm run build`
- Set `NEXT_PUBLIC_SITE_URL` to the canonical public frontend origin. `NEXT_PUBLIC_ROUTE_SEO_ENABLED=true` enables route-aware titles, descriptions, canonical URLs, robots directives, and Open Graph/Twitter metadata; set it to `false` to use the previous shared homepage metadata across routes.
- The homepage contest/duel/AI-interviewer flagship card order is controlled by `NEXT_PUBLIC_HOME_FLAGSHIP_HIERARCHY_ENABLED` (default `true`); set it to `false` to restore the previous feature-card order.
- The homepage "Live now" contest strip reads the existing contest listing API and includes only scheduled/running/frozen contests whose start and end times contain the current time. It is disabled by default; set `NEXT_PUBLIC_HOME_LIVE_CONTESTS_ENABLED=true` to enable it.
- The homepage ambient background uses lightweight CSS gradient glows and a subtle grid (no WebGL renderer). It respects reduced-motion settings and can be disabled at build time with `NEXT_PUBLIC_AMBIENT_BACKGROUND_ENABLED=false`.
- Contest announcements and clarifications are opt-in. Set `CONTEST_ANNOUNCEMENTS_ENABLED=true` on the API and `NEXT_PUBLIC_CONTEST_ANNOUNCEMENTS_ENABLED=true` at web build time, then apply the additive `20261204203000_add_contest_announcements` and `20261204210000_add_contest_clarifications` Prisma migrations. Owners can publish bounded announcements and answer participant questions; registered participants can read and refresh the latest 50 announcements and public answers, while pending questions are visible only to their author and the owner. The feature remains hidden and its API endpoints return 404 when disabled.
- Contest start notifications are opt-in. Apply `20261204220000_add_contest_start_notification_marker` and set `CONTEST_START_NOTIFICATIONS_ENABLED=true` on the worker process. The existing minute-level worker checks eligible scheduled contests and atomically claims each notification marker with the participant notifications in one database transaction. A notification is not sent to external email/push services.
- Contest Glicko-2 ratings are opt-in. Apply `20261204211000_add_contest_glicko2_ratings` and set `CONTEST_GLICKO2_ENABLED=true` on the worker process. Rated contests calculate a separate rating using official competitors' ranks, persist before/after snapshots, and keep the existing Elo fields and history untouched. The user fields use the conventional 1500/350/0.06 initial rating, deviation, and volatility; this first iteration does not change the existing leaderboard's rating basis.
- Pre-contest Glicko-2 estimates are separately opt-in: set `CONTEST_GLICKO2_PREVIEW_ENABLED=true` on the API and `NEXT_PUBLIC_CONTEST_GLICKO2_PREVIEW_ENABLED=true` at web build time, in addition to the rating flag. Registered solo users can see an estimate for a chosen finishing rank before a scheduled rated contest. Other official entrants are simulated in current rating order; team contests are not supported, and the estimate is not an official prediction or result.
- Contest standings can additionally maintain a Redis sorted-set rank index with `CONTEST_STANDINGS_SORTED_SET_ENABLED=true` on the API. It is rebuilt atomically from the existing standings result and mirrors freeze/unfreeze behavior; the established database response remains the fallback if the key is missing or Redis is unavailable. This is a read-order/index slice, not cross-instance matchmaking or a separate freeze-control API.
- Personal contest history is opt-in. Set `CONTEST_HISTORY_ENABLED=true` on the API and `NEXT_PUBLIC_CONTEST_HISTORY_ENABLED=true` at web build time. The authenticated endpoint returns only the signed-in user's finalized official participation snapshots, with cursor pagination; existing contest routes are unchanged. Existing standings and rating snapshots are historical values, and no inferred result is added when a snapshot was never saved.
- Public contest ranklists are separately opt-in. Set `CONTEST_RANKLIST_ENABLED=true` on the API and `NEXT_PUBLIC_CONTEST_RANKLIST_ENABLED=true` at web build time. Only finalized contests are returned, with official contestants' display names, standings, and persisted rating snapshots; emails and account IDs are not selected. Cursor pages are capped at 50 rows.
- The global leaderboard's Redis sorted-set index is opt-in. Enable `LEADERBOARD_PAGINATION_ENABLED=true` and `LEADERBOARD_SORTED_SET_ENABLED=true` on the API. It indexes global rating order for cursor pages, retrieves the existing user/count response shape from PostgreSQL, uses a 30-second TTL, and falls back to the existing database ordering if Redis is unavailable or the index is inconsistent. Rating changes invalidate the index when this flag is enabled; new-user visibility is bounded by the index TTL.
- Owner-controlled manual scoreboard freeze/unfreeze is opt-in. Set `CONTEST_SCOREBOARD_CONTROLS_ENABLED=true` on the API and `NEXT_PUBLIC_CONTEST_SCOREBOARD_CONTROLS_ENABLED=true` at web build time. An explicit unfreeze overrides the contest's scheduled freeze until finalization. The freeze timestamp and override are persisted, each change is audited, and standings are recomputed immediately; with the flag disabled, scheduled freeze behavior is unchanged.
- Production API and web authentication require a configured `NEXTAUTH_SECRET`; the development-only fallback is rejected in production. Set the same strong secret in the web and API environments as documented below.
- Persistent duel result records and transactional Elo rewards are opt-in through `DUEL_PERSISTED_RESULTS_ENABLED=true` on the API. This uses the existing `DuelMatch`/`DuelPlayer` tables and enforces a unique match room record to prevent duplicate result rewards. Keep the flag off to retain the legacy global-rating reward behavior. Authenticated duel sockets obtain identity through the web API-token bridge; clients must not send account email as proof of identity.
- Duel reconnection grace is opt-in through `DUEL_RECONNECT_GRACE_ENABLED=true` on the API. Authenticated players get up to 20 seconds to reconnect to a still-running in-memory match; if they do not return, the existing forfeit result path runs. The web client stores the active room ID in tab-scoped session storage, so a full page reload in the same tab can resume; process restarts and opening a different tab are not recoverable.
- The AI interview rubric is opt-in. Apply the additive `20261204212000_add_interview_scorecard` migration and set `AI_INTERVIEW_SCORECARD_ENABLED=true` on the API. New turns then receive validated correctness, complexity-reasoning, communication, and explicit hint-provided signals; completed interview telemetry displays averages and hint counts. Existing turns remain nullable/unknown, and the original response and scoring fields stay unchanged when the flag is off.
- To bound interview prompt growth, set `AI_INTERVIEW_COST_GUARD_ENABLED=true` on the API. The turn endpoint then limits candidate text to 4,000 characters, code to 4,000, execution output to 1,200, and provider history to the latest 12 turns at 1,200 characters each; oversized requests return HTTP 413 before inference. This is an input-size guard, not a financial cost cap or a substitute for provider billing alerts.
- Interview turn replay protection is enabled by default. Apply the additive `20261204213000_add_interview_turn_idempotency` migration and set `AI_INTERVIEW_TURN_IDEMPOTENCY_ENABLED=true` on the API plus `NEXT_PUBLIC_AI_INTERVIEW_TURN_IDEMPOTENCY_ENABLED=true` at web build time. The UI reuses a UUID across retries, and the API stores the matching response with the candidate turn so network retries return the original result rather than persisting the same answer twice. A Redis reservation prevents concurrent requests with the same user/round/request ID from duplicating model inference; simultaneous retries receive a retryable HTTP 409, and abandoned reservations expire after five minutes. Redis must be available when this flag is enabled. Legacy clients without request IDs retain their existing behavior.
- AI interview turns use a per-user Redis quota by default. Set `AI_INTERVIEW_RATE_LIMIT_ENABLED=true` and tune `AI_INTERVIEW_TURNS_PER_MINUTE` (default 10); requests beyond quota receive HTTP 429 with `Retry-After`. If Redis is unavailable, the guarded endpoint returns HTTP 503 rather than allowing AI calls without the configured limit. This rate limit is not a token-based or monetary spend cap.

## 3. Google OAuth redirect URLs

In Google Cloud Console, add:

```txt
https://divine-code-web.vercel.app/api/auth/callback/google
```

Optional local callback:

```txt
http://localhost:3000/api/auth/callback/google
```

## 4. Environment values

Set these in the appropriate service dashboard. Replace every placeholder. Use the actual API origin if you own a different service. Public variables are visible to the browser.

### Render API and worker

```dotenv
NODE_ENV=production
CLIENT_ORIGIN=https://divine-code-web.vercel.app
DATABASE_URL=<PostgreSQL connection>
REDIS_URL=<Redis connection>
NEXTAUTH_SECRET=<same strong secret as the web app>
JUDGE_WORKER_SECRET=<private job secret>
CRON_SECRET=<private scheduler secret>
HEALTH_ENDPOINT_ENABLED=true
JUDGE0_FALLBACK_ENABLED=false
GEMINI_API_KEY=<server-only provider credential>
FAST2SMS_API_KEY=<server-only SMS credential>
BENEFIT_SECRET=<stable private random key for phone claims>
```

Keep `BENEFIT_SECRET` stable across replicas, redeploys and signing-key changes. Without it, the signing key derives the phone identifiers. Changing the derivation key without a migration breaks duplicate detection for previously deleted identities. Omit an unused provider variable entirely. Placeholder values can appear configured while being invalid.

Optional alternate execution is disabled by default; see [V25 Judge0 fallback](docs/V25_JUDGE_FALLBACK.md) before configuring any additional provider.

### Gemini access and rotation

Create a dedicated Gemini key in [Google AI Studio](https://aistudio.google.com/api-keys) for each environment. Keep it in Render's Environment settings on the server that contacts Google. Never add credentials to source control, chat, build arguments or public web variables. A Gemini key is separate from the Google sign-in client credentials.

- Direct mode (default) — set `GEMINI_API_KEY` on the API and on any background process that directly calls Gemini.
- Queued mode — start `npm run worker:ai --workspace apps/api` with the key and shared Redis. Set `AI_QUEUE_ENABLED=true` on API and job producers. They can run without the key. Keep `AI_MODEL` consistent across services.
- For a planned rotation, `GEMINI_API_KEYS` accepts a comma-separated list in priority order. The single key and legacy `AI_API_KEY` are appended if present. Remove obsolete entries from every configured list. [Google rate limits](https://ai.google.dev/gemini-api/docs/rate-limits) apply per project. Extra keys in a project share that quota.
- To add backups without editing any existing secret, create `GEMINI_BACKUP_API_KEYS` in Render on the Gemini caller. Separate entries by commas or newlines. They run after `GEMINI_API_KEYS`, `GEMINI_API_KEY` and `AI_API_KEY`. The first occurrence of each credential wins. Leave the backup variable empty to retain the original configuration. V6 and earlier ignore this additional variable.
- Keep `GEMINI_ROUND_ROBIN=false` for primary-first failover. Set it to `true` on the Gemini caller only if you want to rotate the starting slot across **all** keys, including backups. Each process has its own cursor and cooldowns. Limits shared by a Google project still apply.
- A résumé review may request one replacement response for malformed JSON or an invalid rubric. Both attempts share the 45 second budget. A provider error or blocked response ends the review immediately.
- Choose **Save only** when staging the backup list before a compatible release. Deploy the compatible build to activate it. Check access and test a synthetic request. To remove only these backups, clear the backup variable and redeploy. Avoid copying credentials into the web app, a support message, or a screenshot.
- A quota response pauses the affected model for that credential. An authentication failure pauses that credential across models. HTTP 403, malformed prompts and server errors do not cause retries with every credential. Each request shares one time budget across all keys.
- If a credential was exposed, follow [Google’s rotation guidance](https://ai.google.dev/gemini-api/docs/api-key), revoke it and review project usage. Never keep it as a fallback.

After building the API, run `npm run check:gemini` from the repository root in the environment of the server holding the credential. It requests only model metadata, prints results by position and exits nonzero if any check fails. It sends no prompts. A pass confirms metadata access and advertised generation support. Test a synthetic prompt separately to verify inference. A 401 or 403 calls for checking credentials and restrictions, a 404 for checking `AI_MODEL`, and a 429 for reviewing project limits. Web route errors such as a missing `/health` require the separate deployment checks above.

### Vercel

```dotenv
NEXT_PUBLIC_SITE_URL=https://divine-code-web.vercel.app
NEXT_PUBLIC_API_BASE_URL=https://divinecode-xbfb.onrender.com
NEXT_PUBLIC_SOCKET_URL=https://divinecode-xbfb.onrender.com
NEXTAUTH_URL=https://divine-code-web.vercel.app
NEXTAUTH_SECRET=<same strong secret as the API>
GOOGLE_CLIENT_ID=<your OAuth client ID>
GOOGLE_CLIENT_SECRET=<your OAuth secret>
```

## Local review

Use the [Windows and verification guide](docs/DIVINECODE_V6_REVIEW.md) for an isolated setup.

## Phase 0 reliability options

- Set `HEALTH_ENDPOINT_ENABLED=true` on Render to expose `GET /health`. It reports database, Redis, and judge-queue connectivity without returning exception details; a failed dependency returns HTTP 503. Set it to `false` to disable the endpoint.
- Set the Vercel build-time variables `NEXT_PUBLIC_PHASE0_RECOVERY_ENABLED=true` and `NEXT_PUBLIC_ENABLE_GUEST_DEMOS=true` to enable bounded retries, actionable recovery states, sample problems/contest, and the local bot duel. Set either to `false` to disable its corresponding UI. Rebuild the frontend after changing these public variables.
- To keep an API instance warm, add the GitHub Actions repository secret `API_HEALTH_URL` with the full `/health` URL. The optional scheduled workflow pings it every ten minutes; it skips cleanly when the secret is not configured.
- The additive BullMQ submission path is opt-in: set `ASYNC_SUBMISSIONS_ENABLED=true` on the API and worker only after the worker and compatible frontend are deployed and Redis is healthy. It queues eligible contest submissions, returns the existing submission fields plus queue metadata, limits each user to `SUBMISSION_RATE_LIMIT_PER_MINUTE` submissions per minute, and exposes owner-only `GET /api/v2/submissions/:id/status`. If enqueue fails, clients retain the existing synchronous judge path. Older clients that call the synchronous route for an already queued job are served its current result rather than starting a duplicate judge run. Leave the flag unset/false to keep current behavior.
- The Render worker command (`npm run worker:start --workspace apps/api`) starts `apps/api/src/workers/runner.ts`, which enables the BullMQ worker bundle and joins the Socket.IO Redis adapter for cross-process room events. Keep `ENABLE_API_WORKERS=false` on the API when using this separate worker service; set it true only if intentionally running duplicate worker bundles in the API process.
- Optional queued verdict Socket.IO notifications require `SUBMISSION_SOCKET_EVENTS_ENABLED=true` on the API and `NEXT_PUBLIC_SUBMISSION_SOCKET_EVENTS_ENABLED=true` on the Vercel build. The API verifies the bridge JWT and submission ownership before joining a room; clients still poll status as a reconnect and missed-event fallback. Both flags default to false.
- Cursor pagination on `GET /api/v2/leaderboard` is opt-in with `LEADERBOARD_PAGINATION_ENABLED=true`. Requests may pass `limit` (1–100) and `cursor` (the last user ID); the response remains the existing JSON array and exposes the next cursor in the `X-Next-Cursor` response header when another page exists. The flag defaults to false, preserving the existing first-100 response.
- The homepage and top-100 leaderboard may use short-lived Redis snapshots when `LEADERBOARD_CACHE_ENABLED=true`. Snapshots expire after 30 seconds and rating updates invalidate them; Redis read/write failures are logged and fall back to PostgreSQL. This flag defaults to false.
- The public community problem list can use a 60-second Redis cache with upload/edit/delete invalidation by setting `PROBLEM_LIST_CACHE_ENABLED=true`. Redis failures are logged and the handler falls back to the existing PostgreSQL query; the flag defaults to false.
- Public user profile responses can use a 30-second Redis cache by setting `PROFILE_CACHE_ENABLED=true`. Username changes, external-handle updates, and rating refreshes invalidate the affected profile; submissions and contest history can remain cached for at most 30 seconds. Redis errors fall back to PostgreSQL, and the flag defaults to false.
- The admin plagiarism scanner can use the additive winnowing fingerprint algorithm and persist candidate scores when `SIMILARITY_REVIEW_ENABLED=true`. It is off by default; the existing scanner stays available. Admins can load pending stored signals, mark them reviewed, dismiss them, or reopen them; these review states do not trigger penalties.
