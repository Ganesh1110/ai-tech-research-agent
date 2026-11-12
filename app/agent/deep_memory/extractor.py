"""Extract episodic, evidence-backed semantic, and procedural memories from a DeepAgentResult."""

from __future__ import annotations

import uuid
from typing import List

from app.agent.deep_memory.schemas import (
    MemoryRecord,
    MemoryTrustLevel,
    MemoryType,
)
from app.agent.deep_state import DeepAgentResult
from app.agent.schemas import AgentStatus


class MemoryExtractor:
    """Extracts structured memories with provenance and strict trust-level separation."""

    @staticmethod
    def extract_from_run(
        result: DeepAgentResult,
        project_id: str = "default",
    ) -> List[MemoryRecord]:
        memories: List[MemoryRecord] = []
        verified = bool(
            ((result.metrics or {}).get("completion_verification") or {}).get("verified")
        )

        # 1. Episodic memory: what happened in this run
        completed_todos = [t.title for t in result.todos if t.status.value == "completed"]
        episodic_content = (
            f"Objective: {result.objective}\n"
            f"Status: {result.status.value} ({result.total_steps} steps)\n"
            f"Completed tasks: {', '.join(completed_todos) if completed_todos else 'none'}\n"
            f"Artifacts: {', '.join(result.workspace_artifacts) if result.workspace_artifacts else 'none'}"
        )
        memories.append(
            MemoryRecord(
                memory_id=f"mem-{uuid.uuid4().hex[:10]}",
                project_id=project_id,
                memory_type=MemoryType.EPISODIC,
                title=f"Run {result.run_id}: {result.objective[:80]}",
                content=episodic_content,
                trust_level=(
                    MemoryTrustLevel.VERIFIED_EVIDENCE
                    if (result.status == AgentStatus.COMPLETED and verified)
                    else MemoryTrustLevel.AGENT_ASSUMPTION
                ),
                confidence=0.85 if result.status == AgentStatus.COMPLETED else 0.45,
                source_run_id=result.run_id,
                source_agent_id="coordinator",
                tags=["run_outcome", result.status.value],
            )
        )

        # 2. Semantic memory: ONLY evidence-backed sources (never unverified LLM assumptions)
        for src in result.sources or []:
            url = str(src.get("url") or "").strip()
            title = str(src.get("title") or "").strip()
            snippet = str(src.get("snippet") or "").strip()
            if not url or not title:
                continue
            memories.append(
                MemoryRecord(
                    memory_id=f"mem-{uuid.uuid4().hex[:10]}",
                    project_id=project_id,
                    memory_type=MemoryType.SEMANTIC,
                    title=title[:400],
                    content=snippet or f"Verified source for '{result.objective}': {url}",
                    trust_level=MemoryTrustLevel.VERIFIED_EVIDENCE,
                    confidence=min(
                        0.95,
                        max(0.5, float(src.get("relevance_score") or 75) / 100.0),
                    ),
                    source_run_id=result.run_id,
                    source_agent_id=str(src.get("specialist") or "coordinator"),
                    evidence_urls=[url],
                    tags=["verified_source"],
                )
            )

        # 3. Procedural memory: successful multi-step tool workflow
        if result.status == AgentStatus.COMPLETED and result.steps:
            tool_seq = [
                tc.tool
                for step in result.steps
                for tc in step.tool_calls
            ]
            if tool_seq:
                strategy = result.plan.strategy if result.plan else ""
                memories.append(
                    MemoryRecord(
                        memory_id=f"mem-{uuid.uuid4().hex[:10]}",
                        project_id=project_id,
                        memory_type=MemoryType.PROCEDURAL,
                        title=f"Workflow for: {result.objective[:80]}",
                        content=(
                            f"Strategy: {strategy or result.objective}\n"
                            f"Tool sequence: {' -> '.join(tool_seq)}"
                        ),
                        trust_level=(
                            MemoryTrustLevel.VERIFIED_EVIDENCE
                            if verified
                            else MemoryTrustLevel.AGENT_ASSUMPTION
                        ),
                        confidence=0.8 if verified else 0.55,
                        source_run_id=result.run_id,
                        source_agent_id="coordinator",
                        tags=["workflow", *sorted(set(tool_seq))[:5]],
                    )
                )

        return memories
