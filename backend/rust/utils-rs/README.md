# utils-rs

PyO3 extension for the CampusMateAI backend. The bindings export text normalization,
overlapping chunks, Markdown title extraction and section extraction. The Python
entry points in `app/utils/text_utils.py` maintain the original signatures.

`cases.jsonl` holds the outcomes recorded from the original Python implementation.
`inputs.jsonl` holds the original migration's Markdown seed inputs. See the
[backend Rust guide](../README.md) for build and validation commands.
