import * as THREE from "three";

// The front travels mostly east at ~3.6 m/s. Shorter eddies ride on top of
// the gust rather than forcing all the plants into the same pendulum cycle.
export function sampleWind(out, x, z, time) {
  const t = time - .26 * x - .085 * z;
  const pressure = .65 * Math.sin(.94 * t) + .38 * Math.sin(1.63 * t + .21 * z)
    + .29 * Math.sin(.43 * t - .14 * z + 1.7);
  const gust = THREE.MathUtils.smoothstep(pressure, -.48, 1.1);
  const speed = .18 + .84 * gust;
  return out.set(
    speed + (.06 + .12 * gust) * Math.sin(3.15 * t + .31 * z),
    speed * (.24 + .29 * Math.sin(.71 * t + .19 * z)) + .1 * Math.sin(2.37 * t),
  );
}

function flexibility(height, radius, name) {
  const h = Math.max(0, height);
  if (name === "rushes") return .17 * h * h;
  if (name === "meadow") return .15 * h;
  if (name === "shrub" || name.startsWith("verge_")) return .099 * h * h;
  const tip = THREE.MathUtils.smoothstep(h, 1.15, 8.6);
  const stiffness = name.endsWith("spruce") ? .67 : 1;
  return stiffness * tip * (.24 * tip + .036 * radius);
}

