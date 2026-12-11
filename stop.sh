#!/usr/bin/env bash
# ==============================================================================
# AI Tech Research Agent - Stop Script
# Stops both frontend and backend services gracefully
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
echo -e "${CYAN}       AI Tech Research Agent - Stopping Services              ${NC}"
echo -e "${CYAN}===================================================================${NC}"

# Kill backend (uvicorn on port 8000)
if [ -n "$BACKEND_PID" ] && kill -0 "$BACKEND_PID" 2>/dev/null; then
    echo -e "${AMBER}🛑 Stopping backend (PID: $BACKEND_PID)...${NC}"
    kill "$BACKEND_PID" 2>/dev/null || true
    wait "$BACKEND_PID" 2>/dev/null || true
fi

# Kill frontend (npm dev on port 5173)
if [ -n "$FRONTEND_PID" ] && kill -0 "$FRONTEND_PID" 2>/dev/null; then
    echo -e "${AMBER}🛑 Stopping frontend (PID: $FRONTEND_PID)...${NC}"
    kill "$FRONTEND_PID" 2>/dev/null || true
    wait "$FRONTEND_PID" 2>/dev/null || true
fi

# Force kill any remaining uvicorn or vite processes
pkill -f "uvicorn" 2>/dev/null || true
pkill -f "vite" 2>/dev/null || true
pkill -f "npm run dev" 2>/dev/null || true

echo -e "${GREEN}✓ All services stopped.${NC}"
echo -e "${CYAN}===================================================================${NC}"