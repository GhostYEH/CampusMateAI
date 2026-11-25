# backend/rust

`utils-rs`：用 [rust-anything](https://github.com/erkamyaman/rust-anything) 从
`app/utils/text_utils.py` 迁移出的 PyO3 crate。

## 迁移范围

- `normalize_text`、`chunk_text`、`extract_title_from_markdown`、`extract_sections`：Rust 实现，
  975 条录制用例全部一致，`fuzz` 的 10,128 条新输入也一致。
- `tokenize_zh`：保留 Python。jieba-rs 与 Python jieba 在标点/ASCII 切分上不一致，录制用例中
  存在差异，无法证明等价。
- `get_parser`、`parse_file`、`FileParser`：依赖 PyPDF2 / python-docx / `Path`，保留 Python。

## 构建

编译产物不提交。在 `backend/` 目录下用项目 venv 的 Python 构建：

```pwsh
$env:PYO3_PYTHON = (Resolve-Path '.venv\Scripts\python.exe')
rust-anything build rust/utils-rs
```

Windows 上需要 Rust 工具链和 MSVC 链接器（MSVC 支持中文路径）。若改用 GNU 工具链，
`dlltool` 只接受 ASCII 的输出路径，此时把 `CARGO_TARGET_DIR` 指向纯 ASCII 目录。

`rust-anything build` 会把 `_native.pyd` 放进 `python/utils_rs/`。

## 运行时开关

`app/utils/text_utils.py` 末尾的 `# >>> rust-anything` 导入块会把上述四个函数指向 Rust 模块；
编译产物不存在时静默回退到 Python，不影响部署。强制原始实现：

```pwsh
$env:RUST_ANYTHING_MODE = 'old'          # 或 RUST_ANYTHING_UNIT_UTILS=original
```

## 验证

在 `backend/` 目录下运行：

```pwsh
rust-anything record rust/utils-rs --inputs rust/utils-rs/inputs.jsonl
rust-anything diff rust/utils-rs
rust-anything fuzz rust/utils-rs --time 60
rust-anything gate rust/utils-rs
```
