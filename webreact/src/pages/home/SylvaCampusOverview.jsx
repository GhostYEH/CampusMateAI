import { useEffect, useRef, useState } from "react";
import { Cube, MapPin, EyeSlash, CompassRose } from "@phosphor-icons/react";
import { Icon } from "../../components/Icon.jsx";
import { useGuideReactions } from "../../components/campus/GuideReactions.jsx";
import { resolveAgendaEmptyState } from "../../data/agendaModel.js";
import { useCampusClock } from "../../features/campus/campusClock.js";
import { CAMPUS_BUILDINGS, findCampusBuilding } from "../../features/campus/campusModel.js";
import {
  hoverCampusBuilding,
  selectCampusBuilding,
  useCampusSelection,
} from "../../features/campus/campusSelection.js";
import CampusTimeControl from "./CampusTimeControl.jsx";
import { deadlineLabel, sectionLabel } from "./homeTime.js";

const SHORTCUTS = [
  { label: "在线课堂", path: "/classroom", icon: "PhChalkboardTeacher", color: "#377df8", motion: "Greet" },
  { label: "期末复习", path: "/agent/final-review", icon: "PhBookOpenText", color: "#17a781", motion: "Read" },
  { label: "AI 助手", path: "/counselor", icon: "PhSparkle", color: "#7957f1", motion: "Stargaze" },
  { label: "课程研究", path: "/agent/course-research", icon: "PhMagnifyingGlass", color: "#ee8739", motion: "Inspect" },
  { label: "通知事务", path: "/agent/notice-workflow", icon: "PhBell", color: "#ec657a", motion: "Ring" },
];

function BriefRow({ icon, label, count, detail, time, onClick, motion }) {
  const { react } = useGuideReactions();
  return (
    <button type="button" className="campus-brief-row" onClick={onClick}
      onPointerEnter={() => react(motion)} onFocus={() => react(motion)}>
      <span className="campus-brief-symbol"><Icon name={icon} size={23} weight="duotone" /></span>
      <span className="campus-brief-text">
        <strong>{label}{count != null && <b>{count}</b>}{time && <small>{time}</small>}</strong>
        <small title={detail}>{detail}</small>
      </span>
      <Icon name="PhCaretRight" size={16} weight="bold" />
    </button>
  );
}

function TodayBrief({ state, onNavigate }) {
  const { todayCourses, scheduleAvailable, scheduleLoading, todayAgenda, learningCommand } = state;
  const { primaryAction, secondaryAction, priority, nextExam } = learningCommand;
  const course = todayCourses[0];
  const schedule = course
    ? [course.course_name, course.location].filter(Boolean).join(" · ")
    : scheduleLoading ? "正在读取课表…" : scheduleAvailable ? "今天没有排课" : "课表暂不可用";
  const item = todayAgenda?.items.find((task) => task.id === learningCommand.priorityAgendaId)
    ?? todayAgenda?.items.find((task) => !task.done);
  const empty = resolveAgendaEmptyState(todayAgenda, { error: state.agendaEmpty });
  const task = item?.title || empty?.message || "今天的待办已完成";

  return (
    <div className="campus-brief">
      <BriefRow icon="PhBookOpenText" label="今日课程" motion="Read" count={scheduleAvailable ? todayCourses.length : null}
        detail={schedule} time={course && sectionLabel(course)} onClick={() => onNavigate("/profile/academic")} />
      <BriefRow icon="PhCheckSquare" label="今日待办" motion={todayAgenda?.summary.pending === 0 ? "Cheer" : "Ring"} count={todayAgenda?.summary.pending}
        detail={task} time={item?.deadline && deadlineLabel(item.deadline, state.now)} onClick={() => onNavigate("/tasks")} />
      {priority === "exam" && <p className="campus-brief-exam">{nextExam.course_name} · {nextExam.exam_date}</p>}
      <div className="sylva-overview-actions">
        <button type="button" className="sylva-overview-primary" onClick={() => onNavigate(primaryAction.path)}>
          {primaryAction.label}<Icon name={primaryAction.icon} size={17} weight="bold" />
        </button>
        <button type="button" className="sylva-overview-secondary" onClick={() => onNavigate(secondaryAction.path)}>
          <Icon name={secondaryAction.icon} size={17} weight="fill" />{secondaryAction.label}
        </button>
      </div>
    </div>
  );
}

function Shortcuts({ onNavigate }) {
  const { react } = useGuideReactions();
  return (
    <nav className="campus-shortcuts" aria-label="学习工具" onPointerLeave={() => react(null)} onBlur={() => react(null)}>
      {SHORTCUTS.map((entry) => (
        <button type="button" className="sylva-agent-entry" key={entry.path}
          onPointerEnter={() => react(entry.motion)} onFocus={() => react(entry.motion)}
          style={{ "--shortcut": entry.color }} onClick={() => onNavigate?.(entry.path)}>
          <span><Icon name={entry.icon} weight="duotone" size={25} /></span>
          {entry.label}
        </button>
      ))}
    </nav>
  );
}

