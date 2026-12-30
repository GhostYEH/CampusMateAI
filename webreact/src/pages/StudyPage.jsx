import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import * as api from "../data/api.js";
import { itemsOf, logApiError, userErrorMessage } from "../data/contracts.js";
import { isSameLocalDate } from "../utils/date.js";
import { Button, Modal, PageFrame } from "../components/Primitives.jsx";
import { useWhiteNoise } from "../features/study/whiteNoise.js";
import { advancePomodoro, createPomodoroState, isPomodoroState, pausePomodoro, remainingAt, resetPomodoro, skipPomodoro, startPomodoro } from "../features/study/pomodoro.js";
import { useAmbientSound } from "../features/study/ambientSound.js";
import { readStudyScene, saveStudyScene } from "../features/study/scenes.js";
import SummerFocusRoom from "../components/study/SummerFocusRoom.jsx";
import StudyRoomPanel from "../components/study/StudyRoomPanel.jsx";
import SummerNavDock from "../components/study/SummerNavDock.jsx";
import { useApp } from "../app/AppContext.jsx";
import { selectAgendaForSidebar } from "../data/agendaModel.js";
import { saveBreakdownTasks } from "../data/saveBreakdownTasks.js";
import FocusDesk from "../features/desk/FocusDesk.jsx";
import { useFocusDraft } from "../features/desk/focusTransfer.js";

const list = itemsOf;
const POMODORO_STORAGE_KEY = "campus-study-pomodoro";

function readPomodoroState() {
  try {
    const value = JSON.parse(window.localStorage.getItem(POMODORO_STORAGE_KEY) || "null");
    return isPomodoroState(value) ? value : createPomodoroState();
  } catch {
    return createPomodoroState();
  }
}

