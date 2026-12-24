# V27 — Practice workspace and member session recovery

The Universal Playground places the source editor and language/runtime selection together, with a compact independent execution card beside it on wide screens and stacked on narrow screens. Official/platform cases and AI tools remain available below. The selected runtime is explicit, and language-specific examples do not overwrite source. The external run shows connection status, optional stdin, concise per-run consent and separate ungraded output.

For protected external execution only, the frontend now obtains a usable authenticated token before dispatching any code. A missing or invalid token allows one bounded fresh token acquisition attempt; it never sends an anonymous execution request. A rejected authenticated POST is not replayed. Instead the UI offers a connection recheck or safe return via member sign-in and requires fresh consent. Guest accounts remain unable to run externally. Backend authorization, privacy and quota constraints are unchanged.

Tests use mocked HTTP responses to reproduce a missing token, transient recovery, and GET-ready/POST-401/reconnect sequences. The true OnlineCompiler.io integration still requires a live signed-in member and explicit consent. No database, provider key, billing, or official judging change is needed for this frontend release.
