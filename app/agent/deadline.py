"""Helpers for propagating one monotonic execution deadline."""

import time
import threading
from queue import Empty, Queue
from typing import Optional

DEFAULT_EXECUTION_BUDGET_SECONDS = 3600.0


def new_deadline(seconds: float = DEFAULT_EXECUTION_BUDGET_SECONDS) -> float:
    return time.monotonic() + max(0.0, seconds)


def remaining_seconds(deadline: Optional[float], cap: Optional[float] = None) -> Optional[float]:
    if deadline is None:
        return cap
    remaining = deadline - time.monotonic()
    if cap is not None:
        remaining = min(remaining, cap)
    if remaining <= 0:
        raise TimeoutError("Research execution deadline exceeded")
    return remaining


def call_with_deadline(function, *args, deadline: float, **kwargs):
    """Bound a synchronous external call without waiting on executor shutdown."""
    result_queue = Queue(maxsize=1)

    def invoke():
        try:
            result_queue.put((True, function(*args, **kwargs)))
        except BaseException as error:
            result_queue.put((False, error))

    thread = threading.Thread(target=invoke, daemon=True)
    thread.start()
    try:
        remaining = remaining_seconds(deadline)
        succeeded, value = result_queue.get(timeout=remaining)
    except Empty as error:
        raise TimeoutError("Research execution deadline exceeded") from error
    if succeeded:
        return value
    raise value
