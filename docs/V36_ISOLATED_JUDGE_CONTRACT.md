# V36 isolated grading contract — review only

## Evidence and boundaries

V32–V34: actual Azure Isolate 2.7 lab, Python 3.12.3 and GCC 13.3.0, ten fixed fixtures and seven mutual-TLS checks passed. V35: short-lived separate Render staging broker, verified Ed25519 public-key authentication over HTTPS, one real fixed Python job from Azure returned passed then idle with the same server boot ID. The test service was disabled and suspended. No real contestant code, hidden testcase or official grade was sent. The production application remains unchanged.

The V36 TypeScript module is intentionally not imported by routes, production providers or queue workers. It creates a strictly bounded immutable per-case contract for a future reviewed execution worker, checks receipts and reuses the existing EXACT/TOKEN comparison. The worker never gets expected outputs, checker choice, visibility, contest/user identifiers, or authority to compute points. The runtime ID is pinned to the reviewed lab toolchain, not declared production-equivalent.

- Byte caps, valid UTF-8, explicit allowed languages, finite integer time/memory/output limits, canonical per-case SHA-256 binding over job identity, source/input hashes, runtime and limits.
- The trusted scheduler must obtain receipt authentication, freshness, lease correlation and idempotent completion from a separate durable transport before handing it to this module. SHA-256 is request binding, not worker authentication. A compromised worker is outside the trust envelope.
- Only clean zero-exit, complete, bounded, in-limit output is eligible for acceptance. Use authoritative sandbox limit evidence for timeout and memory, not a guessed signal; output exhaustion maps to RUNTIME_ERROR with an explicit message because the existing Prisma enum lacks a distinct output-limit verdict. Toolchain mismatch, malformed, incomplete, unknown or transport failure is a judge error, never a wrong answer or accepted.
- Hidden stdout, stderr and compile output are never returned by this contract, including failure; only explicit public diagnostics are truncated and returned. The expected output is only compared on the backend.
- An accepted aggregate requires every uniquely bound mandatory case receipt. Missing, duplicate, stale-bound or invalid receipts fail closed. No persistence, score update, rating update, automatic retry, database migration, public network route or execution side effect.

## Required next gates before attaching to existing judge service

1. Durable job/lease schema and transactional terminal result application, keyed by a server-issued case ID, with submission ownership and pinned engine/version. Isolate secrets from user programs. Test process restart and lost acknowledgments with disposable PostgreSQL. No real production migration until approved.
2. Review generalized sandbox execution on a dedicated suitable host: fixed argv, separate compile and run, no network or inherited app secrets, unprivileged identity and disk/inode/process/output/CPU/memory ownership quotas, cleanup checks, kernel patch and security review. Test only reviewed synthetic source before accepting arbitrary submissions.
3. Connect the server-side provider adapter to existing `judge0Service.ts` in staging behind an explicit disabled-by-default feature flag. No automatic fallback for scored or hidden cases; never treat an execution/provider error as wrong answer. Existing MCQ/redirect logic remains.
4. Review Java, C, JavaScript support separately; no silent alternate runtime. Verify compiler versions, wall-clock/CPU limit semantics, memory accounting, and checker behavior. Use real staging end-to-end tests with synthetic contests, public and hidden visibility checks, load/timeout/failure scenarios and no real student submissions.
5. Select appropriate production hosting and budget; the academic student-credit test VM is not assumed to be an authorized commercial/public production worker. Plan rollback, availability monitoring, no mid-contest engine switch, and controlled pilot with organizer review before activation.

No changes to production services or deployment settings.
