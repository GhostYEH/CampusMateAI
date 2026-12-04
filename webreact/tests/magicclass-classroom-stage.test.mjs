/**
 * 学习态课堂（移植自参考项目 magic class）的 Web 侧行为契约。
 *
 * 这一层最容易"看起来像课堂其实不可用"，所以钉住的是四类**不可回退**的约束：
 *
 * 1. **渲染决定来自服务端。** 场景列表走播放计划（`render.kind` 是服务端的判断），
 *    正文走授权的单场景端点。前端不自己猜"这个大概能渲染"。
 * 2. **沙箱只减不增。** 是否允许 iframe 由 `sandboxPolicyFor` 判定，且**不在
 *    组件里重建 sandbox 串**；`allow-same-origin` 一旦出现就等于没有沙箱。
 * 3. **迟到的响应不得写进新上下文。** 换舞台用 epoch 挡、换场景用 cancelled 挡。
 * 4. **不编造内容。** 正文读不到就说读不到，不用占位内容冒充。
 *
 * 另外钉住移植层的两条结构性事实：令牌作用域必须由承载方提供（`.magicclass-root`），
 * 以及移植代码不得直连受管服务（浏览器只调 CampusMate API）。
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

import "./helpers/setup-globals.mjs";
import { sandboxPolicyFor } from "../src/features/magicclass/playerModel.js";
import { experimentChallengeFor } from "../src/features/magicclass/sceneRuntimeModel.js";
import {
  classroomExhibitFor, classroomWorldTheme,
} from "../src/features/magicclass/classroomWorldModel.js";
import { spatialExperimentResult, spatialLessonFor } from "../src/features/magicclass/spatialLessonModel.js";
import { summarizeQuizReview } from "../src/magicclass/scene/lib/quiz-grading.js";

const read = (rel) => readFileSync(fileURLToPath(new URL(`../${rel}`, import.meta.url)), "utf8");

const stageSource = read("src/components/magicclass/magicclassClassroomStage.jsx");
const sceneRendererSource = read("src/magicclass/scene/scene-renderer.jsx");
const quizViewSource = read("src/magicclass/scene/quiz-view.jsx");
const shellSource = read("src/magicclass/classroom/shell.jsx");
const workbenchSource = read("src/pages/magicclassWorkbenchPage.jsx");
const legacyPanelSource = read("src/components/magicclass/WorkspacePanel.jsx");
const cssSource = read("src/styles/magicclass.css");
const workbenchCss = read("src/styles/magicclass-workbench.css");

/** 列出 `src/magicclass` 下所有文件（相对 `webreact/` 的路径），用于"不得越界"类断言。 */
function walk(relDir, out = []) {
  const dir = fileURLToPath(new URL(`../${relDir}`, import.meta.url));
  for (const name of readdirSync(dir)) {
    const childRel = `${relDir}/${name}`;
    if (statSync(fileURLToPath(new URL(`../${childRel}`, import.meta.url))).isDirectory()) walk(childRel, out);
    else out.push(childRel);
  }
  return out;
}
const magicclassFiles = walk("src/magicclass");

// ===== 1. 渲染决定来自服务端 =====

