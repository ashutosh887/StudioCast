-- Lands the QC flywheel in Delta. The API writes parquet to EXPORT_DIR, so point that at the
-- Volume below and this is the whole ingest path. Two tables, because they answer different
-- questions: qc_events is one row per check (what a quality model trains on), qc_renders is one
-- row per render (what a catalog dashboard reads).
--
-- Re-running this script against an unchanged Volume is a no-op: COPY INTO dedupes by filename.
-- It is NOT safe to stage a second export pair on top of the first. export_parquet writes a full
-- snapshot under a unique timestamped filename, so a new pair is a new filename and COPY INTO
-- loads every row again on top of the rows already there. Delete the Volume's contents before
-- staging a fresh pair.
--
-- Parameters expected: ${catalog}, ${schema}, ${volume}

CREATE CATALOG IF NOT EXISTS ${catalog};
CREATE SCHEMA IF NOT EXISTS ${catalog}.${schema};
CREATE VOLUME IF NOT EXISTS ${catalog}.${schema}.${volume};

CREATE TABLE IF NOT EXISTS ${catalog}.${schema}.qc_events (
  render_id      STRING  COMMENT 'render the check ran against',
  line_id        STRING  COMMENT 'null for render-level rows such as producer decisions',
  check_type     STRING  COMMENT 'emotion_ok | emotion_mismatch | regeneration | human_review | producer_decision',
  directed_value STRING  COMMENT 'what was directed, or the rule verdict on producer rows',
  detected_value STRING  COMMENT 'what was measured, or the producer decision',
  ser_conf       DOUBLE,
  audio_llm_conf DOUBLE,
  human_action   STRING  COMMENT 'passed | flagged | regenerated | accepted_flag | rejected_flag | upheld_rule | overruled_rule',
  acted_by       STRING  COMMENT 'pipeline | reviewer | producer:{model|policy}',
  acted_at       DOUBLE  COMMENT 'epoch seconds'
)
USING DELTA
COMMENT 'Append-only QC flywheel: every check and every human accept/reject, one row each.';

CREATE TABLE IF NOT EXISTS ${catalog}.${schema}.qc_renders (
  render_id               STRING,
  verdict                 STRING  COMMENT 'the Stage-3 rule verdict: publish | hold',
  lines_total             BIGINT,
  lines_flagged           BIGINT,
  flags_total             BIGINT,
  emotion_agreement_rate  DOUBLE  COMMENT 'agreement between direction and both emotion paths',
  mean_wpm                DOUBLE,
  lufs                    DOUBLE,
  loudness_in_spec        BOOLEAN COMMENT '-16 LUFS podcast target, +/-2 LU',
  regenerated_lines       BIGINT,
  producer_decision       STRING  COMMENT 'publish | hold | regenerate',
  producer_confidence     STRING  COMMENT 'self-reported, NOT calibrated',
  producer_overruled_rule BOOLEAN COMMENT 'true when the Producer departed from the rule',
  producer_basis         STRING  COMMENT 'model | policy',
  producer_reasoning      STRING  COMMENT 'the written judgement, what makes the calibration view readable',
  created_at              DOUBLE
)
USING DELTA
COMMENT 'One row per QC-d render: catalog-level quality health.';

COPY INTO ${catalog}.${schema}.qc_events
  FROM '/Volumes/${catalog}/${schema}/${volume}'
  FILEFORMAT = PARQUET
  PATTERN = 'qc_events_*.parquet'
  COPY_OPTIONS ('mergeSchema' = 'true');

COPY INTO ${catalog}.${schema}.qc_renders
  FROM '/Volumes/${catalog}/${schema}/${volume}'
  FILEFORMAT = PARQUET
  PATTERN = 'qc_renders_*.parquet'
  COPY_OPTIONS ('mergeSchema' = 'true');
