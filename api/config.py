"""Settings for every seam. `MODE` picks the run mode; demo is the default so nothing bills by accident."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file="../.env", extra="ignore")

    openai_api_key: str = ""
    openai_model: str = "gpt-5.6"
    openai_model_cheap: str = "gpt-5.6-luna"
    openai_reasoning_effort: str = "medium"
    openai_audio_model: str = "gpt-audio"
    sarvam_api_key: str = ""

    ffmpeg_binary: str = ""

    assets_dir: str = ""

    db_backend: str = "sqlite"
    mongodb_uri: str = ""
    sqlite_path: str = "./studiocast.db"
    postgres_uri: str = ""

    export_dir: str = ""
    databricks_host: str = ""
    databricks_token: str = ""
    databricks_volume: str = ""
    mlflow_tracking_uri: str = ""
    mlflow_experiment: str = "/Shared/studiocast"

    r2_account_id: str = ""
    r2_access_key_id: str = ""
    r2_secret_access_key: str = ""
    r2_bucket: str = ""
    r2_public_base_url: str = ""

    mode: str = "demo"
    audience_panel: bool = False
    producer_orchestrator: bool = False
    qc_report_card: bool = False
    series_library: bool = False
    demo_mix: bool = False
    demo_pace_scale: float = 1.0
    public_base_url: str = "http://localhost:3000"
    admin_key: str = ""

    clerk_publishable_key: str = ""
    clerk_secret_key: str = ""
    clerk_jwt_issuer: str = ""
    auth_dev_secret: str = "studiocast-dev-secret-change-me-in-production-please"

    dev_login_email: str = ""
    dev_login_password: str = ""

    all_access_until: str = "2026-07-30"


@lru_cache
def get_settings() -> Settings:
    return Settings()


def mode() -> str:
    """The only two modes there are: demo serves the cached scenes with no network, live calls every real seam.

    `MODE` is the single switch. Live without a key is not live, so it reads demo rather than failing every stage.
    """
    settings = get_settings()
    if settings.mode.strip().lower() == "live" and settings.openai_api_key:
        return "live"
    return "demo"
