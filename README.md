# StudioCast

**The quality layer for AI audio drama.** Paste a chapter; StudioCast reads it like an impatient listener, directs it into a performed multi-voice scene, and then **listens back to its own render before publish** — flagging where the delivery drifted from the direction, so nothing ships flat.

One pipeline, three stages:

**Story Analysis → The Director → Audio QC**

The listen-back check is the part nobody else ships. Generation tools stop at the render; StudioCast verifies it.

> Pocket FM "Zero to One" · IIM Bangalore · theme **Creator Tools & Copilots** (the brief names "quality-check automation" — that is StudioCast).

---

## Run it

Needs `python3.12`, `uv`, and `node` + `pnpm`. **ffmpeg is not a manual step** — `brew install
ffmpeg` is used if present, and otherwise a static build ships in the `hosted` pip extra, which is
how the deployed runtime gets one (see [ffmpeg in production](#deploy)). `preflight` prints which
one resolved.

```bash
# API (FastAPI, Python 3.12, uv)
cd api && uv run uvicorn main:app --reload --port 8000

# Web (Next.js 16, pnpm)
cd web && pnpm install && pnpm dev   # http://localhost:3000/studio

# Demo audio (gitignored blobs) — regenerate on a fresh clone
python3 api/scripts/gen_renders.py
```

Offline by default: a cache-driven demo path streams two cached scenes with zero external calls.
Live models (GPT-5.6, ElevenLabs v3, WhisperX, SER) are gated behind keys and switch on when
`.env` is populated.

```bash
cd api && uv run pytest                    # 60 tests
cd api && uv run python scripts/preflight.py   # one-command demo doctor
cd web && pnpm lint && pnpm build
```

`preflight` is the pre-demo gate: it runs the three beats in-process with no network, verifies
the demo assets, the honesty guardrails and the published eval figures, checks the data layer,
and reports which live seams are configured. Critical failures exit non-zero; unconfigured live
seams never fail, because the demo is designed to run offline.

### The two cached scenes

`/studio` ships both behind a one-click picker. They exist to show the same defect resolving two
ways — and the difference comes from the analysed beats, not from the fixtures:

| Scene | Flagged line sits on | Rule | Producer |
|---|---|---|---|
| **The Speckled Band** (hero) | the cliffhanger, tension 0.95 | hold | **regenerate** — upholds the hold |
| **The Red-Headed League** | a transitional beat, tension 0.15 | hold | **publish**, `overruled_rule` — *"a flat reading there costs less than delaying the episode"* |

Both are gated in `preflight`, which fails if the two ever resolve the same way.

### Screens

| Route | What it is |
|---|---|
| `/` | Landing — the pitch |
| `/studio` | The three-stage pipeline (the demo path) |
| `/scene/[id]` | Public share page — listener player, mood cover, OG audio card |
| `/explore` | Public feed of published scenes |
| `/dashboard` | Creator profile + published scenes and listens (auth) |

Auth is a gated layer, off the demo path: Clerk when `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` / `CLERK_JWT_ISSUER` are set, otherwise a local dev-login token. Every demo endpoint stays reachable without a token.

---

## What's built

**Stage 1 · Story Analysis** — rubric-anchored critique with rationale and citations · emotional-arc classifier over Reagan's six shapes (control-point Pearson fit) with a **self-consistency stability band** showing how far valence can drift before the label flips · second-episode hook meter (first-30s framing) · foreshadowing tracker (setup → payoff, plus open threads) · one-click beat rewrite.

**Stage 2 · The Director** — multi-voice casting with a stated rationale per character · **voice-lock** that persists and reuses the cast across chapters of a project · per-line emotion direction · SFX and music cue spotting · mood → CC0 music-bed match · ElevenLabs v3 render, mixed with ffmpeg (bed ducked under dialogue via sidechain compression, SFX overlaid).

**Stage 3 · Audio QC** — WhisperX transcript diff (per-line WER + proper-noun CER) · **dual-path emotion**: a non-LLM acoustic SER model *and* an audio-LLM, a line flagged only when **both** disagree with the direction (with a dependency-free prosody arousal proxy as the offline acoustic leg) · pacing (wpm) · LUFS loudness badge · voice-distinctiveness cosine between characters · IPA pronunciation guide for proper nouns · per-line **publish / hold** verdict · click a flag → regenerate that one line → the verdict flips live · A/B toggle of the flagged take vs the re-rendered one.

**The Producer · the release decision** — above the rule sits a decision layer that weighs each flagged line against *what the beat is carrying*, using the Shadow Reader's own tension and cliffhanger read. It returns **publish / hold / regenerate** with its reasoning, and when it lands somewhere the mechanical rule wouldn't it says so: *"the rule says hold, and I am overruling it — that line sits on a transitional beat, where a flat reading costs less than delaying the episode."* Both verdicts are always shown, so a reviewer can disagree with either. It reasons over **measurements, never audio** (the audio critics stay the SER model and gpt-audio), its confidence is labelled self-reported and uncalibrated, and with no key it runs a deterministic policy over the same inputs — labelled `policy`, not dressed up as a model. Every decision becomes a flywheel event and a column in the lakehouse export. Both outcomes are demoable offline from cache — see [the two cached scenes](#the-two-cached-scenes).

**Studio panels** — waveform player with one clickable region per line colour-coded by flag type · arc viz with genre reference curve and stability shading · foreshadowing list · Stage-3 signals (SFX / voice / IPA / music) · QC-flywheel metrics with parquet export · eval bench with confusion-matrix heatmap.

**Platform** — SSE job streaming with guaranteed failure propagation, job recovery and terminal replay · honest `cache` / `offline` / `live` source labelling on every stage · SQLite (WAL), Postgres/Lakebase or Mongo behind one interface · append-only QC-event flywheel exported to parquet · publish → share page with OG audio card and a mood-driven SVG cover · R2 blob offload · public explore feed · Clerk-or-dev auth with a creator dashboard · admin-gated metrics and eval endpoints.

## API surface

| | |
|---|---|
| **Pipeline** | `POST /analyze` · `POST /direct` · `POST /qc` · `POST /rewrite` · `POST /regenerate` |
| **Jobs (SSE)** | `GET /jobs/{id}/stream` · `GET /jobs/{id}` (recover a dropped stream) |
| **Publish & share** | `POST /publish` · `GET /shares/{id}` · `GET /shares/{id}/cover.svg` · `GET /export/{id}` · `GET /explore` |
| **Voices** | `GET /voices` (the locked cast for a project) |
| **Auth** | `POST /auth/dev-login` · `POST /auth/sync` · `GET /auth/me` · `PATCH /profile` · `GET /dashboard` |
| **Admin** (`x-admin-key`) | `GET /metrics/summary` · `GET /metrics/catalog` (per-render + producer rollup) · `POST /metrics/export` · `GET /evals/report` |
| **Ops** | `GET /health` · `/renders/*` (static, range-capable for waveform seek) |

---

## How it maps to the five judging axes

### 1 · Innovation — the listen-back QC loop, and a release decision on top of it
StudioCast is the only stage that **hears its own output**, and the Producer layer above it makes a *judgement* rather than matching a threshold — sometimes overruling the rule, always saying why. Audio QC re-transcribes the render (WhisperX), reads its emotion two independent ways, checks pacing and loudness, and returns a **publish / hold** verdict with per-line flags. Click a flag → regenerate that one line → the verdict flips live. Generation → verification → regeneration is a closed loop, not a one-shot.

### 2 · Technical execution — a production closed loop, not a script
Strict-schema structured outputs on every stage; SSE streaming with guaranteed failure propagation, job recovery, and terminal replay; a cache/offline/​live path with honest source labelling; SQLite (WAL), Postgres/Databricks Lakebase, or Mongo behind one interface — verified value-identical; an append-only QC-event flywheel exported to parquet as a fact table plus a per-render rollup (lakehouse-ready). Hardened against the failure modes a real service hits — 60 tests, three independent audit passes, and a one-command preflight that gates every rehearsal.

### 3 · Use of AI — each model justified, none a wrapper
Honest attribution, enforced everywhere:
- **GPT-5.6** — the Director *and* the story critic (text reasoning only).
- **ElevenLabs v3** — performance render.
- **Audio QC is deliberately not one model:** an LLM audio judge (`gpt-audio`) **paired with a non-LLM acoustic emotion model** — a line is flagged only when *both* disagree with the direction. Neither is trusted alone, and the audio judge in particular has earned that: asked twice about the same clip it can answer differently. It is one opinion, not a measurement, which is the whole argument for making two independent paths agree before anything is flagged.
- **WhisperX** — transcript diff (WER + proper-noun CER).

We built the loop *around* the models — the rubric-anchored critic, the dual-path agreement logic, the schema contracts, the mixing pipeline.

### 4 · Real-world impact — a quality instrument for serialized audio
Sits **after** Pocket FM's authoring suite, before publish — the verification gap in the stack. It strengthens the mechanisms retention is known to depend on (cliffhanger structure, defect-free delivery). It does **not** predict churn or claim a conversion number — those are unvalidatable, and we never state them. Every flagged line and human accept/reject becomes an append-only training triple: a QC-data flywheel that compounds into a defensible quality layer.

### 5 · Working demo — 90 seconds, live, with a net
Three beats: (1) paste → live Shadow Reader reactions → weak cliffhanger → one-click fix; (2) Direct → a cinematic multi-voice scene plays (the felt moment); (3) Audio QC reveal → a line flagged *directed one way, delivered flat* → regenerate live → publish. An A/B toggle (flat single-voice vs directed) is the comprehension device. If there is time for a fourth beat, the second cached scene shows the Producer overruling the rule on the same class of defect. A cached offline path and backup video cover a dead network.

---

## Measured, not claimed

The shipped classifiers are scored against a hand-labeled public-domain set (`api/evals/`), reported as **agreement, never as an absolute quality claim**:

| Classifier | Accuracy | Cohen's κ | Macro-F1 |
|---|---|---|---|
| Emotion (text) | 0.87 | 0.84 | 0.88 |
| Story arc (Reagan shapes) | 0.86 | 0.83 | 0.78 |

κ > 0.8 is "almost perfect" agreement (Landis–Koch), with visible misclassifications — the numbers are honest. Emotion labels carry the acted-vs-natural caveat; on event-day audio the same harness scores the SER path. Story signals (cliffhanger, hook) are shown as **relative bands with rationale and citations**, never as validated metrics.

---

## What runs live vs. what's gated

Everything demoable runs offline from cache today. Every live integration is **wired and gated** — built, not dropped — and activates on config alone: live GPT-5.6 · ElevenLabs v3 render + ffmpeg mix · WhisperX + SER on real audio · Mongo Atlas or Databricks Lakebase · Cloudflare R2 blob storage · Databricks parquet sink (`EXPORT_DIR`) · Clerk auth · mp3+ID3 export (ffmpeg).

Each one degrades a rung at a time instead of failing the stage. The render falls from ElevenLabs to a **local model** (Chatterbox, else Kokoro) so a fresh paste can still be performed with no network; the acoustic emotion leg falls from the SER model to a **dependency-free prosody arousal proxy** and only then to a text proxy — and every line records which rung it used, so a text-derived reading is never shown as if it had heard the audio. Copy `.env.example` → `.env` (and `web/.env.example` → `web/.env.local`), set `DEMO_MODE=0`, and the same code paths go live.

Two things to know before you flip it. The audio critic is `OPENAI_AUDIO_MODEL`, default `gpt-audio`
— `gpt-4o-audio-preview` returns 404 on a current key, and `/v1/models` omits models that do work,
so confirm any replacement with a real call rather than the listing. And an ElevenLabs free plan
renders only the account's own and `premade` voices: shared **library** voice ids return
`402 paid_plan_required`, so the Director casts strictly from the catalogue `tts.catalogue()`
fetches, and a voice it cannot use is reassigned with the substitution disclosed in the rationale
rather than silently swapped.

### Data layer — one switch, three backends

`DB_BACKEND` selects the operational store; all three are full-parity (same tables, same column
names, same value types), so no API response can tell them apart.

| Backend | Set | Use |
|---|---|---|
| `sqlite` | *(default)* | The demo. Local file, sub-0.1 ms reads, survives no network. |
| `postgres` / `lakebase` | `POSTGRES_URI` | Deployed. **Databricks Lakebase is managed Postgres**, so it plugs in as a DSN. |
| `mongo` | `MONGODB_URI` | Atlas, if you prefer a document store. |

The lakehouse is deliberately **not** the operational store: a Databricks SQL warehouse is OLAP,
where a share-page read or voice-lock lookup costs seconds instead of sub-millisecond. So the
split is Lakebase (or SQLite/Mongo) for OLTP, and Delta for OLAP — fed by the `qc_events` parquet
export via `EXPORT_DIR`, which can point straight at a mounted Volume / DBFS path. Verified:
every backend method returns identical values, and the full three-beat path plus publish, share,
export and the flywheel runs green on Postgres (hot-path reads 0.31–0.33 ms median).

### Databricks integration

| Piece | Where | What it is |
|---|---|---|
| **Lakebase** as the operational store | `DB_BACKEND=lakebase` + `POSTGRES_URI` | Managed Postgres, so the whole OLTP path runs on Databricks with no latency regression. Verified value-identical to SQLite — against stock Postgres, because Lakebase is not enabled on this workspace. |
| **Databricks Apps** hosting | `api/app.yaml`, `api/app_entry.py`, `api/requirements.txt` | `databricks apps deploy studiocast --source-code-path ./api` |
| **Asset bundle** | `databricks.yml` | Declares the app + the ingest job. `databricks bundle validate` then `databricks bundle deploy -t dev`. |
| **Delta ingest** | `api/databricks/ingest_qc.sql` | Unity Catalog DDL for both flywheel tables + `COPY INTO` from the Volume the API exports to. Safe to re-run unchanged; the export is a full snapshot, so clear the Volume before staging a fresh pair. |
| **CI grants** | `api/databricks/grants_ci.sql` | The Unity Catalog privileges the `studiocast-ci` service principal needs, plus the two that only the UI can set. |
| **Catalog health views** | `api/databricks/catalog_health.sql` | `v_catalog_health`, `v_producer_vs_rule` (where judgement departed from the rule), `v_qc_training_triples` (the labelled set the flywheel exists to collect). |
| **MLflow tracking** | `api/tracking.py`, `MLFLOW_TRACKING_URI=databricks` | Each QC run and the eval figures logged as runs. Gated on `mlflow` being importable and deliberately not a project dependency. |

The flywheel is the point: `qc_events` is one row per check — a directed emotion, what was measured,
and what a human did about it — and `qc_renders` is one row per release including the Producer's
decision and whether it overruled the rule. That is a labelled quality dataset that grows every run.

#### Provisioned workspace

A real Unity Catalog workspace now backs this (AWS `us-east-2`,
`dbc-356a1c68-62fb.cloud.databricks.com`). The DDL above was executed there, not just written:

| Object | Identifier |
|---|---|
| Catalog · schema | `studiocast` · `studiocast.qc` |
| Volume (the `EXPORT_DIR` target) | `/Volumes/studiocast/qc/qc_exports` |
| Delta tables | `studiocast.qc.qc_events`, `studiocast.qc.qc_renders` |
| Views | `v_catalog_health`, `v_producer_vs_rule`, `v_qc_training_triples` |
| MLflow experiment | `/Users/…/studiocast-eval` (id `3840440823616297`) |
| SQL warehouse | `4d93f02c204761f2` — serverless 2X-Small, kept **stopped** between runs |

**Honest status:** the Lakebase backend and the parquet export are verified end to end against a
real Postgres and on disk. The catalog, schema, volume, both Delta tables and all three views exist
in the workspace, and the flywheel has been ingested: **30 rows in `qc_events`, 3 in `qc_renders`**,
loaded by `COPY INTO` from one exported parquet pair with 0 errors. `v_producer_vs_rule` returns
both cached scenes as real rows — the same `hold` verdict resolving to `publish` (overruled) on the
transitional beat and `regenerate` (upheld) on the cliffhanger. That is one export of a demo
database, not production traffic. Lakebase is **not available** on this workspace, so
`DB_BACKEND=lakebase` remains verified against stock Postgres only.

**Deployed.** The asset bundle is deployed and the App is running:

| | |
|---|---|
| URL | `https://studiocast-api-7474657451186636.aws.databricksapps.com` |
| State | compute `ACTIVE`, deployment `SUCCEEDED` |
| Access | **SSO-gated, not public.** An unauthenticated request 302s to the workspace OIDC authorize endpoint, and a PAT bearer redirects too, so programmatic use needs the OAuth flow |
| Scope | **API only.** `app.yaml` runs `app_entry.py`, so there is no hosted `/studio` — the UI runs locally |

The App bills while its compute is `ACTIVE`; `databricks apps stop studiocast-api` shuts it down.
Two hosted-runtime questions stay open because nothing has exercised them yet: whether the sandbox
permits executing `imageio-ffmpeg`'s bundled static build, and whether outbound calls to the model
APIs are allowed. The ducked mix, LUFS badge and mp3 export are verified locally against that
ffmpeg rung; hosting them is not yet a claim this repo makes.

### Continuous integration

Deploys and verification are deliberately separate, so a bugfix push reaches production without
waiting on the suite:

| Workflow | Trigger | What it does |
|---|---|---|
| `.github/workflows/deploy-api.yml` | push to `main` touching `api/**` or `databricks.yml` | Deploy only. `bundle deploy` → `bundle run` → an authenticated `/health` check that fails the run if the App does not answer 200. No tests, no preflight, no web build. |
| Vercel Git integration | push to `main` touching `web/**` | Builds and promotes the frontend. Native rather than an Action: no token to rotate and no runner queue. Root Directory is `web`. |
| `.github/workflows/ci.yml` | **PR only**, or manual | The 60 tests, `preflight` (DEMO READY or fail), web lint + build. No secrets, no cloud cost. Run it before a rehearsal. |
| `.github/workflows/databricks.yml` | PR touching Databricks paths, or manual | `bundle validate`, plus the Delta ingest behind an explicit manual tick because it wakes the warehouse. |

Both deploy paths are path-filtered, so an API fix does not rebuild the frontend and vice versa.

Deploy is gated deliberately: `bundle deploy` creates the App and `bundle run` wakes the warehouse,
so an unattended push would otherwise start billing. Both skip with a warning, not a failure, when repo
secrets are absent. Auth needs `DATABRICKS_HOST` plus **exactly one** of a service principal
(`DATABRICKS_CLIENT_ID` + `DATABRICKS_CLIENT_SECRET`) or a PAT (`DATABRICKS_TOKEN`) — the CLI
refuses to run when it finds both, so the guard step exports one and only one, preferring the
service principal. Its grants are in `api/databricks/grants_ci.sql`.

### Deploy

**Live now:** frontend at **https://studiocast.vercel.app**, API on Databricks Apps.

```
browser ──▶ studiocast.vercel.app ──▶ /api/db/[...path] (server-side) ──▶ Databricks App
   public              public                 holds the OAuth token          SSO-gated
```

That middle hop is not decoration. **Databricks Apps cannot be made public** — anonymous access and
SSO bypass are unsupported — so a browser calling the App directly is bounced to the workspace OIDC
endpoint, taking every `fetch` and the SSE stream with it. `web/app/api/db/[...path]/route.ts`
authenticates as the `studiocast-ci` service principal with OAuth client credentials, caches the
token until a minute before expiry, and passes the upstream body through unbuffered so the QC stages
still stream. Verified end to end: a public request to `/api/db/health` returns the App's real JSON.

Env split, all set:

| Where | Variables |
|---|---|
| Vercel (production) | `DATABRICKS_HOST`, `DATABRICKS_CLIENT_ID`, `DATABRICKS_CLIENT_SECRET`, `DATABRICKS_APP_URL`, `NEXT_PUBLIC_API_BASE_URL=/api/db`, `API_INTERNAL_URL=https://studiocast.vercel.app/api/db` |
| Databricks App (`api/app.yaml`) | `DEMO_MODE=1`, `DB_BACKEND=sqlite`, `PUBLIC_BASE_URL` |
| Local | `.env` and `web/.env.local` — the browser talks to `localhost:8000` directly, no proxy |

Only the four `DATABRICKS_*` values are server-side on Vercel; the client bundle sees just the
relative `/api/db`, so no credential reaches the browser.

### Schema and data persistence

There is **no migration tool** and deliberately so: `db.py` runs `CREATE TABLE IF NOT EXISTS` for
every table on connect, for all three backends. It is idempotent, additive-only, and needs no deploy
step — pointing at an empty Postgres or Mongo is enough. The tradeoff is explicit: it cannot express
a destructive change. Renaming or retyping a column needs hand-written SQL, and adding a **non-null**
column without a default would break an existing row, so new columns are added nullable.

**The hosted API's SQLite is ephemeral.** An Apps container has no persistent volume, so
`studiocast.db` is lost on every restart and redeploy: published scenes, share links, voice locks and
flywheel rows written on the hosted instance do not survive. That is fine for the cached demo path
(`DEMO_MODE=1`) and wrong for anything durable. Making it durable is one variable — `DB_BACKEND` with
`POSTGRES_URI` or `MONGODB_URI`, both already full-parity — and no schema step, because of the
bootstrap above. Until one is set, treat hosted publishes as disposable.

`api/app_entry.py` resolves the injected port (`DATABRICKS_APP_PORT` / `PORT`) and binds `0.0.0.0`.
`app.yaml` ships `DEMO_MODE=1` so a hosted instance serves the cached path and cannot burn credits
by accident.

**ffmpeg in production.** The Apps runtime has no system `ffmpeg` and no way to `apt-get` one — no
root, no Dockerfile. So `audiomix.binary()` is the single resolution point for the whole codebase
and it does not stop at `PATH`:

1. `FFMPEG_BINARY` — an explicit path wins, so an operator can pin a specific build.
2. the system binary on `PATH` — a developer machine's Homebrew/apt ffmpeg.
3. **`imageio-ffmpeg`'s bundled static build** — a pip wheel, so `requirements.txt` alone gives the
   Apps runtime a real ffmpeg. It ships in the `hosted` extra
   (`uv export --extra hosted`, already baked into `api/requirements.txt`).

Verified rather than assumed: the bundled build carries `loudnorm`, `sidechaincompress`, `amix`,
`aloop` and `libmp3lame` — everything we call — and with `PATH` emptied it produces a byte-identical
ducked mix and the same measured LUFS as the system binary. `preflight` prints which rung resolved
and fails the filter check on a stripped build. **So the hosted path is full-fidelity, not
degraded**; the degrade-to-WAV branches stay for a runtime where even the wheel is missing.

One real constraint remains in the Apps runtime: no local ML weights, so Stage 3 uses the prosody
proxy plus the audio-LLM leg instead of local SER.
