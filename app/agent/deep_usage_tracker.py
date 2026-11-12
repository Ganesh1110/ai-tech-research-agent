"""Centralized Token, Latency & Cost Tracking for Deep Agent runs."""

from __future__ import annotations

import threading
from dataclasses import dataclass
from typing import Any, Dict, List, Optional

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
    "default": ModelPricing(input_per_1m=0.15, output_per_1m=0.45),
}


def resolve_pricing(
    model: str,
    pricing_table: Optional[Dict[str, ModelPricing]] = None,
) -> ModelPricing:
    table = pricing_table or DEFAULT_MODEL_PRICING
    if model in table:
        return table[model]
    lower = (model or "").lower()
    for key, price in table.items():
        if key != "default" and key.lower() in lower:
            return price
    return table.get("default", ModelPricing(0.15, 0.45))


def normalize_token_usage(
    response_data: Optional[Dict[str, Any]],
    prompt_text: str = "",
    reply_text: str = "",
) -> Dict[str, Any]:
    """Extract provider-reported token counts, or estimate clearly when absent."""
    if isinstance(response_data, dict):
        # OpenAI /v1/chat/completions format
        usage = response_data.get("usage")
        if isinstance(usage, dict) and (
            usage.get("prompt_tokens") is not None
            or usage.get("completion_tokens") is not None
        ):
            in_tok = int(usage.get("prompt_tokens") or 0)
            out_tok = int(usage.get("completion_tokens") or 0)
            tot_tok = int(usage.get("total_tokens") or (in_tok + out_tok))
            return {
                "input_tokens": in_tok,
                "output_tokens": out_tok,
                "total_tokens": tot_tok,
                "usage_source": "provider",
                "is_estimated": False,
            }

        # Native Ollama /api/chat format
        if (
            response_data.get("prompt_eval_count") is not None
            or response_data.get("eval_count") is not None
        ):
            in_tok = int(response_data.get("prompt_eval_count") or 0)
            out_tok = int(response_data.get("eval_count") or 0)
            return {
                "input_tokens": in_tok,
                "output_tokens": out_tok,
                "total_tokens": in_tok + out_tok,
                "usage_source": "provider",
                "is_estimated": False,
            }

    # Fallback heuristic (~4 chars/token), explicitly labeled as estimated
    in_est = max(1, len(prompt_text) // 4) if prompt_text else 0
    out_est = max(1, len(reply_text) // 4) if reply_text else 0
    return {
        "input_tokens": in_est,
        "output_tokens": out_est,
        "total_tokens": in_est + out_est,
        "usage_source": "estimated",
        "is_estimated": True,
    }


class DeepUsageTracker:
    """Thread-safe per-run & per-agent token, latency, cost, and budget tracker."""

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
        self.input_tokens = 0
        self.output_tokens = 0
        self.total_tokens = 0
        self.actual_cost_usd = 0.0
        self.estimated_cost_usd = 0.0
        self.total_latency_ms = 0.0
        self.llm_calls = 0
        self.has_estimated_tokens = False
        self.reserved_tokens = 0
        self.reserved_cost_usd = 0.0
        self.by_agent: Dict[str, Dict[str, Any]] = {}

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
            if self.max_tokens > 0 and (self.total_tokens + self.reserved_tokens + estimated_tokens) > self.max_tokens:
                return (
                    f"Token budget reservation rejected ({self.total_tokens + self.reserved_tokens + estimated_tokens}/{self.max_tokens})"
                )
            self.reserved_tokens += max(0, int(estimated_tokens))
            self.reserved_cost_usd += max(0.0, float(estimated_cost_usd))
            return None

    def release_reservation(
        self,
        estimated_tokens: int = 0,
        estimated_cost_usd: float = 0.0,
    ) -> None:
        with self._lock:
            self.reserved_tokens = max(0, self.reserved_tokens - max(0, int(estimated_tokens)))
            self.reserved_cost_usd = max(0.0, round(self.reserved_cost_usd - max(0.0, float(estimated_cost_usd)), 8))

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
    ) -> Dict[str, Any]:
        norm = normalize_token_usage(response_data, prompt_text, reply_text)
        pricing = resolve_pricing(model, self.pricing_table)

        in_cost = (norm["input_tokens"] / 1_000_000.0) * pricing.input_per_1m
        out_cost = (norm["output_tokens"] / 1_000_000.0) * pricing.output_per_1m
        est_cost = round(in_cost + out_cost, 8)
        # Local inference has zero direct API charges, while still tracking estimated compute cost
        actual_cost = 0.0 if (provider or "").lower() == "local" else est_cost

        with self._lock:
            self.input_tokens += norm["input_tokens"]
            self.output_tokens += norm["output_tokens"]
            self.total_tokens += norm["total_tokens"]
            self.actual_cost_usd = round(self.actual_cost_usd + actual_cost, 8)
            self.estimated_cost_usd = round(self.estimated_cost_usd + est_cost, 8)
            self.total_latency_ms = round(self.total_latency_ms + float(latency_ms), 2)
            self.llm_calls += 1
            if norm["is_estimated"]:
                self.has_estimated_tokens = True

            bucket = self.by_agent.setdefault(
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
                    "latency_ms": 0.0,
                },
            )
            bucket["llm_calls"] += 1
            bucket["input_tokens"] += norm["input_tokens"]
            bucket["output_tokens"] += norm["output_tokens"]
            bucket["total_tokens"] += norm["total_tokens"]
            bucket["actual_cost_usd"] = round(bucket["actual_cost_usd"] + actual_cost, 8)
            bucket["estimated_cost_usd"] = round(bucket["estimated_cost_usd"] + est_cost, 8)
            bucket["latency_ms"] = round(bucket["latency_ms"] + float(latency_ms), 2)

        if self.persist_events:
            try:
                with db_module.SessionLocal() as db:
                    db.add(
                        DeepAgentUsageEvent(
                            run_id=self.run_id,
                            step_number=step_number,
                            agent_id=agent_id,
                            provider=provider,
                            model=model,
                            operation=operation,
                            input_tokens=norm["input_tokens"],
                            output_tokens=norm["output_tokens"],
                            total_tokens=norm["total_tokens"],
                            usage_source=norm["usage_source"],
                            is_estimated=norm["is_estimated"],
                            actual_cost_usd=actual_cost,
                            estimated_cost_usd=est_cost,
                            latency_ms=round(float(latency_ms), 2),
                        )
                    )
                    db.commit()
            except Exception:
                pass

        return {
            **norm,
            "actual_cost_usd": actual_cost,
            "estimated_cost_usd": est_cost,
            "latency_ms": round(float(latency_ms), 2),
        }

    def summary(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "run_id": self.run_id,
                "llm_calls": self.llm_calls,
                "input_tokens": self.input_tokens,
                "output_tokens": self.output_tokens,
                "total_tokens": self.total_tokens,
                "has_estimated_tokens": self.has_estimated_tokens,
                "actual_cost_usd": self.actual_cost_usd,
                "estimated_cost_usd": self.estimated_cost_usd,
                "total_latency_ms": self.total_latency_ms,
                "by_agent": dict(self.by_agent),
                "budget": {
                    "max_tokens": self.max_tokens,
                    "max_cost_usd": self.max_cost_usd,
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
                "run_id": r.run_id,
                "step_number": r.step_number,
                "agent_id": r.agent_id,
                "provider": r.provider,
                "model": r.model,
                "operation": r.operation,
                "input_tokens": r.input_tokens,
                "output_tokens": r.output_tokens,
                "total_tokens": r.total_tokens,
                "usage_source": r.usage_source,
                "is_estimated": r.is_estimated,
                "actual_cost_usd": r.actual_cost_usd,
                "estimated_cost_usd": r.estimated_cost_usd,
                "latency_ms": r.latency_ms,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