export default function StudyPage() {
  const navigate = useNavigate();
  const { refreshAgenda, agendaError, session } = useApp();
  const draft = useFocusDraft(session);
  const [active, setActive] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [taskStats, setTaskStats] = useState({ total: 0, completed: 0 });
  const [dailyGoal, setDailyGoal] = useState({ target_minutes: 60 });
  const [relatedTaskId, setRelatedTaskId] = useState(draft?.relatedTaskId || null);
  const [goal, setGoal] = useState(draft?.goal || "");
  const [savingSession, setSavingSession] = useState(false);
  const savingRef = useRef(false);
  const [mode, setMode] = useState("deep");
  const [preset, setPreset] = useState(25);
  const [customMinutes, setCustomMinutes] = useState(45);
  const [seconds, setSeconds] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [breakdownGoal, setBreakdownGoal] = useState("");
  const [breakdown, setBreakdown] = useState(null);
  const [breakdownSteps, setBreakdownSteps] = useState([]);
  const [breaking, setBreaking] = useState(false);
  const [breakdownSaving, setBreakdownSaving] = useState(false);
  const [review, setReview] = useState(null);
  const [selfReport, setSelfReport] = useState("");
  const [blockNotifications, setBlockNotifications] = useState(true);
  const [roomOpen, setRoomOpen] = useState(false);
  const [pomodoro, setPomodoro] = useState(readPomodoroState);
  const pomodoroRef = useRef(pomodoro); pomodoroRef.current = pomodoro;
  const activeRef = useRef(active); activeRef.current = active;
  const sessionLoadEpoch = useRef(0);
  const sessionMutationEpoch = useRef(0);
  const historyEpoch = useRef(0);
  const taskRefreshEpoch = useRef(0);
  const goalEpoch = useRef(0);
  const mounted = useRef(false);
  const whiteNoise = useWhiteNoise();
  const [sceneState, setSceneState] = useState(() => readStudyScene());
  const ambient = useAmbientSound(sceneState);
  function selectScene(nextScene) {
    const saved = saveStudyScene(nextScene);
    setSceneState(saved);
  }
  const commitPomodoro = (next) => { pomodoroRef.current = next; setPomodoro(next); setSeconds(remainingAt(next, Date.now())); try { window.localStorage.setItem(POMODORO_STORAGE_KEY, JSON.stringify(next)); } catch { /* The active timer continues when local storage is unavailable. */ } };

  function syncPomodoroWithSession(current, sessionVersion = sessionMutationEpoch.current) {
    if (current) {
      const plannedMinutes = Math.max(5, Math.round(Number(current.planned_duration_seconds || 0) / 60) || selectedMinutes);
      const started = new Date(current.started_at).getTime();
      const pausedAt = current.status === "paused" && current.paused_at ? new Date(current.paused_at).getTime() : Date.now();
      const elapsed = Math.max(0, Math.floor((pausedAt - started) / 1000) - Number(current.pause_seconds || 0));
      const remaining = Math.max(0, plannedMinutes * 60 - elapsed);
      const next = remaining > 0
        ? { ...createPomodoroState({ focusMinutes: plannedMinutes, breakMinutes: 5 }), remaining, isRunning: current.status !== "paused", expiresAt: current.status !== "paused" ? Date.now() + remaining * 1000 : null }
        : { ...createPomodoroState({ focusMinutes: plannedMinutes, breakMinutes: 5 }), mode: "break", completed: 1, remaining: 5 * 60 };
      commitPomodoro(next);
      if (remaining <= 0) {
        setActive(null);
        void api.finishStudySession(current.id, { self_report: null }).then(() => {
          if (!mounted.current) return;
          return refreshSessionHistory();
        }).catch((err) => {
          if (!mounted.current || sessionVersion !== sessionMutationEpoch.current) return;
          logApiError("study-finish", err);
          setError(userErrorMessage(err, "专注已完成，但记录同步失败"));
        });
        if (mounted.current && sessionVersion === sessionMutationEpoch.current) setNotice("专注完成，进入短暂休息");
      }
      return;
    }
    if (pomodoroRef.current.mode === "focus" && pomodoroRef.current.isRunning) commitPomodoro(resetPomodoro(pomodoroRef.current));
  }

  function refreshTasks({ initial = false } = {}) {
    // 今日待办的唯一来源是 /agenda/today。此前这里直接拉 /tasks 的全部未完成项，
    // 于是把历史遗留的所有未完成个人待办都算成了"今天"（出现过"77 件待完成"）。
    // 这里只刷新共享数据，列表与总数/完成数都取同一份 summary。
    const mine = ++taskRefreshEpoch.current;
    return refreshAgenda({ force: !initial }).then((agenda) => {
      if (!mounted.current || mine !== taskRefreshEpoch.current) return null;
      const sidebar = selectAgendaForSidebar(agenda);
      setTasks(sidebar.items);
      setTaskStats({
        total: sidebar.summary.total,
        completed: sidebar.summary.completed,
        pending: sidebar.summary.pending,
      });
      return sidebar;
    });
  }

  async function refreshSessionHistory() {
    const mine = ++historyEpoch.current;
    try {
      const value = await api.getStudySessions();
      if (mounted.current && mine === historyEpoch.current) setSessions(list(value));
    } catch (err) {
      if (mounted.current && mine === historyEpoch.current) logApiError("study-history", err);
    }
  }

  async function load({ initial = false } = {}) {
    const mine = ++sessionLoadEpoch.current;
    const mutationVersion = sessionMutationEpoch.current;
    const goalVersion = goalEpoch.current;
    const historyVersion = ++historyEpoch.current;
    const isCurrent = () => mounted.current
      && mine === sessionLoadEpoch.current
      && mutationVersion === sessionMutationEpoch.current;
    setLoading(true); setError("");
    try {
      const [current, history, storeGoal] = await Promise.all([
        api.getActiveStudySession().catch(() => null),
        api.getStudySessions(),
        api.getDailyStudyGoal().catch(() => ({ target_minutes: 60 })),
      ]);
      if (!isCurrent()) return;
      setActive(current);
      if (initial && current && draft) setNotice("已有专注进行中。带入的目标已留给下一轮。");
      if (historyVersion === historyEpoch.current) setSessions(list(history));
      if (goalVersion === goalEpoch.current) setDailyGoal(storeGoal?.target_minutes ? storeGoal : { target_minutes: 60 });
      syncPomodoroWithSession(current, mutationVersion);
      await refreshTasks({ initial });
    } catch (err) {
      if (isCurrent()) {
        logApiError("study-load", err);
        setError(userErrorMessage(err, "学习数据加载失败"));
      }
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }
  function beginSessionMutation() {
    sessionLoadEpoch.current += 1;
    sessionMutationEpoch.current += 1;
    setLoading(false);
    return sessionMutationEpoch.current;
  }
  function isCurrentSessionMutation(mine) {
    return mounted.current && mine === sessionMutationEpoch.current;
  }
  // The timer, page buttons and knob share one mutation at a time.
  async function runSession(change) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSavingSession(true);
    setError("");
    try {
      await change();
    } finally {
      savingRef.current = false;
      if (mounted.current) setSavingSession(false);
    }
  }
  // Mount owns initialization and the timer; both read the latest actions so
  // changing the chosen duration or context callbacks cannot restart either.
  const lifecycleActions = useRef(null);
  lifecycleActions.current = { load, completePomodoroRound, commitPomodoro };
  useEffect(() => {
    mounted.current = true;
    void lifecycleActions.current.load({ initial: true });
    return () => {
      mounted.current = false;
      sessionLoadEpoch.current += 1;
      sessionMutationEpoch.current += 1;
      historyEpoch.current += 1;
      taskRefreshEpoch.current += 1;
      goalEpoch.current += 1;
    };
  }, []);
  useEffect(() => {
    const tick = () => {
      if (savingRef.current) return;
      const current = pomodoroRef.current;
      const next = advancePomodoro(current, Date.now());
      if (current.mode === "focus" && next.mode === "break" && next.completed > current.completed) void lifecycleActions.current.completePomodoroRound();
      if (next !== current) lifecycleActions.current.commitPomodoro(next);
      else setSeconds(remainingAt(current, Date.now()));
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, []);
  const completed = useMemo(() => sessions.filter((item) => item.status === "completed"), [sessions]);
  const todayMinutes = useMemo(() => completed.filter((item) => isSameLocalDate(item.started_at)).reduce((total, item) => total + Math.round(Number(item.duration_seconds || 0) / 60), 0), [completed]);
  const selectedMinutes = preset === "custom" ? Math.max(5, Math.min(180, Number(customMinutes) || 45)) : preset;
  useEffect(() => {
    const restoredMinutes = pomodoroRef.current.focusMinutes;
    if (restoredMinutes !== 25) {
      setPreset([25, 45, 60].includes(restoredMinutes) ? restoredMinutes : "custom");
      setCustomMinutes(restoredMinutes);
    }
  }, []);
  function selectPreset(value) {
    setPreset(value);
    if (value === "custom") return;
    const current = pomodoroRef.current;
    if (!current.isRunning && current.mode === "focus") commitPomodoro({ ...current, focusMinutes: value, remaining: value * 60, expiresAt: null });
  }
  function selectCustomMinutes(value) {
    setCustomMinutes(value);
    const minutes = Math.max(5, Math.min(180, Number(value) || 45));
    const current = pomodoroRef.current;
    if (!current.isRunning && current.mode === "focus") commitPomodoro({ ...current, focusMinutes: minutes, remaining: minutes * 60, expiresAt: null });
  }
  async function start(goalOverride = goal) {
    const current = pomodoroRef.current;
    if (current.mode !== "break" && activeRef.current) return;
    const mine = beginSessionMutation();
    if (current.mode === "break") { commitPomodoro(startPomodoro(current, Date.now())); return; }
    try {
      const result = await api.startStudySession({ goal: goalOverride.trim() || "完成一段专注学习", mode, minutes: selectedMinutes, relatedTaskId });
      if (!isCurrentSessionMutation(mine)) return;
      setActive(result);
      setRelatedTaskId(null);
      setGoal(goalOverride.trim());
      commitPomodoro(startPomodoro({ ...createPomodoroState({ focusMinutes: selectedMinutes, breakMinutes: 5 }), remaining: selectedMinutes * 60 }, Date.now()));
      setNotice(`已开始 ${selectedMinutes} 分钟专注`);
    } catch (err) {
      if (!isCurrentSessionMutation(mine)) return;
      logApiError("study-start", err);
      setError(userErrorMessage(err, "无法开始学习会话"));
    }
  }
  async function togglePause() {
    const mine = beginSessionMutation();
    const current = pomodoroRef.current;
    try {
      if (current.isRunning) {
        const session = activeRef.current ? await api.pauseStudySession(activeRef.current.id, "主动休息") : null;
        if (!isCurrentSessionMutation(mine)) return;
        if (session) setActive(session);
        commitPomodoro(pausePomodoro(current, Date.now()));
      } else {
        const session = activeRef.current ? await api.resumeStudySession(activeRef.current.id) : null;
        if (!isCurrentSessionMutation(mine)) return;
        if (session) setActive(session);
        commitPomodoro(startPomodoro(current, Date.now()));
      }
    } catch (err) {
      if (!isCurrentSessionMutation(mine)) return;
      logApiError("study-pause", err);
      setError(userErrorMessage(err, "学习状态更新失败"));
    }
  }
  function requestFinish() {
    if (!activeRef.current || savingRef.current) return;
    setSelfReport("");
    setReview({ session: activeRef.current });
  }
  async function confirmFinish() {
    const session = review?.session;
    setReview(null);
    if (!session || session.id !== activeRef.current?.id) return;
    const mine = beginSessionMutation();
    try {
      await api.finishStudySession(session.id, { self_report: selfReport.trim() || null });
    } catch (err) {
      if (!isCurrentSessionMutation(mine)) return;
      logApiError("study-finish", err);
      setError(userErrorMessage(err, "结束会话失败"));
      return;
    }
    if (!isCurrentSessionMutation(mine)) return;
    setActive((current) => (current?.id === session.id ? null : current));
    setSelfReport("");
    commitPomodoro(resetPomodoro(pomodoroRef.current));
    setNotice("本次专注已记录");
    void refreshSessionHistory();
  }
  async function completePomodoroRound() {
    const session = activeRef.current;
    setReview(null);
    const mine = beginSessionMutation();
    if (session) {
      activeRef.current = null;
      setActive(null);
    }
    if (session) {
      try { await api.finishStudySession(session.id, { self_report: null }); } catch (err) {
        if (mounted.current && mine === sessionMutationEpoch.current && !activeRef.current) {
          logApiError("study-round", err); setError(userErrorMessage(err, "专注完成，但记录保存失败"));
        }
      }
      void refreshSessionHistory();
    }
    if (!mounted.current || mine !== sessionMutationEpoch.current) return;
    setNotice("专注完成，进入短暂休息");
  }
  async function resetTimer() {
    const mine = beginSessionMutation();
    if (activeRef.current) {
      try { await api.finishStudySession(activeRef.current.id, { self_report: selfReport.trim() || null }); } catch (err) {
        if (!isCurrentSessionMutation(mine)) return;
        logApiError("study-reset", err); setError(userErrorMessage(err, "计时已重置，但记录保存失败"));
      }
      if (!isCurrentSessionMutation(mine)) return;
      setActive(null);
    }
    if (!isCurrentSessionMutation(mine)) return;
    commitPomodoro(resetPomodoro(pomodoroRef.current));
    setSelfReport("");
    setNotice("计时已重置");
  }
  async function skipTimer() {
    const mine = beginSessionMutation();
    const currentMode = pomodoroRef.current.mode;
    if (activeRef.current) {
      try { await api.finishStudySession(activeRef.current.id, { self_report: selfReport.trim() || null }); } catch (err) {
        if (!isCurrentSessionMutation(mine)) return;
        logApiError("study-skip", err); setError(userErrorMessage(err, "阶段已跳过，但记录保存失败"));
      }
      if (!isCurrentSessionMutation(mine)) return;
      setActive(null);
    }
    if (!isCurrentSessionMutation(mine)) return;
    commitPomodoro(skipPomodoro(pomodoroRef.current));
    setSelfReport("");
    setNotice(currentMode === "break" ? "已跳过休息，准备下一轮专注" : "已跳过当前专注阶段");
  }
  async function saveDailyGoal(value) {
    const target = Math.max(15, Math.min(480, Number(value) || dailyGoal.target_minutes || 60));
    const mine = ++goalEpoch.current;
    try {
      const next = await api.updateDailyStudyGoal(target);
      if (!mounted.current || mine !== goalEpoch.current) return;
      setDailyGoal(next);
      setNotice(`今日目标已调整为 ${target} 分钟`);
    } catch (err) {
      if (!mounted.current || mine !== goalEpoch.current) return;
      logApiError("study-goal", err);
      setError(userErrorMessage(err, "今日目标保存失败"));
    }
  }
  async function addTaskFromRoom(title) {
    try {
      await api.createTask({ title, source_name: "学习陪伴" });
      await refreshTasks();
      setNotice("已加入今日待办");
    } catch (err) {
      logApiError("study-add-task", err);
      setError(userErrorMessage(err, "待办添加失败"));
    }
  }

  function openPlanning(goalOverride = goal) {
    setBreakdownGoal(goalOverride.trim() || activeRef.current?.goal || "");
    setBreakdownOpen(true);
  }

  async function onBreakdown() {
    const target = breakdownGoal.trim();
    if (!target || breaking || breakdownSaving) return;
    setBreaking(true); setError("");
    try {
      const result = await api.breakdownStudyTask({ goal: target });
      setBreakdown(result);
      setBreakdownSteps((result.steps || []).map((step, index) => ({
        _key: `${index}-${step.step_number || index + 1}`,
        title: step.title || "",
        description: step.description || "",
        estimated_minutes: Number(step.estimated_minutes) || 30,
      })));
    } catch (err) {
      logApiError("study-breakdown", err);
      setError(userErrorMessage(err, "目标拆解失败，请重试"));
    } finally {
      setBreaking(false);
    }
  }

  function updateBreakdownStep(index, patch) {
    if (breaking || breakdownSaving) return;
    setBreakdownSteps((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  }

  function removeBreakdownStep(index) {
    if (breaking || breakdownSaving) return;
    setBreakdownSteps((current) => current.filter((_, itemIndex) => itemIndex !== index));
  }

  async function saveBreakdownSteps() {
    const valid = breakdownSteps.filter((step) => step.title.trim());
    if (!valid.length || breakdownSaving || breaking) return;
    setBreakdownSaving(true); setError("");
    try {
      const { savedCount, failedSteps } = await saveBreakdownTasks(
        valid, breakdown?.goal || breakdownGoal.trim(), api.createTask,
      );
      // Remove committed drafts before refreshing the agenda: a refresh failure
      // must never turn a successful create into another create on retry.
      setBreakdownSteps(failedSteps);
      if (!failedSteps.length) {
        setBreakdownOpen(false);
        setBreakdown(null);
      } else {
        setError(`${failedSteps.length} 个步骤保存失败，请重试；已保存的步骤不会重复添加。`);
      }
      setNotice(`已将 ${savedCount} 个步骤加入今日待办`);
      try {
        await refreshTasks();
      } catch (err) {
        logApiError("study-breakdown-refresh", err);
        setError(`待办列表刷新失败，${savedCount} 个步骤已保存。${failedSteps.length ? "剩余步骤可重试；" : ""}请刷新列表。`);
      }
    } catch (err) {
      logApiError("study-breakdown-save", err);
      setError(userErrorMessage(err, "步骤保存失败，请重试"));
    } finally {
      setBreakdownSaving(false);
    }
  }
  async function toggleTaskFromRoom(task) {
    // 学习通作业/考试由学习通决定状态，这里不给勾选入口（后端也会拒绝）。
    if (task.readOnly || !task.completable) {
      if (task.route) navigate(task.route);
      return;
    }
    try {
      await api.completeTask(task.sourceId, !task.done);
      await refreshTasks();
    } catch (err) {
      logApiError("study-toggle-task", err);
      setError(userErrorMessage(err, "待办状态更新失败"));
    }
  }
  function openTaskFromRoom(task) {
    if (task.route) navigate(task.route);
  }
  const beginFocus = (text) => runSession(() => start(text));
  const pauseOrResume = () => runSession(togglePause);
  const skip = () => runSession(skipTimer);
  return <PageFrame className="study-page" showHeading={false}>
    <SummerNavDock sceneAudio={ambient} />
    {notice && <div className="page-notice notice-info" role="status">{notice}</div>}{error && <div className="page-notice notice-error" role="alert">{error}<Button variant="quiet" onClick={load}>重试</Button></div>}
    <div className="study-room-entry-bar"><Button icon="PhUsersThree" onClick={() => setRoomOpen(true)}>和同学一起自习</Button><span className="study-room-entry-hint">多人自习室：互相看见谁在专注、共用番茄钟、发鼓励（不含音视频）</span></div>
    {loading ? <div className="state-card loading-state" aria-busy="true"><span className="loading-orb" /><p>正在加载内容…</p></div> : <SummerFocusRoom
      active={active}
      desk={immersive => <FocusDesk active={active} goal={goal} seconds={seconds} pomodoro={pomodoro} selectedMinutes={selectedMinutes}
        start={beginFocus} toggle={pauseOrResume} finish={requestFinish} select={selectPreset} skip={skip}
        initialOpen={draft ? true : undefined}
        disabled={Boolean(immersive || roomOpen || breakdownOpen || review || savingSession)} />}
      pomodoro={pomodoro}
      seconds={seconds}
      goal={goal}
      preset={preset}
      customMinutes={customMinutes}
      mode={mode}
      blockNotifications={blockNotifications}
      whiteNoise={whiteNoise}
      tasks={tasks}
      taskTotal={taskStats.total}
      taskCompleted={taskStats.completed}
      taskPending={taskStats.pending || 0}
      agendaNotice={agendaError || ""}
      dailyGoalMinutes={dailyGoal.target_minutes}
      todayFocusMinutes={todayMinutes}
      scene={sceneState}
      onSelectScene={selectScene}
      onSaveDailyGoal={saveDailyGoal}
      onGoalChange={value => { setGoal(value); setRelatedTaskId(null); }}
      onPresetChange={selectPreset}
      onCustomMinutesChange={selectCustomMinutes}
      onModeChange={setMode}
      onToggleNotifications={() => setBlockNotifications((value) => !value)}
      onStart={beginFocus}
      onTogglePause={pauseOrResume}
      onFinish={requestFinish}
      onReset={() => runSession(resetTimer)}
      onSkip={skip}
      onToggleTask={toggleTaskFromRoom}
      onOpenTask={openTaskFromRoom}
      onAddTask={addTaskFromRoom}
      onOpenPlans={() => navigate("/plans")}
      onOpenPlanning={openPlanning}
      breakdownOpen={breakdownOpen}
      breakdownGoal={breakdownGoal}
      breakdownMode={breakdown?.mode}
      breakdownWarnings={breakdown?.warnings || []}
      breakdownSteps={breakdownSteps}
      breaking={breaking}
      breakdownSaving={breakdownSaving}
      onBreakdownGoalChange={setBreakdownGoal}
      onBreakdown={onBreakdown}
      onUpdateBreakdownStep={updateBreakdownStep}
      onRemoveBreakdownStep={removeBreakdownStep}
      onSaveBreakdownSteps={saveBreakdownSteps}
      onClosePlanning={() => setBreakdownOpen(false)}
      onRefresh={load}
    />}
    {review && <Modal title="本次学习复盘" variant="study" onClose={() => setReview(null)} actions={<><Button variant="quiet" onClick={() => setReview(null)}>返回专注</Button><Button icon="PhCheckCircle" onClick={() => runSession(confirmFinish)}>结束并保存记录</Button></>}>
      <div className="study-review-dialog">
        <p>本次专注即将结束，写一句话记录这段时间的感受（可选）。</p>
        <textarea id="study-self-report" name="self_report" rows="3" autoFocus data-autofocus value={selfReport} onChange={(event) => setSelfReport(event.target.value)} placeholder="例如：完成了阅读，后半段注意力有些分散…" />
      </div>
    </Modal>}
    <StudyRoomPanel open={roomOpen} onClose={() => setRoomOpen(false)} />
  </PageFrame>;
}
