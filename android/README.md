# CampusMate AI — Android 移动端

CampusMate AI 的原生 Android 客户端，面向个人学习、消息整理和日常事务。AI 对话的产品定位是通用助手；当前后端聊天接口仍保留历史知识库检索，见[主 README](../README.md)。

## 技术栈

- **Kotlin** + **Jetpack Compose**(Material 3)
- **Navigation Compose** 路由
- **Retrofit** + **Moshi** + **OkHttp** 网络(Mock/Real 双模式)
- **DataStore Preferences** 本地持久化
- **CameraX** + **ML Kit** 人脸检测 + **LiteRT** 表情分类
- **Media3 ExoPlayer** 视频背景
- **Kotlin Coroutines + Flow** 异步

## 项目结构

```
app/src/main/java/com/example/campusai/
├── data/
│   ├── expression/          # 表情识别模块(CameraX + ML Kit + LiteRT, Mock/Real 双实现)
│   ├── focus/               # 专注状态处理
│   ├── local/               # DataStore 本地持久化
│   ├── model/               # 数据模型(User/Notice/Task/Course/ChatMessage/ext.)
│   ├── remote/              # Retrofit API 客户端与服务接口
│   └── repository/          # Repository 层(统一数据入口, Mock/Real 可切换)
├── ui/
│   ├── components/          # 通用组件与动效(EnterAnimation/CampusVideoBackground/ext.)
│   ├── navigation/          # AppNavHost(Navigation Compose 路由图)
│   ├── screens/             # 业务页面
│   ├── strings/             # 字符串资源
│   └── theme/               # Material 3 主题(Color/Type/Motion)
└── MainActivity.kt          # 入口 Activity
```

## 业务页面

| 模块 | 路径 |
|------|------|
| 仪表盘 | `ui/screens/dashboard/` |
| 登录 | `ui/screens/login/` |
| 通知 | `ui/screens/notifications/` |
| 待办任务 | `ui/screens/tasks/` |
| AI 助手 | `ui/screens/counselor/` |
| 专注自习 | `ui/screens/focus/` |
| 课程 | `ui/screens/courses/` |
| 考试 | `ui/screens/exams/` |
| 个人中心 | `ui/screens/profile/` |
| 设置 | `ui/screens/profile/SettingsScreen.kt` |

## 通知整理与学习通

用户在系统设置中授权通知访问后，`data/notification/CampusNotificationListenerService.kt` 接收**系统通知栏实际展示**的消息。当前识别微信、企业微信、QQ/TIM、学习通；微信、企业微信和 QQ 群聊分别使用来源开关与群名白名单，普通闲聊会被过滤。捕获结果进入 Room 本地队列，WorkManager 批量上传到后端分类、去重，并从可执行通知中生成待办。通知页面也提供手动粘贴提取入口。这不读取聊天记录或任何应用私有数据库。

学习通还有独立的账号连接与同步链路：后端同步课程、课程通知、作业和考试；Android 可定期触发同步，并提示登录态失效或需重新验证。学习通系统通知监听只是辅助来源，不等同于账号同步。

图书馆入口使用这条账号链路，只展示 `provider=chaoxing` 的真实课程。学生可在图书馆连接或同步学习通，再打开课程查看已同步的资料、知识点和河湾学苑入口，并把课程或知识点作为目标带入自习室。结束时填写的学习感受会显示在总结、专注记录及相应课程的学习足迹中。自习室提供安静专注、AI 陪伴和摄像头专注三种可选方式；摄像头方式在进入专注后申请权限，本机观察结果仍需后续校准。

## 河湾学苑在线课堂

从校园地图、图书馆或专注大厅进入河湾学苑，Android 会在系统浏览器打开主站 `/classroom`。课程详情使用 `/courses/{courseId}/classroom`。只把课程 ID 作为编码后的路径段传给主站，网页首次进入需独立登录。实验台和联机互动由 [Web 主站](../docs/hewan-classroom.md) 提供。离开网页后，Android 专注记录只统计应用里的专注时段。

在 `android/local.properties` 设置 `HEWAN_WEB_ORIGIN=https://study.example.org`，替换为实际 Web 站点，不填 API 路径、查询参数或登录信息。Gradle 的 `-PHEWAN_WEB_ORIGIN=...` 覆盖这个值。Release 和 Demo 构建只接受 HTTPS。Debug 额外允许本机回环地址和模拟器宿主机的 HTTP 地址。

