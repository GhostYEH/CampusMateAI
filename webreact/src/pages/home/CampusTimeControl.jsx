import { Icon } from "../../components/Icon.jsx";
import {
  CAMPUS_CLOCK_PHASE_BY_ID,
  campusClockTime,
  setCampusClockPlaying,
  setCampusClockProgress,
  toggleCampusClock,
  useCampusClock,
  useCampusClockProgress,
} from "../../features/campus/campusClock.js";

export function CampusTimeBadge() {
  const { phaseId } = useCampusClock();
  const phase = CAMPUS_CLOCK_PHASE_BY_ID[phaseId] || CAMPUS_CLOCK_PHASE_BY_ID.day;
  return (
    <span className="campus-live-pill">
      <i />
      {phase.label} · 校园在线
    </span>
  );
}

export default function CampusTimeControl() {
  const { phaseId, playing } = useCampusClock();
  const { progress } = useCampusClockProgress();
  const phase = CAMPUS_CLOCK_PHASE_BY_ID[phaseId] || CAMPUS_CLOCK_PHASE_BY_ID.day;

  return (
    <div className="campus-time-control" data-phase={phaseId}>
      <button
        type="button"
        className="campus-time-play"
        onClick={toggleCampusClock}
        aria-label={playing ? "暂停时间循环" : "继续时间循环"}
        title={playing ? "暂停时间循环" : "继续时间循环"}
      >
        <Icon name={playing ? "PhPause" : "PhPlay"} size={12} weight="fill" />
      </button>

      <span className="campus-time-now">
        <Icon name={phase.icon} size={13} weight="bold" />
        <b>{phase.label}</b>
      </span>

      <input
        className="campus-time-range"
        type="range"
        min="0"
        max="1000"
        step="1"
        value={Math.round(progress * 1000)}
        onChange={(event) => setCampusClockProgress(Number(event.target.value) / 1000, { pause: true })}
        onPointerDown={() => setCampusClockPlaying(false)}
        aria-label="调整校园时间"
        aria-valuetext={`${phase.label} ${campusClockTime(progress)}`}
      />

      <span className="campus-time-hours">{campusClockTime(progress)}</span>
    </div>
  );
}
