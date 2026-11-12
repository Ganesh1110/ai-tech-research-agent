"""Deterministic validators for criteria extraction, artifacts, evidence, and scoring."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from app.agent.deep_evaluator.schemas import EvaluationScores
from app.agent.orchestration.validation import EvidenceValidator
from app.agent.schemas import SourceRecord

_CITATION_RE = re.compile(r"\[(\d+)\]")
_FILENAME_RE = re.compile(r"\b([a-zA-Z0-9_\-]+\.(?:md|json|txt|py|csv|yaml|yml))\b")


class CriteriaExtractor:
    """Converts the original user objective into measurable acceptance criteria."""

    @staticmethod
    def extract(objective: str) -> List[str]:
        low = (objective or "").lower()
        criteria: List[str] = ["non_empty_answer"]

        if any(k in low for k in ("report", "file", "write", "save", "document", "markdown")) or _FILENAME_RE.search(objective or ""):
            criteria.append("deliverable_artifact_present")
        if any(k in low for k in ("compare", "comparison", "versus", "vs", "table")):
            criteria.append("structured_comparison")
        if any(k in low for k in ("cite", "citation", "sources", "research", "evidence", "paper", "arxiv")):
            criteria.append("evidence_grounded")

        for match in _FILENAME_RE.findall(objective or ""):
            criteria.append(f"artifact_named:{match}")

        return list(dict.fromkeys(criteria))


class ArtifactValidator:
    """Read-only validator checking artifact existence, non-emptiness, and format."""

    @staticmethod
    def validate(
        workspace_root: Optional[Path | str],
        artifacts: List[str],
        criteria: List[str],
    ) -> Tuple[float, List[str]]:
        issues: List[str] = []
        root = Path(workspace_root).resolve() if workspace_root else None

        required_names = [
            c.split(":", 1)[1] for c in criteria if c.startswith("artifact_named:")
        ]
        for req in required_names:
            if not any(Path(a).name == req or a == req for a in artifacts):
                if root is None or not (root / req).is_file():
                    issues.append(f"Requested deliverable '{req}' was not created")

        if "deliverable_artifact_present" in criteria and not artifacts and not required_names:
            issues.append("Objective requested a file/report artifact, but none was written")

        if not artifacts and not issues:
            return 1.0, []

        valid_count = 0
        total_checked = len(artifacts)
        for rel in artifacts:
            if root is None:
                valid_count += 1
                continue
            fpath = (root / rel).resolve()
            if not fpath.is_relative_to(root) or not fpath.is_file():
                issues.append(f"Artifact '{rel}' missing on disk")
                continue
            try:
                text = fpath.read_text(encoding="utf-8")
            except Exception as exc:
                issues.append(f"Artifact '{rel}' unreadable: {exc}")
                continue
            if not text.strip():
                issues.append(f"Artifact '{rel}' is empty")
                continue
            if fpath.suffix.lower() == ".json":
                try:
                    json.loads(text)
                except json.JSONDecodeError as exc:
                    issues.append(f"Artifact '{rel}' has invalid JSON: {exc}")
                    continue
            valid_count += 1

        if issues and total_checked == 0:
            return 0.3, issues
        score = (valid_count / max(1, total_checked)) if total_checked > 0 else 1.0
        if issues and score == 1.0:
            score = 0.5
        return round(score, 3), issues


class CitationEvidenceValidator:
    """Validates factual grounding, source quality, and inline citation integrity."""

    @staticmethod
    def validate(
        final_answer: str,
        sources: List[Dict[str, Any]],
        criteria: List[str],
    ) -> Tuple[float, List[str]]:
        issues: List[str] = []
        cited_nums = [int(n) for n in _CITATION_RE.findall(final_answer or "")]

        if "evidence_grounded" in criteria and not sources and not cited_nums:
            issues.append("Objective requires research/evidence, but no sources were collected")

        # Check out-of-range / fabricated inline citations
        if cited_nums:
            max_idx = len(sources)
            bad = sorted({n for n in cited_nums if n < 1 or n > max_idx})
            if bad:
                issues.append(
                    f"Inline citation(s) {bad} do not match collected sources (1..{max_idx})"
                )

        if sources:
            records = []
            for idx, s in enumerate(sources, start=1):
                url = str(s.get("url") or "").strip()
                title = str(s.get("title") or url or f"Source {idx}").strip()
                if url:
                    records.append(SourceRecord(id=idx, title=title, url=url))
            if records:
                report = EvidenceValidator().validate_sources(records)
                for iss in report.issues:
                    if iss.severity == "error":
                        issues.append(f"Source validation error: {iss.message}")

        score = 1.0 if not issues else max(0.25, 1.0 - 0.35 * len(issues))
        return round(score, 3), issues


class QualityScorer:
    """Computes correctness, completeness, evidence, artifact, and overall scores."""

    @staticmethod
    def score(
        objective: str,
        final_answer: str,
        todos: List[Any],
        criteria: List[str],
        artifact_score: float,
        evidence_score: float,
        llm_judge_fn=None,
    ) -> Tuple[EvaluationScores, List[str]]:
        issues: List[str] = []
        answer = (final_answer or "").strip()

        # Completeness: non-empty answer + completed todos + structured comparison if requested
        completeness = 1.0
        if not answer:
            completeness = 0.0
            issues.append("Final answer is empty")
        else:
            if todos:
                done = sum(
                    1
                    for t in todos
                    if (t.status.value if hasattr(t.status, "value") else t.get("status"))
                    in ("completed", "cancelled")
                )
                ratio = done / len(todos)
                if ratio < 1.0:
                    completeness = min(completeness, round(ratio, 3))
                    issues.append(f"Only {done}/{len(todos)} todos completed")
            if "structured_comparison" in criteria and "|" not in answer and "-" not in answer:
                completeness = min(completeness, 0.75)
                issues.append("Comparison requested, but answer lacks structured comparison formatting")

        correctness = round((completeness + evidence_score) / 2.0, 3)

        if llm_judge_fn is not None and answer:
            try:
                judge = llm_judge_fn(objective, answer)
                if isinstance(judge, dict) and "correctness" in judge:
                    correctness = round(
                        min(1.0, max(0.0, float(judge["correctness"]))), 3
                    )
                    if judge.get("issue"):
                        issues.append(str(judge["issue"]))
            except Exception:
                pass

        overall = round(
            0.30 * correctness
            + 0.30 * completeness
            + 0.20 * evidence_score
            + 0.20 * artifact_score,
            3,
        )
        return (
            EvaluationScores(
                correctness=correctness,
                completeness=completeness,
                evidence=evidence_score,
                artifact_quality=artifact_score,
                overall=overall,
            ),
            issues,
        )
