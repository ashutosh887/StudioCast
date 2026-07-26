# StudioCast — working agreement

The quality layer for AI audio drama: **Story Analysis → The Director → Audio QC**, with the
Producer's release decision above Stage 3. Built for the Pocket FM "Zero to One" hackathon
(IIM Bangalore).

**`README.md` is the product truth. `ARCHITECTURE.md` is the system truth. This file is how to work
in the repo.** Live identifiers and ops state live in `localdocs/INFRA.md`, which is gitignored.

## Layout

| Path | What |
|---|---|
| `README.md` | Public front door. Lean by design. |
| `ARCHITECTURE.md` | System design: pipeline internals, degradation ladders, data layer, deploy, CI. Keep it current as things land. |
| `LICENSE` | Proprietary, all rights reserved. This repo is source-visible, not open source. |
| `api/` | FastAPI, Python 3.12, **uv**. Flat module layout — `pipeline.py` orchestrates, `producer.py` decides, `qc_live.py` / `ser.py` / `prosody.py` / `asr.py` measure, `db.py` fronts three backends. |
| `web/` | Next.js 16, **pnpm**, Tailwind. `app/studio` is the demo surface. Read `web/AGENTS.md` first — this Next.js has breaking changes from what you remember. `lib/chapterfile.ts` is the only place an upload becomes chapter text; `public/hero-background.png` is the supplied hero artwork and must stay byte-identical. |
| `api/cache/` | The offline demo. `manifest.json` and the renders it names are committed, because seven of the nine are captured model output CI cannot rebuild; `renders/live-*.wav` and `*-mixed.wav` stay ignored. `scripts/gen_renders.py` rebuilds the two stand-ins. **They are real speech via `/usr/bin/say`** on darwin, with the old sine-tone path kept as the Linux CI fallback, because CI runs `--verify` on `ubuntu-latest`. Each line is pasted at its manifest `start_s`, so every timeline entry and both frame counts stay literally true and the manifest never needs editing. |
| `api/databricks/` | Workspace-side SQL (Delta ingest, catalog views, CI grants). `databricks.yml` at the root is the asset bundle. |
| `.github/workflows/` | `ci.yml` (PR only), `deploy-api.yml` (push to `api/**`), `databricks.yml` (validate always; deploy/ingest gated). |
| `localdocs/` | **Gitignored, never commit it.** `INFRA.md` (live identifiers, ops state, deploy traps), `DECISIONS.md`, `KNOWLEDGE.md`, `DEMO.md`, `GTM.md`, `todo.md`, `copy.md`. Read them before proposing anything; they carry decisions already made. |

## Commands

```bash
cd api && uv run pytest                        # 82 tests
cd api && uv run python scripts/preflight.py   # the gate — run before any rehearsal or commit
cd api && uv run uvicorn main:app --reload --port 8000
cd web && pnpm lint && pnpm build
python3 api/scripts/gen_renders.py --verify    # rebuild the gitignored demo audio
```

`preflight` is authoritative. It runs the three beats in-process with no network and checks the
honesty guardrails, the eval figures, the data layer and both cached scenes. **DEMO READY + exit 0
is the bar.** Optional live seams reporting `○` is expected, not a failure.

Gotcha: `uv` wants to re-lock, and re-locking while a dev server holds the venv fails. Stop the
server first, or expect a confusing error.

Gotcha: **the mode toggle reads `/mode` from the API, so with no backend running the UI reports "Live
is unavailable until an API key is configured" even when the key is fine.** That message describes
`live_available: false`, which is `bool(openai_api_key)` as the *server* sees it. Check the server is
up before believing it. `uvicorn` must start from `api/`, because `config.py` loads `env_file="../.env"`
relative to the working directory.

## Feature flags

Every addition sits behind a flag and **off must equal the previous behaviour exactly.** A flag off
leaves its field empty, and the UI renders nothing rather than an empty panel.

| Flag | What it adds |
|---|---|
| `QC_REPORT_CARD` | The five-row chapter report card above the Producer verdict in Beat 3. |
| `AUDIENCE_PANEL` | Listener personas react in parallel, disagreements surfaced. |
| `PRODUCER_ORCHESTRATOR` | Up-front Producer planning call that selects among fixed routines. |
| `SERIES_LIBRARY` | `/series` and `/series/[id]`, the chapter library with upload and autosave. Off returns 404 from every series route. |
| `DEMO_MIX` | Bakes the matched bed and SFX into a cached render on first serve. **Off, deliberately:** the bank in `api/assets` is generated synthesis, and under real speech it reads as beeps rather than atmosphere. Turn it on when that bank is real audio. |

