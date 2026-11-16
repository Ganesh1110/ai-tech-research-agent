import ast
import base64
from html.parser import HTMLParser
import math
from typing import Any, Dict, List, Optional

import feedparser
import httpx
from sqlalchemy import or_

from app.config import settings
import app.database.db as db_module
from app.database.models import GlobalProblem, ResearchItem


class ToolResult:

    def __init__(self, success: bool, data: Any = None, error: Optional[str] = None):

        self.success = success
        self.data = data
        self.error = error

    def to_dict(self) -> Dict[str, Any]:

        return {
            "success": self.success,
            "data": self.data,
            "error": self.error,
        }


class DatabaseTools:

    """Tools for searching the local research database."""

    @staticmethod
    def search_by_keyword(
        keyword: str,
        limit: int = 10,
    ) -> ToolResult:

        try:
            with db_module.SessionLocal() as db:

                terms = [t.strip() for t in keyword.split() if t.strip()]

                if not terms:

                    return ToolResult(success=True, data=[])

                conditions = []

                for term in terms:

                    like = f"%{term}%"

                    conditions.append(

                        or_(

                            ResearchItem.title.ilike(like),

                            ResearchItem.ai_summary.ilike(like),

                            ResearchItem.description.ilike(like),

                        )

                    )

                items = (

                    db.query(ResearchItem)

                    .filter(or_(*conditions))

                    .order_by(ResearchItem.discovered_at.desc())

                    .limit(limit)

                    .all()
                )

                return ToolResult(
                    success=True,
                    data=[
                        {
                            "id": item.id,
                            "title": item.title,
                            "source": item.source,
                            "category": item.ai_category or item.category,
                            "relevance_score": item.relevance_score,
                            "summary": item.ai_summary,
                            "url": item.url,
                        }
                        for item in items
                    ],
                )

        except Exception as error:

            return ToolResult(success=False, error=str(error))

    @staticmethod
    def search_by_category(
        category: str,
        limit: int = 10,
    ) -> ToolResult:

        try:

            with db_module.SessionLocal() as db:

                items = (
                    db.query(ResearchItem)
                    .filter(
                        ResearchItem.ai_category.ilike(f"%{category}%")
                        | ResearchItem.category.ilike(f"%{category}%")
                    )
                    .order_by(
                        ResearchItem.relevance_score.desc()
                    )
                    .limit(limit)
                    .all()
                )

                return ToolResult(
                    success=True,
                    data=[
                        {
                            "id": item.id,
                            "title": item.title,
                            "source": item.source,
                            "category": item.ai_category or item.category,
                            "relevance_score": item.relevance_score,
                            "summary": item.ai_summary,
                            "url": item.url,
                        }
                        for item in items
                    ],
                )

        except Exception as error:

            return ToolResult(success=False, error=str(error))

    @staticmethod
    def get_item_details(item_id: int) -> ToolResult:

        try:

            with db_module.SessionLocal() as db:

                item = (
                    db.query(ResearchItem)
                    .filter(ResearchItem.id == item_id)
                    .first()
                )

                if not item:

                    return ToolResult(
                        success=False,
                        error=f"Item {item_id} not found",
                    )

                return ToolResult(
                    success=True,
                    data={
                        "id": item.id,
                        "title": item.title,
                        "url": item.url,
                        "source": item.source,
                        "category": item.ai_category or item.category,
                        "description": item.description,
                        "summary": item.ai_summary,
                        "relevance_score": item.relevance_score,
                        "technical_value_score": item.technical_value_score,
                        "novelty_score": item.novelty_score,
                        "key_topics": item.key_topics,
                        "technologies": item.technologies,
                        "implementation_ideas": item.implementation_ideas,
                        "limitations": item.limitations,
                        "why_it_matters": None,
                        "published_at": (
                            item.published_at.isoformat()
                            if item.published_at
                            else None
                        ),
                    },
                )

        except Exception as error:

            return ToolResult(success=False, error=str(error))

    @staticmethod
    def list_categories(limit: int = 20) -> ToolResult:

        try:

            with db_module.SessionLocal() as db:

                categories = (
                    db.query(ResearchItem.ai_category)
                    .filter(ResearchItem.ai_category.isnot(None))
                    .distinct()
                    .limit(limit)
                    .all()
                )

                return ToolResult(
                    success=True,
                    data=[c[0] for c in categories if c[0]],
                )

        except Exception as error:

            return ToolResult(success=False, error=str(error))

    @staticmethod
    def top_by_score(
        score_field: str = "relevance_score",
        limit: int = 10,
        category: Optional[str] = None,
    ) -> ToolResult:

        try:

            with db_module.SessionLocal() as db:

                query = db.query(ResearchItem)

                if category:

                    query = query.filter(
                        ResearchItem.ai_category.ilike(f"%{category}%")
                        | ResearchItem.category.ilike(f"%{category}%")
                    )

                items = (
                    query.order_by(getattr(ResearchItem, score_field).desc())
                    .limit(limit)
                    .all()
                )

                return ToolResult(
                    success=True,
                    data=[
                        {
                            "id": item.id,
                            "title": item.title,
                            "source": item.source,
                            "category": item.ai_category or item.category,
                            "score": getattr(item, score_field),
                            "summary": item.ai_summary,
                            "url": item.url,
                        }
                        for item in items
                    ],
                )

        except Exception as error:

            return ToolResult(success=False, error=str(error))


