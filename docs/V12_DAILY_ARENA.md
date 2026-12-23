# V12 — Daily Arena
Daily Arena adds a new no-sign-in/no-credit activity rather than replacing anything. Three freely selectable levels rotate through nine deterministic algorithm puzzle types: arrays, prefix sums, inversion counting, sliding windows, dynamic programming, subarray counting and shortest paths. A day is defined in UTC (05:30 IST). All users with the same date and level see the same puzzle data; the share link includes only those fields. Old puzzles are practice-only. The user earns a private local-only streak through correctly answering a level before revealing the solution. There is no prize, public leaderboard, coin reward or independently verified skill claim.

The experience uses client-only arithmetic, not AI/judging calls, and stores a **bounded** local history keyed by guest or opaque authenticated ID. No raw email is included. If storage fails the experience continues in tab memory. A local result is not proof of independently solved code, and cannot affect contest rating or Skill Passport.

The new page is discoverable from the unchanged home hero actions (additional Daily Arena card), existing practice navigation, Explore, search and sitemap. Existing destinations and functionality remain. Practice, interview and judge filters receive additive accessible names based on the live public audit.

## Test plan
- Model determinism, invalid/future shares, archive cap, account-scoped history, exact integer inputs, no revealed/backdated completion credit, corrupt data, exhaustive independent answers for generated puzzles.
- Browser fixture: home link, guest solving, error and hint, correct result and reload, reveal without additional credit, narrow screen. Test dark/light and share fallback.
- Run web type check, all web tests and existing CI before reviewed merge.
- No server routes, database migrations, provider calls, credentials, billing changes or keep-alive pings.
