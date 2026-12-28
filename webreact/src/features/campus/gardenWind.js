import * as THREE from "three";
import { canStand, steer } from "./academyMap.js";

// The front travels mostly east at ~3.6 m/s. Shorter eddies ride on top of
// the gust rather than forcing all the plants into the same pendulum cycle.
export function sampleWind(out, x, z, time) {
  const t = .56 * (time - .26 * x - .085 * z);
  const pressure = .65 * Math.sin(.94 * t) + .38 * Math.sin(1.63 * t + .21 * z)
    + .29 * Math.sin(.43 * t - .14 * z + 1.7);
  const gust = THREE.MathUtils.smoothstep(pressure, -.48, 1.1);
  const speed = .16 + .7 * gust;
  return out.set(
    speed + (.04 + .06 * gust) * Math.sin(2.6 * t + .31 * z),
    speed * (.24 + .29 * Math.sin(.71 * t + .19 * z)) + .065 * Math.sin(2.1 * t),
  );
}

function flexibility(height, name) {
  const h = Math.max(0, height);
  if (name === "rushes") return .12 * h * h;
  if (name === "meadow") return .12 * h;
  if (name === "shrub" || name.startsWith("verge_")) return .055 * h * h;
  const tip = THREE.MathUtils.smoothstep(h, 1.15, 8.6);
  const stiffness = name.endsWith("spruce") ? .67 : 1;
  return stiffness * tip * (.115 * tip + .07);
}

// The garden GLBs store each spray as a quad ordered base, base, tip, tip.
// Use its actual base edge as the hinge, including on downward-facing twigs.
// Negative U identifies solid branches and the shaded interior of the crown.
export function preparePlant(geometry, name) {
  const { position } = geometry.attributes;
  if (!geometry.attributes.uv) {
    const solid = new Float32Array(position.count * 2).fill(name === "meadow" ? -3 : -2);
    geometry.setAttribute("uv", new THREE.BufferAttribute(solid, 2));
  }
  const { uv } = geometry.attributes;
  const pivot = new THREE.BufferAttribute(new Float32Array(position.count * 4), 4);
  const hinge = new THREE.BufferAttribute(new Float32Array(position.count * 4), 4);
  const base = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const corner = new THREE.Vector3();
  for (let i = 0; i < position.count;) {
    base.fromBufferAttribute(position, i);
    const leaf = uv.getX(i) >= 0;
    let flutter = 0;
    if (leaf) {
      axis.fromBufferAttribute(position, i + 1).sub(base);
      base.addScaledVector(axis, .5);
      axis.normalize();
      // A single spray can span over two metres. Cap its tip travel so it
      // doesn't repeatedly sweep through neighbouring sprays as it turns.
      const reach = Math.max(corner.fromBufferAttribute(position, i + 2).distanceTo(base),
        corner.fromBufferAttribute(position, i + 3).distanceTo(base));
      const travel = name.endsWith("spruce") ? .03 : .055;
      flutter = Math.min(name === "meadow" ? .14 : .06, travel / reach);
    } else {
      axis.set(0, 0, 0);
    }
    for (let j = 0; j < (leaf ? 4 : 1); j++, i++) {
      pivot.setXYZW(i, base.x, base.y, base.z, flexibility(position.getY(i), name));
      hinge.setXYZW(i, axis.x, axis.y, axis.z, flutter);
    }
  }
  geometry.setAttribute("windPivot", pivot);
  geometry.setAttribute("windHinge", hinge);
}

// One wind sample per instance. The same vertex transform drives colour and
// depth passes, so a moving branch casts its own cutout on the paving.
export function bindPlantWind(mesh, name) {
  preparePlant(mesh.geometry, name);
  const breeze = new THREE.InstancedBufferAttribute(new Float32Array(mesh.count * 2), 2);
  breeze.setUsage(THREE.DynamicDrawUsage);
  mesh.geometry.setAttribute("breeze", breeze);
  const matrices = mesh.instanceMatrix.array;
  // Culling reorders the matrices only when the set of visible plants changes.
  // Keep full precision until the final write to the GPU attribute.
  const scales = new Float64Array(mesh.count);
  let matrixVersion = -1;
  const wind = new THREE.Vector2();
  return time => {
    if (matrixVersion !== mesh.instanceMatrix.version) {
      matrixVersion = mesh.instanceMatrix.version;
      for (let i = 0; i < scales.length; i++) {
        scales[i] = Math.hypot(matrices[i * 16], matrices[i * 16 + 2]);
      }
    }
    for (let i = 0; i < mesh.count; i++) {
      const start = i * 16;
      sampleWind(wind, matrices[start + 12], matrices[start + 14], time);
      // Convert the common world wind back to the plant's local yaw.
      const x = matrices[start], z = matrices[start + 2];
      const scale = scales[i];
      breeze.setXY(i, (x * wind.x + z * wind.y) / scale, (x * wind.y - z * wind.x) / scale);
    }
    breeze.needsUpdate = true;
  };
}

