# StudioCast

**The quality layer for AI audio drama.** Paste a chapter; StudioCast reads it like an impatient listener, directs it into a performed multi-voice scene, and then **listens back to its own render before publish** — flagging where the delivery drifted from the direction, so nothing ships flat.

One pipeline, three stages:

**Story Analysis → The Director → Audio QC**

The listen-back check is the part nobody else ships. Generation tools stop at the render; StudioCast verifies it.

> Pocket FM "Zero to One" · IIM Bangalore · theme **Creator Tools & Copilots** (the brief names "quality-check automation" — that is StudioCast).

---

## Run it

```bash
# API (FastAPI, Python 3.12, uv)
cd api && uv run uvicorn main:app --reload --port 8000

# Web (Next.js 16, pnpm)
cd web && pnpm install && pnpm dev   # http://localhost:3000/studio

# Demo audio (gitignored blobs) — regenerate on a fresh clone
python3 api/scripts/gen_renders.py
```

Offline by default: a cache-driven demo path streams the hero scene ("The Adventure of the Speckled Band") with zero external calls. Live models (GPT-5.6, ElevenLabs v3, WhisperX, SER) are gated behind keys and switch on when `.env` is populated.

```bash
cd api && uv run pytest        # 32 tests
cd web && pnpm lint && pnpm build
```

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

**Stage 3 · Audio QC** — WhisperX transcript diff (per-line WER + proper-noun CER) · **dual-path emotion**: a non-LLM acoustic SER model *and* an audio-LLM, a line flagged only when **both** disagree with the direction · pacing (wpm) · LUFS loudness badge · voice-distinctiveness cosine between characters · IPA pronunciation guide for proper nouns · per-line **publish / hold** verdict · click a flag → regenerate that one line → the verdict flips live · A/B toggle of the flagged take vs the re-rendered one.

**Studio panels** — waveform player with one clickable region per line colour-coded by flag type · arc viz with genre reference curve and stability shading · foreshadowing list · Stage-3 signals (SFX / voice / IPA / music) · QC-flywheel metrics with parquet export · eval bench with confusion-matrix heatmap.

**Platform** — SSE job streaming with guaranteed failure propagation, job recovery and terminal replay · honest `cache` / `offline` / `live` source labelling on every stage · SQLite (WAL) or Mongo behind one interface · append-only QC-event flywheel exported to parquet · publish → share page with OG audio card and a mood-driven SVG cover · R2 blob offload · public explore feed · Clerk-or-dev auth with a creator dashboard · admin-gated metrics and eval endpoints.

## API surface

| | |
|---|---|
| **Pipeline** | `POST /analyze` · `POST /direct` · `POST /qc` · `POST /rewrite` · `POST /regenerate` |
| **Jobs (SSE)** | `GET /jobs/{id}/stream` · `GET /jobs/{id}` (recover a dropped stream) |
| **Publish & share** | `POST /publish` · `GET /shares/{id}` · `GET /shares/{id}/cover.svg` · `GET /export/{id}` · `GET /explore` |
| **Voices** | `GET /voices` (the locked cast for a project) |
| **Auth** | `POST /auth/dev-login` · `POST /auth/sync` · `GET /auth/me` · `PATCH /profile` · `GET /dashboard` |
| **Admin** (`x-admin-key`) | `GET /metrics/summary` · `POST /metrics/export` · `GET /evals/report` |
| **Ops** | `GET /health` · `/renders/*` (static, range-capable for waveform seek) |

---

## How it maps to the five judging axes

### 1 · Innovation — the listen-back QC loop
StudioCast is the only stage that **hears its own output**. Audio QC re-transcribes the render (WhisperX), reads its emotion two independent ways, checks pacing and loudness, and returns a **publish / hold** verdict with per-line flags. Click a flag → regenerate that one line → the verdict flips live. Generation → verification → regeneration is a closed loop, not a one-shot.

### 2 · Technical execution — a production closed loop, not a script
Strict-schema structured outputs on every stage; SSE streaming with guaranteed failure propagation, job recovery, and terminal replay; a cache/offline/​live path with honest source labelling; SQLite (WAL) or Mongo behind one interface; an append-only QC-event flywheel exported to parquet (lakehouse-ready). Hardened against the failure modes a real service hits — 32 tests, three independent audit passes.

### 3 · Use of AI — each model justified, none a wrapper
Honest attribution, enforced everywhere:
- **GPT-5.6** — the Director *and* the story critic (text reasoning only).
- **ElevenLabs v3** — performance render.
- **Audio QC is deliberately not one model:** an LLM audio judge (`gpt-4o-audio-preview`) **paired with a non-LLM acoustic emotion model** — a line is flagged only when *both* disagree with the direction. Neither is trusted alone.
- **WhisperX** — transcript diff (WER + proper-noun CER).

We built the loop *around* the models — the rubric-anchored critic, the dual-path agreement logic, the schema contracts, the mixing pipeline.

### 4 · Real-world impact — a quality instrument for serialized audio
Sits **after** Pocket FM's authoring suite, before publish — the verification gap in the stack. It strengthens the mechanisms retention is known to depend on (cliffhanger structure, defect-free delivery). It does **not** predict churn or claim a conversion number — those are unvalidatable, and we never state them. Every flagged line and human accept/reject becomes an append-only training triple: a QC-data flywheel that compounds into a defensible quality layer.

### 5 · Working demo — 90 seconds, live, with a net
Three beats: (1) paste → live Shadow Reader reactions → weak cliffhanger → one-click fix; (2) Direct → a cinematic multi-voice scene plays (the felt moment); (3) Audio QC reveal → a line flagged *directed one way, delivered flat* → regenerate live → publish. An A/B toggle (flat single-voice vs directed) is the comprehension device. A cached offline path and backup video cover a dead network.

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

Everything demoable runs offline from cache today. Every live integration is **wired and gated** — built, not dropped — and activates on config alone: live GPT-5.6 · ElevenLabs v3 render + ffmpeg mix · WhisperX + SER on real audio · Mongo Atlas · Cloudflare R2 blob storage · Databricks parquet sink (`EXPORT_DIR`) · Clerk auth · mp3+ID3 export (ffmpeg). Copy `.env.example` → `.env` (and `web/.env.example` → `web/.env.local`), set `DEMO_MODE=0`, and the same code paths go live.

*One product, one name: StudioCast. Stages: Story Analysis · The Director · Audio QC.*
