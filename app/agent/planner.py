import json
import logging
import time

from typing import Any, Dict, List, Optional

from app.config import settings
from app.llm.ollama_client import OllamaClient
from app.agent.schemas import ResearchPlan

logger = logging.getLogger(__name__)


PLANNING_PROMPT = """You are an autonomous research agent. Given a research objective, break it down into subtasks and identify which tools to use.

RESEARCH OBJECTIVE: {objective}

AVAILABLE TOOLS:
{tools}

Your job is to:
1. Break the objective into 3-6 concrete subtasks
2. Identify which tools from the list above are needed for each subtask
3. Define success criteria for knowing when the research is complete

Return ONLY a valid JSON object with these exact fields:
- "objective": restate the research objective
- "subtasks": list of subtask descriptions
- "tools_needed": list of tool names that will be useful
- "success_criteria": description of what constitutes complete research

IMPORTANT: Return ONLY valid JSON. No markdown, no code blocks, no explanatory text."""


class Planner:

    def __init__(
        self,
        model: Optional[str] = None,
        base_url: Optional[str] = None,
        protocol: Optional[str] = None,
        usage_tracker: Optional[Any] = None,
        agent_id: str = "planner",
        task_id: Optional[str] = None,
    ):
        self.model = model or settings.OLLAMA_MODEL
        self.base_url = (base_url or settings.OLLAMA_BASE_URL).rstrip("/")
        self.client = OllamaClient(
            model=self.model,
            base_url=self.base_url,
            protocol=protocol or settings.LLM_PROTOCOL,
        )
        self.usage_tracker = usage_tracker
        self.agent_id = agent_id
        self.task_id = task_id

    def plan(
        self,
        objective: str,
        tool_descriptions: str,
        timeout: Optional[float] = None,
    ) -> ResearchPlan:

        prompt = PLANNING_PROMPT.format(
            objective=objective,
            tools=tool_descriptions,
        )

        from app.llm.prompts import SYSTEM_PROMPT

        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": prompt},
            ],
            "stream": False,
            "format": "json",
        }

        t0 = time.monotonic()
        response = self.client._post("/api/chat", payload, timeout=timeout)
        data = response.json()

        content = data.get("message", {}).get("content", "")
        if self.usage_tracker is not None:
            provider_label = (
                "local"
                if ("127.0.0.1" in self.base_url or "localhost" in self.base_url)
                else "hosted"
            )
            self.usage_tracker.record_llm_call(
                step_number=0,
                agent_id=self.agent_id,
                provider=provider_label,
                model=self.model,
                operation="planner_plan",
                latency_ms=(time.monotonic() - t0) * 1000.0,
                response_data=data if isinstance(data, dict) else None,
                prompt_text=prompt,
                reply_text=content or "",
                task_id=self.task_id,
            )

        if not content:

            raise ValueError("Empty response from planner")

        try:

            plan_data = json.loads(content)

            return ResearchPlan(**plan_data)

        except (json.JSONDecodeError, ValueError) as error:

            logger.warning(
                "Failed to parse plan: %s. Raw: %s",
                error,
                content[:500],
            )

            return ResearchPlan(
                objective=objective,
                subtasks=[objective],
                tools_needed=["search_by_keyword"],
                success_criteria="Found relevant research items",
            )