class SearchTools:

    """Tools for real-time live web research using Google, Bing, and multi-engine synthesis."""

    @staticmethod
    def search_google(query: str, limit: int = 5) -> ToolResult:
        """Search Google for live web articles, GitHub repos, technical releases, and documentation."""
        try:
            from app.services.search_engine import SEARCH_ENGINE_SERVICE

            data = SEARCH_ENGINE_SERVICE.search_google(query=query, limit=limit)
            return ToolResult(success=True, data=data)
        except Exception as error:
            return ToolResult(success=False, error=str(error))

    @staticmethod
    def search_bing(query: str, limit: int = 5) -> ToolResult:
        """Search Bing for live technical documentation, architectures, developer discussions, and benchmarks."""
        try:
            from app.services.search_engine import SEARCH_ENGINE_SERVICE

            data = SEARCH_ENGINE_SERVICE.search_bing(query=query, limit=limit)
            return ToolResult(success=True, data=data)
        except Exception as error:
            return ToolResult(success=False, error=str(error))

    @staticmethod
    def search_web(query: str, engine: str = "all", limit: int = 6) -> ToolResult:
        """Search both Google and Bing simultaneously for live technical web research across developer ecosystems."""
        try:
            from app.services.search_engine import SEARCH_ENGINE_SERVICE

            engines = ["google", "bing"] if engine in ("all", "both") else [engine]
            data = SEARCH_ENGINE_SERVICE.search_web(query=query, engines=engines, limit=limit)
            return ToolResult(success=True, data=data)
        except Exception as error:
            return ToolResult(success=False, error=str(error))


class TextExtractParser(HTMLParser):

    """Lightweight HTML parser that extracts text while stripping scripts, styles, and boilerplate."""

    def __init__(self):
        super().__init__()
        self.title = ""
        self._in_title = False
        self._ignore_depth = 0
        self.chunks: List[str] = []
        self._current_chunk: List[str] = []
        self._ignore_tags = {
            "script",
            "style",
            "noscript",
            "svg",
            "nav",
            "footer",
            "header",
            "aside",
        }
        self._block_tags = {
            "p",
            "div",
            "h1",
            "h2",
            "h3",
            "h4",
            "h5",
            "h6",
            "li",
            "tr",
            "section",
            "article",
            "br",
        }

    def handle_starttag(self, tag: str, attrs: List[Any]):
        t = tag.lower()
        if t == "title":
            self._in_title = True
        if t in self._ignore_tags:
            self._ignore_depth += 1
        elif t in self._block_tags:
            self._flush()

    def handle_endtag(self, tag: str):
        t = tag.lower()
        if t == "title":
            self._in_title = False
        if t in self._ignore_tags and self._ignore_depth > 0:
            self._ignore_depth -= 1
        elif t in self._block_tags:
            self._flush()

    def handle_data(self, data: str):
        if self._in_title:
            self.title = (self.title + " " + data.strip()).strip()
        elif self._ignore_depth == 0:
            if data:
                self._current_chunk.append(data)

    def _flush(self):
        if self._current_chunk:
            text = " ".join("".join(self._current_chunk).split())
            if text:
                self.chunks.append(text)
            self._current_chunk = []

    def get_text(self) -> str:
        self._flush()
        return "\n\n".join(self.chunks)


