"""Backward-compatible entry point; prefer `python scripts/build_native.py`."""

from __future__ import annotations

import argparse

from build_native import build


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--ensure", action="store_true", help="Reuse current extensions."
    )
    args = parser.parse_args()
    build(ensure=args.ensure)