// Static beds share one draw per species. Keep the visible trees in front of
// the buffer and the rest behind them, so off-camera trees still cast shadows.
export function bindPlantVisibility(mesh, matrices) {
  const total = matrices.length;
  // Compute the aggregate bound in the original order for stable draw sorting.
  mesh.computeBoundingSphere();
  const bounds = mesh.geometry.boundingSphere.clone();
  bounds.radius += 1; // Allow for branch sway and leaf flutter before scaling.
  const spheres = matrices.map(matrix => bounds.clone().applyMatrix4(matrix));
  const visible = new Uint8Array(total).fill(1);
  let count = total;
  let uploadedVersion = -1;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceMatrix.onUpload(() => { uploadedVersion = mesh.instanceMatrix.version; });
  // Three uses separate onBeforeShadow/onAfterShadow hooks for the depth
  // pass. Limit just the colour draw and restore the full batch immediately.
  mesh.onBeforeRender = () => {
    // Three may reuse the previous shadow pass's buffer for one frame.
    // A prefix is valid only for its own matrix order.
    mesh.count = uploadedVersion === mesh.instanceMatrix.version ? count : total;
  };
  mesh.onAfterRender = () => { mesh.count = total; };

  return frustum => {
    let changed = false;
    count = 0;
    for (let i = 0; i < total; i++) {
      const inside = frustum.intersectsSphere(spheres[i]) ? 1 : 0;
      if (visible[i] !== inside) changed = true;
      visible[i] = inside;
      count += inside;
    }
    if (!changed) return false;
    let front = 0, back = count;
    for (let i = 0; i < total; i++) {
      mesh.setMatrixAt(visible[i] ? front++ : back++, matrices[i]);
    }
    mesh.instanceMatrix.needsUpdate = true;
    return true;
  };
}

const windVertex = `
  attribute vec4 windPivot;
  attribute vec4 windHinge;
  attribute vec2 breeze;
  uniform float gardenTime;
  varying vec2 leafUV;

  vec3 rotateSpray(vec3 v, vec3 axis, float s, float c) {
    return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1. - c);
  }
  vec3 bendPlant(inout vec3 plantNormal) {
    vec3 base = windPivot.xyz;
    vec3 p = position;
    float seed = dot(instanceMatrix[3].xz, vec2(.73, 1.37));
    float load = length(breeze);
    // Branches, the inner crown and leaf anchors share the same continuous
    // bend. Only the small hinge rotation varies between adjacent sprays.
    float sway = sin(gardenTime * 1.18 + seed - position.y * .26)
      + .31 * sin(gardenTime * 1.83 - seed + dot(position.xz, vec2(.23, .17)));
    vec2 lean = breeze + vec2(-breeze.y, breeze.x) * (.17 * sway);
    lean += vec2(.047, .035) * sway;
    // Project a little of the bend downwards instead of stretching the stem.
    float drop = .5 * windPivot.w * dot(lean, lean) / max(.35, position.y);
    vec3 offset = windPivot.w * vec3(lean.x, -drop, lean.y);
    if (windHinge.w > 0.) {
      vec3 axis = windHinge.xyz;
      float phase = seed + dot(base, vec3(.94, -.63, 1.28)) + dot(axis, vec3(5., 2., 9.));
      float flutter = sin(gardenTime * 2.65 + phase) + .24 * sin(gardenTime * 4.08 + 2.31 * phase);
      float drive = dot(cross(axis, vec3(0., 1., 0.)), vec3(breeze.x, 0., breeze.y));
      float angle = windHinge.w * (.4 * drive + (.17 + .32 * load) * flutter);
      float s = sin(angle), c = cos(angle);
      p = base + rotateSpray(p - base, axis, s, c);
      plantNormal = rotateSpray(plantNormal, axis, s, c);
    }
    return p + offset;
  }
`;

export function applyPlantShader(shader, clock) {
  shader.uniforms.gardenTime = clock;
  shader.vertexShader = windVertex + shader.vertexShader
    .replace("#include <uv_vertex>", `
      #include <uv_vertex>
      leafUV = uv;
      vec3 plantNormal = normal;
      vec3 plantPosition = bendPlant(plantNormal);
    `)
    .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nobjectNormal = plantNormal;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed = plantPosition;");
}

// The three paired tower models use the same folded pennant with six spans.
// Only move fabric vertices, leaving the mast and the brass finial fixed.
const PENNANTS = {
  gate: { mast: 5.6, height: 14 },
  library: { mast: 6.63, height: 12.04 },
  observatory: { mast: 15.1, height: 11.8 },
};

