from functools import lru_cache

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEVELOPMENT_JWT_SECRET = "development-only-change-me-0123456789abcdef"


class Settings(BaseSettings):
    """Application settings loaded from environment variables and `.env`."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = "AttendX API"
    app_version: str = "0.1.0"
    environment: str = "development"
    api_v1_prefix: str = "/api/v1"
    log_level: str = "INFO"

    # Database. Optional in Phase 0/1 so health checks work before Supabase exists.
    database_url: str | None = None
    database_pool_size: int = 5
    database_max_overflow: int = 5
    database_pool_recycle_seconds: int = 1800
    database_echo: bool = False

    # Authentication.
    jwt_secret_key: str = DEVELOPMENT_JWT_SECRET
    jwt_algorithm: str = "HS256"
    jwt_issuer: str = "attendx-api"
    jwt_audience: str = "attendx-clients"
    access_token_minutes: int = 15
    refresh_token_days: int = 7
    password_min_length: int = 12
    password_max_length: int = 128
    max_active_devices: int = 2

    # In-process rate limiting. Not shared across workers or instances.
    rate_limit_enabled: bool = True
    login_rate_limit_per_minute: int = 10
    register_rate_limit_per_hour: int = 5
    refresh_rate_limit_per_minute: int = 30
    change_password_rate_limit_per_hour: int = 5
    check_in_rate_limit_per_minute: int = 10
    manual_attendance_rate_limit_per_minute: int = 30
    attendance_review_rate_limit_per_minute: int = 30

    # Request logging. Bodies, tokens and passwords are never logged.
    log_requests: bool = True

    # Attendance policy. Implemented in Phase 3; defined here so the contract and
    # implementation share one source of defaults.
    manual_grace_minutes: int = 60
    verified_accuracy_m: float = 30.0
    max_accuracy_m: float = 50.0
    verified_location_age_s: int = 60
    max_location_age_s: int = 120
    future_tolerance_s: int = 5
    impossible_speed_mps: float = 55.0
    impossible_travel_window_s: int = 1800
    manual_override_warn_ratio: float = 0.20

    # Local admin seed. Never commit real values.
    seed_admin_email: str | None = None
    seed_admin_password: str | None = None
    seed_admin_name: str = "AttendX Administrator"

    cors_origins: str = (
        "http://localhost:3000,"
        "http://127.0.0.1:3000,"
        "http://localhost,"
        "capacitor://localhost"
    )

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def is_production(self) -> bool:
        return self.environment.lower() == "production"

    @model_validator(mode="after")
    def validate_production_settings(self) -> "Settings":
        if self.is_production:
            if not self.database_url:
                raise ValueError("DATABASE_URL is required in production.")
            if (
                self.jwt_secret_key == DEVELOPMENT_JWT_SECRET
                or len(self.jwt_secret_key) < 32
            ):
                raise ValueError(
                    "JWT_SECRET_KEY must be at least 32 characters and must not use the "
                    "development default in production."
                )
        if self.access_token_minutes <= 0:
            raise ValueError("ACCESS_TOKEN_MINUTES must be positive.")
        if self.refresh_token_days <= 0:
            raise ValueError("REFRESH_TOKEN_DAYS must be positive.")
        if self.password_min_length < 8:
            raise ValueError("PASSWORD_MIN_LENGTH must be at least 8.")
        if self.password_max_length < self.password_min_length:
            raise ValueError("PASSWORD_MAX_LENGTH must be >= PASSWORD_MIN_LENGTH.")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
