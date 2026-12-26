import { Component, Suspense, lazy, useEffect, useRef, useState } from "react";
import { useApp } from "../app/AppContext.jsx";
import { advanceCampusClock, useCampusClock } from "../features/campus/campusClock.js";
import AcademyWalk from "./campus/AcademyWalk.jsx";
import { SandboxGuide } from "./campus/CampusGuide.jsx";


const CampusIslandScene = lazy(() => import("./campus/CampusIslandScene.jsx"));

function CampusSceneFallback({ failed = false }) {
  return <div className="campus-scene-fallback" role="status">
    {failed ? "3D 沙盘不可用，请返回校园" : "正在加载 3D 校园…"}
  </div>;
}

class CampusSceneBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <CampusSceneFallback failed /> : this.props.children;
  }
}

export default function SylvaHomeHero({ bulletin, exploring, showLabels, onNavigate }) {
  const { reduceMotion, session } = useApp();
  const [systemReduced, setSystemReduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const reducedMotion = reduceMotion || systemReduced;
  const { phaseId, playing } = useCampusClock();
  const heroRef = useRef(null);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setSystemReduced(media.matches);
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!playing) return undefined;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      if (!document.hidden) advanceCampusClock(Math.min(now - last, 500) / 1000);
      last = now;
    }, 100);
    return () => window.clearInterval(timer);
  }, [playing]);

  useEffect(() => {
    if (reducedMotion || exploring) return undefined;
    const hero = heroRef.current;
    let frame;
    function move(event) {
      if (frame || event.pointerType === "touch" || window.scrollY >= window.innerHeight) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        hero.style.setProperty("--campus-pointer-x", event.clientX / window.innerWidth - 0.5);
        hero.style.setProperty("--campus-pointer-y", event.clientY / window.innerHeight - 0.5);
      });
    }
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      cancelAnimationFrame(frame);
    };
  }, [reducedMotion, exploring]);

  return (
    <section ref={heroRef} className="sylva-home-hero sylva-scene-background"
      data-phase={phaseId} aria-label={exploring ? "3D 校园沙盘" : "校园探索"}>

      {exploring ? (
        <>
          <div className="shader-frame campus-scene-frame">
            <CampusSceneBoundary>
              <Suspense fallback={<CampusSceneFallback />}>
                <CampusIslandScene reducedMotion={reducedMotion} bulletin={bulletin} onNavigate={onNavigate} />
              </Suspense>
            </CampusSceneBoundary>
          </div>
          <SandboxGuide phase={phaseId} reducedMotion={reducedMotion} />
        </>
      ) : <>
        <AcademyWalk showLabels={showLabels} onNavigate={onNavigate} reducedMotion={reducedMotion}
          playerName={session?.name || session?.username} />
        <div className="campus-skylight sylva-cursor-reactive" />
      </>}
    </section>
  );
}
