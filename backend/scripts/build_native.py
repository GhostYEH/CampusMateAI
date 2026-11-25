"""Build and install every PyO3 extension used by the backend.

The crates stay separate so a fallback unit can be shipped without the others.
All of them share one Cargo target directory, so PyO3 is compiled once.
"""

from __future__ import annotations

import argparse
import filecmp
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory


BACKEND = Path(__file__).resolve().parents[1]
TARGET_DIR = Path(os.environ.get("CARGO_TARGET_DIR") or BACKEND / "rust" / "target")
CRATES = {
    "text": {
        "crate": BACKEND / "rust" / "utils-rs",
        "lib": "_text_native",
        "unit_env": "RUST_ANYTHING_UNIT_UTILS",
        "smoke": (
            "from app.utils import text_utils; "
            "assert text_utils._native is not None; "
            "assert text_utils.chunk_text('甲乙丙', 2, 1) == ['甲乙', '乙丙']; "
            "assert text_utils.chunk_markdown_sections('# 一\\n\\nabcdef', 3, 1)"
        ),
    },
    "retrieval": {
        "crate": BACKEND / "rust" / "retrieval-rs",
        "lib": "_retrieval_native",
        "unit_env": "RUST_ANYTHING_UNIT_RETRIEVAL",
        "smoke": (
            "from app.services import retrieval_service; "
            "index = retrieval_service._native.Bm25Index([['a'], ['b'], ['c']], [0, 1, 2]); "
            "assert index.chunk_count == 3; "
            "assert index.search_batch([['a']], [['a']], [0], [0.0], 0.0, 1, "
            "[False, False, False], [False, False, False], [0.0, 0.0, 0.0])[0]"
        ),
    },
    "asr": {
        "crate": BACKEND / "rust" / "asr-rs",
        "lib": "_asr_native",
        "unit_env": "RUST_ANYTHING_UNIT_ASR",
        "smoke": (
            "from app.services.asr import sense_voice; "
            "assert sense_voice._native is not None; "
            "assert sense_voice._native.pcm16le_to_f64(b'\\x00\\x00\\x00\\x40') == [0.0, 0.5]; "
            "assert sense_voice.compute_rms([1.0, -1.0]) == 1.0"
        ),
    },
}


def _library_names(lib: str) -> tuple[str, str]:
    if sys.platform == "win32":
        return f"{lib}.dll", f"{lib}.pyd"
    if sys.platform == "darwin":
        return f"lib{lib}.dylib", f"{lib}.abi3.so"
    return f"lib{lib}.so", f"{lib}.abi3.so"


def _sources(crate: Path) -> list[Path]:
    found = [crate / name for name in ("Cargo.toml", "Cargo.lock", "build.rs")]
    found.extend((crate / "src").glob("*.rs"))
    return [path for path in found if path.is_file()]


def _is_current(crate: Path, destination: Path) -> bool:
    if not destination.is_file():
        return False
    newest = max(path.stat().st_mtime_ns for path in _sources(crate))
    return destination.stat().st_mtime_ns >= newest


def _build_one(name: str, *, ensure: bool) -> None:
    spec = CRATES[name]
    crate: Path = spec["crate"]
    lib: str = spec["lib"]
    library, extension = _library_names(lib)
    destination = BACKEND / "app" / "utils" / extension
    if ensure and _is_current(crate, destination):
        return
    env = os.environ | {
        "PYO3_BUILD_EXTENSION_MODULE": "1",
        "PYO3_PYTHON": sys.executable,
    }
    host = (
        subprocess.check_output(
            ["rustc", "-vV"], cwd=crate, text=True, encoding="utf-8"
        )
        .split("host: ", 1)[1]
        .splitlines()[0]
    )
    subprocess.run(
        [
            "cargo",
            "build",
            "--release",
            "--locked",
            "--target",
            host,
            "--target-dir",
            str(TARGET_DIR),
            "--manifest-path",
            str(crate / "Cargo.toml"),
        ],
        cwd=crate,
        env=env,
        check=True,
    )
    built = TARGET_DIR / host / "release" / library
    if destination.is_file() and filecmp.cmp(built, destination, shallow=False):
        destination.touch()
        return
    with TemporaryDirectory(dir=destination.parent) as staging:
        staged = Path(staging) / extension
        shutil.copyfile(built, staged)
        # Load the staged copy before replacing a working extension.
        subprocess.run(
            [
                sys.executable,
                "-c",
                "import importlib.util, sys; "
                "spec = importlib.util.spec_from_file_location(sys.argv[2], sys.argv[1]); "
                "module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)",
                str(staged),
                lib,
            ],
            check=True,
        )
        staged.replace(destination)


def build(*, ensure: bool, only: list[str] | None = None) -> None:
    if only is None:
        if os.environ.get("RUST_ANYTHING_MODE") == "old":
            return
        selected = [
            name
            for name, spec in CRATES.items()
            if os.environ.get(spec["unit_env"]) != "original"
        ]
    else:
        selected = only
    for name in selected:
        if name not in CRATES:
            raise SystemExit(f"unknown native unit: {name}")
        _build_one(name, ensure=ensure)
    if only is not None or not selected:
        return
    subprocess.run(
        [sys.executable, "-c", "; ".join(CRATES[name]["smoke"] for name in selected)],
        cwd=BACKEND,
        env=os.environ | {"RUST_ANYTHING_MODE": "new"},
        check=True,
    )
    print("Rust native extensions ready: " + ", ".join(selected))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--ensure", action="store_true", help="Reuse current extensions."
    )
    parser.add_argument(
        "--only",
        action="append",
        choices=sorted(CRATES),
        help="Build one unit only; repeatable. Skips the cross-unit smoke test.",
    )
    args = parser.parse_args()
    try:
        build(ensure=args.ensure, only=args.only)
    except (OSError, subprocess.CalledProcessError) as exc:
        parser.exit(1, f"Rust native extension setup failed: {exc}\n")
