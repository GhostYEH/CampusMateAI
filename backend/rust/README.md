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

编译产物不提交。需要时用项目 venv 的 Python 构建：

```pwsh
$env:PYO3_PYTHON = 'E:\...\backend\.venv\Scripts\python.exe'
$env:CARGO_TARGET_DIR = 'C:\...\ascii-target'   # 仓库路径含中文时，dlltool 需要 ASCII 输出路径
rust-anything build backend/rust/utils-rs
```

`rust-anything build` 会把 `_native.pyd` 放进 `python/utils_rs/`。

## 运行时开关

`app/utils/text_utils.py` 末尾的 `# >>> rust-anything` 导入块会把上述四个函数指向 Rust 模块；
编译产物不存在时静默回退到 Python，不影响部署。强制原始实现：

```pwsh
$env:RUST_ANYTHING_MODE = 'old'          # 或 RUST_ANYTHING_UNIT_UTILS=original
```

## 验证

```pwsh
rust-anything record backend/rust/utils-rs --inputs backend/rust/utils-rs/inputs.jsonl
rust-anything diff backend/rust/utils-rs
rust-anything fuzz backend/rust/utils-rs --time 60
rust-anything gate backend/rust/utils-rs
```
