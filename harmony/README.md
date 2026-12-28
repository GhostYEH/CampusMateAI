# CampusMate AI · HarmonyOS NEXT

`harmony/` 是独立的 ArkTS / ArkUI 客户端，界面与主要功能入口参考 Android。AI 助手面向通用对话；当前真实后端聊天仍保留知识库检索，见[主 README](../README.md)。

## 河湾学苑

课程列表和详情支持从系统浏览器进入河湾学苑。在 api.local.properties 中填写 HEWAN_WEB_ORIGIN，例如 https://campus.example.edu。请使用可访问的主站地址，勿填写后端接口、路径或令牌。浏览器单独登录。未配置生产地址并使用本机开发主机时，默认访问本机 5174 端口。真机应使用 HTTPS 部署或显式的端口映射。

## 环境与构建

- DevEco Studio：通过本机环境变量 `DEVECO_HOME` 指向安装目录
- HarmonyOS / OpenHarmony SDK：6.1.1（API 24）
- Hvigor `modelVersion`：6.1.1

PowerShell 构建命令：

```powershell
$hvigor = Join-Path $env:DEVECO_HOME 'tools\hvigor\bin\hvigorw.bat'
$env:PATH = "$(Join-Path $env:DEVECO_HOME 'tools\node');$(Join-Path $env:DEVECO_HOME 'tools\hvigor\bin');$env:PATH"
$env:DEVECO_SDK_HOME = Join-Path $env:DEVECO_HOME 'sdk'
& $hvigor assembleApp --no-daemon
```

单元测试：

```powershell
& $hvigor test --no-daemon
```

构建产物：`entry/build/default/outputs/default/app/entry-default.hap`。

## 本地表情与学习行为识别

两条识别链路都在 HarmonyOS 设备本地执行，不上传、不保存相机画面：

- 表情识别使用 `rawfile/models/expression/campusmate_expression_v2.ms`。用户只有在 CPM/AI 页明确同意并授予相机权限后才会启动；离开 CPM 页、应用转入后台、退出登录或组件销毁时会停止。链路为 `MindSporeExpressionProvider -> ExpressionRecognitionService -> withExpressionSignal`；只有通过人脸质量、置信度、连续稳定性和时效检查的标签才会随对话发送。

联合模型的十项输出包含七类表情和独立的无聊、困惑、挫败置信度。七类使用温度校准 softmax，
三个状态分别使用 sigmoid，允许同时出现，十项不会合计为 100%。学习状态积累四帧后显示，
先平均原始 logits，再应用 validation 拟合的校准参数；无脸、多脸、质量不足或暂停时清空窗口。
当前人脸连续性使用裁剪框的变化约束，不能替代人物身份识别；实时采样分布和前摄效果须在真机验证。
聊天仍仅使用经过门槛检查的原七类稳定信号，新增状态置信度用于本机展示。
- 学习行为识别使用 `rawfile/models/behavior/campusmate_behavior_v34.ms` 单帧人体 ROI 模型，并在需要时用 `rawfile/models/behavior/campusmate_tsm_mobilenetv2_v4.ms` 的 8 帧时序结果做确认与融合。TSM V4 缺失或推理失败时会明确降级为 V3.4，不伪造时序结果；不稳定、无人或已停止的结果不会显示为稳定标签或触发提醒。
- 行为相机只在后端成功创建或恢复 `focus` 专注会话后启动；短休息/长休息不启动，暂停、结束、切换模式、返回、页面隐藏和组件销毁都会停止。相机或模型失败不会回滚已成功的后端会话。相机帧最快每 500 ms 分析一次。

行为模型的输入/输出契约、标签、校准参数、SHA-256 和 TSM 转换对齐阈值记录在 `rawfile/models/behavior/model_card.json`。

### 行为图像原生预处理（待平台验收，未默认启用）

`native/behavior-rs` 是 `BehaviorRoiPreprocessor.toNchw` / `BehaviorFullFramePreprocessor.toChw` 的 Rust 内核，`entry/src/main/cpp` 提供 N-API 桥接和类型声明。它保留 ROI 各边扩 10% 与裁剪、半像素双线性坐标、边缘 clamp、RGB 通道前 3、NCHW/CHW 布局、V3.4 的 ImageNet 归一化和 TSM 的 0..255 未归一化输出。

构建（`DEVECO_HOME` 指向 DevEco Studio）：

```powershell
$env:DEVECO_HOME = '<DevEco Studio 安装目录>'
python scripts/build_behavior_native.py --verify
```

产物为 `entry/libs/arm64-v8a/libbehavior_preprocess.so`，ArkTS 侧对应导入名是 `libbehavior_preprocess.so`。Rust 静态库和 N-API 产物不提交；`entry/build-profile.json5` 也尚未切到 `externalNativeOptions`，因为当前开发机只有 API 26 SDK、无在线设备，ArkTS 包本身还被既有 `AgentRuntimeModels` / `ExpressionPreprocessingLoader` 编译错误阻塞。默认仍走 ArkTS 实现；在 API 24 签名包和真机上通过逐元素、帧耗时、内存及摄像头链路验收后，才把 `BehaviorRoiPreprocessor.toNchw` / `BehaviorFullFramePreprocessor.toChw` 切到原生返回。

主机对照工具（需要先构建 `native/behavior-rs` 的 `behavior-oracle`）：

```powershell
node tools/verify-behavior-parity.mjs --oracle <behavior-oracle.exe> --bench
python tools/verify-behavior-model.py --oracle <behavior-oracle.exe>
```

