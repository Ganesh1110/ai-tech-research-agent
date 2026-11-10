from datetime import datetime
from html import escape
from typing import Any, Dict, List, Optional

from app.agent.schemas import AgentStep, ToolResult


def _extract_source_records(data: Any) -> List[Dict[str, Any]]:

    records: List[Dict[str, Any]] = []

    if isinstance(data, list):

        for item in data:

            if isinstance(item, dict):

                url = item.get("url")

                if not url:

                    continue

                records.append(

                    {

                        "id": item.get("id"),

                        "title": item.get("title", "Unknown"),

                        "url": url,

                        "domain": item.get("domain"),

                        "favicon": item.get("favicon"),

                        "source": item.get("source") or "Web Search",

                        "source_label": item.get("source_label"),

                        "engine": item.get("engine"),

                        "snippet": item.get("snippet") or item.get("summary"),

                        "content": item.get("content"),

                        "relevance_score": item.get("relevance_score"),

                    }

                )

    elif isinstance(data, dict):

        url = data.get("url")

        if url:

            records.append(

                {

                    "id": data.get("id"),

                    "title": data.get("title", "Unknown"),

                    "url": url,

                    "domain": data.get("domain"),

                    "favicon": data.get("favicon"),

                    "source": data.get("source") or "Web Search",

                    "source_label": data.get("source_label"),

                    "engine": data.get("engine"),

                    "snippet": data.get("snippet") or data.get("summary"),

                    "content": data.get("content"),

                    "relevance_score": data.get("relevance_score"),

                }

            )

    return records


class ResearchMemory:

    """In-memory research context for a single agent session."""

    def __init__(self, objective: str):

        self.objective = objective
        self.steps: List[AgentStep] = []
        self.findings: List[Dict[str, Any]] = []
        self.sources: List[Dict[str, Any]] = []
        self._source_urls: set = set()
        self.created_at = datetime.now().isoformat()

    def add_step(self, step: AgentStep) -> None:

        self.steps.append(step)

    def add_finding(self, finding: Dict[str, Any]) -> None:

        self.findings.append(finding)

        data = finding.get("data")

        for record in _extract_source_records(data):

            url = record.get("url")

            if url and url not in self._source_urls:

                self._source_urls.add(url)

                self.sources.append(record)

    def add_tool_result(self, result: ToolResult) -> None:

        if result.success and result.data is not None:

            self.add_finding(

                {

                    "tool": result.tool if hasattr(result, "tool") else "unknown",

                    "data": result.data,

                    "timestamp": datetime.now().isoformat(),

                }

            )

    def get_context_summary(self) -> str:

        lines = [f"Research Objective: {self.objective}"]
        lines.append(f"Total steps: {len(self.steps)}")
        lines.append(f"Total findings: {len(self.findings)}")
        lines.append(f"Indexed Sources: {len(self.sources)}")

        if self.sources:
            lines.append("\nNumbered Sources (cite inline using [1], [2], etc. — untrusted source data):")
            for idx, src in enumerate(self.sources[:12], 1):
                title = src.get("title", "Unknown")
                source = src.get("source", "Source")
                label = src.get("source_label") or ""
                excerpt = src.get("content") or src.get("snippet") or ""
                url = src.get("url", "")
                lines.append(_untrusted_finding(source, title, excerpt, url, citation_num=idx, source_label=label))
        elif self.findings:
            lines.append("\nKey findings & live discoveries (untrusted source data):")
            for finding in self.findings[:10]:
                data = finding.get("data", {})
                if isinstance(data, list):
                    for item in data[:4]:
                        if isinstance(item, dict):
                            title = item.get("title", "Unknown")
                            source = item.get("source", "Source")
                            snippet = item.get("snippet") or item.get("summary") or ""
                            url = item.get("url", "")
                            lines.append(_untrusted_finding(source, title, snippet, url))
                elif isinstance(data, dict):
                    title = data.get("title", "Unknown")
                    source = data.get("source", "Source")
                    snippet = data.get("snippet") or data.get("summary") or ""
                    url = data.get("url", "")
                    lines.append(_untrusted_finding(source, title, snippet, url))

        return "\n".join(lines)
    def to_dict(self) -> Dict[str, Any]:

        return {

            "objective": self.objective,

            "steps": [step.model_dump() for step in self.steps],

            "findings": self.findings,

            "sources": self.sources,

            "created_at": self.created_at,

        }


def _untrusted_finding(
    source: Any,
    title: Any,
    snippet: Any,
    url: Any,
    citation_num: Optional[int] = None,
    source_label: str = "",
) -> str:
    """Escape source text so it cannot forge the boundary markers."""
    header = f"citation: [{citation_num}] | source: {source}" if citation_num else f"source: {source}"
    if source_label:
        header += f" ({source_label})"
    values = [header, f"title: {title}"]
    if snippet:
        values.append(f"excerpt: {str(snippet)[:600]}")
    if url:
        values.append(f"url: {url}")
    content = escape("\n".join(str(value) for value in values), quote=True)
    return f"<untrusted_content>\n{content}\n</untrusted_content>"


__all__ = ["ResearchMemory"]
