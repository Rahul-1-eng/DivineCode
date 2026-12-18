# DivineCode V5 local review

## Start a separate checkout on Windows

Run these commands from the existing repository in PowerShell. This checks out the published review commit in a separate directory. The original branch and any uncommitted changes stay in place. Pick another unused directory if `DivineCode-V5` already exists.

```powershell
git fetch origin
git worktree add --detach ..\DivineCode-V5 origin/divinecode-v5-review
Set-Location ..\DivineCode-V5
git log -1 --oneline
npm ci
```

Use a recent Node.js 22 or 24 installation and Docker Desktop with Linux containers. Stop any existing local application using ports 3000 or 4000. The following commands create separate local data services on ports 55435 and 56382. If a name or port is already taken, choose unused ones and update the URLs below. On later runs, restart your existing review containers with `docker start dc-v5-db dc-v5-redis` and reuse the environment settings.

```powershell
docker run -d --name dc-v5-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=divinecode_v5 -p 127.0.0.1:55435:5432 postgres:16-alpine
docker run -d --name dc-v5-redis -p 127.0.0.1:56382:6379 redis:7-alpine
docker exec dc-v5-db pg_isready -U postgres -d divinecode_v5
docker exec dc-v5-redis redis-cli ping
```

Wait for PostgreSQL to report that it is accepting connections and Redis to return PONG. Keep the following commands together in the same PowerShell session. Use only the disposable local database for this review. Avoid copying old environment files, which can override these settings.

```powershell
$env:DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:55435/divinecode_v5?schema=public'
$env:REDIS_URL = 'redis://127.0.0.1:56382'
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

## Check the API before reviewing

Keep both processes running and open another PowerShell window in the V5 directory.

```powershell
npm run check:local
```

The eight checks cover NextAuth, database and queue health, browser access and routes for guest login, practice, mentoring, private results and résumé review. An empty form should be rejected. A private endpoint should ask for sign-in. The checks do not submit applications, create accounts, send résumés or call an AI provider.

- If the API cannot connect, check the first terminal for database, Redis or port errors. The API should respond at [health](http://localhost:4000/health).
- If a route is missing, check that both servers are running the V5 checkout. Restart them after switching versions. Rebuild the web app after changing public environment settings. For a split deployment, set `NEXT_PUBLIC_API_BASE_URL` and `NEXT_PUBLIC_SOCKET_URL` to the HTTPS API origin and `CLIENT_ORIGIN` on the API to the exact web origin. Local testing uses a loopback API by default.
- For expired sessions, sign out and sign back in. The former shared guest account is retired. Old guest sessions do not transfer. Each new guest has a private account with no reusable password and zero starting coins. Guest records persist in the database. Decide on a retention and deletion schedule before a public launch.
- For AI planning and rubric reviews, configure the existing Gemini provider on the server. Never put provider secrets in a browser setting. If using the optional AI queue, read the [worker instructions](DIVINECODE_V4_LOCAL_REVIEW.md#rollout-notes) first. The provider and queued work may temporarily process résumé text.

## Review the new features

**[Incident room](http://localhost:3000/incident-room)**

Try the payroll case twice. Trust the email in one attempt and use the staff directory in the other. Compare the next decision and the changes to safety, service and trust. Every case has a recovery path and a loss. The log describes each consequence. The six stories are fictional training exercises. The simulation operates entirely in the browser. It awards no coins or rating.

**[Résumé review](http://localhost:3000/resume)**

1. Paste a sample résumé and an optional job description. Readability and keyword comparisons run in the browser. The list of recognised skills is finite. Matches are exact terms and selected aliases.
2. Sign in to upload a text PDF up to 2 MB and six pages. The API reads it in memory through a worker with a timeout. Check the extracted text and remove personal information. Scanned pages need text recognition elsewhere.
3. If you choose to use AI, approve sharing the current résumé text. The job description is excluded. Changing text clears consent and the earlier practice report.
4. Review strengths, evidence and missing information. The score is for self-assessment. Do not use it as an employment decision or a probability of being hired.

The review adapts the [Hiring Agent software engineering intern role](https://github.com/interviewstreet/hiring-agent/tree/e0ece80339bb97f16730e430025b7c41b0ba20af/roles/software_engineering_intern) by HackerRank. The [bundled data](../apps/api/src/modules/resume/hiringAgent.json) includes the MIT license, original criteria, role settings and a pre-rendered system prompt. The TypeScript adapter uses DivineCode’s configured model, validates categories and award rules and calculates the total locally on the server. The five categories add to 110, bonus points are capped at 20 and deductions reduce the result. This integration does not run the upstream Python CLI, crawl GitHub or fetch blog links. Scores may differ from other runs. This is independent of employers’ private hiring systems.

**Practice and results**

- [Daily practice](http://localhost:3000/training) uses the live catalog when available. A recent Redis copy can survive restarts. Copies expire within 24 hours. Unrated offline warm-ups remain available if an initial practice request fails.
- [Project Mentor](http://localhost:3000/project-mentor) has a separate four-step offline workshop. It is a template. It never pretends to have received a model response.
- Pending contest results retry for 30 seconds. If the details service is unavailable, only final, processed standings for the signed-in competitor may be displayed. No estimated or fabricated rewards are substituted.
- Appearance lives on Home and Profile. Try clicking outside, tapping outside, pressing Escape and navigating away. The same preferences apply throughout the site.

## Reproduce the automated checks

Run browser checks against the local web server. Some exercise provider and outage fixtures. Use the real local backend for the following integration checks. Start with fresh local services. With the server running, use the second window.

```powershell
npx playwright install chromium
npm run test:e2e
$env:DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:55435/divinecode_v5?schema=public'
$env:REDIS_URL = 'redis://127.0.0.1:56382'
$env:DIVINECODE_TEST_DATABASE = 'disposable'
$env:TEST_CONTEST_WORKER = 'true'
npm run build --workspace apps/api
node tests/integration/training.cjs
```

For the guest isolation and PDF test, stop the dev server and run `npm run start` in the first window after the API build. In a separate terminal use the same local database URLs, disposable flag and the same temporary `NEXTAUTH_SECRET` as the first window. Run `node tests/integration/resume.cjs`. Leave a minute between account-heavy suites if the local authentication rate limit is reached. Do not weaken the limiter.

Check real OAuth, model output, third-party delivery, judging, video calls, payments, production traffic and security independently in staging. A clean page load with a placeholder ID does not establish that a real booking, contest or interview works. No web application can be guaranteed immune to attacks.
