import { MoonStars, Sun, SunDim, SunHorizon } from "@phosphor-icons/react";
import { Icon } from "../../components/Icon.jsx";
import {
  CAMPUS_CLOCK_PHASES,
  campusClockTime,
  selectCampusPhase,
  setCampusClockPlaying,
  setCampusClockProgress,
  toggleCampusClock,
  useCampusClock,
  useCampusClockProgress,
} from "../../features/campus/campusClock.js";

const PHASE_ICONS = { dawn: SunHorizon, day: Sun, dusk: SunDim, night: MoonStars };

export default function CampusTimeControl() {
  const { phaseId, playing } = useCampusClock();
  const { progress } = useCampusClockProgress();
  const playLabel = playing ? "暂停时间循环" : "播放时间循环";

  return (
    <div className="campus-time-control" role="group" aria-label="校园光线" data-phase={phaseId}>
      {CAMPUS_CLOCK_PHASES.map(({ id, label }) => {
        const PhaseIcon = PHASE_ICONS[id];
        return (
          <button key={id} type="button" title={label} aria-label={label} data-light={id}
            aria-pressed={id === phaseId} onClick={() => selectCampusPhase(id)}>
            <PhaseIcon size={20} weight={id === phaseId ? "fill" : "bold"} />
            {id === phaseId && <span>{label}</span>}
          </button>
        );
      })}
      <button type="button" className="campus-time-play" onClick={toggleCampusClock}
        aria-label={playLabel} title={playLabel}>
        <Icon name={playing ? "PhPause" : "PhPlay"} size={14} weight="fill" />
      </button>
      <div className="campus-time-scrubber">
        <input type="range" min="0" max="999" step="1" value={Math.round(progress * 1000)}
          onChange={(event) => setCampusClockProgress(Number(event.target.value) / 1000, { pause: true })}
          onPointerDown={() => setCampusClockPlaying(false)}
          aria-label="调整校园时间" aria-valuetext={campusClockTime(progress)} />
        <span>{campusClockTime(progress)}</span>
      </div>
    </div>
  );
}
