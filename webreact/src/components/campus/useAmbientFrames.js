import { useEffect } from "react";
import { useThree } from "@react-three/fiber";

// Drive only the ambient motion. Input, camera damping and transitions can
// still request their own frames at the display's native refresh rate.
export function useAmbientFrames(hz, reducedMotion, coveredAt = Infinity) {
  const gl = useThree(state => state.gl);
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => {
    invalidate();
    if (reducedMotion) return;
    let visible = false;
    let timer;
    function sync() {
      if (!visible || document.hidden || window.scrollY >= coveredAt) {
        window.clearInterval(timer);
        timer = undefined;
        return;
      }
      if (timer !== undefined) return;
      invalidate();
      timer = window.setInterval(() => invalidate(), 1000 / hz);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(gl.domElement);
    document.addEventListener("visibilitychange", sync);
    if (Number.isFinite(coveredAt)) window.addEventListener("scroll", sync, { passive: true });
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("scroll", sync);
      observer.disconnect();
    };
  }, [gl, invalidate, hz, reducedMotion, coveredAt]);
}
