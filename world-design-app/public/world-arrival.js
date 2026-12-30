// The shell owns the loading screen. Godot owns the shot, including its clock.
// Only open the paper when both the mentor and the first drawn frame are ready.
export function prepareArrival(cover, params) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const firstVisit = params.get('meet') === '1';
  const still = params.get('motion') === 'off' || reduced.matches;
  if (still) {
    cover.getAnimations({subtree:true}).forEach(animation => animation.cancel());
    return;
  }
  if (!firstVisit && window.parent === window) return;

  let phase = '';
  let scene;
  const bridge = {
    enabled: true, ready: false, skip: false,
    get phase() { return phase; },
    set phase(next) {
      phase = next;
      if (next === 'done') {
        this.enabled = false;
        scene?.close();
        scene = null;
      } else scene?.update(next);
    },
  };
  if (firstVisit) window.riverArrival = bridge;

  const arrival = new MutationObserver(() => {
    if (!cover.hidden) return;
    arrival.disconnect();
    if (reduced.matches) {
      bridge.skip = true;
      return;
    }
    if (phase === 'paper') {
      scene = openPaper(cover, bridge, reduced);
    } else if (window.parent !== window) {
      // Roaming, older players and worlds without a reachable first mentor.
      cover.style.display = 'grid';
      cover.style.pointerEvents = 'none';
      const fade = cover.animate([{opacity:1}, {opacity:0}], {duration:650, easing:'ease-in-out'});
      fade.finished.finally(() => {
        cover.style.removeProperty('display');
        cover.style.removeProperty('pointer-events');
      });
    }
  });
  arrival.observe(cover, {attributes:true, attributeFilter:['hidden']});
}

function openPaper(cover, bridge, reduced) {
  const first = window.learningWorldBundle?.worldSpec?.extensions?.teaching?.studio?.itinerary?.[0];
  const scene = document.createElement('div');
  scene.className = 'arrival';
  scene.dataset.phase = 'paper';
  scene.innerHTML = `
    <div class="arrival-paper"></div>
    <div class="arrival-place" role="status">
      <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" aria-hidden="true">
        <circle cx="32" cy="32" r="22" stroke-dasharray="2 3.76"/>
        <path d="M32 2l5 24 24 6-24 5-5 25-5-25-24-5 24-6Z"/>
        <path fill="currentColor" d="M32 2v30l5-6ZM2 32h30l-5-6Zm30 30V32l-5 5Zm30-30H32l5 5Z"/>
      </svg>
      <div><span>勾勒岛屿</span><strong></strong></div>
    </div>
    <button type="button" aria-keyshortcuts="Escape">跳过动画
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m2 3 5 5-5 5m6-10 5 5-5 5"/></svg>
    </button>`;
  scene.querySelector('strong').textContent = first?.start || first?.location || '河湾群岛';
  const label = scene.querySelector('span');
  const paper = scene.querySelector('.arrival-paper');
  const skip = () => { bridge.skip = true; };
  const onKey = event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    skip();
  };
  scene.querySelector('button').addEventListener('click', skip);
  window.addEventListener('keydown', onKey, true);
  reduced.addEventListener('change', skip);
  document.body.append(scene);

  // Carry the right-hand illustration into a full screen sheet. The screen
  // shader is already drawing the same paper white underneath this wipe.
  cover.style.display = 'grid';
  cover.style.pointerEvents = 'none';
  const art = cover.querySelector('.nb-art')?.getBoundingClientRect();
  const x = art?.width ? art.x + art.width / 2 : innerWidth / 2;
  const y = art?.height ? art.y + art.height / 2 : innerHeight / 2;
  paper.style.left = x + 'px';
  paper.style.top = y + 'px';
  // Fit the opaque part of the bloom to the furthest corner, including
  // portrait windows where the illustration sits below the course outline.
  const corner = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const scale = corner / (.4 * Math.max(innerWidth, innerHeight));
  const timing = { duration: 820, easing: 'cubic-bezier(.38,.06,.36,1)', fill: 'forwards' };
  const origin = `${x}px ${y}px`;
  const zoom = cover.animate([{ transform: 'scale(1)', transformOrigin: origin },
    { transform: 'scale(1.3)', transformOrigin: origin }], timing);
  const wipe = paper.animate([{ transform: 'scale(0)' }, { transform: `scale(${scale})` }], timing);
  function reveal() {
    cover.style.removeProperty('display');
    cover.style.removeProperty('pointer-events');
    zoom.cancel();
    paper.remove();
    bridge.ready = true;
  }
  wipe.finished.then(reveal, reveal);

  return {
    update(phase) {
      scene.dataset.phase = phase;
      if (phase === 'paint') label.textContent = '铺上色彩';
    },
    close() {
      wipe.cancel();
      scene.remove();
      reduced.removeEventListener('change', skip);
      window.removeEventListener('keydown', onKey, true);
      document.getElementById('canvas')?.focus({preventScroll:true});
    },
  };
}