class WebTools:

    """Tools for retrieving and extracting text from web documents."""

    @staticmethod
    def fetch_webpage(url: str, max_chars: int = 4000) -> ToolResult:
        """Fetch and extract clean readable text from a URL, stripping HTML boilerplate."""
        try:
            if not (url.startswith("http://") or url.startswith("https://")):
                return ToolResult(success=False, error="URL must begin with http:// or https://")

            headers = {
                "User-Agent": (
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
                ),
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            }

            with httpx.Client(timeout=15.0, follow_redirects=True, headers=headers) as client:
                response = client.get(url)
                response.raise_for_status()

                parser = TextExtractParser()
                parser.feed(response.text)
                content = parser.get_text()

                if len(content) > max_chars:
                    content = content[:max_chars] + f"\n\n[Content truncated after {max_chars} characters...]"

                return ToolResult(
                    success=True,
                    data={
                        "url": str(response.url),
                        "title": parser.title,
                        "content": content,
                        "length": len(content),
                        "status_code": response.status_code,
                    },
                )
        except Exception as error:
            return ToolResult(success=False, error=str(error))


class GitHubTools:

    """Tools for in-depth inspection of GitHub repositories."""

    @staticmethod
    def inspect_github_repo(repo: str) -> ToolResult:
        """Fetch deep repository metadata and README documentation for a GitHub repository."""
        try:
            clean = repo.strip()
            for prefix in ("https://github.com/", "http://github.com/", "github.com/"):
                if clean.startswith(prefix):
                    clean = clean[len(prefix):]
                    break
            clean = clean.strip("/")
            parts = [p for p in clean.split("/") if p]
            if len(parts) < 2:
                return ToolResult(
                    success=False,
                    error=f"Invalid repository format '{repo}'. Expected 'owner/repo'.",
                )
            owner, repo_name = parts[0], parts[1]

            headers = {
                "Accept": "application/vnd.github+json",
                "User-Agent": "AI-Tech-Research-Agent",
                "X-GitHub-Api-Version": "2022-11-28",
            }
            if getattr(settings, "GITHUB_TOKEN", None):
                headers["Authorization"] = f"Bearer {settings.GITHUB_TOKEN}"

            with httpx.Client(timeout=20.0, headers=headers) as client:
                repo_res = client.get(f"https://api.github.com/repos/{owner}/{repo_name}")
                repo_res.raise_for_status()
                repo_info = repo_res.json()

                readme_text = ""
                readme_headers = dict(headers)
                readme_headers["Accept"] = "application/vnd.github.raw+json"
                readme_res = client.get(
                    f"https://api.github.com/repos/{owner}/{repo_name}/readme",
                    headers=readme_headers,
                )
                if readme_res.status_code == 200:
                    readme_text = readme_res.text
                elif readme_res.status_code != 404:
                    try:
                        json_res = client.get(
                            f"https://api.github.com/repos/{owner}/{repo_name}/readme",
                            headers=headers,
                        )
                        if json_res.status_code == 200:
                            content_b64 = json_res.json().get("content", "")
                            if content_b64:
                                readme_text = base64.b64decode(content_b64).decode("utf-8", errors="replace")
                    except Exception:
                        pass

                if len(readme_text) > 4000:
                    readme_text = readme_text[:4000] + "\n\n[README truncated...]"

                return ToolResult(
                    success=True,
                    data={
                        "full_name": repo_info.get("full_name", f"{owner}/{repo_name}"),
                        "description": repo_info.get("description") or "",
                        "stars": repo_info.get("stargazers_count", 0),
                        "forks": repo_info.get("forks_count", 0),
                        "open_issues": repo_info.get("open_issues_count", 0),
                        "language": repo_info.get("language") or "",
                        "topics": repo_info.get("topics", []),
                        "license": (repo_info.get("license") or {}).get("name") if repo_info.get("license") else None,
                        "html_url": repo_info.get("html_url", f"https://github.com/{owner}/{repo_name}"),
                        "readme": readme_text,
                    },
                )
        except Exception as error:
            return ToolResult(success=False, error=str(error))

    @staticmethod
    def search_github_repos(
        query: str,
        sort: str = "stars",
        order: str = "desc",
        limit: int = 10,
    ) -> ToolResult:
        """Search GitHub for repositories (most starred, trending AI agents, MCP servers)."""
        try:
            limit = max(1, min(limit, 30))
            headers = {
                "Accept": "application/vnd.github+json",
                "User-Agent": "AI-Tech-Research-Agent",
                "X-GitHub-Api-Version": "2022-11-28",
            }
            if getattr(settings, "GITHUB_TOKEN", None):
                headers["Authorization"] = f"Bearer {settings.GITHUB_TOKEN}"

            params = {
                "q": query,
                "sort": sort,
                "order": order,
                "per_page": limit,
            }

            with httpx.Client(timeout=20.0, headers=headers) as client:
                res = client.get("https://api.github.com/search/repositories", params=params)
                res.raise_for_status()
                data = res.json()

                items = []
                for repo in data.get("items", []):
                    items.append({
                        "full_name": repo.get("full_name"),
                        "description": repo.get("description") or "",
                        "url": repo.get("html_url"),
                        "stars": repo.get("stargazers_count", 0),
                        "forks": repo.get("forks_count", 0),
                        "language": repo.get("language") or "",
                        "topics": repo.get("topics", []),
                        "updated_at": repo.get("updated_at"),
                    })

                return ToolResult(success=True, data=items)
        except Exception as error:
            return ToolResult(success=False, error=str(error))


