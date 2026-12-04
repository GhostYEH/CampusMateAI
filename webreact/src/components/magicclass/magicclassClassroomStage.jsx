import "../../styles/magicclass.css";
import "../../styles/magicclass-world.css";
import React from "react";
import { ChevronLeft, ChevronRight, Compass, LayoutList, Pause, PenLine, Play } from "lucide-react";
import { Button, LinkButton } from "../Primitives.jsx";
import { Icon } from "../Icon.jsx";
import * as api from "../../data/api.js";
import { MagicClassClassroomShell } from "../../magicclass/classroom/index.js";
import { ctrlBtn } from "../../magicclass/classroom/classroom-header.jsx";
import { MagicClassSceneRenderer } from "../../magicclass/scene/index.js";
import { MagicClassSlideSurface } from "../../magicclass/slide/index.js";
import { MagicClassRoundtable } from "../../magicclass/roundtable/index.jsx";
import SimulationRuntimePanel from "./SimulationRuntimePanel.jsx";
import { experimentChallengeFor, hasParameterExperimentHtml } from "../../features/magicclass/sceneRuntimeModel.js";
import QuizRuntimePanel from "./QuizRuntimePanel.jsx";
import ClassroomSlideGame from "./ClassroomSlideGame.jsx";
import { classroomGameForSlide } from "../../features/magicclass/classroomGame.js";
import {
  classroomGameGoal,
  isClassroomGameScene,
} from "../../features/magicclass/classroomGameScene.js";
import { cn } from "../../magicclass/utils/cn.js";
import {
  degradeNotice,
  describePlaybackError,
  normalizePlayback,
  sandboxPolicyFor,
} from "../../features/magicclass/playerModel.js";
import {
  describeDiscussionFailure,
  discussionPromptFor,
  discussionRejection,
  normalizeDiscussionMessages,
} from "../../features/magicclass/roundtableModel.js";
import { SCENE_TYPE_LABELS } from "../../features/magicclass/editorModel.js";
import { useNarrowViewport } from "../../features/magicclass/workbenchLayoutModel.js";
import { useSceneNarration } from "../../features/magicclass/useSceneNarration.js";
import { useClassroomRewards } from "../../features/magicclass/useClassroomRewards.js";
import { XP_PER_SCENE } from "../../features/magicclass/rewardsModel.js";
import ClassroomGameHud, { ClassroomQuestMap } from "./ClassroomGameHud.jsx";
import NativeClassmates from "./NativeClassmates.jsx";
import NativeWhiteboard from "./NativeWhiteboard.jsx";
import { useNativeClassmates } from "../../features/magicclass/useNativeClassmates.js";
import { canGenerateNarration } from "../../features/magicclass/narrationModel.js";
import {
  advanceActionTimeline,
  isPlaybackShortcutTarget,
  keyTextElementId,
  startActionTimeline,
} from "../../features/magicclass/playbackTimeline.js";
import { useCanvasStore } from "../../magicclass/slide/index.js";
import { whiteboardFromStageDocument } from "../../features/magicclass/whiteboardModel.js";
import { classroomWorldTheme } from "../../features/magicclass/classroomWorldModel.js";
import { classroomHubHref } from "../../features/magicclass/enterClassroomModel.js";
import { spatialLessonFor } from "../../features/magicclass/spatialLessonModel.js";
import { renderSafeMarkdown, sanitizeHtml } from "../../utils/safeHtml.js";

const ClassroomWorld = React.lazy(() => import("./ClassroomWorld.jsx").catch(() => ({ default: SpatialLoadFailed })));

function SpatialLoadFailed({ onUnavailable }) {
  React.useEffect(onUnavailable, [onUnavailable]);
  return null;
}

function readBoardText(html) {
  const element = document.createElement("template");
  element.innerHTML = sanitizeHtml(html);
  for (const block of element.content.querySelectorAll("p, li, br, h1, h2, h3, h4, div, tr")) block.after("\n");
  return element.content.textContent.trim();
}

/**
 * 学习态课堂：把参考项目（清华大学学习平台 / magic class）的播放态界面接到
 * CampusMate 的真实数据上。
 *
 * 四类事实在这里汇合，混任何一类都会退化成"看起来像课堂"：
 *
 * 1. **渲染决定由服务端给。** 场景列表取自播放计划（`render.kind` 是服务端的
 *    判断）；正文取自授权的单场景端点。前端不自己猜"这个场景大概能渲染"——
 *    猜错的代价是把不该进 iframe 的内容放进去，或者用空白冒充"渲染中"。
 * 2. **沙箱只减不增。** 只有服务端标了 `sandbox-*` 且沙箱串不含
 *    `allow-same-origin` 才允许 iframe，判据复用 `sandboxPolicyFor`。
 * 3. **迟到的响应不得写进新上下文。** 换舞台用 epoch 挡，换场景用 cancelled 挡；
 *    缺任何一个，快速连点都会让旧响应覆盖新内容。
 * 4. **不编造内容。** 正文读不到就说读不到，只显示标题。
 *
 * 布局是**全出血**的：参考项目的全屏播放会把工作台让到一边
 * （"Full-screen playback steps the workspace aside"），所以左栏（场景列表）
 * 与头栏由课堂自己提供，不叠加工作台的三栏。
 */