Debug 未配置时，模拟器通过 `http://10.0.2.2:5174` 访问主站。此时网页按远程学生模式运行，可以加入联机课堂，无法直接访问电脑回环地址上的实验台。模拟器与真机均可通过下面的端口映射调试完整实验台。

### 通过 ADB 调试本机实验台

先从仓库根目录运行 `start_all.bat`。启动模拟器或连接一台开启 USB 调试的 Android 设备，在 `android/` 下执行以下命令，将网页、物联网实验台和课程工作台的本机端口映射到设备。主站代理后端接口。调试应用本身的登录如需连接本机 API，还需按下文配置 `API_BASE_URL`。

```powershell
adb reverse tcp:5174 tcp:5174
adb reverse tcp:18947 tcp:18947
adb reverse tcp:18948 tcp:18948
.\gradlew.bat :app:installDebug -PHEWAN_WEB_ORIGIN=http://127.0.0.1:5174
```

调试结束后，分别执行 `adb reverse --remove tcp:5174`、`adb reverse --remove tcp:18947` 和 `adb reverse --remove tcp:18948`。

## 语音输入

CPM 文字输入框使用 `SpeechInputButton`，将单声道 16kHz PCM16 WAV 上传到后端 `POST /assistant/asr`，识别结果追加到当前草稿；CPM 在识别等待期间输入的新文字也会保留。该能力由后端 SenseVoice 推理，与自习室系统语音识别和 RTC 通话分别管理。

录音最多 60 秒，按 PCM 帧数截断，达到上限自动释放麦克风并提交识别；正在录音时，即使页面正在发送消息也能手动结束。录音初始化、停止等待与文件清理在后台线程执行。应用进入后台或离开组件时取消录音/识别并清理临时文件；旧请求不再回填，重新进入后需重新录制。ASR 使用独立的 60 秒读取、75 秒总请求超时，保留原有鉴权与 Token 刷新；空文本提示重说，服务繁忙提示稍后重试。