class ArxivTools:

    """Tools for searching academic preprints on arXiv."""

    @staticmethod
    def search_arxiv(query: str, limit: int = 5) -> ToolResult:
        """Search arXiv for live research papers, authors, abstracts, and submission dates."""
        try:
            limit = max(1, min(limit, 25))
            formatted_query = query.strip()
            if ":" not in formatted_query:
                formatted_query = f"all:{formatted_query}"

            with httpx.Client(timeout=30.0) as client:
                response = client.get(
                    "https://export.arxiv.org/api/query",
                    params={
                        "search_query": formatted_query,
                        "start": 0,
                        "max_results": limit,
                        "sortBy": "relevance",
                        "sortOrder": "descending",
                    },
                )
                response.raise_for_status()

                feed = feedparser.parse(response.content)
                papers = []
                for entry in feed.entries:
                    cleaned_authors = []
                    for a in entry.get("authors", []):
                        if hasattr(a, "name"):
                            cleaned_authors.append(a.name)
                        elif isinstance(a, dict) and "name" in a:
                            cleaned_authors.append(a["name"])

                    papers.append({
                        "title": entry.title.replace("\n", " ").strip() if hasattr(entry, "title") else "",
                        "url": entry.link if hasattr(entry, "link") else "",
                        "abstract": entry.get("summary", "").replace("\n", " ").strip(),
                        "authors": cleaned_authors,
                        "published": entry.get("published", ""),
                    })

                return ToolResult(success=True, data=papers)
        except Exception as error:
            return ToolResult(success=False, error=str(error))


class CustomerPainTools:

    """Tools for querying customer pain points and complaints from the problem radar."""

    @staticmethod
    def find_customer_pain_points(
        keyword: str,
        domain: Optional[str] = None,
        limit: int = 5,
    ) -> ToolResult:
        """Search global customer complaints, unmet needs, and severity scores."""
        try:
            with db_module.SessionLocal() as db:
                query = db.query(GlobalProblem)
                if domain and domain.strip():
                    query = query.filter(GlobalProblem.category.ilike(f"%{domain.strip()}%"))

                terms = [t.strip() for t in keyword.split() if t.strip()]
                if terms:
                    conditions = []
                    for term in terms:
                        like = f"%{term}%"
                        conditions.append(
                            or_(
                                GlobalProblem.title.ilike(like),
                                GlobalProblem.description.ilike(like),
                                GlobalProblem.category.ilike(like),
                            )
                        )
                    query = query.filter(or_(*conditions))

                problems = (
                    query.order_by(GlobalProblem.composite_pain_score.desc())
                    .limit(max(1, min(limit, 50)))
                    .all()
                )

                return ToolResult(
                    success=True,
                    data=[
                        {
                            "id": p.id,
                            "title": p.title,
                            "description": p.description,
                            "category": p.category,
                            "source": p.source,
                            "source_url": p.source_url,
                            "composite_pain_score": p.composite_pain_score,
                            "severity_score": p.severity_score,
                            "frequency_score": p.frequency_score,
                            "sentiment_quotes": p.sentiment_quotes or [],
                            "suggested_tech_stack": p.suggested_tech_stack or [],
                        }
                        for p in problems
                    ],
                )
        except Exception as error:
            return ToolResult(success=False, error=str(error))


