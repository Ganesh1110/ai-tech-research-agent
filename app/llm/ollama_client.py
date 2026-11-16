import json
import logging
import re
import time
from typing import Any, Dict, List, Optional

import httpx

from app.config import settings
from app.llm.schemas import IntelligenceResult, ResearchAnalysis

logger = logging.getLogger(__name__)

OLLAMA_BASE_URL = settings.OLLAMA_BASE_URL
DEFAULT_MODEL = "llama3.1:8b"


def _extract_json_text(raw_text: str) -> str:
    """Extract valid JSON from raw LLM output, stripping markdown codeblocks if present."""
    text = (raw_text or "").strip()
    match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", text)
    if match:
        return match.group(1).strip()
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and end > start:
        return text[start : end + 1]
    return text


class OllamaClient:
    """Client for both OpenAI-compatible (v1) and native Ollama model endpoints."""

    def __init__(
        self,
        base_url: Optional[str] = None,
        model: Optional[str] = None,
        timeout: int = 120,
        protocol: Optional[str] = None,
    ):
        self.base_url = (base_url or settings.OLLAMA_BASE_URL).rstrip("/")
        self.model = model or settings.OLLAMA_MODEL
        self.timeout = timeout
        if protocol:
            self.protocol = protocol.lower()
        elif "infospica" in self.base_url.lower() or "/v1" in self.base_url:
            self.protocol = "openai"
        elif hasattr(settings, "LLM_PROTOCOL"):
            self.protocol = settings.LLM_PROTOCOL
        else:
            self.protocol = "ollama"

    def is_available(self) -> bool:
        probe = self.probe_endpoint(self.base_url, timeout=4)
        if probe.get("available"):
            if probe.get("base_url") and probe.get("base_url") != self.base_url:
                self.base_url = probe.get("base_url")
            if probe.get("protocol"):
                self.protocol = probe.get("protocol")
            return True
        return False

    def list_models(self) -> List[str]:
        """Fetch list of available model tags/names from the configured endpoint."""
        probe = self.probe_endpoint(self.base_url, timeout=5)
        return probe.get("models", [])

    def _post(
        self, path: str, json_payload: Dict[str, Any], timeout: Optional[float] = None
    ) -> httpx.Response:
        """Post request with protocol negotiation and localhost/127.0.0.1 fallback."""
        budget = timeout or self.timeout
        started = time.monotonic()
        urls_to_try = [self.base_url]
        if "localhost" in self.base_url:
            urls_to_try.append(self.base_url.replace("localhost", "127.0.0.1"))
        elif "127.0.0.1" in self.base_url:
            urls_to_try.append(self.base_url.replace("127.0.0.1", "localhost"))

        is_openai = (self.protocol == "openai") or ("infospica" in self.base_url.lower()) or ("/v1" in self.base_url)

        target_path = path
        out_payload = dict(json_payload)

        # Adapt Ollama /api/chat requests for OpenAI endpoints
        if is_openai and path in ("/api/chat", "/chat"):
            target_path = "/chat/completions" if self.base_url.endswith("/v1") else "/v1/chat/completions"
            if out_payload.pop("format", None) == "json":
                out_payload["response_format"] = {"type": "json_object"}

        if path in ("/api/chat", "/chat"):
            response_format = out_payload.get("response_format")
            structured_output = (
                out_payload.get("format") == "json"
                or (
                    isinstance(response_format, dict)
                    and response_format.get("type") in {"json_object", "json_schema"}
                )
            )
            default_temperature = (
                settings.LLM_STRUCTURED_TEMPERATURE
                if structured_output
                else settings.LLM_TEMPERATURE
            )
            out_payload.setdefault("temperature", default_temperature)

        last_error = None
        for u in urls_to_try:
            try:
                remaining = budget - (time.monotonic() - started)
                if remaining <= 0:
                    raise httpx.TimeoutException("LLM request deadline exceeded")
                with httpx.Client(timeout=remaining) as client:
                    api_key = settings.ollama_api_key_for(u)
                    headers = {"Content-Type": "application/json"}
                    if api_key:
                        headers["Authorization"] = f"Bearer {api_key}"
                    resp = client.post(f"{u}{target_path}", json=out_payload, headers=headers)
                    if resp.status_code >= 400:
                        detail = ""
                        try:
                            err_data = resp.json()
                            if isinstance(err_data, dict):
                                err_obj = err_data.get("error")
                                if isinstance(err_obj, dict):
                                    detail = err_obj.get("message") or str(err_obj)
                                elif err_obj:
                                    detail = str(err_obj)
                        except Exception:
                            detail = resp.text[:200]
                        if detail:
                            logger.error("LLM API %s returned %d: %s", u, resp.status_code, detail)
                            raise httpx.HTTPStatusError(
                                f"Client error '{resp.status_code}' for {u}{target_path}: {detail}",
                                request=resp.request,
                                response=resp,
                            )
                    resp.raise_for_status()
                    self.base_url = u

                    # Normalize OpenAI Chat Completions for callers using the
                    # Ollama-shaped message envelope. Some gateways attach
                    # extra top-level metadata, so key off choices itself.
                    if is_openai and "chat/completions" in target_path:
                        try:
                            data = resp.json()
                            choices = data.get("choices") or []
                            if choices:
                                first_choice = choices[0] if isinstance(choices[0], dict) else {}
                                first_msg = first_choice.get("message") or {}
                                content = first_msg.get("content")
                                if isinstance(content, list):
                                    content = "".join(
                                        part.get("text", "") if isinstance(part, dict) else str(part)
                                        for part in content
                                    )
                                if not isinstance(content, str):
                                    content = str(content) if content is not None else ""
                                if not content:
                                    content = first_msg.get("reasoning_content") or first_msg.get("refusal") or ""
                                normalized_message = {"role": "assistant", "content": content}
                                if first_msg.get("tool_calls"):
                                    normalized_message["tool_calls"] = first_msg["tool_calls"]
                                data["message"] = normalized_message
                                if "created" in data and "created_at" not in data:
                                    data["created_at"] = str(data["created"])
                                new_bytes = json.dumps(data).encode("utf-8")
                                resp = httpx.Response(
                                    status_code=resp.status_code,
                                    headers=resp.headers,
                                    content=new_bytes,
                                    request=resp.request,
                                )
                        except Exception:
                            pass

                    return resp
            except Exception as e:
                last_error = e

        if last_error:
            raise last_error

    def chat_with_metadata(
        self,
        json_payload: Dict[str, Any],
        timeout: Optional[float] = None,
    ) -> Dict[str, Any]:
        """Thread-safe chat invocation returning both response payload and normalized usage metadata."""
        from app.agent.deep_usage_tracker import extract_provider_usage

        t0 = time.monotonic()
        resp = self._post("/api/chat", json_payload, timeout=timeout)
        latency_ms = round((time.monotonic() - t0) * 1000.0, 2)
        data = resp.json()
        usage = extract_provider_usage(data) if isinstance(data, dict) else None
        return {
            "data": data,
            "usage": usage,
            "latency_ms": latency_ms,
        }

    def collect_stream_response(self, chunks: Any) -> Dict[str, Any]:
        """Assemble streamed OpenAI SSE or Ollama NDJSON chunks and return final usage metadata."""
        from app.agent.deep_usage_tracker import aggregate_streaming_usage

        collected_chunks: List[Any] = []
        parts: List[str] = []
        for raw in chunks or ():
            collected_chunks.append(raw)
            obj = raw
            if isinstance(raw, (bytes, str)):
                line = raw.decode("utf-8", errors="ignore") if isinstance(raw, bytes) else raw
                line = line.strip()
                if not line or line == "data: [DONE]":
                    continue
                if line.startswith("data:"):
                    line = line[5:].strip()
                if line == "[DONE]":
                    continue
                try:
                    obj = json.loads(line)
                except Exception:
                    continue
            if isinstance(obj, dict):
                choices = obj.get("choices") or []
                if choices and isinstance(choices[0], dict):
                    delta = choices[0].get("delta") or {}
                    if isinstance(delta, dict) and delta.get("content"):
                        parts.append(str(delta["content"]))
                msg = obj.get("message") or {}
                if isinstance(msg, dict) and msg.get("content"):
                    parts.append(str(msg["content"]))

        usage = aggregate_streaming_usage(collected_chunks)
        payload: Dict[str, Any] = {
            "message": {"role": "assistant", "content": "".join(parts)},
            "usage_metadata": usage,
        }
        if usage and usage.get("raw_usage"):
            raw_u = usage["raw_usage"]
            if "prompt_eval_count" in raw_u or "eval_count" in raw_u:
                payload.update(raw_u)
            else:
                payload["usage"] = raw_u
        return payload

    @classmethod
    def probe_endpoint(cls, base_url: str, timeout: int = 5) -> Dict[str, Any]:
        """Safely probe an endpoint to determine if it is online (OpenAI or Ollama) and retrieve model tags."""
        clean_url = (base_url or "").rstrip("/")
        if not clean_url:
            return {
                "available": False,
                "base_url": "",
                "protocol": "unknown",
                "models": [],
                "error": "Empty endpoint URL",
            }

        candidate_urls = [clean_url]
        if "localhost" in clean_url:
            candidate_urls.append(clean_url.replace("localhost", "127.0.0.1"))
        elif "127.0.0.1" in clean_url:
            candidate_urls.append(clean_url.replace("127.0.0.1", "localhost"))

        last_err = None
        for url in candidate_urls:
            api_key = settings.ollama_api_key_for(url)
            headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}

            # 1. Probe OpenAI endpoint (/v1/models or /models)
            models_url = f"{url}/models" if url.endswith("/v1") else f"{url}/v1/models"
            try:
                with httpx.Client(timeout=timeout) as client:
                    response = client.get(models_url, headers=headers)
                    if response.status_code == 200:
                        data = response.json()
                        models = []
                        for item in data.get("data", []):
                            if isinstance(item, dict) and item.get("id"):
                                models.append(item["id"])
                        if not models:
                            for item in data.get("models", []):
                                if isinstance(item, dict) and (item.get("name") or item.get("model")):
                                    models.append(item.get("name") or item.get("model"))
                        return {
                            "available": True,
                            "base_url": url,
                            "protocol": "openai",
                            "models": models,
                            "status_code": 200,
                        }
            except Exception as error:
                last_err = error

            # 2. Probe Ollama endpoint (/api/tags)
            try:
                with httpx.Client(timeout=timeout) as client:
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
                            "protocol": "ollama",
                            "models": models,
                            "status_code": 200,
                        }
            except Exception as error:
                last_err = error

        # 3. CLI subprocess fallback for local machine when HTTP probe fails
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
                            "protocol": "ollama",
                            "models": models,
                            "status_code": 200,
                        }
            except Exception:
                pass

        return {
            "available": False,
            "base_url": clean_url,
            "protocol": "unknown",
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
            raise ValueError("Empty response from LLM")

        try:
            analysis_data = json.loads(_extract_json_text(content))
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

    def get_hardware_profile(self) -> Dict[str, Any]:
        """Detect local host hardware (OS, Apple Silicon/x86, total RAM) and recommend matching open-weights models."""
        import os
        import platform

        system = platform.system()
        machine = platform.machine()
        processor = platform.processor() or machine

        total_ram_gb = 16.0
        try:
            total_ram_bytes = os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES")
            total_ram_gb = round(total_ram_bytes / (1024 ** 3), 1)
        except Exception:
            pass

        is_apple_silicon = system == "Darwin" and ("arm" in machine.lower() or "arm" in processor.lower())

        if total_ram_gb >= 32:
            recommended = [
                {"role": "Code Synthesis & DevTools", "model": "qwen2.5-coder:14b", "vram_est": "9.5 GB", "quant": "Q4_K_M"},
                {"role": "Deep Reasoning & Architecture", "model": "deepseek-r1:14b", "vram_est": "10.0 GB", "quant": "Q4_K_M"},
                {"role": "Fast Discovery Analysis", "model": "llama3.1:8b", "vram_est": "4.9 GB", "quant": "Q4_K_M"},
                {"role": "Local Semantic Embeddings", "model": "nomic-embed-text", "vram_est": "0.3 GB", "quant": "FP16"},
            ]
            tier = f"High-End Unified Memory ({total_ram_gb} GB)"
        elif total_ram_gb >= 16:
            recommended = [
                {"role": "Code Synthesis & DevTools", "model": "qwen2.5-coder:7b", "vram_est": "5.5 GB", "quant": "Q4_K_M"},
                {"role": "Deep Reasoning & Planning", "model": "deepseek-r1:8b", "vram_est": "5.2 GB", "quant": "Q4_K_M"},
                {"role": "Fast Discovery Analysis", "model": "llama3.1:8b", "vram_est": "4.9 GB", "quant": "Q4_K_M"},
                {"role": "Local Semantic Embeddings", "model": "nomic-embed-text", "vram_est": "0.3 GB", "quant": "FP16"},
            ]
            tier = f"Standard Apple Silicon / Host ({total_ram_gb} GB Unified RAM)"
        else:
            recommended = [
                {"role": "Fast Code Generation", "model": "qwen2.5-coder:3b", "vram_est": "2.2 GB", "quant": "Q4_K_M"},
                {"role": "Efficient Reasoning", "model": "llama3.2:3b", "vram_est": "2.0 GB", "quant": "Q4_K_M"},
                {"role": "Ultra-lightweight Assistant", "model": "smollm2:1.7b", "vram_est": "1.1 GB", "quant": "Q4_K_M"},
            ]
            tier = f"Compact Memory ({total_ram_gb} GB)"

        return {
            "os": system,
            "machine": machine,
            "processor": "Apple Silicon (Metal Accelerated)" if is_apple_silicon else processor,
            "is_apple_silicon": is_apple_silicon,
            "total_ram_gb": total_ram_gb,
            "tier": tier,
            "recommended_models": recommended,
        }

    def get_telemetry(self) -> Dict[str, Any]:
        """Fetch real-time Ollama runtime telemetry (active loaded models, VRAM usage, tags)."""
        hardware = self.get_hardware_profile()
        is_openai = (self.protocol == "openai") or ("infospica" in self.base_url.lower()) or ("/v1" in self.base_url)

        loaded_models: List[Dict[str, Any]] = []
        installed_models: List[Dict[str, Any]] = []
        total_vram_bytes = 0
        total_size_bytes = 0

        if not is_openai:
            # 1. Query /api/ps for currently running models loaded in memory/VRAM
            try:
                with httpx.Client(timeout=4) as client:
                    api_key = settings.ollama_api_key_for(self.base_url)
                    headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
                    ps_res = client.get(f"{self.base_url}/api/ps", headers=headers)
                    if ps_res.status_code == 200:
                        ps_data = ps_res.json()
                        for m in ps_data.get("models", []):
                            vram = m.get("size_vram", 0)
                            size = m.get("size", 0)
                            total_vram_bytes += vram
                            total_size_bytes += size
                            details = m.get("details", {}) or {}
                            loaded_models.append({
                                "name": m.get("name") or m.get("model", ""),
                                "model": m.get("model", ""),
                                "size_bytes": size,
                                "size_vram_bytes": vram,
                                "size_vram_mb": round(vram / (1024 * 1024), 1),
                                "format": details.get("format", "gguf"),
                                "family": details.get("family", ""),
                                "parameter_size": details.get("parameter_size", ""),
                                "quantization_level": details.get("quantization_level", "Unknown"),
                                "expires_at": m.get("expires_at"),
                            })
            except Exception as e:
                logger.debug("Failed to query /api/ps: %s", e)

            # 2. Query /api/tags for installed models catalog
            try:
                with httpx.Client(timeout=4) as client:
                    api_key = settings.ollama_api_key_for(self.base_url)
                    headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
                    tags_res = client.get(f"{self.base_url}/api/tags", headers=headers)
                    if tags_res.status_code == 200:
                        tags_data = tags_res.json()
                        for m in tags_data.get("models", []):
                            details = m.get("details", {}) or {}
                            installed_models.append({
                                "name": m.get("name", ""),
                                "size_mb": round(m.get("size", 0) / (1024 * 1024), 1),
                                "format": details.get("format", "gguf"),
                                "family": details.get("family", ""),
                                "parameter_size": details.get("parameter_size", ""),
                                "quantization_level": details.get("quantization_level", "Unknown"),
                                "modified_at": m.get("modified_at"),
                            })
            except Exception as e:
                logger.debug("Failed to query /api/tags: %s", e)
        else:
            # Hosted / OpenAI provider
            loaded_models.append({
                "name": self.model,
                "model": self.model,
                "size_bytes": 0,
                "size_vram_bytes": 0,
                "size_vram_mb": 0,
                "format": "hosted",
                "family": "hosted-cloud",
                "parameter_size": "Remote Cloud",
                "quantization_level": "Cloud FP16/BF16",
                "expires_at": None,
            })

        return {
            "active_provider": "hosted" if is_openai else "local",
            "base_url": self.base_url,
            "active_model": self.model,
            "protocol": self.protocol,
            "is_available": self.is_available(),
            "loaded_models": loaded_models,
            "installed_models": installed_models,
            "total_vram_mb": round(total_vram_bytes / (1024 * 1024), 1),
            "total_ram_mb": round(total_size_bytes / (1024 * 1024), 1),
            "hardware": hardware,
        }

    def run_speed_benchmark(self, model: Optional[str] = None) -> Dict[str, Any]:
        """Run an active speed benchmark measuring prompt evaluation and generation tokens per second."""
        target_model = model or self.model
        prompt = "Explain in three concise bullet points the architectural advantage of the Model Context Protocol (MCP)."
        payload = {
            "model": target_model,
            "messages": [
                {"role": "system", "content": "You are a concise benchmarking assistant."},
                {"role": "user", "content": prompt},
            ],
            "stream": False,
        }

        start_time = time.monotonic()
        try:
            res = self._post("/api/chat", payload, timeout=45)
            elapsed_sec = max(time.monotonic() - start_time, 0.001)
            data = res.json()

            # Ollama native stats
            eval_count = data.get("eval_count")
            eval_duration_ns = data.get("eval_duration")
            prompt_eval_count = data.get("prompt_eval_count", 0)
            prompt_eval_duration_ns = data.get("prompt_eval_duration", 0)

            if eval_count and eval_duration_ns:
                eval_duration_sec = eval_duration_ns / 1e9
                tok_per_sec = round(eval_count / max(eval_duration_sec, 0.001), 1)
            else:
                usage = data.get("usage", {})
                completion_tokens = usage.get("completion_tokens") or (len(data.get("message", {}).get("content", "").split()) * 1.3)
                eval_count = int(completion_tokens)
                prompt_eval_count = usage.get("prompt_tokens", len(prompt.split()))
                tok_per_sec = round(eval_count / elapsed_sec, 1)

            return {
                "success": True,
                "model": target_model,
                "tokens_per_second": tok_per_sec,
                "eval_tokens": eval_count,
                "prompt_tokens": prompt_eval_count,
                "total_duration_ms": round(elapsed_sec * 1000, 1),
                "eval_duration_ms": round((eval_duration_ns / 1e6) if eval_duration_ns else elapsed_sec * 1000, 1),
                "message": f"Benchmark on {target_model}: {tok_per_sec} tok/s ({eval_count} tokens in {round(elapsed_sec, 2)}s)",
            }
        except Exception as e:
            elapsed_sec = round(time.monotonic() - start_time, 2)
            return {
                "success": False,
                "model": target_model,
                "tokens_per_second": 0.0,
                "eval_tokens": 0,
                "prompt_tokens": 0,
                "total_duration_ms": round(elapsed_sec * 1000, 1),
                "eval_duration_ms": 0,
                "message": f"Benchmark failed on {target_model}: {str(e)}",
            }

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
                    raise ValueError("Empty response from LLM")
                result = json.loads(_extract_json_text(content))
                if not isinstance(result, dict):
                    raise ValueError("LLM JSON response must be an object")
                return result
            except (json.JSONDecodeError, ValueError, httpx.HTTPError) as exc:
                last_error = exc
                if attempt == 0:
                    payload["messages"].append({
                        "role": "user",
                        "content": "The previous response was invalid JSON. Return one valid JSON object only, with no markdown or surrounding text.",
                    })
        raise ValueError(f"LLM failed to return valid JSON after 2 attempts: {last_error}")
