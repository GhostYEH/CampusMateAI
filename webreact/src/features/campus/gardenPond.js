import * as THREE from "three";
import { LAKES } from "./academyMap.js";

// Local +X is the nose. Rings narrow into the caudal peduncle, with a
// separate forked tail and a pair of splayed pectoral fins.
function koiGeometry() {
  const positions = [], colors = [], indices = [];
  const color = new THREE.Color();
  function vertex(x, y, z, ink) {
    const i = positions.length / 3;
    positions.push(x, y, z);
    color.setHex(ink).toArray(colors, colors.length);
    return i;
  }
  const sides = 16;
  const cream = 0xfff8dc, red = 0xff480e;
  const widths = [.025, .068, .093, .11, .116, .109, .095, .075, .047, .029, .024];
  for (const [ring, w] of widths.entries()) {
    for (let i = 0; i < sides; i++) {
      const a = i * Math.PI * 2 / sides;
      const patch = ring === 2 || ring === 3 && Math.cos(a) > .21
        || ring === 5 && Math.sin(a) > 0 || ring === 6 || ring === 9;
      const k = vertex(.34 - .065 * ring, Math.cos(a) * w * .91, Math.sin(a) * w, patch ? red : cream);
      if (ring === 0) continue;
      const next = i === sides - 1 ? k + 1 - sides : k + 1;
      indices.push(k - sides, k, next, k - sides, next, next - sides);
    }
  }
  for (let i = 1; i < sides - 1; i++) indices.push(0, i, i + 1);
  const root = vertex(-.28, 0, 0, red);
  const fork = vertex(-.436, 0, 0, 0xffdb85);
  for (const sign of [-1, 1]) {
    const outer = vertex(-.52, .117 * sign, 0, cream);
    const rim = vertex(-.41, .085 * sign, 0, 0xff9254);
    indices.push(root, rim, outer, root, outer, fork);
    const fin = vertex(.125, -.017, .087 * sign, red);
    vertex(.03, -.045, .18 * sign, 0xffb874);
    vertex(-.044, -.058, .161 * sign, cream);
    vertex(.04, -.023, .075 * sign, red);
    indices.push(fin, fin + 1, fin + 2, fin, fin + 2, fin + 3);
    const eye = vertex(.248, .061, .059 * sign, 0x141c25);
    for (let j = 0; j < 8; j++) {
      const a = j * Math.PI * .25;
      vertex(.248 + .016 * Math.cos(a), .061 + .012 * Math.sin(a), (.059 - .012 * Math.sin(a)) * sign, 0x15191f);
      indices.push(eye, eye + j + 1, eye + 1 + (j + 1) % 8);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const SURFACE_PERIOD = 11.4;
const RISE_INTERVAL = SURFACE_PERIOD / 3;
const pondTime = (x, time) => time + (x < 0 ? 0 : RISE_INTERVAL / 2);

export function koiPosition(out, lake, index, time) {
  const [x, z, rx, rz] = lake;
  const phase = index * 2.09 + Math.sign(x) * 1.1;
  const t = time * (x < 0 ? .207 : -.184);
  const angle = phase + t + .23 * Math.sin(2.3 * t + phase);
  const radius = .32 + index * .135 + .09 * Math.sin(1.4 * t + phase);
  const rise = pondTime(x, time) / SURFACE_PERIOD - index / 3;
  return out.set(x + rx * Math.cos(angle) * radius,
    -.244 + .09 * Math.cos(rise * Math.PI * 2), z + rz * Math.sin(angle) * radius);
}

export function addKoi(scene, clock, lakes) {
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true });
  material.onBeforeCompile = shader => {
    shader.uniforms.swimTime = clock;
    shader.vertexShader = "uniform float swimTime;\n" + shader.vertexShader.replace(
      "#include <color_vertex>", `
        #include <color_vertex>
        // The gold variety has a continuous amber back, the others have red saddles.
        if (instanceColor.b < .2) vColor.rgb = mix(vec3(.98,.31,.016), vec3(1.,.72,.16), color.g);
        if (color.r < .07) vColor.rgb = color.rgb;
      `).replace(
      "#include <begin_vertex>", `
        #include <begin_vertex>
        float phase = instanceMatrix[3].x * .33 + instanceMatrix[3].z * .55;
        float tail = 1. - smoothstep(-.54, .22, position.x);
        float beat = swimTime * 5.3 + phase + .53 * sin(swimTime * 1.9 + phase);
        transformed.z += .117 * tail * tail * sin(beat - 3.8 * tail);
        transformed.y += .012 * sin(beat * .5) * smoothstep(.117, .17, abs(position.z));
      `);
  };
  const mesh = new THREE.InstancedMesh(koiGeometry(), material, LAKES.length * 3);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const fish = new THREE.Object3D();
  const next = new THREE.Vector3();
  const tint = new THREE.Color();
  for (let i = 0; i < mesh.count; i++) {
    mesh.setColorAt(i, tint.setHex([0xffc54e, 0xfffefa, 0xffedd5][i % 3]));
  }
  scene.add(mesh);
  function update(time) {
    for (let i = 0; i < mesh.count; i++) {
      const lake = LAKES[Math.floor(i / 3)];
      koiPosition(fish.position, lake, i % 3, time);
      koiPosition(next, lake, i % 3, time + .04).sub(fish.position).normalize();
      fish.rotation.y = Math.atan2(-next.z, next.x);
      fish.scale.setScalar(1.02 + (i % 3) * .14);
      // Pitch into the dive, keeping the upper tip of the forked tail under water.
      const clearance = (.012 - fish.position.y) / fish.scale.x;
      const minTilt = (.117 - clearance) / .52;
      fish.rotation.z = Math.asin(THREE.MathUtils.clamp(next.y, minTilt, .24));
      fish.updateMatrix();
      mesh.setMatrixAt(i, fish.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    // Freeze each ring's centre at the surfacing point; only the fish
    // moves on. The two ponds are half a beat apart.
    for (let i = 0; i < lakes.length; i++) {
      const lake = LAKES[i];
      const local = pondTime(lake[0], time);
      const age = local % RISE_INTERVAL;
      koiPosition(next, lake, Math.floor(local / RISE_INTERVAL) % 3, time - age);
      lakes[i].material.uniforms.uRise.value.set(next.x, next.z, age);
    }
  }
  return update;
}

export function floatLotuses(mesh) {
  const rest = mesh.instanceMatrix.array.slice();
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return time => {
    const m = mesh.instanceMatrix.array;
    for (let i = 0; i < mesh.count; i++) {
      const j = 16 * i + 12;
      const phase = rest[j] * 1.6 + rest[j + 2] * 2.7;
      m[j] = rest[j] + .032 * Math.sin(.71 * time + phase);
      m[j + 1] = rest[j + 1] + .009 * (1 + Math.sin(1.4 * time + phase));
      m[j + 2] = rest[j + 2] + .022 * Math.cos(.88 * time + phase);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
}
