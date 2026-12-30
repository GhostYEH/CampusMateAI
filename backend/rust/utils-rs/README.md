# utils-rs

PyO3 extension for the CampusMateAI backend. The bindings export text normalization,
overlapping chunks, Markdown title extraction and section extraction. The Python
entry points in `app/utils/text_utils.py` maintain the original signatures.

`inputs.jsonl` contains Markdown samples for text processing tests. The matching
records at the end of `cases.jsonl` contain the expected Python results. When
refreshing a sample, keep its line endings and chunk parameters and record the
result with `RUST_ANYTHING_UNIT_UTILS=original`. Run `tests/test_text_utils.py`
with both implementations. See the [backend Rust guide](../README.md) for build
and validation commands.
