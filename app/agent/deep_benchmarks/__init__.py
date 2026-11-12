"""Benchmark & Regression Suite package for Deep Agent."""

from app.agent.deep_benchmarks.dataset import DATASET_VERSION, BenchmarkDataset
from app.agent.deep_benchmarks.evaluator import BenchmarkEvaluator
from app.agent.deep_benchmarks.history import BenchmarkHistory
from app.agent.deep_benchmarks.regression import RegressionDetector
from app.agent.deep_benchmarks.report import ReportGenerator
from app.agent.deep_benchmarks.runner import BenchmarkRunner, run_benchmark_with_guards
from app.agent.deep_benchmarks.schemas import (
    BenchmarkCase,
    BenchmarkCaseResult,
    BenchmarkCategory,
    BenchmarkSummary,
    RegressionReport,
    RegressionThresholds,
)

__all__ = [
    "DATASET_VERSION",
    "BenchmarkCategory",
    "BenchmarkCase",
    "BenchmarkCaseResult",
    "BenchmarkSummary",
    "RegressionThresholds",
    "RegressionReport",
    "BenchmarkDataset",
    "BenchmarkEvaluator",
    "BenchmarkRunner",
    "run_benchmark_with_guards",
    "RegressionDetector",
    "BenchmarkHistory",
    "ReportGenerator",
]
