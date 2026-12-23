# DivineCode V10 and campus-to-global product roadmap

Date: 23 December 2026. Owner: Rahul Kumar Sahoo.

## Direction
DivineCode should connect deliberate practice, authentic evidence from judged coding, fair competitions, project work, and interview preparation. A user should know what to learn next and what their evidence does (and does not) demonstrate. A long feature list alone is not a competitive advantage.

LeetCode's [study plans](https://leetcode.com/studyplan/), CodeChef's [learning paths](https://www.codechef.com/learn), and HackerRank's [interview practice](https://www.hackerrank.com/mock-interviews) and [skill assessments](https://help.hackerrank.com/articles/2563639100) are useful reference points. The product differentiation is a coherent, transparent feedback loop rather than a claim that competing platforms lack these capabilities.

## Additive V10 foundation (review branch)
- Private Skill Passport in daily practice, loaded only on demand. It summarizes up to 500 eligible recent internal judged attempts in a 90-day period: distinct solved/tried, repeated attempts, tagged topic evidence, and suggested practice focus. Existing local notebook progress, rating, radar, Codeforces training, projects, contests and interviews are unchanged. Signals are not certifications or an assessment of employability.
- The private server endpoint uses the authenticated viewer, no caching of private responses, bounded selection, and no raw code or problem identifiers in the output. Noncompleted, external/manual, judge-error, flagged and live contest rows do not contribute. A flag is not a finding of misconduct.
- Retry a transient Gemini 502/503/504 once within the existing 45-second résumé review deadline; never retry a quota, authorization or safety failure. Keep strict response validation and both attempts as the total cap.
- Tests and fixtures should pass before merge. Existing V9 remains stable until a verified release is approved.

## Priorities and gates
| Phase | Outcome | Proposed acceptance (targets, not achieved results) |
|---|---|---|
| Trust | Measure route latency, failed requests, cold starts, time to verdict, queue lag, AI acceptance and failure rates; observable retries; independent security tests | No critical reproducible leaks, documented recovery, 100% passing core regression; report actual p95 with test conditions |
| Learning | Evidence-backed adaptive practice and spaced review; separate self-marked progress from judge evidence and AI coach estimates | Users can explain why a recommendation was made; repeated solutions don't inflate mastery; unknown stays unknown |
| Campus | Private coding-club leagues, organizational roles, fair-play reviews, editorial workflow, contest exports | Pilot with a willing IIT Patna club or small opt-in cohort; at least 2 real practice events and feedback before expansion |
| Career | Opt-in Skill Passport share links with expiry/revocation; validated projects, signed evidence, guided mock interview and feedback; no unsupported external ownership claims | Recruiter can distinguish self-asserted links, judged results and verified evidence; candidate controls all sharing |
| Global | Accessible low-bandwidth/mobile flows, multilingual explanations, localization and documented provider requirements | Measure actual mobile latency and device compatibility; real feedback across cohorts, not just a desktop demo |
| Scale | Controlled load, provider capacity and quota modeling, distributed queue and realtime verification, staging and rollback | Isolated synthetic benchmarking with real timings; agree capacity and costs before hosting changes |

## Constraints
Retain existing feature contracts. Do not claim world ranking, placement success, certifications, verified identities, production throughput or real adoption without evidence. Use the existing free-tier architecture until measured demand warrants a change and the owner approves costs. Avoid extra always-on services, unnecessary inference, invasive monitoring, and uncontrolled public assessments. Do not reuse keys across projects. Keep security and account privacy ahead of attractive but unverifiable metrics.

## Pilot
Start at IIT Patna with the owner's own demonstration and a small voluntary group. Proposed metrics: first-session completion, time to first accepted answer, next-day/next-week return, repeat-review completion, contest finish rate, and participant-reported usefulness. Use aggregate or opt-in measurement, no private candidate data shared with recruiters. Compare a baseline and follow-up rather than promising improved outcomes from features alone.
