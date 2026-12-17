# DivineCode V3 — local review candidate

Base: `e7c4f8a0f0cd47523e8689b8092ccb55ffadff0c`. Review branch: `divinecode-v3-upgrade`. This is an uncommitted patch, not a deployment or a completed production release. Apply only against the base checkout. Existing media assets, pages and configuration remain in the original repository.

## Local run (Windows PowerShell)

Download DivineCode-V3.patch outside the repository (for example, Downloads). Do not apply it to your main working tree with uncommitted changes.

```powershell
git fetch origin
git switch divinecode-v3-upgrade
git status --short
git apply --check "$HOME\Downloads\DivineCode-V3.patch"
git apply "$HOME\Downloads\DivineCode-V3.patch"
git diff --stat
npm ci
docker compose -f infra/docker-compose.local.yml up -d postgres redis
```

Use a disposable local database; never point migration or testing commands at production. If missing, copy .env.example to .env, set the local DATABASE_URL and REDIS_URL, and set one strong local NEXTAUTH_SECRET shared by the API and NextAuth. Copy the relevant web variables to apps/web/.env.local, including NEXTAUTH_URL=http://localhost:3000 and NEXT_PUBLIC_API_BASE_URL=http://localhost:4000. Use your own test provider credentials for Google, Gemini/Claude, SMS and Razorpay, never commit them. For scheduler and queue testing set ENABLE_API_WORKERS=true, ASYNC_SUBMISSIONS_ENABLED=true, SUBMISSION_SOCKET_EVENTS_ENABLED=true, NEXT_PUBLIC_SUBMISSION_SOCKET_EVENTS_ENABLED=true. Do not start a second worker with ENABLE_API_WORKERS=true until you've verified intended worker topology.

```powershell
npm run prisma:generate
npm run prisma:deploy
npm run typecheck
npm run test:unit
npm run dev
```

Open http://localhost:3000 and http://localhost:3000/project-mentor. The API listens on port 4000. In another terminal:

```powershell
npx playwright install chromium
npm run test:e2e
npm run build
```

The existing load script in tests/load/submissions.js should only be aimed at a local/staging environment with test accounts. Establish p50/p95/p99, error rate, throughput, queue age, Redis and DB utilization before/after. No performance improvement is claimed without a benchmark.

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

No automated contributor, co-author trailer, commit, push or merge is required to review this patch. Review with git diff; commit using your own existing Git identity only when you approve the changes.