// The garden GLBs store each spray as a quad ordered base, base, tip, tip.
// Use its actual base edge as the hinge, including on downward-facing twigs.
// Negative U identifies solid branches and the shaded interior of the crown.
export function preparePlant(geometry, name) {
  const { position } = geometry.attributes;
  if (!geometry.attributes.uv) {
    const solid = new Float32Array(position.count * 2).fill(-1);
    geometry.setAttribute("uv", new THREE.BufferAttribute(solid, 2));
  }
  const { uv } = geometry.attributes;
  const pivot = new THREE.BufferAttribute(new Float32Array(position.count * 4), 4);
  const hinge = new THREE.BufferAttribute(new Float32Array(position.count * 4), 4);
  const base = new THREE.Vector3();
  const axis = new THREE.Vector3();
  for (let i = 0; i < position.count;) {
    base.fromBufferAttribute(position, i);
    const leaf = uv.getX(i) >= 0;
    if (leaf) {
      axis.fromBufferAttribute(position, i + 1).sub(base);
      base.addScaledVector(axis, .5);
      axis.normalize();
    } else {
      axis.set(0, 0, 0);
    }
    const bend = flexibility(base.y, Math.hypot(base.x, base.z), name);
    const flutter = !leaf ? 0 : name === "meadow" ? .32 : name.endsWith("spruce") ? .065 : .13;
    for (let j = 0; j < (leaf ? 4 : 1); j++, i++) {
      pivot.setXYZW(i, base.x, base.y, base.z, bend);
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
  const wind = new THREE.Vector2();
  return time => {
    for (let i = 0; i < mesh.count; i++) {
      const start = i * 16;
      sampleWind(wind, matrices[start + 12], matrices[start + 14], time);
      // Convert the common world wind back to the plant's local yaw.
      const x = matrices[start], z = matrices[start + 2];
      const scale = Math.hypot(x, z);
      breeze.setXY(i, (x * wind.x + z * wind.y) / scale, (x * wind.y - z * wind.x) / scale);
    }
    breeze.needsUpdate = true;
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
    float eddy = dot(base, vec3(.94, -.63, 1.28)) + seed;
    float load = length(breeze);
    float sway = sin(gardenTime * 3.1 + eddy) + .43 * sin(gardenTime * 4.73 - eddy * 1.7);
    vec2 lean = breeze + vec2(-breeze.y, breeze.x) * (.24 * sway);
    lean += vec2(.09, .07) * sway;
    // Project a little of the bend downwards instead of stretching the stem.
    float drop = .5 * windPivot.w * dot(lean, lean) / max(.35, base.y);
    vec3 offset = windPivot.w * vec3(lean.x, -drop, lean.y);
    if (windHinge.w > 0.) {
      vec3 axis = windHinge.xyz;
      float phase = eddy * 2.1 + dot(axis, vec3(5., 2., 9.));
      float flutter = sin(gardenTime * 7.4 + phase) + .42 * sin(gardenTime * 12.6 + 2.31 * phase);
      float drive = dot(cross(axis, vec3(0., 1., 0.)), vec3(breeze.x, 0., breeze.y));
      float angle = windHinge.w * (drive + (.23 + .56 * load) * flutter);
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
        const phase = 7.3 * t - time * 6.1 + pole.x * .42;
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

// A few shallow, folded petals detach from real blossom sprays. Drag carries
// them downwind while their broad faces rock and slow their descent.
export function createBlossomFall(scene, blossoms, random) {
  const { windPivot: pivot, windHinge: hinge } = blossoms.geometry.attributes;
  const buds = [];
  for (let i = 0; i < pivot.count; i++) {
    if (hinge.getW(i) > 0 && pivot.getY(i) > 3.5 && pivot.getZ(i) ** 2 + pivot.getX(i) ** 2 > 4) {
      buds.push(new THREE.Vector3().fromBufferAttribute(pivot, i));
      i += 3;
    }
  }
  const trees = [];
  const transform = new THREE.Matrix4();
  for (let i = 0; i < blossoms.count; i++) {
    blossoms.getMatrixAt(i, transform);
    if (Math.abs(transform.elements[12]) < 21) trees.push(transform.clone());
  }
  if (!buds.length || !trees.length) return () => {};
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([
    0, 0, -.064, -.043, .012, .008, -.026, .016, .052, 0, .009, .034,
    .026, .016, .052, .043, .012, .008, 0, -.007, .002,
  ], 3));
  geometry.setIndex([0, 1, 6, 1, 2, 6, 2, 3, 6, 3, 4, 6, 4, 5, 6, 5, 0, 6]);
  geometry.computeVertexNormals();
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, emissive: 0x391623 });
  const petals = new THREE.InstancedMesh(geometry, material, trees.length * 10);
  petals.frustumCulled = false;
  petals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(petals);
  const dummy = new THREE.Object3D();
  const wind = new THREE.Vector2();
  const state = Array.from({ length: petals.count }, (_, i) => {
    petals.setColorAt(i, new THREE.Color([0xffa2b8, 0xffcad3, 0xffe1da][i % 3]));
    return { tree: trees[i % trees.length], position: new THREE.Vector3(), velocity: new THREE.Vector3(),
      age: -random() * 8, phase: random() * 6.28, rate: 3 + random() * 2.4, size: .8 + random() * .55 };
  });
  let lastTime = 0;
  return (time, reducedMotion) => {
    petals.visible = !reducedMotion;
    const dt = Math.min(.15, time - lastTime);
    lastTime = time;
    if (!petals.visible) return;
    for (let i = 0; i < state.length; i++) {
      const petal = state[i];
      const { position, velocity, tree, rate, phase } = petal;
      petal.age += dt;
      if (petal.age < 0) {
        dummy.scale.setScalar(0);
      } else {
        if (petal.age < dt) {
          position.copy(buds[Math.floor(random() * buds.length)]).applyMatrix4(tree);
          velocity.set(0, 0, 0);
        }
        sampleWind(wind, position.x, position.z, time);
        const angle = phase + rate * petal.age;
        const rock = Math.sin(angle);
        const drag = 1 - Math.exp(-3.6 * dt);
        velocity.x += (wind.x * 1.62 + .43 * rock - velocity.x) * drag;
        velocity.z += (wind.y * 1.62 + .51 * Math.cos(.81 * angle) - velocity.z) * drag;
        velocity.y += (-.68 - .48 * rock * rock - velocity.y) * drag;
        position.addScaledVector(velocity, dt);
        dummy.position.copy(position);
        dummy.rotation.set(.97 * rock, .65 * angle, .61 * Math.cos(1.37 * angle));
        dummy.scale.setScalar(petal.size * THREE.MathUtils.smoothstep(position.y, .08, .52)
          * THREE.MathUtils.smoothstep(petal.age, 0, .32));
        if (position.y <= .08) petal.age = -(.6 + random() * 4);
      }
      dummy.updateMatrix();
      petals.setMatrixAt(i, dummy.matrix);
    }
    petals.instanceMatrix.needsUpdate = true;
  };
}
