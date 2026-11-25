# ZIP N-API 原型（未默认启用）

该 crate 是 `magicclass-service/src/archive/zip.ts` 的 Rust 对照实现，不是发布路径。它实现相同的容器子集：stored/deflate、确定性 DOS 时间戳、名称/重复/加密/Zip64/符号链接/尺寸/CRC 校验，一次调用处理整个归档。

构建与测量：

```powershell
cargo build --release --target x86_64-pc-windows-msvc
# 将 target/.../magicclass_zip_native.dll 复制为 dist/zip_native.node
node --experimental-strip-types scripts/zip-native-bench.mjs
```

实测（Windows，Node 22.23.2，约 0.5 MiB 归档）：

| 实现 | 写入 | 读取 | 字节 |
| --- | ---: | ---: | --- |
| HEAD Node（表格 CRC） | 11.59 ms | 2.08 ms | 525600 |
| 当前 Node（`node:zlib.crc32`） | 10.19 ms | 0.59 ms | 525600 |
| Rust 原型（miniz_oxide） | 10.12 ms | 0.42 ms | 525597 |

Rust 读取比优化后的 Node 快约 0.17 ms，写入无差异，压缩字节因后端不同不逐字节一致（解压内容一致）。这点收益不足以承担多平台 `.node` 打包、Docker 原生构建和签名分发成本，因此服务继续使用 Node 实现；`crc32()` 已切到 `node:zlib.crc32`，并保留旧运行时兜底。除非真实导出路径出现明显性能回归，默认不再引入该原型。
