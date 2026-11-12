"""Independent Evaluator subsystem — assesses work against the original objective."""

from __future__ import annotations

import time
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.agent.deep_evaluator.history import EvaluationHistory
from app.agent.deep_evaluator.schemas import (
    EvaluationDecision,
    EvaluationPolicy,
    EvaluationReport,
)
from app.agent.deep_evaluator.validators import (
    ArtifactValidator,
    CitationEvidenceValidator,
    CriteriaExtractor,
    QualityScorer,
)


class IndependentEvaluator:
    """Read-only, independent evaluator that scores deliverables and enforces EvaluationPolicy."""

    def __init__(
        self,
        policy: Optional[EvaluationPolicy] = None,
        llm_judge_fn=None,
        persist: bool = True,
    ):
        self.policy = policy or EvaluationPolicy()
        self.llm_judge_fn = llm_judge_fn
        self.persist = persist

    def evaluate(
        self,
        run_id: str,
        objective: str,
        final_answer: str,
        todos: Optional[List[Any]] = None,
        sources: Optional[List[Dict[str, Any]]] = None,
        workspace_artifacts: Optional[List[str]] = None,
        workspace_root: Optional[Path | str] = None,
        revision_round: int = 0,
        usage_tracker: Optional[Any] = None,
        provider: str = "local",
        model: str = "",
    ) -> EvaluationReport:
        criteria = CriteriaExtractor.extract(objective)
        artifacts = list(workspace_artifacts or [])
        src_list = list(sources or [])
        todo_list = list(todos or [])

        artifact_score, artifact_issues = ArtifactValidator.validate(
            workspace_root=workspace_root,
            artifacts=artifacts,
            criteria=criteria,
        )
        evidence_score, evidence_issues = CitationEvidenceValidator.validate(
            final_answer=final_answer,
            sources=src_list,
            criteria=criteria,
        )

        judge_fn = self.llm_judge_fn
        if judge_fn is not None and usage_tracker is not None:
            orig_judge = judge_fn

            def _tracked_judge(obj: str, ans: str) -> Any:
                t0 = time.monotonic()
                res = orig_judge(obj, ans)
                latency_ms = (time.monotonic() - t0) * 1000.0
                resp_data = None
                if isinstance(res, dict):
                    if isinstance(res.get("response_data"), dict):
                        resp_data = res["response_data"]
                    elif isinstance(res.get("usage"), dict):
                        resp_data = {"usage": res["usage"]}
                    elif "prompt_eval_count" in res or "eval_count" in res:
                        resp_data = res
                usage_tracker.record_llm_call(
                    step_number=revision_round,
                    agent_id="evaluator",
                    provider=provider,
                    model=model,
                    operation="evaluator_judge",
                    latency_ms=latency_ms,
                    response_data=resp_data,
                    prompt_text=f"{obj}\n{ans}",
                    reply_text=str(res) if res is not None else "",
                )
                return res

            judge_fn = _tracked_judge

        scores, quality_issues = QualityScorer.score(
            objective=objective,
            final_answer=final_answer,
            todos=todo_list,
            criteria=criteria,
            artifact_score=artifact_score,
            evidence_score=evidence_score,
            llm_judge_fn=judge_fn,
        )

        all_issues = artifact_issues + evidence_issues + quality_issues
        passed = (
            scores.overall >= self.policy.min_pass_score
            and not artifact_issues
            and not evidence_issues
        )

        if passed:
            decision = EvaluationDecision.PASS
            feedback = "Evaluation passed all acceptance criteria."
        elif revision_round >= self.policy.max_revisions:
            decision = EvaluationDecision.ESCALATE
            feedback = (
                f"Evaluation failed after {revision_round} revision(s) "
                f"(score={scores.overall:.2f}): " + "; ".join(all_issues)
            )
        else:
            decision = EvaluationDecision.REVISE
            feedback = (
                f"Evaluation requires revision (score={scores.overall:.2f}): "
                + "; ".join(all_issues)
            )

        report = EvaluationReport(
            evaluation_id=f"eval-{uuid.uuid4().hex[:10]}",
            run_id=run_id,
            objective=objective,
            decision=decision,
            passed=passed,
            overall_score=scores.overall,
            scores=scores,
            criteria=criteria,
            issues=all_issues,
            feedback=feedback,
            revision_round=revision_round,
        )
        if self.persist:
            EvaluationHistory.save(report)
        return report
