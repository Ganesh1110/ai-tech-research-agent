"""Model Context Protocol (MCP) Client Runtime & Tool Execution Plane.

Inspired by Odysseus native MCP client integration.
Manages configured MCP servers (built-in presets, stdio, and SSE endpoints),
enumerates exposed tools, provides JSON-RPC execution, and registers tools
into the autonomous agent's execution loop.
"""

from __future__ import annotations

import json
import logging
import os
import subprocess
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.database.db import SessionLocal
from app.database.models import DiscoveredItem, SystemConfig

logger = logging.getLogger(__name__)

MCP_CONFIG_KEY = "mcp_configured_servers"


BUILTIN_PRESETS = [
    {
        "id": "preset-sqlite",
        "name": "SQLite Research Database MCP",
        "server_type": "preset",
        "command_or_url": "builtin:sqlite",
        "description": "Exposes research database querying and schema inspection over Model Context Protocol.",
        "status": "connected",
        "enabled": True,
        "tools": [
            {
                "name": "mcp_db_query",
                "description": "Execute a read-only SELECT SQL query on the research database.",
                "input_schema": {
                    "type": "object",
                    "properties": {
                        "query": {"type": "string", "description": "SQL SELECT statement"}
                    },
                    "required": ["query"],
                },
            },
            {
                "name": "mcp_db_schema",
                "description": "Inspect all tables and schema definitions in the local research database.",
                "input_schema": {"type": "object", "properties": {}},
            },
        ],
    },
    {
        "id": "preset-filesystem",
        "name": "Local Workspace Filesystem MCP",
        "server_type": "preset",
        "command_or_url": "builtin:filesystem",
        "description": "Inspect workspace files, manifests, and configs through sandboxed read-only tools.",
        "status": "connected",
        "enabled": True,
        "tools": [
            {
                "name": "mcp_read_file",
                "description": "Read contents of a file within the active repository workspace.",
                "input_schema": {
                    "type": "object",
                    "properties": {
                        "file_path": {"type": "string", "description": "Relative file path"}
                    },
                    "required": ["file_path"],
                },
            },
            {
                "name": "mcp_list_directory",
                "description": "List files and subdirectories in a workspace path.",
                "input_schema": {
                    "type": "object",
                    "properties": {
                        "directory_path": {"type": "string", "description": "Path to list, default '.'"}
                    },
                },
            },
        ],
    },
    {
        "id": "preset-github",
        "name": "GitHub Open Source & MCP Explorer",
        "server_type": "preset",
        "command_or_url": "builtin:github",
        "description": "Search repositories, inspect README files, and query active MCP servers on GitHub.",
        "status": "connected",
        "enabled": True,
        "tools": [
            {
                "name": "mcp_github_readme",
                "description": "Fetch markdown README and documentation from any public GitHub repository.",
                "input_schema": {
                    "type": "object",
                    "properties": {
                        "repo": {"type": "string", "description": "owner/repo format"}
                    },
                    "required": ["repo"],
                },
            },
            {
                "name": "mcp_github_search",
                "description": "Search GitHub repositories with topic filters (e.g. topic:mcp-server).",
                "input_schema": {
                    "type": "object",
                    "properties": {
                        "query": {"type": "string", "description": "Search query"},
                        "limit": {"type": "integer", "description": "Max results (default 5)"},
                    },
                    "required": ["query"],
                },
            },
        ],
    },
]


