"""Boundary-aware text chunking with a configurable sliding overlap."""

from __future__ import annotations

import re
from typing import List


def chunk_text(
    text: str, max_chars: int = 500, overlap_chars: int = 100
) -> List[str]:
    """Split text near paragraph/sentence/word boundaries with overlap."""
    text = (text or "").strip()
    if not text:
        return []
    if max_chars < 1:
        raise ValueError("max_chars must be positive")
    overlap_chars = max(0, min(overlap_chars, max_chars - 1))

    chunks: List[str] = []
    start = 0
    length = len(text)
    while start < length:
        hard_end = min(start + max_chars, length)
        end = hard_end
        if hard_end < length:
            minimum = start + max(1, int(max_chars * 0.6))
            candidates = [
                text.rfind("\n\n", minimum, hard_end),
                text.rfind(". ", minimum, hard_end),
                text.rfind("? ", minimum, hard_end),
                text.rfind("! ", minimum, hard_end),
                text.rfind("\n", minimum, hard_end),
                text.rfind(" ", minimum, hard_end),
            ]
            boundary = max(candidates)
            if boundary >= minimum:
                end = boundary + (2 if text[boundary:boundary + 2] in ("\n\n", ". ", "? ", "! ") else 1)

        chunk = text[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end >= length:
            break

        next_start = max(start + 1, end - overlap_chars)
        # Never start the overlap in the middle of a token.
        whitespace = re.search(r"\s", text[next_start:end])
        if whitespace:
            next_start += whitespace.end()
        else:
            next_start = end
        start = next_start

    return chunks


__all__ = ["chunk_text"]
