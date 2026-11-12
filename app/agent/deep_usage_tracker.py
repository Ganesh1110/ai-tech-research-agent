"""Centralized Token, Latency & Cost Tracking for Deep Agent runs (Phase 7 P1.4)."""

from __future__ import annotations

import json
import threading
import uuid
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from typing import Any, Dict, Iterable, List, Optional, Set

from sqlalchemy.exc import IntegrityError

import app.database.db as db_module
from app.config import settings
from app.database.models import DeepAgentUsageEvent


@dataclass(frozen=True)
class ModelPricing:
    """USD per 1M tokens."""

    input_per_1m: float
    output_per_1m: float


DEFAULT_MODEL_PRICING: Dict[str, ModelPricing] = {
    "gemma-4": ModelPricing(input_per_1m=0.20, output_per_1m=0.60),
    "gemma-4-12b-it": ModelPricing(input_per_1m=0.20, output_per_1m=0.60),
    "llama3.1:8b": ModelPricing(input_per_1m=0.05, output_per_1m=0.15),
    "gpt-4o": ModelPricing(input_per_1m=2.50, output_per_1m=10.00),
    "gpt-4o-mini": ModelPricing(input_per_1m=0.15, output_per_1m=0.60),
    "claude-3-5-sonnet": ModelPricing(input_per_1m=3.00, output_per_1m=15.00),
    "gemini-2.5-flash": ModelPricing(input_per_1m=0.15, output_per_1m=0.60),
    "default": ModelPricing(input_per_1m=0.15, output_per_1m=0.45),
}

_PRICING_LOCK = threading.RLock()


def register_model_pricing(model: str, input_per_1m: float, output_per_1m: float) -> None:
    """Register or override per-1M-token pricing for a model."""
    with _PRICING_LOCK:
        DEFAULT_MODEL_PRICING[model] = ModelPricing(
            input_per_1m=float(input_per_1m),
            output_per_1m=float(output_per_1m),
        )


def resolve_pricing(
    model: str,
    pricing_table: Optional[Dict[str, ModelPricing]] = None,
) -> ModelPricing:
    with _PRICING_LOCK:
        table = dict(pricing_table or DEFAULT_MODEL_PRICING)
    if model in table:
        return table[model]
    lower = (model or "").lower()
    for key, price in table.items():
        if key != "default" and key.lower() in lower:
            return price
    return table.get("default", ModelPricing(0.15, 0.45))


@dataclass
class UsageRecord:
    """Normalized LLM usage record across all providers and agent roles."""

    provider: str
    model: str
    input_tokens: Optional[int]
    output_tokens: Optional[int]
    total_tokens: Optional[int]
    actual_cost_usd: Optional[float]
    estimated_cost_usd: Optional[float]
    usage_source: str  # "provider_reported" | "estimated"
    run_id: str
    task_id: Optional[str]
    agent_id: str
    operation_type: str
    timestamp: str
    event_id: str
    local_estimated_cost_usd: float = 0.0
    is_estimated: bool = False
    raw_usage: Optional[Dict[str, Any]] = None
    latency_ms: float = 0.0

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


def _classify_role(agent_id: str, operation_type: str) -> str:
    op = (operation_type or "").lower()
    aid = (agent_id or "").lower()
    if "eval" in aid or "eval" in op or "judge" in op:
        return "evaluator"
    if "verif" in aid or "verif" in op:
        return "verification"
    if aid == "coordinator" or op.startswith("coordinator"):
        return "coordinator"
    return "sub_agent"


