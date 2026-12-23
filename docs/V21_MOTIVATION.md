# V21: Daily Motivation

## User intent

Add one short, meaningful illustrated story each day, not an endless feed or
another reward loop. The first story, **The box of grain**, was inspired by
Rahul Kumar Sahoo's mother. It highlights how unexamined comfort can narrow
one's future choices, without implying that healthy rest is wrong.

## Release schedule (IST)

- Dec 24: The box of grain (premiere also available before launch)
- Dec 25: The seed beneath the soil
- Dec 26: The potter's tenth bowl
- Dec 27: Across the river
- Dec 28: The lantern in the fog
- Dec 29: The borrowed compass
- Dec 30: Two travellers and a bench

The local date clock, shifted to IST, unlocks an episode at midnight; the
complete collection remains as an archive afterward, and does not falsely
repeat old episodes as new. No login, new paid service, server job or AI
call is required. Playback is opt-in with captions, an illustrated comic fallback, a transcript, and one
concrete learning action. No rewards are awarded. The home page retains its
existing practice note; motion is optional while static scenery is preserved.

## Adding a future collection

Append new, uniquely identified, original stories to
`apps/web/lib/motivationStories.json` (four short narrative scenes, practical
learning action and lesson). Add a specific vector illustration to
`apps/web/scripts/render-motivation.py` for each story. Generate MP4 (H.264
plus AAC), cover JPG, four-panel comic JPG and VTT with Pillow and FFmpeg with the libflite filter.
Use `python apps/web/scripts/render-motivation.py story-id ...` to render only
new episodes. The existing calendar continues in order without changing
previous release dates. Add calendar tests for new final date and archive,
check all video decodes, spot-check motion, captions and audio, run web
tests, review the Vercel preview, then publish. No secrets are needed.

The stories are original fable adaptations/illustrations, not claims about
scientific facts; narration is synthetic. Credit the source of a story idea
when supplied and do not include private identifying details beyond approved
attribution. Do not use third-party videos or music without permission.
