# 课堂三维顶点投影对照

同一个 Rust 内核可编译为原生库或 Wasm。批量把已经变换到世界坐标的顶点投影为屏幕坐标与深度，结果与 Canvas 播放器使用的 JavaScript 公式一致。基准包含输入复制，覆盖 1 个球体和 16 个球体，校验坐标逐项一致及超容量拒绝。

从 `magicclass-service/` 目录运行以下命令。

```sh
rustup target add wasm32-unknown-unknown
cargo test --locked --manifest-path native/spatial-projection-rs/Cargo.toml
cargo build --locked --release --target wasm32-unknown-unknown --manifest-path native/spatial-projection-rs/Cargo.toml
node scripts/spatial-projection-bench.mjs
```

Windows / Node 24 单机测试中，176 个顶点的单批耗时约为 JavaScript 0.33 μs、Rust/Wasm 0.29 μs，2816 个顶点约为 5.14 μs 和 4.51 μs。这个基准只测投影内核。每帧 Canvas 绘图、面片排序、Wasm 初始化以及离线课件分发均在测量范围之外。生产播放器采用每顶点计算一次投影和深度的 JavaScript 实现。

受管后端主要等待模型和语音供应方。现有 [ZIP Rust N-API 基准](../zip-rs/README.md) 可独立测量后端的 CPU 工作。复测约 0.5 MiB 的归档，Node/Rust 写入为 8.07/9.90 ms，读取为 0.82/0.47 ms，解压内容一致。受管服务仍使用 Node ZIP 实现。
