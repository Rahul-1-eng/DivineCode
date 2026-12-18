# DivineCode V4 local review

## Start a separate checkout on Windows

Run these commands from the existing repository in PowerShell. This checks out the published review commit in a separate directory. The original branch and any uncommitted changes stay in place. Pick another unused directory if `DivineCode-V4` already exists.

```powershell
git fetch origin
git worktree add --detach ..\DivineCode-V4 origin/divinecode-v4-review
Set-Location ..\DivineCode-V4
git log -1 --oneline
npm ci
```

Use a recent Node.js 22 or 24 installation and Docker Desktop with Linux containers. Stop any existing local application using ports 3000 or 4000. The following commands create separate local data services on ports 55434 and 56381. If a name or port is already taken, choose unused ones and update the URLs below. On later runs, restart your existing review containers with `docker start dc-v4-db dc-v4-redis` and reuse the environment settings.

```powershell
docker run -d --name dc-v4-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=divinecode_v4 -p 127.0.0.1:55434:5432 postgres:16-alpine
docker run -d --name dc-v4-redis -p 127.0.0.1:56381:6379 redis:7-alpine
docker exec dc-v4-db pg_isready -U postgres -d divinecode_v4
docker exec dc-v4-redis redis-cli ping
```

Wait for PostgreSQL to report that it is accepting connections and Redis to return PONG. Keep the following commands together in the same PowerShell session. Use only the disposable local database for this review. Avoid copying old environment files, which can override these settings.

```powershell
$env:DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:55434/divinecode_v4?schema=public'
$env:REDIS_URL = 'redis://127.0.0.1:56381'
$env:NEXTAUTH_URL = 'http://localhost:3000'
$env:NEXTAUTH_SECRET = node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
$env:ENABLE_API_WORKERS = 'true'
$env:CONTEST_INCREMENTAL_ENABLED = 'true'
$env:CONTEST_STANDINGS_SORTED_SET_ENABLED = 'true'
npm run prisma:generate
npm run prisma:deploy
npm run typecheck
npm run test:unit
npm run dev
```

