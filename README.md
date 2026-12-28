# CampusMate AI · 全链路学生助手

CampusMate AI 面向学生的学习与日常事务管理，围绕“通知整理 → 待办与课程 → 学习计划 → 专注模式与学习陪伴”提供辅助，并提供对话和河湾学苑物联网课堂。各环节的可用能力取决于客户端、授权及服务配置。AI 对话的产品定位是**通用助手**，不以绑定某所学校作为聊天前提，也不能把演示资料当作真实学校规定。

> 本文区分产品定位与当前实现。Web、Android、HarmonyOS 以及微信小程序关闭 Mock 模式后的聊天请求仍调用后端 `/api/v1/counselor/chat`（后端另提供 `/assistant/chat` 别名）；除问候等短对话外，后端目前仍执行 BM25 校园知识库检索。普通问题在配置 LLM 后可以回答，但“聊天完全不检索知识库”尚未由当前代码实现。详情见[后端说明](backend/README.md)。

## 当前功能

| 功能 | 实际实现与边界 |
| --- | --- |
| AI 助手 | Web、Android 等端接入流式对话；可结合用户授权的个人待办、课程和学习状态上下文，支持可选的网页搜索。当前聊天接口仍保留历史知识库检索链路；学校制度问题不能把通用回答当作官方结论。 |
| 消息与通知整理 | **Android** 经用户开启系统通知访问权限后，接收通知栏中已展示的微信、企业微信、QQ/TIM、学习通消息；按来源开关、群名白名单和内容规则过滤，经本地队列上传，后端分类、去重、提取可执行事项并生成通知或待办。也可手动粘贴通知。这里不读取聊天记录或应用私有数据库。 |
| 学习通同步 | 用户连接学习通账号后，后端在运行期间每日自动同步课程、课程通知、作业题干与选项、提交状态和考试等信息，重启后补同步到期任务；Android 另有定期同步任务。Web 作业详情展示已同步的题目和可用批改结果。它与“读取学习通系统通知”是两条独立来源，外部登录状态失效或需要验证时须重新连接。同步的作业、考试状态由学习通决定，CampusMate 中按只读处理。 |
| 可选教务连接 | 后端提供学校系统探测、账号绑定和课表、成绩、考试同步接口。能否获取真实数据取决于用户选择的学校、适配器和有效授权；聊天不要求先绑定学校。 |
| 个人事务与学习 | 待办、日程、课程、考试、专注模式、学习陪伴、学习状态和个人学习计划等页面及后端能力。各端功能覆盖不同，以各端说明为准。 |
| 在线课堂 | 河湾学苑将课程活动、Godot 群岛场景、MQTT 交互台、ESP32-S3 固件仿真和主页向导河羽接入同一课堂。可用电脑仿真，也可连接设备。 |
| 本地学习辅助 | Android 专注页使用 CameraX、LiteRT 和 ONNX Runtime 做本地表情、可见学习行为与在席观察；HarmonyOS 端也接入本地模型。结果是辅助观察，不代表专注程度、心理状态或学习效果。 |
| 知识库检索 | 后端保留知识库状态、文档读取和 BM25 检索，供现存聊天链路使用；内容由内部数据准备或同步工具提供，不自带某所学校的正式制度资料。 |

### 河湾学苑在线课堂

- 从主导航 `/classroom` 或课程详情 `/courses/:courseId/classroom` 进入通用在线自学课堂，可输入任意课题生成课程并按需打开物联网验证台。需要 UID 入席、看题同步、举手、投票和讨论时进入对应的 `/classroom/live` 路径。
- 打开课程生成工作台，导出后在课堂中导入兼容的 `bundle.json` 或活动 JSON。模型生成需要单独配置，活动的适配结果以导入提示为准。详见[河湾课堂启动与验收](docs/hewan-classroom.md)。

### 通知来源的端侧差异

