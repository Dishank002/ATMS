import os
from datetime import timedelta
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

DEFAULT_SECRET_KEY = "default-dev-secret-key-change-me"


class Config:
    """Base configuration targeting Python 3.14 & SQLAlchemy 2.0."""

    SECRET_KEY: str = os.getenv("SECRET_KEY", DEFAULT_SECRET_KEY)
    SQLALCHEMY_TRACK_MODIFICATIONS: bool = False
    PERMANENT_SESSION_LIFETIME: timedelta = timedelta(hours=1)

    WTF_CSRF_ENABLED: bool = os.getenv("WTF_CSRF_ENABLED", "true").lower() == "true"
    REQUIRE_FACE_VERIFICATION: bool = os.getenv("REQUIRE_FACE_VERIFICATION", "true").lower() == "true"
    PROXY_FIX: bool = os.getenv("PROXY_FIX", "false").lower() == "true"
    CORS_ORIGINS: list[str] = [
        origin.strip()
        for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
        if origin.strip()
    ]

    DATABASE_URL: str | None = os.getenv("DATABASE_URL")
    DB_TYPE: str = os.getenv("DB_TYPE", "sqlite").lower()

    if DATABASE_URL:
        SQLALCHEMY_DATABASE_URI: str = DATABASE_URL
    elif DB_TYPE == "mysql":
        db_user = os.getenv("DB_USER", "root")
        db_pass = os.getenv("DB_PASSWORD", "")
        db_host = os.getenv("DB_HOST", "localhost")
        db_port = os.getenv("DB_PORT", "3306")
        db_name = os.getenv("DB_NAME", "attendance_db")
        SQLALCHEMY_DATABASE_URI = (
            f"mysql+pymysql://{db_user}:{db_pass}@{db_host}:{db_port}/{db_name}?charset=utf8mb4"
        )
    else:
        db_path = BASE_DIR / "attendance.db"
        SQLALCHEMY_DATABASE_URI = f"sqlite:///{db_path.as_posix()}"

    SQLALCHEMY_ENGINE_OPTIONS: dict = (
        {"pool_recycle": 280, "pool_pre_ping": True}
        if not SQLALCHEMY_DATABASE_URI.startswith("sqlite:")
        else {"pool_pre_ping": True}
    )

    SESSION_COOKIE_HTTPONLY: bool = True
    SESSION_COOKIE_SAMESITE: str = "Lax"
    SESSION_COOKIE_SECURE: bool = os.getenv("SESSION_COOKIE_SECURE", "false").lower() == "true"


class DevelopmentConfig(Config):
    DEBUG: bool = True


class ProductionConfig(Config):
    DEBUG: bool = False
    SESSION_COOKIE_SECURE: bool = os.getenv("SESSION_COOKIE_SECURE", "true").lower() == "true"


class TestingConfig(Config):
    TESTING: bool = True
    DEBUG: bool = True
    WTF_CSRF_ENABLED: bool = False
    REQUIRE_FACE_VERIFICATION: bool = False
    SQLALCHEMY_DATABASE_URI: str = "sqlite:///:memory:"


config: dict[str, type[Config]] = {
    "development": DevelopmentConfig,
    "production": ProductionConfig,
    "testing": TestingConfig,
    "default": DevelopmentConfig,
}
