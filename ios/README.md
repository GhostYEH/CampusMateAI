# CampusMate iOS

CampusMate 的原生 iOS 客户端，Swift 6 + SwiftUI，最低 iOS 17，支持 iPhone 与 iPad。界面、品牌资产与交互流程以当前 Android 客户端为准；系统能力（返回手势、键盘、文件/照片选择、分享、预览、日期选择、权限弹窗、本地通知、触觉反馈、动态字体、无障碍）在保留 Android 产品设计的前提下接入。

## 运行

1. 使用 Xcode 16 或更新版本打开 `CampusMate.xcodeproj`。
2. 选择 `CampusMate` Scheme 和一个 iPhone / iPad 模拟器。
3. 按 `⌘R` 运行，或在登录页的「服务连接」中填写后端地址。

真机运行前，在 Target → Signing & Capabilities 选择开发团队，并把占位 Bundle Identifier `com.example.campusmate` 改成自己的唯一标识。

## 结构

```text
ios/
├── CampusMate.xcodeproj/            # Xcode 工程与共享 Scheme
├── CampusMate/
│   ├── App/                         # AppModel、分页资源、共享行视图
│   ├── Design/                      # CampusTheme（色板/字号/玻璃）、JournalStyle（手账纸张）
│   ├── Navigation/                  # CampusRoute、沉浸式页面骨架、二级导航与工作流 chrome
│   ├── Features/
│   │   ├── Home/                    # Twilight 校园场景首页（场景热点 + 五个拱门入口）
│   │   ├── Auth/                    # 登录（校园短片背景 + 海报兜底）
│   │   ├── Courses/                 # 图书馆书架、课程藏书详情、知识点、班级
│   │   ├── Tasks/                   # 待办手账、任务卡编辑/导入、待办日历
│   │   ├── Notices/                 # 通知与提醒、通知详情
│   │   ├── Exams/                   # 考试倒计时、时间线、编辑
│   │   ├── Community/               # 校园论坛、热门话题、发帖与评论
│   │   ├── Focus/                   # 自习室、沉浸式专注、总结、学习足迹、签到
│   │   ├── Assistant/               # CPM 对话与工作流入口
│   │   ├── Hewan/                   # 河湾学苑浏览器入口
│   │   ├── Workflows/               # 目标、学习计划、期末复习、课程研究、通知事务
│   │   ├── Profile/                 # 我的、账号、设置、个人文件与收藏、扫码登录
│   │   └── Integrations/            # 学习通、教务系统
│   ├── Platform/                    # Keychain、音频、实时语音、通知提醒、可信 WebView
│   ├── Resources/                   # 从 Android 复制的环境声（转 m4a）与登录短片
│   └── Assets.xcassets/             # 从 Android drawable-nodpi 复制的品牌素材
├── CampusMateUITests/               # 原生 UI 流程与主要界面截图
└── scripts/validate.py              # 隔离后端 + Core 测试（可加 --ui）
```

## 设计来源

- 色板、字号、圆角、玻璃与手账质感来自 `android/.../ui/theme`、`ui/components/CampusKit.kt`、`ui/screens/tasks/TaskJournalStyle.kt`。
- 首页布局来自 `TwilightDashboardScreen.kt`（场景比例 841:1870、三个场景热点、五个拱门入口）。
- 图书馆、待办、通知、考试、社区、我的、自习室、CPM均按对应 Android 屏幕的层级与组件重建。
- 图片、视频与环境声直接取自 `android/app/src/main/res/drawable-nodpi` 与 `res/raw`；Ogg 环境声在导入时转为 m4a。

## 构建与测试

```bash
xcodebuild -project CampusMate.xcodeproj -scheme CampusMate -configuration Debug \
  -destination 'platform=iOS Simulator,id=<UDID>' \
  -derivedDataPath /tmp/campus-dd build
```

