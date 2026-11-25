from unittest.mock import Mock, call

import pytest

from scripts import build_native


@pytest.fixture
def build_calls(monkeypatch):
    monkeypatch.delenv("RUST_ANYTHING_MODE", raising=False)
    for spec in build_native.CRATES.values():
        monkeypatch.delenv(spec["unit_env"], raising=False)
    build_one = Mock()
    smoke = Mock()
    monkeypatch.setattr(build_native, "_build_one", build_one)
    monkeypatch.setattr(build_native.subprocess, "run", smoke)
    return build_one, smoke


@pytest.mark.parametrize("disabled", ["text", "retrieval", "asr"])
def test_skips_build_and_smoke_for_original_unit(monkeypatch, build_calls, disabled):
    build_one, smoke = build_calls
    spec = build_native.CRATES[disabled]
    monkeypatch.setenv(spec["unit_env"], "original")

    build_native.build(ensure=True)

    enabled = [name for name in build_native.CRATES if name != disabled]
    assert build_one.call_args_list == [call(name, ensure=True) for name in enabled]
    (command,) = smoke.call_args.args
    assert spec["smoke"] not in command[2]
    assert all(build_native.CRATES[name]["smoke"] in command[2] for name in enabled)
    assert smoke.call_args.kwargs["env"][spec["unit_env"]] == "original"
    assert smoke.call_args.kwargs["env"]["RUST_ANYTHING_MODE"] == "new"


@pytest.mark.parametrize("global_old", [True, False])
def test_skips_native_setup_when_every_unit_uses_python(
    monkeypatch, build_calls, global_old
):
    build_one, smoke = build_calls
    if global_old:
        monkeypatch.setenv("RUST_ANYTHING_MODE", "old")
    else:
        for spec in build_native.CRATES.values():
            monkeypatch.setenv(spec["unit_env"], "original")

    build_native.build(ensure=True)

    build_one.assert_not_called()
    smoke.assert_not_called()


def test_only_can_repair_a_disabled_extension(monkeypatch, build_calls):
    build_one, smoke = build_calls
    monkeypatch.setenv("RUST_ANYTHING_UNIT_ASR", "original")

    build_native.build(ensure=False, only=["asr"])

    build_one.assert_called_once_with("asr", ensure=False)
    smoke.assert_not_called()
