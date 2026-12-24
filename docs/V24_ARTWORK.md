# V24 — Contest appearances and homepage artwork

- The Explore grid retains all 19 tool destinations, search, filters, and favorites, with original lightweight inline vector illustrations matched to each tool. Works without an image API or external image downloads.
- Contest organizers can use generated title/format artwork or upload an optional PNG/JPEG/WebP/GIF (up to 2 MB). The browser crops to 960×300 and re-encodes to a static PNG/JPEG <=128 KiB. The owner must confirm publication rights. Owners can replace/remove the cover; no upload is required.
- Cover data is separate from contest metadata; only a revision is included in list/detail responses. Image delivery is lazy, revision-aware, and restricted for private contests. Unavailable images fall back to generated artwork. The additive `ContestCover` table has a one-to-one foreign key and cascade removal; old contests require no backfill. Apply the migration before publishing the new API.
- No additional API keys, paid image services, or billing changes. This is artwork, not a change to contest judging/rating eligibility.

Tests: original artwork route inventory, raster validators, cover authorization/consent, replace/remove and unavailable-storage cases; desktop/mobile guest Explore and mocked owner/public contest upload and fallback scenarios. Actual production uploads should only be tested with an authorized owner on a disposable contest.
