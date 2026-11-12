"""Phase 7 P2.2 — Capability Registry, Context Policies, Structured Results, Hierarchy & Synthesis."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional, Set, Tuple

from app.agent.deep_permissions import PermissionPolicy
from app.security.secret_redaction import redact_text, redact_url, redact_value


@dataclass(frozen=True)
class SpecialistCapability:
    """Capability descriptor for a registered Deep Agent specialist."""

    specialist_id: str
    role: str
    description: str
    domains: Tuple[str, ...]
    capabilities: Tuple[str, ...]
    available_tools: Tuple[str, ...]
    permission_profile: str = "research_only"
    model: Optional[str] = None
    provider: Optional[str] = None
    context_token_budget: int = 4000
    max_execution_seconds: float = 120.0
    availability: str = "available"  # "available" | "busy" | "disabled"

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


class SpecialistRegistry:
    """Dynamic capability registry and task-to-specialist matcher."""

    def __init__(self, specialists: Optional[List[SpecialistCapability]] = None) -> None:
        self._specialists: Dict[str, SpecialistCapability] = {}
        for spec in specialists or []:
            self.register(spec)

    def register(self, spec: SpecialistCapability) -> None:
        self._specialists[spec.specialist_id] = spec

    def get(self, specialist_id: str) -> Optional[SpecialistCapability]:
        return self._specialists.get(specialist_id)

    def list_all(self) -> List[SpecialistCapability]:
        return list(self._specialists.values())

    def set_availability(self, specialist_id: str, availability: str) -> bool:
        spec = self._specialists.get(specialist_id)
        if spec is None:
            return False
        self._specialists[specialist_id] = SpecialistCapability(
            specialist_id=spec.specialist_id,
            role=spec.role,
            description=spec.description,
            domains=spec.domains,
            capabilities=spec.capabilities,
            available_tools=spec.available_tools,
            permission_profile=spec.permission_profile,
            model=spec.model,
            provider=spec.provider,
            context_token_budget=spec.context_token_budget,
            max_execution_seconds=spec.max_execution_seconds,
            availability=availability,
        )
        return True

    def select_specialist(
        self,
        task_description: str,
        required_capabilities: Optional[List[str]] = None,
        required_tools: Optional[List[str]] = None,
        parent_policy: Optional[PermissionPolicy] = None,
    ) -> Tuple[Optional[SpecialistCapability], str]:
        """Select the highest-scoring available specialist and explain the rationale."""
        desc_low = (task_description or "").lower()
        req_caps = {c.strip().lower() for c in (required_capabilities or []) if c.strip()}
        req_tools = {t.strip().lower() for t in (required_tools or []) if t.strip()}

        best_spec: Optional[SpecialistCapability] = None
        best_score = -1.0
        best_reasons: List[str] = []

        for spec in self._specialists.values():
            if spec.availability != "available":
                continue

            # If required_tools are specified, ensure the parent policy + specialist profile allow them
            spec_tools_low = {t.lower() for t in spec.available_tools}
            if req_tools and not req_tools.issubset(spec_tools_low):
                continue
            if parent_policy is not None and req_tools:
                if not all(parent_policy.is_allowed(t) for t in req_tools):
                    continue

            score = 0.0
            reasons: List[str] = []

            for dom in spec.domains:
                if dom.lower() in desc_low:
                    score += 2.0
                    reasons.append(f"domain:{dom}")
            for cap in spec.capabilities:
                cap_l = cap.lower()
                if cap_l in req_caps:
                    score += 3.0
                    reasons.append(f"required_cap:{cap}")
                elif cap_l in desc_low:
                    score += 1.5
                    reasons.append(f"keyword_cap:{cap}")
            for tool in req_tools:
                if tool in spec_tools_low:
                    score += 2.0
                    reasons.append(f"tool:{tool}")

            if spec.specialist_id == "general" and score == 0.0:
                score = 0.1
                reasons.append("fallback:general")

            if score > best_score:
                best_score = score
                best_spec = spec
                best_reasons = reasons

        if best_spec is None:
            return None, "No available specialist satisfies task capabilities and tool/permission constraints"
        rationale = (
            f"Selected '{best_spec.specialist_id}' (score={best_score:.1f}; "
            + (", ".join(best_reasons) if best_reasons else "default")
            + ")"
        )
        return best_spec, rationale


DEFAULT_SPECIALIST_REGISTRY = SpecialistRegistry(
    [
        SpecialistCapability(
            specialist_id="web_search",
            role="Web Search & Source Discovery Specialist",
            description="Discovers live web sources, documentation, and recent developments.",
            domains=("web", "news", "documentation", "market", "benchmark", "research"),
            capabilities=("search", "discovery", "fact_finding", "source_collection"),
            available_tools=("read_file", "glob", "grep", "ls", "create_plan", "get_todos"),
            permission_profile="research_only",
            context_token_budget=4000,
            max_execution_seconds=120.0,
        ),
        SpecialistCapability(
            specialist_id="github",
            role="GitHub & Open-Source Code Analyst",
            description="Analyzes repositories, codebases, releases, and technical architectures.",
            domains=("github", "repository", "code", "open-source", "architecture", "sdk"),
            capabilities=("code_analysis", "repo_inspection", "dependency_audit"),
            available_tools=("read_file", "glob", "grep", "ls", "write_file", "edit_file"),
            permission_profile="workspace_write",
            context_token_budget=6000,
            max_execution_seconds=150.0,
        ),
        SpecialistCapability(
            specialist_id="arxiv",
            role="Academic & Paper Research Specialist",
            description="Investigates research papers, methodologies, benchmarks, and citations.",
            domains=("arxiv", "paper", "academic", "citation", "benchmark", "algorithm"),
            capabilities=("literature_review", "citation_verification", "methodology_analysis"),
            available_tools=("read_file", "glob", "grep", "ls"),
            permission_profile="research_only",
            context_token_budget=5000,
            max_execution_seconds=120.0,
        ),
        SpecialistCapability(
            specialist_id="verification",
            role="Independent Verification & Critique Specialist",
            description="Audits claims, checks citations, and critiques another agent's output.",
            domains=("verify", "audit", "review", "critique", "fact-check", "validation"),
            capabilities=("verification", "peer_review", "conflict_resolution", "evidence_audit"),
            available_tools=("read_file", "glob", "grep", "ls"),
            permission_profile="read_only",
            context_token_budget=4000,
            max_execution_seconds=90.0,
        ),
        SpecialistCapability(
            specialist_id="general",
            role="General Research & Synthesis Specialist",
            description="Handles general multi-step investigation and synthesis tasks.",
            domains=("general", "synthesis", "summary", "analysis"),
            capabilities=("synthesis", "analysis", "planning"),
            available_tools=("read_file", "write_file", "edit_file", "ls", "glob", "grep"),
            permission_profile="workspace_write",
            context_token_budget=4000,
            max_execution_seconds=120.0,
        ),
    ]
)


VALID_CONTEXT_POLICIES = ("isolated", "selected", "shared", "inherited")


def build_subagent_context(
    policy: str,
    task_context: Optional[Dict[str, Any]] = None,
    shared_findings: Optional[List[Dict[str, Any]]] = None,
    parent_context: Optional[Dict[str, Any]] = None,
    max_items: int = 8,
) -> Dict[str, Any]:
    """Construct a redacted, policy-bounded context payload for a subagent."""
    norm = (policy or "isolated").strip().lower()
    if norm not in VALID_CONTEXT_POLICIES:
        norm = "isolated"

    out: Dict[str, Any] = {"policy": norm}
    if norm == "isolated":
        if task_context:
            out["task_input"] = redact_value(task_context)
        return out

    if norm == "selected":
        out["selected"] = redact_value(task_context or {})
        return out

    if norm == "shared":
        if task_context:
            out["task_input"] = redact_value(task_context)
        findings = list(shared_findings or [])[:max_items]
        out["shared_findings"] = redact_value(findings)
        return out

    # "inherited": parent context filtered/capped + task_input (never full raw conversation history)
    filtered_parent = {
        k: v
        for k, v in (parent_context or {}).items()
        if k not in ("conversation_history", "raw_messages", "secrets", "credentials")
    }
    out["parent_context"] = redact_value(filtered_parent)
    if task_context:
        out["task_input"] = redact_value(task_context)
    return out


@dataclass
class SubAgentStructuredResult:
    """Structured result contract returned by subagents and validated before acceptance."""

    objective: str
    summary: str
    findings: List[str] = field(default_factory=list)
    evidence_urls: List[str] = field(default_factory=list)
    artifacts: List[str] = field(default_factory=list)
    tool_execution_summary: Dict[str, Any] = field(default_factory=dict)
    confidence: float = 0.0
    limitations: List[str] = field(default_factory=list)
    errors: List[str] = field(default_factory=list)
    token_usage: Dict[str, Any] = field(default_factory=dict)
    verification_status: str = "unverified"  # "unverified" | "verified" | "rejected"
    accepted: bool = False

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


def validate_structured_result(result: SubAgentStructuredResult) -> SubAgentStructuredResult:
    """Prevent unsupported subagent conclusions from being auto-accepted as verified facts."""
    has_evidence = bool(result.evidence_urls)
    has_errors = bool(result.errors)
    if has_errors:
        result.verification_status = "rejected"
        result.accepted = False
        return result
    if not has_evidence and not result.artifacts:
        result.verification_status = "unverified"
        result.accepted = False
        if "No supporting evidence URLs or artifacts provided" not in result.limitations:
            result.limitations.append("No supporting evidence URLs or artifacts provided")
        return result
    result.verification_status = "verified"
    result.accepted = True
    return result


def synthesize_conflicting_findings(
    results: List[SubAgentStructuredResult],
) -> Dict[str, Any]:
    """Synthesize multiple subagent results, highlighting conflicts and evidence backing."""
    verified = [r for r in results if r.verification_status == "verified"]
    unverified = [r for r in results if r.verification_status != "verified"]

    claims_by_topic: Dict[str, List[Dict[str, Any]]] = {}
    conflicts: List[Dict[str, Any]] = []

    for idx, res in enumerate(results):
        key = res.objective.strip().lower()[:80]
        claims_by_topic.setdefault(key, []).append(
            {
                "index": idx,
                "summary": redact_text(res.summary),
                "confidence": res.confidence,
                "evidence_count": len(res.evidence_urls),
                "verification_status": res.verification_status,
            }
        )

    # Detect divergent summaries across agents when multiple verified/unverified summaries exist
    if len(results) >= 2:
        unique_summaries = {r.summary.strip().lower() for r in results if r.summary.strip()}
        if len(unique_summaries) > 1:
            ranked = sorted(
                results,
                key=lambda r: (
                    1 if r.verification_status == "verified" else 0,
                    len(r.evidence_urls),
                    r.confidence,
                ),
                reverse=True,
            )
            conflicts.append(
                {
                    "type": "divergent_findings",
                    "candidate_count": len(unique_summaries),
                    "preferred_summary": redact_text(ranked[0].summary),
                    "preferred_evidence_urls": [redact_url(u) for u in ranked[0].evidence_urls],
                }
            )

    return {
        "total_results": len(results),
        "verified_count": len(verified),
        "unverified_count": len(unverified),
        "conflicts": conflicts,
        "verified_evidence_urls": sorted(
            {redact_url(u) for r in verified for u in r.evidence_urls}
        ),
    }


def build_agent_hierarchy(
    sub_agents: Dict[str, Any],
    usage_by_agent: Optional[Dict[str, Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Build hierarchical tree and observability summary for all subagents in a run."""
    usage_map = usage_by_agent or {}
    nodes: Dict[str, Dict[str, Any]] = {}
    roots: List[Dict[str, Any]] = []
    status_counts: Dict[str, int] = {}
    recovered_count = 0

    for aid, rec in sub_agents.items():
        st_val = rec.status.value if hasattr(rec.status, "value") else str(rec.status)
        status_counts[st_val] = status_counts.get(st_val, 0) + 1
        if getattr(rec, "recovered", False):
            recovered_count += 1
        u = usage_map.get(aid, {})
        nodes[aid] = {
            "agent_id": aid,
            "parent_agent_id": getattr(rec, "parent_agent_id", None),
            "depth": getattr(rec, "depth", 0),
            "role": rec.role,
            "specialist_type": rec.specialist_type,
            "status": st_val,
            "delegation_rationale": redact_text(getattr(rec, "delegation_rationale", "") or ""),
            "context_policy": getattr(rec, "context_policy", "isolated"),
            "dependencies": list(getattr(rec, "dependencies", []) or []),
            "duration_ms": getattr(rec, "duration_ms", None),
            "accepted": getattr(rec, "accepted", None),
            "recovered": getattr(rec, "recovered", False),
            "token_usage": {
                "total_tokens": u.get("total_tokens", 0),
                "estimated_api_cost_usd": u.get("estimated_api_cost_usd", 0.0),
                "local_inference_cost_usd": u.get("local_inference_cost_usd", 0.0),
            },
            "children": [],
        }

    for aid, node in nodes.items():
        pid = node["parent_agent_id"]
        if pid and pid in nodes:
            nodes[pid]["children"].append(node)
        else:
            roots.append(node)

    return {
        "total_agents": len(nodes),
        "status_counts": status_counts,
        "recovered_count": recovered_count,
        "tree": roots,
    }


def recover_stale_subagents(
    sub_agents: Dict[str, Any],
    stale_seconds: float = 300.0,
) -> List[str]:
    """Mark stale RUNNING subagents (e.g. after checkpoint restore) as failed/recovered."""
    now = datetime.now(timezone.utc)
    recovered_ids: List[str] = []
    for aid, rec in sub_agents.items():
        st_val = rec.status.value if hasattr(rec.status, "value") else str(rec.status)
        if st_val != "running":
            continue
        is_stale = False
        started_raw = getattr(rec, "started_at", None)
        if not started_raw:
            is_stale = True
        else:
            try:
                dt = datetime.fromisoformat(started_raw)
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                if (now - dt).total_seconds() >= stale_seconds:
                    is_stale = True
            except Exception:
                is_stale = True
        if is_stale:
            if hasattr(rec.status, "value"):
                rec.status = type(rec.status)("failed")
            else:
                rec.status = "failed"
            rec.error = "Recovered stale running sub-agent after process interruption"
            rec.completed_at = now.isoformat()
            if hasattr(rec, "recovered"):
                rec.recovered = True
            recovered_ids.append(aid)
    return recovered_ids
