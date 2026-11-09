import json
import logging
import time
from typing import Any, Dict, Optional

import httpx

from app.config import settings
from app.llm.schemas import IntelligenceResult, ResearchAnalysis

logger = logging.getLogger(__name__)

OLLAMA_BASE_URL = settings.OLLAMA_BASE_URL
DEFAULT_MODEL = "llama3.1:8b"


class OllamaClient:

    def __init__(
        self,
        base_url: Optional[str] = None,
        model: Optional[str] = None,
        timeout: int = 120,
    ):
        self.base_url = (base_url or settings.OLLAMA_BASE_URL).rstrip("/")
        self.model = model or settings.OLLAMA_MODEL
        self.timeout = timeout

    def is_available(self) -> bool:
        probe = self.probe_endpoint(self.base_url, timeout=4)
        if probe.get("available"):
            if probe.get("base_url") and probe.get("base_url") != self.base_url:
                self.base_url = probe.get("base_url")
            return True
        return False

    def list_models(self) -> list[str]:
        """Fetch list of available model tags from the configured Ollama endpoint."""
        probe = self.probe_endpoint(self.base_url, timeout=5)
        return probe.get("models", [])

    def _post(
        self, path: str, json_payload: Dict[str, Any], timeout: Optional[float] = None
    ) -> httpx.Response:
        """Post to Ollama with automatic fallback between localhost and 127.0.0.1 on macOS."""
        budget = timeout or self.timeout
        started = time.monotonic()
        urls_to_try = [self.base_url]
        if "localhost" in self.base_url:
            urls_to_try.append(self.base_url.replace("localhost", "127.0.0.1"))
        elif "127.0.0.1" in self.base_url:
            urls_to_try.append(self.base_url.replace("127.0.0.1", "localhost"))

        last_error = None
        for u in urls_to_try:
            try:
                remaining = budget - (time.monotonic() - started)
                if remaining <= 0:
                    raise httpx.TimeoutException("Ollama request deadline exceeded")
                with httpx.Client(timeout=remaining) as client:
                    api_key = settings.ollama_api_key_for(u)
                    headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
                    resp = client.post(f"{u}{path}", json=json_payload, headers=headers)
                    resp.raise_for_status()
                    self.base_url = u  # Persist working URL
                    return resp
            except Exception as e:
                last_error = e

        if last_error:
            raise last_error

    @classmethod
    def probe_endpoint(cls, base_url: str, timeout: int = 5) -> Dict[str, Any]:
        """Safely probe an endpoint to determine if it is online and retrieve model tags."""
        clean_url = (base_url or "").rstrip("/")
        if not clean_url:
            return {
                "available": False,
                "base_url": "",
                "models": [],
                "error": "Empty endpoint URL",
            }

        # Candidate URLs to test (crucial for macOS where localhost vs 127.0.0.1 behaves differently)
        candidate_urls = [clean_url]
        if "localhost" in clean_url:
            candidate_urls.append(clean_url.replace("localhost", "127.0.0.1"))
        elif "127.0.0.1" in clean_url:
            candidate_urls.append(clean_url.replace("127.0.0.1", "localhost"))

        last_err = None
        for url in candidate_urls:
            try:
                with httpx.Client(timeout=timeout) as client:
                    api_key = settings.ollama_api_key_for(url)
                    headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
                    response = client.get(f"{url}/api/tags", headers=headers)
                    if response.status_code == 200:
                        data = response.json()
                        models = [
                            m.get("name")
                            for m in data.get("models", [])
                            if m.get("name")
                        ]
                        return {
                            "available": True,
                            "base_url": url,
                            "models": models,
                            "status_code": 200,
                        }
            except Exception as error:
                last_err = error

        # CLI subprocess fallback for local machine when HTTP probe fails
        if any(h in clean_url for h in ("localhost", "127.0.0.1")):
            try:
                import subprocess
                res = subprocess.run(
                    ["ollama", "list"],
                    capture_output=True,
                    text=True,
                    timeout=5,
                )
                if res.returncode == 0:
                    lines = res.stdout.strip().splitlines()
                    models = [line.split()[0] for line in lines[1:] if line.split()]
                    if models:
                        return {
                            "available": True,
                            "base_url": "http://127.0.0.1:11434",
                            "models": models,
                            "status_code": 200,
                        }
            except Exception:
                pass

        return {
            "available": False,
            "base_url": clean_url,
            "models": [],
            "error": str(last_err) if last_err else "Unreachable",
        }

    def analyze(
        self,
        title: str,
        source: str,
        category: str,
        published: Optional[str],
        description: str,
        model: Optional[str] = None,
    ) -> IntelligenceResult:

        from app.llm.prompts import (
            SYSTEM_PROMPT,
            build_analysis_prompt,
        )

        model_name = model or self.model
        prompt = build_analysis_prompt(
            title=title,
            source=source,
            category=category,
            published=published,
            description=description,
        )

        payload: Dict[str, Any] = {
            "model": model_name,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": prompt},
            ],
            "stream": False,
            "format": "json",
        }

        response = self._post("/api/chat", payload)
        data = response.json()

        content = data.get("message", {}).get("content", "")

        if not content:

            raise ValueError("Empty response from Ollama")

        try:

            analysis_data = json.loads(content)

            analysis = ResearchAnalysis(**analysis_data)

        except (json.JSONDecodeError, ValueError) as error:

            logger.warning(
                "Failed to parse structured response: %s. Raw content: %s",
                error,
                content[:500],
            )

            analysis = ResearchAnalysis(
                summary=content[:500],
                category=category,
                relevance_score=0,
                technical_value_score=0,
                novelty_score=0,
                key_topics=[],
                technologies=[],
                implementation_ideas=[],
                limitations=["Failed to parse LLM response"],
                why_it_matters="Parsing failed; manual review required",
            )

        return IntelligenceResult(
            analysis=analysis,
            model_used=model_name,
            processed_at=data.get("created_at", ""),
        )

    def generate_json(
        self,
        prompt: str,
        system_prompt: Optional[str] = None,
        model: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Generate a JSON object, retrying malformed model output once."""
        model_name = model or self.model
        sys = system_prompt or "You are an expert AI startup strategist and technical architect. Return ONLY valid JSON."
        payload: Dict[str, Any] = {
            "model": model_name,
            "messages": [
                {"role": "system", "content": sys},
                {"role": "user", "content": prompt},
            ],
            "stream": False,
            "format": "json",
        }

        last_error: Optional[Exception] = None
        for attempt in range(2):
            try:
                response = self._post("/api/chat", payload)
                data = response.json()
                content = data.get("message", {}).get("content", "").strip()
                if not content:
                    raise ValueError("Empty response from Ollama")
                result = json.loads(content)
                if not isinstance(result, dict):
                    raise ValueError("Ollama JSON response must be an object")
                return result
            except (json.JSONDecodeError, ValueError, httpx.HTTPError) as exc:
                last_error = exc
                if attempt == 0:
                    payload["messages"].append({
                        "role": "user",
                        "content": "The previous response was invalid JSON. Return one valid JSON object only, with no markdown or surrounding text.",
                    })
        raise ValueError(f"Ollama failed to return valid JSON after 2 attempts: {last_error}")
