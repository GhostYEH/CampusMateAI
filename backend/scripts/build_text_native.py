"""Build and install the text extension for this backend checkout."""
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
CRATE = BACKEND / "rust" / "utils-rs"
SMOKE = (
    "from app.utils import text_utils; "
    "assert text_utils._native is not None; "
    "assert text_utils.chunk_text('甲乙丙', 2, 1) == ['甲乙', '乙丙']"
)


def build(*, ensure: bool) -> None:
    if sys.platform == "win32":
        library, extension = "_text_native.dll", "_text_native.pyd"
    elif sys.platform == "darwin":
        library, extension = "lib_text_native.dylib", "_text_native.abi3.so"
    else:
        library, extension = "lib_text_native.so", "_text_native.abi3.so"
    destination = BACKEND / "app" / "utils" / extension
    sources = [CRATE / name for name in ("Cargo.toml", "Cargo.lock", "build.rs")]
    sources.extend((CRATE / "src").glob("*.rs"))
    if not (
        ensure
        and destination.is_file()
        and destination.stat().st_mtime_ns >= max(source.stat().st_mtime_ns for source in sources)
    ):
        target_dir = Path(os.environ.get("CARGO_TARGET_DIR") or CRATE / "target").resolve()
        env = os.environ | {
            "PYO3_BUILD_EXTENSION_MODULE": "1",
            "PYO3_PYTHON": sys.executable,
        }
        # The extension must match the interpreter running this script.
        host = subprocess.check_output(
            ["rustc", "-vV"], cwd=CRATE, text=True, encoding="utf-8"
        ).split("host: ", 1)[1].splitlines()[0]
        subprocess.run(
            ["cargo", "build", "--release", "--locked", "--target", host,
             "--target-dir", str(target_dir)],
            cwd=CRATE,
            env=env,
            check=True,
        )
        built = target_dir / host / "release" / library
        if not destination.is_file() or not filecmp.cmp(built, destination, shallow=False):
            with TemporaryDirectory(dir=destination.parent) as staging:
                staged = Path(staging) / extension
                shutil.copyfile(built, staged)
                subprocess.run(
                    [sys.executable, "-c",
                     "from importlib.util import spec_from_file_location, module_from_spec; "
                     "import sys; "
                     "spec = spec_from_file_location('_text_native', sys.argv[1]); "
                     "spec.loader.exec_module(module_from_spec(spec))",
                     str(staged)],
                    check=True,
                )
                staged.replace(destination)
        else:
            destination.touch()

    subprocess.run(
        [sys.executable, "-c", SMOKE],
        cwd=BACKEND,
        env=os.environ | {"RUST_ANYTHING_MODE": "new", "RUST_ANYTHING_UNIT_UTILS": ""},
        check=True,
    )
    print(f"Rust text utilities ready ({destination.name}).")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ensure", action="store_true", help="Reuse a current extension.")
    args = parser.parse_args()
    try:
        build(ensure=args.ensure)
    except (OSError, subprocess.CalledProcessError) as exc:
        parser.exit(1, f"Rust text extension setup failed: {exc}\n")