| 客户端 | 当前能力 |
| --- | --- |
| Android | `NotificationListenerService` 读取**已展示的系统通知**；微信、企业微信、QQ/TIM 的群消息需要分别配置白名单，学习通系统通知可作为消息来源；另支持学习通账号同步。 |
| HarmonyOS | 有通知来源解析、筛选与订阅扩展代码，但系统通知订阅需要相应系统资质。普通应用不能据此承诺读取同机微信、QQ 等通知；可使用后端通知、学习通同步和手动粘贴。 |
| Web | 使用后端聚合后的通知与待办，没有手机系统通知监听能力。 |
| 微信小程序 | 提供通知查看、手动提取等演示流程，默认 Mock；不具备读取手机微信或 QQ 通知的权限。 |

## 工程组成

| 目录 | 作用 |
| --- | --- |
| [`backend/`](backend/README.md) | FastAPI、SQLite、认证、通知处理、学习通同步、AI 对话和多人讨论 |
| [`webreact/`](webreact/README.md) | React + Vite 校园主站，包含河湾学苑入口 |
| [`android/`](android/README.md) | Kotlin + Jetpack Compose；系统通知接入、学习通、专注辅助等移动端能力 |
| [`harmony/`](harmony/README.md) | ArkTS / ArkUI 客户端；部分系统能力受 HarmonyOS 权限资质限制 |
| [`wx/`](wx/README.md) | TypeScript 微信小程序；部分功能为 Mock 演示 |
| [`ml/`](ml/) | 行为模型训练、评估和导出，以及学习状态评估；表情识别训练、评估与科研资料仅在本地保留 |
| `iot-lab/` | 河湾学苑物联网课堂、MQTT broker、Godot 课堂桥、ESP32-S3 固件仿真、USB / 无线设备适配和课堂记录 |
| `godot-client/` | 河湾群岛 Godot 工程、场景、课程模板和资源。实验台读取 `runtime/iot/`，课程工作台的独立播放器可通过 `npm --prefix world-design-app run build:player` 导出 |
| `architecture/` 与 `world-design-app/` | 河湾课堂的课程编译、探究活动、世界生成、资源库、持久化合同和课程模型依赖 |
| `scripts/` | 环境配置、本地启动、接口文档同步与自动化检查 |
| `docs/` | 项目文档与设计记录 |
| `.github/workflows/` | GitHub Actions 工作流 |

系统仅有 `student` 用户角色，没有管理员端或管理 API。历史 `admin`、`teacher` 账号按普通用户处理，已有账号和学习数据保留；资源访问仍须满足本人、学校和课程范围校验。

## 本地运行

在 Windows 仓库根目录按需要选择：

首次配置可运行 `powershell -ExecutionPolicy Bypass -File scripts/local-environment.ps1 -Action Setup -ToolRoot <可写的工具目录>`。工具目录必须位于 Windows 系统盘以外；脚本将 Python 3.12、下载缓存及临时文件放入该目录，后端虚拟环境和前端依赖保留在仓库内。Node.js 需已在 PATH 中且满足 22.19 或更高版本。现有 `.env` 保留，失效的虚拟环境移动到被忽略的 `tmp/` 备份后重建；依赖按现有锁文件安装。工具路径仅记录在被 Git 忽略的 `.environment.local`，不写入共享配置。

后续使用同一脚本的 `-Action Check` 检查环境、`-Action Build` 构建 Web，或用 `-Action Start` 启动本地服务并沿用上述缓存设置。真实 AI 生成需在对应服务中配置模型。移动端和模型训练环境按各模块说明准备。

| 脚本 | 启动内容 |
| --- | --- |
| `start_all.bat` | FastAPI (8000) → 河湾课程生成工作台 (18948) → 河湾物联网课堂 (18947，默认仿真) → Vite Web (5174) |
| `start_backend.bat` | 仅 FastAPI (8000) |
| `startreact.bat` | 仅 Web (5174) |

