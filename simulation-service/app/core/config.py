from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Read from the environment only; nothing secret has a default."""

    model_config = SettingsConfigDict(extra="ignore")
    sim_service_token: str = Field(min_length=16)
    sim_max_runs: int = Field(default=6, ge=1, le=64)
    sim_keep_seconds: int = Field(default=900, ge=30)


settings = Settings()
