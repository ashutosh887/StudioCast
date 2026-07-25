"""Settings for every seam. Empty is the working default throughout: a blank key degrades that
stage to its offline path rather than failing it.

Two fields are load-bearing beyond their names. `openai_audio_model` is the Stage-3 audio critic and
the only model that hears audio, so it must never be set to `openai_model`: the Director cannot judge
its own performance. `export_dir` is the analytical seam only, and the operational store stays
sqlite/postgres/mongo, all three full-parity backends.
"""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file="../.env", extra="ignore")

    openai_api_key: str = ""
    openai_model: str = "gpt-5.6"
    openai_model_cheap: str = "gpt-5.6-luna"
    openai_reasoning_effort: str = "medium"
    openai_audio_model: str = "gpt-audio"
    elevenlabs_api_key: str = ""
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

    demo_mode: bool = False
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