test("the classroom reads the server's render decision, not its own guess", () => {
  assert.match(stageSource, /api\.getMagicClassStagePlayback\(/, "场景列表必须来自播放计划");
  assert.match(stageSource, /normalizePlayback\(/, "播放计划必须经统一归一化");
  // 正文来自授权的**舞台文档**端点：一次取回全部场景，侧栏缩略图与主画布共用
  // 同一次读取。逐场景拉正文会让 8 个场景变成 8 次请求，而且缩略图拿不到内容。
  assert.match(stageSource, /api\.getMagicClassStage\(/, "正文必须来自授权的舞台文档端点");
  assert.match(stageSource, /indexScenesById\(stageDocument\)/, "舞台文档必须按场景 id 建索引");
  assert.doesNotMatch(stageSource, /getMagicClassStageScene\(/, "不得退回逐场景拉取正文");
  // 渲染决定只在服务端给，组件不得自己推导 kind。
  assert.doesNotMatch(stageSource, /render\s*:\s*\{\s*kind\s*:/, "组件不得自己伪造 render.kind");
});

test("a generated game page stays inside the sandbox and offers an explicit skip", () => {
  assert.match(stageSource, /isClassroomGameScene\(/, "小游戏页必须由场景模型识别");
  assert.match(stageSource, /classroomGameGoal\(/, "播放器必须显示游戏目标");
  assert.match(stageSource, /data-testid="classroom-skip-game"/, "学生必须能跳过游戏继续学习");
  assert.match(stageSource, /data-testid=\{game \? "classroom-game-frame" : undefined\}/, "游戏必须复用沙箱 iframe");
  assert.match(stageSource, /sandbox=\{policy\.sandbox\}/, "游戏 iframe 的 sandbox 仍由服务端决定");
  assert.doesNotMatch(stageSource, /sandbox="[^"]*allow-same-origin/, "不得在播放器里放宽沙箱");
});

test("the classroom shows real slide thumbnails from the same document", () => {
  // 侧栏只拿到播放计划时 slide 缩略图永远是灰框（播放计划不含正文）。
  assert.match(stageSource, /sidebarScenes/, "侧栏必须收到合并了正文的场景列表");
  assert.match(stageSource, /content: contentByScene\[entry\.id\]\?\.content/, "正文必须按场景并入侧栏列表");
  assert.match(stageSource, /renderSlideThumbnail/, "必须把 slide 缩略图渲染器交给侧栏");
  // 缩略图复用播放画布，因此缩略图与实际内容不可能不一致。
  assert.match(stageSource, /<MagicClassSlideSurface[\s\S]*?canvas=\{canvas\}/, "缩略图必须复用同一套画布渲染");
  // 同一张画布在主舞台和缩略图各渲染一次；缩略图必须使用独立 DOM id 前缀，
  // 否则 getElementById 会命中侧栏缩略图，聚光灯把整页压暗而不是聚焦标题。
  assert.match(stageSource, /elementIdPrefix=\{`thumb-\$\{sceneId/, "缩略图必须使用独立元素 id 前缀");
  // 没有画布的历史讲义不能画空白灰块：主舞台有 CampusMate 讲义兜底，侧栏也必须
  // 给出可辨认的同款缩略图，否则学生会以为这一页没有内容。
  assert.match(stageSource, /data-thumbnail-scene=/, "无画布缩略图必须带场景标识");
  assert.match(stageSource, /CAMPUSMATE/, "无画布缩略图必须使用讲义模板");
  assert.match(stageSource, /title=\{contentByScene\[sceneId\]\?\.title/, "缩略图必须拿到真实场景标题");
});

// ===== 2. 沙箱只减不增 =====

test("the classroom reuses the shared sandbox policy and never widens it", () => {
  assert.match(stageSource, /sandboxPolicyFor\(/, "必须复用统一沙箱判据");
  assert.match(stageSource, /sandbox=\{policy\.sandbox\}/, "sandbox 串必须原样使用服务端给的值");
  assert.doesNotMatch(stageSource, /sandbox="[^"]*allow-same-origin/, "不得硬编码 allow-same-origin");
  assert.doesNotMatch(
    stageSource,
    /sandbox=\{[^}]*allow-same-origin/,
    "不得在组件里重建出 allow-same-origin",
  );
  // 判据在模型里，模型自己必须拒绝被放大的沙箱串。
  assert.equal(
    sandboxPolicyFor({ kind: "sandbox-html", sandbox: "allow-scripts allow-same-origin" }).allowIframe,
    false,
    "同时带 allow-scripts 与 allow-same-origin 的沙箱必须被拒绝",
  );
  assert.equal(
    sandboxPolicyFor({ kind: "sandbox-html", sandbox: "allow-scripts" }).allowIframe,
    true,
    "最小沙箱串必须被允许",
  );
});

// ===== 3. 迟到响应不得写进新上下文 =====

test("late responses are dropped when the stage changes", () => {
  // 换舞台：epoch 守卫。正文与播放计划是**并发**发出的两个请求，必须同处一道
  // 守卫之后——只挡其中一个，另一个的迟到响应照样会写进新舞台的上下文。
  assert.match(stageSource, /epoch\.current \+= 1/, "换舞台必须递增 epoch");
  assert.match(stageSource, /await Promise\.all\(/, "两个请求必须并发发出");
  assert.match(stageSource, /mine !== epoch\.current\) return/, "迟到的舞台响应必须被丢弃");
  // 状态写入必须在守卫之后：先 await 再判断再 set，缺一不可。
  const guardedWrites = stageSource.match(/if \(mine !== epoch\.current\) return;/g) ?? [];
  assert.ok(guardedWrites.length >= 2, "成功与失败两条路径都必须过 epoch 守卫");
});

// ===== 4. 不编造内容 =====

test("an unreadable scene says so instead of faking content", () => {
  assert.match(stageSource, /不用占位内容冒充正文/, "读不到正文时必须如实说明");
  assert.match(stageSource, /degradeNotice\(outline\)/, "服务端标 unsupported 时要说清缺什么");
  // 读取中的占位必须与"读到了空内容"分开表达。
  assert.match(stageSource, /正在读取场景内容/, "读取中要与读不到区分");
});

// ===== 移植层的结构性事实 =====

test("the ported layer cannot reach the managed service directly", () => {
  // 浏览器只调 CampusMate API；移植代码里出现受管服务地址/内部密钥就是越界。
  for (const file of magicclassFiles) {
    const source = read(file);
    assert.doesNotMatch(source, /MAGICCLASS_INTERNAL_SECRET/, `${file} 不得出现内部密钥`);
    assert.doesNotMatch(source, /127\.0\.0\.1:4010|localhost:4010/, `${file} 不得直连受管服务`);
    assert.doesNotMatch(source, /from ["']next\//, `${file} 不得残留 Next.js 依赖`);
    assert.doesNotMatch(source, /^['"]use client['"];?$/m, `${file} 不得残留 'use client'`);
  }
});

test("the tailwind token layer stays scoped and cannot restyle the rest of the app", () => {
  // 令牌只在 .magicclass-root 内定义，且**不引入 preflight** —— 否则会重排既有页面。
  assert.match(cssSource, /\.magicclass-root\s*\{/, "令牌必须限定在 .magicclass-root 作用域内");
  assert.doesNotMatch(cssSource, /@import\s+["']tailwindcss["']\s*;/, "不得整体引入 tailwindcss（会带进 preflight）");
  assert.match(cssSource, /@import\s+["']tailwindcss\/theme\.css["']/, "只引入 theme 层");
  assert.match(cssSource, /@import\s+["']tailwindcss\/utilities\.css["']/, "只引入 utilities 层");
  assert.doesNotMatch(cssSource, /@import\s+["']tailwindcss\/preflight\.css["']/, "不得引入 preflight");
  // 承载方必须提供作用域：课堂外壳按契约不带 .magicclass-root，所以集成组件要自己带。
  assert.match(stageSource, /className="magicclass-root/, "集成组件必须自己提供 .magicclass-root 作用域");
});

test("playback hands the whole content area to the classroom", () => {
  assert.match(workbenchSource, /const playing = chromeMode === "playback"/);
  assert.match(workbenchSource, /layout\.rail && !playing \?/);
  assert.match(workbenchSource, /layout\.tools && !playing \?/);
  assert.match(workbenchSource, /\(layout\.classroom \|\| playing\) \?/);
  assert.match(workbenchSource, /<MagicClassClassroomStage/);
  // 播放态必须给出可测量的标识，验收脚本据此断言"课堂真的渲染了"。
  assert.match(workbenchSource, /data-testid=\{playing \? "ow-learning-classroom" : undefined\}/);
  // 学习态课堂自带背景与默认面板背景，必须摘掉工作台那层玻璃壳，否则四周露边。
  assert.match(workbenchCss, /\.ow-pane--classroom\.is-learning\s*\{[^}]*background-color:\s*transparent/s);
});

test("the canvas toolbar matches the reference and the canvas is not wrapped in dark", () => {
  const shellSource = read("src/magicclass/classroom/shell.jsx");
  // 参考项目的工具栏是**文档流内**的一条 36px 控件条，不是浮层，也不是深色底条。
  assert.match(stageSource, /shrink-0 h-9 px-2 flex items-center gap-2/, "工具栏必须是 h-9 的文档流控件条");
  assert.match(stageSource, /bg-white\/80 dark:bg-gray-800\/80 backdrop-blur-xl/, "工具栏底色必须与参考一致");
  assert.match(stageSource, /border-t border-gray-200\/40/, "工具栏上边框必须与参考一致");
  // 侧栏开关与页码属于工具栏左侧槽位，不是头栏。
  assert.match(stageSource, /aria-label="Toggle sidebar"/, "工具栏必须带侧栏开关");
  assert.match(stageSource, /tabular-nums select-none font-medium/, "工具栏必须带页码");
  assert.match(shellSource, /侧栏开关\*\*不放在头栏\*\*/, "头栏不得再放侧栏开关");
  // 画布区底色不再按参考 canvas-area 的 gray-50：CampusMate 原生课堂要用
  // 暖纸色场景底板 + 细网格，才能在视觉上区别于普通 PPT 播放器。
  assert.match(stageSource, /campus-stage bg-\[#E9E4D6\] dark:bg-gray-900/, "画布区必须使用 CampusMate 课堂场景底板");
  assert.doesNotMatch(stageSource, /flex flex-col bg-gray-900"/, "不得把画布区写死成深色");
});

test("the toolbar is merged into the roundtable, not stacked below it", () => {
  const roundtableSource = read("src/magicclass/roundtable/index.jsx");
  // 参考项目 `canvas-area.tsx` 在播放态传 hideToolbar，圆桌源码里写明是
  // "Toolbar strip — merged from CanvasArea"：工具栏被**并进**圆桌，不是被丢弃。
  // 播放态的底部因此是「工具栏条 36px + 三栏交互区 156px」共 192px。
  assert.match(roundtableSource, /h-\[192px\] w-full flex flex-col/, "圆桌根节点必须是参考的 192px 外框");
  assert.match(roundtableSource, /flex-1 flex items-stretch min-h-0/, "三栏交互区必须紧跟在工具栏条之后");
  assert.match(roundtableSource, /w-\[90px\] shrink-0/, "左栏宽度必须与参考一致");
  assert.match(roundtableSource, /w-\[140px\] shrink-0/, "右栏宽度必须与参考一致");
  assert.match(roundtableSource, /bg-white\/60 dark:bg-gray-800\/60 backdrop-blur-md/, "毛玻璃底色必须与参考一致");
  // 集成侧必须把工具栏**传进**圆桌，而不是各画一条。
  assert.match(stageSource, /<MagicClassRoundtable[\s\S]{0,220}toolbar=\{<SceneToolbar/, "工具栏必须作为圆桌的顶部条传入");
});

test("the roundtable is driven by the real discussion pipeline", () => {
  // 讨论是任务式的：提交 → 轮询 job → 取 artifact。少任何一步都会退化成"点了没反应"。
  assert.match(stageSource, /api\.runMagicClassDiscussion\(/, "必须走真实讨论接口");
  assert.match(stageSource, /api\.getMagicClassJob\(/, "必须轮询任务终态");
  // 服务端会同时回 `job_id` 和一个 `job` 快照（通常是 `queued`）。判据必须是
  // "这个 job 还没完成就轮询"，而不是"没给 job 对象才轮询"——后者会拿到 queued
  // 快照后径直按失败处理，表现为"提交了但永远没结果"（真实复现过）。
  assert.match(
    stageSource,
    /job\?\.status !== "completed" && started\?\.job_id/,
    "任务未完成就必须轮询，不能因为已经回了一个 job 快照就跳过",
  );
  assert.doesNotMatch(
    stageSource,
    /if \(!job && started\?\.job_id\)/,
    "不得退回「只有缺 job 对象时才轮询」的判据",
  );
  assert.match(stageSource, /api\.getMagicClassArtifact\(/, "必须取回讨论产物");
  assert.match(stageSource, /normalizeDiscussionMessages\(/, "产物必须经统一归一化");
  // 有上限、可中止的轮询：没有上限会把用户锁在"正在组织讨论…"上。
  assert.match(stageSource, /const deadline = Date\.now\(\) \+ \d+/, "轮询必须有上限");
  assert.match(stageSource, /if \(!isCurrent\(\)\) return null/, "换场景后必须能中止轮询");
  // 换场景要作废在飞的讨论。
  assert.match(stageSource, /discussionEpoch\.current \+= 1/, "换场景必须作废在飞的讨论");
  // "任务完成但没有发言"必须如实说，不能显示成一场已结束的讨论。
  assert.match(stageSource, /但没有返回任何发言内容/, "空产物必须如实说明");
});

test("the roundtable never fakes capability it does not have", () => {
  const roundtableSource = read("src/magicclass/roundtable/index.jsx");
  // 没有逐智能体 TTS 就不放喇叭按钮，没有 ASR 就不放麦克风：点了没反应比没有更糟。
  assert.doesNotMatch(roundtableSource, /<Mic\b/, "不得渲染麦克风按钮（本仓库没有 ASR）");
  assert.doesNotMatch(roundtableSource, /Volume2|VolumeX/, "不得渲染音量按钮（本仓库没有逐智能体 TTS）");
  // 没有真实头像图就不编一张，用名字首字。
  assert.doesNotMatch(roundtableSource, /<img\b/, "不得引用不存在的头像图");
  assert.match(roundtableSource, /speakerInitial\(/, "头像必须用名字首字兜底");
});

test("the classroom header survives a 320px viewport", () => {
  const headerSource = read("src/magicclass/classroom/classroom-header.jsx");
  // 320px 下固定 px-8 会把标题块挤成 0 宽，右侧控制簇随即盖住返回按钮并吃掉点击。
  assert.match(headerSource, /px-4 sm:px-8/, "头栏内边距必须窄屏收窄");
  assert.match(headerSource, /gap-2 sm:gap-4/, "头栏间距必须窄屏收窄");
  assert.match(headerSource, /flex items-center gap-2 sm:gap-4 shrink-0/, "右控制簇不得被压缩到溢出");
  // 320px 实测「返回编辑」会被挤成两行；按钮必须禁止换行，否则头栏高度抖动。
  assert.match(stageSource, /className="whitespace-nowrap shrink-0"/, "返回编辑按钮必须禁止换行");
  // 侧栏 220px 的默认宽度在 320px 下会把主列压到 100px，必须自动收起。
  assert.match(stageSource, /useNarrowViewport\(\)/, "课堂必须在窄屏自动收起侧栏");
  assert.match(stageSource, /setCollapsed\(narrow\)/, "跨断点时必须重算侧栏开合");
});

test("presentation mode is a real classroom state with an Escape exit", () => {
  assert.match(stageSource, /const \[isPresenting, setIsPresenting\] = React\.useState\(false\)/,
    "课堂必须拥有可验证的演示模式状态");
  assert.match(stageSource, /const onTogglePresentation = React\.useCallback\(\(\) => setIsPresenting\(\(value\) => !value\), \[\]\)/,
    "演示切换回调应稳定且只更新当前状态");
  assert.match(stageSource, /onTogglePresentation=\{onTogglePresentation\}/,
    "头部演示按钮必须切换课堂状态");
  assert.match(stageSource, /event\.key !== "Escape"/,
    "演示模式必须监听 Escape");
  assert.match(stageSource, /if \(isPresenting\) setIsPresenting\(false\)/,
    "Escape 必须退出演示模式");
  assert.doesNotMatch(stageSource, /requestFullscreen|exitFullscreen|fullscreenchange/,
    "演示模式不得伪造浏览器全屏 API");
});

test("presentation mode hides classroom chrome and gives the stage all available height", () => {
  assert.match(stageSource, /isPresenting=\{isPresenting\}/,
    "课堂壳必须收到演示状态");
  assert.match(stageSource, /<SceneStage[\s\S]{0,900}isPresenting=\{isPresenting\}/,
    "舞台必须收到演示状态");
  assert.match(stageSource, /data-presentation-mode=\{isPresenting \? "true" : "false"\}/,
    "演示状态必须在 DOM 中可观察");
  assert.match(stageSource, /isPresenting \? null : <MagicClassRoundtable/,
    "演示模式必须隐藏底部工具栏与课堂交互条");
  assert.match(shellSource, /const headerVisible = !hideHeader && !isPresenting/,
    "演示模式必须隐藏课堂头部");
  assert.match(shellSource, /const sceneViewerHeight = headerVisible \? "calc\(100% - 80px\)" : "100%"/,
    "隐藏头部后舞台必须占满可用高度");
});

test("the action player invokes the canvas store API rather than treating its snapshot as commands", () => {
  assert.match(stageSource, /useCanvasStore\.resetEffects\(\)/,
    "换场景必须调用 store 的真实 resetEffects 命令");
  assert.match(stageSource, /useCanvasStore\.playVideo\(/,
    "视频动作必须调用 store 的真实 playVideo 命令");
  assert.doesNotMatch(stageSource, /useCanvasStore\.getState\(\)\.resetEffects/,
    "getState 只返回快照，不能把它当作命令 API");
});

test("the narration control keeps its label horizontal at every width", () => {
  // ctrlBtn 是 28px 的图标按钮（w-7）。讲解入口带真实中文标签，直接复用会把文字
 // 压进 28px 列里竖排；必须显式改成自适应宽度并禁止换行。
  assert.match(
    stageSource,
    /w-auto min-w-6 h-6 px-2 gap-1 whitespace-nowrap/,
    "带文字的讲解按钮必须覆盖 ctrlBtn 的固定宽度并禁止换行",
  );
});

test("the roundtable collapses the empty participant rail on phone widths", () => {
  const roundtableSource = read("src/magicclass/roundtable/index.jsx");
  const classroomCss = read("src/styles/magicclass-classroom.css");
  // 320px 保留「主讲 90 + 参与者 140」会把中间发言区压到约 90px：
  // 标题换行、输入框和「开始讨论」一起溢出。窄屏只留主讲 + 发言区。
  assert.match(roundtableSource, /rt-teacher w-\[90px\] shrink-0/, "主讲栏必须可被窄屏规则识别");
  assert.match(roundtableSource, /rt-participants w-\[140px\] shrink-0/, "参与者栏必须可被窄屏规则识别");
  assert.match(roundtableSource, /flex-1 min-w-0 h-7/, "讨论输入框必须允许在窄屏收缩");
  assert.match(roundtableSource, /inline-flex items-center gap-1 shrink-0/, "开始讨论按钮不得被挤压");
  assert.match(classroomCss, /@media \(max-width: 520px\)/, "圆桌必须有手机断点");
  assert.match(classroomCss, /\.rt-root \.rt-participants \{ display: none; \}/, "手机断点必须收起空的参与者栏");
  assert.match(classroomCss, /\.rt-root \.rt-teacher \{ width: 64px; \}/, "手机断点必须收窄主讲栏");
});

test("the rewards HUD keeps real XP numbers visible on phone widths", () => {
  const rewardsCss = read("src/styles/magicclass-rewards.css");
  // 只隐藏进度条，不隐藏 XP 数字：手机上也必须能看见真实进度。
  const narrowBlock = rewardsCss.match(/@media \(max-width: 640px\) \{([\s\S]*?)\n\}/)?.[1] || "";
  assert.match(narrowBlock, /\.cr-hud__xp \{/, "窄屏应保留 XP 数字规则");
  assert.doesNotMatch(narrowBlock, /\.cr-hud__xp-text/, "窄屏不得把 XP 数字一起隐藏");
});

test("classroom accents stay on the CampusMate ink/amber/copper palette", () => {
  const roundtableSource = read("src/magicclass/roundtable/index.jsx");
  const sidebarSource = read("src/magicclass/classroom/scene-sidebar.jsx");
  const classroomCss = read("src/styles/magicclass-classroom.css");
  // 参考项目的紫色强调（purple/violet/#685bd2）不属于本项目的课堂体系；
  // 课堂主要交互必须落在深绿、琥珀、铜色三档上。
  assert.doesNotMatch(roundtableSource, /purple|violet/i, "圆桌不得残留参考项目的紫色强调");
  assert.doesNotMatch(sidebarSource, /purple|violet/i, "侧栏不得残留参考项目的紫色强调");
  assert.match(roundtableSource, /#AD6845/, "圆桌主按钮必须使用铜色");
  assert.match(roundtableSource, /#DAB27A/, "圆桌焦点/激活态必须使用琥珀色");
  assert.match(sidebarSource, /#153B34/, "侧栏选中态必须使用墨绿");
  assert.match(classroomCss, /background: linear-gradient\(90deg, #153b34, #dab27a\)/, "生成进度条必须使用课堂主色");
});

test("desktop classroom exposes the HUD and quest route in the classic player", () => {
  const hudSource = read("src/components/magicclass/ClassroomGameHud.jsx");
  const sidebarSource = read("src/magicclass/classroom/scene-sidebar.jsx");
  const classroomCss = read("src/styles/magicclass-classroom.css");

  // 游戏化不是画布角上的一枚小徽章：桌面端 HUD 必须进头栏，侧栏必须有关卡路线，
  // 画布上方必须有关卡任务条；三者都从同一个真实 rewards 模型取数。
  assert.match(stageSource, /variant=\{narrow \? "overlay" : "header"\}/, "桌面端 HUD 必须切换到头栏形态");
  assert.match(stageSource, /headerActions=\{narrow \? undefined : worldTheme \? <>\{whiteboardButton\}\{backControl\}<\/> : <>\{classroomActions\}/, "普通播放的桌面 HUD 必须注入头栏");
  assert.match(stageSource, /const classroomActions = React\.useMemo/, "头栏动作必须聚合 HUD 与白板入口");
  assert.match(stageSource, /<ClassroomQuestMap/, "侧栏必须显示本章冒险路线");
  assert.match(stageSource, /gameSlot: questMap/, "冒险路线必须接入侧栏插槽");
  assert.match(sidebarSource, /gameSlot/, "侧栏必须提供游戏化插槽");
  assert.match(stageSource, /campus-mission/, "画布上方必须有关卡任务条");
  assert.match(hudSource, /export function ClassroomQuestMap/, "关卡路线必须是可独立测试的组件");
  assert.match(hudSource, /cr-hud__gain/, "XP 增量必须有真实结算反馈");
  assert.match(classroomCss, /\.campus-mission \{/, "关卡任务条必须有样式");
});

test("the reader shows the course in the header and the current section in the body", () => {
  assert.match(stageSource, /title=\{worldTheme \? title : current\?\.title \|\| title\}/);
  assert.match(stageSource, /<h2 id="campus-fallback-title"[^>]*>\{readerLesson\.title\}/);
  assert.match(stageSource, /aria-label="返回课程课件"/);
});

test("原生测验交卷会结算课堂连击与满分成就", () => {
  // 普通 quiz 场景走 MagicClassSceneRenderer → QuizView；此前只有作业复盘
  // QuizRuntimePanel 调了 rewards.grade，普通测验答得再好也不会推进连击。
  assert.match(sceneRendererSource, /onQuizGraded/, "场景分发器必须把交卷结果向外传");
  assert.match(sceneRendererSource, /<QuizView[\s\S]*?onGraded=\{onQuizGraded\}/, "QuizView 必须接收交卷回调");
  assert.match(stageSource, /onQuizGraded=\{\(payload\) => \{[^\n]*\n\s*if \(guided3d\) rewards\.visit\(scene\.id\);\s*rewards\.grade\(\{ sceneId: scene\.id, \.\.\.payload \}\);/,
    "课堂必须把测验结果写进同一份 rewards 模型");
  assert.match(quizViewSource, /\{ graded \} = summarizeQuizReview\(questions, ordered\)/);
  assert.match(quizViewSource, /if \(graded\.length\) \{\s*onGradedRef\.current\?\.\(\{/,
    "有评分结果时调用结算回调");
  assert.match(quizViewSource, /correct: graded\.filter\(\(result\) => result\.correct\)\.length/);
  assert.match(quizViewSource, /total: graded\.length/, "结算总题数只统计已评分题");
});

test("动手关需要可播放的实验和有效的验证数据", () => {
  const render = { kind: "sandbox-html", sandbox: "allow-scripts" };
  const challenge = {
    question: "把电压调到 9 V 时，电流是多少？",
    options: ["2 A", "3 A", "6 A"],
    correctIndex: 1,
    hint: "调整滑块，查看读数。",
    explanation: "电压除以 3 Ω 得到 3 A。",
  };
  const content = { type: "interactive", html: "<main>参数实验</main>", widgetConfig: { challenge } };
  assert.equal(experimentChallengeFor(content, render), challenge);
  assert.equal(experimentChallengeFor(content, { kind: "unsupported" }), null);
  assert.equal(experimentChallengeFor(content, { ...render, sandbox: "allow-scripts allow-same-origin" }), null);
  assert.equal(experimentChallengeFor({ ...content, widgetConfig: {} }, render), null);
  assert.equal(experimentChallengeFor({ ...content, widgetConfig: { challenge: { ...challenge, correctIndex: 9 } } }, render), null);
});

test("教学板和装置共用同一个三维场景，原版课件独立播放", () => {
  assert.match(stageSource, /const current = scenes\[index\] \|\| null/);
  assert.match(stageSource, /currentId === spatialSceneId/);
  assert.match(stageSource, /setSpatialSceneId\(currentId\)/);
  assert.match(stageSource, /isSpatial \? <React\.Suspense[\s\S]*?<ClassroomWorld[\s\S]*?lesson=\{lesson\}/);
  assert.match(stageSource, /className=\{isSpatial \? "classroom-reader--hidden" : undefined\}/);
  assert.match(stageSource, /hideSidebar=\{Boolean\(worldTheme\)\}/);
  assert.match(stageSource, /aria-label="课堂顺序"[\s\S]*?onClick=\{onPrev\} disabled=\{!onPrev\}[\s\S]*?onClick=\{onNext\} disabled=\{!onNext\}/);
  const world = read("src/components/magicclass/ClassroomWorldScene.jsx");
  const board = read("src/components/magicclass/ClassroomTeachingBoard.jsx");
  assert.match(world, /<ClassroomTeachingBoard/);
  assert.match(board, /new CanvasTexture\(canvas\)/);
  assert.match(board, /findRegion\(event.uv\)/);
  assert.doesNotMatch(board, /<iframe|<Html\b/);
});

test("三维教学板使用结构化课程数据，无法转换的课件仍走原版", () => {
  const readText = (text) => text.replace(/<[^>]+>/g, "");
  const slide = { title: "二维变换", content: { type: "slide", canvas: { elements: [
    { id: "title", type: "text", top: 4, left: 5, content: "<p>二维变换</p>" },
    { id: "body", type: "text", top: 30, left: 5, content: "<p>矩阵 A 的作用</p>" },
  ] } } };
  assert.deepEqual(spatialLessonFor(slide, null, readText), { kind: "slide", title: "二维变换", titleId: "title",
    blocks: [{ id: "body", text: "矩阵 A 的作用", heading: false }] });
  slide.content.canvas.elements.push({ type: "video" });
  assert.equal(spatialLessonFor(slide, null, readText), null);
  const diagram = { title: "观测", content: { type: "interactive", widgetType: "diagram", html: "<script>void 0</script>",
    widgetConfig: { nodes: [{ label: "节点", detail: "原始证据" }] } } };
  assert.deepEqual(spatialLessonFor(diagram, null, readText).nodes, [{ title: "节点", detail: "原始证据" }]);
  assert.equal(spatialExperimentResult(["v", "r", "/", 2, "^", "sqrt"], { v: 9, r: 3 }), 3);
  assert.equal(spatialExperimentResult(["v", 0, "/"], { v: 9 }), null);
  assert.equal(spatialExperimentResult(["toString"], {}), null);
});

test("三维教学板从实验公式计算预测反馈，并固定其他参数", () => {
  const widgetConfig = {
    nativeRenderer: "classroom-parameter-experiment/1",
    controls: [
      { id: "v", label: "电压", unit: "V", min: 0, max: 12, value: 6, step: 1 },
      { id: "r", label: "电阻", unit: "Ω", min: 0, max: 10, value: 3, step: 1 },
    ],
    expression: ["v", "r", "/"],
    resultUnit: "A",
    comparison: { parameter: "v", value: 9, explanation: "电阻固定，电压增大时电流增大。" },
  };
  const scene = { title: "欧姆定律", content: { type: "interactive", widgetType: "simulation", widgetConfig } };
  const { comparison } = spatialLessonFor(scene, null, String);
  assert.deepEqual(comparison.initial, { v: 6, r: 3 });
  assert.deepEqual(comparison.target, { v: 9, r: 3 });
  assert.deepEqual([comparison.start, comparison.end, comparison.outcome], ["2 A", "3 A", "升高"]);
  widgetConfig.comparison = { ...widgetConfig.comparison, parameter: "r", value: 0 };
  assert.equal(spatialLessonFor(scene, null, String).comparison, null);
  delete widgetConfig.comparison;
  assert.equal(spatialLessonFor(scene, null, String).kind, "simulation");
});

test("3D 课堂识别主题并兼容旧实验课堂", () => {
  for (const theme of ["observatory", "forest", "archive", "workshop"]) {
    assert.equal(classroomWorldTheme(`learning-world:${theme}`, false), theme);
  }
  assert.equal(classroomWorldTheme(undefined, false), "");
  assert.equal(classroomWorldTheme(undefined, true), "observatory");
});

test("3D 课堂的装置随主题和教学环节切换", () => {
  const scenes = [
    { id: "intro", title: "理解条件", type: "slide" },
    { id: "example", title: "验证推导", type: "slide" },
    { id: "lab", title: "调节频率", type: "interactive", content: { widgetType: "simulation" } },
    { id: "compare", title: "对照证据", type: "interactive", content: { widgetType: "diagram" } },
    { id: "quiz", title: "提交结论", type: "quiz" },
  ];
  assert.deepEqual(scenes.map((scene, index) => classroomExhibitFor("workshop", scene, "串联 RLC 电路的谐振", index)),
    ["hall", "reference", "resonance", "comparison", "challenge"]);
  assert.equal(classroomExhibitFor("workshop", scenes[2], "欧姆定律", 2), "instrument");
  assert.equal(classroomExhibitFor("observatory", scenes[2], "系外行星凌星法", 2), "telescope");
  assert.equal(classroomExhibitFor("observatory", scenes[2], "杨氏双缝干涉", 2), "optics");
});

test("测验得分排除自评题和历史兜底分", () => {
  const questions = [
    { id: "choice", points: 2 },
    { id: "graded-short-answer", points: 4 },
    { id: "manual-short-answer", points: 4 },
    { id: "legacy-short-answer", points: 4 },
  ];
  const choice = { questionId: "choice", correct: true, earned: 2 };
  const gradedShortAnswer = { questionId: "graded-short-answer", correct: false, earned: 1 };
  const manual = { questionId: "manual-short-answer", correct: null, status: "ungraded", earned: 0 };
  const legacy = { questionId: "legacy-short-answer", correct: null, status: "incorrect", earned: 2 };
  const removed = { questionId: "removed", correct: true, earned: 3 };

  assert.deepEqual(summarizeQuizReview(questions, [choice, gradedShortAnswer, manual, legacy, removed]), {
    graded: [choice, gradedShortAnswer],
    score: 3,
    total: 6,
  });
  assert.deepEqual(summarizeQuizReview(questions, [manual, legacy]), { graded: [], score: 0, total: 0 });
});

test("主工作台在能力允许时提供真实的 MP4 导出", () => {
  // MP4 是任务式导出。能力来自服务端 export-video，入口必须和 PPTX/Markdown/DOCX
  // 一样出现在主工作台，而不是只藏在旧 /legacy 的 WorkspacePanel。
  assert.match(workbenchSource, /canExportVideo=\{fusion\.canExportVideo\}/, "主工作台必须读取服务端视频能力");
  assert.match(workbenchSource, /enqueueMagicClassStageVideo\(/, "MP4 必须走真实入队接口");
  assert.match(workbenchSource, /getMagicClassArtifact\(/, "MP4 必须取回真实产物");
  assert.match(workbenchSource, /导出 MP4/, "导出菜单必须显示 MP4 入口");
});

test("旧工作台也不把只有 job_id 的 202 响应当成失败", () => {
  // 202 只承诺已入队，不承诺响应里有 job 快照。旧 WorkspacePanel 的
  // `while (job && ...)` 会在 `{job_id, job:null}` 时跳过轮询并直接失败。
  assert.match(
    legacyPanelSource,
    /while \(!job \|\| \["queued", "running"\]\.includes\(job\.status\)\)/,
    "视频导出轮询必须覆盖只有 job_id 的快照",
  );
});
