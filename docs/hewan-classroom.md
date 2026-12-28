# 河湾学苑物联网课堂整合说明

`demo1` 的在线课堂入口统一为河湾学苑物联网课堂，旧课堂应用、网关和部署目录已从工作目录移除。

## 入口与服务

- `/classroom` 和 `/courses/:courseId/classroom` 进入同一河湾课堂页面。
- `iot-lab` 默认监听 `http://127.0.0.1:18947`，提供 MQTT、固件仿真、USB/无线设备接入、课程活动和河羽助手。
- `world-design-app` 默认监听 `http://127.0.0.1:18948`，负责任意课题的课程模板、活动包和世界资源生成。
- `backend` 提供账号、课程、作业、AI 对话、实时课堂状态和多人讨论接口。
- `godot-client/build/iot` 是河湾课堂使用的 Godot 群岛运行资源。

河羽使用 `iot-lab/public/assets/campus/heyu/Heyu.svg`，课堂右下角会根据切课、设备连接、通信和答题状态给出提示。

## 启动与自检

在仓库根目录执行：

```powershell
start_all.bat
node scripts/start-local.mjs doctor
```

也可以单独启动固件仿真：

```powershell
启动河湾固件仿真.cmd
```

默认端口可以通过 `CAMPUSMATE_BACKEND_PORT`、`CAMPUSMATE_WEB_PORT`、`CAMPUSMATE_IOT_PORT` 和 `CAMPUSMATE_WORLD_PORT` 修改。`CAMPUSMATE_IOT_MODE` 支持 `simulate`、`usb` 和 `hardware`。

## 课程生成与导入

课程生成工作台提供模板和活动包。导出的 `bundle.json` 或活动 JSON 可以在河湾课堂中导入。课堂对每类活动做能力校验，无法判分或无法连接设备时会明确显示跳过原因，不伪造实验结果。没有配置模型密钥时仍可使用内置模板和仿真活动。