def extract_provider_usage(
    response_data: Optional[Dict[str, Any]],
) -> Optional[Dict[str, Any]]:
    """Shared adapter extracting raw provider-reported token counts without fabrication."""
    if not isinstance(response_data, dict):
        return None

    # 1. OpenAI-compatible / Anthropic-style `usage` object
    usage = response_data.get("usage")
    if isinstance(usage, dict):
        if usage.get("prompt_tokens") is not None or usage.get("completion_tokens") is not None:
            in_tok = (
                int(usage["prompt_tokens"]) if usage.get("prompt_tokens") is not None else None
            )
            out_tok = (
                int(usage["completion_tokens"])
                if usage.get("completion_tokens") is not None
                else None
            )
            tot_tok = (
                int(usage["total_tokens"])
                if usage.get("total_tokens") is not None
                else (
                    (in_tok + out_tok)
                    if (in_tok is not None and out_tok is not None)
                    else None
                )
            )
            return {
                "input_tokens": in_tok,
                "output_tokens": out_tok,
                "total_tokens": tot_tok,
                "usage_source": "provider_reported",
                "is_estimated": False,
                "raw_usage": dict(usage),
            }
        if usage.get("input_tokens") is not None or usage.get("output_tokens") is not None:
            in_tok = (
                int(usage["input_tokens"]) if usage.get("input_tokens") is not None else None
            )
            out_tok = (
                int(usage["output_tokens"]) if usage.get("output_tokens") is not None else None
            )
            tot_tok = (
                int(usage["total_tokens"])
                if usage.get("total_tokens") is not None
                else (
                    (in_tok + out_tok)
                    if (in_tok is not None and out_tok is not None)
                    else None
                )
            )
            return {
                "input_tokens": in_tok,
                "output_tokens": out_tok,
                "total_tokens": tot_tok,
                "usage_source": "provider_reported",
                "is_estimated": False,
                "raw_usage": dict(usage),
            }

    # 2. Native Ollama /api/chat format
    if (
        response_data.get("prompt_eval_count") is not None
        or response_data.get("eval_count") is not None
    ):
        in_tok = (
            int(response_data["prompt_eval_count"])
            if response_data.get("prompt_eval_count") is not None
            else None
        )
        out_tok = (
            int(response_data["eval_count"])
            if response_data.get("eval_count") is not None
            else None
        )
        tot_tok = (in_tok + out_tok) if (in_tok is not None and out_tok is not None) else None
        raw = {
            k: response_data[k]
            for k in ("prompt_eval_count", "eval_count", "total_duration", "eval_duration")
            if k in response_data
        }
        return {
            "input_tokens": in_tok,
            "output_tokens": out_tok,
            "total_tokens": tot_tok,
            "usage_source": "provider_reported",
            "is_estimated": False,
            "raw_usage": raw,
        }

    # 3. Gemini / Google usageMetadata format
    gem = response_data.get("usageMetadata")
    if isinstance(gem, dict) and (
        gem.get("promptTokenCount") is not None
        or gem.get("candidatesTokenCount") is not None
    ):
        in_tok = int(gem["promptTokenCount"]) if gem.get("promptTokenCount") is not None else None
        out_tok = (
            int(gem["candidatesTokenCount"])
            if gem.get("candidatesTokenCount") is not None
            else None
        )
        tot_tok = (
            int(gem["totalTokenCount"])
            if gem.get("totalTokenCount") is not None
            else (
                (in_tok + out_tok)
                if (in_tok is not None and out_tok is not None)
                else None
            )
        )
        return {
            "input_tokens": in_tok,
            "output_tokens": out_tok,
            "total_tokens": tot_tok,
            "usage_source": "provider_reported",
            "is_estimated": False,
            "raw_usage": dict(gem),
        }

    return None


def aggregate_streaming_usage(chunks: Iterable[Any]) -> Optional[Dict[str, Any]]:
    """Capture final provider usage metadata from a sequence of streaming chunks."""
    last_usage: Optional[Dict[str, Any]] = None
    for chunk in chunks or ():
        obj: Any = chunk
        if isinstance(chunk, (bytes, str)):
            line = chunk.decode("utf-8", errors="ignore") if isinstance(chunk, bytes) else chunk
            line = line.strip()
            if not line:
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
            extracted = extract_provider_usage(obj)
            if extracted is not None:
                last_usage = extracted
    return last_usage


