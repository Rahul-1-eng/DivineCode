# DivineCode architecture and interview guide

This guide describes the checked-in implementation, not the aspirational full-scale design. Read it with `docs/UPGRADE_PLAN.md` for the verified work and open gaps. In particular, load-test results are not available, Judge0 is not the active execution provider, and some resilience/scaling paths remain opt-in.

## System at a glance

```mermaid
flowchart LR
  Browser[Browser / PWA] -->|HTTPS| Web[Next.js Pages Router]
  Browser -->|REST and Socket.IO| API[Express API + Socket.IO]
  Web -->|NextAuth session / JWT bridge| API
  API -->|Prisma| DB[(PostgreSQL)]
  API -->|jobs and Socket.IO adapter| Redis[(Redis)]
  Worker[Render worker process] -->|BullMQ| Redis
  Worker -->|Prisma| DB
  Worker -->|Socket.IO Redis adapter| Redis
  Worker -->|compile requests| Wandbox[Wandbox execution API]
  API -->|sync fallback| Wandbox
  API -->|AI requests| Models[Claude / Gemini]
  API -->|payments and email| Providers[Payment / SMTP providers]
  Browser -->|live video| Jitsi[Jitsi]
```

### Services and responsibilities

| Component | Responsibility | Main code |
|---|---|---|
| Web app | Next.js 14 Pages Router UI, NextAuth, Monaco, contest/practice/interview pages | `apps/web/pages`, `apps/web/components`, `apps/web/lib` |
| API | Express routes, auth bridge, contest and submission orchestration, Socket.IO server | `apps/api/src/index.ts`, `apps/api/src/routes/v2.ts`, `apps/api/src/routes` |
| Database | Durable users, contests, submissions, ratings, interviews, bookings, and review signals | `prisma/schema.prisma`, `prisma/migrations` |
| Redis | BullMQ transport, Socket.IO cross-instance adapter, and optional short-lived cache/rate-limit keys | `apps/api/src/queues`, API bootstrap |
| Worker | Judge jobs, contest rewards/finalization, external sync, and similarity scans | `apps/api/src/workers` |
| Execution provider | Remote code compilation/execution with a 12-second request timeout | `apps/api/src/modules/judge/judge0Service.ts` |
| AI providers | Interview generation and other AI features, through provider-specific code | `apps/api/src/modules/ai` |

The API and worker are separate Render services in `render.yaml`. The API can start embedded workers when `ENABLE_API_WORKERS=true`; the deployment config sets it to false for the API and true for the worker. `npm run worker:start --workspace apps/api` starts `apps/api/src/workers/runner.ts`, which configures a Redis-backed Socket.IO emitter and starts BullMQ workers. The Socket.IO Redis adapter lets that worker publish room events to API instances without opening another public socket listener.

## Important request and event flows

### Queued contest submission (opt-in)

1. The web client sends a contest submission to the existing `/api/v2` route.
2. The API validates contest membership, creates the submission in PostgreSQL, applies a Redis-backed per-user quota, then enqueues a deterministic BullMQ job.
3. The worker claims the job and calls the execution provider; transient provider errors can be retried by BullMQ.
4. The worker persists verdict/test-result state, recomputes standings, and publishes room events through Socket.IO.
5. The client can receive an owner-authorized `submission:judged` event and polls the owner-checked status endpoint to recover from missed events or reconnects.

This flow is guarded by `ASYNC_SUBMISSIONS_ENABLED`; it is **off by default**. When disabled, the legacy synchronous route remains available. If async enqueue fails, the route keeps the established synchronous behavior. A deployment must enable the flag on both API and worker only after checking Redis, worker health, and a compatible client. `SUBMISSION_SOCKET_EVENTS_ENABLED` separately gates the optional event subscription; status polling is the fallback.

The test harness at `tests/load/submissions.js` describes a 500-VU / 1,000-arrival-per-minute target for isolated infrastructure. It has not been run, so there is no measured throughput or latency claim. Do not run it against production or shared staging data.

### Contest state and standings

Contest/participant/submission records are persisted through Prisma. Standings are recomputed by `apps/api/src/modules/standings/standingService.ts` and cached only where the caller explicitly opts into the short-lived cache. The current freeze rule applies to individual and team standings; finalization refreshes rather than reuses a stale frozen snapshot. Contest reward processing now atomically claims a nullable `Contest.rewardsProcessedAt` marker inside the same transaction as rating/coin writes, so a retried or concurrent finalization cannot award the same contest twice. There is not yet a Redis sorted-set leaderboard, Glicko-2 contest rating, or the full set of requested contest modes.

