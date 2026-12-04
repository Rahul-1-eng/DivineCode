# DivineCode Deployment Guide

Live URLs:

- Frontend: `https://divinecode-web.vercel.app`
- Backend: `https://divinecode.onrender.com`

This repo is a monorepo with:

- `apps/web` — Next.js frontend for Vercel
- `apps/api` — Express + Socket.IO backend for Render

## Current remaining setup

Google OAuth client ID is ready. Add secrets only in Vercel/Render dashboards, not in GitHub.

## 1. Render backend settings

Render service URL:

```txt
https://divinecode.onrender.com
```

Settings:

- Root directory: `apps/api`
- Build command: `npm install && npm run build`
- Start command: `npm run start`
- Runtime: Node

Set `CLIENT_ORIGIN` to:

```txt
https://divinecode-web.vercel.app
```

## 2. Vercel frontend settings

Vercel URL:

```txt
https://divinecode-web.vercel.app
```

Settings:

- Framework: Next.js
- Root directory: `apps/web`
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
- Interview turn replay protection is opt-in. Apply the additive `20261204213000_add_interview_turn_idempotency` migration and set `AI_INTERVIEW_TURN_IDEMPOTENCY_ENABLED=true` on the API plus `NEXT_PUBLIC_AI_INTERVIEW_TURN_IDEMPOTENCY_ENABLED=true` at web build time. The UI reuses a UUID across retries, and the API stores the matching response with the candidate turn so network retries return the original result rather than persisting the same answer twice. A Redis reservation prevents concurrent requests with the same user/round/request ID from duplicating model inference; simultaneous retries receive a retryable HTTP 409, and abandoned reservations expire after five minutes. Redis must be available when this flag is enabled. Legacy clients without request IDs retain their existing behavior.
- AI interview turns can also be protected with an opt-in per-user Redis fixed-window quota. Set `AI_INTERVIEW_RATE_LIMIT_ENABLED=true` and tune `AI_INTERVIEW_TURNS_PER_MINUTE` (default 10); requests beyond quota receive HTTP 429 with `Retry-After`. If Redis is unavailable, the guarded endpoint returns HTTP 503 rather than allowing AI calls without the configured limit. This rate limit is not a token-based or monetary spend cap.

## 3. Google OAuth redirect URLs

In Google Cloud Console, add:

```txt
https://divinecode-web.vercel.app/api/auth/callback/google
```

Optional local callback:

```txt
http://localhost:3000/api/auth/callback/google
```

## 4. MongoDB Atlas setup

Create a MongoDB Atlas M0 free cluster and database named:

```txt
divinecode
```

Allow network access from Render. For quick setup, allow access from anywhere:

```txt
0.0.0.0/0
```

Create a database user and copy the MongoDB connection string.

## 5. Judge0

Use a public reachable Judge0 endpoint for production. Local Judge0 only works locally.

## Final env values

### Render backend

```env
PORT=4000
CLIENT_ORIGIN=https://divinecode-web.vercel.app
MONGODB_URI=mongodb+srv://Rahul_Kumar_Sahoo:REPLACE_WITH_YOUR_MONGODB_PASSWORD@cluster0.ktysgyz.mongodb.net/divinecode?retryWrites=true&w=majority&appName=Cluster0
MONGODB_DB=divinecode
JUDGE0_URL=https://YOUR_JUDGE0_URL
```

### Vercel frontend

```env
NEXT_PUBLIC_API_BASE_URL=https://divinecode.onrender.com
NEXT_PUBLIC_SOCKET_URL=https://divinecode.onrender.com
NEXTAUTH_URL=https://divinecode-web.vercel.app
NEXTAUTH_SECRET=generate-a-strong-random-secret
GOOGLE_CLIENT_ID=897519233396-vftvn746e5ev146j9uinpng47ka225i4.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-google-client-secret
```

## Local run

```bash
npm install
npm run dev
```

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
