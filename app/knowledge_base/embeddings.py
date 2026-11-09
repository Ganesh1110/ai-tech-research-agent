"""Phase 5.2 — Embedding provider supporting Ollama and OpenAI-compatible endpoints.

Reuses local Ollama (nomic-embed-text) or remote OpenAI embedding endpoints
without requiring a heavy torch / sentence-transformers dependency.
"""

import json
from typing import Any, Dict, List, Optional

import httpx

from app.config import settings


class OllamaEmbeddingProvider:
    """Generates embeddings via OpenAI /v1/embeddings or Ollama /api/embed endpoints."""

    def __init__(
        self,
        base_url: Optional[str] = None,
        model: str = "nomic-embed-text",
    ):
        self.base_url = (base_url or settings.OLLAMA_BASE_URL).rstrip("/")
        self.model = model

    def embed(self, text: str, timeout: Optional[float] = None) -> List[float]:
        """Return the embedding vector for a single text, with local fallback."""
        urls_to_try = [self.base_url]
        local_base = settings.LOCAL_OLLAMA_BASE_URL.rstrip("/")
        if self.base_url != local_base:
            urls_to_try.append(local_base)

        last_error = None
        for u in urls_to_try:
            api_key = settings.ollama_api_key_for(u)
            headers = {"Content-Type": "application/json"}
            if api_key:
                headers["Authorization"] = f"Bearer {api_key}"

            # 1. Try OpenAI-compatible /v1/embeddings if endpoint is hosted or /v1
            if "infospica" in u.lower() or u.endswith("/v1"):
                endpoint = f"{u}/embeddings" if u.endswith("/v1") else f"{u}/v1/embeddings"
                try:
                    with httpx.Client(timeout=timeout or 30) as client:
                        resp = client.post(
                            endpoint,
                            json={"model": self.model, "input": text},
                            headers=headers,
                        )
                        if resp.status_code == 200:
                            data = resp.json()
                            items = data.get("data", [])
                            if items and "embedding" in items[0]:
                                return [float(x) for x in items[0]["embedding"]]
                except Exception as exc:
                    last_error = exc

            # 2. Try Ollama /api/embed
            model_to_use = "nomic-embed-text" if u == local_base else self.model
            try:
                with httpx.Client(timeout=timeout or 30) as client:
                    resp = client.post(
                        f"{u}/api/embed",
                        json={"model": model_to_use, "input": text},
                        headers=headers,
                    )
                    if resp.status_code == 200:
                        data = resp.json()
                        embeddings = data.get("embeddings")
                        if not embeddings:
                            single = data.get("embedding")
                            if single:
                                return [float(x) for x in single]
                        elif embeddings and embeddings[0]:
                            return [float(x) for x in embeddings[0]]
            except Exception as exc:
                last_error = exc

        raise ValueError(f"Failed to generate embeddings from {self.base_url} (and local fallback): {last_error}")

    def embed_batch(self, texts: List[str]) -> List[List[float]]:
        """Return embeddings for multiple texts (one call per text)."""
        return [self.embed(t) for t in texts]

    def is_available(self) -> bool:
        """Check if active base URL or local Ollama is available to generate embeddings."""
        for u in [self.base_url, settings.LOCAL_OLLAMA_BASE_URL.rstrip("/")]:
            try:
                api_key = settings.ollama_api_key_for(u)
                headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
                with httpx.Client(timeout=4) as client:
                    if "infospica" in u.lower() or u.endswith("/v1"):
                        models_url = f"{u}/models" if u.endswith("/v1") else f"{u}/v1/models"
                        r = client.get(models_url, headers=headers)
                        if r.status_code == 200:
                            return True
                    r = client.get(f"{u}/api/tags", headers=headers)
                    if r.status_code == 200:
                        return True
            except Exception:
                continue
        return False


__all__ = ["OllamaEmbeddingProvider"]
