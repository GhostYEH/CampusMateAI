# Rust 文本工具

`utils-rs` 通过 PyO3 为后端提供四个文本工具，分别用于文本清洗、分块、Markdown 一级标题和小节提取。中文分词仍使用 Python jieba，以保持现有切词规则。文件解析继续使用现有 Python 解析器。

## 构建与运行

需要 Rust 1.97 或更新版本、对应平台的链接器和本项目的 CPython 环境。Windows 推荐 MSVC 工具链。进入 `backend/`，用已安装后端依赖的 Python 构建：

```sh
python scripts/build_text_native.py
```

扩展生成在 `app/utils/`，并通过实际导入和分块用例验收。`start_backend.bat` 和完整本地启动入口会主动准备扩展，优先复用已构建且未过期的文件。Docker 镜像使用固定的 Rust 1.100.0 工具链构建扩展，在运行镜像中只携带原生库，并在构建时执行文本测试。修改 Rust 源码后可重新执行上述命令。

运行模式通过启动进程的环境变量控制：

| 模式 | 行为 |
| --- | --- |
| Docker 和仓库本地启动器的默认模式 | 要求扩展可用，常规输入走 Rust。 |
| 直接启动 Python，环境变量未设 | 有扩展时优先 Rust。仅当扩展文件缺失时自动使用 Python。 |
| `RUST_ANYTHING_MODE=new` | 要求扩展可用。 |
| `RUST_ANYTHING_MODE=old` 或 `RUST_ANYTHING_UNIT_UTILS=original` | 本次进程使用 Python 实现。 |

无法用 Rust 字符串或整数参数直接表示的 Python 输入仍走兼容实现。切换环境变量后需重启进程。

## 验证

在 `backend/` 中运行：

```sh
cargo fmt --manifest-path rust/utils-rs/Cargo.toml --check
cargo clippy --locked --manifest-path rust/utils-rs/Cargo.toml --all-targets -- -D warnings
cargo test --locked --manifest-path rust/utils-rs/Cargo.toml
python -m pytest -q tests/test_text_utils.py
```

分别以 `RUST_ANYTHING_MODE=new` 和 `RUST_ANYTHING_MODE=old` 执行 pytest，可对照同一组 975 条迁移记录和新增的 Python 边界输入。