`ios/scripts/validate.py` 会启动一个显式指定临时数据库的隔离后端，运行 CampusCore 测试；加 `--build` 会继续构建 App target（需要完整 Xcode），加 `--ui --device <UDID>` 会继续运行原生 UI 测试。脚本拒绝复用已占用 18927 端口的服务。模拟器构建使用 Xcode 默认签名，不要设置 `CODE_SIGNING_ALLOWED=NO`：禁用签名可能使模拟器应用缺少钥匙串访问所需的签名权限，导致登录和会话恢复测试失败。

在受限沙箱中（SwiftPM 无法应用 sandbox profile 时）需要额外传入：

```bash
OTHER_SWIFT_FLAGS='$(inherited) -disable-sandbox'
```

并在运行前执行 `defaults write com.apple.dt.Xcode IDEPackageSupportDisableManifestSandbox -bool YES`。这是本机环境的绕过方式，不写入工程配置。

## 已知边界

- iOS 不能读取其他应用的通知：通知整理使用服务端同步、手动粘贴提取和本机提醒，不提供虚假的通知监听。
- 学习通和语音客户端已接入；真实学校连接、语音效果与后台音频仍需账号、服务及真机验收。
- iOS 的 RTC 音视频 SDK、摄像头模型推理、数字人渲染与相机二维码扫描尚未实现；网页登录二维码需要粘贴内容。不得将这些能力表述为仅待真机验收。
- 模型共建使用系统照片选择或相机拍摄单张图片，上传后可按编号删除自己的样本；multipart 契约已有自动化测试，照片选择、真实相机与上传流程仍需在目标设备验收。
- 本地提醒按当前账号的完整待办/考试快照统一调度，遵守已完成状态、考试提醒开关及待办提前量；退出账号、切换服务或关闭提醒会清除旧通知。

## 河湾学苑

首页和图书馆的「河湾学苑」进入主站教学页。课程详情和有关联课程的学习通作业复习会带上课程编号。确认链接后用系统浏览器打开，首次使用需独立登录。联机互动、实验台与课程生成由主站提供，iOS 不直接操作硬件，不向网页传递令牌、作业题目或登录 Cookie。

在 Xcode 中设置 CampusMate 目标的 `HEWAN_WEB_ORIGIN`，例如 `https://campus.example`。请填写对设备可达的 Web 主站地址，省略路径、查询和片段。地址会写入 Info.plist 的 `HewanWebOrigin`，只添加 `/classroom` 或 `/courses/{courseId}/classroom`。部署时主站和实验台都需要对设备可达。Release 构建仅接受 HTTPS。

Debug 构建连接本机后端时，未配置的主站会回退到 `http://127.0.0.1:5174`。仅限在模拟器对应的 Mac 上运行本机服务时使用。真机请配置可达的 HTTPS 地址。运行 `swift test --filter HewanLinkTests` 验证路由生成与地址校验。UI 测试在打开外部浏览器之前停止，仍需在真实部署上验证登录和实验台连接。

## 语音输入

- CPM（Assistant）文字输入框使用 `SpeechInputButton`：录音（16k/单声道/PCM16 WAV，≤60s）经 `AssistantSpeech` 上传后端 `assistant/asr` 本地识别后回填。按钮统一 44pt 命中区域、VoiceOver 录音/识别状态，并在识别期间显示进度与停止入口。
- 上传使用 120 秒独立超时；`ASRPolicy` 把 `ASR_BUSY`/`ASR_UNAVAILABLE` 映射为可重试提示，把体积/时长错误映射为分段输入提示。
- 麦克风按钮在已有录音时始终允许结束录音，消息发送状态只限制新录音；避免 CPM 录音后发送已有文字时无法手动停止。
- 验证：`swift test --filter ASRPolicyTests` 已通过 3 项测试（包含 CampusCore 与测试目标编译），相关 App 源文件的 `swiftc -parse` 通过；语法检查不代表 App 构建通过。App target 与 UI 测试仍需要完整 Xcode，当前机器仅 Command Line Tools；真机录音、权限拒绝、来电中断、切后台和 60 秒自动停止均未验收。
