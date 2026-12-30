// Use the same filmic exposure through the open doors and after arrival.
export const ROOM_EXPOSURE = 1.04;

// Single-use handoff. Keep the live canvas above the route while React mounts
// the workspace. Never retain an unclaimed context after a redirect or error.
let pending;

export function transferRoom(visit) {
  pending?.drop();
  const { renderer, route, stage } = visit;
  const canvas = renderer.domElement;
  canvas.className = "campus-crossing";
  for (const key of ["walking", "entering", "gate"]) delete canvas.dataset[key];
  canvas.setAttribute("aria-hidden", "true");
  document.body.appendChild(canvas);
  const timeout = setTimeout(drop, 4000);
  function drop() {
    if (pending?.drop === drop) pending = undefined;
    clearTimeout(timeout);
    canvas.remove();
    visit.carried?.controller.abort();
    stage.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  pending = { visit, pathname: route.split(/[?#]/, 1)[0], timeout, drop };
}

export function arriveAt(pathname, roomId) {
  if (!pending) return;
  if (pending.pathname !== pathname || pending.visit.room.id !== roomId) return pending.drop();
  const { visit, timeout } = pending;
  clearTimeout(timeout);
  pending = undefined;
  return visit;
}

// The library opens the full-page courseware player. Fade out its reading
// hall when the destination mounts, leaving the player's layout untouched.
export function checkDestination(pathname, isRoom) {
  if (!pending) return;
  if (pending.pathname !== pathname) return pending.drop();
  if (isRoom) return;
  const { visit, timeout, drop } = pending;
  clearTimeout(timeout);
  pending = undefined;
  const canvas = visit.renderer.domElement;
  const fade = canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 440, easing: "ease-in-out", fill: "both" });
  fade.finished.then(drop, drop);
}
