import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";

type Actor = Awaited<ReturnType<typeof import("../../features/campus/heyuView.js").addHeyuOverlay>>;
type Weather = "rain" | "snow" | "cloud";

// Hover in the open air outside the tiles. A change in weather gives the
// bird a short updraft without resetting the wing beat or orbit controls.
export function IslandGuide({ weather }: { weather: Weather }) {
  const scene = useThree(state => state.scene);
  const gl = useThree(state => state.gl);
  const invalidate = useThree(state => state.invalidate);
  const guide = useRef<Actor>();
  const flight = useRef({
    activity: "fly", airborne: 1, beats: 0, time: 0, gust: 0,
    flightPitch: 0, flightYaw: 0, flightBank: 0,
  });
  useEffect(() => {
    flight.current.gust = 1;
  }, [weather]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const { addHeyuOverlay } = await import("../../features/campus/heyuView.js");
        if (signal.aborted) return;
        const actor = await addHeyuOverlay(scene, gl, signal);
        if (!actor || signal.aborted) return;
        guide.current = actor;
        invalidate();
      } catch {
        // The island is usable even if the optional model is unavailable.
      }
    }
    void load();
    return () => {
      controller.abort();
      guide.current = undefined;
      delete gl.domElement.dataset.guide;
      invalidate();
    };
  }, [scene, gl, invalidate]);

  useFrame(({ camera, size, pointer }, delta) => {
    const actor = guide.current;
    if (!actor || !size.height) return;
    const { mesh } = actor;
    const f = flight.current;
    const dt = Math.min(delta, .08);
    f.time += dt;
    f.gust = Math.max(0, f.gust - dt * .62);
    const lift = Math.sin(Math.PI * f.gust);
    const wind = weather === "rain" ? 1.76 : weather === "snow" ? 1.52 : 1.38;
    f.beats += (wind + lift * .56) * dt;
    f.flightYaw = Math.cos(f.time * .72) * .4 - .53;
    f.flightBank = Math.sin(f.time * .72) * .37 - lift * .4;
    f.flightPitch = Math.cos(f.time * 1.44) * .45 + lift * .5;
    const bob = Math.sin(f.time * 1.44) * .032 + Math.cos(f.beats * 2 * Math.PI) * .008;
    const compact = size.width < 760;
    const x = (compact ? .71 : .57) + .065 * Math.sin(f.time * .72);
    const y = (compact ? .58 : .35) + bob + .095 * lift;
    mesh.position.set(x, y, -.96).unproject(camera);
    const span = Math.min(112, size.height * .195, size.width * .17);
    actor.fit(span);
    mesh.scale.setScalar(span / (camera.zoom * actor.width));
    mesh.quaternion.copy(camera.quaternion);
    mesh.rotateZ(f.flightBank * -.21);
    actor.pose(dt, f, (pointer.x - x) * .64, (pointer.y - y) * .72);
    if (!mesh.visible) {
      mesh.visible = true;
      gl.domElement.dataset.guide = "flying";
    }
  });
  return null;
}
