# DivineCode V6 local review

## Start a separate checkout on Windows

Run these commands from the existing repository in PowerShell. This checks out the published review commit in a separate directory. The original branch and any uncommitted changes stay in place. Pick another unused directory if `DivineCode-V6` already exists.

```powershell
git fetch origin
git worktree add --detach ..\DivineCode-V6 origin/divinecode-v6-review
Set-Location ..\DivineCode-V6
git log -1 --oneline
npm ci
```

Use a recent Node.js 22 or 24 installation and Docker Desktop with Linux containers. Stop any existing local application using ports 3000 or 4000. The following commands create separate local data services on ports 55436 and 56383. If a name or port is already taken, choose unused ones and update the URLs below. On later runs, restart your existing review containers with `docker start dc-v6-db dc-v6-redis` and reuse the environment settings.

```powershell
docker run -d --name dc-v6-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=divinecode_v6 -p 127.0.0.1:55436:5432 postgres:16-alpine
docker run -d --name dc-v6-redis -p 127.0.0.1:56383:6379 redis:7-alpine
docker exec dc-v6-db pg_isready -U postgres -d divinecode_v6
docker exec dc-v6-redis redis-cli ping
```

Wait for PostgreSQL to report that it is accepting connections and Redis to return PONG. Keep the following commands together in the same PowerShell session. Use only the disposable local database for this review. Avoid copying old environment files, which can override these settings.

```powershell
$env:DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:55436/divinecode_v6?schema=public'
$env:REDIS_URL = 'redis://127.0.0.1:56383'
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

## Check the running app

Open a second PowerShell window in the new worktree and run `npm run check:local`. Open [Connection check](http://localhost:3000/status) to inspect the target, public API contract and your own interview access. The release check confirms the supported routes. For production, see the [troubleshooting table](../DEPLOYMENT.md).

| Area | What to try |
| --- | --- |
| Home | Filter by Career and type “resume”. Clear the filter. Use Ctrl+K or Find a page inside the site. Turn on reduced motion and check that navigation remains usable. |
| Daily Practice | Try a topic and target rating. Check the catalog time. During an external outage, a local warm-up should remain available. |
| Project Mentor and résumé | Sign in to request a plan or extract a text PDF. Check terms locally before consenting to a review. Use synthetic examples. Live generation needs a configured provider. |
| Interview | A normal member can open the setup, choose a target role and list skills. Check the price and balance before starting. The full interview uses provider credits. A guest can explore the tracks. |
| Interview privacy | In Recent interviews, grant one approved recruiter access by exact handle only when needed. That person can view the interview, attached details and feedback and advance rounds. Share the link privately. A grant lasts one hour. Revocation blocks further server reads. Already viewed information cannot be recalled. Administrators retain access. |
| Team drill | Use two member accounts in separate browser profiles. On Incident room choose a case, create a team drill and privately share its code. Join from the other profile. Vote independently. Check agreement, a split vote, revoting and a wrong decision. Leave the team to return to solo progress. |
| Contests | Test a completed, rated round with real participants and check final scores against the profile. Also test a frozen or unrated event. A live estimate is provisional. |

## Benefits and privacy

Existing balances stay unchanged. New password and Google members start at zero and can claim 300 starter coins once after an Indian mobile SMS check. Paid sessions with an existing balance still work without that check. One fully free daily offer, when available, applies per verified number and account per India calendar day. A zero-price coupon can be claimed once per verified number per coupon across packs and interviews. Admin sessions keep their separate access. Guests cannot claim a starter award.

SMS requires the existing Fast2SMS provider. Codes last five minutes, are bound to the account and number, and cannot be verified by email. Rate limits apply by member, mobile and network. A code request deliberately does not confirm whether someone else already uses that number. If an SMS cannot be delivered, verify the provider configuration and credit before retrying. The service never supplies a production test code.

An award record retains its scope, keyed phone digest, account identifier and date independently of the account. Disclose that retention and plan for recycled numbers and support requests before rollout. This limits repeat claims using the same mobile. It cannot identify a person with multiple SIMs or reverse old signup awards. No browser fingerprint is collected. Contest inactivity deductions are capped at the available wallet balance.

Team invitations are private bearer codes plus member sign-in. Rooms hold up to eight seats for two hours. Responses are checked on the API, one ballot per member per decision. A majority with two or more votes advances the case. For split votes the lead can choose a top response after everyone votes or after 45 seconds with two votes. Tabs check for updates every three seconds while visible. Keep the code to rejoin after refreshing. Leaving transfers the lead to the next seat. Empty rooms close. Do not use real incident data. These are training simulations.

## Test without paid providers

Use the disposable local database and Redis above. Stop the development API before starting the fixture. The CI workflow also runs this test. Never preload test fixtures in a public service. Keep local environment files out of the isolated checkout.

```powershell
npm run build --workspace apps/api
$env:DIVINECODE_TEST_DATABASE = 'disposable'
$env:PORT = '4000'
$env:ENABLE_API_WORKERS = 'false'
$api = Start-Process node -ArgumentList @('-r','./tests/integration/fixture-providers.cjs','apps/api/dist/index.js') -PassThru
try {
  curl.exe --fail --retry 10 --retry-connrefused --retry-delay 1 http://127.0.0.1:4000/health
  if ($LASTEXITCODE -ne 0) { throw 'Local API is unavailable' }
  node tests/integration/member.cjs
} finally {
  if (!$api.HasExited) { Stop-Process -Id $api.Id }
}
```

The fixture replaces SMS, email notifications, daily promotions and model responses. Credentials, the HTTP API, Redis, database constraints, balances and interview rounds run locally. For browser regression tests, start the ordinary web app and follow [the Playwright setup](DIVINECODE_V5_LOCAL_REVIEW.md). Check the build with `npm run build`.