## Documentation is the primary memory

**The `.md` files are the source of truth, not a session's context.** Every session ends with them
100% current. If work landed and no doc changed, the session is not finished.

| File | Committed | Update it when |
|---|---|---|
| `README.md` | yes | A feature, route, endpoint, command or headline number changes. |
| `ARCHITECTURE.md` | yes | Any design decision, degradation ladder, backend, deploy step or CI job changes. |
| `CLAUDE.md` | yes | A convention, gotcha or working rule changes. |
| `localdocs/INFRA.md` | **no** | Anything deployed changes: identifiers, row counts, spend, volume state, open questions. |
| `localdocs/DECISIONS.md` | **no** | A decision is made, with the reasoning that would otherwise be lost. |
| `localdocs/todo.md` | **no** | Scope moves. |

Two failure modes to check for by name, because both have happened here:

- **A stale number.** The README claimed 60 tests when the suite had 65. Any figure in a doc must be
  re-derived from a real run, never carried forward.
- **A doc that describes the plan rather than the build.** If a doc says something is done, it must
  be verifiable by running something. Otherwise label it as gated, planned or unverified.

## What must not leak into a committed file

The repo goes public. `README.md`, `ARCHITECTURE.md` and this file describe **shapes**, never
**identifiers**. Workspace hosts, warehouse ids, catalog and volume paths, service principal ids,
app urls, MLflow experiment ids and auth instance slugs belong in `localdocs/INFRA.md`.

Before committing a doc change, check: would this paragraph help a stranger find the account?

## Who sees what

`/`, `/audience` and `/report-card` are for a visitor who has not signed in, and `proxy.ts` redirects
a signed-in creator off them to `/studio`. Share pages and `/explore` stay open to everyone: a shared
link has to work whoever opens it, so never gate them. On `/studio`, paste and upload sit behind
sign-in, so a visitor can run the chapters this build ships with and nothing else. `/explore` lists
only shares that have a render, because a card with no audio is a dead card.

Uploads go through `web/lib/chapterfile.ts` and nowhere else. It reads `.txt` / `.md` / `.docx` /
`.pdf`, and refuses anything else by name rather than generically. Both heavy parsers are dynamically
imported, so keep them out of the static import graph.

## ffmpeg

`audiomix.binary()` is the **only** place ffmpeg is resolved — never reintroduce a bare
`shutil.which("ffmpeg")`. Order: `FFMPEG_BINARY` → system `PATH` → `imageio-ffmpeg`'s bundled static
build. Rung 3 exists because Databricks Apps has no system ffmpeg and no `apt`, so the wheel is the
only way the hosted mix, LUFS badge and mp3 export work rather than degrade.

It lives in the **`hosted` optional extra**, so `api/requirements.txt` (what Apps installs) must be
regenerated with it:

```bash
cd api && uv export --no-hashes --no-dev --extra hosted --format requirements-txt -o requirements.txt
```

Forget the `--extra hosted` and the deployed app silently loses ffmpeg. `preflight` reports the
resolved rung and fails if the build is missing `loudnorm` / `sidechaincompress` / `amix` / `aloop`.

## Deploy and infrastructure

Topology, gotchas and the reasoning are in `ARCHITECTURE.md`. **Live identifiers, current row
counts, spend, volume state, the three deploy traps and the open hosted-runtime questions are in
`localdocs/INFRA.md`.** Read that file before touching anything deployed; it is the operational record
and it is deliberately not committed.

Two rules that matter regardless:

- **The warehouse and the App both bill while awake.** Leave the warehouse STOPPED. Stop the App
  when done with it.
- `bundle deploy` creates the App and `bundle run` wakes the warehouse, so both are off by default
  in CI and need an explicit opt-in. **Don't ungate them.**

## Code style

- **No comments.** Prune existing ones on every pass. Pre-existing modules carry 0–1 inline
  comments each; match that. Check yourself before claiming compliance: `grep -c '^\s*#' <file>`
  against a pre-existing module.
