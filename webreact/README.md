# CampusMate React Web

这是 CampusMate 当前唯一的 Web 客户端，使用 React 18、React Router、Vite 和 Axios。它不依赖 Vue、Pinia 或 Vue 组件，源码位于本目录。

现有业务接口继续从 `src/data/api.js` 导入；`src/data/http/client.js` 负责 Axios 客户端与令牌刷新，`src/data/http/authEndpoints.js` 负责登录相关接口。

## 主要入口

- 校园首页的「河羽带路」提供「直达」，可直接打开课程、在线课堂、待办、AI 工作台等页面。切换到校园沙盘后，在「导览」中选择建筑。收起向导后，可用指南针按钮恢复。室内和其他页面保留跨页导航。
- 在 `/home` 点击建筑标牌或校园地图上的菱形路标就能前往对应地点。在室内点击地面移动，点击物件或路标即可前往工作区。键盘用户可先聚焦场景，再用方向键或 WASD 移动，按 E 互动。选择「全景探索」或「展开工作区」可单独查看场景或内容，按 Esc 回到分栏视图。
- 室内场景位于 `src/features/campus/rooms/`，路由到建筑、房间和互动点的对应关系在 `rooms.js`，`CampusRoom.jsx` 负责场景与页面之间的切换。浏览器不支持 WebGL 时可通过地图上的路标进入各项功能，减少动态效果时可以直接到达。

- `/counselor`：通用 AI 助手界面。当前调用后端兼容接口 `/api/v1/counselor/chat`，后端对非问候问题仍会检索现有校园知识库；详见[主 README](../README.md)。
- `/notifications`、`/tasks`、`/profile/chaoxing`：查看服务端整理的通知与待办、连接并同步学习通。Web 不读取手机系统通知，微信/QQ 消息接入发生在获授权的 Android 端。
- 学习通作业详情展示已同步的题干、选项和可用批改结果，可刷新提交状态。登录过期后需重新连接。
- `/classroom` 与 `/courses/:courseId/classroom` 由 `HewanClassroomPage` 加载河湾学苑。默认课堂地址为 `http://127.0.0.1:18947`，课程生成工作台为 `http://127.0.0.1:18948`。可通过 `VITE_HEWAN_CLASSROOM_URL` 和 `VITE_HEWAN_STUDIO_URL` 修改，嵌入时需在课堂端允许主站来源。

## 开发

```bash
npm install
npm run dev
```

开发服务器默认使用 `http://127.0.0.1:5174`，`/api` 和 `/static` 代理到本地 FastAPI `8000` 端口。生产构建使用 `npm run build`。在仓库根目录运行 `start_all.bat` 可一起启动主站、后端、物联网课堂和课程生成工作台。详见[河湾课堂说明](../docs/hewan-classroom.md)。

## 验证

```bash
npm run lint
npm run typecheck
npm test
npm run build
python tests/e2e/route-smoke.py
python tests/e2e/campus-rooms.py
python tests/e2e/navigation-shell-regression.py
python tests/e2e/asset-pages-smoke.py
python tests/e2e/counselor-assets-smoke.py
```

`lint` 检查自研 JS/JSX/TS/TSX 源码的基础错误、未使用符号及 Hook 调用与依赖规则。`typecheck` 只对 TS/TSX 源码执行严格类型检查，目前主要覆盖 `LearningIsland.tsx`；JS/JSX 由 lint 与测试覆盖，不能将 typecheck 通过等同于全站类型检查通过。测试还会检查实际生产分包，防止路由专属引擎和样式进入首屏。

### 场景性能回归

先运行 `npm run build`，再用 `npm run preview -- --port 5174 --strictPort` 启动生产预览。在另一个终端运行 `npm run test:performance`。测试默认连接本机 5174 端口，使用已安装的 Chrome。可以用 `WEB_BASE_URL` 和 `WEB_CHROME_EXECUTABLE` 指定其他预览地址和 Chromium 浏览器路径。浏览器需要硬件加速、WebGL 2 和 `EXT_disjoint_timer_query_webgl2`。缺失 GPU 计时能力时检查会失败，软件渲染结果不能用于判断显卡开销。

检查涵盖登录面板、校园步行、沙盘、12 个房间，以及初始和解锁后的小岛。首帧时间计至首次提交绘制命令，GPU 时间取入场动画结束后的中位数。测试同时核对实际绘制尺寸、抗锯齿、帧率、绘制和缓冲区数量、切换房间后的资源释放、遮挡暂停、模型传输与解码回退。测试数据来自本地模拟接口。

生产构建为校园模型生成带内容指纹的无损压缩副本，浏览器解压后复用原解析逻辑。开发服务器、缺少解压能力的浏览器和解压失败的请求使用原 GLB、MOC3 和动作文件。分包测试逐个比对解压后的模型字节和动作数据，同时检查地图、学习背景、模型和动作目录是否存在未使用的素材。

室内场景与小岛把河羽绘制在已有画布中。登录页在用户探索地图后才加载动态向导。角色沿用原始 2048 像素图集，按实际绘制尺寸保留 GPU 生成的纹理层级。性能测试会逐像素对照 13 套动作在 18 种尺寸下的渲染结果，允许极少数像素出现一个色阶的舍入误差。此外还会检查切换房间是否重复下载、关闭向导后是否释放资源，以及动态模型不可用时的导航操作。

学习状态页由 `pages/LearningStatePage.jsx` 编排，数据与操作在 `hooks/useLearningState.js`，展示组件在 `components/learningState/`。学习状态页与趋势页共用 `useAsyncResource`，避免刷新或切换条件时旧响应覆盖新结果。

上面的浏览器检查使用 Python Playwright 和 Chromium。先运行 `npm run dev`，或用 `WEB_BASE_URL` 指向已构建的本地预览。检查覆盖登录保护、各路由、校园往返、室内互动、素材加载和桌面与移动端导航。设置 `CAMPUS_ROOM_SHOTS` 可以将场景截图保存到仓库外的指定目录。