回归测试覆盖 CPM 草稿编辑/回复期间的识别回填，以及录音上限与资源释放。JVM 测试须使用下文指定的本地 JDK；模拟器与真机的权限拒绝、锁屏/后台、录满 60 秒及 RTC 同时使用麦克风仍需验收。接口约定见[语音输入契约](../docs/api/10-assistant-knowledge.md#post-apiv1assistantasr)。

## 构建配置

| 配置 | 值 |
|------|-----|
| compileSdk | 35 |
| minSdk | 28 |
| targetSdk | 34 |
| JVM Target | 17 |
| Compose BOM | 2024.04.01 |
| 默认 API 地址 | `http://10.0.2.2:8000/api/v1/` |

### 构建命令

Gradle/JVM 命令使用开发机已安装的 JDK 21。优先使用 `JAVA_HOME` 指向的 JDK；未设置时使用系统 `java`。执行前确认 `java -version` 为 21.x，并确保 `JAVA_HOME` 与 `PATH` 指向同一套 JDK：

```powershell
if (-not $env:JAVA_HOME) { throw '未设置 JAVA_HOME，请指向本机 JDK 21' }
$java = Join-Path $env:JAVA_HOME 'bin\java.exe'
if (-not (Test-Path -LiteralPath $java)) { throw 'JAVA_HOME 下找不到 java.exe' }
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
& $java -version
```

```powershell
Set-Location (Join-Path $repoRoot 'android')
.\gradlew.bat :app:assembleDebug

# 真机调试时按本机网络环境传入后端地址
.\gradlew.bat :app:assembleDebug -PAPI_BASE_URL=http://<LAN_IP>:8000/api/v1/
```

## 表情识别

专注自习页面已接入 CameraX + ML Kit 本机人脸检测 + LiteRT 表情分类，保留 Mock/Real 双模式。

- 模型文件: `app/src/main/assets/expression_model.tflite`
- 实现: `data/expression/` (含 `RealExpressionRecognitionService` / `MockExpressionRecognitionService`)
- 隐私: 画面不保存、不上传、不写日志，仅在用户主动授权且专注计时运行中分析
- 详见主 README 的"CNN 面部表情识别"章节

联合模型按固定顺序输出七类表情和 `boredom/confusion/frustration` 三项原始 logits。
七类单独使用温度校准 softmax；新增状态分别使用 sigmoid，可以同时出现，十项不合计为 100%。
界面展示各项置信度，置信度不能解释为准确率。学习状态只在同一追踪人脸积累四帧后显示，
先平均状态 logits，再应用 validation 拟合的校准参数；人脸变化、无脸、质量不合格和暂停时清空。
四帧实时滑动窗口与 DAiSEE 均匀采样视频帧的分布不同，仍需前摄实机评估。
聊天继续使用通过原七类稳定性和置信度门槛的表情信号。

## Focus 架构与生命周期

`ExpressionSessionManager` 是 Activity-owned 的专注会话协调器。表情识别与行为识别共用一条 `FocusCameraPipeline`，不为行为识别启动第二个摄像头。CameraX 只有在“辅助开启 + 摄像头权限 + 计时运行 + 页面可见 + App 在前台”且模式为 `FOCUS` 时运行；暂停、离开页面或生命周期结束时会解绑/暂停 camera use case。

专注页会把端侧已有行为/在席/表情观察翻译成“小伴老师”提醒：异常需持续数秒才出现，同类 3 分钟冷却、全局 45 秒冷却、每堂最多 8 次；恢复学习后给一次表扬。`SMART_GUARD` 模式下默认用系统 TTS 朗读，提醒卡也可关闭语音。该提醒只描述可观察行为，不作为专注度评分、心理判断或学习效果结论。

`attachLifecycle` / `detachLifecycle` 与 `attachPreview` / `detachPreview` 分别管理生命周期和预览；`release()` 会取消结果、状态和行为 collector jobs，解绑并释放 CameraX pipeline、行为 analyzer、表情服务和模型资源。

### 沉浸式场景专注

专注执行页默认进入“雨夜自习室”，并可切换“静谧图书馆”和“林间晨读”。三套竖屏背景与对应的循环环境声均为项目原创资产；场景选择、环境声开关和音量会保存在本机。

- 机器人位于独立的稳定前景层，场景切换只淡化背景，不会重建或打断机器人、语音状态动画。
- 环境声默认关闭；开启后仅在专注计时运行且 App 位于前台时播放，暂停或进入后台会柔和静音。
- AI 聆听、思考或回答时，环境声会自动降低，避免遮盖对话。
- 计时器、场景控制和学习观察使用自适应液态玻璃面板；低版本 Android 自动退化为轻量半透明面板。

## 本地行为识别演进与学习状态辅助

行为识别是设备端辅助观察，不是专注度、心理状态或学习效果判断。当前模型演进如下：

| 版本 | 输出类别 | 模型 | 用途 |
|------|----------|------|------|
| V1 | `READING` / `WRITING` | `assets/models/behavior/rgb_resnet18.onnx` | 研究基线，识别阅读与书写 |
| V2 | `READING` / `WRITING` / `PHONE_USE` | `assets/models/behavior/rgb_resnet18_v2.onnx` | 扩展手机使用类别，保留回滚路径 |
| V3.2 | `IDLE` / `VISIBLE_STUDY` | `assets/models/behavior/campusmate_visible_study_v32.onnx` | 无人物 ROI 或 V3.4 不可用时的安全回退 |
| V3.4 | `READING` / `WRITING` / `PHONE_USE` / `IDLE` | `assets/models/behavior/campusmate_behavior_v34.onnx` | 当前单帧主模型，在人物 ROI 上运行 |
| V4 TSM | 上述类别 + `COMPUTER` | `assets/models/behavior/campusmate_tsm_mobilenetv2_v4.onnx` | 8 帧低频时序确认，与 V3.4 融合 |

当前默认使用 V3.4 单帧模型与 V4 TSM 时序模型的混合链路。历史 ONNX 文件都保留，因为目前是科研/开发阶段，需要比较模型演进、保证实验可复现并提供 V3.2 回退。

### V1.1 工程优化

V1.1 延续 V1 的 READ/WRITE 语义，但完善了共享 CameraX pipeline、异步单线程推理、16 帧滑动窗口、推理 busy 时不重复调度、Bitmap ownership/recycle 和 Focus 生命周期释放。UI 主线程只消费 Flow 结果，不执行 ONNX 推理。

### V3.4 + V4 产品语义与数据流

V3.4 对最新采样图片识别 `READING`、`WRITING`、`PHONE_USE` 和 `IDLE`。V4 TSM 从连续相机流中保留最近 8 张采样图片，仅在低置信度、类别变化、手机交互或周期确认时运行，并补充 `COMPUTER` 时序类别。

当人物 ROI 暂时不可用或 V3.4 加载失败时，系统回退到 V3.2 二分类。V3.2 的 `IDLE / VISIBLE_STUDY` 与 V4 标签空间不兼容，因此回退结果不会参与 TSM 融合，并会清空此前的时序证据。

数据流为：

```
CameraX
→ FocusCameraPipeline / CameraFrame
→ BehaviorAnalyzer（400 ms 采样与单线程推理调度）
→ HybridBehaviorRecognitionEngine
   ├─ OnnxBehaviorRecognitionEngine（V3.4 单帧；必要时回退 V3.2）
   └─ OnnxTsmBehaviorRecognitionEngine（最近 8 帧、按条件低频运行）
→ BehaviorHybridPolicy（仅融合标签兼容的 V3.4 + V4 输出）
→ BehaviorPredictionTemporalSmoother（EMA 概率平滑）
→ BehaviorSignalProcessor（启动观察、稳定判定）
→ LearningContinuityStateMachine（会话级连续性）
→ BehaviorObservationHistory（最近 5 分钟节奏统计）
→ FocusScreen（学习状态、节奏与本次观察摘要）
```

稳定结果会映射为 `OBSERVING`、`STUDYING`、`THINKING_OR_ADJUSTING` 和 `PAUSED`。学习中短暂出现 `IDLE` 时，前 8 秒仍保留学习状态，8～20 秒显示“短暂思考或调整中”，超过 20 秒才进入“暂时停顿”。`BehaviorSignalProcessor` 负责观察期、时间窗和稳定判定；`LearningContinuityStateMachine` 只改变产品层连续性，不改变底层模型标签。

`BehaviorObservationHistory` 是当前 Focus session 的内存历史，按最近 5 分钟裁剪统计学习、暂停、最长连续学习和 meaningful switch；`FocusScreen` 通过 `behaviorObservation` Flow 显示学习节奏卡片和本次观察摘要。

### V3.2 回退

`BehaviorModelSelection` 只有在 V3.4 可用且人物 ROI 有效时选择 V3.4，否则自动使用 V3.2。需要进行受控回滚时，可在调用 `select` 时传入：

```kotlin
enableV34 = false
```

混合引擎检测到 V3.2 或模型不可用状态时会绕过 TSM 并清空时序缓存，恢复 V3.4 后需要重新积累 8 张兼容帧。

### 主要实现文件

- `data/behavior/OnnxBehaviorRecognitionEngine.kt` — 模型加载、预处理、推理、softmax 与版本类别映射
- `data/behavior/HybridBehaviorRecognitionEngine.kt` — V3.4 单帧与 V4 TSM 调度、兼容性保护和结果融合
- `data/behavior/OnnxTsmBehaviorRecognitionEngine.kt` — 8 帧 TSM 模型加载与推理
- `data/behavior/BehaviorAnalyzer.kt` — 16 帧缓冲、并发推理控制、异常恢复与 Bitmap 回收
- `data/behavior/BehaviorSignalProcessor.kt` — 观察期、时间窗口与稳定状态输出
- `data/behavior/LearningContinuityStateMachine.kt` — 会话级连续性状态
- `data/behavior/BehaviorObservationHistory.kt` — 最近 5 分钟 Focus session 节奏历史
- `data/expression/ExpressionSessionManager.kt` — 共享 CameraX pipeline、collector jobs 与生命周期释放
- `ui/screens/focus/FocusScreen.kt` — 学习状态、节奏与开发者工具 UI

### 调试采集与隐私边界

Debug 构建可在专注页的开发者工具中采集 `idle` 与 `visible_study` 目标域样本；界面和 exporter 都由 `BuildConfig.DEBUG` 守门，Release 构建无法通过该入口开启图片采集。正常运行时：

- 摄像头图像只在设备端预处理和 ONNX 推理
- 不上传服务器、不写原始图像日志
- 默认不保存原始实时摄像头画面
- Debug 导出有 24 张图片、24 条待写预测、512 KB CSV、每个 session 180 张图片且每个标签最多 8 个 session 的上限；长期开发采集仍应定期清理 app-private debug/dataset 目录

模型训练与评估说明见 [`../ml/behavior_recognition/README.md`](../ml/behavior_recognition/README.md)。

### 用模拟器验证 Android Rust 内核

单帧 V3.2／V3.4 和 8 帧 TSM 行为识别通过 JNI 把缩放后的 ARGB 像素批量写入 ONNX 的浮点缓冲区。单帧做 ImageNet 归一化，TSM 按帧写入原始 0–255 RGB，归一化由模型执行。LiteRT 表情识别通过同一原生库做灰度转换和 NHWC 张量填充，按模型配置使用 RGB、单通道灰度或灰度复制。Bitmap 缩放、模型和生命周期由现有 Android 代码管理。

共用相机管线也通过同一原生库，把直接缓冲区中的 `YUV_420_888` 整帧转为 ARGB。JNI 按每个平面的实际起始位置、读取范围、行步长和像素步长读取，写入既有的线程内像素缓冲。非直接缓冲区使用 Kotlin 转换。Bitmap 创建、旋转与镜像仍由 Android 处理。

八帧 TSM 复用相邻窗口中同一 Bitmap 的缩放后像素。Bitmap 内容变更时重新读取，模型重置或关闭时释放缓存。Rust 按窗口顺序把各帧写入现有 ONNX 输入，保留重复帧和原始 RGB 数值。

Gradle 检测到 PATH 上的 `cargo-ndk` 和 SDK 内的 NDK 时，会在常规构建中先生成并打包 ARM64 和 x86_64 原生库。可用 `ANDROID_NDK_HOME` 指定 NDK。工具链缺失时，或显式使用 `-PbehaviorRust=false` 时，构建使用 Kotlin。运行时遇到原生库缺失或无法加载，也会回到 Kotlin 转换。

准备 JDK 21、Rust、Android NDK 和 `cargo-ndk`，在 `android/` 中运行：

```powershell
rustup target add aarch64-linux-android x86_64-linux-android
.\gradlew.bat :app:assembleDebug
.\gradlew.bat -PbehaviorRust=true -PbehaviorRustProbe=true :app:connectedDebugAndroidTest "-Pandroid.testInstrumentationRunnerArguments.class=com.example.campusai.data.behavior.BehaviorRustTensorTest"
.\gradlew.bat -PbehaviorRust=true -PbehaviorRustProbe=true :app:connectedDebugAndroidTest "-Pandroid.testInstrumentationRunnerArguments.class=com.example.campusai.data.expression.CameraYuvRustTest"
.\gradlew.bat -PbehaviorRust=true -PbehaviorRustProbe=true :app:connectedDebugAndroidTest "-Pandroid.testInstrumentationRunnerArguments.class=com.example.campusai.data.behavior.TsmRustBatchTest"
```

`-PbehaviorRust=true` 在缺少工具链时报错。`-PbehaviorRustProbe=true` 只把 Debug 包改为 `com.example.campusai.rustprobe`，方便与日常安装并存。设备端测试覆盖单帧、8 帧和表情张量的逐位对照及打包模型的合成图像推理。日志标签 `BehaviorRustBenchmark` 的耗时包含 JNI 和输入复制，用于模拟器对比。

`CameraYuvBenchmark` 用合成的 640×480 帧比较 Kotlin 和 Rust 转换延迟，包含 JNI 和输出数组访问开销。它测量像素转换，Bitmap 创建、摄像头采集及模型推理在测量范围之外。

`TsmRustBenchmark` 测量 7 帧重叠的八帧 TSM 输入准备时间，包含 JNI 边界。ONNX 推理时间在测量范围之外。

## 运行要求

- Android Studio Hedgehog (2023.1.1) 或更高版本
- JDK 21（使用开发机 JDK；JVM target 仍为 17）
- Android SDK 34
- 模拟器或 Android 8.0+ 真机

## 更多信息

- 项目规范: 参见仓库根目录 [`AGENTS.md`](../AGENTS.md)
- 后端 API: 参见 [`backend/README.md`](../backend/README.md)
- 表情识别训练、评估与科研资料仅在本地保留，不随仓库分发；客户端运行所需模型与元数据保留在 `app/src/main/assets/`。
