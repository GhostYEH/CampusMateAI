import { Component, Suspense, lazy, useEffect, useRef, useState } from "react";

const CampusIslandScene = lazy(() => import("./campus/CampusIslandScene.jsx"));

/**
 * CampusMate campus-island backdrop.
 *
 * The homepage used to show the Sylva forest ecosystem through an iframe.
 * It now renders an original low-poly campus diorama: a floating island with
 * a library, a teaching hall, a focus room, a campus square, a dorm and a
 * running track. The Three.js scene is code-split so the homepage shell stays
 * lightweight; only this route pays for the 3D engine.
 *
 * The layer is fixed and never scrolls. Interactive canvas areas pass clicks
 * through to the scene, while the foreground workbench stays on top.
 */

function CampusSceneFallback() {
  return (
    <div className="campus-scene-fallback" aria-hidden="true">
      <div className="campus-fallback-sun" />
      <div className="campus-fallback-island">
        <span className="campus-fallback-building campus-fallback-building--main" />
        <span className="campus-fallback-building campus-fallback-building--side" />
        <span className="campus-fallback-building campus-fallback-building--small" />
        <span className="campus-fallback-tree campus-fallback-tree--one" />
        <span className="campus-fallback-tree campus-fallback-tree--two" />
      </div>
      <span className="campus-fallback-note">正在搭建校园…</span>
    </div>
  );
}

class CampusSceneBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) return <CampusSceneFallback />;
    return this.props.children;
  }
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () => (typeof window === "undefined" ? false : window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false),
  );

  useEffect(() => {
    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!media) return undefined;
    const sync = () => setReduced(media.matches);
    media.addEventListener?.("change", sync);
    return () => media.removeEventListener?.("change", sync);
  }, []);

  return reduced;
}

export default function SylvaHomeHero({ bulletin = null, onNavigate }) {
  const reducedMotion = usePrefersReducedMotion();
  const heroRef = useRef(null);
  const frameRef = useRef(0);

  // A very light sky parallax: the canvas keeps its own orbit controls, only
  // the ambient sky glows follow the pointer. One rAF per frame, no state.
  useEffect(() => {
    if (reducedMotion || typeof window === "undefined") return undefined;
    const hero = heroRef.current;
    if (!hero) return undefined;

    const handlePointerMove = (event) => {
      if (frameRef.current) return;
      frameRef.current = window.requestAnimationFrame(() => {
        frameRef.current = 0;
        const x = Math.max(-1, Math.min(1, (event.clientX / window.innerWidth) * 2 - 1));
        const y = Math.max(-1, Math.min(1, (event.clientY / window.innerHeight) * 2 - 1));
        hero.style.setProperty("--campus-pointer-x", x.toFixed(3));
        hero.style.setProperty("--campus-pointer-y", y.toFixed(3));
      });
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      if (frameRef.current) window.cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
    };
  }, [reducedMotion]);

  return (
    <section ref={heroRef} className="sylva-home-hero sylva-scene-background" aria-label="CampusMate 3D 校园">
      <div className="campus-sky" />
      <div className="shader-frame campus-scene-frame">
        <CampusSceneBoundary>
          <Suspense fallback={<CampusSceneFallback />}>
            <CampusIslandScene reducedMotion={reducedMotion} bulletin={bulletin} onNavigate={onNavigate} />
          </Suspense>
        </CampusSceneBoundary>
      </div>
      <div className="campus-scene-vignette" />
    </section>
  );
}
