# V20 — Practice-to-contest and reliable learning content

## Practice and contest creation
- A temporary shortlist collects distinct public Codeforces IDs from the catalog,
  Daily Practice and Codeforces-linked questions in the practice bank. Search and
  filter changes within the page leave the shortlist intact. Its transfer URL
  contains only public IDs, never code, notebook notes or personal data.
- The server resolves those IDs through the existing catalog endpoint; the
  organizer checks the list, excludes questions, imports into the current
  contest or explicitly chooses unrated practice, and can reorder or remove
  problems as before. No contest is created until the organizer confirms launch.
- A round overview displays actual source rating bands, unrated/custom counts,
  and average allocated minutes (not predicted solving time). Existing URL,
  custom, MCQ, rated/team and schedule options remain available.
- Custom illustration preview accepts bounded raster images; queued images
  survive an edit. Only images the organizer has permission to use should be
  uploaded. A problem without an illustration is valid.
- No automatic contests, submissions, notifications, or rating changes.

## Legitimate visual presentation
Native statements retain authorized public illustrations where available. Failed
images retain descriptive text and the official source link instead of a broken
glyph. Missing statements use an attractive external-source handoff and retain
the code editor. A clearly labeled generic array/grid/graph/tree diagram appears
only when the native practice statement explicitly identifies that structure;
it is not invented original content or an answer hint. Rated contests do not
display walkthrough videos until ended. No bypass of source access controls,
private tests, login sessions or denied embeds.

## Project Mentor
Structured JSON output is requested and validated; thought parts are excluded.
At most two gateway generation attempts run within a 45-second deadline, with
a bounded repair or transient provider fallback. Auth, quota, safety, and
exhausted validation failures are reported without exposing provider payloads
or credentials. Existing plans are preserved on a failed generation and the
offline workshop remains explicit, not presented as AI-generated. No new
providers, billing, schema migrations or services.