export function bindPennants(mesh, place) {
  if (!PENNANTS[place.model]) return () => {};
  const { mast, height } = PENNANTS[place.model];
  const position = mesh.geometry.attributes.position;
  const flags = [];
  for (const sign of [-1, 1]) {
    const pole = mesh.localToWorld(new THREE.Vector3(sign * mast, height, 0));
    const spans = Array.from({ length: 6 }, () => []);
    for (let i = 0; i < position.count; i++) {
      const dx = position.getX(i) - sign * mast;
      const j = Math.round(dx / .395);
      if (j < 1 || j > 6 || Math.abs(dx - j * .395) > .001 || position.getY(i) <= height) continue;
      spans[j - 1].push({ i, y: position.getY(i) - .14 * Math.sin(1.6 * j), z: position.getZ(i) - .24 * Math.sin(1.2 * j) });
    }
    const indices = spans.flat().map(vertex => vertex.i);
    if (indices.length) {
      const first = Math.min(...indices);
      flags.push({ pole, spans, first, count: Math.max(...indices) - first + 1 });
    }
  }
  const wind = new THREE.Vector2();
  position.setUsage(THREE.DynamicDrawUsage);
  return time => {
    position.clearUpdateRanges();
    for (const { pole, spans, first, count } of flags) {
      const speed = sampleWind(wind, pole.x, pole.z, time).length();
      for (let j = 0; j < spans.length; j++) {
        const t = (j + 1) / spans.length;
        const phase = 7.3 * t - time * 3.65 + pole.x * .42;
        const ripple = Math.sin(phase) + .28 * Math.sin(phase * 1.67 + time * 1.4);
        const dy = t * (.29 * (speed - .6) + .12 * Math.cos(phase));
        const dz = t * ((.18 + speed * .21) * ripple + wind.y * .33);
        for (const { i, y, z } of spans[j]) {
          position.setY(i, y + dy);
          position.setZ(i, z + dz);
        }
      }
      position.addUpdateRange(3 * first, 3 * count);
    }
    position.needsUpdate = true;
  };
}

// Pick the lower, exposed ends of the sprays. The hinge is buried inside
// the crown, so releasing from it would hide much of the fall.
function dropSites(trees) {
  const { position, windHinge } = trees.geometry.attributes;
  const tips = [];
  const edge = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    if (!windHinge.getW(i)) continue;
    const tip = new THREE.Vector3().fromBufferAttribute(position, i + 2)
      .lerp(edge.fromBufferAttribute(position, i + 3), .5);
    if (tip.y > 2.7 && tip.y < 5.8 && Math.hypot(tip.x, tip.z) > 2.85) tips.push(tip);
    i += 3;
  }
  const sites = [];
  const transform = new THREE.Matrix4();
  for (let i = 0; i < trees.count; i++) {
    trees.getMatrixAt(i, transform);
    const anchors = tips.map(tip => tip.clone().applyMatrix4(transform))
      .filter(p => canStand([p.x, p.z]));
    if (anchors.length) sites.push(anchors);
  }
  return sites;
}

