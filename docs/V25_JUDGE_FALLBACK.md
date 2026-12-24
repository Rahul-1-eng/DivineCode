# Optional trusted Judge0 CE practice fallback

Wandbox remains primary and all local output comparison rules remain unchanged. The alternate is limited to unscored execution and public samples. Official submissions do not switch providers mid-contest; hidden inputs are never sent to the fallback by the queued grader.
There is no fallback unless the operator explicitly enables a trusted, configured
Judge0 CE instance. This change does not create an account, subscribe, provision
infrastructure, turn on charges, or promise a free execution service.

## Before opting in

- Use your own authorized, patched Judge0 CE instance (at least 1.13.1 and
  all current security updates), **on a separate hardened Linux sandbox host**.
  Do not add a privileged code runner to the application/DB host. Server
  network egress must be isolated and Judge0 execution network disabled by
  server configuration as well as per request. Review retention/access of
  submitted source and inputs; only user-supplied or public inputs go to the fallback,
  and expected outputs never do.
- The [official Judge0 pricing listing](https://rapidapi.com/judge0-official/api/judge0-ce/pricing)
  currently charges usage even on Basic. Open source self-hosting is license-free
  but needs compute. This adapter is for the direct CE HTTP API with
  X-Auth-Token, not an automatic RapidAPI subscription or unofficial demo host.
  If you have a hosted contract, verify its pricing, retention and auth
  requirements separately. Do not enable fallback on unapproved billing.
- The [official Piston project](https://github.com/engineer-man/piston#public-api)
  requires operator-issued authorization and excludes individual, portfolio and
  university projects. Do not assume its public endpoint is free unrestricted.
- JDoodle [offers 20 free daily credits](https://www.jdoodle.com/docs/api/credits)
  but its [REST result](https://www.jdoodle.com/docs/api/rest) can combine
  compiler/program output and returns request-level status. It is not a trusted
  automatic grading oracle; only a separately labelled unjudged practice
  execution would be defensible. This patch does not integrate it.

## Setup (server-side only, do not send keys through chat)

After the sandbox host and its compatible compilers have been verified, configure
these environment variables on the API and any dedicated judge worker:

- JUDGE0_URL=https://your-authorized-judge.example.com: no public default,
  user info, query, fragment, local/IP literal, or redirects. A trusted HTTPS
  path prefix is supported.
- JUDGE0_API_KEY: the operator-provided direct CE authentication token
  ([authentication documentation](https://ce.judge0.com/docs#authentication)).
  Store only in secret environment configuration, never in Git, browser code,
  URLs, or logs.
- JUDGE0_FALLBACK_DAILY_LIMIT: consciously set a daily attempt ceiling
  (1–100, counted against UTC days); start small on verified free capacity.
  The shared Redis gate also limits admissions to six/minute or lower and a
  two-minute provider-failure circuit cooldown. Admission is conservative:
  each attempted fallback consumes budget even if the provider did not run it;
  each attempt makes at most one POST, one compiler catalog GET (briefly cached),
  and seven status GETs. This is an execution-attempt cap, not a guarantee
  against provider fees or use elsewhere under the same account.
- JUDGE0_FALLBACK_ENABLED=true: only set after confirming costs and capacity.
  Without all four settings, no fallback calls occur.

Compiler IDs are discovered from the operator's catalog, not guessed from old
CE language IDs. The adapter accepts only a matching pinned Wandbox compiler
version (GCC 13.2, Python 3.13.8, OpenJDK 22, Node.js 20.17.0); if the selected
language is absent, older, archived or ambiguous it fails closed. The configured
judge must also be appropriate for the contest's constraints. Limit changes
between judge engines can affect boundary-time or memory-sensitive programs.
The fallback requests network=false, one run, CPU/wall/memory/process/file
limits, and separate stdout/stderr.

The fallback triggers only after explicit primary unavailability (HTTP 403,
429, 5xx, connection failure or timeout before a response), never after a
validated runtime/compile/accepted response, rejected payload, or malformed
successful HTTP response. A lost primary transport response can leave execution
uncertain; exact-once is not promised. The isolated fallback is attempted at
most once, with a bounded combined wait and polling by token only. If it does
not confirm a result, return JUDGE_ERROR, not a false verdict or automatic
second submission. Existing default mode is unchanged. Rated and other scored submissions stay on their original engine; a safe failure remains JUDGE_ERROR.
