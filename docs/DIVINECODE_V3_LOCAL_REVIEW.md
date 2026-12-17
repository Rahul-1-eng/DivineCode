# DivineCode V3 local review

## Start a separate checkout on Windows

Run these commands from the existing repository in PowerShell. This checks out the published review commit in a separate directory. The original branch and any uncommitted changes stay in place. Pick another unused directory if `DivineCode-check` already exists.

```powershell
git fetch origin
git worktree add --detach ..\DivineCode-check origin/divinecode-v3-review
Set-Location ..\DivineCode-check
git log -1 --oneline
npm ci
```

Use a recent Node.js 22 or 24 installation and Docker Desktop with Linux containers. Stop any existing local application using ports 3000 or 4000. The following commands create separate local data services on ports 55432 and 56379. If a name or port is already taken, choose unused ones and update the URLs below. On later runs, restart your existing review containers with `docker start dc-review-db dc-review-redis` and reuse the environment settings.

```powershell
docker run -d --name dc-review-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=divinecode_review -p 127.0.0.1:55432:5432 postgres:16-alpine
docker run -d --name dc-review-redis -p 127.0.0.1:56379:6379 redis:7-alpine
docker exec dc-review-db pg_isready -U postgres -d divinecode_review
docker exec dc-review-redis redis-cli ping
```

Wait for PostgreSQL to report that it is accepting connections and Redis to return PONG. Keep the following commands together in the same PowerShell session. Use only the disposable local database for this review. Avoid copying old environment files, which can override these settings.

```powershell
$env:DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:55432/divinecode_review?schema=public'
$env:REDIS_URL = 'redis://127.0.0.1:56379'
$env:NEXTAUTH_URL = 'http://localhost:3000'
$env:NEXTAUTH_SECRET = node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
$env:ENABLE_API_WORKERS = 'true'
npm run prisma:generate
npm run prisma:deploy
npm run typecheck
npm run test:unit
npm run dev
```