export function fallenGeometry(pink) {
  const geometry = new THREE.BufferGeometry();
  // Five cross-sections around a folded midrib.
  const vertices = [], indices = [];
  const widths = pink ? [.003, .023, .042, .044, .023] : [.002, .037, .046, .032, .001];
  for (let i = 0; i < widths.length; i++) {
    const t = i / 4;
    for (const side of [-1, 0, 1]) {
      const y = pink ? .014 * Math.abs(side) + .017 * t * t - .009 : .013 * (1 - Math.abs(side)) + .008 * Math.sin(t * 5);
      const notch = pink && !side && i === 4 ? .016 : 0;
      vertices.push(side * widths[i], y, (t - .5) * (pink ? .119 : .19) - notch);
    }
    if (!i) continue;
    for (const n of [i * 3 - 3, i * 3 - 2]) indices.push(n, n + 3, n + 1, n + 1, n + 3, n + 4);
  }
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createLeafFall(scene, trees, name, random) {
  const sites = dropSites(trees);
  if (!sites.length) return () => {};
  const pink = name === "blossom";
  const perTree = pink ? 38 : 16;
  const palette = pink ? [0xffa2b8, 0xffcad3, 0xffe1da] : [0xb8ce5b, 0x94bd54, 0xded568];
  const geometry = fallenGeometry(pink);
  const material = new THREE.MeshLambertMaterial({
    side: THREE.DoubleSide, vertexColors: true, emissive: pink ? 0x391623 : 0x181b05,
    transparent: true, depthWrite: false, forceSinglePass: true,
  });
  const batch = new THREE.InstancedMesh(geometry, material, sites.length * perTree);
  const colors = new THREE.InstancedBufferAttribute(new Float32Array(batch.count * 4), 4);
  colors.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("color", colors);
  batch.frustumCulled = false;
  batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(batch);

  const dummy = new THREE.Object3D();
  const wind = new THREE.Vector2();
  const ground = .033;
  const state = Array.from({ length: batch.count }, (_, i) => {
    const tint = new THREE.Color(palette[i % palette.length]);
    colors.setXYZW(i, tint.r, tint.g, tint.b, 0);
    return {
      anchors: sites[i % sites.length], position: new THREE.Vector3(), velocity: new THREE.Vector3(),
      phase: random() * Math.PI * 2, rate: 2.3 + random() * 1.7, size: .95 + random() * .56,
      sink: (pink ? .49 : .64) + random() * .23, drift: .8 + random() * .53,
      // Stagger the first releases over several seconds before the first draw.
      age: -.01 - random() * 5.98, rest: 0,
    };
  });

  function advance(leaf, time, dt) {
    const { position, velocity, anchors } = leaf;
    if (leaf.rest > 0) {
      leaf.rest = Math.max(0, leaf.rest - dt);
      if (!leaf.rest) leaf.age = -.25 - random() * 1.35;
      return;
    }
    const waiting = leaf.age < 0;
    leaf.age += dt;
    if (leaf.age < 0) return;
    if (waiting) {
      position.copy(anchors[Math.floor(random() * anchors.length)]);
      velocity.set(0, 0, 0);
      dt = leaf.age;
    }
    sampleWind(wind, position.x, position.z, time);
    // Couple sideways slip to the tilt of the broad face. A steeper leaf
    // falls faster, then levels out and glides in the opposite direction.
    const angle = leaf.phase + leaf.rate * leaf.age;
    const rock = Math.sin(angle + .33 * Math.sin(.61 * angle));
    leaf.yaw = leaf.phase + .37 * leaf.age + .4 * Math.sin(.48 * angle);
    const drag = 1 - Math.exp(-4.2 * dt);
    velocity.x += (wind.x * leaf.drift + .66 * rock * Math.sin(leaf.yaw) - velocity.x) * drag;
    velocity.z += (wind.y * leaf.drift + .66 * rock * Math.cos(leaf.yaw) - velocity.z) * drag;
    velocity.y += (-leaf.sink - .33 * rock * rock - velocity.y) * drag;
    // Reuse the walking collision map to slide along trunks, walls and pond edges.
    const [x, z] = steer([position.x, position.z], velocity.x * dt, velocity.z * dt);
    position.set(x, Math.max(ground, position.y + velocity.y * dt), z);
    const lift = THREE.MathUtils.smoothstep(position.y, ground, .32);
    leaf.pitch = lift * .97 * rock;
    leaf.roll = lift * .43 * Math.cos(.73 * angle);
    if (position.y === ground) leaf.rest = 1.35 + random() * 1.6;
  }

  let lastTime;
  return (time, reducedMotion, playerPos) => {
    batch.visible = !reducedMotion;
    if (!batch.visible) return;
    if (lastTime === undefined) {
      // Integrate an initial spread once, including the same obstacle checks.
      for (let step = 40; step > 0; step--) {
        for (const leaf of state) advance(leaf, time - step * .15, .15);
      }
      lastTime = time;
    }
    const dt = Math.min(.15, time - lastTime);
    lastTime = time;
    for (let i = 0; i < state.length; i++) {
      const leaf = state[i];
      advance(leaf, time, dt);
      if (leaf.age < 0) {
        colors.setW(i, 0);
        continue;
      }
      dummy.position.copy(leaf.position);
      dummy.rotation.set(leaf.pitch, leaf.yaw, leaf.roll, "YXZ");
      dummy.scale.setScalar(leaf.size);
      dummy.updateMatrix();
      batch.setMatrixAt(i, dummy.matrix);
      let opacity = leaf.rest > 0 ? THREE.MathUtils.smoothstep(leaf.rest, 0, .9)
        : THREE.MathUtils.smoothstep(leaf.age, 0, .32);
      if (playerPos && leaf.position.y < 2.5) {
        const dx = leaf.position.x - playerPos[0], dz = leaf.position.z - playerPos[1];
        const above = Math.max(0, leaf.position.y - 1.94);
        opacity *= THREE.MathUtils.smoothstep(dx * dx + dz * dz + above * above, .24, .63);
      }
      colors.setW(i, opacity);
    }
    colors.needsUpdate = true;
    batch.instanceMatrix.needsUpdate = true;
  };
}
