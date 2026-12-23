# V13 — Engineering Studio and recruiter discovery

Follows the user's additive V12 release with three original visual engineering lessons: cache-aside, asynchronous queues and idempotent retries, and retrieval-augmented generation. Every clip is a small 640×360 H.264 MP4 with local synthetic AAC narration, English captions, a poster and an optional lower-bandwidth MP3. The original source is `apps/web/lib/studioLessons.json` and `scripts/render_studio_lessons.py` (Python Pillow + FFmpeg flite; not part of the app build). No external copyrighted videos, cloned voice, seats, API keys or paid generation used. Audio/video never autoplay; only one native media player is present at a time with preload=none. Studio media is excluded from the PWA precache. Read-only mode, transcript and manual/optional playback diagram are available independently of media. Quiz is a local self-check and cannot change rating/coins.

Career guidance cites official Microsoft and Amazon hiring resources and WEF 2025 survey; the role tracks are editorial learning suggestions, not eligibility, affiliation or guaranteed placement. Recruiter directory adds client-side search of returned public profile fields, specialty filters and price sort; private phone not searched, and no listings generated or scraped. The existing login/booking/payment workflow remains unchanged.

## Check before release
- 3 media files decoded, audio tracks and captions present; asset byte budget small. Inspect representative frames and audio signal for clipping, check caption timings.
- Studio routes, watch/listen/read modes, transcripts, manual steps, quiz, career selection and mobile layout; search filters and no matches with synthetic listings and no payment/booking writes.
- Run web typecheck, web tests and both CI pipelines; production deploy only after review.
