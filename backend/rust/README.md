# Rust 原生单元

后端有三个独立的 PyO3 扩展，共用 `backend/rust/target` 作为 Cargo 目标目录：

| crate | 扩展 | 职责 |
| --- | --- | --- |
| `utils-rs` | `_text_native` | 文本清洗、分块、Markdown 标题/小节提取、整篇 Markdown 批量分节分块 |
| `retrieval-rs` | `_retrieval_native` | 常驻 BM25 倒排索引、批量打分、阈值过滤、元数据排序和 Top-K |
| `asr-rs` | `_asr_native` | PCM16LE 解码、Kaiser 低通重采样、RMS/峰值、受限分析增益、帧能量门控 |

中文分词、查询拆分子查询、jieba 停用词/同义词、业务对象组装和 SQLite 事务仍在 Python；Rust 只承担可批量、可对照的数值与索引内核。任何单元不可直接迁移的输入都保留 Python 回退。

## 构建与运行

需要 Rust 1.97 或更新版本、对应平台链接器和本项目的 CPython 环境。Windows 推荐 MSVC 工具链。进入 `backend/`：

```sh
python scripts/build_native.py            # 构建全部扩展并做导入/最小行为冒烟
python scripts/build_native.py --ensure   # 已是最新时复用
python scripts/build_native.py --only asr # 只构建一个单元，跳过跨单元冒烟
```

扩展生成在 `app/utils/`，脚本在临时目录先加载新文件，再原子替换正在使用的扩展。`build_text_native.py` 仅为兼容旧入口保留，内部调用统一脚本。

`start_backend.bat` 和 `scripts/magicclass-local.mjs` 只构建并检查当前启用的扩展。设置某个单元为 `original` 后，即使该原生库缺失或损坏，也能用 Python 启动该单元。显式使用 `--only` 可以单独重建回退中的扩展。Docker 在固定 Rust 1.100.0 阶段编译三个 crate，运行镜像只复制 `.so`，构建时执行文本、检索、ASR 和文档分块测试。

运行模式通过启动进程的环境变量控制：

| 模式 | 行为 |
| --- | --- |
| Docker 和仓库本地启动器的默认模式 | 要求启用的扩展可用，常规输入走 Rust。 |
| 直接启动 Python，环境变量未设 | 有扩展时优先 Rust；仅当扩展缺失时才自动使用 Python。 |
| `RUST_ANYTHING_MODE=new` | 要求启用的扩展可用，缺失即启动失败。 |
| `RUST_ANYTHING_MODE=old` | 所有单元使用 Python。 |
| `RUST_ANYTHING_UNIT_UTILS=original` | 仅文本单元使用 Python。 |
| `RUST_ANYTHING_UNIT_RETRIEVAL=original` | 仅 BM25 使用 `rank_bm25`。 |
| `RUST_ANYTHING_UNIT_ASR=original` | 仅 ASR 预处理使用 Python/NumPy。 |

无法用 Rust 字符串、整数或浮点列表参数表示的 Python 输入仍走兼容实现。切换环境变量后需重启进程。

## 验证

在 `backend/` 中运行：

```sh
for crate in utils-rs retrieval-rs asr-rs; do
  cargo fmt --manifest-path rust/$crate/Cargo.toml --check
  cargo clippy --locked --manifest-path rust/$crate/Cargo.toml --all-targets -- -D warnings
  cargo test --locked --manifest-path rust/$crate/Cargo.toml
done
python -m pytest -q tests/test_text_utils.py tests/test_retrieval_native_parity.py \
  tests/test_asr_native_parity.py tests/test_document_chunking_native.py
```

`test_retrieval_native_parity.py` 冻结时间后逐查询比较原始 BM25 分数、候选集、顺序、ID 和返回分数；`test_asr_native_parity.py` 比较 PCM 解码、重采样、能量/峰值、增益和门控阈值；`test_document_chunking_native.py` 比较旧逐节循环与新批量调用的完整入库序列和 Python 回退。合成热查询/重建基准见 `scripts/bench_native.py`，其数字只用于同机回归，不代表生产语料。
