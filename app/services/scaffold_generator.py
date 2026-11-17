"""Staged Code Scaffolding Engine — Blueprint to Local Disk & ZIP Generator.

Transforms Product Lab Blueprints into ready-to-run, decoupled full-stack projects:
1. Multi-service Docker Compose and environment configurations.
2. Production-grade FastAPI backend with CORS, Pydantic models, and mock route handlers.
3. React + Vite frontend dashboard connected to the backend API.
4. One-line developer startup script (run.sh).
"""

from __future__ import annotations

import io
import json
import logging
import os
import re
import stat
import zipfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)


def slugify_name(name: str) -> str:
    """Normalize a project name into a filesystem-safe directory slug."""
    clean = re.sub(r"[^a-zA-Z0-9]+", "-", name.lower()).strip("-")
    return clean or "blueprint-app"


class ScaffoldGenerator:
    """Generates structured, multi-tier codebases from a ProductBlueprint."""

    def __init__(self, workspace_root: Optional[str] = None):
        self.workspace_root = Path(workspace_root or os.getcwd()).resolve()
        self.default_scaffolds_dir = self.workspace_root / "scaffolds"

    def build_file_manifest(self, blueprint_dict: Dict[str, Any]) -> Dict[str, str]:
        """Synthesize all template files for a given blueprint specification."""
        name = blueprint_dict.get("name") or "Autonomous Solution"
        tagline = blueprint_dict.get("tagline") or "Full-stack AI Platform"
        arch_summary = blueprint_dict.get("architecture_summary") or "Decoupled microservice architecture with FastAPI and React."
        tech_stack = blueprint_dict.get("tech_stack") or {}
        api_spec = blueprint_dict.get("api_spec_outline") or []
        roadmap = blueprint_dict.get("mvp_roadmap") or [
            "Phase 1: Environment and container setup",
            "Phase 2: Core domain endpoints and schemas",
            "Phase 3: Interactive user interface integration",
            "Phase 4: Automated tests and telemetry",
        ]

        slug = slugify_name(name)
        frontend_tech = tech_stack.get("frontend", "React + Vite")
        backend_tech = tech_stack.get("backend", "FastAPI")
        ai_engine = tech_stack.get("ai_engine", tech_stack.get("ai", "Local Ollama"))

        # 1. README.md
        api_rows = ""
        if api_spec:
            for ep in api_spec:
                if isinstance(ep, dict):
                    m = ep.get("method", "GET").upper()
                    p = ep.get("path", "/")
                    d = ep.get("desc", ep.get("description", "Endpoint handler"))
                else:
                    parts = str(ep).strip().split(maxsplit=1)
                    if len(parts) >= 2 and parts[0].upper() in ("GET", "POST", "PUT", "DELETE", "PATCH"):
                        m = parts[0].upper()
                        p = parts[1]
                        d = "Endpoint handler"
                    else:
                        m = "GET"
                        p = str(ep)
                        d = "Endpoint handler"
                api_rows += f"| `{m}` | `{p}` | {d} |\n"
        else:
            api_rows = (
                "| `GET` | `/health` | Service health status |\n"
                "| `GET` | `/api/v1/items` | List domain items |\n"
                "| `POST` | `/api/v1/items` | Create new domain item |\n"
                "| `GET` | `/api/v1/items/{id}` | Retrieve specific item |\n"
            )

        roadmap_items = "\n".join(f"- [ ] {step}" for step in roadmap)

        readme_content = f"""# {name}

> {tagline}

Generated automatically by **Antigravity Product Lab** scaffolding engine.

---

## 🏛️ Architecture Overview

{arch_summary}

### Technology Stack
- **Frontend**: {frontend_tech}
- **Backend API**: {backend_tech}
- **AI Intelligence**: {ai_engine}
- **Containerization**: Docker & Docker Compose

---

## 🚀 Quickstart Guide

### Option A: Local Dev (1-Line Startup Script)
```bash
# Make script executable and launch both frontend and backend
chmod +x ./run.sh
./run.sh
```

### Option B: Docker Compose
```bash
# Build and run containers
docker compose up --build
```
- **Frontend Dashboard**: [http://localhost:3000](http://localhost:3000)
- **Backend API Docs**: [http://localhost:8000/docs](http://localhost:8000/docs)
- **API Health Check**: [http://localhost:8000/health](http://localhost:8000/health)

---

## 🔌 API Specification Outline

| Method | Endpoint | Description |
|---|---|---|
{api_rows}

---

## 🗺️ MVP Roadmap Checklist

{roadmap_items}
"""

        # 2. docker-compose.yml
        docker_compose_content = f"""version: '3.8'

services:
  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile
    restart: unless-stopped
    ports:
      - "8000:8000"
    environment:
      - PORT=8000
      - ENVIRONMENT=production
      - OLLAMA_BASE_URL=http://host.docker.internal:11434
    volumes:
      - ./backend:/app
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8000/health"]
      interval: 10s
      timeout: 5s
      retries: 3

  frontend:
    build:
      context: ./frontend
      dockerfile: Dockerfile
    restart: unless-stopped
    ports:
      - "3000:3000"
    environment:
      - VITE_API_URL=http://localhost:8000
    depends_on:
      - backend
"""

        # 3. .env.example & .env
        env_content = f"""# Global Configuration for {name}
PROJECT_NAME={name}
ENVIRONMENT=development
PORT=8000
VITE_API_URL=http://localhost:8000
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3.1:8b
DATABASE_URL=sqlite:///./app_data.db
"""

        # 4. run.sh
        run_sh_content = f"""#!/usr/bin/env bash
# ==============================================================================
# 🚀 1-Line Startup Script for {name}
# ==============================================================================
set -e

DIR="$( cd "$( dirname "${{BASH_SOURCE[0]}}" )" >/dev/null 2>&1 && pwd )"
cd "$DIR"

echo "✨ Starting {name} ({slug})..."

if [ "$1" == "docker" ]; then
    echo "🐳 Launching via Docker Compose..."
    docker compose up --build
    exit 0
fi

# Ensure .env exists
if [ ! -f .env ]; then
    cp .env.example .env
    echo "📝 Created .env from .env.example"
fi

# Backend setup
echo "📦 Setting up Python backend..."
cd "$DIR/backend"
if [ ! -d ".venv" ]; then
    python3 -m venv .venv
fi
source .venv/bin/activate
pip install -q -r requirements.txt

# Start backend in background
echo "⚡ Launching FastAPI backend on http://localhost:8000..."
uvicorn main:app --reload --port 8000 &
BACKEND_PID=$!

# Trap signals for graceful shutdown
trap "echo '🛑 Stopping servers...'; kill $BACKEND_PID 2>/dev/null; exit 0" SIGINT SIGTERM EXIT

# Frontend setup
echo "📦 Setting up React frontend..."
cd "$DIR/frontend"
if [ ! -d "node_modules" ]; then
    npm install
fi

echo "🌐 Launching React dashboard on http://localhost:3000..."
npm run dev -- --port 3000
"""

        # 5. backend/requirements.txt
        backend_reqs = """fastapi>=0.110.0
uvicorn[standard]>=0.28.0
pydantic>=2.6.0
python-dotenv>=1.0.0
httpx>=0.27.0
"""

        # 6. backend/Dockerfile
        backend_dockerfile = """FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
"""

        # 7. backend/config.py
        backend_config = f"""import os
from dotenv import load_dotenv

load_dotenv()

PROJECT_NAME = os.getenv("PROJECT_NAME", "{name}")
PORT = int(os.getenv("PORT", 8000))
ENVIRONMENT = os.getenv("ENVIRONMENT", "development")
OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./app_data.db")
"""

        # 8. backend/models.py
        backend_models = f"""\"\"\"Domain Pydantic Models for {name}.\"\"\"

from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field
from datetime import datetime

class HealthStatus(BaseModel):
    status: str = "healthy"
    service: str = "{name}"
    timestamp: str = Field(default_factory=lambda: datetime.utcnow().isoformat())

class DomainItem(BaseModel):
    id: int
    title: str
    description: str
    status: str = "active"
    metadata: Dict[str, Any] = Field(default_factory=dict)

class CreateItemRequest(BaseModel):
    title: str
    description: str
    metadata: Optional[Dict[str, Any]] = None
"""

        # 9. backend/main.py
        custom_routes_code = ""
        if api_spec:
            for i, ep in enumerate(api_spec):
                if isinstance(ep, dict):
                    method = ep.get("method", "GET").lower()
                    path = ep.get("path", f"/api/custom_{i}")
                    desc = ep.get("desc", ep.get("description", "Custom route handler"))
                else:
                    parts = str(ep).strip().split(maxsplit=1)
                    if len(parts) >= 2 and parts[0].upper() in ("GET", "POST", "PUT", "DELETE", "PATCH"):
                        method = parts[0].lower()
                        path = parts[1]
                        desc = f"Handler for {path}"
                    else:
                        method = "get"
                        path = str(ep) if str(ep).startswith("/") else f"/api/custom_{i}"
                        desc = "Custom route handler"
                func_name = re.sub(r"[^a-zA-Z0-9_]+", "_", path.strip("/")).strip("_") or f"route_{i}"
                if method == "post":
                    custom_routes_code += f"""
@app.post("{path}")
def handle_{func_name}(payload: Dict[str, Any] = None):
    \"\"\"{desc}\"\"\"
    return {{"endpoint": "{path}", "status": "processed", "received": payload or {{}}, "message": "{desc}"}}
"""
                else:
                    custom_routes_code += f"""
@app.get("{path}")
def handle_{func_name}():
    \"\"\"{desc}\"\"\"
    return {{"endpoint": "{path}", "status": "success", "message": "{desc}"}}
"""
        else:
            custom_routes_code = """
@app.get("/api/v1/items")
def list_items():
    \"\"\"List sample domain items.\"\"\"
    return [
        {"id": 1, "title": "First Project Asset", "description": "Auto-scaffolded sample data.", "status": "active"},
        {"id": 2, "title": "Integration Pipeline", "description": "Ready for pipeline integration.", "status": "pending"},
    ]

@app.post("/api/v1/items")
def create_item(item: CreateItemRequest):
    \"\"\"Create a domain item.\"\"\"
    return {"id": 3, "title": item.title, "description": item.description, "status": "created"}
"""

        backend_main = f"""\"\"\"FastAPI Application Gateway for {name}.\"\"\"

from typing import Dict, Any, List
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from config import PROJECT_NAME
from models import HealthStatus, DomainItem, CreateItemRequest

app = FastAPI(
    title=PROJECT_NAME,
    version="1.0.0",
    description="{tagline}",
)

# Enable CORS for local Vite development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:5173", "*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health", response_model=HealthStatus)
def health_check():
    \"\"\"Service health check endpoint.\"\"\"
    return HealthStatus()
{custom_routes_code}
"""

        # 10. frontend/package.json
        frontend_pkg = f"""{{
  "name": "{slug}-frontend",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "scripts": {{
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  }},
  "dependencies": {{
    "react": "^18.2.0",
    "react-dom": "^18.2.0"
  }},
  "devDependencies": {{
    "@vitejs/plugin-react": "^4.2.1",
    "vite": "^5.2.0"
  }}
}}
"""

        # 11. frontend/vite.config.js
        frontend_vite_cfg = """import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
      '/health': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      }
    }
  }
})
"""

        # 12. frontend/index.html
        frontend_html = f"""<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>{name}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
"""

        # 13. frontend/Dockerfile
        frontend_dockerfile = """FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

EXPOSE 3000

CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "3000"]
"""

        # 14. frontend/src/index.css
        frontend_css = """* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

body {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  background-color: #0d1117;
  color: #e6edf3;
  line-height: 1.5;
}

.container {
  max-width: 1000px;
  margin: 0 auto;
  padding: 2rem 1rem;
}

.card {
  background: #161b22;
  border: 1px solid #30363d;
  border-radius: 8px;
  padding: 1.25rem;
  margin-bottom: 1.25rem;
}

.btn {
  background: #238636;
  color: #fff;
  border: none;
  padding: 0.5rem 1rem;
  border-radius: 6px;
  cursor: pointer;
  font-weight: 600;
  transition: opacity 0.15s;
}

.btn:hover {
  opacity: 0.9;
}

.badge {
  display: inline-block;
  padding: 0.2rem 0.6rem;
  border-radius: 9999px;
  font-size: 0.75rem;
  font-weight: 600;
}

.badge-green { background: #23863633; color: #3fb950; }
.badge-red { background: #da363333; color: #f85149; }
.badge-purple { background: #8957e533; color: #a371f7; }
"""

        # 15. frontend/src/main.jsx
        frontend_main = """import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
"""

        # 16. frontend/src/App.jsx
        frontend_app = f"""import React, {{ useState, useEffect }} from 'react'

export default function App() {{
  const [health, setHealth] = useState(null)
  const [checking, setChecking] = useState(false)
  const [testOutput, setTestOutput] = useState(null)

  const checkHealth = async () => {{
    setChecking(true)
    try {{
      const res = await fetch('/health')
      const data = await res.json()
      setHealth(data)
    }} catch (err) {{
      setHealth({{ status: 'offline', error: err.message }})
    }} finally {{
      setChecking(false)
    }}
  }}

  const runApiTest = async () => {{
    try {{
      const res = await fetch('/health')
      const data = await res.json()
      setTestOutput(JSON.stringify(data, null, 2))
    }} catch (err) {{
      setTestOutput('Error calling backend: ' + err.message)
    }}
  }}

  useEffect(() => {{
    checkHealth()
  }}, [])

  return (
    <div className="container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 700 }}>{name}</h1>
          <p style={{ color: '#8b949e', marginTop: '0.25rem' }}>{tagline}</p>
        </div>
        <span className={{health?.status === 'healthy' ? 'badge badge-green' : 'badge badge-red'}}>
          {{health?.status === 'healthy' ? '● Backend Online' : '○ Backend Disconnected'}}
        </span>
      </div>

      <div className="card">
        <h2 style={{ fontSize: '1.1rem', marginBottom: '0.5rem' }}>Architecture Blueprint</h2>
        <p style={{ color: '#8b949e', fontSize: '0.9rem' }}>{arch_summary}</p>
      </div>

      <div className="card">
        <h2 style={{ fontSize: '1.1rem', marginBottom: '0.75rem' }}>Interactive API Gateway Test</h2>
        <button className="btn" onClick={{runApiTest}} disabled={{checking}}>
          {{checking ? 'Pinging API...' : '⚡ Test /health Gateway'}}
        </button>
        {{testOutput && (
          <pre style={{ marginTop: '0.75rem', background: '#0d1117', padding: '0.75rem', borderRadius: '6px', fontSize: '0.85rem', color: '#58a6ff' }}>
            {{testOutput}}
          </pre>
        )}}
      </div>

      <div className="card">
        <h2 style={{ fontSize: '1.1rem', marginBottom: '0.5rem' }}>Implementation Roadmap</h2>
        <ul style={{ paddingLeft: '1.25rem', color: '#8b949e', fontSize: '0.9rem' }}>
          {chr(10).join(f"          <li key='{i}'>{step}</li>" for i, step in enumerate(roadmap))}
        </ul>
      </div>
    </div>
  )
}}
"""

        manifest = {
            "README.md": readme_content,
            "docker-compose.yml": docker_compose_content,
            ".env.example": env_content,
            ".env": env_content,
            "run.sh": run_sh_content,
            "backend/requirements.txt": backend_reqs,
            "backend/Dockerfile": backend_dockerfile,
            "backend/config.py": backend_config,
            "backend/models.py": backend_models,
            "backend/main.py": backend_main,
            "frontend/package.json": frontend_pkg,
            "frontend/vite.config.js": frontend_vite_cfg,
            "frontend/index.html": frontend_html,
            "frontend/Dockerfile": frontend_dockerfile,
            "frontend/src/index.css": frontend_css,
            "frontend/src/main.jsx": frontend_main,
            "frontend/src/App.jsx": frontend_app,
        }
        return manifest

    def generate_zip_bytes(self, blueprint_dict: Dict[str, Any]) -> io.BytesIO:
        """Create an in-memory ZIP archive of the complete scaffold."""
        manifest = self.build_file_manifest(blueprint_dict)
        slug = slugify_name(blueprint_dict.get("name") or "blueprint-app")

        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
            for rel_path, content in manifest.items():
                archive_path = f"{slug}/{rel_path}"
                zf.writestr(archive_path, content)
        buf.seek(0)
        return buf

    def scaffold_to_disk(
        self,
        blueprint_dict: Dict[str, Any],
        custom_target_dir: Optional[str] = None,
        overwrite: bool = True,
    ) -> Dict[str, Any]:
        """Write all scaffold files to local disk under workspace/scaffolds/<slug>/."""
        name = blueprint_dict.get("name") or "blueprint-app"
        slug = slugify_name(name)

        if custom_target_dir:
            target_path = Path(custom_target_dir).resolve()
        else:
            target_path = (self.default_scaffolds_dir / slug).resolve()

        # Security check: Ensure target_path is within workspace boundaries
        try:
            target_path.relative_to(self.workspace_root)
        except ValueError:
            raise ValueError(f"Target path {target_path} is outside workspace boundary {self.workspace_root}")

        target_path.mkdir(parents=True, exist_ok=True)
        manifest = self.build_file_manifest(blueprint_dict)
        created_files: List[str] = []

        for rel_path, content in manifest.items():
            dest = target_path / rel_path
            dest.parent.mkdir(parents=True, exist_ok=True)
            if dest.exists() and not overwrite:
                continue

            with open(dest, "w", encoding="utf-8") as f:
                f.write(content)

            # Make run.sh executable
            if rel_path == "run.sh":
                try:
                    current_stat = os.stat(dest)
                    os.chmod(dest, current_stat.st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
                except Exception as e:
                    logger.debug("Failed to set chmod +x on %s: %s", dest, e)

            created_files.append(str(dest.relative_to(self.workspace_root)))

        rel_dir = str(target_path.relative_to(self.workspace_root))
        run_cmd = f"cd {rel_dir} && ./run.sh"

        return {
            "success": True,
            "slug": slug,
            "target_dir": rel_dir,
            "absolute_path": str(target_path),
            "files_created": created_files,
            "total_files": len(created_files),
            "run_command": run_cmd,
            "message": f"Successfully scaffolded {len(created_files)} files into {rel_dir}/",
        }