前者逐元素比较 ArkTS 公式与 Rust，当前 6 组图像（纯色、渐变、单列、单像素、贴边 ROI、非方形/小数 ROI）全部 bit-exact；后者把 Rust 张量送入导出的 ONNX 模型，报告 V3.4 logits、TSM logits 和距 0.30/0.05 阈值的最近样本。ONNX Runtime 只用于主机模型对照，不等于设备 MindSpore Lite 运行时验收。

## 已接入页面

- 与 Android 相同素材的全屏视频登录页、海报兜底、渐变、账号/密码校验和真实登录
- 首页、课程、待办、AI 校园助手、我的五栏浮动导航
- 考试安排、专注自习
- 通知整理、文件、校园论坛、收藏、系统设置、账号与隐私、关于
- 深浅主题、减少动态效果、退出登录

## 原生导航与页面转场

登录后的五栏主界面是 ArkUI `Navigation` 的根页面，所有二级页面均由同一个 `NavPathStack` 管理，并使用标准 `NavDestination` 承载。社区详情与编辑、扫码确认、教务登录与课表等连续流程会形成真实的页面栈；页面标题栏返回、系统返回键和侧滑返回共享同一套 Pop 语义。

课程详情、待办详情、考试详情/编辑、通知详情/来源设置和课表课程详情也使用子路由；筛选项、确认弹窗和手动整理结果仍保留在所属页面内，不会伪装成独立页面。

二级页面使用 Navigation 的系统默认 Push/Pop 转场：打开时从右向左进入，关闭时从左向右退出，并由系统处理非线性曲线和交互式返回进度。开启“减少动态效果”后，路由入栈、出栈和清栈均禁用转场动画。

登录后会从真实后端读取用户、课程、待办、校园通知、论坛热门帖子、考试、专注记录、文件和收藏；AI 对话、待办完成/恢复、专注开始/暂停/继续/结束也调用真实接口。

## 后端地址

API Base URL 集中在 `entry/src/main/ets/core/ApiConfig.ets`，业务页面不直接写地址。

- Debug（DevEco Previewer 同机）：`http://127.0.0.1:8000/api/v1`
- Debug（独立 DevEco Emulator）：需把 `ApiConfig.ets` 中的 `DEV_HOST` 改为 Windows 宿主机当前局域网 IPv4（PowerShell `ipconfig` 查看），例如 `192.168.1.100`，再重新构建。**不要把具体局域网 IP 提交到仓库。**
- Release：`https://api.campusmate.example.com/api/v1`（正式 HTTPS 占位，禁止 HTTP）

HarmonyOS Emulator 没有 Android 的 `10.0.2.2` 宿主机映射，`127.0.0.1` 在独立模拟器中指向模拟器自身而非 Windows，因此 Emulator 调试必须使用 Windows 局域网 IPv4。

后端必须 `uvicorn app.main:app --host 0.0.0.0 --port 8000`，且 Windows 防火墙允许 Private 网络 TCP 8000 入站。

## 原样迁移的视觉资源

- `login_campus.mp4`
- `campus_login_poster.png`
- `exam_calendar_hero.png`
- 个人头像参考图

这些资源均复制到鸿蒙目录，未修改 Android 原文件。

## 已验证能力与平台差异

认证已保存 access/refresh 双 token，并支持并发 401 的单航班刷新、刷新后原请求重放一次以及会话失效清理。敏感 token 由独立 TokenStore 使用 AssetStoreKit 保存，不写入普通 Preferences 或日志。

`ohos.permission.SUBSCRIBE_NOTIFICATION` 是 `system_basic`、`system_grant` 权限，不是普通运行时权限。工程注册了 `NotificationSubscriberExtensionAbility` 和授权入口；通知页会调用 `notificationExtensionSubscription.openSubscriptionSettings` 打开系统授权页，并在返回后通过 `isUserGranted` 刷新状态。该能力仍需在 AGC/签名配置中获得对应资质；没有权限证书时不能安装或不能打开授权页。该订阅接口不等同于普通应用可无条件读取同一手机上的微信、企业微信、QQ/TIM 通知。当前可用来源仍包括后端站内通知、学习通账号同步和用户手动粘贴；来源解析、三个 IM 独立白名单、群名精确匹配与本地分类继续采用 fail-closed。

通知可靠队列尚未完成：当前本地记录仍使用 Preferences，不是 ArkData/RDB Outbox，失败重试与 App 重启恢复不能视为已对齐。

表情与行为模型已完成本地代码接入、契约测试和 API 24 SDK 编译；这不等于已通过带前置摄像头的 API 24 真机验收。权限弹窗、摄像头帧回调、真机 MindSpore Lite 加载和前后台切换仍是发布前必验项。

HAP 当前未配置项目签名；连接模拟器或真机后，先在 DevEco Studio 的 Signing Configs 中使用开发者调试证书重新构建，再执行：

```powershell
$hdc = Join-Path $env:DEVECO_SDK_HOME 'default\openharmony\toolchains\hdc.exe'
& $hdc list targets
& $hdc install -r '.\entry\build\default\outputs\default\app\entry-default.hap'
& $hdc shell aa start -b com.example.campusmate -a EntryAbility
& $hdc shell hilog -x | Select-String 'CampusMate|MindSpore|Camera|EntryAbility'
```

验收时应在真机上分别覆盖：首次拒绝/同意相机权限、CPM 页进出与前后台、专注开始/暂停/继续/结束、休息模式、无人体画面、TSM 降级以及 `COMPUTER` 连续确认。
