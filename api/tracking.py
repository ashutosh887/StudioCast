"""MLflow experiment tracking — gated, additive, never on the demo path.

The flywheel already lands in Delta as data. This is the other half of the story: the eval
figures and each QC run logged as an MLflow run, so quality is tracked over time in the same
place the model work lives rather than living only in a README table.

Gated twice over: `mlflow` is detected by import and is deliberately absent from
`pyproject.toml` (it is a heavy dependency the demo must not need), and every call is
fire-and-forget — a tracking failure can never affect a QC verdict or a publish.

Set `MLFLOW_TRACKING_URI=databricks` and `MLFLOW_EXPERIMENT` to point it at a workspace.
"""

from __future__ import annotations

import logging

logger = logging.getLogger("studiocast.tracking")


def available() -> bool:
    from config import get_settings

    if not get_settings().mlflow_tracking_uri:
        return False
    try:
        import mlflow  # noqa: F401
    except Exception:
        return False
    return True


def _client():
    import mlflow

    from config import get_settings

    settings = get_settings()
    mlflow.set_tracking_uri(settings.mlflow_tracking_uri)
    if settings.mlflow_experiment:
        mlflow.set_experiment(settings.mlflow_experiment)
    return mlflow


async def log_qc_run(report: dict, render_id: str) -> None:
    """Log one QC run's measurements and the release decision it produced."""
    if not available():
        return
    import asyncio

    def _run() -> None:
        mlflow = _client()
        checks = report.get("line_checks") or []
        agreed = sum(1 for c in checks if c.get("emotion_agreement"))
        verdict = report.get("producer") or {}
        with mlflow.start_run(run_name=f"qc:{render_id}"):
            mlflow.log_params(
                {
                    "render_id": render_id,
                    "rule_verdict": report["summary"]["verdict"],
                    "producer_decision": verdict.get("decision"),
                    "producer_source": verdict.get("source"),
                    "producer_overruled_rule": verdict.get("overruled_rule"),
                    "acoustic_basis": next((c.get("ser_basis") for c in checks if c.get("ser_basis")), None),
                }
            )
            mlflow.log_metrics(
                {
                    "lines_total": len(checks),
                    "lines_flagged": len(report["summary"]["flagged_line_ids"]),
                    "emotion_agreement_rate": (agreed / len(checks)) if checks else 0.0,
                    "lufs": report.get("lufs") or 0.0,
                }
            )

    try:
        await asyncio.to_thread(_run)
    except Exception:
        logger.exception("MLflow logging failed for render %s", render_id)


async def log_evals(report: dict) -> None:
    """Log the published eval figures as a run, so the README numbers have a provenance trail."""
    if not available():
        return
    import asyncio

    def _run() -> None:
        mlflow = _client()
        with mlflow.start_run(run_name="evals"):
            mlflow.log_param("dataset_version", report.get("dataset_version"))
            for name in ("emotion", "arc"):
                section = report.get(name) or {}
                for metric in ("accuracy", "cohen_kappa", "macro_f1", "n"):
                    if section.get(metric) is not None:
                        mlflow.log_metric(f"{name}_{metric}", float(section[metric]))

    try:
        await asyncio.to_thread(_run)
    except Exception:
        logger.exception("MLflow eval logging failed")
