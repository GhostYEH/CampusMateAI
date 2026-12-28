# 世界持久化设计（architecture/persistence）

本目录是“每门课程一个独立游戏世界”的持久化架构交付：WorldSpec、WorldState、LearningProgress 三类数据分离，支持退出、切换课程、重新进入、异常恢复、版本升级与历史回滚。

> 交付边界：**架构设计 + 数据合同 + 接口规范**。不修改 `godot-client`，不重写现有后端，不覆盖用户系统，不引入新数据库。

---

## 先看结论

1. **当前后端没有数据库**：Node.js 原生 `http`、零运行时依赖、`data/` JSON 文件；本方案默认用文件存储，SQLite/PostgreSQL 只作有触发条件的可选适配器。
2. **WorldSpec 不可变**：每次世界更新产生新 `worldVersion` 快照；玩家存档只记录基于哪个版本，迁移时按补丁链升级。
3. **WorldState 与 LearningProgress 分账**：世界可以重建/回滚，学习证据不能回滚；两者用 `learningEventId` 与 revision 关联。
4. **资产只存引用**：WorldSpec 只出现 `assetId`；GLB/贴图/音频在共享资产库与 manifest 中按 `contentHash` 寻址，存档不复制模型字节。
5. **Godot 接入只提要求**：现有 `GameState.gd` 内存字段逐项映射；新增 `SaveClient` 作为未来接入点，不改现有客户端代码。

---

## 文件索引

| 文件 | 内容 |
| --- | --- |
| [`persistence-architecture.md`](persistence-architecture.md) | 总体架构、现状核查、身份系统、完整数据流、Godot 集成要求 |
| [`world-identity-schema.json`](world-identity-schema.json) | 六元身份、课程/世界注册、章节绑定、会话租约 |
| [`world-state-schema.json`](world-state-schema.json) | 玩家位置、建筑、NPC、任务、活动、物品、世界事件 |
| [`learning-progress-schema.json`](learning-progress-schema.json) | 知识点掌握、尝试、错误、提示、实验、复习、学习时间 |
| [`save-policy.md`](save-policy.md) | 保存分级 S0–S3、触发、频率、崩溃恢复、限流、测试矩阵 |
| [`api-contract.md`](api-contract.md) | 11 个主接口 + 事件/心跳接口的请求、响应、权限、错误 |
| [`version-migration.md`](version-migration.md) | WorldPatch、迁移链、章节新增、玩家位置保护、回滚 |
| [`cache-strategy.md`](cache-strategy.md) | 缓存层级、键、TTL、失效、ETag、单飞、容量 |
| [`database-design.md`](database-design.md) | 文件存储布局、逻辑关系模型、SQLite/PostgreSQL 预案、容量与备份 |
| [`samples/`](samples/) | 三份与真实“矩阵的秩”世界一致的示例存档 |
| [`tools/validate-schemas.mjs`](tools/validate-schemas.mjs) | 零依赖 Schema 子集校验器 |
| [`diagrams/persistence-architecture.png`](diagrams/persistence-architecture.png) | 总体架构图 |

---

## 核心模型

```text
userId
└── courseId                    1:1  worldId
    └── worldId                 1:N  chapterId
        ├── worldVersion        1:N  不可变快照
        ├── chapterId           1:N  共享同一地图
        └── sessionId           1:N  每次进入/恢复
```

- **WorldSpec**：地图、区域、建筑、NPC 初始配置、任务、活动、资产引用、世界版本 → 不可变。
- **WorldState**：玩家位置、当前区域、建筑解锁、NPC 状态、任务、活动、物品奖励、世界事件 → 可回滚。
- **LearningProgress**：已学知识点、掌握度、答题结果、错误类型、提示、实验、复习、学习时间 → 不随世界回滚。

---

## 校验

```bash
node architecture/persistence/tools/validate-schemas.mjs
```

预期输出：

```text
OK   world-identity-schema.json <- samples/world-identity.example.json
OK   world-state-schema.json <- samples/world-state.example.json
OK   learning-progress-schema.json <- samples/learning-progress.example.json
```

该脚本是零依赖的 JSON Schema 子集校验器，支持本项目实际使用的关键字；生产接入时可替换为 ajv（仅开发依赖）或数据库约束，但**不要改变合同字段**。

---

## 实现接入顺序

1. **P0**：冻结本目录合同；评审 `api-contract.md` 的错误码与权限。
2. **P1**：在 `world-design-app/lib/persistence/` 新增 `FileStore` + 11 个接口；Godot 新增 `SaveClient`，打通 G1–G4 验收用例。
3. **P2**：`WorldPatch` + 迁移链 + 回滚；打通 G5–G7。
4. **P3**：按 `database-design.md` 的阈值启用 SQLite/PostgreSQL/Redis 适配器；不改业务合同。

**当前不要做**：安装数据库、改现有生成接口、改 `godot-client`、把资产写进存档、用 `courseVersion` 当课程主键。

---

## 关键待确认

1. 生产环境由哪个网关提供 `userId`/JWT？当前仓库没有用户系统。
2. 课程世界是“全课程共享、玩家状态隔离”，还是“每个学生一份世界副本”？本方案按前者设计。
3. 教师是否需要班级聚合学情？当前只预留 `learning:read:cohort` 权限位。
4. 世界更新是否需要学生确认后才迁移？当前为“下次进入自动迁移 + 迁移说明”。
