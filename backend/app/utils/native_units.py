"""Load the optional PyO3 analysis extensions with the repository's mode rules.

`RUST_ANYTHING_MODE=old` disables every native unit. A per-unit
`RUST_ANYTHING_UNIT_<NAME>=original` disables one unit. `new` requires the
extension to import; the default (unset) prefers native and falls back to Python
only when the file is missing.
"""

from __future__ import annotations

import importlib
import logging
import os

_LOGGER = logging.getLogger(__name__)


def load_native_module(module: str, unit_env: str) -> object | None:
    """Import `module` (a full dotted path) unless the mode says otherwise."""
    mode = os.environ.get("RUST_ANYTHING_MODE")
    if mode == "old" or os.environ.get(unit_env) == "original":
        return None
    try:
        return importlib.import_module(module)
    except ModuleNotFoundError as exc:
        if exc.name not in {module, module.rsplit(".", 1)[-1]}:
            raise
        if mode == "new":
            raise ImportError(
                f"Rust native module {module} is required. "
                "Run python scripts/build_native.py in backend/."
            ) from exc
        _LOGGER.info(
            "Rust native module %s is unavailable. Using the Python implementation.",
            module,
        )
        return None


__all__ = ["load_native_module"]
