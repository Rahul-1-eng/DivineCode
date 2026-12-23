# Career Compass (V19)

The new /career route connects existing preparation tools into three distinct
role-based checklists. Completion is explicitly self-reported; changing tracks
retains the other track's checkmarks in a browser-scoped, account-specific
localStorage entry (or guest entry). There is no server synchronization and no
resume text, interview answer, code, name, or private note in the checklist.

Judged evidence is loaded only after the authenticated user requests it, using
the existing owner-scoped GET /api/v2/training/evidence endpoint. It is kept in
memory, validated against the existing response contract, and cleared when
refreshing or switching identity. The feature does not call an AI model or
consume interview coins. Optional interview tools retain their existing terms.

The summary is a visible, manually copied text preview. Private judged counts
are excluded by default and require separate opt-in. It creates no public
profile or link, and is labeled as unauthenticated copied text, not a verified
credential, hiring score, or proof of independent authorship. Recent practice
evidence is bounded; live contests and external platforms are excluded.

No API, database, billing, new service, or environment variable changes.
