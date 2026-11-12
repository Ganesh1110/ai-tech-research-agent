"""Persistent evaluation history for DeepAgentEvaluation records."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

import app.database.db as db_module
from app.agent.deep_evaluator.schemas import EvaluationReport
from app.database.models import DeepAgentEvaluation


class EvaluationHistory:
    """Persists and queries independent evaluation reports."""

    @staticmethod
    def save(report: EvaluationReport) -> bool:
        try:
            with db_module.SessionLocal() as db:
                row = DeepAgentEvaluation(
                    evaluation_id=report.evaluation_id,
                    run_id=report.run_id,
                    objective=report.objective,
                    decision=report.decision.value,
                    passed=report.passed,
                    overall_score=report.overall_score,
                    scores_json=report.scores.model_dump(),
                    criteria_json=list(report.criteria),
                    issues_json=list(report.issues),
                    feedback=report.feedback,
                    revision_round=report.revision_round,
                )
                db.add(row)
                db.commit()
            return True
        except Exception:
            return False

    @staticmethod
    def list_evaluations(
        run_id: Optional[str] = None,
        limit: int = 50,
    ) -> List[Dict[str, Any]]:
        with db_module.SessionLocal() as db:
            q = db.query(DeepAgentEvaluation)
            if run_id:
                q = q.filter(DeepAgentEvaluation.run_id == run_id)
            rows = (
                q.order_by(DeepAgentEvaluation.created_at.desc())
                .limit(max(1, min(int(limit), 200)))
                .all()
            )
            return [
                {
                    "evaluation_id": r.evaluation_id,
                    "run_id": r.run_id,
                    "objective": r.objective,
                    "decision": r.decision,
                    "passed": r.passed,
                    "overall_score": r.overall_score,
                    "scores": dict(r.scores_json or {}),
                    "criteria": list(r.criteria_json or []),
                    "issues": list(r.issues_json or []),
                    "feedback": r.feedback,
                    "revision_round": r.revision_round,
                    "created_at": r.created_at.isoformat() if r.created_at else None,
                }
                for r in rows
            ]
