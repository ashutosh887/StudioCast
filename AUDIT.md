# StudioCast audit

Audited 2026-07-26 against the five workstreams as specified, by reading the code and running the
suite, `preflight` and the web build. The verification checklist referred to in the brief
(`studiocast-verification-checklist.md`) is not in this repo, so the items below are taken from the
workstream specification itself. Nothing here was fixed during the audit except where noted.

**Final gate: 76 tests pass, `preflight` is DEMO READY exit 0, `pnpm lint` and `pnpm build` are clean.**

Legend: done / partial / missing.

## Workstream 1 — two modes

| Item | State | Note |
|---|---|---|
| Exactly two modes, one env var `MODE=live\|demo` | done | `config.mode()`; default `demo` so nothing bills by accident |
| `DEMO_MODE` deleted | done | gone from code, `.env`, `.env.example`, `api/app.yaml` |
| Per-feature mode flags deleted | done | `llm.available()` / `tts.available()` now read `mode()` |
| Live calls every real seam | done | GPT-5.6, ElevenLabs v3 or OpenAI speech, whisperx, gpt-audio |
| Existing timeouts kept | done | ffmpeg 180s, Eleven 60s, audio-LLM 30s unchanged |
| Live failure surfaces a readable error, never fake content | done | `StageFailed` → SSE `error` → HTTP 503; test `test_live_fails_loudly_rather_than_quietly_serving_a_draft` |
| "Offline draft" state and code paths deleted | done | `_live_or_fallback` removed; `Literal["cache","live","offline"]` → `["demo","live"]` |
| Demo makes zero network calls | done | `cache.serving_cache()` returns true only in demo |
| Demo uses the same schemas and SSE job system | done | same `QCReport` / `StoryHealthReport` / `PerformanceScript`, same `/jobs/{id}/stream` |
| Demo simulates realistic pacing | done | `pipeline._pace`: analyze ~7s, direct ~17s, qc ~10s. Tests/preflight set `DEMO_PACE_SCALE=0` |
| Persistent, honest mode indicator | done | `ModeToggle` in the shell header; live disabled with a reason when no key |
| Tri-path source labels removed | done | one label per stage, `demo` or `live` |
| Retry button on live failure | **partial** | routes have `error.tsx` with retry; the studio stage panel shows the error text but has no dedicated per-stage retry control |

**Acceptance:** flipping `MODE` runs the full three-beat flow both ways. Verified for `demo`
(`preflight` runs all three beats in-process) and for `live` (the capture tool drove analyze → direct
→ qc against real models for four scenes, twice each). 76 tests green.

## Workstream 2 — navigation and page-load

| Item | State | Note |
|---|---|---|
| `loading.tsx` on all five routes | done | `/`, `/studio`, `/scene/[id]`, `/dashboard`, `/explore` |
| `error.tsx` with retry on all five | done | shared `RouteError`; `/scene/[id]` keeps its bespoke one |
| No blank screen on dashboard navigation | done | `DashboardView` was withholding the entire shell behind its own fetch; it now paints the shell and skeletons only the content |
| Heavy client libs dynamically imported | done | `QCPlayer` via `next/dynamic` `ssr:false`; `ScenePlayer` imports wavesurfer inside its effect because that route is a server component |
| Clerk dynamically imported | **missing** | `ClerkProvider` wraps the root layout and is needed for auth during SSR; deferring it with `ssr:false` risks the signed-in render, so it was left alone rather than changed unverified at speed |
| Chart components dynamically imported | n/a | no chart library in the tree |
| No blocking data fetch in shared layout | done | `app/dashboard/layout.tsx` only wraps `ClerkGate` |
| `<Link>` with prefetch for nav | done | all `SiteNav`/`AppShell` links are `next/link`; prefetch is on by default in production |
| Lazy-load below-the-fold on `/` and `/explore` | n/a | both are static server components of plain markup and inline icons, prerendered at build; there is no heavy below-the-fold payload to defer |
| EventSource cleaned up on navigate-away | done | `useStage` closes the stream in its unmount effect |
| Job state recovered via `GET /jobs/{id}` | done | job id persisted per stage in `sessionStorage`, re-read on mount; running re-attaches, finished restores the result |
| Hydration errors and console warnings cleared | **unverified** | needs a browser console |
| Route × scenario verification matrix | **partial** | server-side and behavioural rows measured below; the browser-only rows are not |