- **Docstrings are one or two lines.** A module docstring says what the seam is, and at most one
  sentence a future cleanup would break. Extended reasoning belongs in `ARCHITECTURE.md` or
  `localdocs/DECISIONS.md`, never as a wall of prose at the top of a file. This was over-corrected once
  already: modules carried 20-line essays. If you need a paragraph, you need a doc.
- **No bloat.** No new file, dependency or abstraction that isn't needed. Named constants over
  explanatory prose. Delete dead code as you find it.
- **No em dashes or en dashes** in anything user-visible: shipped UI copy, page text, streamed
  strings, cached fixture text, `README.md`, `ARCHITECTURE.md`. Restructure the sentence into two
  sentences, a colon, or a comma. Don't blanket-swap `—` for `-`.
- **Latest versions**; verify actual latest before pinning.

## Honesty guardrails — non-negotiable

These are enforced by tests and by `preflight`, and they are also the answer to the judges' hardest
questions. Never weaken one to make a demo smoother.

- **Never claim a measurement that wasn't taken.** Every emotion reading records its rung
  (`ser_basis` = `model` / `prosody` / `text`, `audiollm_basis` = `audio_llm` / `text`), and a
  text-derived reading is never presented as if it heard the audio. Cached fixtures assert no basis
  and no arousal at all. Every measurement field is nullable, and absence survives to the UI.
- **The planted flaw is real.** The flagged line is acoustically flat in the samples; `preflight`
  measures it. There is no "always flag this line" detector, and never add one.
- **The Producer reads measurements, never audio.** The audio critics stay the SER model and
  `gpt-audio`. Its confidence is labelled self-reported and uncalibrated. It never replaces the
  rule's verdict — both are returned so a reviewer can disagree with either. Unknown stakes block.
- **Two run modes and no third.** `demo` serves the cached scenes with no network; `live` calls every
  real seam and reads no fixture. Every stage is labelled with the mode it ran in. A live seam that
  fails raises `StageFailed` and reaches the client as an error: never a silent downgrade to a draft.
  Measurement provenance is a separate axis and stays (`ser_basis`, `audiollm_basis`, the Producer's
  `basis` of `model` / `policy`). A deterministic decision is labelled `policy`, never a model.
- **Banned claims** (churn %, pay %, conversion numbers, "absolute suspense", 95% emotion) appear
  nowhere in shipped copy, `README.md` or `ARCHITECTURE.md`; `preflight` greps all three. Classifier
  numbers are reported as **agreement** (accuracy / κ / macro-F1), never as absolute quality.
- Model attribution stays exact: GPT-5.6 is the Director and story critic, **not** the audio judge.
- Stay all-OpenAI on the stage path. Don't swap providers near a demo.

## Scope

Build everything the docs commit to; never silently drop a feature. If something can't be finished,
finish everything else and say plainly what was left and why — scaling down is the user's call.
Prefer wiring a live integration and **gating it on config** over cutting it.

Tests are lower priority than shipping features during the build push — but a test that locks a
demo-critical behaviour (like the two scenes resolving differently) is worth writing.

## Git

- **During the hackathon build push: commit and push green work on `main` without asking**, then say
  so in one line. Green means the suite passes and `preflight` is DEMO READY exit 0. Being asked
  every time was itself the complaint. Still ask for history rewrites, force pushes, deletions, or
  anything outside `main`; revert to asking once the hackathon is over.
- Conventional commits, human voice, no AI attribution or co-author trail. Author is `ashutosh887`.
- **Commit at the level of a change someone would care about, not per file touched.** A reader
  scrolling the history should see a product being built, not a log of chores. Group the whole of
  one coherent change into one commit: docs restructure is one commit, not seven.
- **Subjects are plain and standard.** `docs: split architecture out of the README` is right.
  `chore: update stuff`, `fix: small fix` and a subject narrating the session are all wrong. No
  emoji, no exclamation marks, no "finally", no commentary on how hard it was.
- Body only when the change needs a why. Otherwise the subject stands alone.
- **`ashutosh887` is the only identity for this repo.** This machine has two `gh` accounts, so check
  `gh auth status` before any `gh` write and switch with `gh auth switch --user ashutosh887` if the
  active one is wrong. With that verified, `gh` is fine for secrets, workflow runs and PRs.
- Push with **plain `git`** over the `github-ashutosh887` SSH alias.
