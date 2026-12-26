// A small reader for our own Live2D Cubism 4.0 export only. Heyu uses one
// atlas, normal blending, fixed draw order and unmasked ArtMesh keyforms.
// Each parameter has one key table, so no deformer hierarchy is needed.
export function readHeyu(buffer) {
  const header = new Uint8Array(buffer, 0, 6);
  if (String.fromCharCode(...header) !== "MOC3\x03\x00") throw new Error("Unexpected Heyu MOC version");
  const sections = new Uint32Array(buffer, 64, 80);
  const ints = id => new Int32Array(buffer, sections[id]);
  const floats = id => new Float32Array(buffer, sections[id]);
  const counts = ints(0);
  const [ppu, , , width, height] = floats(1);
  const meshCount = counts[4], paramCount = counts[5];
  if (counts[1] || counts[17] || !meshCount || counts[13] !== paramCount) throw new Error("Unexpected Heyu rig");

  const decoder = new TextDecoder();
  const defaults = {};
  const params = Array.from({ length: paramCount }, (_, i) => {
    const id = decoder.decode(new Uint8Array(buffer, sections[50] + i * 64, 64)).split("\0")[0];
    defaults[id] = floats(53)[i];
    const start = ints(75)[i];
    return { id, keys: floats(77).subarray(start, start + ints(76)[i]), low: 0, mix: 0 };
  });

  const uvs = new Float32Array(buffer, sections[78], counts[15]);
  const positions = new Float32Array(uvs.length);
  const colors = new Float32Array(uvs.length * 2).fill(1);
  const indices = new Uint16Array(buffer, sections[79], counts[16]).slice();
  const opacity = floats(68), offsets = ints(70), keys = floats(71);
  const wings = [];
  const meshes = Array.from({ length: meshCount }, (_, i) => {
    const start = ints(44)[i], end = start + ints(43)[i] * 2;
    const index = ints(45)[i], count = ints(46)[i];
    for (let j = index; j < index + count; j++) indices[j] += start / 2;
    const binding = ints(34)[i], offset = ints(73)[binding];
    const axes = Array.from(ints(72).subarray(offset, offset + ints(74)[binding]), j => params[j]);
    const wing = axes.find(p => p.id === "ParamWingL" || p.id === "ParamWingR");
    if (wing) wings.push({ start, end, side: wing.id === "ParamWingL" ? -1 : 1 });
    const first = ints(35)[i];
    // The first bound axis varies fastest in a Cubism keyform grid.
    function blend(axis, frame, weight) {
      if (weight === 0) return 0;
      if (axis < 0) {
        const offset = offsets[first + frame];
        for (let j = start; j < end; j++) positions[j] += keys[offset + j - start] * weight;
        return opacity[first + frame] * weight;
      }
      const p = axes[axis];
      const left = frame * p.keys.length + p.low;
      return blend(axis - 1, left, weight * (1 - p.mix)) + blend(axis - 1, left + 1, weight * p.mix);
    }
    return () => {
      const alpha = blend(axes.length - 1, 0, 1);
      for (let j = start * 2 + 3; j < end * 2; j += 4) colors[j] = alpha;
    };
  });

  function pose(values) {
    for (const p of params) {
      const value = values[p.id] ?? defaults[p.id];
      const k = p.keys;
      let i = 0;
      while (i + 2 < k.length && value > k[i + 1]) i++;
      p.low = i;
      // At a key (within .01 parameter units), use that exact pose.
      // This also lets settled parts skip entire interpolation branches.
      if (value <= k[i] + .01) p.mix = 0;
      else if (value >= k[i + 1] - .01) p.mix = 1;
      else p.mix = (value - k[i]) / (k[i + 1] - k[i]);
    }
    positions.fill(0);
    for (const apply of meshes) apply();
  }
  pose(defaults);
  // Signed distance down the folded wing. The attachment at the shoulder
  // stays fixed while the outer feathers extend and flex in flight.
  const span = new Float32Array(positions.length / 2);
  for (const { start, end, side } of wings) {
    let top = -Infinity, bottom = Infinity;
    for (let i = start + 1; i < end; i += 2) {
      top = Math.max(top, positions[i]);
      bottom = Math.min(bottom, positions[i]);
    }
    for (let i = start; i < end; i += 2) {
      span[i / 2] = side * (top - positions[i + 1]) / (top - bottom || 1);
    }
  }
  return { pose, defaults, positions, span, colors, uvs, indices, width: width / ppu, height: height / ppu };
}

// Our .motion3.json files use restricted cubic Beziers with time handles
// at one and two thirds of a segment. The time parameter is linear.
export function sampleMotion(motion, seconds, target) {
  const { Duration, Loop } = motion.Meta;
  const t = Loop ? seconds % Duration : Math.min(seconds, Duration);
  for (const { Id, Segments: s } of motion.Curves) {
    let i = 0;
    while (i + 9 < s.length && t > s[i + 7]) i += 7;
    const v = (t - s[i]) / (s[i + 7] - s[i]), u = 1 - v;
    target[Id] = u ** 3 * s[i + 1] + 3 * u * v * (u * s[i + 4] + v * s[i + 6]) + v ** 3 * s[i + 8];
  }
}
