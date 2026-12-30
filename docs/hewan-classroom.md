# 河湾学苑物联网课堂整合说明

`demo1` 的在线课堂入口统一为河湾学苑物联网课堂，旧课堂应用、网关和部署目录已从工作目录移除。

## 入口与服务

- 从校园走进教学楼，或打开 `/classroom/world`，即可输入课题。点击“生成并进入”后，主站在当前窗口打开已发布的河湾群岛课堂，角色抵达首位导师身边。也可以选择“先去群岛逛逛”，直接进入基础世界。
- 笔记本显示“世界建设中”时，可以先读本课大纲和首站问题。首站准备好后，画面从纸上勾出岛屿轮廓，逐渐上色，再从空中推进到导师身边。点击“跳过动画”或按 Esc 可直接落地，按 E 与导师交谈。开启“减少动态效果”、刷新已进入的课堂或选择自由探索时不会播放这段动画。
- 课堂世界需要课程生成工作台和 Godot Web 播放器。首次使用请先按下文“开发和复现”导出播放器。主站通过 `VITE_HEWAN_STUDIO_URL` 加载工作台的 `/voyage.html`，课题和生成进度由工作台同源处理。单摆周期、欧姆定律、二分查找和英语问路四个示例可离线生成，其他课题需要可用的 AI 模型。
- `/classroom` 和 `/courses/:courseId/classroom` 进入通用在线自学课堂，输入任意课题即可生成课程。
- `/classroom/live` 和 `/courses/:courseId/classroom/live` 保留河湾同步课堂，用于 UID 入席、看题同步、举手、投票和讨论。
- `iot-lab` 默认监听 `http://127.0.0.1:18947`，提供 MQTT、固件仿真、USB/无线设备接入、课程活动和河羽助手。
- `world-design-app` 默认监听 `http://127.0.0.1:18948`，负责任意课题的课程模板、活动包和世界资源生成。
- `backend` 提供账号、课程、作业、AI 对话、实时课堂状态和联机讨论接口。
- `godot-client/runtime/iot` 是河湾课堂使用的 Godot 群岛运行资源。

河羽使用 `iot-lab/public/assets/campus/heyu/Heyu.svg`，课堂右下角会根据切课、设备连接、通信和答题状态给出提示。

## 启动与自检

在仓库根目录用 PowerShell 先检查端口，再启动主站和三个配套服务。

```powershell
node scripts/start-local.mjs doctor
.\start_all.bat
```

浏览器打开 [河湾学苑](http://127.0.0.1:5174/classroom)。登录后可输入任意课题生成自学课，按需打开物联网验证台，也可以进入同步课堂与同学协作。单独运行仿真时，先关闭已占用同一端口的启动器，再执行下列命令。

```powershell
.\iot-lab\启动河湾固件仿真.cmd
```

默认端口可以通过 `CAMPUSMATE_BACKEND_PORT`、`CAMPUSMATE_WEB_PORT`、`CAMPUSMATE_IOT_PORT` 和 `CAMPUSMATE_WORLD_PORT` 修改。`CAMPUSMATE_IOT_MODE` 支持 `simulate`、`usb` 和 `hardware`。

## 课程生成与导入

在教学楼输入课题时，门厅旁会浮现相关的小图。提交后，笔记本在手绘的河湾群岛上展开，逐条展示大纲标题和摘要。海面上的图示根据课题和大纲在本地匹配，例如单摆往复摆动、灯泡随电路亮起。未匹配到的课题用书页和本课文字呈现。开启「减少动态效果」可保留静态图示。

右页跟随实际备课、布景和校验进度，进入群岛时会显示首站、导师与开场问题。模型一次性返回内容时，笔记本会在收到整份大纲后依次写入。进度中断时选择「重新连接」即可继续查看同一任务。开发接入见[课堂世界生成与笔记预览](api/integration.md#课堂世界生成与笔记预览)。

自学页可以直接输入课题。初学且未附材料时，匹配的精选示例可以直接使用。本机开发服务可用内置计算模型生成二分查找、欧姆定律等课程。其他课题需要本机已经安装的 Ollama 模型，或使用配置好 AI 服务的主站账号在线生成。不同学科共享同一套旋钮和灯环，实际操作取决于课题生成的任务。

在“动手验证”中打开物联网验证台后，只有本课任务通过判定才会计入学习报告。报告分列网页操作、固件仿真、USB 和无线输入。切到其他任务时，可回到分配的课题继续，也可直接完成网页练习。

课程生成工作台导出的 `bundle.json` 或活动 JSON 可以在实验台中导入。课堂会检查活动是否有完整的判分条件。独立 Windows 离线演示包提供内置活动、导入和固件仿真，不含模型生成服务。无需校园账号的演示流程见[自主学习与实验台](aiot-inquiry-classroom.md)。

## 移动端和联机

[Android](../android/README.md)、[HarmonyOS](../harmony/README.md) 和 [iOS](../ios/README.md) 在课程列表或详情中提供河湾学苑入口。将各端的 `HEWAN_WEB_ORIGIN` 设为手机可访问的 HTTPS 主站地址，省略路径。应用通过系统浏览器打开课堂，首次进入需单独登录。课程编号用于返回课程，加入同学的实时课堂还需输入对方 UID 并获同意。

- 只运行校园主站和后端的设备可参与同步看题、举手、投票和讨论。没有可用实验台时，页面会说明跟随步骤。
- 操作硬件的同学在电脑上运行实验台，与手机连接同一个校园后端进程。启动器会按 Web 端口配置实验台允许嵌入的来源。自定义部署请同时核对 `IOT_EMBED_ORIGIN` 和主站的 `VITE_HEWAN_CLASSROOM_URL`，详见[接入约定](api/integration.md#河湾学苑物联网课堂)。
- 在安卓真机上调试本机实验台，可使用 [ADB 端口映射](../android/README.md) 后访问本机主站。启动器默认只监听电脑回环地址，手机在同一 Wi-Fi 下也不能直接访问电脑的回环地址。

## 开发和复现

IoT 课堂使用随项目提供的运行资源。课程工作台的独立 3D 播放器由本地构建生成。全新检出后，如需使用独立播放器，请安装 Godot 4.7.2 和对应的 Web 导出模板，设置 `GODOT_BIN` 指向可执行文件，或将 `godot` 加入 PATH。

```powershell
npm --prefix world-design-app run build:player
npm --prefix world-design-app test
npm --prefix iot-lab test
node iot-lab/check.mjs --simulate
```

修改 Godot 场景后用 `npm --prefix iot-lab run build:game` 重新导出实验台。独立播放器输出到 `godot-client/build/web`。内置世界索引保存在 `godot-client/data/worlds.default.json`，本机的 `worlds.json` 保存发布记录。迁移电脑前请另行备份本机发布的课程包、存档、学习评价和私有配置，这些文件不随 Git 同步。
