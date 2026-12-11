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

    DISABLE_ARXIV_PRIMARY_DISCOVERY = os.getenv(
        "DISABLE_ARXIV_PRIMARY_DISCOVERY", "true"
    ).lower() in ("true", "1", "yes")

    TIMEZONE = os.getenv(
        "TIMEZONE",
        "Asia/Kolkata"
    )

    LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO")

    # LLM Profiles (Infospica Cloud vs Local System Ollama)
    HOSTED_OLLAMA_BASE_URL = os.getenv(
        "HOSTED_OLLAMA_BASE_URL",
        "https://chatbot.infospica.in",
    )
    HOSTED_OLLAMA_MODEL = os.getenv(
        "HOSTED_OLLAMA_MODEL",
        "gemma-4",
    )
    HOSTED_OLLAMA_API_KEY = os.getenv("HOSTED_OLLAMA_API_KEY", "")
    HOSTED_PROTOCOL = os.getenv("HOSTED_PROTOCOL", "openai")

    LOCAL_OLLAMA_BASE_URL = os.getenv(
        "LOCAL_OLLAMA_BASE_URL",
        "http://127.0.0.1:11434",
    )
    LOCAL_OLLAMA_MODEL = os.getenv(
        "LOCAL_OLLAMA_MODEL",
        "llama3.1:8b",
    )
    LOCAL_OLLAMA_API_KEY = os.getenv("LOCAL_OLLAMA_API_KEY", "")
    LOCAL_PROTOCOL = os.getenv("LOCAL_PROTOCOL", "ollama")
    CUSTOM_OLLAMA_API_KEY = os.getenv("CUSTOM_OLLAMA_API_KEY", "")

    # Active Provider: "hosted" | "local" | "custom"
    # Auto-detected from OLLAMA_BASE_URL if LLM_PROVIDER is not explicitly specified
    _raw_base = os.getenv("OLLAMA_BASE_URL", "")
    _explicit_provider = os.getenv("LLM_PROVIDER", "").strip().lower()

    if _explicit_provider in ("hosted", "local", "custom"):
        LLM_PROVIDER = _explicit_provider
    elif "infospica" in _raw_base.lower():
        LLM_PROVIDER = "hosted"
    elif _raw_base and _raw_base not in ("http://localhost:11434", "http://127.0.0.1:11434"):
        LLM_PROVIDER = "custom"
    else:
        # Default to hosted if infospica is in standard env, otherwise local
        LLM_PROVIDER = "hosted" if "infospica" in HOSTED_OLLAMA_BASE_URL.lower() and _raw_base != "http://localhost:11434" else "local"

    # Default Base URL, Model, and Protocol based on selected provider
    if LLM_PROVIDER == "hosted":
        _default_base = HOSTED_OLLAMA_BASE_URL
        _default_model = HOSTED_OLLAMA_MODEL
        _default_protocol = HOSTED_PROTOCOL
    elif LLM_PROVIDER == "local":
        _default_base = LOCAL_OLLAMA_BASE_URL
        _default_model = LOCAL_OLLAMA_MODEL
        _default_protocol = LOCAL_PROTOCOL
    else:
        _default_base = HOSTED_OLLAMA_BASE_URL
        _default_model = HOSTED_OLLAMA_MODEL
        _default_protocol = "openai" if "infospica" in _default_base.lower() else "ollama"

    OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", _default_base).rstrip("/")
    OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", _default_model)
    OLLAMA_API_KEY = os.getenv("OLLAMA_API_KEY", "")
    LLM_PROTOCOL = os.getenv("LLM_PROTOCOL", _default_protocol)
    # General chat follows the hosted endpoint's balanced sampling example.
    # Structured agent/tool decisions use a lower value for consistent JSON.
    LLM_TEMPERATURE = float(os.getenv("LLM_TEMPERATURE", "0.7"))
    LLM_STRUCTURED_TEMPERATURE = float(os.getenv("LLM_STRUCTURED_TEMPERATURE", "0.3"))
    if not 0.0 <= LLM_TEMPERATURE <= 2.0:
        raise ValueError("LLM_TEMPERATURE must be between 0.0 and 2.0")
    if not 0.0 <= LLM_STRUCTURED_TEMPERATURE <= 2.0:
        raise ValueError("LLM_STRUCTURED_TEMPERATURE must be between 0.0 and 2.0")

    API_KEY = os.getenv("API_KEY", "")

    CORS_ORIGINS = [
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS",
            "http://0.0.0.0:5173,http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000",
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

    def set_llm_profile(
        self,
        provider: str,
        base_url: str | None = None,
        model: str | None = None,
        api_key: str | None = None,
        protocol: str | None = None,
    ) -> dict:
        """Switch active LLM runtime profile dynamically."""
        provider_norm = provider.lower().strip()
        previous_base = self.OLLAMA_BASE_URL.rstrip("/")
        if provider_norm == "local":
            self.LLM_PROVIDER = "local"
            self.OLLAMA_BASE_URL = (base_url or self.LOCAL_OLLAMA_BASE_URL).rstrip("/")
            self.OLLAMA_MODEL = model or self.LOCAL_OLLAMA_MODEL
            self.LLM_PROTOCOL = protocol or self.LOCAL_PROTOCOL
        elif provider_norm == "hosted":
            self.LLM_PROVIDER = "hosted"
            self.OLLAMA_BASE_URL = (base_url or self.HOSTED_OLLAMA_BASE_URL).rstrip("/")
            self.OLLAMA_MODEL = model or self.HOSTED_OLLAMA_MODEL
            self.LLM_PROTOCOL = protocol or self.HOSTED_PROTOCOL
        else:
            self.LLM_PROVIDER = "custom"
            if base_url:
                self.OLLAMA_BASE_URL = base_url.rstrip("/")
            if model:
                self.OLLAMA_MODEL = model
            self.LLM_PROTOCOL = protocol or ("openai" if "infospica" in self.OLLAMA_BASE_URL.lower() or "/v1" in self.OLLAMA_BASE_URL else "ollama")

        if api_key is not None:
            self.OLLAMA_API_KEY = api_key
        elif provider_norm == "hosted":
            self.OLLAMA_API_KEY = self.HOSTED_OLLAMA_API_KEY or (
                self.OLLAMA_API_KEY if previous_base == self.OLLAMA_BASE_URL else ""
            )
        elif provider_norm == "local":
            self.OLLAMA_API_KEY = self.LOCAL_OLLAMA_API_KEY or (
                self.OLLAMA_API_KEY if previous_base == self.OLLAMA_BASE_URL else ""
            )
        else:
            self.OLLAMA_API_KEY = self.CUSTOM_OLLAMA_API_KEY or (
                self.OLLAMA_API_KEY if previous_base == self.OLLAMA_BASE_URL else ""
            )

        return {
            "provider": self.LLM_PROVIDER,
            "base_url": self.OLLAMA_BASE_URL,
            "model": self.OLLAMA_MODEL,
            "protocol": self.LLM_PROTOCOL,
        }

    def ollama_api_key_for(self, base_url: str) -> str:
        """Return a credential only for its configured endpoint profile."""
        target = (base_url or "").rstrip("/")
        if target == self.HOSTED_OLLAMA_BASE_URL.rstrip("/"):
            return self.HOSTED_OLLAMA_API_KEY or (
                self.OLLAMA_API_KEY if target == self.OLLAMA_BASE_URL else ""
            )
        if target == self.LOCAL_OLLAMA_BASE_URL.rstrip("/"):
            return self.LOCAL_OLLAMA_API_KEY or (
                self.OLLAMA_API_KEY if target == self.OLLAMA_BASE_URL else ""
            )
        return self.OLLAMA_API_KEY if target == self.OLLAMA_BASE_URL else self.CUSTOM_OLLAMA_API_KEY


    # Autonomous background worker loop (runs inside single-process API server)
    WORKER_ENABLED = os.getenv("WORKER_ENABLED", "true").lower() in ("true", "1", "yes")
    WORKER_CONCURRENCY = max(
        1,
        int(
            os.getenv(
                "WORKER_CONCURRENCY",
                "1" if DATABASE_URL.startswith("sqlite") else "2",
            )
        ),
    )
    WORKER_POLL_SECONDS = float(os.getenv("WORKER_POLL_SECONDS", "2.0"))
    WORKER_LEASE_SECONDS = int(os.getenv("WORKER_LEASE_SECONDS", "120"))
    WORKER_HEARTBEAT_INTERVAL = float(os.getenv("WORKER_HEARTBEAT_INTERVAL", "30.0"))
    JOB_MAX_AGE_SECONDS = int(os.getenv("JOB_MAX_AGE_SECONDS", "3600"))
    JOB_RETRY_BASE_SECONDS = float(os.getenv("JOB_RETRY_BASE_SECONDS", "5.0"))
    JOB_RETRY_MAX_SECONDS = float(os.getenv("JOB_RETRY_MAX_SECONDS", "300.0"))

    # Deep Agent settings
    AGENT_WORKSPACE_DIR = os.getenv("AGENT_WORKSPACE_DIR", "./agent_workspace")
    DEEP_AGENT_MAX_STEPS = max(1, int(os.getenv("DEEP_AGENT_MAX_STEPS", "20")))
    DEEP_AGENT_MAX_SUBAGENTS = max(1, int(os.getenv("DEEP_AGENT_MAX_SUBAGENTS", "5")))
    DEEP_AGENT_MAX_TOKENS_PER_RUN = max(0, int(os.getenv("DEEP_AGENT_MAX_TOKENS_PER_RUN", "0")))
    DEEP_AGENT_MAX_COST_USD_PER_RUN = max(0.0, float(os.getenv("DEEP_AGENT_MAX_COST_USD_PER_RUN", "0.0")))


settings = Settings()
