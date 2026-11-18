"""Application & Database Health Telemetry Service.

Collects real-time diagnostic telemetry: SQLite database file sizes,
WAL journal state, query latencies, table record inventories, process memory,
host storage, and benchmark diagnostics.
"""

from __future__ import annotations

import os
import platform
import resource
import shutil
import sqlite3
import sys
import time
from typing import Any, Dict, List, Optional
from app.config import settings

SERVER_START_TIME = time.time()


def _get_db_file_path() -> str:
    db_url = settings.DATABASE_URL
    if db_url.startswith("sqlite:///"):
        path = db_url.replace("sqlite:///", "")
        return os.path.abspath(path)
    return os.path.abspath("./research.db")


def get_database_telemetry() -> Dict[str, Any]:
    """Inspect SQLite database file, PRAGMA status, table inventories, and read latency."""
    db_path = _get_db_file_path()
    wal_path = f"{db_path}-wal"
    shm_path = f"{db_path}-shm"

    db_exists = os.path.exists(db_path)
    db_size_bytes = os.path.getsize(db_path) if db_exists else 0
    wal_size_bytes = os.path.getsize(wal_path) if os.path.exists(wal_path) else 0
    shm_size_bytes = os.path.getsize(shm_path) if os.path.exists(shm_path) else 0
    total_size_bytes = db_size_bytes + wal_size_bytes + shm_size_bytes

    page_count = 0
    page_size = 4096
    freelist_count = 0
    journal_mode = "unknown"
    quick_check = "unknown"
    read_latency_ms = 0.0
    table_counts: Dict[str, int] = {}
    total_records = 0

    if db_exists:
        try:
            start_t = time.perf_counter()
            conn = sqlite3.connect(db_path, timeout=5.0)
            cursor = conn.cursor()

            # PRAGMA properties
            cursor.execute("PRAGMA page_count;")
            row = cursor.fetchone()
            if row:
                page_count = int(row[0])

            cursor.execute("PRAGMA page_size;")
            row = cursor.fetchone()
            if row:
                page_size = int(row[0])

            cursor.execute("PRAGMA freelist_count;")
            row = cursor.fetchone()
            if row:
                freelist_count = int(row[0])

            cursor.execute("PRAGMA journal_mode;")
            row = cursor.fetchone()
            if row:
                journal_mode = str(row[0]).lower()

            cursor.execute("PRAGMA quick_check;")
            row = cursor.fetchone()
            if row:
                quick_check = str(row[0])

            # Query latency benchmark (aggregating count on main discovery index)
            cursor.execute("SELECT count(*) FROM sqlite_master WHERE type='table';")
            cursor.fetchone()
            read_latency_ms = round((time.perf_counter() - start_t) * 1000, 2)

            # Table row counts
            tables = cursor.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name;"
            ).fetchall()
            for t in tables:
                t_name = t[0]
                try:
                    c = cursor.execute(f'SELECT count(*) FROM "{t_name}";').fetchone()[0]
                    table_counts[t_name] = int(c)
                    total_records += int(c)
                except Exception:
                    continue

            conn.close()
        except Exception as exc:
            quick_check = f"Error: {exc}"

    # Determine speed rating
    if read_latency_ms < 5.0:
        speed_rating = "blazing"
    elif read_latency_ms < 20.0:
        speed_rating = "fast"
    elif read_latency_ms < 60.0:
        speed_rating = "optimal"
    else:
        speed_rating = "slow"

    return {
        "engine": "SQLite 3",
        "file_path": db_path,
        "exists": db_exists,
        "size_bytes": db_size_bytes,
        "size_mb": round(db_size_bytes / (1024 * 1024), 2),
        "wal_size_bytes": wal_size_bytes,
        "wal_size_mb": round(wal_size_bytes / (1024 * 1024), 2),
        "shm_size_bytes": shm_size_bytes,
        "total_size_mb": round(total_size_bytes / (1024 * 1024), 2),
        "page_count": page_count,
        "page_size": page_size,
        "freelist_count": freelist_count,
        "journal_mode": journal_mode,
        "quick_check": quick_check,
        "query_latency_ms": read_latency_ms,
        "speed_rating": speed_rating,
        "table_counts": table_counts,
        "total_records": total_records,
    }


def get_system_telemetry() -> Dict[str, Any]:
    """Inspect system host specs, process memory RSS, disk capacity, and uptime."""
    # Process memory
    try:
        max_rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        # On macOS ru_maxrss is in bytes, on Linux it is in KB
        rss_mb = round(max_rss / (1024 * 1024) if sys.platform == "darwin" else max_rss / 1024, 2)
    except Exception:
        rss_mb = 0.0

    # Disk usage
    try:
        disk = shutil.disk_usage(os.getcwd())
        disk_total_gb = round(disk.total / (1024**3), 2)
        disk_free_gb = round(disk.free / (1024**3), 2)
        disk_used_gb = round(disk.used / (1024**3), 2)
        disk_used_pct = round((disk.used / disk.total) * 100, 1) if disk.total > 0 else 0.0
    except Exception:
        disk_total_gb = 0.0
        disk_free_gb = 0.0
        disk_used_gb = 0.0
        disk_used_pct = 0.0

    uptime_sec = int(time.time() - SERVER_START_TIME)
    uptime_fmt = _format_uptime(uptime_sec)

    return {
        "os_name": platform.system(),
        "os_release": platform.release(),
        "python_version": platform.python_version(),
        "process_rss_mb": rss_mb,
        "disk_total_gb": disk_total_gb,
        "disk_free_gb": disk_free_gb,
        "disk_used_gb": disk_used_gb,
        "disk_used_pct": disk_used_pct,
        "uptime_seconds": uptime_sec,
        "uptime_formatted": uptime_fmt,
    }


