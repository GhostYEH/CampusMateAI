import { useMemo } from "react";
import { Icon } from "../../components/Icon.jsx";
import CampusTimeControl from "./CampusTimeControl.jsx";
import { useCampusClock } from "../../features/campus/campusClock.js";
import { CAMPUS_DOCK_BUILDINGS, findCampusBuilding } from "../../features/campus/campusModel.js";
import {
  hoverCampusBuilding,
  selectCampusBuilding,
  useCampusSelection,
} from "../../features/campus/campusSelection.js";

/**
 * Immersive first viewport for CampusMate.
 *
 * The campus island is the page, not a panel between sidebars. Only a
 * transparent editorial column, the time rail and the facility dock float
 * above it; schedule and priorities live on the roadside boards inside the
 * 3D scene (see components/campus/CampusBoards.jsx).
 */
export default function SylvaCampusOverview({ state, onNavigate }) {
  const command = state.learningCommand;
  const { phaseId } = useCampusClock();
  const { selectedId, hoveredId } = useCampusSelection();
  const selected = findCampusBuilding(selectedId);

  const dateLabel = useMemo(
    () => new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "short" })
      .format(new Date(state.now))
      .replace("星期", "周")
      .replace(/(\d)(周)/, "$1 $2"),
    [state.now],
  );

  return (
    <section className="sylva-campus-overview" data-campus-phase={phaseId} aria-label="CampusMate 今日校园" aria-busy={state.loading}>
      <div className="campus-hero-copy campus-hero-copy--compact sylva-cursor-reactive">
        <header className="campus-brand-row">
          <span className="campus-brand-mark"><Icon name="PhGraduationCap" size={18} weight="fill" /></span>
          <span className="campus-brand-copy"><strong>CampusMate</strong><small>你的校园学习空间</small></span>
        </header>

        <span className="sylva-overview-eyebrow"><i />今日校园 · {dateLabel}</span>
        <h1 className="sylva-overview-title">{command?.headline || "给今天安排一段完整的学习时间"}</h1>

        <div className="sylva-overview-actions">
          <button
            type="button"
            className="sylva-overview-primary campus-cta"
            onClick={() => onNavigate?.(command?.primaryAction?.path)}
          >
            {command?.primaryAction?.label || "开始专注"}
            <Icon name={command?.primaryAction?.icon || "PhPlay"} size={17} weight="bold" />
          </button>
          <button
            type="button"
            className="sylva-overview-secondary campus-cta-ghost"
            onClick={() => onNavigate?.(command?.secondaryAction?.path)}
          >
            <Icon name={command?.secondaryAction?.icon || "PhSparkle"} size={16} />
            {command?.secondaryAction?.label || "整理本周计划"}
          </button>
        </div>

        <div className="campus-quick-links">
          <button type="button" className="sylva-agent-entry sylva-classroom-entry" onClick={() => onNavigate?.("/classroom")}>
            <Icon name="PhChalkboardTeacher" size={16} weight="bold" />在线课堂
          </button>
          {[
            { label: "期末复习", path: "/agent/final-review", icon: "PhBookOpen" },
            { label: "课程研究", path: "/agent/course-research", icon: "PhMagnifyingGlass" },
            { label: "通知事务", path: "/agent/notice-workflow", icon: "PhBell" },
          ].map((entry) => (
            <button
              type="button"
              key={entry.path}
              className="sylva-agent-entry"
              onClick={() => onNavigate?.(entry.path)}
            >
              <Icon name={entry.icon} size={14} weight="bold" />
              {entry.label}
            </button>
          ))}
        </div>
      </div>

      <div className="campus-stage-center">
        {selected ? (
          <div className="campus-focus-bar" style={{ "--building-tone": selected.color }} aria-live="polite">
            <span className="campus-focus-bar__icon"><Icon name={selected.icon} size={19} weight="bold" /></span>
            <span className="campus-focus-bar__copy">
              <small>{selected.eyebrow}</small>
              <strong>{selected.name}</strong>
            </span>
            <button
              type="button"
              className="campus-focus-bar__go"
              onClick={() => onNavigate?.(selected.route)}
            >
              {selected.action}
              <Icon name="PhArrowUpRight" size={15} weight="bold" />
            </button>
            <button
              type="button"
              className="campus-focus-bar__close"
              onClick={() => selectCampusBuilding(null)}
              aria-label="返回校园全景"
            >
              <Icon name="PhX" size={15} />
            </button>
          </div>
        ) : null}

        <div className="campus-stage-toolbar">
          <span className="campus-scene-hint"><Icon name="PhMapTrifold" size={14} />拖动 / WASD 平移 · 滚轮缩放 · 点击建筑或告示栏</span>
          <CampusTimeControl />
          <button
            type="button"
            className="campus-scene-reset"
            onClick={() => {
              selectCampusBuilding(null);
              window.dispatchEvent(new CustomEvent("campus:overview"));
            }}
          >
            <Icon name="PhArrowCounterClockwise" size={13} />校园总览
          </button>
        </div>

        <nav className="campus-tour-dock" aria-label="校园设施导航">
          <span className="campus-dock-caption">探索校园</span>
          <div className="campus-dock-list">
            {CAMPUS_DOCK_BUILDINGS.map((building) => (
              <button
                key={building.id}
                type="button"
                className={`campus-dock-item${selectedId === building.id ? " is-selected" : ""}${hoveredId === building.id ? " is-hovered" : ""}`}
                style={{ "--dock-tone": building.color }}
                aria-pressed={selectedId === building.id}
                onClick={() => selectCampusBuilding(building.id)}
                onPointerEnter={() => hoverCampusBuilding(building.id)}
                onPointerLeave={() => hoverCampusBuilding(null)}
                onFocus={() => hoverCampusBuilding(building.id)}
                onBlur={() => hoverCampusBuilding(null)}
              >
                <span className="campus-dock-icon"><Icon name={building.icon} size={14} weight="bold" /></span>
                {building.name}
              </button>
            ))}
          </div>
        </nav>
      </div>
    </section>
  );
}
