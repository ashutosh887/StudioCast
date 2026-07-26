-- Catalog-health views over the ingested flywheel. These are the numbers a showrunner would
-- actually ask for, and the reason the flywheel is worth keeping: quality per release, and how
-- often judgement departed from the rule.
--
-- Parameters expected: ${catalog}, ${schema}

CREATE OR REPLACE VIEW ${catalog}.${schema}.v_catalog_health AS
SELECT
  COUNT(*)                                                   AS renders,
  SUM(CASE WHEN verdict = 'hold' THEN 1 ELSE 0 END)           AS held_by_rule,
  ROUND(AVG(emotion_agreement_rate), 3)                       AS mean_emotion_agreement,
  ROUND(AVG(CASE WHEN loudness_in_spec THEN 1.0 ELSE 0.0 END), 3) AS loudness_in_spec_rate,
  SUM(lines_flagged)                                          AS lines_flagged,
  SUM(lines_total)                                            AS lines_total,
  SUM(regenerated_lines)                                      AS lines_regenerated
FROM ${catalog}.${schema}.qc_renders;

-- Where the Producer's judgement and the mechanical rule parted company. Worth watching as a
-- calibration signal over time. A reviewer who consistently reverses one of them tells you which
-- to trust, which is precisely the label this table exists to collect.
CREATE OR REPLACE VIEW ${catalog}.${schema}.v_producer_vs_rule AS
SELECT
  verdict            AS rule_verdict,
  producer_decision,
  producer_basis,
  producer_overruled_rule,
  COUNT(*)           AS renders,
  ROUND(AVG(emotion_agreement_rate), 3) AS mean_emotion_agreement
FROM ${catalog}.${schema}.qc_renders
WHERE producer_decision IS NOT NULL
GROUP BY verdict, producer_decision, producer_basis, producer_overruled_rule
ORDER BY renders DESC;

-- The training set the flywheel is really for: a directed emotion, what was measured, and what a
-- human did about it. One row per labelled decision.
CREATE OR REPLACE VIEW ${catalog}.${schema}.v_qc_training_triples AS
SELECT
  render_id,
  line_id,
  directed_value AS directed_emotion,
  detected_value AS detected_emotion,
  human_action,
  acted_by,
  CAST(FROM_UNIXTIME(acted_at) AS TIMESTAMP) AS acted_at
FROM ${catalog}.${schema}.qc_events
WHERE check_type IN ('emotion_ok', 'emotion_mismatch', 'regeneration', 'human_review')
  AND line_id IS NOT NULL;
