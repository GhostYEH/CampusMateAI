# CampusMate React Web

这是 CampusMate 当前唯一的 Web 客户端，使用 React 18、React Router、Vite 和 Axios。它不依赖 Vue、Pinia 或 Vue 组件，源码位于本目录。

现有业务接口继续从 `src/data/api.js` 导入；`src/data/http/client.js` 负责 Axios 客户端与令牌刷新，`src/data/http/authEndpoints.js` 负责登录相关接口。

## 主要入口

- `/counselor`：通用 AI 助手界面。当前调用后端兼容接口 `/api/v1/counselor/chat`，后端对非问候问题仍会检索现有校园知识库；详见[主 README](../README.md)。
- `/notifications`、`/tasks`、`/profile/chaoxing`：查看服务端整理的通知与待办、连接并同步学习通。Web 不读取手机系统通知，微信/QQ 消息接入发生在获授权的 Android 端。
- 学习通作业详情可查看已同步题干和选项、刷新提交状态；截止后生成原题重做、至少 3 道变式与按需详解（含未提交作业），显示进度并支持失败重试。后端运行期间每天自动同步，服务停止期间的到期任务在重启后补同步；登录过期需重新连接。
- 在线课堂首页与“学习空间”侧栏展示有明确截止时间且已到期的学习通作业。点击“进入练习与详解”会创建或复用对应课堂，题目未同步时先尝试同步，生成完成后自动进入播放；列表支持刷新、显示更多及返回作业详情，生成失败可再次点击重试。作业课堂由学生选题、跳过、逐条查看提示，提交后主动展开解析，简答/证明题自行核对；普通主题课堂保持原有教学流程。
- `/courses/:courseId/classroom`、`/courses/:courseId/workspaces/:workspaceId`：课程内互动课堂，可创建或复用工作台、生成场景、编辑、播放和导出；实际可用性取决于受管服务及模型配置。
- 学习空间和课程首页接受知识点或一段学习材料。点击「自动匹配并进入」后，服务匹配 3D 环境并生成相应活动，完成后进入对应的世界。可用 WASD、方向键或点击地面控制角色，点击地点可直接步行前往。抵达后进入知识站、实验站或挑战站，完成活动后返回原地继续探索。实验站支持三维模型、参数实验或可点击图示，答对验证题后领取经验值。
- 四套学习世界拥有各自的路线和建筑。星空观测站以交叠轨环组织观测厅，自然考察地使用叶脉屋盖与水岸栈道，遗迹档案城用层叠折页形成档案馆，工程实验港以管线和斜撑围合实验仓。
- 原生课堂的讲义统一走 CampusMate 讲义模板：无画布的 `{title, body}` 场景用深绿封面/米白内容页、铜色页眉和琥珀标题下划线，长正文按长度降字号并可在正文区滚动；有画布的生成讲义把纯白底映射为米白、默认灰黑字映射为深绿，显式主题色保留。讲解页的 spotlight/laser 动作仍由服务端动作时间线驱动；没有预设动作时，「播放本页动作」会聚焦上半页面积最大的标题元素 2.4 秒并如实提示。
- `/learning-space`：导航栏“学习空间”，使用本站受管课堂。`/learning-space/legacy` 经后端状态校验后内嵌独立进程运行的 `magicclass-app`。

学习空间首页的“同学一起学”进入兼容版共同课堂。右侧显示当前账号的 UID，可复制给同学。选择或生成课堂后，进入前可输入同学 UID 邀请；新生成的课堂会等课件完整生成后发送邀请。对方接受邀请即可加载同一份课件，在交流区发送文字消息，并可选择跟随发起人翻页。刷新后可从“返回”列表重新加入。发起人结束共同课堂后，成员访问权限一并撤销。共享课件使用现有 `.maic.zip` 格式携带图片和语音（上限 64 MB）；课堂编辑、测验作答和 AI 对话保持各自的学习状态。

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