### Verification, run against the built app

`pnpm start` plus the API on 8000, `MODE=demo`. Server-side response for a cold request on each route:

| Route | Status | Server ms | Rendered |
|---|---|---|---|
| `/` | 200 | 34 | yes |
| `/studio` | 200 | 4 | yes |
| `/explore` | 200 | 69 | yes |
| `/dashboard` | 200 | 9 | yes |
| `/scene/[id]` cold from a copied link | 200 | 10 | yes |

Behaviour verified against the running server, not by reading code:

| Claim | Result |
|---|---|
| wavesurfer is not in the initial `/studio` payload | confirmed, the code split holds |
| `GET /jobs/{id}` reports `running` mid-run, which is what recovery reads | confirmed |
| demo pacing is real, not instant | analyze 7.0s, direct 17.2s, qc 10.7s against 7/17/10 targets |
| the full three beats run end to end | 34.9s, verdict `hold`, planted flaw flagged on `l3`, Producer `regenerate`, A/B present |
| publish writes a share | `/scene/05699bc640bb0699` |

**This found a real bug that reading the code did not:** `GET /scenes` was returning four scenes, not
six, so the console's picker was missing both scenes the demo actually runs on. Fixed, and `preflight`
now fails if any entry carries no source text.

**Still not verified, and needs a human at a browser.** No browser automation is available here, so
perceived load, hydration warnings, console warnings, back/forward across a studio run, and the
no-layout-shift claim are all unmeasured. Those five rows are the outstanding part of this workstream.

## Workstream 3 — demo content

| Item | State | Note |
|---|---|---|
| Cache rebuilt from a real live run | done | `scripts/capture_live.py`; no value is hand-authored |
| Hero scene, multi-voice, ≤1500 chars | **reverted, deliberately** | see "the flaw does not survive neural TTS" below |
| Music bed ducked, SFX placed, mixed | done | `ASSETS_DIR` enabled; `audiomix` sidechain duck |
| Genuinely cinematic | **partial** | four captured scenes are real multi-voice speech with bed and SFX; the two demo scenes keep the `say` stand-in, for the reason below |
| Flawed line plus corrected re-render | done, on the demo pair only | the captured scenes raise no emotion flag at all, so they claim no A/B |
| Full story health report | done | beats, valence, arc overlay, stability band, foreshadowing, hook band, confusion hotspots, one-click rewrite |
| Full QC report | done | per-line dual path, WER/CER (whisperx installed), LUFS, voice distinctiveness, verdict, Producer verdict with reasoning |
| Explore feed, 5-6 scenes | done | six published through the real publish path |
| Listen counts | **deliberately not done** | fabricating engagement numbers would breach the honesty guardrails; view counts are left at their real value |
| Populated share page | done | publish writes a share per scene with cover and metadata |
| Every cached asset validates through the live schemas | done | `capture_live` writes only `model_dump()` output; test asserts each entry parses |

### The flaw does not survive neural TTS

Recapturing the hero on neural TTS silently removed the moment the whole demo turns on, and it took
three captured scenes to notice. The dual-path check raises an emotion flag only when the acoustic leg
reads **low** arousal against a **high**-arousal direction. Measured against the 0.42 threshold:

| Take | Arousal | Both legs |
|---|---|---|
| directed, as the script asks | 0.472 - 0.698 | agree |
| instructed monotone and flat | 0.531, 0.591 | agree |
| instructed cheerful, a deliberate misdirection | 0.752 | agree |

Neural TTS does not go below the threshold on demand, and the misdirected take measured *higher* than
the directed one, because the prosody leg reads arousal and cheerful is as aroused as afraid. Across
three captured scenes not one emotion flag was raised: every flag was pacing or a proper noun.

