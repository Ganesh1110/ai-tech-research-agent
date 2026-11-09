"""Process-local cache for tokenized knowledge-base corpora and BM25 indexes."""

from __future__ import annotations

from threading import RLock
from typing import Any, Dict, Optional, Tuple


class CorpusCache:
    _lock = RLock()
    _generation: Dict[int, int] = {}
    _entries: Dict[Tuple[int, Optional[str]], tuple[int, Any]] = {}

    @classmethod
    def generation(cls, db: Any) -> int:
        engine_id = id(db.get_bind())
        with cls._lock:
            return cls._generation.get(engine_id, 0)

    @classmethod
    def get(cls, db: Any, category: Optional[str]):
        engine_id = id(db.get_bind())
        key = (engine_id, category)
        with cls._lock:
            generation = cls._generation.get(engine_id, 0)
            entry = cls._entries.get(key)
            if entry and entry[0] == generation:
                return entry[1]
        return None

    @classmethod
    def put(
        cls, db: Any, category: Optional[str], generation: int, value: Any
    ) -> None:
        if db.info.get("kb_corpus_dirty"):
            return
        engine_id = id(db.get_bind())
        key = (engine_id, category)
        with cls._lock:
            if cls._generation.get(engine_id, 0) == generation:
                cls._entries[key] = (generation, value)

    @classmethod
    def invalidate(cls, db: Any) -> None:
        engine_id = id(db.get_bind())
        with cls._lock:
            cls._generation[engine_id] = cls._generation.get(engine_id, 0) + 1
            for key in [key for key in cls._entries if key[0] == engine_id]:
                del cls._entries[key]


__all__ = ["CorpusCache"]
