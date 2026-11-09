"""Feedback aggregation and conservative, bounded scoring-weight adaptation."""

from __future__ import annotations

from typing import Any, Dict, Iterable, Mapping, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.db import SessionLocal
from app.database.models import DiscoveredItem, DiscoveryScore, StartupOpportunity


DISCOVERY_BASE_WEIGHTS = {
    "relevance": 30.0,
    "novelty": 20.0,
    "technical_usefulness": 20.0,
    "maturity": 15.0,
    "application_value": 15.0,
}

OPPORTUNITY_BASE_WEIGHTS = {
    "market_opportunity": 35.0,
    "technical_feasibility": 30.0,
    "differentiation": 20.0,
    "cost_feasibility": 15.0,
}


def _adaptive_weights(
    records: Iterable[tuple[Optional[int], Mapping[str, Any]]],
    base: Mapping[str, float],
) -> Dict[str, float]:
    votes = [(vote, values) for vote, values in records if vote in (-1, 1)]
    positive = [values for vote, values in votes if vote == 1]
    negative = [values for vote, values in votes if vote == -1]
    adjusted = dict(base)

    # Avoid tuning on sparse or one-sided feedback. Confidence ramps up over
    # the first 20 labeled items; each factor's influence stays bounded.
    if len(votes) >= 5 and positive and negative:
        confidence = min(1.0, len(votes) / 20.0)
        for factor, default_weight in base.items():
            positive_mean = sum(float(row.get(factor, 0) or 0) for row in positive) / len(positive)
            negative_mean = sum(float(row.get(factor, 0) or 0) for row in negative) / len(negative)
            signal = max(-1.0, min(1.0, (positive_mean - negative_mean) / 100.0))
            adjusted[factor] = default_weight * (1.0 + 0.75 * confidence * signal)

    total = sum(adjusted.values()) or 1.0
    return {factor: round(weight / total * 100.0, 2) for factor, weight in adjusted.items()}


def _with_session(db: Optional[Session], callback):
    if db is not None:
        return callback(db)
    with SessionLocal() as session:
        return callback(session)


def discovery_weights(db: Optional[Session] = None) -> Dict[str, float]:
    def load(session: Session):
        rows = session.execute(
            select(
                DiscoveredItem.id.label("discovered_item_id"),
                DiscoveredItem.feedback_vote,
                DiscoveryScore.relevance_score,
                DiscoveryScore.novelty_score,
                DiscoveryScore.technical_usefulness_score,
                DiscoveryScore.maturity_score,
                DiscoveryScore.application_value_score,
            )
            .join(DiscoveryScore, DiscoveryScore.discovered_item_id == DiscoveredItem.id)
            .where(DiscoveredItem.feedback_vote.is_not(None))
            .order_by(DiscoveryScore.scored_at.desc(), DiscoveryScore.id.desc())
        ).all()
        latest_by_item = {}
        for row in rows:
            latest_by_item.setdefault(row.discovered_item_id, row)
        records = [
            (
                row.feedback_vote,
                {
                    "relevance": row.relevance_score,
                    "novelty": row.novelty_score,
                    "technical_usefulness": row.technical_usefulness_score,
                    "maturity": row.maturity_score,
                    "application_value": row.application_value_score,
                },
            )
            for row in latest_by_item.values()
        ]
        return _adaptive_weights(records, DISCOVERY_BASE_WEIGHTS)

    return _with_session(db, load)


def opportunity_weights(db: Optional[Session] = None) -> Dict[str, float]:
    def load(session: Session):
        rows = session.execute(
            select(
                StartupOpportunity.feedback_vote,
                StartupOpportunity.market_opportunity,
                StartupOpportunity.technical_feasibility,
                StartupOpportunity.differentiation,
                StartupOpportunity.cost_feasibility,
            ).where(StartupOpportunity.feedback_vote.is_not(None))
        ).all()
        records = [
            (
                row.feedback_vote,
                {
                    "market_opportunity": row.market_opportunity,
                    "technical_feasibility": row.technical_feasibility,
                    "differentiation": row.differentiation,
                    "cost_feasibility": row.cost_feasibility,
                },
            )
            for row in rows
        ]
        return _adaptive_weights(records, OPPORTUNITY_BASE_WEIGHTS)

    return _with_session(db, load)


def recalculate_discovery_scores(db: Session, weights: Mapping[str, float]) -> None:
    score_rows = db.scalars(
        select(DiscoveryScore).order_by(DiscoveryScore.scored_at.desc(), DiscoveryScore.id.desc())
    ).all()
    latest_scores = {}
    for score in score_rows:
        latest_scores.setdefault(score.discovered_item_id, score)

    for item in db.scalars(select(DiscoveredItem)).all():
        score = latest_scores.get(item.id)
        if score is None:
            continue
        item.overall_score = round(
            sum(
                getattr(score, f"{factor}_score") * weight
                for factor, weight in weights.items()
            ) / 100.0,
            2,
        )
        score.overall_score = item.overall_score
        if item.overall_score >= 85:
            item.recommendation_level = "high_priority"
        elif item.overall_score >= 70:
            item.recommendation_level = "worth_investigating"
        elif item.overall_score >= 50:
            item.recommendation_level = "keep_in_kb"
        else:
            item.recommendation_level = "low_priority"


def recalculate_opportunity_scores(
    db: Session, weights: Mapping[str, float]
) -> None:
    for opportunity in db.scalars(select(StartupOpportunity)).all():
        opportunity.overall_score = round(
            sum(
                getattr(opportunity, factor) * weight
                for factor, weight in weights.items()
            ) / 100.0
        )


def feedback_counts(db: Session, model) -> Dict[str, int]:
    rows = db.execute(
        select(model.feedback_vote).where(model.feedback_vote.is_not(None))
    ).all()
    return {
        "total": len(rows),
        "positive": sum(1 for (vote,) in rows if vote == 1),
        "negative": sum(1 for (vote,) in rows if vote == -1),
    }


__all__ = [
    "discovery_weights",
    "opportunity_weights",
    "recalculate_discovery_scores",
    "recalculate_opportunity_scores",
    "feedback_counts",
]
