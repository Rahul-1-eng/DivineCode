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

## Independent generator (optional V22)

The repository can maintain its own story buffer independently of any assistant.
The `Daily motivation library` GitHub Actions workflow checks once daily
and replenishes when fewer than three future days remain. If the buffer is
healthy, it makes no provider calls and no deployment. New stories have an
explicit scheduled date so a service outage never rewrites release history.
The next date is at least tomorrow IST. The original seven releases remain.

### One-time setup
1. Use a new dedicated **free-tier** Gemini API project/key (Google AI Studio).
   Keep billing disabled and restrict credentials where supported. Never paste
   a key into chat, source code, a repository variable or workflow logs.
2. In GitHub → Settings → Secrets and variables → Actions → **Secrets**,
   create the repository secret `MOTIVATION_GEMINI_API_KEY`. Without it,
   a finite curated reserve of seven unpublished stories can be used.
3. In Actions → Daily motivation library → Run workflow, choose **dry-run**
   to test local rendering with no API use or publication. The workflow must
   be on the default branch first. For optional model override, set a
   repository variable `MOTIVATION_GEMINI_MODEL` to an accessible free model
   from the allowlist. Default is `gemini-helium`; verify current provider
   availability and free project quota. The workflow never turns on billing.
4. When ready, set repository variable `MOTIVATION_AUTOPUBLISH` to `true`.
   This explicitly enables scheduled automatic content-only pushes. Set it
   to `false` or disable the workflow to stop. GitHub Actions commits are
   correctly attributed to the GitHub Actions bot.

The generator obtains compact, structured original fable scripts from a
single Gemini request and checks them with a second bounded suitability
request. It validates schema, permitted symbols, lengths, duplicate titles
and narrative similarity before rendering. The model is given no user data,
no external tools and no ability to execute code. Illustrations use a fixed,
safe library of original vector symbols; no external images or music.
The prewritten reserve is used when AI output is unavailable or rejected.
If video rendering fails, a story can publish as a real four-panel comic
with transcript instead. If the reserve is exhausted or validation fails,
the existing archive remains; no fake new stories appear.

Every content update must pass actual media checks, local Python tests,
web tests, typechecking and a production build. The workflow refuses to
modify any previous episode, validates an exact file allowlist, uses
fast-forward pushes and checks the newly deployed production calendar and
comic through the existing Vercel Git integration. Workflows triggered with
`GITHUB_TOKEN` do not trigger ordinary GitHub push workflows, so the checks
are run inside the publishing workflow itself. If Vercel does not publish
the bot commit, the run fails visibly; inspect Vercel deployment and GitHub
permissions. No deploy hook, billing modification, or Render request is made.
GitHub's public-repo schedule is best effort and can be disabled after
inactivity; neither provider quotas nor continued availability are guaranteed.
The site remains usable without this workflow.

Official references:
- https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets
- https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows
- https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow
- https://aistudio.google.com/docs/structured-output
- https://aistudio.google.com/docs/pricing
- https://vercel.com/docs/git
