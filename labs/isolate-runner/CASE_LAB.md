# V38 structured case execution adapter — synthetic review only

V35 demonstrated one real signed Azure to Render synthetic job, V36 implemented the backend comparator/receipt contract and V37 passed native disposable PostgreSQL durable queue tests. The new V38 adapter is local operator-only and uses the exact V36 structured request and receipt field names, but does not call the production queue or accept arbitrary source. Its only inputs are a reviewed fixed fixture, or a structured request exactly equal to that fixture's code, stdin, runtime and resource limits. A correct request digest alone cannot authorize execution. Both independent lab gates are default-off. The real production worker has not been implemented or approved.

The request is bounded UTF-8 JSON with duplicate-field/NaN rejection and exact runtime IDs. The same ASCII tuple SHA-256 digest matches the TypeScript protocol. The backend remains responsible for expected output, checker and verdict. No hidden or real submissions are used here.

## Resource isolation

The adapter reuses the dedicated non-root identity, system toolchain pin, cgroup v2 checks, single-job lock, crash/quarantine markers, trusted Isolate binary, exclusive reserved box IDs, trusted bounded metadata and safe file reads from V32. It requires Isolate's explicit block AND inode quota at initialization before any program runs: 16,384 blocks/512 inodes for compile, 4,096 blocks/128 inodes for run, in addition to per-file caps, cgroup memory, CPU/wall time, process count, file descriptor, stack and no core dump. The temporary compiler directory is in the quota-controlled box. Extra default writable /tmp and /dev/shm mounts are removed. No network sharing, inherited environment or descriptor flags. Compile C++ using fixed GCC arguments in a distinct sandbox, read only a bounded native ELF binary, and copy it into a fresh run sandbox; stdin exists only in the run sandbox. Isolate is responsible for cleanup; if init fails, do not run a case; failed cleanup/manager timeout quarantines the host. Do not clear markers or stale boxes automatically.

A real quota-enabled filesystem is required. The older V32 Azure tests did **not** establish aggregate disk/inode quotas. No mount option, fstab, Isolate configuration, Azure disk, public port or other host setting is changed by V38. The first supervised Azure check should be `--quota-check`, which only initializes and cleans two empty boxes before any source is executed; the result means initialization succeeded, not proof of enforcement. If init or cleanup fails, stop and inspect. Do not disable the quota requirement or change the root filesystem to get a pass. A separate appropriately sized quota-enabled test filesystem may require approval and cost review.

After successful quota initialization, run `--all-fixtures` only in the approved private lab to test the ten previously reviewed Python/C++ fixtures plus two bounded disk/inode probes. The bounded probes write at most ~4.8 MB total or create at most 140 small files respectively; they must report quota refusal. No extra public service is created. Timeout, memory and output-limit status depend on authoritative Isolate metadata or observed output truncation; compiler resource exhaustion is a judge error. A signal on an unrelated file write is not mislabeled as output exhaustion. Invalid UTF-8 stdout is an internal error, never replacement-text acceptance. Output overflow cannot earn a grade even when the program exited normally. Only verified public diagnostics may eventually be shown by the backend.

## Verification

Local tests exercise the full structured fixture lifecycle with a mocked Isolate executable, quota-required invocation, independent boxes, resource args, failure quarantine, output evidence, and the shared Python/TypeScript golden hash. No real sandbox execution or quota enforcement has yet been observed for V38. CI runs the existing lab suite plus these tests. Review the real quota-enabled dedicated host, security updates, sandbox isolation, egress restrictions, failure/cleanup and resource accounting before ever admitting arbitrary user submissions. Production hosting/credits, security review, durable worker journal and controlled end-to-end synthetic integration are still required.

## Operator example (only after reviewing and installing exact hashes)

As the existing `divine-lab` user with verified root-owned files:

    env -i PATH=/usr/bin:/bin LC_ALL=C DIVINE_ISOLATE_LAB_ENABLED=true DIVINE_ISOLATED_CASE_LAB_ENABLED=true /usr/bin/python3 -B /opt/divine-isolate-lab/case_runner.py --quota-check

If and only if the reviewed quota check is successful and there is no active/cleanup marker:

    env -i PATH=/usr/bin:/bin LC_ALL=C DIVINE_ISOLATE_LAB_ENABLED=true DIVINE_ISOLATED_CASE_LAB_ENABLED=true /usr/bin/python3 -B /opt/divine-isolate-lab/case_runner.py --all-fixtures

Stop/deallocate after testing. Never send credentials, user source, or real hidden cases to this lab.