SAFE_MATH_FUNCTIONS = {
    "abs": abs,
    "round": round,
    "min": min,
    "max": max,
    "sum": sum,
    "pow": pow,
    "sqrt": math.sqrt,
    "log": math.log,
    "log10": math.log10,
    "ceil": math.ceil,
    "floor": math.floor,
}

SAFE_MATH_NAMES = {
    "pi": math.pi,
    "e": math.e,
}


def safe_eval_math(expr: str) -> Any:
    """Evaluate a mathematical expression safely using Python AST."""
    cleaned = expr.strip()
    if not cleaned:
        raise ValueError("Expression is empty")
    if len(cleaned) > 500:
        raise ValueError("Expression exceeds maximum length of 500 characters")

    parsed = ast.parse(cleaned, mode="eval")

    def _eval(node):
        if isinstance(node, ast.Expression):
            return _eval(node.body)
        elif isinstance(node, ast.Constant):
            if isinstance(node.value, (int, float)):
                return node.value
            raise ValueError(f"Unsupported constant type: {type(node.value).__name__}")
        elif isinstance(node, ast.Name):
            if node.id in SAFE_MATH_NAMES:
                return SAFE_MATH_NAMES[node.id]
            raise ValueError(f"Undefined identifier: {node.id}")
        elif isinstance(node, ast.BinOp):
            left = _eval(node.left)
            right = _eval(node.right)
            if isinstance(node.op, ast.Add):
                return left + right
            elif isinstance(node.op, ast.Sub):
                return left - right
            elif isinstance(node.op, ast.Mult):
                return left * right
            elif isinstance(node.op, ast.Div):
                return left / right
            elif isinstance(node.op, ast.FloorDiv):
                return left // right
            elif isinstance(node.op, ast.Mod):
                return left % right
            elif isinstance(node.op, ast.Pow):
                if right > 1000:
                    raise ValueError("Exponent exceeds 1000")
                return left ** right
            raise ValueError(f"Unsupported operator: {type(node.op).__name__}")
        elif isinstance(node, ast.UnaryOp):
            operand = _eval(node.operand)
            if isinstance(node.op, ast.UAdd):
                return +operand
            elif isinstance(node.op, ast.USub):
                return -operand
            raise ValueError(f"Unsupported unary operator: {type(node.op).__name__}")
        elif isinstance(node, ast.Call):
            if not isinstance(node.func, ast.Name):
                raise ValueError("Only direct function calls are allowed")
            func_name = node.func.id
            if func_name not in SAFE_MATH_FUNCTIONS:
                raise ValueError(f"Function '{func_name}' is not permitted")
            args = [_eval(a) for a in node.args]
            return SAFE_MATH_FUNCTIONS[func_name](*args)
        elif isinstance(node, (ast.List, ast.Tuple)):
            evaluated_elts = [_eval(elt) for elt in node.elts]
            return evaluated_elts if isinstance(node, ast.List) else tuple(evaluated_elts)
        else:
            raise ValueError(f"Unsupported syntax: {type(node).__name__}")

    return _eval(parsed)


class MathTools:

    """Deterministic arithmetic and formula calculator preventing LLM calculation hallucinations."""

    @staticmethod
    def calculate_formula(expression: str) -> ToolResult:
        """Safely evaluate an arithmetic formula or numeric projection."""
        try:
            result = safe_eval_math(expression)
            return ToolResult(
                success=True,
                data={
                    "expression": expression.strip(),
                    "result": result,
                },
            )
        except Exception as error:
            return ToolResult(success=False, error=f"Evaluation failed: {str(error)}")


