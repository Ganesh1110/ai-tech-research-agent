"""Phase 5.1 — Research document storage.

Persists research outputs and their chunks to the SQLite/PostgreSQL
database, complementing the existing research_items table as the
structured source of truth.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.database.db import SessionLocal
from app.knowledge_base.cache import CorpusCache
from app.knowledge_base.models import DocumentChunk, ResearchDocument


class KnowledgeBaseStore:

    """CRUD operations for research documents and chunks."""

    def __init__(self, db: Optional[Session] = None):

        self._owns_session = db is None

        self.db = db or SessionLocal()

    def __enter__(self):

        return self

    def __exit__(self, exc_type, exc_val, exc_tb):

        if self._owns_session:

            self.db.close()

    # ---- documents ------------------------------------------------------

    def store_document(

        self,

        title: str,

        content: str,

        source_url: Optional[str] = None,

        category: Optional[str] = None,

        run_type: str = "agent",

        run_id: Optional[str] = None,

        metadata: Optional[Dict[str, Any]] = None,

    ) -> ResearchDocument:

        doc = ResearchDocument(

            title=title,

            content=content,

            source_url=source_url,

            category=category,

            run_type=run_type,

            run_id=run_id,

            metadata_json=metadata or {},

        )

        self.db.add(doc)

        self.db.flush()

        self.db.info["kb_corpus_dirty"] = True
        CorpusCache.invalidate(self.db)

        return doc

    def get_document(self, document_id: int) -> Optional[ResearchDocument]:

        return self.db.get(ResearchDocument, document_id)

    def find_document_by_title(self, title: str) -> Optional[ResearchDocument]:

        clean = title.strip()
        return (
            self.db.query(ResearchDocument)
            .filter(ResearchDocument.title.ilike(clean))
            .first()
        )

    def update_document(
        self,
        document_id: int,
        title: Optional[str] = None,
        content: Optional[str] = None,
        category: Optional[str] = None,
        source_url: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> Optional[ResearchDocument]:

        doc = self.get_document(document_id)
        if not doc:
            return None
        if title is not None:
            doc.title = title
        if content is not None:
            doc.content = content
        if category is not None:
            doc.category = category
        if source_url is not None:
            doc.source_url = source_url
        if metadata is not None:
            doc.metadata_json = metadata

        self.db.flush()
        self.db.info["kb_corpus_dirty"] = True
        CorpusCache.invalidate(self.db)
        return doc

    def delete_document(self, document_id: int) -> bool:

        doc = self.get_document(document_id)
        if not doc:
            return False
        self.db.delete(doc)
        self.db.flush()
        self.db.info["kb_corpus_dirty"] = True
        CorpusCache.invalidate(self.db)
        return True

    def get_backlinks(self, document_id: int, title: str) -> List[Dict[str, Any]]:

        clean_title = title.strip()
        if not clean_title or len(clean_title) < 2:
            return []
        query_pattern = f"%{clean_title}%"
        docs = (
            self.db.query(ResearchDocument)
            .filter(
                ResearchDocument.id != document_id,
                ResearchDocument.content.ilike(query_pattern),
            )
            .limit(20)
            .all()
        )
        results = []
        for d in docs:
            idx = d.content.lower().find(clean_title.lower())
            start = max(0, idx - 40)
            end = min(len(d.content), idx + len(clean_title) + 60)
            snippet = ("..." if start > 0 else "") + d.content[start:end].replace("\n", " ").strip() + ("..." if end < len(d.content) else "")
            results.append({
                "id": d.id,
                "title": d.title,
                "category": d.category or "General",
                "snippet": snippet,
                "created_at": d.created_at.isoformat() if d.created_at else None,
            })
        return results

    def list_documents(

        self,

        category: Optional[str] = None,

        run_type: Optional[str] = None,

        limit: int = 50,

    ) -> List[ResearchDocument]:

        query = self.db.query(ResearchDocument)

        if category:

            query = query.filter(ResearchDocument.category.ilike(f"%{category}%"))

        if run_type:

            query = query.filter(ResearchDocument.run_type == run_type)

        return query.order_by(ResearchDocument.created_at.desc()).limit(limit).all()

    # ---- chunks ---------------------------------------------------------

    def add_chunk(

        self,

        document_id: int,

        chunk_index: int,

        content: str,

        embedding: Optional[List[float]] = None,

        metadata: Optional[Dict[str, Any]] = None,

    ) -> DocumentChunk:

        chunk = DocumentChunk(

            document_id=document_id,

            chunk_index=chunk_index,

            content=content,

            embedding=embedding,

            metadata_json=metadata or {},

        )

        self.db.add(chunk)

        self.db.flush()

        self.db.info["kb_corpus_dirty"] = True
        CorpusCache.invalidate(self.db)

        return chunk

    def get_chunks_for_document(self, document_id: int) -> List[DocumentChunk]:

        return (

            self.db.query(DocumentChunk)

            .filter(DocumentChunk.document_id == document_id)

            .order_by(DocumentChunk.chunk_index)

            .all()

        )

    def get_all_chunks(self) -> List[DocumentChunk]:

        return self.db.query(DocumentChunk).all()

    def commit(self) -> None:

        corpus_changed = self.db.info.get("kb_corpus_dirty", False)
        self.db.commit()

        self.db.info.pop("kb_corpus_dirty", None)
        if corpus_changed:
            CorpusCache.invalidate(self.db)

    def rollback(self) -> None:
        self.db.rollback()
        self.db.info.pop("kb_corpus_dirty", None)
        CorpusCache.invalidate(self.db)

    def close(self) -> None:

        if self._owns_session:

            self.db.close()


__all__ = ["KnowledgeBaseStore"]
