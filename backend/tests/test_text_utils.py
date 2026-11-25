import builtins
import json
from pathlib import Path

import pytest

from app.utils import text_utils
from app.utils.text_utils import chunk_text


@pytest.mark.parametrize("chunk_size, overlap", [(0, 0), (-1, 0), (4, -1), (4, 4), (4, 5)])
@pytest.mark.parametrize("text", ["", "abcdefghijklmnop"])
def test_invalid_chunk_parameters_fail_instead_of_looping(text, chunk_size, overlap):
    with pytest.raises(ValueError):
        chunk_text(text, chunk_size=chunk_size, overlap=overlap)


@pytest.mark.parametrize("overlap, expected", [
    (0, ["abcd", "efgh", "ij"]),
    (1, ["abcd", "defg", "ghij"]),
    (3, ["abcd", "bcde", "cdef", "defg", "efgh", "fghi", "ghij"]),
])
def test_valid_chunk_parameters_preserve_coverage_and_overlap(overlap, expected):
    assert chunk_text("abcdefghij", chunk_size=4, overlap=overlap) == expected


def _decode_recording(value):
    if isinstance(value, list):
        return [_decode_recording(item) for item in value]
    if isinstance(value, dict):
        if "$undefined" in value:
            return None
        return tuple(value["$tuple"])
    return value


def _recorded_cases():
    path = Path(__file__).resolve().parents[1] / "rust" / "utils-rs" / "cases.jsonl"
    with path.open(encoding="utf-8") as cases:
        for line_number, line in enumerate(cases, 1):
            case = json.loads(line)
            yield pytest.param(case, id=f"{case['fn']}-{line_number}")


@pytest.mark.parametrize("case", _recorded_cases())
def test_recorded_python_behavior(case):
    function = getattr(text_utils, case["fn"])
    args = list(case["args"])
    # The recorder omits trailing undefined optional arguments.
    if case["fn"] == "chunk_text":
        while len(args) > 1 and args[-1] == {"$undefined": True}:
            args.pop()
    args = _decode_recording(args)
    if "error" in case:
        name, _, message = case["error"].partition(": ")
        with pytest.raises(getattr(builtins, name)) as caught:
            function(*args)
        if name == "ValueError":
            assert str(caught.value) == message
    else:
        assert function(*args) == _decode_recording(case["ok"])


def test_python_inputs_beyond_the_native_types():
    text = "# 标题\ud800\n\n正文\udfff"
    assert text_utils.normalize_text(text) == text
    assert text_utils.extract_title_from_markdown(text) == "标题\ud800"
    assert text_utils.extract_sections(text) == [("标题\ud800", "正文\udfff")]
    assert chunk_text(text) == [text]
    assert chunk_text("短文本", 2**80, 2**79) == ["短文本"]
    with pytest.raises(ValueError, match="overlap must satisfy"):
        chunk_text("短文本", 400, 2**80)
    assert chunk_text("短文本", 400.0, 80) == ["短文本"]
    assert text_utils.normalize_text(None) == ""
    assert chunk_text(None) == []
