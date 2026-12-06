import { useMemo } from "react";
import { Icon } from "../../components/Icon.jsx";
import HomeLearningPulse from "./HomeLearningPulse.jsx";
import SylvaPriorityCard from "./SylvaPriorityCard.jsx";
import SylvaScheduleCard from "./SylvaScheduleCard.jsx";
import CampusTimeControl, { CampusTimeBadge } from "./CampusTimeControl.jsx";
import { CAMPUS_BUILDINGS, findCampusBuilding } from "../../features/campus/campusModel.js";
import {
  hoverCampusBuilding,
  selectCampusBuilding,
  useCampusSelection,
} from "../../features/campus/campusSelection.js";

function formatFocusMinutes(seconds) {
  const total = Math.max(0, Math.round(Number(seconds || 0) / 60));
  if (total < 60) return `${total} 分钟`;
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return minutes ? `${hours} 小时 ${minutes} 分` : `${hours} 小时`;
}

/**
 * First-viewport CampusMate workbench over the campus island.
 *
 * The center column is intentionally transparent: it lets the 3D campus
 * breathe and hosts the floating facility dock + selected-building card.
 * Left: today's narrative and learning pulse. Right: priorities and the
 * compact schedule. All values come from the existing homepage state.
 */
export default function SylvaCampusOverview({ state, onNavigate, onOpenDue }) {
  const command = state.learningCommand;
  const { selectedId, hoveredId } = useCampusSelection();
  const selected = findCampusBuilding(selectedId);

  const sceneStats = useMemo(() => [
    { key: "course", label: "今日课程", value: `${state.todayCourses.length} 门`, icon: "PhBookOpen" },
    { key: "todo", label: "待办事项", value: `${state.overviewMetrics.pendingCount} 项`, icon: "PhCheckSquare" },
    { key: "focus", label: "专注时长", value: formatFocusMinutes(state.todayFocusSeconds), icon: "PhTimer" },
  ], [state.todayCourses, state.overviewMetrics.pendingCount, state.todayFocusSeconds]);

  const dateLabel = useMemo(
    () => new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "short" })
      .format(new Date(state.now))
      .replace("星期", "周")
      .replace(/(\d)(周)/, "$1 $2"),
    [state.now],
  );

  return (
    <section className="sylva-campus-overview" aria-label="CampusMate 今日学习工作台" aria-busy={state.loading}>
      <div className="sylva-overview-layout">
        <div className="campus-column campus-column--left">
          <div className="sylva-overview-copy campus-welcome sylva-cursor-reactive">
            <header className="campus-brand-row">
              <span className="campus-brand-mark"><Icon name="PhGraduationCap" size={21} weight="fill" /></span>
              <span className="campus-brand-copy"><strong>CampusMate</strong><small>你的校园学习空间</small></span>
              <CampusTimeBadge />
            </header>

            <span className="sylva-overview-eyebrow"><i />今日校园 · {dateLabel}</span>
            <h1 className="sylva-overview-title">{command?.headline || "给今天安排一段完整的学习时间"}</h1>
            <p className="sylva-overview-detail">{command?.detail || "当前没有紧迫的校园事项，选一个明确目标开始今天的学习。"}</p>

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
              <button type="button" className="sylva-agent-entry sylva-classroom-entry" onClick={() => onNavigate?.("/classroom")}>
                <Icon name="PhChalkboardTeacher" size={17} weight="bold" />在线课堂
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
                  <Icon name={entry.icon} size={15} weight="bold" />
                  {entry.label}
                </button>
              ))}
            </div>

            <div className="sylva-scene-stats" aria-label="今日学习指标">
              {sceneStats.map((stat) => (
                <span key={stat.key} className="sylva-scene-stat">
                  <span className="campus-stat-icon"><Icon name={stat.icon} size={15} /></span>
                  <small>{stat.label}</small><strong>{stat.value}</strong>
                </span>
              ))}
            </div>

            <small className="sylva-overview-trust">
              <Icon name="PhShieldCheck" size={14} />建议来自你已同步的校园数据，执行仍由你决定
            </small>
          </div>

          <div className="sylva-overview-pulse">
            <HomeLearningPulse items={command.pulse} onNavigate={onNavigate} />
          </div>
        </div>

        <div className="campus-stage-center">
          <div className="campus-stage-toolbar">
            <span className="campus-scene-hint"><Icon name="PhMapTrifold" size={15} />拖动旋转校园 · 点击建筑进入</span>
            <CampusTimeControl />
            {selected ? (
              <button type="button" className="campus-scene-reset" onClick={() => selectCampusBuilding(null)}>
                <Icon name="PhArrowCounterClockwise" size={14} />返回全景
              </button>
            ) : null}
          </div>

          {selected ? (
            <article className="campus-building-card" style={{ "--building-tone": selected.color }} aria-live="polite">
              <header className="campus-building-card__head">
                <span className="campus-building-card__icon"><Icon name={selected.icon} size={22} weight="bold" /></span>
                <div className="campus-building-card__title">
                  <small>{selected.eyebrow}</small>
                  <h2>{selected.name}</h2>
                </div>
                <button
                  type="button"
                  className="campus-building-card__close"
                  onClick={() => selectCampusBuilding(null)}
                  aria-label="关闭建筑详情"
                >
                  <Icon name="PhX" size={16} />
                </button>
              </header>
              <p>{selected.description}</p>
              <div className="campus-building-card__tags">
                {selected.tags.map((tag) => <span key={tag}>{tag}</span>)}
              </div>
              <button
                type="button"
                className="campus-building-card__go"
                onClick={() => onNavigate?.(selected.route)}
              >
                {selected.action}
                <Icon name="PhArrowUpRight" size={16} weight="bold" />
              </button>
            </article>
          ) : null}

          <nav className="campus-tour-dock" aria-label="校园设施导航">
            <span className="campus-dock-caption">探索校园</span>
            <div className="campus-dock-list">
              {CAMPUS_BUILDINGS.map((building) => (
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
                  <span className="campus-dock-icon"><Icon name={building.icon} size={15} weight="bold" /></span>
                  {building.name}
                </button>
              ))}
            </div>
          </nav>
        </div>

        <div className="campus-column campus-column--right">
          <SylvaPriorityCard state={state} onNavigate={onNavigate} onOpenDue={onOpenDue} />
          <SylvaScheduleCard state={state} onNavigate={onNavigate} />
        </div>
      </div>
    </section>
  );
}
