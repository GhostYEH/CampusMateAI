# 河湾学苑 · 带屏学习终端

在 ARM64 Linux 主板上运行原有 Godot 群岛、触摸操作、码头实验台、模型计算和判题。板上自带 Node 运行时，Chromium 全屏加载设备自己的 `http://127.0.0.1:18947`。电脑端只在生成新课时按需提供 DeepSeek 网关。安装包是 Linux 应用，需先装好桌面系统和浏览器。

## 选购与接线

建议用 [Orange Pi 5B](https://static.maritex.eu/file/display/NrLfJ6uDALH1WqKHfwXkzjaDRhkgdVuF/ORANGE-PI-5B-R8G.pdf#page=11) 的 8 GB 内存、64 GB eMMC 版本，配 [Waveshare 10.1inch HDMI LCD (B) 带外壳版](https://www.waveshare.com/10.1inch-hdmi-lcd-b-with-case.htm)、各自匹配的电源和主板主动散热。屏幕用 HDMI 传图像，另接 USB Touch 数据线，横屏 1280 × 800，缩放 100%。主板和反代主机接同一可信 Wi-Fi 或有线网络。无需购买 ESP32 或另装推理加速卡。

购买前请让商家确认所选 ARM64 Linux 桌面镜像能使用 GPU 加速的 Chromium WebGL 2、HDMI 输出和 USB 触控。核对 `chrome://gpu` 中的 WebGL2 状态。主板接口规格不能代替这一检查。建议用支持该板显卡驱动的 Debian 或 Ubuntu 桌面镜像。软件渲染的速度不能代表真板性能。

## 在电脑预览

在仓库中双击 `iot-lab/预览河湾学习终端.cmd`，或运行 `npm --prefix iot-lab run terminal`。需 Node 22.19 以上和 Chrome 或 Edge。预览使用独立的浏览器配置和临时端口，关窗同时停止预览服务。源码预览读取现有 `world-design-app/.env` 的 `LLM_BASE_URL`、`LLM_MODEL` 和 `LLM_API_KEY`。演示用的 Windows 离线压缩包有独立入口，预览使用本项目源码。

## 先试一堂课

点「码头课堂」，打开顶部金色的「离线课本」，选择「撬石块为什么能省力」旁的「开始学习」。这份演示课根据真实生成结果校对，明确了水平轻杆和竖直力的条件，随应用安装，断网时可用。先做热身题，再预测，点「模型细看」测量三组数据。每次等读数出现后再选下一组。提交结论后进入迁移题，点「完成学习」可查看复习问题和参考答案。可在「终端自检」中核对课程来源。

也可以直接点码头上的杠杆或砝码。点「放大模型」后选「正面刻度」对照左右力臂，选「支点特写」或「砝码特写」看清零件。预测后，在「自由探索」的正面刻度视图中，左右拖动红色砝码即可改变右臂长度。点「课堂同步」恢复课堂读数，点「返回双视图」回到码头旁继续操作。

其他实验也能点桌上的小车、摆球或电表进入双视图。放大后可以跟随小车、观察摆角、俯看接线或正对电表读数。二分查找的「中点特写」会跟随每轮的中点。

「生成一堂课」中的同名 DeepSeek 选项用于现场生成另一堂课。上游限流或网络不稳定时可取消，改用离线课本。用电脑预览时服务端口临时分配，需跨次保存的课程请用「导出课程包」。

## 首次部署

1. 板上建立普通桌面用户，安装 Chromium、中文字体、中文输入法和触摸软键盘。Debian 可安装 `chromium fonts-noto-cjk`。需要从电脑安装或调用原有反代时，还要安装并启用 OpenSSH 服务。确认桌面登录后能触摸输入。仅用预置课题时无需键盘。
2. 在运行 Docker 反代的电脑上，用 `ssh 用户名@终端主机名` 登录一次并核对主机指纹。使用 SSH 密钥时也可以把端口和身份配置到个人 SSH 别名中。终端地址由路由器或主板网络设置提供。
3. 保留仓库根目录 `integration/iot-release/` 下配套的 `hewan-terminal-linux-arm64.tar.gz` 和 `.tar.gz.sha256`。双击 `iot-lab/部署河湾学习终端.cmd`，输入刚才的登录目标。也可在仓库根目录运行以下命令。

```sh
node iot-lab/device/link.mjs --install 用户名@终端主机名
```

程序在两端校验压缩包，在主目录部署 `campusmate-device`，检查离线课程并配置桌面自启。若主目录里已有不同版本或同名目录，程序会停止并保留现有文件。升级前退出应用，手动将旧目录改名备份。用户配置和浏览器资料独立存放。

4. 若桌面正在使用 `graphical-session.target`，安装会启动 systemd 用户服务。其他桌面使用 XDG 自动启动，重新登录桌面后进入群岛。自启依赖用户图形会话。是否自动登录由设备所有者设置。
5. 部署后保持连接窗口打开即可生成新课。以后只须双击 `iot-lab/连接终端DeepSeek.cmd`，或执行下方命令。按 Ctrl+C 断开。断线重连不必重装或退出群岛。

```sh
node iot-lab/device/link.mjs 用户名@终端主机名
```

### 用 U 盘离线安装

把安装包和配套校验文件放在同一目录，在该目录打开终端，以桌面用户身份执行以下命令。先确认主目录中没有同名旧目录。无需在主板安装 Git、Docker 或下载模型。

```sh
set -e
sha256sum -c hewan-terminal-linux-arm64.tar.gz.sha256
test ! -e "$HOME/campusmate-device" && test ! -L "$HOME/campusmate-device" || exit 1
tar -xzf hewan-terminal-linux-arm64.tar.gz -C "$HOME"
cd "$HOME/campusmate-device"
./iot-lab/device/install.sh
./iot-lab/device/launch-terminal.sh
```

若需要桌面自启，在安装目录执行 `./iot-lab/device/install.sh --autostart`。取消 systemd 自启时使用 `systemctl --user disable --now river-terminal.service`。XDG 桌面可在「会话和启动」中取消勾选「河湾学习终端」。

## 上课与断网

- 进入原有群岛后左侧摇杆移动，右侧滑动转向。点小地图选择目的地。可直接点「码头课堂」，或依次选择「找人」「世界之门」，到阿禾身边点交谈，再选「生成一堂课」。
- 二分查找、单摆周期、欧姆定律、滑动摩擦力和杠杆平衡可直接选用，保持学习材料为空即可离线生成。三种难度都可用。内置 12 个活动也可直接切换。
- 「撬石块为什么能省力」不附材料时，由 DeepSeek 生成讲解、热身题和迁移题，动手环节配套确定性杠杆实验。先预测再测量，改变右臂长度，观察平衡所需的力。点「模型细看」可旋转放大，点「自由探索」可固定 A 组作对照。其他课题按匹配结果使用实验、配对、排序或分轮判断。
- 自选课题优先匹配内置课程。未匹配的课题和带材料的请求会将课题、程度和材料经 SSH 交给反代主机。主机通过已有 Docker 反代调用 DeepSeek 生成、独立答题并复核讲解。避免输入个人信息。上游繁忙、拒绝访问或复核失败时，当前课仍可用。
- 「导出课程包」保存三步课、讲解、选项和判题依据。比赛时可在终端用「导入课程包」离线打开，学习从第一步开始。「导出学习报告」保存本次过程和成绩。两种文件用途不同。课包不保存原始请求材料字段，生成文本仍可能复述材料。出课后建议先人工核对条件和答案。浏览器下载目录由桌面配置决定。
- 在独立终端的「离线课本」点「把当前课存到本机」，可额外存放六堂自选课。只有主动保存的课程才写入该用户的 Chromium 资料目录。课本按固定端口保留，清理浏览器数据或改端口后可能无法再读取。共用设备上的其他人可以查阅讲解和答案，移除前可先导出课包备份。

## 设备验收

在安装目录打开终端，按需运行以下命令。默认模式的自检使用独立端口。

```sh
./iot-lab/device/launch-terminal.sh --check
./iot-lab/device/launch-terminal.sh --check-browser
./runtime/node iot-lab/check.mjs
./iot-lab/device/launch-terminal.sh --check-deepseek
```

前三项检查离线课程、浏览器程序和本机通信。最后一项会真实请求 DeepSeek 并消耗网关额度，需先连接反代。它以杠杆为例，只有返回三个学习环节且来源确为生成模型才通过。

上板后还需做以下实测。

1. 冷启动并登录桌面，确认自动全屏。到码头点「终端自检」或桌上的书本，核对显示区域、触点、WebGL 2、渲染器和实时帧率。若 WebGL 2 不可用，检查桌面图形驱动和浏览器硬件加速。不要关闭浏览器沙箱。
2. 用手指移动、转向、对话和滑动讲解。生成欧姆定律，测量 3、6、12 Ω，预期分别为 2、1、0.5 A。返回群岛核对原位置。
3. 真实生成课包后断开网络，导入刚才的课，完成判题和报告导出。恢复连接后再生成新课。杠杆的 5、10、20 cm 三组应得到 4、2、1 N。40 cm 自由探索应为 0.5 N。
4. 连续运行至少 20 分钟，交替打开地图、模型、课程和报告。记录冷热机帧率、温度、是否降频、触摸丢失、重启恢复和供电稳定性。虚拟机无法验证这些指标。

## 配置与数据边界

首次安装写入 `~/.config/river-terminal/device.env`，保留已有文件，权限为 600。使用 XDG 时配置和应用数据分别跟随 `XDG_CONFIG_HOME` 与 `XDG_DATA_HOME`。可用 `CAMPUSMATE_DEVICE_ENV` 指定配置文件，进程环境优先。浏览器使用独立资料目录，正式运行保持端口固定。课堂数据和主站学习账号相互独立，不会发布世界。

- 默认 `CAMPUSMATE_IOT_MODE=standalone` 只在本机开放课堂。使用已有电脑反代时不在板上填写密钥。SSH 只转发课堂请求和审核后的课程，不转发通用代理端口。通信套接字仅供该用户访问。
- 若以后另有板上反代或受信 HTTPS 网关，可在板上私有配置里设置 `LLM_BASE_URL`、`LLM_MODEL`、`LLM_API_KEY`。填写密钥后优先使用该配置。不得把密钥放进仓库、浏览器或安装包。
- `usb`、`simulate` 和 `hardware` 是原有扩展模式，仅在需要串口、Python 固件仿真或独立无线节点时使用。默认无需配置。无线模式要求隔离网络和终端自己的私有 IPv4 地址，配对信息保存在同一用户的 `pair.key`，日志不打印密钥。详见 [实验室说明](../README.md)。

## 重新打包与回归

在仓库根目录安装 `iot-lab` 与 `world-design-app` 的锁定依赖。使用现有 Godot 导出和字体资源。准备单独的运行时目录，放入官方 Linux ARM64 Node 22.24.0 的 `node`、`node-LICENSE.txt` 及该 Godot 导出的 `Godot-LICENSE.txt`。脚本核对固定摘要、资源清单及压缩包内容。生成物留在 `integration/iot-release/`，不提交。

```sh
python -B iot-lab/device/package_terminal.py --runtime "$RUNTIME_DIR"
npm --prefix iot-lab test
npm --prefix iot-lab run test:terminal
npm --prefix world-design-app run test:unit
```

触摸回归默认不调用生成服务。`HEWAN_TERMINAL_ROOT` 可指向解压后的根目录。`HEWAN_TERMINAL_PORT` 可指向已转到本机回环地址的设备课堂服务端口。`HEWAN_TEST_DEEPSEEK=1` 显式启用真实网关回归。`HEWAN_TEST_COURSE` 可指定此前导出的撬石块课包验证离线重放。
