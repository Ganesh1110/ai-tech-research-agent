"""Circuit Breaker & Daily Backoff Engine for autonomous collectors and problem radar.

Rule:
- If a source yields 0 new items/problems across 3 consecutive runs (or fails 3 times),
  it trips the circuit breaker and enters a daily cooldown (paused until the next calendar day / 00:00 UTC).
- If a run finds >=1 new item/problem, the strike counter resets immediately back to 0.
- When the next calendar day arrives, the breaker auto-resets and collection resumes.
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import app.database.db as db_module
from app.database.models import SourceCircuitBreaker

logger = logging.getLogger(__name__)


class CircuitBreakerService:

    """Manages zero-yield circuit breaking and daily backoff across collectors."""

    def can_execute(self, source_key: str, now: Optional[datetime] = None) -> bool:
        """Check if a source is permitted to execute, auto-clearing expired cooldowns."""
        current_time = now or datetime.now(timezone.utc)
        try:
            with db_module.SessionLocal() as db:
                breaker = (
                    db.query(SourceCircuitBreaker)
                    .filter(SourceCircuitBreaker.source_key == source_key)
                    .first()
                )
                if not breaker:
                    return True

                if breaker.is_paused and breaker.paused_until:
                    paused_until = breaker.paused_until
                    if paused_until.tzinfo is None:
                        paused_until = paused_until.replace(tzinfo=timezone.utc)

                    if current_time < paused_until:
                        logger.info(
                            f"[CIRCUIT BREAKER] Source '{source_key}' paused for today until "
                            f"{paused_until.isoformat()} (strikes: {breaker.consecutive_zero_count}/3). Skipping."
                        )
                        return False
                    else:
                        # Cooldown expired! Reset for the new day
                        logger.info(
                            f"[CIRCUIT BREAKER] Daily cooldown expired for '{source_key}'. "
                            f"Resuming collection for new day."
                        )
                        breaker.is_paused = False
                        breaker.paused_until = None
                        breaker.consecutive_zero_count = 0
                        breaker.pause_reason = ""
                        breaker.total_runs_today = 0
                        breaker.total_yield_today = 0
                        db.commit()
                        return True

                return True
        except Exception as exc:
            logger.error(f"[CIRCUIT BREAKER ERROR] can_execute failed for {source_key}: {exc}")
            return True

    def record_result(
        self,
        source_key: str,
        new_items: int,
        max_strikes: int = 3,
        now: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        """Record the outcome of a collection run.

        If new_items > 0: Resets strike counter to 0.
        If new_items == 0: Increments strikes. Trips breaker for today on 3 strikes.
        """
        current_time = now or datetime.now(timezone.utc)
        try:
            with db_module.SessionLocal() as db:
                breaker = (
                    db.query(SourceCircuitBreaker)
                    .filter(SourceCircuitBreaker.source_key == source_key)
                    .first()
                )
                if not breaker:
                    breaker = SourceCircuitBreaker(source_key=source_key)
                    db.add(breaker)

                breaker.last_run_at = current_time
                breaker.last_yield_count = new_items
                breaker.total_runs_today = (breaker.total_runs_today or 0) + 1
                breaker.total_yield_today = (breaker.total_yield_today or 0) + new_items

                if new_items > 0:
                    breaker.consecutive_zero_count = 0
                    breaker.is_paused = False
                    breaker.paused_until = None
                    breaker.pause_reason = ""
                    logger.info(
                        f"[CIRCUIT BREAKER] Source '{source_key}' produced {new_items} new item(s). "
                        f"Strikes reset to 0."
                    )
                else:
                    breaker.consecutive_zero_count = (breaker.consecutive_zero_count or 0) + 1
                    logger.warning(
                        f"[CIRCUIT BREAKER] Source '{source_key}' yielded 0 new items. "
                        f"Strike {breaker.consecutive_zero_count}/{max_strikes}."
                    )
                    if breaker.consecutive_zero_count >= max_strikes:
                        if source_key.startswith("discovery:"):
                            # For continuous 5-minute autonomous discovery, use a short 10-minute backoff
                            cooldown_until = current_time + timedelta(minutes=10)
                            pause_reason = (
                                f"0 new items across {breaker.consecutive_zero_count} attempts. "
                                f"Backing off for 10 minutes until {cooldown_until.isoformat()}."
                            )
                        else:
                            # Trip breaker until tomorrow 00:00:00 UTC
                            cooldown_until = (current_time + timedelta(days=1)).replace(
                                hour=0, minute=0, second=0, microsecond=0
                            )
                            pause_reason = (
                                f"0 new items across {breaker.consecutive_zero_count} consecutive attempts. "
                                f"Paused for today until {cooldown_until.isoformat()}."
                            )
                        breaker.is_paused = True
                        breaker.paused_until = cooldown_until
                        breaker.pause_reason = pause_reason
                        logger.warning(
                            f"[CIRCUIT BREAKER TRIPPED] Source '{source_key}' paused "
                            f"until {cooldown_until.isoformat()}."
                        )

                db.commit()
                db.refresh(breaker)
                return {
                    "source_key": breaker.source_key,
                    "consecutive_zero_count": breaker.consecutive_zero_count,
                    "is_paused": breaker.is_paused,
                    "paused_until": (
                        breaker.paused_until.isoformat() if breaker.paused_until else None
                    ),
                    "pause_reason": breaker.pause_reason,
                    "last_yield_count": breaker.last_yield_count,
                    "last_run_at": (
                        breaker.last_run_at.isoformat() if breaker.last_run_at else None
                    ),
                }
        except Exception as exc:
            logger.error(f"[CIRCUIT BREAKER ERROR] record_result failed for {source_key}: {exc}")
            return {
                "source_key": source_key,
                "error": str(exc),
            }

    def record_failure(
        self,
        source_key: str,
        error_message: str,
        max_strikes: int = 3,
        now: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        """Record an execution exception as a zero-yield strike."""
        logger.warning(f"[CIRCUIT BREAKER] Failure recorded for '{source_key}': {error_message}")
        res = self.record_result(source_key=source_key, new_items=0, max_strikes=max_strikes, now=now)
        try:
            with db_module.SessionLocal() as db:
                breaker = (
                    db.query(SourceCircuitBreaker)
                    .filter(SourceCircuitBreaker.source_key == source_key)
                    .first()
                )
                if breaker and breaker.is_paused:
                    breaker.pause_reason = f"Consecutive errors ({error_message[:80]}). Paused for today."
                    db.commit()
        except Exception:
            pass
        return res

    def get_status(self, source_key: Optional[str] = None) -> List[Dict[str, Any]]:
        """Retrieve current circuit breaker telemetry for all or a specific source."""
        try:
            with db_module.SessionLocal() as db:
                query = db.query(SourceCircuitBreaker)
                if source_key:
                    query = query.filter(SourceCircuitBreaker.source_key == source_key)
                breakers = query.order_by(SourceCircuitBreaker.source_key.asc()).all()
                return [
                    {
                        "source_key": b.source_key,
                        "consecutive_zero_count": b.consecutive_zero_count,
                        "is_paused": b.is_paused,
                        "paused_until": b.paused_until.isoformat() if b.paused_until else None,
                        "pause_reason": b.pause_reason,
                        "last_yield_count": b.last_yield_count,
                        "total_runs_today": b.total_runs_today,
                        "total_yield_today": b.total_yield_today,
                        "last_run_at": b.last_run_at.isoformat() if b.last_run_at else None,
                    }
                    for b in breakers
                ]
        except Exception as exc:
            logger.error(f"[CIRCUIT BREAKER ERROR] get_status failed: {exc}")
            return []

    def reset(self, source_key: Optional[str] = None) -> bool:
        """Manually reset strikes and unpause a specific source or all sources."""
        try:
            with db_module.SessionLocal() as db:
                query = db.query(SourceCircuitBreaker)
                if source_key:
                    query = query.filter(SourceCircuitBreaker.source_key == source_key)
                breakers = query.all()
                for b in breakers:
                    b.consecutive_zero_count = 0
                    b.is_paused = False
                    b.paused_until = None
                    b.pause_reason = ""
                    b.total_runs_today = 0
                    b.total_yield_today = 0
                db.commit()
                return True
        except Exception as exc:
            logger.error(f"[CIRCUIT BREAKER ERROR] reset failed: {exc}")
            return False


CIRCUIT_BREAKER = CircuitBreakerService()