Contest announcements and clarifications are separately persisted and opt-in through `CONTEST_ANNOUNCEMENTS_ENABLED` plus the web build flag. The API returns at most 50 recent records; only registered participants and the owner can read them, pending questions are private to the asker and owner, and only the owner can publish announcements or answers. See `ContestAnnouncement`/`ContestClarification` and their additive migrations.

`CONTEST_START_NOTIFICATIONS_ENABLED=true` adds in-app notifications through the existing minute-level background cron. A nullable per-contest claim marker is updated in the same transaction as the notification inserts, making the worker idempotent under retry and multiple worker instances. This does not claim delivery through email or push.

Contest Glicko-2 is an independent rating track gated by `CONTEST_GLICKO2_ENABLED`. The existing Elo rating, history entries, and API fields remain unchanged; official contest results update the new Glicko rating/deviation/volatility fields and participant snapshots. An optimistic conditional update prevents concurrent contest reward transactions from overwriting one another; a conflict aborts the transaction so the reward job can retry. Glicko values are not yet used by the public leaderboard.

The duel socket server now resolves account identity from the signed API bridge JWT; client-provided email fields are ignored. Guests can still play but receive no account rating or persisted account reward. Custom duel questions must be approved and inputs are bounded. `DUEL_PERSISTED_RESULTS_ENABLED=true` opts into durable `DuelMatch`/`DuelPlayer` records and transactional duel-rating rewards with a unique room ID; when off, the existing global-rating reward flow remains. Matchmaking and active game state are still process-local, so the Redis Socket.IO adapter does not by itself provide cross-instance matchmaking or reconnect recovery.

`DUEL_RECONNECT_GRACE_ENABLED=true` adds a 20-second reconnect window for authenticated players. A returning socket must present the signed account token and match the active room's user ID; disconnecting beyond the grace period forfeits as before. The client persists the room ID only in tab-scoped session storage, allowing same-tab reload recovery while the API process retains the match. This is not durable state restoration across process restarts or across browser tabs.

### AI interview and scorecard

1. The candidate creates a coin-gated session through `apps/api/src/routes/recruiterRoutes.ts`; candidate profile/resume data informs round openings.
2. Each turn sends the candidate's transcript, optional code snapshot, and optional execution output to `processRecruiterTurn` in `apps/api/src/modules/ai/aiService.ts`.
3. The recruiter engine tries configured providers in order (Claude when enabled/configured, then Gemini), validates the structured result, and persists the candidate/interviewer pair transactionally.
4. The report route computes technical/communication averages from persisted interviewer-turn scores. Narrative output is generated once and cached in `InterviewSession.reportJson`.
5. `interviewSchemas.ts` validates new turn/report payloads and cached reports with Zod. Invalid model output causes provider fallback; invalid cached output is regenerated rather than returned.
6. The report page presents the transcript, per-round metrics, narrative, and a client-generated PDF.

When `AI_INTERVIEW_SCORECARD_ENABLED=true`, the interviewer must also return validated correctness, complexity-reasoning, and communication scores plus a `hintProvided` boolean. These values are persisted to additive nullable columns; `interviewScorecard.ts` computes per-round averages and explicit hint counts. With the flag off, the existing prompt, persisted fields, and response contract remain in effect. Existing turns without these values remain unknown, not zero.

`AI_INTERVIEW_COST_GUARD_ENABLED=true` bounds per-turn request text/code/output and the transcript context passed to the provider. This limits prompt growth but is not a monetary cost cap; provider-side usage budgets and billing alerts are still required for financial controls.

With `AI_INTERVIEW_TURN_IDEMPOTENCY_ENABLED=true`, the web client reuses a UUID for a retry and the API records it with the candidate turn plus the completed response. Replays return that saved response, and the database uniqueness constraint prevents duplicate turn persistence per round/request ID. This protects retries and duplicate writes; simultaneous duplicate requests may still both incur provider inference before one transaction wins.

With `AI_INTERVIEW_RATE_LIMIT_ENABLED=true`, Redis enforces a per-user fixed-window request quota before provider inference. The setting is configurable through `AI_INTERVIEW_TURNS_PER_MINUTE`; if Redis is unavailable, the endpoint fails closed with a service-unavailable response. This reduces abusive request volume but is not a token-aware financial budget.

This is a practice simulation, not an employment decision or an independently calibrated hiring score. It currently does not stream model tokens, synchronize the interview editor with Yjs, enforce a dedicated per-user model-cost budget, or provide embedding-based recommendations.

### Realtime rooms and collaborative editing

