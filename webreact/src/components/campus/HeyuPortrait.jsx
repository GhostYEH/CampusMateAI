import { useEffect, useRef } from "react";

export default function HeyuPortrait({ state, reducedMotion, onError, className = "heyu-portrait" }) {
  const canvas = useRef(null);
  useEffect(() => {
    if (reducedMotion) return;
    const abort = new AbortController();
    const node = canvas.current;
    import("../../features/campus/heyuView.js").then(({ mountHeyu }) => {
      if (!abort.signal.aborted) return mountHeyu(node, state, abort.signal);
    }).catch(error => {
      if (!abort.signal.aborted) {
        console.warn("河羽使用静态立绘", error);
        onError?.(true);
      }
    });
    return () => abort.abort();
  }, [reducedMotion, state, onError]);
  return <span className={className} aria-hidden="true">
    {!reducedMotion && <canvas ref={canvas} className="heyu-live" />}
    <img src="/assets/campus/heyu/Heyu.svg" alt="" draggable="false" />
  </span>;
}