Open [API health](http://localhost:4000/health), [sign in](http://localhost:3000/signin), [daily practice](http://localhost:3000/training) and the [contest builder](http://localhost:3000/contests/create). Test the guest session first. Google sign-in requires your own Google client configuration and a matching redirect URL. Use the same local NextAuth secret for both processes. Keep real provider keys out of Git.

## What to check first

1. Register two separate test users in different browser profiles. A member-hosted rated round now uses community Elo, initially 1200. An administrator or problem setter can host an official rated contest. A solo organizer who is outside the field does not receive a rating. Add two competing accounts, separate from a noncompeting organizer.
2. Open the contest as a competitor. Observe the live estimate and try the hypothetical finish slider. The estimate refreshes on standings events and every 20 seconds while visible. The chart covers this visit. A frozen board hides estimates and pending verdicts delay the final result. The slider does not update the database.
3. Finalize the round. Check the notification, profile, standings and scorecard. A win between equally rated solo opponents yields +16 and −16. Ties count as half a win, team members are excluded from each other’s comparisons and the minimum rating is 100. With no opponents or a result near expectation, the rating can stay unchanged. Unrated contests do not change Elo. Existing contests retain their original rating rules. This migration does not replay past contests.
4. Open the scorecard and move through the latest 120 personal verdicts. The point total is separate from the coin change. Retry missed public Codeforces problems in [daily practice](http://localhost:3000/training). Availability depends on the external catalog.
5. Pick a topic and target, choose a practice coach, set a timer and save notes. Use the account copy controls to save or restore progress. A stale write prompts a reload. A local editor draft belongs to that browser. Use your own device for sensitive code.
6. Create a [coding club](http://localhost:3000/clubs), join using another test account and post a practice set. Replace the invite code and check that the old one fails. Challenges live inside the club. A separate contest draft follows standard contest visibility.
7. Try the light, dark and system modes and choose a landscape. Automatic scenery follows local time and fixed calendar dates. Monsoon, Diwali lights and Holi colours are manual choices. Motion respects reduced motion settings.
8. Open [Project Mentor](http://localhost:3000/project-mentor) and generate a project with a configured Gemini provider. The overview plays through the goal, analogy, architecture and milestone checks. WebM export records only the canvas, silently, in real time. Text-to-speech is separate. Keep the tab open until download.
9. On the [recruiter page](http://localhost:3000/recruiter), inspect the recent sessions and resume one. New sessions retain their own resume profile. Try the private drawing pad and the optional camera and microphone check. Configure an approved Jitsi host before using real candidate data.

## Repeat the local tests

Keep the API and web server running. In a second terminal in the V4 directory, run the following with the same disposable services. The integration fixtures create accounts and contests, insert verdicts and trigger the scheduling worker. The worker can process other contests on that database. The benchmark creates and removes 500 synthetic accounts.

```powershell
$env:DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:55434/divinecode_v4?schema=public'
$env:REDIS_URL = 'redis://127.0.0.1:56381'
$env:DIVINECODE_TEST_DATABASE = 'disposable'
$env:TEST_CONTEST_WORKER = 'true'
$env:CONTEST_INCREMENTAL_ENABLED = 'true'
$env:CONTEST_STANDINGS_SORTED_SET_ENABLED = 'true'
$env:TEST_INCREMENTAL = 'true'
npm run build --workspace apps/api
node tests/integration/training.cjs
node tests/integration/contest-benchmark.cjs
npx playwright install chromium
npm run test:e2e
```

Stop the development server before running the full `npm run build` in the first terminal. Run the AI queue fixture on isolated local Redis with no other AI workers connected using `node tests/integration/ai-queue.cjs`. It simulates a provider failure. It needs no real model keys.

For the duel test use an empty test database with the migrations applied. Start two built API processes with identical database, Redis and signing settings, `DUEL_DISTRIBUTED_ENABLED=true` and `ENABLE_API_WORKERS=false`. Set `PORT` to 4000 and 4001 respectively. Run `node tests/integration/duel-cluster.cjs` from the second terminal with the disposable test settings. It creates temporary questions and checks matchmaking, reconnect, duplicate input, payout and a custom invite.

## Rollout notes

- Deploy the additive Prisma migration before starting V4 processes. Back up and test against a staging copy before using any live database. The new tables hold versioned learning data, club membership and private practice challenges.
- The default path supports a single instance. Enable incremental standings and the Redis ranking index together after checking the full replay against a sample of local rounds. Finalization still rebuilds the standings. For one tested local run, processing two simultaneous payout requests for the same 500 prepared results took 1377 ms with individual writes and 181 ms with batches. Both attempts together committed one set of rewards. This measures reward processing only. It excludes judging, submission traffic and live network latency.
- Enable distributed duels on all instances together after draining existing rooms. Share Redis, a signing secret and the Socket.IO adapter. Use sticky routing for polling transports. Search tickets last three minutes. Signed-in players have a 20 second reconnect window after a detected disconnect. Test process failure and Redis recovery in staging.
- To isolate AI, start the built worker with `npm run worker:ai --workspace apps/api` and a worker-side `GEMINI_API_KEY`. Then enable `AI_QUEUE_ENABLED=true` on API instances sharing the same Redis. Start with `AI_WORKER_CONCURRENCY=3`. Keep judging workers separate. Simultaneous identical requests share work within one API process. Redis temporarily holds private inputs and outputs. Use access controls, TLS and an appropriate retention policy. Disable queue routing before draining the worker.
- Set `NEXT_PUBLIC_JITSI_HOST` at web build time to a trusted host name. The public default is meet.jit.si. Verify authenticated room admission for sensitive interviews.
- Browser tests include simulated responses. Check real Google OAuth redirects, email and SMS delivery, payments, live code execution, external catalogs, Gemini and a two-device call independently in staging. The web build excludes an oversized JavaScript chunk from offline precaching. Keep a network connection available.