def run_database_benchmark() -> Dict[str, Any]:
    """Execute a multi-stage SQLite query benchmark and return timing analysis."""
    db_path = _get_db_file_path()
    if not os.path.exists(db_path):
        return {
            "success": False,
            "message": "Database file not found",
            "tests": [],
            "avg_latency_ms": 0.0,
            "rating": "error",
        }

    tests: List[Dict[str, Any]] = []

    try:
        conn = sqlite3.connect(db_path, timeout=5.0)
        cursor = conn.cursor()

        # Test 1: Catalog Schema Scan
        t0 = time.perf_counter()
        cursor.execute("SELECT count(*) FROM sqlite_master;")
        cursor.fetchone()
        lat1 = round((time.perf_counter() - t0) * 1000, 2)
        tests.append({
            "name": "Schema Catalog Scan",
            "description": "Inspect all tables & indexes in sqlite_master",
            "latency_ms": lat1,
            "status": "passed",
        })

        # Test 2: Table Aggregation
        t0 = time.perf_counter()
        cursor.execute("SELECT count(*) FROM discovered_items;")
        c2 = cursor.fetchone()[0]
        lat2 = round((time.perf_counter() - t0) * 1000, 2)
        tests.append({
            "name": "Full Table Row Count",
            "description": f"Aggregate count on discovered_items ({c2} rows)",
            "latency_ms": lat2,
            "status": "passed",
        })

        # Test 3: Sorted Index Read
        t0 = time.perf_counter()
        cursor.execute("SELECT id, title, overall_score FROM discovered_items ORDER BY id DESC LIMIT 20;")
        cursor.fetchall()
        lat3 = round((time.perf_counter() - t0) * 1000, 2)
        tests.append({
            "name": "Indexed Order & Limit",
            "description": "Fetch top 20 records ordered by primary key descending",
            "latency_ms": lat3,
            "status": "passed",
        })

        # Test 4: Temporary Transaction & Rollback
        t0 = time.perf_counter()
        cursor.execute("BEGIN TRANSACTION;")
        cursor.execute("CREATE TEMP TABLE _telemetry_bench (id INTEGER PRIMARY KEY, v TEXT);")
        cursor.execute("INSERT INTO _telemetry_bench (v) VALUES ('benchmark_probe');")
        cursor.execute("DROP TABLE _telemetry_bench;")
        cursor.execute("ROLLBACK;")
        lat4 = round((time.perf_counter() - t0) * 1000, 2)
        tests.append({
            "name": "Transaction Write & Rollback",
            "description": "Create temp table, insert row, drop table, and rollback",
            "latency_ms": lat4,
            "status": "passed",
        })

        conn.close()

        latencies = [t["latency_ms"] for t in tests]
        avg_latency = round(sum(latencies) / len(latencies), 2)

        if avg_latency < 2.0:
            rating = "blazing"
        elif avg_latency < 10.0:
            rating = "fast"
        elif avg_latency < 30.0:
            rating = "optimal"
        else:
            rating = "degraded"

        return {
            "success": True,
            "tests": tests,
            "avg_latency_ms": avg_latency,
            "rating": rating,
            "message": f"All 4 benchmark tests executed successfully. Average query latency: {avg_latency} ms ({rating.upper()}).",
        }
    except Exception as exc:
        return {
            "success": False,
            "message": f"Benchmark failed: {exc}",
            "tests": tests,
            "avg_latency_ms": 0.0,
            "rating": "error",
        }


def optimize_database() -> Dict[str, Any]:
    """Perform passive WAL checkpoint and PRAGMA optimize to compact and optimize database."""
    db_path = _get_db_file_path()
    if not os.path.exists(db_path):
        return {"success": False, "message": "Database file not found"}

    wal_path = f"{db_path}-wal"
    size_before_db = os.path.getsize(db_path)
    size_before_wal = os.path.getsize(wal_path) if os.path.exists(wal_path) else 0

    t0 = time.perf_counter()
    try:
        conn = sqlite3.connect(db_path, timeout=10.0)
        cursor = conn.cursor()

        # Checkpoint WAL pages into database file
        cursor.execute("PRAGMA wal_checkpoint(PASSIVE);")
        checkpoint_result = cursor.fetchall()

        # Run query planner optimizer
        cursor.execute("PRAGMA optimize;")

        conn.close()
        duration_ms = round((time.perf_counter() - t0) * 1000, 2)

        size_after_db = os.path.getsize(db_path)
        size_after_wal = os.path.getsize(wal_path) if os.path.exists(wal_path) else 0

        return {
            "success": True,
            "duration_ms": duration_ms,
            "checkpoint_result": checkpoint_result,
            "size_before_mb": round((size_before_db + size_before_wal) / (1024 * 1024), 2),
            "size_after_mb": round((size_after_db + size_after_wal) / (1024 * 1024), 2),
            "message": f"Database optimized and WAL checkpointed in {duration_ms} ms.",
        }
    except Exception as exc:
        return {
            "success": False,
            "message": f"Optimization failed: {exc}",
        }


def _format_uptime(seconds: int) -> str:
    if seconds < 60:
        return f"{seconds}s"
    minutes = seconds // 60
    if minutes < 60:
        return f"{minutes}m {seconds % 60}s"
    hours = minutes // 60
    return f"{hours}h {minutes % 60}m"
