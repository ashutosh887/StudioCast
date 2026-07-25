# StudioCast — working agreement

The quality layer for AI audio drama: **Story Analysis → The Director → Audio QC**, with the
Producer's release decision above Stage 3. Built for the Pocket FM "Zero to One" hackathon
(IIM Bangalore). `README.md` is the product truth; this file is how to work in the repo.

## Layout

| Path | What |
|---|---|
| `api/` | FastAPI, Python 3.12, **uv**. Flat module layout — `pipeline.py` orchestrates, `producer.py` decides, `qc_live.py` / `ser.py` / `prosody.py` / `asr.py` measure, `db.py` fronts three backends. |
| `web/` | Next.js 16, **pnpm**, Tailwind. `app/studio` is the demo surface. Read `web/AGENTS.md` first — this Next.js has breaking changes from what you remember. |
| `api/cache/` | The offline demo. `manifest.json` is committed; `renders/*.wav` are gitignored and rebuilt by `scripts/gen_renders.py`. **They are real speech via `/usr/bin/say`** on darwin, with the old sine-tone path kept as the Linux CI fallback, because CI runs `--verify` on `ubuntu-latest`. Each line is pasted at its manifest `start_s`, so every timeline entry and both frame counts stay literally true and the manifest never needs editing. Whisper transcribes all seven lines back verbatim. |
| `api/databricks/` | Workspace-side SQL (Delta ingest, catalog views, CI grants). `databricks.yml` at the root is the asset bundle. |
| `.github/workflows/` | `ci.yml` (tests + preflight + web build, no secrets) and `databricks.yml` (bundle validate always; deploy/ingest gated). |
| `docs/` | Gitignored strategy dossiers — `DEMO.md`, `DECISIONS.md`, `KNOWLEDGE.md`, `todo.md`, `copy.md`. Read them before proposing anything; they carry decisions already made. |

## Commands

```bash
cd api && uv run pytest                        # 60 tests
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

## Databricks workspace — provisioned 2026-07-25

Real, and these identifiers are load-bearing: don't invent alternatives.

| | |
|---|---|
| Host · region | `https://dbc-356a1c68-62fb.cloud.databricks.com` · AWS `us-east-2` |
| Catalog · schema · volume | `studiocast` · `qc` · `qc_exports` (`/Volumes/studiocast/qc/qc_exports`) |
| Tables · views | `qc_events`, `qc_renders` · `v_catalog_health`, `v_producer_vs_rule`, `v_qc_training_triples` |
| Warehouse | `4d93f02c204761f2`, serverless 2X-Small — **leave it STOPPED**, it bills while awake |
| MLflow | `/Users/…/studiocast-eval`, id `3840440823616297` |

Ingested 2026-07-25: `qc_events` **30 rows**, `qc_renders` **3 rows**, from one exported parquet
pair. That is one demo database's flywheel, not production traffic — say it that way. The bundle has
still never been deployed. **Lakebase is not available** on this workspace, so the
all-Databricks-OLTP story is a plan, not a shipped fact.

`export_parquet` writes **full snapshots, not deltas**. Upload exactly one pair; a second upload
re-loads every row, because `COPY INTO` dedupes by filename and these filenames are unique per
export. Before staging a new pair, delete what is in the Volume.

The Volume currently holds `qc_events_1784976083_b7f5f0c4.parquet` and
`qc_renders_1784976083_b7f5f0c4.parquet` — the pair behind the 30/3 row counts. Delete both before
staging another export.

`bundle deploy` creates the App and `bundle run` wakes the warehouse — both cost money, so both are
off by default in CI and need `DATABRICKS_AUTO_DEPLOY=1` or a manual run. Don't ungate them.

Spend to date, confirmed against `system.billing.usage` joined to `list_prices`: **0.118 DBU,
$0.00**, entirely assistant usage — zero warehouse and zero Apps DBUs. Warehouse auto-stop is 10
minutes and can't go lower; irrelevant while it's stopped.

**Deployed 2026-07-25.** `bundle deploy -t dev` then `bundle run studiocast_api` both succeeded.
App `studiocast-api` at `https://studiocast-api-7474657451186636.aws.databricksapps.com`, compute
`ACTIVE`, deployment `SUCCEEDED`. **It bills while ACTIVE** — `databricks apps stop studiocast-api`
when you are done with it.

