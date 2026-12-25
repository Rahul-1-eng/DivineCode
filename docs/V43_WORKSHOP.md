# V43: Timed practice workshops (review only)

From Daily Practice, build a set of real Codeforces problem IDs. Under the problem list controls, expand **Host a timed practice workshop**, choose 15, 30, 45 or 60 minutes, and create a link. Students can open it without signing in, start their personal timer, solve on Codeforces, and mark attempts in their existing practice notebook.

A workshop link includes only the exact ordered public problem IDs and the suggested duration. It does not contain an account ID, notebook entries, notes, score, or a live contest token. The timer does not start until the participant clicks Start. Restoring a timer recalculates against its saved wall-clock deadline; duration and set identity scope the timer to the current browser notebook. Pause and reset are explicit; elapsed time never submits code or affects ratings. The displayed completion count is the existing personal notebook, including prior attempts, not a workshop leaderboard. Partial or reordered catalog responses cannot enable the workshop clock.

This is a voluntary classroom practice feature, not a proctored or synchronized contest, graded activity, or a replacement for the existing clubs and contest systems. It adds no backend, database, AI usage, authentication requirement, or hosting service. A network connection is needed to resolve the public problem set; the timer itself is local.

Tests: workshop input validation, link privacy, exact catalog matching, timer pause/resume/expiry and restoration, separate duration, mobile layout and partial-result fallback. The previous practice and contest links remain unchanged.