def normalize_token_usage(
    response_data: Optional[Dict[str, Any]],
    prompt_text: str = "",
    reply_text: str = "",
    stream_chunks: Optional[Iterable[Any]] = None,
) -> Dict[str, Any]:
    """Normalize provider-reported token counts, or estimate clearly when absent."""
    extracted = extract_provider_usage(response_data)
    if extracted is None and stream_chunks is not None:
        extracted = aggregate_streaming_usage(stream_chunks)
    if extracted is not None:
        return extracted

    # Unavailable metadata: estimate only if text is available, otherwise keep None (not 0)
    if prompt_text or reply_text:
        in_est = max(1, len(prompt_text) // 4) if prompt_text else 0
        out_est = max(1, len(reply_text) // 4) if reply_text else 0
        return {
            "input_tokens": in_est,
            "output_tokens": out_est,
            "total_tokens": in_est + out_est,
            "usage_source": "estimated",
            "is_estimated": True,
            "raw_usage": None,
        }

    return {
        "input_tokens": None,
        "output_tokens": None,
        "total_tokens": None,
        "usage_source": "estimated",
        "is_estimated": True,
        "raw_usage": None,
    }


class DeepUsageTracker:
    """Thread-safe per-run, per-agent & per-provider/model token, latency, cost, and budget tracker."""

    def __init__(
        self,
        run_id: str,
        max_tokens: Optional[int] = None,
        max_cost_usd: Optional[float] = None,
        pricing_table: Optional[Dict[str, ModelPricing]] = None,
        persist_events: bool = True,
    ):
        self.run_id = run_id
        self.max_tokens = (
            settings.DEEP_AGENT_MAX_TOKENS_PER_RUN
            if max_tokens is None
            else max(0, int(max_tokens))
        )
        self.max_cost_usd = (
            settings.DEEP_AGENT_MAX_COST_USD_PER_RUN
            if max_cost_usd is None
            else max(0.0, float(max_cost_usd))
        )
        self.pricing_table = pricing_table or DEFAULT_MODEL_PRICING
        self.persist_events = persist_events

        self._lock = threading.RLock()
        self._seen_event_ids: Set[str] = set()
        self.records: List[UsageRecord] = []

        self.input_tokens = 0
        self.output_tokens = 0
        self.total_tokens = 0
        self.actual_cost_usd = 0.0
        self.estimated_cost_usd = 0.0
        self.local_inference_cost_usd = 0.0
        self.total_latency_ms = 0.0
        self.llm_calls = 0
        self.has_estimated_tokens = False
        self.unavailable_usage_calls = 0
        self.reserved_tokens = 0
        self.reserved_cost_usd = 0.0
        self.by_agent: Dict[str, Dict[str, Any]] = {}
        self.by_provider_model: Dict[str, Dict[str, Any]] = {}
        self.by_role: Dict[str, Dict[str, Any]] = {}

    def check_budget(self) -> Optional[str]:
        """Return a reason string if per-run token or cost budget has been reached."""
        with self._lock:
            projected_tokens = self.total_tokens + self.reserved_tokens
            if self.max_tokens > 0 and projected_tokens >= self.max_tokens:
                return (
                    f"Token budget exceeded ({projected_tokens}/{self.max_tokens} tokens)"
                )
            total_cost = max(self.actual_cost_usd, self.estimated_cost_usd) + self.reserved_cost_usd
            if self.max_cost_usd > 0.0 and total_cost >= self.max_cost_usd:
                return (
                    f"Cost budget exceeded (${total_cost:.6f}/${self.max_cost_usd:.6f})"
                )
            return None

    def reserve_budget(
        self,
        estimated_tokens: int = 0,
        estimated_cost_usd: float = 0.0,
    ) -> Optional[str]:
        """Atomically reserve budget before concurrent LLM calls. Returns error string or None."""
        with self._lock:
            err = self.check_budget()
            if err:
                return err
            est_tok = max(0, int(estimated_tokens))
            est_cost = max(0.0, float(estimated_cost_usd))
            if self.max_tokens > 0 and (self.total_tokens + self.reserved_tokens + est_tok) > self.max_tokens:
                return (
                    f"Token budget reservation rejected ({self.total_tokens + self.reserved_tokens + est_tok}/{self.max_tokens})"
                )
            projected_cost = max(self.actual_cost_usd, self.estimated_cost_usd) + self.reserved_cost_usd + est_cost
            if self.max_cost_usd > 0.0 and projected_cost > self.max_cost_usd:
                return (
                    f"Cost budget reservation rejected (${projected_cost:.6f}/${self.max_cost_usd:.6f})"
                )
            self.reserved_tokens += est_tok
            self.reserved_cost_usd = round(self.reserved_cost_usd + est_cost, 8)
            return None

    def release_reservation(
        self,
        estimated_tokens: int = 0,
        estimated_cost_usd: float = 0.0,
    ) -> None:
        with self._lock:
            self.reserved_tokens = max(0, self.reserved_tokens - max(0, int(estimated_tokens)))
            self.reserved_cost_usd = max(
                0.0,
                round(self.reserved_cost_usd - max(0.0, float(estimated_cost_usd)), 8),
            )

    def reconcile_reservation(
        self,
        reserved_tokens: int = 0,
        reserved_cost_usd: float = 0.0,
        actual_tokens: int = 0,
        actual_cost_usd: float = 0.0,
    ) -> Dict[str, Any]:
        """Release a prior budget reservation and return reconciled budget headroom."""
        self.release_reservation(
            estimated_tokens=reserved_tokens,
            estimated_cost_usd=reserved_cost_usd,
        )
        with self._lock:
            return {
                "released_tokens": max(0, int(reserved_tokens)),
                "released_cost_usd": max(0.0, float(reserved_cost_usd)),
                "actual_tokens": max(0, int(actual_tokens)),
                "actual_cost_usd": max(0.0, float(actual_cost_usd)),
                "remaining_reserved_tokens": self.reserved_tokens,
                "remaining_reserved_cost_usd": self.reserved_cost_usd,
            }

    def record_llm_call(
        self,
        step_number: int,
        agent_id: str,
        provider: str,
        model: str,
        operation: str,
        latency_ms: float,
        response_data: Optional[Dict[str, Any]] = None,
        prompt_text: str = "",
        reply_text: str = "",
        task_id: Optional[str] = None,
        event_id: Optional[str] = None,
        stream_chunks: Optional[Iterable[Any]] = None,
    ) -> Dict[str, Any]:
        eid = event_id or f"{self.run_id}:{agent_id}:{operation}:{step_number}:{uuid.uuid4().hex[:12]}"
        with self._lock:
            if eid in self._seen_event_ids:
                for rec in reversed(self.records):
                    if rec.event_id == eid:
                        return {**rec.to_dict(), "duplicate": True}

        norm = normalize_token_usage(
            response_data,
            prompt_text=prompt_text,
            reply_text=reply_text,
            stream_chunks=stream_chunks,
        )
        pricing = resolve_pricing(model, self.pricing_table)

        in_tok = norm["input_tokens"]
        out_tok = norm["output_tokens"]
        tot_tok = norm["total_tokens"]
        is_local = (provider or "").lower() == "local"

        if in_tok is not None and out_tok is not None:
            in_cost = (in_tok / 1_000_000.0) * pricing.input_per_1m
            out_cost = (out_tok / 1_000_000.0) * pricing.output_per_1m
            computed_cost: Optional[float] = round(in_cost + out_cost, 8)
        else:
            computed_cost = None

        if is_local:
            actual_cost: Optional[float] = 0.0
            estimated_api_cost: Optional[float] = 0.0
            local_cost = computed_cost or 0.0
        elif norm["usage_source"] == "provider_reported":
            actual_cost = computed_cost
            estimated_api_cost = 0.0
            local_cost = 0.0
        else:
            # Never label estimated hosted usage as an actual API charge
            actual_cost = None
            estimated_api_cost = computed_cost
            local_cost = 0.0

        now_iso = datetime.now(timezone.utc).isoformat()
        record = UsageRecord(
            provider=provider,
            model=model,
            input_tokens=in_tok,
            output_tokens=out_tok,
            total_tokens=tot_tok,
            actual_cost_usd=actual_cost,
            estimated_cost_usd=estimated_api_cost if not is_local else local_cost,
            local_estimated_cost_usd=local_cost,
            usage_source=norm["usage_source"],
            run_id=self.run_id,
            task_id=task_id,
            agent_id=agent_id,
            operation_type=operation,
            timestamp=now_iso,
            event_id=eid,
            is_estimated=bool(norm["is_estimated"]),
            raw_usage=norm.get("raw_usage"),
            latency_ms=round(float(latency_ms), 2),
        )

        add_in = in_tok or 0
        add_out = out_tok or 0
        add_tot = tot_tok or 0
        add_actual = actual_cost or 0.0
        add_est = (estimated_api_cost or 0.0) if not is_local else local_cost

        with self._lock:
            if eid in self._seen_event_ids:
                for rec in reversed(self.records):
                    if rec.event_id == eid:
                        return {**rec.to_dict(), "duplicate": True}
            self._seen_event_ids.add(eid)
            self.records.append(record)

            self.input_tokens += add_in
            self.output_tokens += add_out
            self.total_tokens += add_tot
            self.actual_cost_usd = round(self.actual_cost_usd + add_actual, 8)
            self.estimated_cost_usd = round(self.estimated_cost_usd + add_est, 8)
            self.local_inference_cost_usd = round(self.local_inference_cost_usd + local_cost, 8)
            self.total_latency_ms = round(self.total_latency_ms + float(latency_ms), 2)
            self.llm_calls += 1
            if norm["is_estimated"]:
                self.has_estimated_tokens = True
            if tot_tok is None:
                self.unavailable_usage_calls += 1

            self._accumulate_bucket(
                self.by_agent.setdefault(
                    agent_id,
                    {
                        "agent_id": agent_id,
                        "provider": provider,
                        "model": model,
                        "llm_calls": 0,
                        "input_tokens": 0,
                        "output_tokens": 0,
                        "total_tokens": 0,
                        "actual_cost_usd": 0.0,
                        "estimated_cost_usd": 0.0,
                        "local_estimated_cost_usd": 0.0,
                        "latency_ms": 0.0,
                    },
                ),
                add_in,
                add_out,
                add_tot,
                add_actual,
                add_est,
                local_cost,
                latency_ms,
            )

            pm_key = f"{provider}:{model}"
            self._accumulate_bucket(
                self.by_provider_model.setdefault(
                    pm_key,
                    {
                        "provider": provider,
                        "model": model,
                        "llm_calls": 0,
                        "input_tokens": 0,
                        "output_tokens": 0,
                        "total_tokens": 0,
                        "actual_cost_usd": 0.0,
                        "estimated_cost_usd": 0.0,
                        "local_estimated_cost_usd": 0.0,
                        "latency_ms": 0.0,
                    },
                ),
                add_in,
                add_out,
                add_tot,
                add_actual,
                add_est,
                local_cost,
                latency_ms,
            )

            role_key = _classify_role(agent_id, operation)
            self._accumulate_bucket(
                self.by_role.setdefault(
                    role_key,
                    {
                        "role": role_key,
                        "llm_calls": 0,
                        "input_tokens": 0,
                        "output_tokens": 0,
                        "total_tokens": 0,
                        "actual_cost_usd": 0.0,
                        "estimated_cost_usd": 0.0,
                        "local_estimated_cost_usd": 0.0,
                        "latency_ms": 0.0,
                    },
                ),
                add_in,
                add_out,
                add_tot,
                add_actual,
                add_est,
                local_cost,
                latency_ms,
            )

        if self.persist_events:
            try:
                with db_module.SessionLocal() as db:
                    db.add(
                        DeepAgentUsageEvent(
                            event_id=eid,
                            run_id=self.run_id,
                            task_id=task_id,
                            step_number=step_number,
                            agent_id=agent_id,
                            provider=provider,
                            model=model,
                            operation=operation,
                            input_tokens=in_tok,
                            output_tokens=out_tok,
                            total_tokens=tot_tok,
                            usage_source=norm["usage_source"],
                            is_estimated=norm["is_estimated"],
                            actual_cost_usd=actual_cost,
                            estimated_cost_usd=record.estimated_cost_usd,
                            local_estimated_cost_usd=local_cost,
                            raw_usage_json=norm.get("raw_usage"),
                            latency_ms=round(float(latency_ms), 2),
                        )
                    )
                    db.commit()
            except IntegrityError:
                pass
            except Exception:
                pass

        return {
            **norm,
            "event_id": eid,
            "provider": provider,
            "model": model,
            "agent_id": agent_id,
            "task_id": task_id,
            "operation_type": operation,
            "actual_cost_usd": actual_cost,
            "estimated_cost_usd": record.estimated_cost_usd,
            "local_estimated_cost_usd": local_cost,
            "latency_ms": round(float(latency_ms), 2),
            "timestamp": now_iso,
        }

    @staticmethod
    def _accumulate_bucket(
        bucket: Dict[str, Any],
        in_tok: int,
        out_tok: int,
        tot_tok: int,
        actual_cost: float,
        est_cost: float,
        local_cost: float,
        latency_ms: float,
    ) -> None:
        bucket["llm_calls"] += 1
        bucket["input_tokens"] += in_tok
        bucket["output_tokens"] += out_tok
        bucket["total_tokens"] += tot_tok
        bucket["actual_cost_usd"] = round(bucket["actual_cost_usd"] + actual_cost, 8)
        bucket["estimated_cost_usd"] = round(bucket["estimated_cost_usd"] + est_cost, 8)
        bucket["local_estimated_cost_usd"] = round(
            bucket["local_estimated_cost_usd"] + local_cost, 8
        )
        bucket["latency_ms"] = round(bucket["latency_ms"] + float(latency_ms), 2)

    def summary(self) -> Dict[str, Any]:
        with self._lock:
            reported_calls = sum(1 for r in self.records if not r.is_estimated)
            estimated_calls = sum(1 for r in self.records if r.is_estimated)
            reported_tokens = sum(
                (r.total_tokens or 0) for r in self.records if not r.is_estimated
            )
            estimated_tokens = sum(
                (r.total_tokens or 0) for r in self.records if r.is_estimated
            )
            estimated_api_cost = round(
                sum(
                    (r.estimated_cost_usd or 0.0)
                    for r in self.records
                    if r.is_estimated and (r.provider or "").lower() != "local"
                ),
                8,
            )
            return {
                "run_id": self.run_id,
                "llm_calls": self.llm_calls,
                "input_tokens": self.input_tokens,
                "output_tokens": self.output_tokens,
                "total_input_tokens": self.input_tokens,
                "total_output_tokens": self.output_tokens,
                "total_tokens": self.total_tokens,
                "has_estimated_tokens": self.has_estimated_tokens,
                "unavailable_usage_calls": self.unavailable_usage_calls,
                "actual_cost_usd": self.actual_cost_usd,
                "actual_api_cost_usd": self.actual_cost_usd,
                "estimated_cost_usd": self.estimated_cost_usd,
                "estimated_api_cost_usd": estimated_api_cost,
                "local_inference_cost_usd": self.local_inference_cost_usd,
                "total_latency_ms": self.total_latency_ms,
                "by_agent": dict(self.by_agent),
                "by_provider_model": dict(self.by_provider_model),
                "by_role": dict(self.by_role),
                "actual_vs_estimated": {
                    "provider_reported_calls": reported_calls,
                    "estimated_calls": estimated_calls,
                    "provider_reported_tokens": reported_tokens,
                    "estimated_tokens": estimated_tokens,
                },
                "budget": {
                    "max_tokens": self.max_tokens,
                    "max_cost_usd": self.max_cost_usd,
                    "reserved_tokens": self.reserved_tokens,
                    "reserved_cost_usd": self.reserved_cost_usd,
                    "consumed_tokens": self.total_tokens,
                    "remaining_tokens": (
                        max(0, self.max_tokens - self.total_tokens - self.reserved_tokens)
                        if self.max_tokens > 0
                        else None
                    ),
                    "exceeded": self.check_budget() is not None,
                    "reason": self.check_budget(),
                },
            }


def get_usage_history(
    run_id: Optional[str] = None,
    limit: int = 50,
) -> List[Dict[str, Any]]:
    """Query persisted DeepAgentUsageEvent records."""
    with db_module.SessionLocal() as db:
        q = db.query(DeepAgentUsageEvent)
        if run_id:
            q = q.filter(DeepAgentUsageEvent.run_id == run_id)
        rows = (
            q.order_by(DeepAgentUsageEvent.id.desc())
            .limit(max(1, min(int(limit), 500)))
            .all()
        )
        return [
            {
                "id": r.id,
                "event_id": r.event_id,
                "run_id": r.run_id,
                "task_id": r.task_id,
                "step_number": r.step_number,
                "agent_id": r.agent_id,
                "provider": r.provider,
                "model": r.model,
                "operation": r.operation,
                "operation_type": r.operation,
                "input_tokens": r.input_tokens,
                "output_tokens": r.output_tokens,
                "total_tokens": r.total_tokens,
                "usage_source": r.usage_source,
                "is_estimated": r.is_estimated,
                "actual_cost_usd": r.actual_cost_usd,
                "estimated_cost_usd": r.estimated_cost_usd,
                "local_estimated_cost_usd": r.local_estimated_cost_usd,
                "raw_usage": r.raw_usage_json,
                "latency_ms": r.latency_ms,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]


def get_usage_summary(run_id: Optional[str] = None) -> Dict[str, Any]:
    """Aggregate persisted DeepAgentUsageEvent records by provider/model, role, and actual vs estimated."""
    with db_module.SessionLocal() as db:
        q = db.query(DeepAgentUsageEvent)
        if run_id:
            q = q.filter(DeepAgentUsageEvent.run_id == run_id)
        rows = q.order_by(DeepAgentUsageEvent.id.asc()).all()

    total_in = 0
    total_out = 0
    total_tok = 0
    actual_api_cost = 0.0
    estimated_api_cost = 0.0
    local_cost = 0.0
    reported_calls = 0
    estimated_calls = 0
    reported_tokens = 0
    estimated_tokens = 0
    by_provider_model: Dict[str, Dict[str, Any]] = {}
    by_role: Dict[str, Dict[str, Any]] = {}

    for r in rows:
        in_t = r.input_tokens or 0
        out_t = r.output_tokens or 0
        tot_t = r.total_tokens or 0
        total_in += in_t
        total_out += out_t
        total_tok += tot_t

        is_local = (r.provider or "").lower() == "local"
        act_c = float(r.actual_cost_usd or 0.0)
        est_c = float(r.estimated_cost_usd or 0.0)
        loc_c = float(r.local_estimated_cost_usd or (est_c if is_local else 0.0))

        actual_api_cost = round(actual_api_cost + act_c, 8)
        if r.is_estimated and not is_local:
            estimated_api_cost = round(estimated_api_cost + est_c, 8)
        local_cost = round(local_cost + loc_c, 8)

        if r.is_estimated:
            estimated_calls += 1
            estimated_tokens += tot_t
        else:
            reported_calls += 1
            reported_tokens += tot_t

        pm_key = f"{r.provider}:{r.model}"
        pm_bucket = by_provider_model.setdefault(
            pm_key,
            {
                "provider": r.provider,
                "model": r.model,
                "llm_calls": 0,
                "input_tokens": 0,
                "output_tokens": 0,
                "total_tokens": 0,
                "actual_cost_usd": 0.0,
                "estimated_cost_usd": 0.0,
                "local_estimated_cost_usd": 0.0,
            },
        )
        pm_bucket["llm_calls"] += 1
        pm_bucket["input_tokens"] += in_t
        pm_bucket["output_tokens"] += out_t
        pm_bucket["total_tokens"] += tot_t
        pm_bucket["actual_cost_usd"] = round(pm_bucket["actual_cost_usd"] + act_c, 8)
        pm_bucket["estimated_cost_usd"] = round(pm_bucket["estimated_cost_usd"] + est_c, 8)
        pm_bucket["local_estimated_cost_usd"] = round(
            pm_bucket["local_estimated_cost_usd"] + loc_c, 8
        )

        role_key = _classify_role(r.agent_id, r.operation)
        role_bucket = by_role.setdefault(
            role_key,
            {
                "role": role_key,
                "llm_calls": 0,
                "input_tokens": 0,
                "output_tokens": 0,
                "total_tokens": 0,
                "actual_cost_usd": 0.0,
                "estimated_cost_usd": 0.0,
                "local_estimated_cost_usd": 0.0,
            },
        )
        role_bucket["llm_calls"] += 1
        role_bucket["input_tokens"] += in_t
        role_bucket["output_tokens"] += out_t
        role_bucket["total_tokens"] += tot_t
        role_bucket["actual_cost_usd"] = round(role_bucket["actual_cost_usd"] + act_c, 8)
        role_bucket["estimated_cost_usd"] = round(role_bucket["estimated_cost_usd"] + est_c, 8)
        role_bucket["local_estimated_cost_usd"] = round(
            role_bucket["local_estimated_cost_usd"] + loc_c, 8
        )

    return {
        "run_id": run_id,
        "count": len(rows),
        "total_input_tokens": total_in,
        "total_output_tokens": total_out,
        "total_tokens": total_tok,
        "actual_api_cost_usd": actual_api_cost,
        "estimated_api_cost_usd": estimated_api_cost,
        "local_inference_cost_usd": local_cost,
        "by_provider_model": by_provider_model,
        "by_role": by_role,
        "actual_vs_estimated": {
            "provider_reported_calls": reported_calls,
            "estimated_calls": estimated_calls,
            "provider_reported_tokens": reported_tokens,
            "estimated_tokens": estimated_tokens,
        },
    }
