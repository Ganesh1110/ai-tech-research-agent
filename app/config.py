import os
from dotenv import load_dotenv

load_dotenv()


class Settings:
    APP_NAME = os.getenv(
        "APP_NAME",
        "AI Tech Research Agent"
    )

    DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./research.db")

    GITHUB_TOKEN = os.getenv("GITHUB_TOKEN", "")

    RESEARCH_DAYS = int(
        os.getenv("RESEARCH_DAYS", "14")
    )

    GITHUB_RESULTS_PER_TOPIC = int(
        os.getenv("GITHUB_RESULTS_PER_TOPIC", "10")
    )

    TIMEZONE = os.getenv(
        "TIMEZONE",
        "Asia/Kolkata"
    )

    LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO")

    OLLAMA_BASE_URL = os.getenv(
        "OLLAMA_BASE_URL",
        "http://localhost:11434",
    )

    OLLAMA_MODEL = os.getenv(
        "OLLAMA_MODEL",
        "llama3.1:8b",
    )

    API_KEY = os.getenv("API_KEY", "")

    CORS_ORIGINS = [
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000",
        ).split(",")
        if origin.strip()
    ]

    ENVIRONMENT = os.getenv("ENVIRONMENT", "development")

    # Search Engines (Google & Bing live web research)
    GOOGLE_SEARCH_API_KEY = os.getenv("GOOGLE_SEARCH_API_KEY", "")
    GOOGLE_SEARCH_CX = os.getenv("GOOGLE_SEARCH_CX", "")
    BING_SEARCH_API_KEY = os.getenv("BING_SEARCH_API_KEY", "")
    SERPER_API_KEY = os.getenv("SERPER_API_KEY", "")
    SERPAPI_API_KEY = os.getenv("SERPAPI_API_KEY", "")
    ENABLE_WEB_SEARCH = os.getenv("ENABLE_WEB_SEARCH", "true").lower() in ("true", "1", "yes")
    DEFAULT_SEARCH_ENGINES = os.getenv("DEFAULT_SEARCH_ENGINES", "google,bing")


settings = Settings()