export default function MagicClassClassroomStage({
  courseId,
  workspaceId,
  stageId,
  fallbackTitle = "",
  onExit,
}) {
  const [plan, setPlan] = React.useState(null);
  // 场景正文按 id 索引。整份舞台文档一次取回（`GET .../stages/{id}` 返回
  // document.scenes），因此侧栏缩略图与主画布**共用同一次读取**——逐场景拉正文
  // 会让 8 个场景变成 8 次请求，而且侧栏缩略图根本拿不到内容，只能显示灰框。
  const [contentByScene, setContentByScene] = React.useState({});
  const [stageStyle, setStageStyle] = React.useState("");
  const [whiteboard, setWhiteboard] = React.useState(() => whiteboardFromStageDocument(null));
  const [stageRevision, setStageRevision] = React.useState(null);
  const [whiteboardOpen, setWhiteboardOpen] = React.useState(false);
  const [index, setIndex] = React.useState(0);
  const [spatialSceneId, setSpatialSceneId] = React.useState("");
  const [graphicsUnavailable, setGraphicsUnavailable] = React.useState(false);
  const onGraphicsUnavailable = React.useCallback(() => setGraphicsUnavailable(true), []);
  // 侧栏默认宽度 220px。320px 视口下它会把主列压到 100px：头栏的返回按钮与右侧
  // 控制簇互相重叠，「返回编辑」点不到。所以窄屏（≤1023px）一进来就收起侧栏，
  // 但**跨断点时才重置**——用户在同一个断点里的手动开合不被覆盖。
  const narrow = useNarrowViewport();
  const [collapsed, setCollapsed] = React.useState(narrow);
  const wasNarrow = React.useRef(narrow);
  React.useEffect(() => {
    if (wasNarrow.current === narrow) return;
    wasNarrow.current = narrow;
    setCollapsed(narrow);
  }, [narrow]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [isPresenting, setIsPresenting] = React.useState(false);
  const epoch = React.useRef(0);

  React.useEffect(() => {
    if (!isPresenting) return undefined;
    const onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      if (isPresenting) setIsPresenting(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isPresenting]);

  const load = React.useCallback(async () => {
    const mine = (epoch.current += 1);
    setLoading(true);
    setError("");
    try {
      // 播放计划给**渲染决定**（render.kind 是服务端的判断，前端不自己猜），
      // 舞台文档给**正文**。两者一起取，任一失败都算这次读取失败。
      const [playback, stageDocument] = await Promise.all([
        api.getMagicClassStagePlayback(courseId, workspaceId, stageId),
        api.getMagicClassStage(courseId, workspaceId, stageId),
      ]);
      if (mine !== epoch.current) return; // 迟到的响应不得写进新上下文
      const normalized = normalizePlayback(playback);
      setPlan(normalized);
      setIndex(normalized.startIndex);
      setContentByScene(indexScenesById(stageDocument));
      setStageStyle(stageDocument?.document?.stage?.style);
      setWhiteboard(whiteboardFromStageDocument(stageDocument));
      setStageRevision(Number.isFinite(Number(stageDocument?.revision)) ? Number(stageDocument.revision) : null);
    } catch (failure) {
      if (mine !== epoch.current) return;
      setPlan(null);
      setContentByScene({});
      setStageStyle("");
      setWhiteboard(whiteboardFromStageDocument(null));
      setStageRevision(null);
      setWhiteboardOpen(false);
      setError(describePlaybackError(failure).message);
    } finally {
      if (mine === epoch.current) setLoading(false);
    }
  }, [courseId, workspaceId, stageId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  // 换舞台必须归零：上一份正文留在屏幕上比空白更糟。
  React.useEffect(() => {
    setIndex(0);
    setContentByScene({});
    setIsPresenting(false);
    setSpatialSceneId("");
    setGraphicsUnavailable(false);
  }, [courseId, workspaceId, stageId]);

  const scenes = React.useMemo(() => plan?.scenes || [], [plan?.scenes]);
  const hasChallenges = React.useMemo(() => scenes.some((entry) =>
    experimentChallengeFor(contentByScene[entry.id]?.content, entry.render)), [contentByScene, scenes]);
  const worldTheme = classroomWorldTheme(stageStyle, hasChallenges);
  const current = scenes[index] || null;
  const currentId = current?.id || "";
  const scene = currentId ? contentByScene[currentId] || null : null;
  // 正文随舞台文档一次取回，所以**没有**逐场景的加载态：只有整体还在读时才转圈。
  // 写成 `Boolean(currentId) && scene === null` 会让"该场景不在文档里"永久转圈，
  // 那是把"读不到"伪装成"正在读"——必须落到下面那条如实的兜底文案。
  const sceneLoading = loading;

  // 侧栏要的是「导航信息 + 缩略图内容」：导航信息来自播放计划（顺序与渲染决定），
  // 缩略图内容来自舞台文档。把两者合到一份列表，`SceneThumbnailContent` 才能拿到
  // `scene.content`；只传播放计划的话 slide 缩略图永远是灰框。
  const sidebarScenes = React.useMemo(
    () => scenes.map((entry) => ({ ...entry, content: contentByScene[entry.id]?.content })),
    [scenes, contentByScene],
  );
  const gameRounds = React.useMemo(() => classroomGameForSlide(sidebarScenes, index), [sidebarScenes, index]);
  const challenge = experimentChallengeFor(scene?.content, current?.render);
  const lesson = React.useMemo(() => worldTheme && spatialLessonFor(scene, challenge, readBoardText,
    (markdown) => readBoardText(renderSafeMarkdown(markdown))), [challenge, scene, worldTheme]);
  const isSpatial = Boolean(lesson && currentId === spatialSceneId && !graphicsUnavailable);
  const spotlightId = useCanvasStore.use.spotlightElementId();
  const laserId = useCanvasStore.use.laserElementId();
  const [boardTitleHighlighted, setBoardTitleHighlighted] = React.useState(false);

  // ── 游戏化进度 ───────────────────────────────────────────────────────────
  // 普通页记首次访问。动手关与最终挑战在答对验证题和提交测验时分别结算。
  const rewards = useClassroomRewards({
    courseId,
    workspaceId,
    stageId,
    totalScenes: scenes.length,
    scenes,
    index,
  });
  const { visit: recordVisit, grade } = rewards;
  const challengePassed = Boolean(rewards.map.find((item) => item.current)?.visited);
  const onChallengePassed = React.useCallback(() => recordVisit(currentId), [currentId, recordVisit]);
  const onSpatialQuizGraded = React.useCallback((result) => {
    recordVisit(currentId);
    grade({ sceneId: currentId, ...result });
  }, [currentId, grade, recordVisit]);
  React.useEffect(() => {
    if (!loading && scene && !challenge && !(worldTheme && scene.type === "quiz")) recordVisit(scene.id);
  }, [challenge, loading, recordVisit, scene, worldTheme]);

  // ── AI 同学 ─────────────────────────────────────────────────────────────
  // 人设由服务端固定；这里只维护记忆与预算，并在换页时请求一次发言。
  const classmates = useNativeClassmates({
    courseId,
    stageId,
    scene,
    outline: current,
    sceneId: currentId,
    ready: Boolean(scene),
  });

  const go = React.useCallback((next) => {
    if (next < 0 || next > scenes.length - 1) return;
    setSpatialSceneId("");
    setIndex(next);
  }, [scenes.length]);

  // 动作计划来自服务端、参数来自已授权的舞台文档；播放状态只属于当前场景。
  // 两者分开后，播放器不会为了猜一个 `elementId` 而把效果施加到错误的画布上。
  const [actionSession, setActionSession] = React.useState(null);
  const actionSessionRef = React.useRef(actionSession);
  const emphasisTimerRef = React.useRef(0);
  actionSessionRef.current = actionSession;
  const [playbackNotice, setPlaybackNotice] = React.useState("");
  const resetActionTimeline = React.useCallback(() => {
    useCanvasStore.resetEffects();
    useCanvasStore.pauseVideo();
    actionSessionRef.current = null;
    setActionSession(null);
    setPlaybackNotice("");
    setBoardTitleHighlighted(false);
    if (emphasisTimerRef.current) window.clearTimeout(emphasisTimerRef.current);
  }, []);

  React.useEffect(() => {
    resetActionTimeline();
    return () => {
      if (emphasisTimerRef.current) window.clearTimeout(emphasisTimerRef.current);
      useCanvasStore.resetEffects();
      useCanvasStore.pauseVideo();
    };
  }, [currentId, resetActionTimeline]);

  const toggleActionTimeline = React.useCallback(() => {
    const previous = actionSessionRef.current;
    let next;
    if (previous?.status === "playing") next = { ...previous, status: "paused", clearEffects: false };
    else if (previous?.status === "paused") next = { ...previous, status: "playing", clearEffects: false };
    else {
      next = startActionTimeline(current, scene);
      useCanvasStore.resetEffects();
      useCanvasStore.pauseVideo();
      if (next.status === "completed") {
        const keyId = keyTextElementId(scene);
        if (keyId) {
          useCanvasStore.setSpotlight(keyId, { dimness: 0.55 });
          if (emphasisTimerRef.current) window.clearTimeout(emphasisTimerRef.current);
          emphasisTimerRef.current = window.setTimeout(() => {
            useCanvasStore.resetEffects();
          }, 2400);
          setPlaybackNotice("本页没有预设动作，已聚焦标题 2.4 秒。");
        } else if (isSpatial && lesson.kind === "slide") {
          setBoardTitleHighlighted(true);
          if (emphasisTimerRef.current) window.clearTimeout(emphasisTimerRef.current);
          emphasisTimerRef.current = window.setTimeout(() => setBoardTitleHighlighted(false), 2400);
          setPlaybackNotice("本页没有预设动作，已强调标题 2.4 秒。");
        } else {
          const fallbackTitle = document.getElementById("campus-fallback-title");
          if (fallbackTitle) {
            fallbackTitle.classList.remove("cm-slide-focus");
            void fallbackTitle.offsetWidth;
            fallbackTitle.classList.add("cm-slide-focus");
            if (emphasisTimerRef.current) window.clearTimeout(emphasisTimerRef.current);
            emphasisTimerRef.current = window.setTimeout(() => {
              fallbackTitle.classList.remove("cm-slide-focus");
              useCanvasStore.resetEffects();
            }, 2400);
            setPlaybackNotice("本页没有预设动作，已强调标题 2.4 秒。");
          } else {
            setPlaybackNotice("这一页没有可执行的播放动作。");
          }
        }
      } else {
        setPlaybackNotice("正在播放本页动作…");
      }
    }
    actionSessionRef.current = next;
    setActionSession(next);
  }, [current, isSpatial, lesson, scene]);

  React.useEffect(() => {
    if (!actionSession || actionSession.status !== "playing") return undefined;
    const timer = window.setTimeout(() => {
      const result = advanceActionTimeline(actionSession);
      if (result.effect) {
        if (result.effect.kind === "spotlight") useCanvasStore.setSpotlight(result.effect.elementId, result.effect.options);
        if (result.effect.kind === "laser") useCanvasStore.setLaser(result.effect.elementId, result.effect.options);
        if (result.effect.kind === "play_video") useCanvasStore.playVideo(result.effect.elementId);
      }
      if (result.skipped) {
        setPlaybackNotice(`动作「${result.skipped.type}」未执行：${result.skipped.reason === "element_not_found" ? "目标元素不存在" : "当前客户端没有对应运行时"}。`);
      } else if (result.next?.status === "completed") {
        setPlaybackNotice("本页动作已播放完成。");
      }
      actionSessionRef.current = result.next;
      setActionSession(result.next);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [actionSession]);

  React.useEffect(() => {
    if (loading || whiteboardOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isSpatial && event.key === "Escape") {
        event.preventDefault();
        setSpatialSceneId("");
        return;
      }
      if (isPlaybackShortcutTarget(event.target) || isPlaybackShortcutTarget(document.activeElement)) return;
      if ((worldTheme || isPresenting) && event.key === "ArrowLeft") {
        event.preventDefault();
        go(index - 1);
      } else if ((worldTheme || isPresenting) && event.key === "ArrowRight") {
        event.preventDefault();
        go(index + 1);
      } else if (event.key === " " || event.key === "Spacebar") {
        if (event.target instanceof Element && event.target.closest("button, a, summary, audio, video")) return;
        event.preventDefault();
        toggleActionTimeline();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [go, index, isPresenting, isSpatial, loading, toggleActionTimeline, whiteboardOpen, worldTheme]);

  // ── 讲解音频 ─────────────────────────────────────────────────────────────
  // 按**当前场景**取音频。hook 内部以 sceneId 为键并在换场景时释放 blob，
  // 所以 A 页的音频不可能出现在 B 页上；刷新后关联由服务端反查给出。
  const narration = useSceneNarration({ courseId, workspaceId, stageId, sceneId: currentId });

  // ── 圆桌讨论 ─────────────────────────────────────────────────────────────
  // 讨论是**任务式**的（提交 → 轮询 job → 取 artifact），不是流式。所以状态只有
  // 四态：空 / 进行中 / 有发言 / 失败。守卫与播放那套同源：换场景或重复提交时，
  // 在飞任务的结果不得写进新上下文。
  const [topic, setTopic] = React.useState("");
  const [discussing, setDiscussing] = React.useState(false);
  const [messages, setMessages] = React.useState([]);
  const [discussionError, setDiscussionError] = React.useState("");
  const discussionEpoch = React.useRef(0);
  const sceneTitleRef = React.useRef(current?.title);
  sceneTitleRef.current = current?.title;

  // 主题默认跟随当前场景。只在**换场景**时重置——跟随每次渲染会把用户正在输入的
  // 内容冲掉。
  React.useEffect(() => {
    discussionEpoch.current += 1; // 作废在飞的讨论
    setTopic(discussionPromptFor(sceneTitleRef.current || ""));
    setMessages([]);
    setDiscussionError("");
    setDiscussing(false);
  }, [currentId]);

  const runDiscussion = React.useCallback(async () => {
    if (discussionRejection({ prompt: topic, busy: discussing })) return;
    const mine = (discussionEpoch.current += 1);
    setDiscussing(true);
    setDiscussionError("");
    setMessages([]);
    try {
      const started = await api.runMagicClassDiscussion(courseId, {
        prompt: topic.trim(),
        idempotencyKey: api.newIdempotencyKey(),
      });
      // 服务端会**同时**回 `job_id` 与一个 `job` 快照（通常是 `queued`）。
      // 判据必须是"这个 job 还没完成就轮询"，而不是"没给 job 对象才轮询"——
      // 后者会拿到一个 queued 快照后径直按失败处理，表现为"提交了但永远没结果"。
      let job = started?.job ?? null;
      if (job?.status !== "completed" && started?.job_id) {
        job = await waitForDiscussionJob(courseId, started.job_id, () => mine === discussionEpoch.current);
      }
      if (mine !== discussionEpoch.current) return;
      if (!job) throw new Error("受管服务未返回任务编号");
      if (job.status !== "completed") throw new Error(job.error_code || "讨论任务未完成");

      const artifact = await api.getMagicClassArtifact(courseId, job.artifact_id);
      const payload = JSON.parse(await artifact.blob.text());
      if (mine !== discussionEpoch.current) return;
      const normalized = normalizeDiscussionMessages(payload);
      setMessages(normalized);
      // "任务完成但没有发言"必须如实说，不能显示成一场已结束的讨论。
      if (!normalized.length) setDiscussionError("讨论任务完成了，但没有返回任何发言内容。");
    } catch (failure) {
      if (mine === discussionEpoch.current) setDiscussionError(describeDiscussionFailure(failure));
    } finally {
      if (mine === discussionEpoch.current) setDiscussing(false);
    }
  }, [courseId, topic, discussing]);

  const onSelectScene = React.useCallback((id) => {
    const next = scenes.findIndex((entry) => entry.id === id);
    if (next >= 0) go(next);
  }, [go, scenes]);
  const onPrevScene = React.useMemo(() => index > 0 ? () => go(index - 1) : undefined, [go, index]);
  const onNextScene = React.useMemo(() => index < scenes.length - 1 ? () => go(index + 1) : undefined, [go, index, scenes.length]);
  const onToggleSidebar = React.useCallback(() => setCollapsed((value) => !value), []);
  const onTogglePresentation = React.useCallback(() => setIsPresenting((value) => !value), []);
  const saveWhiteboard = React.useCallback(async (nextBoard) => {
    if (!Number.isFinite(Number(stageRevision))) throw new Error("当前舞台没有 revision，无法保存白板");
    const result = await api.addMagicClassWhiteboard(courseId, workspaceId, stageId, {
      board: nextBoard,
      revision: Number(stageRevision),
      idempotencyKey: api.newIdempotencyKey(),
    });
    const savedBoard = result?.board && Array.isArray(result.board.elements) ? result.board : nextBoard;
    setWhiteboard(savedBoard);
    if (Number.isFinite(Number(result?.revision))) setStageRevision(Number(result.revision));
    return { ...result, board: savedBoard };
  }, [courseId, stageId, stageRevision, workspaceId]);

  const renderSlideThumbnail = React.useCallback(({ slide, sceneId }) => (
    <SlideThumbnail canvas={slide} sceneId={sceneId} title={contentByScene[sceneId]?.title || ""} />
  ), [contentByScene]);
  const sidebarHeader = React.useMemo(() => <div className="flex items-center gap-2">
    <span className="grid h-6 w-6 place-items-center rounded-lg bg-[#153B34] text-[#F2F1E8]">
      <Compass className="h-3.5 w-3.5" />
    </span>
    <span className="leading-tight">
      <strong className="block text-[10px] font-black tracking-[0.16em] text-[#153B34] dark:text-[#F2F1E8]">CAMPUSMATE</strong>
      <small className="block text-[9px] font-semibold text-[#AD6845] dark:text-[#DAB27A]">学习冒险</small>
    </span>
  </div>, []);

  // 游戏化状态条：桌面端放进头栏，窄屏仍作为画布角上的紧凑 HUD。
  const gameHud = React.useMemo(() => <ClassroomGameHud
    level={rewards.level}
    combo={rewards.combo}
    bestCombo={rewards.bestCombo}
    achievements={rewards.achievements}
    map={rewards.map}
    total={rewards.map.length}
    unlocked={rewards.unlocked}
    variant={narrow ? "overlay" : "header"}
    onJump={onSelectScene}
    onDismiss={rewards.dismissUnlock}
  />, [narrow, onSelectScene, rewards]);

  const questMap = React.useMemo(() => <ClassroomQuestMap
    map={rewards.map}
    total={rewards.map.length}
    level={rewards.level}
    achievements={rewards.achievements}
    chapterTitle={plan?.title || fallbackTitle || "课堂冒险"}
    onJump={onSelectScene}
  />, [fallbackTitle, onSelectScene, plan?.title, rewards]);

  const whiteboardButton = React.useMemo(() => <button
    type="button"
    className="relative flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-[10px] font-bold text-[#153B34] transition hover:bg-[#153B34]/[0.08] dark:text-[#F2F1E8] dark:hover:bg-white/10"
    onClick={() => setWhiteboardOpen(true)}
    aria-label="打开课堂白板"
    data-testid="magicclass-open-whiteboard"
  >
    <PenLine className="h-3.5 w-3.5" />
    白板
    {whiteboard.elements.length ? <span className="rounded-full bg-[#AD6845] px-1.5 py-0.5 text-[9px] font-black text-[#FFF8EC]">{whiteboard.elements.length}</span> : null}
  </button>, [whiteboard.elements.length]);

  const classroomActions = React.useMemo(
    () => <div className="flex min-w-0 items-center gap-2">{whiteboardButton}{gameHud}</div>,
    [gameHud, whiteboardButton],
  );

  const sidebarProps = React.useMemo(
    () => ({ headerSlot: sidebarHeader, gameSlot: questMap, renderSlideThumbnail }),
    [questMap, renderSlideThumbnail, sidebarHeader],
  );

  const hubLink = <LinkButton className="classroom-reader__back" to={classroomHubHref(courseId, { library: true })} icon="PhArrowLeft" aria-label="返回课程课件">课程课件</LinkButton>;

  if (loading) {
    return <div className="magicclass-root flex-1 flex items-center justify-center bg-gray-50" aria-busy="true">
      <div className="flex flex-col items-center gap-3 text-muted-foreground">
        <span className="loading-orb" />
        <p>{fallbackTitle || "正在打开课堂…"}</p>
      </div>
    </div>;
  }

  if (error) {
    return <div className="magicclass-root flex-1 flex items-center justify-center bg-gray-50" role="alert">
      <div className="flex flex-col items-center gap-3 text-center max-w-md px-6">
        <Icon name="PhWarningCircle" size={34} />
        <strong>{error}</strong>
        <p className="text-sm text-muted-foreground">请重试打开这节课。</p>
        <div className="flex gap-2 mt-1">
          <Button type="button" variant="secondary" onClick={load}>重新读取</Button>
          {hubLink}
          {onExit ? <Button type="button" variant="quiet" onClick={onExit}>返回编辑</Button> : null}
        </div>
      </div>
    </div>;
  }

  if (!scenes.length) {
    return <div className="magicclass-root flex-1 flex items-center justify-center bg-gray-50">
      <div className="flex flex-col items-center gap-3 text-center max-w-md px-6">
        <Icon name="PhLayout" size={30} />
        <strong>这个课堂还没有内容</strong>
        <p className="text-sm text-muted-foreground">返回编辑，在「目录」里输入主题生成第一份学习内容。</p>
        {hubLink}
        {onExit ? <Button type="button" variant="secondary" onClick={onExit}>返回编辑</Button> : null}
      </div>
    </div>;
  }

  const title = plan?.title || fallbackTitle;
  const backControl = onExit ? <Button type="button" variant="secondary" size="sm"
    className="whitespace-nowrap shrink-0" data-testid="ow-classroom-back" onClick={onExit}>
    <Icon name="PhPencilSimple" size={14} />返回编辑
  </Button> : undefined;
  const spatialToolbar = isSpatial ? <>
    <header className="classroom-world__bar">
      <div className="classroom-world__name">{hubLink}<strong title={title}>{title}</strong></div>
      <div className="classroom-world__actions">
        <button type="button" onClick={() => setWhiteboardOpen(true)} aria-label="打开课堂白板"><PenLine size={16} />白板</button>
        <button type="button" onClick={() => setSpatialSceneId("")}>返回课堂</button>
      </div>
    </header>
    <footer className="classroom-world__dock">
      {lesson.kind === "slide" ? <section className="classroom-world__voice" aria-label="老师讲课">
        <Icon name="PhSpeakerHigh" size={17} /><strong>老师讲课</strong>
        <NarrationControl narration={narration} teacher />
        <button type="button" className="classroom-world__play-actions" onClick={toggleActionTimeline}
          aria-label={actionSession?.status === "playing" ? "暂停板书演示" : "播放板书演示"}
          title="播放板书演示">{actionSession?.status === "playing" ? <Pause size={16} /> : <Play size={16} />}</button>
        {playbackNotice ? <output className="sr-only">{playbackNotice}</output> : null}
      </section> : null}
      <LessonNavigation index={index} total={scenes.length} onPrev={onPrevScene} onNext={onNextScene} />
    </footer>
  </> : null;

  return <div
    className="magicclass-root flex-1 min-h-0 min-w-0 flex relative"
    data-presentation-mode={isPresenting ? "true" : "false"}
  >
    {isSpatial ? <React.Suspense fallback={<div className="flex-1 grid place-items-center" role="status">正在载入三维课堂…</div>}>
      <ClassroomWorld
        key={stageId}
        theme={worldTheme}
        title={title}
        scene={scene}
        index={index}
        lesson={lesson}
        challengePassed={challengePassed}
        onChallengePassed={onChallengePassed}
        onQuizGraded={onSpatialQuizGraded}
        onUnavailable={onGraphicsUnavailable}
        highlightId={laserId || spotlightId}
        highlightTitle={boardTitleHighlighted}
        toolbar={spatialToolbar}
      />
    </React.Suspense> : null}
    <MagicClassClassroomShell
      title={worldTheme ? title : current?.title || title}
      eyebrow={worldTheme ? "" : title}
      className={isSpatial ? "classroom-reader--hidden" : undefined}
      scenes={sidebarScenes}
      currentSceneId={currentId}
      onSelectScene={onSelectScene}
      headerActions={narrow ? undefined : worldTheme ? <>{whiteboardButton}{backControl}</> : <>{classroomActions}{backControl}</>}
      onPrevScene={onPrevScene}
      onNextScene={onNextScene}
      sidebarCollapsed={collapsed}
      hideSidebar={Boolean(worldTheme)}
      onToggleSidebar={onToggleSidebar}
      isPresenting={isPresenting}
      onTogglePresentation={onTogglePresentation}
      // 参考项目侧栏顶部是 `<img src="/logo-horizontal.png">`。目标仓库没有这个
      // 品牌图，直接沿用会渲染成一张破图（alt 文本裸露、占据 h-6 高度）。把上游
      // 二进制搬进来要走 third_party 的 LICENSE/NOTICE/清单流程，不属于本次范围，
      // 所以用同槽位的文字字标替代：视觉角色一致（一行品牌标识），且不会破图。
      sidebarProps={sidebarProps}
      backControl={hubLink}
      headerClassName={worldTheme ? "classroom-reader__header" : undefined}
    >
      <SceneStage
        courseId={courseId}
        workspaceId={workspaceId}
        stageId={stageId}
        scene={scene}
        outline={current}
        gameRounds={gameRounds}
        challenge={challenge}
        guided3d={Boolean(worldTheme)}
        loading={sceneLoading}
        index={index}
        total={scenes.length}
        sidebarCollapsed={collapsed}
        onToggleSidebar={worldTheme ? undefined : onToggleSidebar}
        onPrev={onPrevScene}
        onNext={onNextScene}
        topic={topic}
        onTopicChange={setTopic}
        onStartDiscussion={runDiscussion}
        discussing={discussing}
        messages={messages}
        discussionError={discussionError}
        narration={isSpatial ? null : narration}
        isPresenting={isPresenting}
        actionSession={actionSession}
        playbackNotice={playbackNotice}
        onToggleActionTimeline={toggleActionTimeline}
        onOpenWhiteboard={narrow ? () => setWhiteboardOpen(true) : undefined}
        rewards={rewards}
        gameHud={narrow && !worldTheme ? gameHud : null}
        onSelectScene={onSelectScene}
        classmates={classmates}
        readerLesson={lesson?.kind === "slide" ? lesson : null}
        highlightId={laserId || spotlightId}
        graphicsUnavailable={graphicsUnavailable}
        onOpenSpatial={lesson && !graphicsUnavailable ? () => setSpatialSceneId(currentId) : undefined}
        editorControl={narrow ? backControl : undefined}
      />
    </MagicClassClassroomShell>
    {isPresenting && !isSpatial ? <button
      type="button"
      onClick={onTogglePresentation}
      className="fixed right-4 top-4 z-[200] rounded-full border border-white/40 bg-[#153B34]/75 px-3 py-1.5 text-xs font-semibold text-[#FFF8EC] backdrop-blur transition-colors hover:bg-[#153B34] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#AD6845]"
      aria-label="退出演示"
    >
      退出演示
    </button> : null}
    {whiteboardOpen ? <NativeWhiteboard
      board={whiteboard}
      revision={stageRevision}
      title={current?.title || plan?.title || fallbackTitle}
      onSave={saveWhiteboard}
      onClose={() => setWhiteboardOpen(false)}
    /> : null}
  </div>;
}

function LessonNavigation({ index, total, onPrev, onNext }) {
  return <nav className="classroom-world__lesson-nav" aria-label="课堂顺序">
    <Button type="button" variant="secondary" size="sm" onClick={onPrev} disabled={!onPrev}>
      <ChevronLeft className="h-4 w-4" aria-hidden="true" />上一节
    </Button>
    <span aria-live="polite">第 {index + 1} / {total} 节</span>
    <Button type="button" size="sm" onClick={onNext} disabled={!onNext}>
      下一节<ChevronRight className="h-4 w-4" aria-hidden="true" />
    </Button>
  </nav>;
}

/**
 * 画布区。只负责**如实执行**服务端给出的渲染决定：
 * 原生交给移植来的渲染器，沙箱交给最小 sandbox 的 iframe，其余说清缺什么。
 */
function SceneStage({
  courseId,
  workspaceId,
  stageId,
  scene,
  outline,
  gameRounds,
  challenge,
  guided3d,
  loading,
  index,
  total,
  sidebarCollapsed,
  onToggleSidebar,
  onPrev,
  onNext,
  topic,
  onTopicChange,
  onStartDiscussion,
  discussing,
  messages,
  discussionError,
  narration,
  isPresenting,
  actionSession,
  playbackNotice,
  onToggleActionTimeline,
  onOpenWhiteboard,
  rewards,
  gameHud,
  onSelectScene,
  classmates,
  readerLesson,
  highlightId,
  graphicsUnavailable,
  onOpenSpatial,
  editorControl,
}) {
  const title = outline?.title || "";
  const type = outline?.type || "unknown";
  const policy = sandboxPolicyFor(outline?.render);
  const game = isClassroomGameScene(scene);
  const gameGoal = game ? classroomGameGoal(scene, title) : "";

  const sandboxHtml = typeof scene?.content?.html === "string" ? scene.content.html : "";
  const sandboxUrl = typeof scene?.content?.url === "string" ? scene.content.url : "";
  const isNativeSimulation = scene?.content?.type === "interactive"
    && scene.content.widgetType === "simulation" && !hasParameterExperimentHtml(scene.content);

  let body;
  if (loading) {
    body = <div className="flex flex-col items-center gap-3 text-gray-400">
      <span className="loading-orb" />
      <p>正在读取场景内容…</p>
    </div>;
  } else if (readerLesson && !isPresenting) {
    body = <article className="classroom-reader__text" aria-labelledby="campus-fallback-title" key={scene.id}>
      <h2 id="campus-fallback-title" data-highlighted={Boolean(highlightId && highlightId === readerLesson.titleId) || undefined}>{readerLesson.title}</h2>
      {readerLesson.blocks.map((block, index) => {
        const Tag = block.heading ? "h3" : "p";
        return <Tag key={block.id || index} data-highlighted={Boolean(highlightId && highlightId === block.id) || undefined}>{block.text}</Tag>;
      })}
    </article>;
  } else if (scene?.content?.type === "quiz" && scene.content.learningProfile === "assignment_review") {
    body = <div className="assignment-practice-stage"><QuizRuntimePanel
      studentLed
      questions={scene.content.questions}
      sceneId={scene.id}
      courseId={courseId}
      workspaceId={workspaceId}
      stageId={stageId}
      onGraded={(result) => rewards?.grade({ sceneId: scene.id, ...result })}
    /></div>;
  } else if (isNativeSimulation) {
    body = <SimulationRuntimePanel content={scene.content} sceneId={scene.id} />;
  } else if (policy.allowIframe && (sandboxHtml || sandboxUrl)) {
    body = <iframe
      key={scene?.id}
      className="w-full h-full border-0 bg-white"
      title={title}
      sandbox={policy.sandbox}
      referrerPolicy="no-referrer"
      data-testid={game ? "classroom-game-frame" : undefined}
      {...(outline?.render?.kind === "sandbox-html" ? { srcDoc: sandboxHtml } : { src: sandboxUrl })}
    />;
  } else if (policy.allowIframe) {
    body = <Fallback title={title} type={type} text="该互动场景没有可播放的内容，服务端标记为沙箱但未给出正文。" />;
  } else if (outline?.render?.kind === "unsupported") {
    body = <Fallback title={title} type={type} text={degradeNotice(outline)} />;
  } else if (scene) {
    body = <MagicClassSceneRenderer
      scene={scene}
      mode="playback"
      onQuizGraded={(payload) => {
        if (guided3d) rewards.visit(scene.id);
        rewards.grade({ sceneId: scene.id, ...payload });
      }}
    />;
  } else {
    body = <Fallback title={title} type={type} text="只显示标题，不用占位内容冒充正文。" />;
  }

  const currentProgress = rewards?.map?.find((item) => item.current);
  const completed = currentProgress?.visited;
  const completionLabel = challenge ? (completed ? "已通过" : "待验证")
    : completed ? "已探索" : "进行中";
  const objective = challenge
    ? "操作工作台，再提交观察结论。"
    : game ? gameGoal : type === "quiz" ? "提交作答，用所学解决问题。" : "";
  const showTeacher = guided3d && !loading && scene?.content?.type === "slide";
  return <div className={cn(
    "relative w-full h-full flex flex-col",
    // 舞台底板：课堂不是一台“PPT 播放器”，画布外面也应该有场景感。
    // 深色模式沿用原来的 gray-900，浅色模式换成 CampusMate 的暖纸色底板。
    "campus-stage bg-[#E9E4D6] dark:bg-gray-900",
    guided3d && "classroom-reader",
  )}>
    {isPresenting ? null : guided3d ? <div className="classroom-reader__section">
      <span>{{ slide: "讲解", interactive: game ? "课堂小游戏" : "互动实验", quiz: "测验", pbl: "项目" }[type] || "课件"}</span>
      {!readerLesson ? <h2>{title}</h2> : null}
      {graphicsUnavailable ? <small role="status">三维演示暂不可用</small> : null}
      {onOpenSpatial ? <Button type="button" variant="secondary" icon="PhCube" onClick={onOpenSpatial}>三维演示</Button> : null}
    </div> : <div className="campus-mission">
      <div className="campus-mission__stage">
        <span className="campus-mission__step">第 {index + 1} 关</span>
        <strong>{title || "当前关卡"}</strong>
      </div>
      {objective ? <p className="campus-mission__objective">{objective}</p> : null}
      <div className="campus-mission__meta">
        <span className={cn("campus-mission__state", completed && "is-done")}>
          {completionLabel}
        </span>
        {challenge && !completed ? <span className="campus-mission__xp">+{XP_PER_SCENE} XP</span> : null}
      </div>
    </div>}
    {game && !loading && !isPresenting ? <div className="classroom-game-notice" aria-label="课堂小游戏">
      <p><strong>课堂小游戏</strong> · {gameGoal}。完成或随时跳过，都不影响继续学习。</p>
      <Button type="button" variant="secondary" size="sm" onClick={onNext} disabled={!onNext} data-testid="classroom-skip-game">
        跳过游戏
      </Button>
    </div> : null}
    {showTeacher && !isPresenting ? <section className="classroom-world__teacher" aria-label="老师讲课">
      <div className="classroom-world__teacher-title">
        <Icon name="PhSpeakerHigh" size={16} />
        <strong>老师讲课</strong>
      </div>
      <NarrationControl narration={narration} teacher />
    </section> : null}
    {!loading && scene?.content?.type === "slide" && gameRounds.length > 0 ? <div className="classroom-slide-game-toolbar">
      <ClassroomSlideGame key={`${courseId}:${workspaceId}:${stageId}:${scene.id}`} rounds={gameRounds} />
    </div> : null}
    <div className={cn("flex-1 min-h-0 flex", readerLesson && !isPresenting ? "classroom-reader__content" : "overflow-hidden items-center justify-center")}>
      {body}
    </div>
    {challenge && !isPresenting && !loading ? <ExperimentChallenge
      key={scene.id}
      challenge={challenge}
      completed={completed}
      onComplete={() => rewards.visit(scene.id)}
    /> : null}
    {guided3d && !isPresenting ? <LessonNavigation index={index} total={total} onPrev={onPrev} onNext={onNext} /> : null}
    {isPresenting || guided3d || !classmates ? null : <NativeClassmates classmates={classmates} />}
    {isPresenting || !gameHud ? null : gameHud}
    {isPresenting ? null : <MagicClassRoundtable
      compact={guided3d}
      toolbarActions={<>{editorControl}{guided3d && classmates ? <NativeClassmates classmates={classmates} inline /> : null}</>}
      toolbar={<SceneToolbar
        index={index}
        total={total}
        hideNavigation={guided3d}
        sidebarCollapsed={sidebarCollapsed}
        onToggleSidebar={onToggleSidebar}
        onPrev={onPrev}
        onNext={onNext}
        narration={showTeacher ? null : narration}
        actionSession={actionSession}
        playbackNotice={playbackNotice}
        onToggleActionTimeline={onToggleActionTimeline}
        onOpenWhiteboard={onOpenWhiteboard}
      />}
      messages={messages}
      busy={discussing}
      error={discussionError}
      prompt={topic}
      onPromptChange={onTopicChange}
      onStart={onStartDiscussion}
      sceneTitle={title}
    />}
  </div>;
}

function ExperimentChallenge({ challenge, completed, onComplete }) {
  const [tried, setTried] = React.useState(false);
  return <details className="campus-experiment">
    <summary>{completed ? "查看验证结果" : "提交观察结论"}</summary>
    <p>{challenge.question}</p>
    {completed ? <p role="status">结论正确。{challenge.explanation}</p> : <>
      <div className="campus-experiment__choices" role="group" aria-label="结论选项">
        {challenge.options.map((option, index) => <button key={option} type="button" onClick={() => {
          if (index === challenge.correctIndex) onComplete();
          else setTried(true);
        }}>{option}</button>)}
      </div>
      {tried ? <p role="status">再观察一次。{challenge.hint}</p> : null}
    </>}
  </details>;
}

/**
 * 画布底栏。容器与可用控件逐字移植参考项目 `components/canvas/canvas-toolbar.tsx`
 * （在 `canvas-area.tsx` 里它是**文档流内**的一条，不是浮层）：
 *
 *   shrink-0 h-9 px-2 bg-white/80 backdrop-blur-xl border-t border-gray-200/40
 *
 * 左侧是侧栏开关 + 页码，中间是上一场景 / 下一场景。
 *
 * **它现在住在圆桌面板的顶部条里。** 参考项目的 `canvas-area.tsx` 在播放态传
 * `hideToolbar={mode === 'playback'}`，一开始看像是"播放时没有工具栏"；但圆桌源码里
 * 有一行注释写明了原因——"Toolbar strip — merged from CanvasArea"。工具栏是被
 * **并进圆桌**，不是被丢弃：播放态的底部是「工具栏条（36px）+ 三栏交互区（156px）」
 * 共 192px。所以这里由 `MagicClassRoundtable` 的 `toolbar` 属性接住它。
 *
 * 参考工具栏还有白板、元素拾取、演示、停止讨论等控件，它们依赖圆桌流式 /
 * 画布 store，本仓库没有对应运行时，因此不渲染（不占位、也不放点了没反应的
 * 死按钮）。
 *
 * **讲解音频在这里。** 它不再是"输入一段文字去合成"，而是"这一页的讲解"：
 * 有音频就直接播放，没有就给一个「生成讲解」入口，生成中显示进度，失败显示
 * 原因并可重试。参考项目的那个静音按钮依赖 TTS 播放计划，本仓库没有该运行时，
 * 所以这里用真实的 `<audio>` 元素而不是复刻一个假按钮。
 */
function SceneToolbar({ index, total, hideNavigation, sidebarCollapsed, onToggleSidebar, onPrev, onNext, narration, actionSession, playbackNotice, onToggleActionTimeline, onOpenWhiteboard }) {
  const empty = total === 0;
  return <div className={cn(
    "shrink-0 h-9 px-2 flex items-center gap-2 max-sm:px-1 max-sm:gap-1",
    "bg-white/80 dark:bg-gray-800/80 backdrop-blur-xl",
    "border-t border-gray-200/40 dark:border-gray-700/40",
  )}>
    <div className="flex items-center gap-1 shrink-0 pl-1">
      {onToggleSidebar ? <button
        type="button"
        onClick={onToggleSidebar}
        className={cn(
          ctrlBtn,
          sidebarCollapsed ? "text-gray-400 dark:text-gray-500" : "text-gray-600 dark:text-gray-300",
        )}
        aria-label="Toggle sidebar"
        aria-pressed={!sidebarCollapsed}
      >
        <LayoutList className="w-3.5 h-3.5" />
      </button> : null}
      {hideNavigation ? null : <span className="text-[11px] text-gray-400 dark:text-gray-500 tabular-nums select-none font-medium">
        {empty ? 0 : index + 1}
        <span className="opacity-35 mx-px">/</span>
        {total}
      </span>}
    </div>

    {onOpenWhiteboard ? <button
      type="button"
      onClick={onOpenWhiteboard}
      className={cn(ctrlBtn, "w-auto h-6 gap-1 px-1.5 max-sm:w-6 max-sm:px-0 whitespace-nowrap shrink-0 text-[10px] font-bold text-[#AD6845] dark:text-[#DAB27A]")}
      aria-label="打开课堂白板"
    >
      <PenLine className="w-3.5 h-3.5" /><span className="max-sm:hidden">白板</span>
    </button> : null}

    <NarrationControl narration={narration} />

    {onToggleActionTimeline ? <div className="flex items-center gap-1 min-w-0 shrink-0">
      <button
        type="button"
        onClick={onToggleActionTimeline}
        className={cn(ctrlBtn, "w-6 h-6 text-gray-500 dark:text-gray-400")}
        aria-label={actionSession?.status === "playing" ? "Pause scene actions" : "Play scene actions"}
        title={actionSession?.status === "playing" ? "暂停本页动作" : "播放本页动作"}
        data-testid="magicclass-action-playback-toggle"
      >
        {actionSession?.status === "playing" ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
      </button>
      {playbackNotice ? <output className="max-sm:sr-only text-[10px] text-gray-400 dark:text-gray-500 truncate max-w-40 sm:max-w-96" data-testid="magicclass-action-playback-status">
        {playbackNotice}
      </output> : null}
    </div> : null}

    {hideNavigation ? null : <div className="flex-1 flex items-center justify-center min-w-0">
      <button
        type="button"
        onClick={onPrev}
        disabled={!onPrev}
        className={cn(ctrlBtn, "w-6 h-6 text-gray-500 dark:text-gray-400 disabled:opacity-20 disabled:pointer-events-none")}
        aria-label="Previous scene"
        title="上一场景"
      >
        <ChevronLeft className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={onNext}
        disabled={!onNext}
        className={cn(ctrlBtn, "w-6 h-6 text-gray-500 dark:text-gray-400 disabled:opacity-20 disabled:pointer-events-none")}
        aria-label="Next scene"
        title="下一场景"
      >
        <ChevronRight className="w-3.5 h-3.5" />
      </button>
    </div>}
  </div>;
}

/**
 * 讲解音频控件。
 *
 * 五种状态各有各的界面，**没有一种会把失败伪装成"没有音频"**：
 * - `checking`：细的加载指示，不占位成按钮；
 * - `generating`：禁用按钮 + 说明，避免重复提交；
 * - `ready`：真实的 `<audio controls>`，由浏览器负责播放；
 * - `none`：说明"这一页没有可讲解的文字"，且不再给生成入口（点了也没用）；
 * - `error`：显示原因 + 可重试的「重新生成讲解」。
 *
 * 音频元素只在 `ready` 时挂载，因此换场景后旧音频会随组件消失，不可能串页。
 */
function NarrationControl({ narration, teacher = false }) {
  if (!narration) return null;
  const { state, error, notice, audioUrl, generate } = narration;
  if (state === "idle") return null;

  return <div className={cn("flex items-center gap-2 min-w-0 shrink-0", teacher && "classroom-world__teacher-controls")}>
    {state === "checking" ? <span className="text-[11px] text-gray-400 dark:text-gray-500 select-none">正在检查讲解…</span> : null}

    {narration.ready && audioUrl ? <audio
      className="h-7 w-[168px] shrink-0 sm:w-[240px]"
      controls
      preload="none"
      src={audioUrl}
      data-testid="narration-audio"
      aria-label={teacher ? "播放本页老师讲课" : "本页讲解音频"}
    /> : null}

    {state === "generating" ? <span className="flex items-center gap-1.5 text-[11px] text-gray-500 dark:text-gray-400 select-none" role="status">
      <span className="loading-orb" style={{ width: 12, height: 12 }} />
      正在生成讲解…
    </span> : null}

    {canGenerateNarration({ state }) ? <button
      type="button"
      onClick={() => void generate()}
      className={cn(ctrlBtn, "w-auto min-w-6 h-6 px-2 gap-1 whitespace-nowrap text-[11px] text-gray-600 dark:text-gray-300")}
      data-testid="narration-generate"
      title={state === "error" ? error || "重新生成这一页的讲解" : "为这一页生成讲解音频"}
    >
      <Icon name="PhSpeakerHigh" size={13} />
      {state === "error" ? "重新生成讲解" : teacher ? "生成语音讲解" : "生成讲解"}
    </button> : null}

    {state === "none" ? <span className="text-[11px] text-gray-400 dark:text-gray-500 select-none truncate" role="status">
      {notice || "这一页没有可讲解的文字"}
    </span> : null}

    {state === "error" && error ? <span className="text-[11px] text-amber-600 dark:text-amber-400 truncate" role="alert" title={error}>
      {error}
    </span> : null}

    {narration.ready && narration.truncated ? <span className="text-[11px] text-gray-400 dark:text-gray-500 select-none" role="status">
      原文较长，已截断
    </span> : null}
  </div>;
}

function Fallback({ title, type, text }) {
  return <div className="flex flex-col items-center gap-3 text-center max-w-md px-6">
    <Icon name="PhWarningCircle" size={26} />
    <small className="text-xs uppercase tracking-wide text-gray-400 dark:text-gray-500">
      {SCENE_TYPE_LABELS[type] || type}
    </small>
    <strong className="text-base font-medium text-gray-800 dark:text-gray-200">「{title}」当前无法播放</strong>
    <p className="text-sm text-gray-500 dark:text-gray-400">{text}</p>
  </div>;
}

/**
 * 轮询讨论任务直到终态。
 *
 * 三个刻意的约束：
 * - **有上限。** 服务端若一直回 `queued`，没有上限的轮询会把用户锁在"正在组织讨论…"
 *   上；到点返回最后一个状态，让调用方按 `status !== 'completed'` 如实报错。
 * - **可中止。** 传进来的 `isCurrent()` 在换场景/重复提交后为假时立刻停——否则旧任务
 *   会一直占用网络与计时器，直到撞上自己的上限。
 * - **不用递归 setTimeout。** 循环 + `await` 天然随函数结束而停止，不需要在卸载时
 *   逐个清理计时器。
 */
async function waitForDiscussionJob(courseId, jobId, isCurrent) {
  const deadline = Date.now() + 120000;
  let job = null;
  while (Date.now() < deadline) {
    job = await api.getMagicClassJob(courseId, jobId);
    if (!isCurrent()) return null;
    if (!job || !["queued", "running"].includes(job.status)) return job;
    await new Promise((resolve) => { window.setTimeout(resolve, 900); });
  }
  return job;
}

/**
 * 舞台文档 → `{ [sceneId]: scene }`。
 *
 * `GET .../stages/{id}` 返回 `{ document: { scenes: [...] } }`；拿不到就返回空表，
 * 调用方据此显示"读不到"而不是编造内容。非数组、缺 id 的条目一律跳过——半个
 * 索引比没有索引更危险，它会让某些场景看起来"存在但没有内容"。
 */
function indexScenesById(stageDocument) {
  const scenes = stageDocument?.document?.scenes;
  if (!Array.isArray(scenes)) return {};
  const index = {};
  for (const entry of scenes) {
    if (entry && typeof entry.id === "string" && entry.id) index[entry.id] = entry;
  }
  return index;
}

/**
 * 侧栏里的幻灯片缩略图。
 *
 * 复用播放画布而不是另写一个渲染器：两者共用同一份画布 JSON 和同一套元素渲染件，
 * 因此**缩略图与实际播放内容不可能不一致**。参考项目在这里用的是独立的
 * `SlideThumbnail`，本仓库没有该组件；画布盒由侧栏给出（aspect-video +
 * overflow-hidden），这里的 `h-full w-full` 让画布自行 contain 缩放并居中。
 *
 * 没有 `elements` 的历史画布不能只画空白色矩形：这里用 CampusMate 迷你讲义
 * 保留品牌与场景标题，让学生仍能辨认这一页。
 */
const SlideThumbnail = React.memo(function SlideThumbnail({ canvas, sceneId, title }) {
  const elements = canvas && Array.isArray(canvas.elements) ? canvas.elements : null;
  if (!elements || elements.length === 0) {
    // 没有真实画布的历史讲义也必须给出可辨认的缩略图：空白灰块会让侧栏看起来
    // 像没加载出来，和学生实际点击后看到的讲义对不上。
    return <div className="flex h-full w-full flex-col justify-between overflow-hidden bg-[#F2F1E8] px-2 py-1.5" data-thumbnail-scene={sceneId || undefined}>
      <span className="text-[7px] font-semibold tracking-[0.18em] text-[#AD6845]">CAMPUSMATE</span>
      <strong className="line-clamp-2 text-[11px] font-bold leading-[1.3] text-[#153B34]">{title || "课堂讲义"}</strong>
      <span className="h-[2px] w-5 rounded-full bg-[#DAB27A]" />
    </div>;
  }
  return <div className="h-full w-full">
    <MagicClassSlideSurface
      canvas={canvas}
      effectsEnabled={false}
      elementIdPrefix={`thumb-${sceneId || "scene"}-`}
    />
  </div>;
});
