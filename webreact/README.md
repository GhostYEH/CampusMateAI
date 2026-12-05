# CampusMate React Web

这是 CampusMate 当前唯一的 Web 客户端，使用 React 18、React Router、Vite 和 Axios。它不依赖 Vue、Pinia 或 Vue 组件，源码位于本目录。

现有业务接口继续从 `src/data/api.js` 导入；`src/data/http/client.js` 负责 Axios 客户端与令牌刷新，`src/data/http/authEndpoints.js` 负责登录相关接口。

## 主要入口

- `/counselor`：通用 AI 助手界面。当前调用后端兼容接口 `/api/v1/counselor/chat`，后端对非问候问题仍会检索现有校园知识库；详见[主 README](../README.md)。
- `/notifications`、`/tasks`、`/profile/chaoxing`：查看服务端整理的通知与待办、连接并同步学习通。Web 不读取手机系统通知，微信/QQ 消息接入发生在获授权的 Android 端。
- 学习通作业详情可查看已同步题干和选项、刷新提交状态；截止后生成原题重做、至少 3 道变式与按需详解（含未提交作业），显示进度并支持失败重试。后端运行期间每天自动同步，服务停止期间的到期任务在重启后补同步；登录过期需重新连接。
- 在「在线课堂 → 作业复习」中可以打开已经截止的学习通作业。点击「进入练习与详解」会创建或复用对应课堂，题目未同步时先尝试同步，生成完成后自动进入播放。作业课堂由学生选题、查看提示、提交并展开解析。
- `/courses/:courseId/classroom`、`/courses/:courseId/workspaces/:workspaceId`：课程内互动课堂，可创建或复用工作台、生成场景、编辑、播放和导出；实际可用性取决于受管服务及模型配置。
- `/classroom` 从首页、主导航和课程详情打开独立部署的 OpenMAIC。完整课堂生成、实验和编辑由 OpenMAIC 提供，嵌入地址使用后端的 `MAGICCLASS_BASE_URL` 和 `MAGICCLASS_EMBED_ORIGIN` 配置。
- `/classroom/library` 的「课程课件」可打开本站保存的受管课堂，也提供课程课件生成和备课工作台。从课程详情进入时保留课程选择。
- 课程课件与备课工作台默认生成幻灯片。后端显式启用 `MAGICCLASS_ADAPTIVE_GENERATION_ENABLED` 并返回 `adaptive-generation` 能力后，才开放综合主题课堂生成。历史综合课堂可以继续打开。
- 主题课堂默认先显示讲义和老师语音，再按「上一节」「下一节」进入实验或测验。支持三维展示的章节可点击「三维演示」，随时返回本节课堂。
- `/learning-space` 转到 `/classroom`。在线课堂的「同学一起学」仍通过 `/learning-space/legacy` 打开共同学习功能。

「同学一起学」可复制账号 UID 并邀请同学。对方接受邀请即可加载同一份课件，在交流区发送文字消息，并可选择跟随发起人翻页。刷新后可从「返回」列表重新加入。发起人结束共同课堂后，成员访问权限一并撤销。共享课件使用现有 `.maic.zip` 格式携带图片和语音（上限 64 MB）。

## 开发

```bash
npm install
npm run dev
```

开发服务器默认使用 `http://127.0.0.1:5174`，`/api` 和 `/static` 会代理到本地 FastAPI `8000` 端口。生产构建使用 `npm run build`。体验完整在线课堂链路时，在仓库根目录运行 `start_all.bat` 启动受管服务、后端、独立学习空间和 Web。

## 验证

```bash
npm run lint
npm run typecheck
npm test
npm run build
python tests/e2e/route-smoke.py
```

`lint` 检查自研 JS/JSX/TS/TSX 源码的基础错误、未使用符号及 Hook 调用与依赖规则；上游入库副本 `src/magicclass/` 按现有配置排除。`typecheck` 只对 TS/TSX 源码执行严格类型检查，目前主要覆盖 `LearningIsland.tsx`；JS/JSX 由 lint 与测试覆盖，不能将 typecheck 通过等同于全站类型检查通过。测试还会检查实际生产分包，防止路由专属引擎和样式进入首屏。

学习状态页由 `pages/LearningStatePage.jsx` 编排，数据与操作在 `hooks/useLearningState.js`，展示组件在 `components/learningState/`。学习状态页与趋势页共用 `useAsyncResource`，避免刷新或切换条件时旧响应覆盖新结果。

E2E 脚本需要先运行 `npm run dev`；它覆盖登录保护、全部路由族、桌面与移动端导航。
