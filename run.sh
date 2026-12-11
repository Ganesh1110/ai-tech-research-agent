#!/usr/bin/env bash
# ==============================================================================
# AI Tech Research Agent - Unified Fullstack Launcher (FE + BE)
# ==============================================================================

set -e

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_ROOT"

# Terminal colors
CYAN='\033[0;36m'
GREEN='\033[0;32m'
AMBER='\033[0;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

echo -e "${CYAN}===================================================================${NC}"
echo -e "${CYAN}       AI Tech Research Agent - Starting Fullstack Application     ${NC}"
echo -e "${CYAN}===================================================================${NC}"

# 1. Environment check
if [ ! -f ".env" ] && [ -f ".env.example" ]; then
    echo -e "${AMBER}⚠️  .env file not found. Creating from .env.example...${NC}"
    cp .env.example .env
fi

# 2. Virtual environment detection
if [ -f ".venv/bin/python" ]; then
    PYTHON_BIN=".venv/bin/python"
elif command -v python3 &>/dev/null; then
    PYTHON_BIN="python3"
else
    echo -e "${RED}❌ Error: Python 3 was not found. Please setup virtual environment (.venv).${NC}"
    exit 1
fi

# 3. Check frontend dependencies
if [ ! -d "frontend/node_modules" ]; then
    echo -e "${AMBER}📦 Frontend node_modules not detected. Installing dependencies...${NC}"
    (cd frontend && npm install)
fi

# Cleanup handler for graceful shutdown on Ctrl+C (SIGINT/SIGTERM)
cleanup() {
    echo -e "\n${AMBER}🛑 Shutting down backend and frontend services...${NC}"
    if [ -n "$BACKEND_PID" ] && kill -0 "$BACKEND_PID" 2>/dev/null; then
        kill "$BACKEND_PID" 2>/dev/null || true
    fi
    if [ -n "$FRONTEND_PID" ] && kill -0 "$FRONTEND_PID" 2>/dev/null; then
        kill "$FRONTEND_PID" 2>/dev/null || true
    fi
    wait 2>/dev/null || true
    echo -e "${GREEN}✓ All services stopped cleanly.${NC}"
    exit 0
}

trap cleanup SIGINT SIGTERM EXIT

# 4. Start Backend Server (FastAPI / Uvicorn on :8220)
echo -e "${GREEN}🚀 Starting Backend API on http://localhost:8220 ...${NC}"
"$PYTHON_BIN" -m uvicorn app.api.server:app --reload --workers 1 --port 8220 --host 0.0.0.0 > backend.log 2>&1 &
BACKEND_PID=$!

# Wait briefly for backend port to initialize
sleep 1.5

# 5. Start Frontend Dev Server (Vite on :5173)
echo -e "${GREEN}⚡ Starting Frontend UI on http://localhost:5173 ...${NC}"
(cd frontend && npm run dev > frontend.log 2>&1) &
FRONTEND_PID=$!

echo -e "${CYAN}-------------------------------------------------------------------${NC}"
echo -e "${GREEN}✓ Application is up and running!${NC}"
echo -e "  🌐 Frontend Dashboard: ${CYAN}http://localhost:5173${NC}"
echo -e "  📡 Backend API Server: ${CYAN}http://localhost:8220${NC}"
echo -e "  📚 API Documentation:  ${CYAN}http://localhost:8220/docs${NC}"
echo -e "${CYAN}-------------------------------------------------------------------${NC}"
echo -e "${AMBER}Services running in background. Check backend.log and frontend.log for output.${NC}\n"
