"""6 Sandboxed Filesystem tools for the Deep Agent:
ls, read_file, write_file, edit_file, glob, grep.
"""

from __future__ import annotations

import fnmatch
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.agent.deep_state import DeepAgentSession
from app.agent.tools import ToolResult

_BLOCKED_NAMES = {".env", ".git", ".venv", "node_modules"}
_BLOCKED_EXTENSIONS = {".db", ".sqlite", ".sqlite3", ".db-wal", ".db-shm"}
_MAX_READ_BYTES = 128 * 1024
_MAX_WRITE_BYTES = 512 * 1024
_MAX_RESULTS = 100


def _is_blocked_path(rel_parts: tuple[str, ...], name: str) -> bool:
    for part in rel_parts:
        if part in _BLOCKED_NAMES or part.startswith(".env."):
            return True
    lower = name.lower()
    if lower in _BLOCKED_NAMES or lower.startswith(".env."):
        return True
    for ext in _BLOCKED_EXTENSIONS:
        if lower.endswith(ext):
            return True
    return False


def _resolve_safe_path(session: DeepAgentSession, raw_path: str) -> Path:
    root = session.workspace_root.resolve()
    rel = (raw_path or ".").strip()
    candidate = (root / rel).resolve()
    if not candidate.is_relative_to(root):
        raise PermissionError(f"Path '{raw_path}' escapes workspace root")
    rel_parts = candidate.relative_to(root).parts
    if _is_blocked_path(rel_parts, candidate.name):
        raise PermissionError(f"Access to '{raw_path}' is restricted")
    return candidate