运行 `node scripts/start-local.mjs doctor` 可检查依赖和端口。需要更改端口时设置 `CAMPUSMATE_BACKEND_PORT`、`CAMPUSMATE_WEB_PORT`、`CAMPUSMATE_IOT_PORT` 或 `CAMPUSMATE_WORLD_PORT`。仅开发校园基础功能时可组合运行 `start_backend.bat` 与 `startreact.bat`。

手动启动与测试命令见各端 README。Android/JVM 命令使用开发机已安装的 JDK 21。优先使用 `JAVA_HOME` 指向的 JDK；未设置时使用系统 `java`。执行前确认 `java -version` 为 21.x，并确保 `JAVA_HOME` 与 `PATH` 指向同一套 JDK：

```powershell
if (-not $env:JAVA_HOME) { throw '未设置 JAVA_HOME，请指向本机 JDK 21' }
$java = Join-Path $env:JAVA_HOME 'bin\java.exe'
if (-not (Test-Path -LiteralPath $java)) { throw 'JAVA_HOME 下找不到 java.exe' }
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
& $java -version
```

后端环境变量从 [`backend/.env.example`](backend/.env.example) 复制；默认 `LLM_PROVIDER=none`，通知可走规则抽取，聊天会走现有检索摘要降级。若要测试真实模型回答或课堂生成，须按对应服务配置模型提供方；不要提交 `.env` 或密钥。

## 用 Docker 部署校园主站

`deploy/docker/` 编排 `backend` 和 `webreact`。远程学生可以跟随已开启实验台的同学参与联机课堂。操作本机设备或生成课程请按[课堂与课程工作台](docs/hewan-classroom.md)配置。

```bash
cp deploy/docker/.env.example deploy/docker/.env   # 根据部署环境配置
docker compose -f deploy/docker/docker-compose.yml up --build
```

- **配置优先级**：`backend` 依次加载 `backend/.env` 与 `deploy/docker/.env`，后者覆盖前者。注意 Compose 的 `env_file` 是**无条件覆盖**：某个键只要出现在 `deploy/docker/.env`（哪怕写成空的 `KEY=`）就会覆盖 `backend/.env` 的同名值。因此不想覆盖的键要保持注释或删除，不要写成 `KEY=`；`.env.example` 里的后端密钥默认已注释，直接复制不会抹掉 `backend/.env` 的有效配置。真实密钥只写进这两个 `.env`（均被 Git 忽略），禁止提交。
- **可信反向代理**：`backend` 只信任 `webreact`(Nginx) 的固定容器地址（`FORWARDED_ALLOW_IPS`，默认 `172.28.0.2`）。动态服务仅从 `172.28.0.128/25` 分配地址，避开 Nginx `.2` 和后端 `.3`。客户端伪造 `X-Forwarded-For` 无效；宿主直连后端发布端口也不在信任范围内。若网段冲突，需同步修改 Compose 的 `subnet/ip_range/gateway`、两个静态地址及 `FORWARDED_ALLOW_IPS`，保持动态池与静态地址分离；不要设成 `*`。
- **已有网络升级**：旧编排已创建的网络需要重建才能应用新的 IPAM 分配池。先执行 `docker compose -f deploy/docker/docker-compose.yml down`，再按上面的命令启动；不加 `-v`，保留已有数据卷。请在允许短暂停机时执行。

## 已知边界

- 当前聊天**仍有知识库检索**，与“纯通用、无知识库检索”的目标不一致；这需要单独调整后端聊天编排及相关测试，不能只改 README 宣称已经完成。
- 仓库不自带任何学校的正式通知或教务数据。可选教务连接和学习通同步都依赖用户实际绑定、适配器及外部登录态；手机消息接入仅限系统实际展示、用户授权且通过筛选的通知。
- HarmonyOS 的跨应用通知读取受系统资质限制；微信小程序的 AI、知识库和表情相关演示内容标注为 Mock。
- 本地视觉模型输出不能用于医学、心理诊断；跨设备和环境效果仍需验证。

仓库开发与提交约定见 [`AGENTS.md`](AGENTS.md)。