Two of the six hosted-runtime unknowns are now facts: the deploy path works end to end, and the App
URL is **SSO-gated, not public** (an unauthenticated GET 302s to the workspace OIDC authorize
endpoint, and a PAT bearer redirects too, so programmatic access needs the OAuth flow). A judge
cannot just open the link. The deploy is the **API only** — `app.yaml` runs `app_entry.py`, so there
is no hosted `/studio`.

The public surface is therefore **Vercel**: `https://studiocast.vercel.app`, with
`web/app/api/db/[...path]/route.ts` proxying server-side to the App as the `studiocast-ci` principal.
Apps can never be made public (anonymous access and SSO bypass are unsupported), so a browser must
never call the App directly or every `fetch` and the SSE stream 302s to OIDC. Verified over the public
URL: `/api/db/health`, the cached WAVs, and a full `analyze` SSE stream with real results.

Two deploy traps, both hit and both fixed:

- **Bundle state is per-identity.** It lives under the deploying principal's workspace home, so CI as
  the service principal had no record of the App I created locally and tried to `CREATE` it: `409
  ALREADY_EXISTS`. Fixed with `databricks bundle deployment bind studiocast_api studiocast-api -t dev`
  run **as the principal**, which adopts the existing App. `deploy-api.yml` runs it every time
  (`|| true`) so a fresh principal self-heals. Switching identity in one checkout also trips
  `lineage mismatch in state files` from the local `.databricks/` cache — work in a separate clone.
- **The App front door eats `Authorization`.** It consumes that header for its own SSO and never
  forwards it, so the app's own bearer arrived as *no header at all* and every authenticated route
  answered `401 missing bearer token` (sign-in was dead on the public URL). `current_claims` /
  `optional_user` now also accept `X-StudioCast-Token`, and the Vercel proxy copies the caller's
  `Authorization` into it. Don't "simplify" that second header away.
- **Sync honours `.gitignore`.** The demo WAVs are gitignored, so `api/cache/renders/` never uploaded
  and every cached scene 404'd on audio while the page looked fine. `databricks.yml` now has a
  `sync.include` for them and deploy regenerates them first; the health gate asserts a WAV is 200.

Still unverified, because nothing has exercised them: the CPU/memory/disk limits, the runtime Python
version, whether egress to the model APIs is allowed, and whether the sandbox lets
`imageio-ffmpeg`'s static binary execute. Don't restate guesses as facts.

**Sign-in is Clerk.** The single seeded `admin@studiocast.vercel.app` dev-login account is gone.
Instance `free-kodiak-67`, so `CLERK_JWT_ISSUER=https://free-kodiak-67.clerk.accounts.dev`; with that
set, `api/auth.py` verifies the session JWT RS256 against the Clerk JWKS and `/auth/dev-login` answers
403. The HS256 dev-token branch stays in the code because local dev and the tests rely on it, and
`api/tests/conftest.py` blanks the issuer so the guardrail tests do not hit a live JWKS.

The one non-obvious part: **a Clerk session token carries only `sub`.** Email, name and avatar are not
claims, so `/auth/sync` takes them in the request body from Clerk's client-side user. The subject is
still the verified claim; those are display fields only, and sync keeps a name the user set on the
profile page rather than overwriting it from Clerk on every load.

Verified end to end on 2026-07-25 by minting a real session token through the Clerk Backend API:
`/auth/sync` and `/auth/me` both 200 with the identity populated, a rename through `PATCH /profile`
persists, and a following sync does not clobber it. Test account `demo@studiocast.dev`. Clerk keys are
set in Vercel for production, preview and development; `NEXT_PUBLIC_*` bakes at build time, so a key
change needs a redeploy, not just an env edit.

`web/proxy.ts` is load-bearing and easy to lose: Next.js 16 renamed the middleware convention, and
without `clerkMiddleware()` there the session handshake silently does not work. It gates only
`/dashboard(.*)`; `/studio`, `/explore` and `/scene` stay public because the demo path must never meet
a login wall.

