import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Box, Car, CircleDot, Compass, Crosshair, Gauge, Move3d, Pause, Play, RotateCcw, Route, Ruler, Search, Weight, Zap } from "lucide-react";
import { simulate } from "../../../../iot-lab/public/model-spec.mjs";
import "../../../../iot-lab/public/scene-tags.css";
import { tick } from "./experiment.mjs";

const angleIcon = { rack: Search, middle: Crosshair, road: Route, cart: Car, ruler: Ruler, arc: Compass,
  leads: Route, meter: Gauge, load: Zap, scale: Ruler, pivot: CircleDot, weight: Weight };

function meterText(spec, reading) {
  if (spec.id === "pendulum-period") {
    return "摆角 " + (reading.angle * 180 / Math.PI).toFixed(1) + "° · 已往返 " + Math.floor(reading.time / reading.result) + " 次";
  }
  if (spec.id === "sliding-friction") return reading.t.toFixed(2) + " s · 速度 " + reading.speed.toFixed(2) + " m/s";
  if (spec.id === "ohm-current") return "金色光点示意电流方向";
  return "左右力矩均为 20 N·cm";
}

// One canvas per lesson, shared across the opening question, cards and trials.
// The scene never owns grading, so context loss cannot discard a measurement.
export function ExperimentScene({ spec, trial, showResult, view, onView, onAdjust, onNumber, run }) {
  const host = useRef(null);
  const meter = useRef(null);
  const controls = useRef(null);
  const [scene, setScene] = useState(null);
  const [unavailable, setUnavailable] = useState(false);
  const [motion, setMotion] = useState(null);
  const [reduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const { value, reference, step } = trial;
  const binary = spec.id === "binary";
  const animates = !binary && spec.id !== "lever" && showResult;
  const draggable = spec.id === "lever" && !!onAdjust;
  const cycle = [value, reference, step, run, showResult].join("/");
  const mode = motion?.cycle === cycle ? motion.mode :
    !reduced ? "playing" : spec.id === "sliding-friction" ? "ended" : "paused";
  const playing = animates && (mode === "playing" || mode === "restart");
  const ended = animates && mode === "ended";

  useLayoutEffect(() => {
    controls.current = { onNumber, onAdjust, cycle };
  }, [onNumber, onAdjust, cycle]);

  useEffect(() => {
    let cancelled = false;
    let model;
    const node = host.current;
    function fail() {
      if (cancelled) return;
      model?.dispose();
      node.replaceChildren();
      setScene(null);
      setUnavailable(true);
    }
    import("../../../../iot-lab/public/model-scene.mjs").then(({ mountScene }) => {
      if (cancelled) return;
      model = mountScene(node, spec, {
        selectNumber: n => controls.current.onNumber?.(n),
        telemetry: reading => { if (meter.current && reading) meter.current.textContent = meterText(spec, reading); },
        finished: () => setMotion({ cycle: controls.current.cycle, mode: "ended" }),
        failed: fail,
      });
      setScene(model);
    }).catch(fail);
    return () => { cancelled = true; model?.dispose(); };
  }, [spec]);

  useEffect(() => {
    if (!scene) return;
    const steps = binary ? simulate(spec, value) : null;
    const baseline = !binary && showResult && reference !== value ? simulate(spec, reference) : null;
    scene.set({
      value, baseline, playing, ended, showResult: !binary && showResult,
      span: steps?.[step], complete: binary && showResult && step === steps.length - 1,
      adjustLength: draggable ? x => controls.current.onAdjust?.(tick(spec, x)) : null,
    }, !motion || motion.cycle !== cycle || motion.mode === "restart");
  }, [scene, spec, value, reference, step, binary, draggable, showResult, playing, ended, cycle, motion]);

  useEffect(() => { scene?.home(view.angle); }, [scene, view]);

  function togglePlay() {
    if (ended) {
      setMotion({ cycle, mode: "restart" });
      return;
    }
    setMotion({ cycle, mode: playing ? "paused" : "playing" });
  }
  return <div className="experiment-scene">
    <div className="experiment-caption">
      <strong><Box size={16} />{spec.title}</strong>
      {scene && <span><Move3d size={14} />{draggable && view.angle === "scale" ? "拖动红色挂钩" : "拖动旋转 · 滚轮或双指缩放"}</span>}
    </div>
    <div className="experiment-canvas" hidden={unavailable} ref={host} />
    {!scene && <p className="experiment-loading" role="status">{unavailable ?
      "三维视图暂不可用，仍可用下方控件完成实验和回放。" : "正在准备器材…"}</p>}
    {scene && <div className="experiment-views" role="group" aria-label="观察角度">
      <button type="button" aria-pressed={!view.angle} onClick={() => onView({})}><RotateCcw size={17} />全景</button>
      {Object.entries(scene.angles ?? {}).map(([key, angle]) => {
        const Icon = angleIcon[key] || Crosshair;
        return <button key={key} type="button" aria-pressed={view.angle === key} onClick={() => onView({ angle: key })}>
          <Icon size={17} />{angle.title}</button>;
      })}
    </div>}
    {scene && showResult && !binary && <div className="experiment-telemetry">
      <span ref={meter} aria-hidden="true" />
      {animates && <button type="button" onClick={togglePlay}>
        {playing ? <Pause size={13} /> : <Play size={13} />}{ended ? "重新播放" : playing ? "暂停" : "播放"}
      </button>}
    </div>}
  </div>;
}