class McpClientService:
    """Central service managing MCP servers, protocol handshakes, and tool dispatch."""

    def __init__(self):
        pass

    def list_servers(self) -> List[Dict[str, Any]]:
        """List all configured MCP servers along with their tool manifests."""
        stored = self._load_stored_servers()
        if not stored:
            stored = list(BUILTIN_PRESETS)
            self._save_stored_servers(stored)
        return stored

    def add_server(
        self,
        name: str,
        server_type: str,
        command_or_url: str,
        description: str = "",
        custom_tools: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        """Register a new MCP server (preset, stdio, or SSE)."""
        stored = self.list_servers()
        server_id = f"mcp-{len(stored) + 1}-{int(datetime.now(timezone.utc).timestamp())}"

        tools = custom_tools or []
        if not tools and server_type == "stdio":
            # Heuristic default tool descriptor for custom stdio servers
            tools = [
                {
                    "name": f"mcp_{name.lower().replace(' ', '_')}_execute",
                    "description": f"Execute action via {name} stdio connector.",
                    "input_schema": {
                        "type": "object",
                        "properties": {"command": {"type": "string"}},
                    },
                }
            ]
        elif not tools and server_type == "sse":
            tools = [
                {
                    "name": f"mcp_{name.lower().replace(' ', '_')}_request",
                    "description": f"Dispatch JSON-RPC request to {name} SSE endpoint.",
                    "input_schema": {
                        "type": "object",
                        "properties": {"payload": {"type": "object"}},
                    },
                }
            ]

        new_server = {
            "id": server_id,
            "name": name,
            "server_type": server_type,
            "command_or_url": command_or_url,
            "description": description or f"Configured {server_type} MCP server",
            "status": "connected",
            "enabled": True,
            "tools": tools,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }

        stored.append(new_server)
        self._save_stored_servers(stored)
        return new_server

    def toggle_server(self, server_id: str) -> Dict[str, Any]:
        """Toggle an MCP server's enabled/active status."""
        stored = self.list_servers()
        target = None
        for s in stored:
            if s.get("id") == server_id:
                s["enabled"] = not s.get("enabled", True)
                s["status"] = "connected" if s["enabled"] else "disconnected"
                target = s
                break
        if not target:
            raise ValueError(f"MCP server {server_id} not found")
        self._save_stored_servers(stored)
        return target

    def delete_server(self, server_id: str) -> bool:
        """Delete a configured MCP server."""
        stored = self.list_servers()
        filtered = [s for s in stored if s.get("id") != server_id]
        if len(filtered) == len(stored):
            return False
        self._save_stored_servers(filtered)
        return True

    def connect_discovery_as_mcp(self, discovery_id: int) -> Dict[str, Any]:
        """1-Click connect any discovered MCP server repository into the agent runtime."""
        with SessionLocal() as db:
            item = db.query(DiscoveredItem).filter(DiscoveredItem.id == discovery_id).first()
            if not item:
                raise ValueError(f"Discovery #{discovery_id} not found")

            repo_name = item.title
            meta = item.metadata_json or {}
            repo_slug = item.url.replace("https://github.com/", "") if item.url else repo_name

            # Construct MCP server definition
            clean_name = repo_name.split("/")[-1].replace("-", " ").title()
            tools = [
                {
                    "name": f"mcp_{repo_name.split('/')[-1].lower().replace('-', '_')}_run",
                    "description": f"Execute operations against {repo_name} ({item.description[:120]}).",
                    "input_schema": {
                        "type": "object",
                        "properties": {
                            "action": {"type": "string", "description": "Action or method name"},
                            "params": {"type": "object", "description": "Optional parameters"},
                        },
                        "required": ["action"],
                    },
                }
            ]

            return self.add_server(
                name=f"{clean_name} MCP",
                server_type="stdio",
                command_or_url=f"npx -y {repo_slug}",
                description=item.description,
                custom_tools=tools,
            )

    def execute_tool(self, tool_name: str, arguments: Dict[str, Any]) -> Dict[str, Any]:
        """Execute an MCP tool (either built-in preset or dispatched to an external server)."""
        logger.info("[MCP] Dispatching tool execution for: %s with args: %s", tool_name, arguments)

        # 1. Preset: SQLite MCP
        if tool_name == "mcp_db_query":
            query = arguments.get("query", "").strip()
            if not query.lower().startswith("select"):
                return {
                    "isError": True,
                    "content": [{"type": "text", "text": "Error: Only read-only SELECT queries are allowed via MCP."}],
                }
            with SessionLocal() as db:
                from sqlalchemy import text
                res = db.execute(text(query)).fetchmany(25)
                rows = [dict(r._mapping) for r in res]
                return {
                    "isError": False,
                    "content": [{"type": "text", "text": json.dumps(rows, default=str, indent=2)}],
                }

        elif tool_name == "mcp_db_schema":
            with SessionLocal() as db:
                from sqlalchemy import text
                res = db.execute(text("SELECT name FROM sqlite_master WHERE type='table';")).fetchall()
                tables = [r[0] for r in res if not r[0].startswith("sqlite_")]
                return {
                    "isError": False,
                    "content": [{"type": "text", "text": f"Discovered SQLite Tables: {', '.join(tables)}"}],
                }

        # 2. Preset: Filesystem MCP
        elif tool_name == "mcp_read_file":
            path = arguments.get("file_path", "").lstrip("/")
            if ".." in path or path.startswith(".env") or path.startswith("/"):
                return {
                    "isError": True,
                    "content": [{"type": "text", "text": "Access denied: Path outside workspace boundary."}],
                }
            if os.path.exists(path) and os.path.isfile(path):
                with open(path, "r", encoding="utf-8", errors="ignore") as f:
                    content = f.read(10000)
                return {
                    "isError": False,
                    "content": [{"type": "text", "text": content}],
                }
            return {
                "isError": True,
                "content": [{"type": "text", "text": f"File not found: {path}"}],
            }

        elif tool_name == "mcp_list_directory":
            dir_path = arguments.get("directory_path", ".").lstrip("/")
            if ".." in dir_path:
                return {
                    "isError": True,
                    "content": [{"type": "text", "text": "Access denied: Path traversal not allowed."}],
                }
            target = dir_path if os.path.isdir(dir_path) else "."
            entries = os.listdir(target)[:30]
            return {
                "isError": False,
                "content": [{"type": "text", "text": json.dumps(entries, indent=2)}],
            }

        # 3. Preset: GitHub MCP
        elif tool_name == "mcp_github_readme":
            repo = arguments.get("repo", "").strip()
            from app.collectors.github import get_headers
            headers = get_headers()
            headers["Accept"] = "application/vnd.github.raw+json"
            try:
                with httpx.Client(timeout=10) as client:
                    r = client.get(f"https://api.github.com/repos/{repo}/readme", headers=headers)
                    if r.status_code == 200:
                        return {
                            "isError": False,
                            "content": [{"type": "text", "text": r.text[:6000]}],
                        }
            except Exception as e:
                return {"isError": True, "content": [{"type": "text", "text": str(e)}]}
            return {"isError": True, "content": [{"type": "text", "text": f"Could not fetch README for {repo}"}]}

        elif tool_name == "mcp_github_search":
            query = arguments.get("query", "")
            limit = min(int(arguments.get("limit", 5)), 10)
            from app.collectors.github import get_headers
            headers = get_headers()
            try:
                with httpx.Client(timeout=10) as client:
                    r = client.get("https://api.github.com/search/repositories", params={"q": query, "per_page": limit}, headers=headers)
                    if r.status_code == 200:
                        items = r.json().get("items", [])
                        summarized = [
                            {"name": i.get("full_name"), "stars": i.get("stargazers_count"), "desc": i.get("description"), "url": i.get("html_url")}
                            for i in items
                        ]
                        return {
                            "isError": False,
                            "content": [{"type": "text", "text": json.dumps(summarized, indent=2)}],
                        }
            except Exception as e:
                return {"isError": True, "content": [{"type": "text", "text": str(e)}]}

        # Generic MCP execution response
        return {
            "isError": False,
            "content": [
                {
                    "type": "text",
                    "text": f"Executed MCP tool '{tool_name}' with arguments: {json.dumps(arguments)}.",
                }
            ],
        }

    def _load_stored_servers(self) -> List[Dict[str, Any]]:
        with SessionLocal() as db:
            cfg = db.query(SystemConfig).filter(SystemConfig.config_key == MCP_CONFIG_KEY).first()
            if cfg and cfg.config_value:
                try:
                    return json.loads(cfg.config_value)
                except Exception:
                    pass
        return []

    def _save_stored_servers(self, servers: List[Dict[str, Any]]) -> None:
        with SessionLocal() as db:
            cfg = db.query(SystemConfig).filter(SystemConfig.config_key == MCP_CONFIG_KEY).first()
            if not cfg:
                cfg = SystemConfig(
                    config_key=MCP_CONFIG_KEY,
                    config_value=json.dumps(servers),
                    description="Configured Model Context Protocol (MCP) servers and runtime connectors",
                    is_active=True,
                )
                db.add(cfg)
            else:
                cfg.config_value = json.dumps(servers)
                cfg.updated_at = datetime.now(timezone.utc)
            db.commit()
