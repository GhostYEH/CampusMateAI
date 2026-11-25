"""Build the HarmonyOS behavior preprocessor.

The Rust core is compiled for `aarch64-unknown-linux-ohos`, then the N-API C++
shim is linked against the Harmony SDK sysroot. The resulting
`entry/libs/arm64-v8a/libbehavior_preprocess.so` can be imported as
`libbehavior_preprocess.so` from ArkTS.

The build profile is not switched to native by default: that stays gated on a
device/emulator camera acceptance run. The script is the only supported way to
produce the library, and it never downloads a binary.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

HARMONY = Path(__file__).resolve().parents[1]
ROOT = HARMONY.parent
CRATE = HARMONY / "native" / "behavior-rs"
CPP = HARMONY / "entry" / "src" / "main" / "cpp"
ABI = "arm64-v8a"
TARGET = "aarch64-unknown-linux-ohos"


def _sdk() -> Path:
    explicit = os.environ.get("DEVECO_SDK_HOME")
    if explicit:
        return Path(explicit) / "default" / "openharmony" / "native"
    deveco = os.environ.get("DEVECO_HOME")
    if deveco:
        return Path(deveco) / "sdk" / "default" / "openharmony" / "native"
    raise SystemExit("Set DEVECO_HOME or DEVECO_SDK_HOME to the DevEco installation.")


def build(*, verify: bool) -> None:
    env = os.environ.copy()
    subprocess.run(
        ["cargo", "build", "--release", "--locked", "--lib", "--target", TARGET],
        cwd=CRATE,
        env=env,
        check=True,
    )
    if os.environ.get("CARGO_TARGET_DIR"):
        target_dir = Path(os.environ["CARGO_TARGET_DIR"])
    else:
        metadata = json.loads(
            subprocess.check_output(
                ["cargo", "metadata", "--format-version=1", "--no-deps"],
                cwd=CRATE,
                text=True,
                encoding="utf-8",
            )
        )
        target_dir = Path(metadata["target_directory"])
    static_lib = target_dir / TARGET / "release" / "libbehavior_preprocess.a"
    sdk = _sdk()
    clang = sdk / "llvm" / "bin" / "clang++.exe"
    if not clang.is_file():
        clang = sdk / "llvm" / "bin" / "clang++"
    sysroot = sdk / "sysroot"
    napi = sysroot / "usr" / "lib" / "aarch64-linux-ohos" / "libace_napi.z.so"
    for path in (static_lib, clang, napi):
        if not path.is_file():
            raise SystemExit(f"missing native build input: {path}")

    staged = CPP / "rust" / ABI / "libbehavior_preprocess.a"
    staged.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(static_lib, staged)
    output_dir = HARMONY / "entry" / "libs" / ABI
    output_dir.mkdir(parents=True, exist_ok=True)
    output = output_dir / "libbehavior_preprocess.so"
    subprocess.run(
        [
            str(clang),
            f"--target={TARGET}",
            f"--sysroot={sysroot}",
            f"-I{sysroot / 'usr' / 'include'}",
            "-fPIC",
            "-shared",
            "-O2",
            "-static-libstdc++",
            "-o",
            str(output),
            str(CPP / "napi_init.cpp"),
            str(staged),
            str(napi),
            "-lc",
            "-ldl",
            "-lm",
        ],
        check=True,
    )
    if verify:
        readelf = sdk / "llvm" / "bin" / "llvm-readelf.exe"
        nm = sdk / "llvm" / "bin" / "llvm-nm.exe"
        if not readelf.is_file():
            readelf = sdk / "llvm" / "bin" / "llvm-readelf"
        if not nm.is_file():
            nm = sdk / "llvm" / "bin" / "llvm-nm"
        header = subprocess.check_output([str(readelf), "-h", str(output)], text=True)
        if "Machine:                           AArch64" not in header:
            raise SystemExit("output is not an AArch64 shared library")
        symbols = subprocess.check_output([str(nm), "-D", str(output)], text=True)
        for symbol in ("behavior_to_nchw", "behavior_to_chw", "RegisterBehaviorPreprocessModule"):
            if symbol not in symbols:
                raise SystemExit(f"missing exported symbol: {symbol}")
    print(f"Harmony behavior preprocessor ready ({output.relative_to(ROOT)}).")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()
    try:
        build(verify=args.verify)
    except (OSError, subprocess.CalledProcessError) as exc:
        sys.exit(f"behavior native build failed: {exc}")
