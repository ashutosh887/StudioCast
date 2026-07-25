from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file="../.env", extra="ignore")

    openai_api_key: str = ""
    openai_model: str = "gpt-5.6"
    openai_model_cheap: str = "gpt-5.6-luna"
    openai_reasoning_effort: str = "medium"
    # The Stage-3 audio critic, and the only model that hears audio. Never openai_model:
    # the Director must not judge its own performance.
    openai_audio_model: str = "gpt-audio"
    elevenlabs_api_key: str = ""
    sarvam_api_key: str = ""

    # Pins a specific ffmpeg build. Empty is the norm: audiomix falls to the system binary,
    # then to the static build bundled in the `hosted` extra (how Databricks Apps gets one).
    ffmpeg_binary: str = ""

    # The CC0 music-bed / SFX bank the Director's cues are mixed from. Empty means the live mix is
    # dialogue-only; the cue matches are still reported, labelled lexical.
    assets_dir: str = ""

    # sqlite | postgres (a.k.a. lakebase) | mongo — all three are full-parity backends.
    db_backend: str = "sqlite"
    mongodb_uri: str = ""
    sqlite_path: str = "./studiocast.db"
    # Databricks Lakebase is managed Postgres, so it plugs in as a DSN. Lakebase credentials are
    # short-lived OAuth tokens: regenerate the DSN if the pool starts failing to authenticate.
    postgres_uri: str = ""

    # Analytical sink (lakehouse). Operational store stays Mongo/SQLite; the QC
    # flywheel is exported as parquet to export_dir — point it at a mounted
    # Databricks Volume / DBFS path to feed Delta (Auto Loader / COPY INTO).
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


@lru_cache
def get_settings() -> Settings:
    return Settings()
