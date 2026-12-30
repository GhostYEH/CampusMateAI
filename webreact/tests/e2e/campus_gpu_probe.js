// Test-only instrumentation. A render can clear several shadow maps in
// addition to the drawing buffer. Count the whole synchronous submission
// once, and keep GPU timestamps separate from JS and browser frame times.
(() => {
  const original = HTMLCanvasElement.prototype.getContext;
  const measured = new WeakSet();
  const probe = window.campusProbe = { visits: [], contexts: 0, lost: 0, portraits: [], copies: 0, pinned: 0 };
  HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
    const gl = original.call(this, kind, ...args);
    if (kind !== "webgl2" || !gl || measured.has(gl)) return gl;
    const canvas = this;
    if (canvas.matches(".heyu-live")) {
      measured.add(gl);
      const portrait = { draws: 0 };
      probe.portraits.push(portrait);
      const draw = gl.drawElements.bind(gl);
      gl.drawElements = (...args) => {
        portrait.draws++;
        return draw(...args);
      };
      return gl;
    }
    const name = canvas.matches(".liquidChrome-canvas") ? "login" : canvas.matches(".room-world") ? "room" : canvas.matches(".academy-world") ? "garden"
      : canvas.closest(".island-landscape") ? "island" : canvas.closest(".campus-canvas") ? "sandbox" : null;
    if (!name) return gl;
    measured.add(gl);
    probe.contexts++;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    probe.renderer = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "unknown";
    probe.samples = gl.getParameter(gl.SAMPLES);
    probe.antialias = gl.getContextAttributes().antialias;
    const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
    const pending = [];
    const resources = new WeakSet();
    let frame, visit;
    let target = null, read = null;
    const attachments = new Map();
    // WebGL can retain a deleted atlas through an inactive read framebuffer.
    const attach = gl.framebufferTexture2D.bind(gl);
    gl.framebufferTexture2D = (mode, slot, kind, texture, level) => {
      if (mode === gl.READ_FRAMEBUFFER && slot === gl.COLOR_ATTACHMENT0) {
        if (level > 0) {
          probe.copies++;
          attachments.set(read, texture);
        } else attachments.delete(read);
      }
      return attach(mode, slot, kind, texture, level);
    };
    const bindFramebuffer = gl.bindFramebuffer.bind(gl);
    gl.bindFramebuffer = (mode, buffer) => {
      if (mode !== gl.READ_FRAMEBUFFER) target = buffer;
      if (mode !== gl.DRAW_FRAMEBUFFER) read = buffer;
      return bindFramebuffer(mode, buffer);
    };
    const live = { Buffer: 0, Texture: 0, Program: 0, Framebuffer: 0, Renderbuffer: 0 };
    for (const key of Object.keys(live)) {
      for (const op of ["create", "delete"]) {
        const fn = gl[op + key].bind(gl);
        gl[op + key] = (...args) => {
          const value = fn(...args);
          if (op === "create" && value) {
            resources.add(value);
            live[key]++;
          }
          if (op === "delete" && resources.delete(args[0])) {
            if (key === "Framebuffer") attachments.delete(args[0]);
            if (key === "Texture" && [...attachments.values()].includes(args[0])) probe.pinned++;
            live[key]--;
          }
          return value;
        };
      }
    }
    canvas.addEventListener("webglcontextlost", () => { if (canvas.isConnected) probe.lost++; });
    function finish() {
      if (frame.query && !gl.isContextLost()) {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        pending.push(frame);
      }
      frame.end = performance.now();
      if (frame.draws) visit.frames.push(frame);
      frame = null;
    }
    function begin() {
      // A walk transfers the same WebGL context to the live room. Attribute
      // frames to the current owner, including the brief full-screen reveal.
      const id = canvas.matches(".room-world") ? canvas.closest(".campus-room")?.dataset.room
        : canvas.matches(".campus-crossing") ? "crossing"
          : canvas.hasAttribute("data-gate") ? "gate" : name;
      if (visit?.id !== id) {
        visit = { id, frames: [], live };
        probe.visits.push(visit);
      }
      frame = { start: performance.now(), draws: 0, offscreen: 0, width: canvas.width, height: canvas.height };
      if (ext && pending.length) {
        const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
        while (pending.length && (disjoint || gl.getQueryParameter(pending[0].query, gl.QUERY_RESULT_AVAILABLE))) {
          const sample = pending.shift();
          if (!disjoint) sample.gpuMs = gl.getQueryParameter(sample.query, gl.QUERY_RESULT) / 1e6;
          gl.deleteQuery(sample.query);
          delete sample.query;
        }
      }
      if (ext && !gl.isContextLost() && pending.length < 16) {
        frame.query = gl.createQuery();
        if (frame.query) gl.beginQuery(ext.TIME_ELAPSED_EXT, frame.query);
      }
      queueMicrotask(finish);
    }
    for (const op of ["clear", "drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"]) {
      const call = gl[op].bind(gl);
      gl[op] = (...values) => {
        if (!frame) begin();
        if (op !== "clear") {
          frame.draws++;
          if (target) frame.offscreen++;
        }
        return call(...values);
      };
    }
    return gl;
  };
})();
