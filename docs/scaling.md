# Scaling validation

## Controlled submission load test

`tests/load/submissions.js` is an opt-in k6 scenario for an isolated staging deployment or a local environment with dedicated test data. It targets the existing contest-submission endpoint with up to 500 concurrent virtual users and an arrival rate of 1,000 submissions per minute. A 30-second per-user think time holds enough virtual users active to model a large contestant cohort. Each request must be accepted into the asynchronous queue; synchronous submissions and unexpected HTTP responses fail the scenario checks. The configured arrival rate, rather than actual achieved throughput, is the target; report actual request count and achieved rate from the k6 output.

Do not point the script at production, shared staging data, or any environment without explicit authorization. Each accepted request creates a real database submission and a BullMQ job, so prepare a dedicated contest/problem and disposable test users, then clean those resources up using the application's supported procedures. The API's `ASYNC_SUBMISSIONS_ENABLED` flag must be enabled and its worker, database, Redis, and health endpoint must be healthy before the run.

Prepare 500 distinct valid API bearer tokens for test accounts that are registered participants in the dedicated contest. Supply the tokens through the `TEST_USER_TOKENS` environment variable as a JSON array; do not commit them to the repository, put them in command history, or include them in logs. The default 60-second run gives each test user roughly two submissions, below the default per-user quota of 10 per minute. For a longer run, configure a suitable test-only `SUBMISSION_RATE_LIMIT_PER_MINUTE`.

Example (in a protected shell, with secrets injected from a secret manager):

```powershell
$env:API_BASE_URL = "https://isolated-staging.example"
$env:CONTEST_ID = "dedicated-load-test-contest"
$env:CONTEST_PROBLEM_ID = "dedicated-load-test-problem"
$env:TEST_USER_TOKENS = Get-Content -Raw "C:\secure\test-user-tokens.json"
k6 run tests/load/submissions.js
```

Default pass thresholds are under 1% failed HTTP requests, under 1% rejected/non-queued submission responses, and a submission-acceptance p95 under 2 seconds. Tune thresholds only to match an explicitly agreed service objective; record the exact revision, environment shape, duration, queue depth, database utilization, Redis utilization, and p50/p95/p99 latency alongside any results.

## Results and known bottlenecks

No k6 load run has been performed as part of this change. There are therefore no measured throughput, latency, or saturation claims.

Likely bottlenecks to measure first are the database write path and contest-participant lookups in submission creation, Redis/BullMQ queue throughput, worker concurrency and external execution-engine capacity, and standings recomputation after judging. The current async slice does not yet include a Redis sorted-set leaderboard, frozen scoreboards, cursor pagination, or cached problem/profile responses. Increasing worker concurrency without measuring the execution provider's limits can worsen queue latency or trigger provider throttling; use the load run to identify the limiting stage before tuning.
