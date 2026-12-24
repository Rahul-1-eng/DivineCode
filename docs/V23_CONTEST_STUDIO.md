# V23 — Contest and problem-setting studio

The contest list now has deterministic original SVG artwork for official-rated, community-rated and practice events. The visual identity, coding/quiz mix and event title create different illustrations without external media requests. Badge eligibility is unchanged.

## Ratings and difficulty

A contest's rating eligibility and a participant's earned rating are distinct from problem difficulty. The existing Elo/Glicko award rules and past ratings are not changed. The API uses the stored Problem.rating when available and the exact canonical Codeforces problem ID when already present in the verified public-catalog cache. An imported difficulty category can provide a clearly labeled band, or two close immediate Codeforces neighbors can provide an unofficial midpoint estimate. No estimate is an official Codeforces rating. When data is insufficient, the UI explains that rather than inventing a rating. The contest difficulty estimate is the median of at least two known coding problem ratings covering at least half the coding problem set; MCQs and unknown ratings are excluded. Hidden contest metadata stays hidden until allowed by the existing contest visibility rules.

## Question builder

The create-contest and existing contest editor share a guided statement composer, editable input/output/constraints, public and hidden multiline test cases, explicit intentionally empty output, time metadata, private setter notes and a plain-text contestant preview. The author reviews their expected outputs before adding a question.

An optional permitted raster illustration is decoded and resized in the browser; the server validates canonical PNG/JPEG, bounds to 384 KiB and 1800×1800, and stores the image in the existing contest-only field. No new DB schema or storage service. The public problem list does not include the image; the existing access-checked problem redirect supplies it once the viewer is allowed to see the question. Existing public Codeforces illustration behavior is unchanged.

## Optional screenshot transcription

A member (not guest) selects a local image, confirms rights and provider consent, then explicitly clicks extraction. The server accepts only the bounded raster, uses the existing configured Gemini provider as an actual inline image, with a structured text-only response and strict validation. The text is a draft, not an authoritative transcript, solution, hidden test, or automatically published question. The request may be temporarily queued by the existing AI subsystem. The author reviews and applies it explicitly; any visible samples are public and must be reviewed. The route is quota-limited (3 attempts per user per 10 minutes; shared 12/hour and 40/day fixed windows), fails closed when quota tracking is unavailable, and preserves manual drafting if the provider is unavailable. Avoid submitting private or unauthorized images. No new API credential is required, but the deployed model's quota and multimodal availability must be verified separately. Tests use synthetic fixture images and mock provider responses, not real user data.

## Judge reliability

Successful raw execution is not a judged acceptance. Official provider stdout is compared separately from stderr; every mandatory test must be validated and passed before acceptance. Exact checking preserves meaningful leading whitespace and token checking compares whitespace-separated tokens; intentionally empty expected output must be matched. Invalid/unsupported inputs, provider outages and unvalidated answer keys have explicit errors. Final verdict and result rows are stored atomically; concurrent retries cannot overwrite a terminal verdict. Hidden output stays private. Time bounds and sample truncation are visible, and a judge outage is not a wrong answer. Existing contest eligibility and scoring remain intact.

Remaining limitations: hosted execution-provider availability and cold starts cannot be guaranteed, interrupted workers still need a durable job-recovery mechanism, and test fixtures do not establish production capacity or guarantee author-provided test correctness.

## Local release checks

- 232 backend and 78 web unit tests passed (310 total), including the judge lifecycle, OCR authentication/consent/response schema, image validation, rating evidence and builder helper fixtures.
- API and web TypeScript checks passed, plus a final web typecheck after the legacy submit view attachment.
- Eight focused desktop/mobile browser fixtures passed: arena visual identities, rating labels and preserved links; image consent, explicit application, guest manual-only editing, and reviewed multiline/empty/hidden test cases in create/edit flows.
