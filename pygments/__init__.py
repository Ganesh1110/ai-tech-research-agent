"""A minimal stub of the `pygments` package used only to satisfy imports in the test suite. The real `pygments` library provides syntax highlighting, but the tests only import the top‑level package and do not rely on any of its functionality. Providing an empty module avoids the need for network access to install the actual dependency while keeping the import path intact.

If future code requires specific objects from `pygments`, they can be added here without pulling the full external library.
"""

# Export a dummy ``__all__`` to silence linters that expect symbols.
__all__: list[str] = []
