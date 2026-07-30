# Architecture

How StudioCast is put together, and why. For what it does and how to run it, see
[README.md](README.md).

## Contents

- [System shape](#system-shape)
- [The pipeline](#the-pipeline)
- [Degradation ladders](#degradation-ladders)
- [ffmpeg resolution](#ffmpeg-resolution)
- [Data layer](#data-layer)
- [Schema and persistence](#schema-and-persistence)
- [The flywheel](#the-flywheel)
- [Deployment](#deployment)
- [Continuous integration](#continuous-integration)
- [Testing and the preflight gate](#testing-and-the-preflight-gate)

## System shape

Two deployables. A Next.js frontend and a FastAPI backend, split because Stage 3 is the part that
matters and Stage 3 is Python: acoustic emotion, prosody analysis and transcript alignment have no
JavaScript equivalents, and a serverless function cannot host model weights or survive a render that
takes 30 to 60 seconds.

```
┌─────────────┐     SSE      ┌──────────────┐
│  Next.js    │ ◀──────────▶ │   FastAPI    │
│  /studio    │   REST       │              │
└─────────────┘              └──────┬───────┘
                                    │
        ┌───────────────────────────┼───────────────────────────┐
        │                           │                           │
   ┌────▼─────┐              ┌──────▼──────┐            ┌───────▼──────┐
   │ Stage 1  │              │  Stage 2    │            │   Stage 3    │
   │ Analysis │─── beats ───▶│  Director   │── audio ──▶│   Audio QC   │
   └──────────┘              └─────────────┘            └───────┬──────┘
        │                                                       │
        │  tension / cliffhanger read                    flags + measurements
        └────────────────────────┬──────────────────────────────┘
                                 │
                          ┌──────▼───────┐
                          │ The Producer │  publish / hold / regenerate
                          └──────┬───────┘
                                 │
                    ┌────────────▼────────────┐
                    │  operational store      │  sqlite | postgres | mongo
                    │  + append-only flywheel │
                    └────────────┬────────────┘
                                 │ parquet export
                          ┌──────▼───────┐
                          │  lakehouse   │  Delta tables + catalog views
                          └──────────────┘
```

The backend is a **flat module layout**, deliberately. `pipeline.py` orchestrates, `producer.py`
decides, `qc_live.py` / `ser.py` / `prosody.py` / `asr.py` measure, `db.py` fronts the backends. There
is no service or repository layer, because at this size an extra directory tree costs more to read
than it saves.

### Long jobs and SSE

Stage 2 and Stage 3 are slow enough that a request/response call would time out on a hosted runtime.
Both run as jobs:

- `POST` the stage, get a job id back.
- `GET /jobs/{id}/stream` for a server-sent event stream of progress and results.
- `GET /jobs/{id}` to recover a dropped connection, which **replays terminal state** rather than
  returning nothing.

Failure propagates as an event, not a silent stream close. A dropped SSE connection that just stops is
indistinguishable from a slow one, so every terminal outcome is an explicit event.

### Reusing a finished live run

A live stage that already ran on the same input is replayed from `api/cache/runs` rather than billed
again, keyed on the normalised chapter text plus, for QC, a fingerprint of the script the render would
be made of. Re-directing a scene therefore does not get answered with the old QC report. The key also
carries a **schema version**, and a write evicts every entry from a superseded one: without that, a
report produced by a since-fixed stage replays for the whole TTL, which is how a run kept coming back
with no loudness reading long after ffmpeg resolved. `fresh` on any stage request bypasses the cache.
Demo mode does not use it, because the fixtures are already the answer.

## The pipeline

### Stage 1, Story Analysis

The chapter is split into beats and critiqued against a fixed rubric, so the output is comparable
across runs rather than being whatever the model felt like emphasising. Structured output is
strict-schema on every call.

The **arc classifier** fits control points against Reagan's six shapes by Pearson correlation. Its
interesting part is the **stability band**: the same text is re-scored with perturbed valence to find
how far the reading can drift before the shape label flips. A narrow band means the label is load
bearing, a wide one means it is a coin toss, and the UI shades it accordingly. A single label with no
band would be the dishonest version of this feature.

Stage 1 also produces the tension and cliffhanger read per beat, which is what the Producer later uses
to weigh a defect. That coupling is the reason the two cached scenes resolve differently: it comes out
of the analysis, not out of the fixture.

### Stage 2, The Director

Casting, per-line emotion direction, and cue spotting for SFX and music, all in one strict-schema
`PerformanceScript`. Casting carries a stated rationale per character, and **voice-lock** persists the
cast per project so chapter two sounds like chapter one.

One real constraint shapes the casting code. The renderer's voice list is fixed and small, so an
unconstrained Director invents voice ids that do not exist. The Director casts strictly from the
catalogue the renderer actually offers, and when a directed voice is not in it the cast reassigns and
**discloses the substitution in the rationale** rather than silently swapping.

The mix is ffmpeg: the music bed ducked under dialogue with `sidechaincompress`, SFX overlaid,
integrated loudness measured with `loudnorm`. Every pad in that graph is labelled explicitly. Left
unlabelled, ffmpeg pairs them in chain order, which fed `sidechaincompress` the dialogue as its main
input and the bed as its key: the dialogue got ducked by the bed and the bed was then dropped, so no
scene ever shipped with atmosphere under it while the mix reported success.

Emotion and pitch are read off the dialogue before the mix, not after, so a bed can never colour a
measurement. `QCReport.dialogue` carries the dry filename; `render` is what plays.

The bank those cues resolve to is generated, not sampled, so a fresh clone has atmosphere with no
network and no licence question. `scripts/gen_assets.py` writes four beds and eight effects into
`ASSETS_DIR`; a bed is low partials over filtered noise, and the drift under it is shallow and slow
because anything faster reads as a tremolo rather than as a room. `DEMO_MIX` bakes the same bed and
effects into the cached renders. It is off: generated synthesis survives on its own but reads as beeps
under real speech, so demo mode ships the voices until that bank is real audio. Off leaves the mix as
bare dialogue, and cue matches are still reported and labelled lexical.

### Stage 3, Audio QC

The verification stage, and the reason the project exists.

**Transcript diff.** Re-transcribe the render and compute per-line WER, with proper-noun CER handled
separately because a mangled character name matters more than a dropped article.

**Dual-path emotion.** Two independent readings of each rendered line:

| Path | What it is |
|---|---|
| Acoustic | A non-LLM model reading the waveform. No text involved. |
| Audio-LLM | An audio-native LLM asked what the delivery sounds like. |

A line is flagged **only when both disagree with the direction.** One agreeing path clears it.

This rule is the whole design. The audio-LLM is not reliable enough to trust alone, and it has earned
that: asked twice about the same clip it can answer differently. It is one opinion, not a measurement.
The acoustic path has the opposite failure mode, being stable but coarse. Requiring agreement means a
flag needs two unrelated failure modes to line up, which trades recall for precision. On a
publish gate that is the correct trade.

**Everything else measured:** pacing in words per minute, integrated LUFS, mean-F0 separation between
speakers, and an IPA guide for proper nouns.

**The report card** (behind `QC_REPORT_CARD`) collapses all of that into five fixed rows a reviewer can
read from the back of a room: Emotion, Pronunciation, Continuity, Pacing, Loudness. `reportcard.py`
derives it from the report and measures nothing itself, which is what keeps it honest. A row is `clean`
or `flagged` only when something was actually measured behind it, and `not_measured` otherwise: the
Continuity row reports `not_measured` in this build because the cross-chapter cosine needs voice
embedding weights that are not installed, and it says exactly that rather than reporting clean. The
basis suffix is printed only when both emotion paths recorded one, so a cached fixture that asserts no
basis is never labelled dual-path.

### Feature pages read the build, not a copy of it

`/audience` and `/report-card` are public explainer pages behind the two landing cards that used to
point back at the console. Both are server-rendered from `GET /features`, which returns the persona
roster out of `audience.PERSONAS`, the category and status vocabularies out of `reportcard.CATEGORIES`
and `reportcard.STATUSES`, and the loudness target and pacing band out of the same constants Stage 3
measures against. Prose lives in `web/content/copy.ts`; every name, count and number on those pages
comes over the wire. That split exists because the landing panel once hand-copied the hero fixture and
drifted from it, and a page describing a flag-gated feature is exactly where that happens again. The
pages also render the flag and the run mode as the running build reports them, so a reader is told when
the panel is live-only rather than being shown a feature the demo path never runs.

### The series library

Behind `SERIES_LIBRARY`, and **off in this build**: the web app no longer ships a signed-in surface
to reach it from, so the flag stays false and every series route 404s. The API modules stay in the
tree. `series` and `chapters` live in all three operational backends with the same columns, so
switching `DB_BACKEND` cannot change a response, and `series.py` is the only module that writes them
and it runs no stage.

### One reader for an uploaded chapter

`web/lib/chapterfile.ts` is the only place an upload becomes chapter text, now used by the console
drop zone alone, after the source picker and the series uploader had drifted to different accepted
types and different rejection wording. `.txt` / `.md` are read directly, `.docx` through
mammoth and `.pdf` through pdfjs, both dynamically imported so neither reaches the first load. A
type it cannot read is refused by name: a recording is told that StudioCast writes the audio and a
chapter comes in as text, an image is told nothing here reads text off a picture, and a PDF that
yields no text is told it needs OCR. That matters because the failure to avoid is a silent empty
chapter running through three stages.

### The build is public demo only

There is no sign in, no sign up and no account. Clerk is gone from `web/`, and with it the
dashboard, the series library, the account settings and the run mode toggle. What is left is the
pitch pages, the console, the share pages and the explore feed, all open to everyone.

`proxy.ts` no longer authenticates anything. It returns 404 for `/dashboard`, `/series`, `/sign-in`,
`/sign-up` and `/api/mode`, so a stale link or a bookmark reaches a not-found page rather than a
half-wired surface. The routes themselves are deleted; the guard is there so removing a route and
removing its entry point cannot drift apart. `/explore` still lists only shares that have a render,
since a card with no audio is a dead card on the feed.

The run mode is now whatever the deployment sets. `POST /mode` stays behind `ADMIN_KEY` on the API,
but nothing in the browser can reach it: the web route that held the key server-side is gone.

The per-character continuity column stays empty in this build. Cross-chapter drift needs voice
embedding weights that are not installed, and an empty column is the honest reading.

### The Producer

Stage 3's rule is mechanical: any flag means hold. That is correct and insufficient, because it cannot
weigh a defect against what the beat is worth.

The Producer takes the same signals the rule saw, direction and both emotion legs and WER and pacing
and loudness, plus Stage 1's read on what the beat is carrying, and returns publish, hold or
regenerate with reasoning. Three properties are load bearing:

1. **It reads measurements, never audio.** The audio critics stay the acoustic model and the
   audio-LLM. The Producer is a reasoning layer over their output.
2. **It never replaces the rule.** Both verdicts are returned. A reviewer sees "rule said hold,
   Producer said publish" and can disagree with either.
3. **Its confidence is self-reported and uncalibrated**, and labelled that way everywhere it is shown.

In demo mode it runs a deterministic policy over the same inputs, labelled `basis: policy` rather than
dressed up as a model. The mode a stage ran in and the basis a reading was taken on are two separate
labels, and neither substitutes for the other.

Unknown stakes block. If Stage 1's read is missing, the Producer does not guess, it holds.

## Degradation ladders

The single most load-bearing design decision in the repo: **every external dependency degrades one
rung at a time rather than failing its stage**, and **every rung is recorded in the output.**

| Capability | Ladder |
|---|---|
| Render | OpenAI `gpt-4o-mini-tts` → a local model |
| Acoustic emotion | Local model → dependency-free prosody proxy → text proxy |
| Transcript | Local ASR weights → assume match, and say so |
| Mix and loudness | ffmpeg → dialogue passthrough, loudness `null` |
| Blob storage | Object store → local `/renders` path |
| Store | Postgres or Mongo → SQLite |

The render ladder earned its shape the hard way. It began with a single hosted rung on a third-party
voice API, and when that key died mid-build it took the whole live path with it. `gpt-4o-mini-tts` is
now the top rung: one voice per call stitched into the scene, and it takes a delivery instruction, so
the Director's emotion and delivery note reach the renderer rather than being pasted into the words.
`qc_live.renderer()` reports which rung will actually run, so casting resolves against voices that exist.

The recording is the honest half. A reading derived from text is **never** presented as if it had
heard the audio, so each emotion reading carries the basis that produced it (`model`, `prosody` or
`text` for the acoustic leg; `audio_llm` or `text` for the LLM leg), and the UI renders that
distinction. The render ladder records its rung the same way, as `render_basis` on the report. It has
to: the local rung takes neither a per-take seed nor a delivery instruction, so a regenerate that
lands there re-measures the same audio, and a report that did not name the renderer would read as if
a fresh take had been cut.

The prosody proxy exists specifically to keep the two paths independent offline. Without it the
acoustic leg fell back to the same text classifier as the audio-LLM leg, which collapses two
independent paths into one and quietly destroys the entire dual-path argument. It reads loudness,
energy dynamic range and F0 variability straight from the rendered PCM with stdlib only. It claims an
arousal **band** and nothing finer, because valence is not acoustically reliable.

### Absence must be expressible

A `QCReport` field that cannot be null forces the no-measurement path to invent a number. This
actually happened: with nothing rendered, Stage 3 reported `wer 0.0`, 140 wpm, four `neutral` emotions
and `-16.0 LUFS`, and the Producer then cited that loudness as evidence. Nobody wrote a lie. The type
made "no loudness" inexpressible.

So every measurement field is nullable, and absence survives to the UI. An empty flag list means
"nothing was checked" as often as "nothing was wrong", so an unrendered scene holds with *"nothing was
rendered, so nothing was measured"*. A `null` reaching the frontend must never render as
`NaN LUFS · broadcast-ready`.

## ffmpeg resolution

`audiomix.binary()` is the **only** place ffmpeg is resolved in the entire codebase. Never reintroduce
a bare `shutil.which("ffmpeg")`.

1. An explicit configured path, so an operator can pin a specific build. Both the environment variable
   and the `.env` key are read, because pydantic-settings parses `.env` without populating
   `os.environ`, so an env-only lookup silently ignores the `.env` value.
2. The system binary on `PATH`, which is what a developer machine has.
3. **The `imageio-ffmpeg` bundled static build**, a pip wheel.

Rung 3 exists because the hosted runtime has no system ffmpeg, no `apt`, no root and no Dockerfile, so
a wheel is the only way it gets one. It ships in the `hosted` optional extra, which means
`api/requirements.txt` has to be regenerated with that extra or the deployed app silently loses ffmpeg:

```bash
cd api && uv export --no-hashes --no-dev --extra hosted --format requirements-txt -o requirements.txt
```

Verified rather than assumed: the bundled build carries `loudnorm`, `sidechaincompress`, `amix`,
`aloop` and `libmp3lame`, which is everything called, and with `PATH` emptied it produces a
byte-identical ducked mix and the same measured LUFS as the system binary. `preflight` prints which
rung resolved and fails the filter check on a stripped build. The hosted path is therefore
full-fidelity, not degraded; the degrade-to-WAV branches remain for a runtime where even the wheel is
missing.

## Data layer

`DB_BACKEND` selects the operational store. All three are full parity, meaning same tables, same
column names, same value types, so no API response can tell them apart.

| Backend | Configured by | Use |
|---|---|---|
| `sqlite` | default | The demo. Local file, WAL mode, sub-0.1 ms reads, needs no network. |
| `postgres` / `lakebase` | a Postgres DSN | Deployed. Managed Postgres plugs in as a DSN. |
| `mongo` | a Mongo URI | If you prefer a document store. |

Verified: every backend method returns identical values, and the full three-stage path plus publish,
share, export and the flywheel runs green on Postgres with hot-path reads at 0.31 to 0.33 ms median.

**The lakehouse is deliberately not the operational store.** A SQL warehouse is OLAP, where a share
page read or a voice-lock lookup costs seconds instead of sub-millisecond. So the split is OLTP in
Postgres, SQLite or Mongo, and OLAP in Delta, fed by the parquet export.

## Schema and persistence

There is **no migration tool**, deliberately. `db.py` runs `CREATE TABLE IF NOT EXISTS` for every
table on connect, on all three backends. It is idempotent, additive only, and needs no deploy step:
pointing at an empty Postgres or Mongo is enough.

The tradeoff is explicit. It cannot express a destructive change. Renaming or retyping a column needs
hand-written SQL, and adding a **non-null** column without a default would break an existing row, so
new columns are added nullable.

**A hosted container's SQLite is ephemeral.** With no persistent volume, the database file is lost on
every restart and redeploy, so published scenes, share links, voice locks and flywheel rows written
there do not survive. That is fine for the cached demo path and wrong for anything durable. Making it
durable is one variable, a Postgres or Mongo connection string, with no schema step because of the
bootstrap above. Until one is set, treat hosted publishes as disposable.

Because of that, **startup publishes the cached scenes into an empty store.** A restart used to leave
the shares table empty, and the explore feed then served nothing while `/health` and every other
endpoint still looked healthy, which reads as a dead product rather than a cold one. `_seed_shares` in
`main.py` runs the same publish path `scripts/seed_explore.py` does, and only when the store has no
rows, so it can never overwrite a real one. A scene it seeds and a scene published by hand are the
same object. View counts are not invented.

## The flywheel

Two append-only tables, and they are the reason the QC data compounds:

- `qc_events`: one row per check. The directed emotion, what was measured, and what a human did about
  it.
- `qc_renders`: one row per release, including the Producer's decision and whether it overruled the
  rule.

That is a labelled quality dataset that grows every run. Exported to parquet as a fact table plus a
per-render rollup, then loaded into Delta by `COPY INTO`.

Note that **the export writes full snapshots, not deltas.** Loading two exports of overlapping data
double-counts rows. Clear the staging location before staging a fresh pair.

Workspace-side SQL lives in `api/databricks/`: `ingest_qc.sql` for the Unity Catalog DDL and ingest,
`catalog_health.sql` for the views, and `grants_ci.sql` for the CI principal's privileges. The views
are where the flywheel becomes legible: overall catalog health, where the Producer's judgement
departed from the rule, and the labelled training triples the whole thing exists to collect.

MLflow tracking (`api/tracking.py`) is gated twice: detected by import, deliberately absent from
`pyproject.toml` because it is heavy and the demo must not need it, and every call is fire and forget
so a tracking failure can never affect a QC verdict or a publish.

## Deployment

```
browser ──▶ Vercel (public) ──▶ /api/db/[...path] ──▶ hosted API (SSO-gated)
                                  server-side only
                                  holds the OAuth token
```

The middle hop is not decoration. **The API host cannot be made public**, since anonymous access and
SSO bypass are unsupported there, so a browser calling it directly is bounced to the identity
provider, taking every `fetch` and the SSE stream with it.

`web/app/api/db/[...path]/route.ts` is the only thing that talks to the API. It authenticates as a
service principal with OAuth client credentials, caches the token until a minute before expiry, and
passes the upstream body through **unbuffered** so the QC stages still stream.

Two consequences worth knowing before touching this:

- **The API host's front door consumes the `Authorization` header** for its own SSO and never forwards
  it, so an app-level bearer sent that way arrives as no header at all and every authenticated route
  answers 401. Auth therefore also accepts `X-StudioCast-Token`, and the proxy copies the caller's
  `Authorization` into it. That second header is load bearing, not redundant.
- **Bundle sync honours `.gitignore`.** The demo renders are gitignored, so they need an explicit
  sync include or every cached scene 404s on audio while the page still looks fine.

Only server-side variables hold credentials. The client bundle sees a relative API base path, so no
credential reaches the browser.

Deployment is by asset bundle (`databricks.yml`), and `api/app_entry.py` resolves the host-injected
port and binds `0.0.0.0`. The hosted config forces the cached path so a hosted instance cannot burn
credits by accident.

**Known open questions about the hosted runtime**, because nothing has exercised them yet: the CPU,
memory and disk limits; whether egress to the model APIs is permitted; and whether the sandbox lets
the bundled static ffmpeg execute. The mix, loudness badge and mp3 export are verified locally against
that rung. Hosting them is not yet a claim this repo makes.

The hosted deploy is **API only**, so there is no hosted `/studio`. One further constraint applies
there: no local model weights, so Stage 3 runs the prosody proxy plus the audio-LLM leg rather than a
local acoustic model.

## Continuous integration

Deploys and verification are deliberately separate, so a bugfix push reaches production without
waiting on the suite.

| Workflow | Trigger | What it does |
|---|---|---|
| `deploy-api.yml` | push to `main` touching `api/**` or `databricks.yml` | Deploy only. Bundle deploy, then run, then an authenticated health check that fails the run if the API does not answer 200. |
| Vercel Git integration | push to `main` touching `web/**` | Builds and promotes the frontend. Native rather than an Action, so there is no token to rotate and no runner queue. |
| `ci.yml` | pull request, or manual | The full suite, `preflight`, and web lint plus build. No secrets, no cloud cost. |
| `databricks.yml` | pull request touching Databricks paths, or manual | Bundle validate, plus Delta ingest behind an explicit manual tick because it wakes the warehouse. |

Both deploy paths are path filtered, so an API fix does not rebuild the frontend and vice versa.

Deploy is gated on purpose: creating the app and waking the warehouse both cost money, so an
unattended push would otherwise start billing. Both skip with a warning rather than a failure when
repo secrets are absent. Auth needs the host plus **exactly one** of a service principal or a personal
token, because the CLI refuses to run when it finds both, so the guard step exports one and only one.

## Testing and the preflight gate

`preflight` is the real gate, not the test suite. It exercises the demo path in-process with no
server and no network, and prints a board:

- Toolchain, including which ffmpeg rung resolved and whether it carries every filter called.
- Demo assets, checking the manifest, that every referenced render exists, and PCM format uniformity.
- The three stages end to end, plus publish, share, cover, export and HTTP range seeking.
- The honesty guardrails, including that the flagged line is **measurably** flat rather than
  hardcoded, that cached reports assert no measurement they did not take, that reported loudness
  matches the file it describes, and that the dual-path rule still flags only on mutual disagreement.
- That the published eval figures match a live run of the bench.
- Which live seams are configured, reported and never fatal.

Critical failures exit non-zero. Unconfigured live seams do not, because the demo is designed to run
fully offline.

The test suite covers the pure logic and the API surface. Note the failure mode it does not catch on
its own: the cached demo path can carry a feature that the live path never implements, so a green
suite can defend a fabrication when the fixture is the only path exercised. That is what the guardrail
checks in `preflight` exist for.