class ToolRegistry:

    """Registry of available tools for the agent."""

    def __init__(self):

        self.tools: Dict[str, Any] = {
            "search_by_keyword": DatabaseTools.search_by_keyword,
            "search_by_category": DatabaseTools.search_by_category,
            "get_item_details": DatabaseTools.get_item_details,
            "list_categories": DatabaseTools.list_categories,
            "top_by_score": DatabaseTools.top_by_score,
            "search_google": SearchTools.search_google,
            "search_bing": SearchTools.search_bing,
            "search_web": SearchTools.search_web,
            "fetch_webpage": WebTools.fetch_webpage,
            "inspect_github_repo": GitHubTools.inspect_github_repo,
            "search_github_repos": GitHubTools.search_github_repos,
            "search_arxiv": ArxivTools.search_arxiv,
            "find_customer_pain_points": CustomerPainTools.find_customer_pain_points,
            "calculate_formula": MathTools.calculate_formula,
        }

    def get_tool(self, name: str) -> Any:
        if name in self.tools:
            return self.tools[name]
        if name.startswith("mcp_"):
            from app.services.mcp_client import McpClientService
            def _mcp_tool_wrapper(**kwargs):
                service = McpClientService()
                res = service.execute_tool(name, kwargs)
                text_content = "\n".join(c.get("text", "") for c in res.get("content", []))
                return ToolResult(
                    success=not res.get("isError", False),
                    data=text_content,
                    error=text_content if res.get("isError") else None,
                )
            return _mcp_tool_wrapper
        return None

    def list_tool_names(self) -> List[str]:
        names = list(self.tools.keys())
        try:
            from app.services.mcp_client import McpClientService
            mcp_service = McpClientService()
            for s in mcp_service.list_servers():
                if s.get("enabled", True):
                    for t in s.get("tools", []):
                        names.append(t["name"])
        except Exception:
            pass
        return names

    def describe_tools(self) -> str:
        descriptions = {
            "search_by_keyword": (
                "Search research items by keyword in title, summary, or description. "
                "Arguments: keyword (str), limit (int, default 10)"
            ),
            "search_by_category": (
                "Search research items by category. "
                "Arguments: category (str), limit (int, default 10)"
            ),
            "get_item_details": (
                "Get full details of a specific research item by ID. "
                "Arguments: item_id (int)"
            ),
            "list_categories": (
                "List all available research categories. "
                "Arguments: limit (int, default 20)"
            ),
            "top_by_score": (
                "Get top research items by a score field. "
                "Arguments: score_field (str, default 'relevance_score'), limit (int, default 10), category (str, optional)"
            ),
            "search_google": (
                "Search Google for real-time live web articles, GitHub repos, technical releases, and documentation. "
                "Arguments: query (str), limit (int, default 5)"
            ),
            "search_bing": (
                "Search Bing for real-time live technical documentation, architectures, developer discussions, and benchmarks. "
                "Arguments: query (str), limit (int, default 5)"
            ),
            "search_web": (
                "Search both Google and Bing simultaneously for live technical web research across developer ecosystems. "
                "Arguments: query (str), engine (str, 'all'|'google'|'bing', default 'all'), limit (int, default 6)"
            ),
            "fetch_webpage": (
                "Fetch and extract clean readable text from any live webpage or documentation URL, stripping boilerplate HTML, navigation, and ads. "
                "Arguments: url (str), max_chars (int, default 4000)"
            ),
            "inspect_github_repo": (
                "Deeply inspect a GitHub repository to get stars, forks, open issues, primary language, topics, and its README content. "
                "Arguments: repo (str, e.g. 'owner/repo' or GitHub URL)"
            ),
            "search_github_repos": (
                "Search GitHub for repositories (most starred, trending AI agents, MCP servers). "
                "Arguments: query (str), sort (str, 'stars'|'updated'|'forks', default 'stars'), limit (int, default 10)"
            ),
            "search_arxiv": (
                "Search arXiv for live academic research papers, preprint titles, authors, published dates, and research abstracts. "
                "Arguments: query (str), limit (int, default 5)"
            ),
            "find_customer_pain_points": (
                "Query global real-world customer complaints, unmet needs, pain severity scores, and sentiment from the problem radar database. "
                "Arguments: keyword (str), domain (str, optional), limit (int, default 5)"
            ),
            "calculate_formula": (
                "Safely evaluate a mathematical formula or numerical projection (e.g. TAM calculations, MRR, latency conversion, percentages). "
                "Arguments: expression (str)"
            ),
        }

        # Dynamically append active MCP tools
        try:
            from app.services.mcp_client import McpClientService
            mcp_service = McpClientService()
            for s in mcp_service.list_servers():
                if s.get("enabled", True):
                    for t in s.get("tools", []):
                        descriptions[t["name"]] = f"[MCP - {s['name']}] {t.get('description', '')}"
        except Exception:
            pass

        lines = ["Available tools:"]
        for name in self.list_tool_names():
            desc = descriptions.get(name, f"Execute tool {name}")
            lines.append(f"- {name}: {desc}")

        return "\n".join(lines)


TOOL_REGISTRY = ToolRegistry()
