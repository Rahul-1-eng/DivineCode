# Home activity recovery

The homepage previously made a single protected summary request. A temporary unavailable or cold backend could leave the activity panel in its error state until manually retried. The new read-only flow retries transient transport/429/5xx failures up to three attempts, with individual request deadlines and bounded backoff. It cancels on navigation/account changes and requires the authenticated bridge token before requesting private activity. Authorization failures are not retried as backend outages. No account identity is weakened or inferred; successful payloads must have the expected summary shape, and missing or invalid data is never shown as zero. The public leaderboard gets the same bounded read recovery.

The UI now distinguishes slow connections, failed authorization, missing profiles and exhausted retries. No profile data is placed in local storage, and there are no new background pings, provider calls, writes or costs.

Verified using fixture tests; a real signed-in production account must still be checked after deployment. The reported December 25 screenshot coincided with Render waking; health and cross-origin preflight subsequently passed, but no direct access to the user's mobile session was available, so a persistent authenticated failure cannot be assumed to have the same cause.

The full profile page uses the same bounded, verified-auth read recovery with account-keyed state, cancellation on navigation/account changes, and explicit Sign in again and Connection check links. Account switching remounts the private workspace, including form and analysis state; the fix does not alter identity validation or profile data.