class FilesystemTools:
    """Sandboxed filesystem tools jailed to session.workspace_root."""

    @staticmethod
    def ls(
        session: DeepAgentSession,
        path: str = ".",
        depth: int = 1,
    ) -> ToolResult:
        """List files and directories inside the workspace."""
        try:
            target = _resolve_safe_path(session, path)
        except PermissionError as exc:
            return ToolResult(success=False, error=str(exc))

        if not target.exists():
            return ToolResult(success=False, error=f"Path '{path}' does not exist")
        if not target.is_dir():
            return ToolResult(success=False, error=f"Path '{path}' is not a directory")

        max_depth = max(1, min(int(depth), 4))
        root = session.workspace_root.resolve()
        entries: List[Dict[str, Any]] = []

        def _walk(curr: Path, curr_depth: int) -> None:
            if len(entries) >= _MAX_RESULTS:
                return
            for child in sorted(curr.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower())):
                if len(entries) >= _MAX_RESULTS:
                    break
                rel_parts = child.relative_to(root).parts
                if _is_blocked_path(rel_parts, child.name):
                    continue
                is_dir = child.is_dir()
                entries.append(
                    {
                        "path": str(child.relative_to(root)),
                        "type": "dir" if is_dir else "file",
                        "size": None if is_dir else child.stat().st_size,
                    }
                )
                if is_dir and curr_depth < max_depth:
                    _walk(child, curr_depth + 1)

        _walk(target, 1)
        return ToolResult(
            success=True,
            data={"path": str(target.relative_to(root)), "entries": entries},
        )

    @staticmethod
    def read_file(
        session: DeepAgentSession,
        path: str,
        start_line: int = 1,
        end_line: int = 200,
    ) -> ToolResult:
        """Read bounded lines from a text file in the workspace."""
        try:
            target = _resolve_safe_path(session, path)
        except PermissionError as exc:
            return ToolResult(success=False, error=str(exc))

        if not target.exists() or not target.is_file():
            return ToolResult(success=False, error=f"File '{path}' not found")

        size = target.stat().st_size
        if size > _MAX_READ_BYTES * 4:
            return ToolResult(
                success=False,
                error=f"File '{path}' exceeds maximum readable size ({size} bytes)",
            )

        start = max(1, int(start_line))
        end = max(start, int(end_line))

        try:
            text = target.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            return ToolResult(success=False, error=f"File '{path}' is not UTF-8 text")

        lines = text.splitlines()
        total_lines = len(lines)
        selected = lines[start - 1 : end]
        numbered = "\n".join(
            f"{idx}: {line}" for idx, line in enumerate(selected, start=start)
        )
        if len(numbered.encode("utf-8")) > _MAX_READ_BYTES:
            numbered = numbered[:_MAX_READ_BYTES] + "\n... (truncated)"

        rel = str(target.relative_to(session.workspace_root.resolve()))
        return ToolResult(
            success=True,
            data={
                "path": rel,
                "start_line": start,
                "end_line": min(end, total_lines),
                "total_lines": total_lines,
                "content": numbered,
            },
        )

    @staticmethod
    def write_file(
        session: DeepAgentSession,
        path: str,
        content: str,
        overwrite: bool = False,
    ) -> ToolResult:
        """Create a new file (or overwrite when overwrite=True) in the workspace."""
        if not path or not path.strip():
            return ToolResult(success=False, error="path is required")
        if content is None:
            return ToolResult(success=False, error="content is required")

        encoded = content.encode("utf-8")
        if len(encoded) > _MAX_WRITE_BYTES:
            return ToolResult(
                success=False,
                error=f"Content exceeds maximum write size ({_MAX_WRITE_BYTES} bytes)",
            )

        try:
            target = _resolve_safe_path(session, path)
        except PermissionError as exc:
            return ToolResult(success=False, error=str(exc))

        if target.exists() and not overwrite:
            return ToolResult(
                success=False,
                error=f"File '{path}' already exists; pass overwrite=true or use edit_file",
            )

        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
        rel = str(target.relative_to(session.workspace_root.resolve()))
        session.record_artifact(rel)

        return ToolResult(
            success=True,
            data={"path": rel, "bytes": len(encoded)},
        )

    @staticmethod
    def edit_file(
        session: DeepAgentSession,
        path: str,
        target: str,
        replacement: str,
    ) -> ToolResult:
        """Modify an existing file using exact-match search and replace."""
        if not target:
            return ToolResult(success=False, error="target string must not be empty")

        try:
            file_path = _resolve_safe_path(session, path)
        except PermissionError as exc:
            return ToolResult(success=False, error=str(exc))

        if not file_path.exists() or not file_path.is_file():
            return ToolResult(success=False, error=f"File '{path}' not found")

        try:
            original = file_path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            return ToolResult(success=False, error=f"File '{path}' is not UTF-8 text")

        occurrences = original.count(target)
        if occurrences == 0:
            return ToolResult(
                success=False,
                error=f"Target text not found in '{path}'",
            )

        updated = original.replace(target, replacement)
        file_path.write_text(updated, encoding="utf-8")
        rel = str(file_path.relative_to(session.workspace_root.resolve()))
        session.record_artifact(rel)

        return ToolResult(
            success=True,
            data={"path": rel, "replacements": occurrences},
        )

    @staticmethod
    def glob(
        session: DeepAgentSession,
        pattern: str,
        base_path: str = ".",
    ) -> ToolResult:
        """Find files matching a glob pattern inside the workspace."""
        if not pattern or not pattern.strip():
            return ToolResult(success=False, error="pattern is required")

        try:
            base = _resolve_safe_path(session, base_path)
        except PermissionError as exc:
            return ToolResult(success=False, error=str(exc))

        if not base.exists() or not base.is_dir():
            return ToolResult(success=False, error=f"Base path '{base_path}' is not a directory")

        root = session.workspace_root.resolve()
        matches: List[str] = []
        for candidate in sorted(base.rglob("*")):
            if len(matches) >= _MAX_RESULTS:
                break
            if not candidate.is_file():
                continue
            rel = candidate.relative_to(root)
            if _is_blocked_path(rel.parts, candidate.name):
                continue
            rel_str = str(rel)
            rel_from_base = str(candidate.relative_to(base))
            if fnmatch.fnmatch(rel_from_base, pattern) or fnmatch.fnmatch(rel_str, pattern):
                matches.append(rel_str)

        return ToolResult(success=True, data={"pattern": pattern, "matches": matches})

    @staticmethod
    def grep(
        session: DeepAgentSession,
        pattern: str,
        path: str = ".",
        glob_filter: Optional[str] = None,
        max_matches: int = 50,
    ) -> ToolResult:
        """Search text/regex patterns across workspace files."""
        if not pattern:
            return ToolResult(success=False, error="pattern is required")

        try:
            regex = re.compile(pattern)
        except re.error as exc:
            return ToolResult(success=False, error=f"Invalid regex '{pattern}': {exc}")

        try:
            target = _resolve_safe_path(session, path)
        except PermissionError as exc:
            return ToolResult(success=False, error=str(exc))

        if not target.exists():
            return ToolResult(success=False, error=f"Path '{path}' does not exist")

        root = session.workspace_root.resolve()
        limit = max(1, min(int(max_matches), _MAX_RESULTS))
        hits: List[Dict[str, Any]] = []

        files = [target] if target.is_file() else sorted(target.rglob("*"))
        for fpath in files:
            if len(hits) >= limit:
                break
            if not fpath.is_file():
                continue
            rel = fpath.relative_to(root)
            if _is_blocked_path(rel.parts, fpath.name):
                continue
            rel_str = str(rel)
            if glob_filter and not fnmatch.fnmatch(rel_str, glob_filter) and not fnmatch.fnmatch(fpath.name, glob_filter):
                continue
            try:
                content = fpath.read_text(encoding="utf-8")
            except (UnicodeDecodeError, OSError):
                continue

            for line_no, line in enumerate(content.splitlines(), start=1):
                if regex.search(line):
                    hits.append(
                        {
                            "path": rel_str,
                            "line": line_no,
                            "snippet": line[:300],
                        }
                    )
                    if len(hits) >= limit:
                        break

        return ToolResult(
            success=True,
            data={"pattern": pattern, "total_matches": len(hits), "matches": hits},
        )