**Still unproven:** JWKS verification from the Databricks App needs egress to `clerk.accounts.dev`,
and sandbox egress is one of the open hosted-runtime unknowns. `app.yaml` carries the issuer, so the
next deploy is what tests it. The `dev_login_password` secret resource stays declared in
`databricks.yml` as the recovery path if that egress turns out to be blocked.

The `studiocast-ci` service principal exists — Application ID `97e74af8-0a28-4e39-98d0-d87ac3d9cfc3`,
which is also its OAuth client ID and its UC principal name. Entitlements `workspace-access` +
`databricks-sql-access` + `workspace-consume` are confirmed, OAuth works, and
`bundle validate -t dev` passes as this principal, deploying to
`/Workspace/Users/97e74af8-…/.bundle/studiocast/dev`.

Its UC grants (`api/databricks/grants_ci.sql`) are applied and verified as the principal itself: it
lists both schemas, all five tables and views, reads the Volume, and a write probe round-tripped.
UC privileges are not implied by workspace admin and the SP cannot grant them to itself — only the
catalog owner can. It reads the warehouse via `admins` group membership rather than an explicit
grant, so removing it from `admins` makes the CAN_USE grant necessary.

The one thing still gating CI is the **GitHub repo secrets** (`DATABRICKS_HOST`,
`DATABRICKS_CLIENT_ID`, `DATABRICKS_CLIENT_SECRET`), without which the workflow stops at its
credentials guard. Set them in the web UI — `gh` here would write them as the wrong account.

Volume uploads, confirmed on CLI v1.9.0: `databricks fs cp <local> dbfs:/Volumes/studiocast/qc/qc_exports/`.
The `dbfs:` prefix is required even for a UC Volume path.

## Code style

- **No comments.** Prune existing ones on every pass. Pre-existing modules carry 0–1 inline
  comments each; match that. Load-bearing reasoning belongs in the **module docstring** and
  `docs/DECISIONS.md`, not sprayed through the body. A surviving comment must mark something a
  future cleanup would break — e.g. `pyarrow` must be imported on the main thread, `view_count` is
  preserved on republish. Check yourself before claiming compliance: `grep -c '^\s*#' <file>`
  against a pre-existing module.
- **No bloat.** No new file, dependency or abstraction that isn't needed. Named constants over
  explanatory prose. Delete dead code as you find it.
- **Latest versions**; verify actual latest before pinning.

## Honesty guardrails — non-negotiable

These are enforced by tests and by `preflight`, and they are also the answer to the judges' hardest
questions. Never weaken one to make a demo smoother.

- **Never claim a measurement that wasn't taken.** Every emotion reading records its rung
  (`ser_basis` = `model` / `prosody` / `text`, `audiollm_basis` = `audio_llm` / `text`), and a
  text-derived reading is never presented as if it heard the audio. Cached fixtures assert no basis
  and no arousal at all.
- **The planted flaw is real.** The flagged line is acoustically flat in the samples; `preflight`
  measures it. There is no "always flag this line" detector, and never add one.
- **The Producer reads measurements, never audio.** The audio critics stay the SER model and
  `gpt-audio`. Its confidence is labelled self-reported and uncalibrated. It never replaces the
  rule's verdict — both are returned so a reviewer can disagree with either. Unknown stakes block.
- **Source labelling** on every stage: `cache` / `offline` / `live`. Offline decisions are labelled
  `policy`, not dressed up as a model.
- **Banned claims** (churn %, pay %, conversion numbers, "absolute suspense", 95% emotion) appear
  nowhere in shipped copy or README; `preflight` greps for them. Classifier numbers are reported as
  **agreement** (accuracy / κ / macro-F1), never as absolute quality.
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
- Commit per feature / sub-feature / fix, with real timestamps.
- **`ashutosh887` is the only identity for this repo.** This machine has two `gh` accounts
  (`ashutosh887`, `ashutosh-ie`), so check `gh auth status` before any `gh` write and switch with
  `gh auth switch --user ashutosh887` if the active one is wrong. With that verified, `gh` is fine
  for secrets, workflow runs and PRs — it was the inactive-account hazard that was off-limits, not
  the tool.
- Push with **plain `git`** over the `github-ashutosh887` SSH alias.