Open [API health](http://localhost:4000/health), [sign in](http://localhost:3000/signin), [daily practice](http://localhost:3000/training) and the [contest builder](http://localhost:3000/contests/create). Test the guest session first. Google sign-in requires your own Google client configuration and a matching redirect URL. Use the same local NextAuth secret for both processes. Keep real provider keys out of Git.

## Run the browser and contest checks

Keep the development server running. In a second terminal in the new checkout, run the following commands. The browser tests include mock APIs. The integration test creates temporary players and contests, inserts fixture submissions and triggers the real local scheduling worker. It can also process other due contests in that database, so use an isolated instance.

```powershell
npx playwright install chromium
npm run test:e2e
$env:DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:55432/divinecode_review?schema=public'
$env:REDIS_URL = 'redis://127.0.0.1:56379'
$env:DIVINECODE_TEST_DATABASE = 'disposable'
$env:TEST_CONTEST_WORKER = 'true'
node tests/integration/training.cjs
```

Stop the dev server with Ctrl+C before running `npm run build` in the first terminal. Use `docker stop dc-review-db dc-review-redis` when finished.

## Check the results

- The builder selects rated by default. Uncheck it for practice. Direct API clients should send a boolean `isRated`. Omitting the field keeps the previous API default of unrated.
- Join with two official accounts in addition to the organizer. Compare the contest room, final result, profile history and leaderboard after pending submissions finish. Two equally rated players starting at 1200 with a decisive result should finish at 1216 and 1184. A lone entrant can finish with zero change. Team members share the team rank, with personal solves counted separately. Pending entries, observers and organizers outside a team are excluded.
- Keep the scheduler running for automatic start and finish. An existing `ENABLE_API_WORKERS=false` disables the embedded worker. Use a single scheduler setup for this check. A completed payout is not automatically recalculated. Historical changes need a separate reconciliation against saved standings and rating history.
- Compare light, dark and system modes in Appearance. Check the dynamic scenery and the reduced-motion switch. Save a daily practice set, revisit it, copy its link and explicitly import it into a draft. Saved plans and reviews live in this browser. Codeforces catalog availability and refresh times depend on the upstream service.
- Before deployment, back up the target database and rehearse migrations on a staging copy. The additive schema migration restores missing tables and indexes for fresh installations. A pre-existing database can have different schema drift.
- Use the load script in `tests/load/submissions.js` only against local or staging services. Measure latency, throughput, errors, queue age and database utilization under realistic traffic.

## What changed

- Server-side bearer validation and database-backed identity/role/banned-account checks; untrusted identity headers removed; signed short-lived Google synchronization assertion.
- Authenticated contest, chat, voice, submission, and notifications rooms; account-scoped practice workspace; renewable socket token. Existing peer-to-peer/Yjs/Jitsi integrations need further security validation.
- Public testcase allowlist, sanitized problem HTML, external import HTTPS host allowlist and no redirects, image upload restrictions. Rated contests disallow hidden testcase hints; the original unrated hint feature remains.
- Atomic conditional coin credit, SMS-only phone verification, cooldown and OTP attempt limit.
- Scheduled contest transitions, pending-judgment finalization gate and retries. Solo standings aggregate correctly; redundant direct judging increments removed; normalized multiplayer Elo and guarded concurrent reward updates.
- No acceptance without validated tests; no acceptance when the grading budget expires; redact hidden execution output. Custom contest problems require organizer-reviewed tests. Existing AI-derived datasets need manual review before use in rated contests.
- Select-only standings/reward queries and indexes for scheduler/pending judgments; existing Redis sorted-set and queue functionality retained.
- AI mock interview now reports unavailable evaluations instead of invented scores, includes typed answer fallback, and labels the simulated interviewer. Jitsi prejoin, muted defaults, retry/status.
- Project Mentor: task-specific AI plan, analogies, system map, checklists, milestones, narrated explanations, video-search links, exercises, tests, browser-local account-scoped progress, three guidance styles.
- Theme background and global focus styles, selected broken API integrations, local scripts, deployment settings, unit regression tests and Playwright smoke specs.

## Review before merging

1. Sign up/login, Google verified-email sync, sign-out, banned-account denial, existing account ownership, credential recovery. Password-recovery redesign is not included.
2. Create solo/team contests with a short start/end window. Submit wrong answers, then accepted answers and repeat accepted submissions. Compare DB standings, ranking ties, score, rewards and ratings; test concurrent finalization, freeze/unfreeze, retries and offline submissions. Do not run rated contests until verified independently.
3. Check sample versus hidden output, MCQ answers, malicious markup, invalid proxy URLs, and cross-account room access. Legacy response paths and peer-to-peer room access need a broader penetration audit.
4. Use two accounts to test team/lobby chat, notification isolation, editor sync, voice signaling, reconnect and long-lived token refresh. Public Jitsi is not a private authenticated conferencing system; configure a secure hosted/self-managed service before sensitive recruiter calls.
5. Test AI recruiter three rounds, reload active session, mock interview text/voice fallback, real compiler output, unusable provider keys, and quota. AI ratings remain practice feedback, not verified hiring outcomes.
6. Test Project Mentor on beginner/advanced topics in all three modes, narrow/wide screens, session changes, malformed provider output, retries and provider absence. Narration uses browser speech; video links are learning searches, not generated videos. Plans are stored on this browser only.
7. Test sandbox payment and OTP duplicate attempts; reconcile payment records before production.
8. Inspect all existing pages, especially mobile layout, dark/light theme, keyboard navigation, real provider integration and accessibility.

## Remaining V3 scope

Distributed duel state and matchmaking, truly incremental Redis standings with reconciliation, AI/judging queue separation, end-to-end load testing, secure conferencing/ TURN, improved authoring workflow for AI drafts and reference-solution validation, personalized DSA mastery, private college clubs, verified external profiles, full page accessibility/hydration audit, persistent synced project mentor plans, generated or curated images/video lessons, and full recovery/transactional payment reconciliation. Treat these as follow-on work, not implemented features.