The API initializes `@socket.io/redis-adapter` so room events can cross API instances. Examples include duel, live-room, contest, and optional submission events. The team contest editor separately uses Yjs, `y-webrtc`, and `y-monaco` in `apps/web/pages/contests/[id]/problems/[problemId].tsx`; the AI recruiter editor does not use this collaboration path. Submission-room joins are separately gated and verify a signed bridge token against the persisted submission owner. Existing room handlers should be reviewed individually before treating all Socket.IO events as authenticated or authorized; the Redis adapter distributes events but does not itself enforce application permissions.

## Data and deployment map

- Prisma schema is the shared source at `prisma/schema.prisma`; database changes should be additive and deployed through `prisma/migrations`.
- API routes are mounted by `apps/api/src/routes/v2.ts`; the API process and background worker share Prisma and Redis configuration.
- `render.yaml` provisions API, worker, managed Redis, and PostgreSQL. `apps/web/vercel.json` and the web project configuration describe frontend deployment.
- `.env.example` lists local settings. Public `NEXT_PUBLIC_*` flags are compiled into the web build and need a rebuild to change; API flags are runtime environment configuration.
- `GET /health` checks PostgreSQL, Redis, and judge-queue status with bounded timeouts. It reports dependency health; it is not a full metrics dashboard.
- `DEPLOYMENT.md` has the flag-by-flag rollout notes. Use isolated local/staging dependencies for migration, queue, and load validation.

## Scaling and reliability trade-offs

- **Queue before more workers:** asynchronous submission moves long execution out of the request path, but it does not increase the external execution provider's capacity. Measure queue wait, provider latency/errors, database writes, and standings cost before raising worker concurrency.
- **Database remains authoritative:** submission status, verdict, contest records, and interview transcripts are durable in PostgreSQL. Redis caches and notifications are accelerators; polling and stored state support recovery from missed events.
- **Bounded failure behavior:** BullMQ retries transient job failures; exhausted async judge jobs are finalized and recorded in the dead-letter queue. The synchronous fallback preserves compatibility but can increase request latency if enabled traffic exceeds the queue path's ability to operate.
- **No fabricated SLO:** the repository includes a controlled k6 scenario, but no load-test or Lighthouse result has been recorded. The web build currently warns that a 2.44 MB chunk is excluded from PWA precaching.
- **Judge isolation is external:** DivineCode sends code to Wandbox. The current implementation does not prove a DivineCode-managed no-network sandbox or dedicated per-submission container isolation. Do not claim those controls without verifying the provider's current guarantees.

## Interview-ready explanation

> DivineCode is a Next.js and Express/TypeScript monorepo. PostgreSQL through Prisma is the durable source of truth. Redis serves two distinct purposes: BullMQ transports work that should not block API requests, and the Socket.IO adapter distributes room events across API instances. The async contest-submission flow is opt-in and keeps the synchronous route as a compatibility fallback. A separate worker process handles queued judge and contest jobs. The AI interview stores turns and scores transactionally, validates structured model output, and derives the deterministic parts of its report from persisted turns while caching the generated narrative. Current trade-offs are that judging depends on an external execution provider, async submissions and socket verdict events require explicit rollout flags, and we have not yet measured the documented load-test target.

Be ready to explain what has and has not been measured. A strong engineering discussion distinguishes working code, feature flags, external service assumptions, and planned work instead of presenting a roadmap item as a production capability.

## Suggested code-tour order

1. `apps/web/pages/contests/index.tsx` and `apps/web/pages/duel.tsx` for UI recovery and user-facing flows.
2. `apps/api/src/routes/v2.ts` for API compatibility, submission flow, and status polling.
3. `apps/api/src/modules/contests/submissionService.ts` and `apps/api/src/modules/judge/judge0Service.ts` for persistence and execution-provider boundaries.
4. `apps/api/src/queues/queues.ts` and `apps/api/src/workers/index.ts` for BullMQ job identity, retries, and workers; `apps/api/src/workers/runner.ts` for the production worker bootstrap.
5. `apps/api/src/index.ts` for HTTP, Socket.IO, Redis adapter, and health wiring.
6. `apps/api/src/routes/recruiterRoutes.ts`, `apps/api/src/modules/ai/aiService.ts`, and `apps/api/src/modules/ai/interviewSchemas.ts` for AI interview persistence, provider fallback, and validated scorecards.
7. `prisma/schema.prisma`, `docs/scaling.md`, and `docs/UPGRADE_PLAN.md` for data ownership, measured-versus-unmeasured capacity, and remaining work.