`gen_renders` drives `say` prosody directly and can produce a genuinely flat line, which is why
`preflight` can measure it. So the two demo scenes are marked `capture: False` and keep those renders,
and the four captured scenes stand alongside them for the feed and the share pages. Widening the
arousal threshold would have made the demo pass by making the check unable to fail.

**ElevenLabs quota is exhausted** (`quota_exceeded`, 10000 limit). The render ladder now falls to
OpenAI `gpt-4o-mini-tts`, which is why the capture completes at all. When credits return, rerun
`uv run python scripts/capture_live.py` to recapture on v3.

### One gap left open deliberately

In demo mode a paste that is **not** in the cache still falls through to `pipeline._generic_analysis`,
which builds beats and a "Moderate 50" cliffhanger from sentence splitting. It is deterministic, offline
and labelled `demo`, so it breaks no measurement guarantee, but it is a fabricated reading of text nothing
analysed, and it is the closest thing left to the "offline draft" workstream 1 set out to delete.
`_generic_qc` is different and fine: it measures nothing, asserts nothing and holds.

The honest alternative is for demo mode to refuse an uncached paste and say so. That changes tested
behaviour, so it is flagged rather than changed unannounced hours before a demo.

## Workstream 4 — approved improvements

| Item | State | Note |
|---|---|---|
| 4.1 Writers Room roster | done | `WritersRoom` names all nine agents across four stages with a status light per stage |
| 4.1 README diagram and pitch copy match | done | README carries the four-stage agent table |
| 4.2 Producer as up-front orchestrator (`PRODUCER_ORCHESTRATOR`) | **partial** | `orchestrator.py` plans the run over a fixed routine catalogue and cannot invent a step; the Agents SDK trace view is not built |
| 4.3 Persona-ensemble audience simulator (`AUDIENCE_PANEL`) | done | five personas react concurrently on the cheap model; disagreement is surfaced first |
| 4.4 Cliffhanger labelled a diagnostic everywhere | done | studio panel and `copy.ts`; no binge-probability number anywhere |

## Workstream 5 — this audit

Written. The checklist it was supposed to be driven by is absent from the repo.

## Locked directives

Grepped across code, docs and cached demo content.

| Directive | Result |
|---|---|
| No "Earwitness" anywhere | clean, 0 occurrences |
| Tagline verbatim | "The quality layer for AI audio drama" in `README.md` and `copy.ts` |
| No brand analogies ("X for Y") | clean |
| No precise series counts | clean |
| GPT attribution: 5.6 is Director and story critic, never the audio judge | holds; `copy.ts` states the audio QC runs on `gpt-audio` |
| Banned claims (churn %, pay %, conversion, absolute suspense, 95% emotion) | clean, `preflight` greps `copy.ts` + `README.md` + `ARCHITECTURE.md` |
| No em or en dashes in user-visible surfaces | clean, 39 surfaces checked |

One stale claim was found and fixed during the grep rather than left to rot: the FAQ said OpenAI TTS
"can't do multi-speaker drama" and that ElevenLabs was the only renderer, which stopped being true
the moment the OpenAI rung shipped.

## Standing rules

| Rule | State |
|---|---|
| Strict JSON schemas, enums, nullable unions, `additionalProperties:false` | done, `Strict` sets `extra="forbid"` |
| Three-beat 90-second demo, no fourth beat | holds |
| Demo endpoints unauthenticated | holds: `/analyze`, `/direct`, `/qc`, `/publish` take no auth |
| Docs current with the build | done — README and ARCHITECTURE describe the two modes, the render ladder, the capture tool and the roster |

## Ranked follow-ups

1. **The WS2 browser verification matrix.** The only item that needs a human. Nothing in this session
   opened a browser, so perceived load, hydration warnings and the back/forward path are unverified.
2. **Recapture on ElevenLabs v3** once credits return: `uv run python scripts/capture_live.py`. The
   four captured scenes are currently OpenAI speech.
3. **The uncached-paste path** in demo mode, described above.
4. **The Agents SDK trace view** for 4.2, if the orchestrator is going to be shown to judges as a trace.
5. Clerk dynamic import, if the signed-in render can be verified afterwards.