function TourDock({ onNavigate }) {
  const { selectedId, hoveredId } = useCampusSelection();
  const selected = findCampusBuilding(selectedId);
  useEffect(() => () => {
    hoverCampusBuilding(null);
    selectCampusBuilding(null);
  }, []);

  return (
    <div className="campus-stage-center">
      {selected && (
        <div className="campus-focus-bar" aria-live="polite">
          <Icon name={selected.icon} size={22} weight="duotone" />
          <strong>{selected.name}</strong>
          <button type="button" className="campus-focus-bar__go"
            onClick={() => selected.route === "/home" ? resetView() : onNavigate(selected.route)}>
            {selected.action}<Icon name="PhArrowUpRight" size={15} weight="bold" />
          </button>
          <button type="button" onClick={() => selectCampusBuilding(null)} aria-label="关闭地点详情">
            <Icon name="PhX" size={16} />
          </button>
        </div>
      )}
      <nav className="campus-tour-dock" aria-label="校园设施导航">
        {CAMPUS_BUILDINGS.map((building) => (
          <button key={building.id} type="button" className="campus-dock-item"
            style={{ "--dock-tone": building.color }}
            aria-pressed={selectedId === building.id}
            data-hovered={hoveredId === building.id}
            onClick={() => selectCampusBuilding(building.id)}
            onPointerEnter={() => hoverCampusBuilding(building.id)}
            onPointerLeave={() => hoverCampusBuilding(null)}
            onFocus={() => hoverCampusBuilding(building.id)}
            onBlur={() => hoverCampusBuilding(null)}>
            <Icon name={building.icon} size={17} weight="bold" />
            {building.name}
          </button>
        ))}
      </nav>
    </div>
  );
}

function resetView() {
  selectCampusBuilding(null);
  window.dispatchEvent(new CustomEvent("campus:overview"));
}

export default function SylvaCampusOverview({ state, onNavigate, exploring, onExplore, showLabels, onShowLabels }) {
  const { phaseId } = useCampusClock();
  const { react } = useGuideReactions();
  const PinIcon = showLabels ? MapPin : EyeSlash;
  const [panel, setPanel] = useState(null);
  const controls = useRef(null);

  useEffect(() => {
    if (!panel) return undefined;
    const close = (event) => {
      if (event.key === "Escape" || !controls.current?.contains(event.target)) setPanel(null);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [panel]);

  return (
    <section className="sylva-campus-overview" data-campus-phase={phaseId} data-exploring={exploring}
      aria-label="CampusMate 今日校园" aria-busy={state.loading}>
      <div ref={controls} className="campus-controls">
        <div className="campus-hero-copy">
          <button type="button" className="campus-journal" aria-expanded={panel === "today"}
            onClick={() => {
              setPanel(panel === "today" ? null : "today");
              if (panel === "today") react(null);
              else if (state.todayAgenda?.summary.pending === 0) react("Cheer", "今天的待办都完成啦！");
              else react("Read", state.scheduleAvailable ? `今天有 ${state.todayCourses.length} 节课。` : null);
            }}>
            <span className="campus-portrait"><CompassRose weight="duotone" size={33} /></span>
            <span><strong className="campus-wordmark">河湾学苑 <Icon name="PhCaretRight" size={12} weight="bold" /></strong>
              <small>课程 {state.scheduleAvailable ? state.todayCourses.length : "–"} · 待办 {state.todayAgenda?.summary.pending ?? "–"}</small>
            </span>
          </button>
          {panel === "today" && <TodayBrief state={state} onNavigate={onNavigate} />}
        </div>
        {exploring ? <TourDock onNavigate={onNavigate} /> : <Shortcuts onNavigate={onNavigate} />}
        <div className="campus-view-switch">
          <button type="button" onClick={() => {
            setPanel(null);
            react(exploring ? "Greet" : "Inspect");
            onExplore(!exploring);
          }} aria-pressed={exploring}>
            {exploring ? <Icon name="PhArrowLeft" size={18} /> : <Cube size={18} weight="duotone" />}
            {exploring ? "返回校园" : "校园沙盘"}
          </button>
          {exploring ? (
            <button type="button" onClick={() => { resetView(); react("Stargaze"); }} title="校园总览" aria-label="校园总览">
              <Icon name="PhArrowCounterClockwise" size={18} weight="bold" />
            </button>
          ) : (
            <button type="button" onClick={() => { onShowLabels(!showLabels); react(showLabels ? "Nod" : "Inspect"); }}
              aria-label={showLabels ? "隐藏地标" : "显示地标"} title={showLabels ? "隐藏地标" : "显示地标"}>
              <PinIcon size={18} weight={showLabels ? "fill" : "regular"} />
            </button>
          )}
          <button type="button" aria-label="校园光线" title="校园光线" aria-expanded={panel === "time"}
            onClick={() => setPanel(panel === "time" ? null : "time")}>
            <Icon name="PhClock" size={19} weight="duotone" />
          </button>
          <div className="campus-clock-panel" hidden={panel !== "time"}><CampusTimeControl /></div>
        </div>
      </div>
      {exploring && <p className="campus-hint">拖动或用方向键移动 · 滚轮缩放</p>}
    </section>
  );
}
