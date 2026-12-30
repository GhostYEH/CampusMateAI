import * as THREE from "three";

// The twelve bevels share vertices with the six flat faces. Each corner
// needs three normals. Interpolation only rounds the bevels, leaving the
// lit faces flat even on a long, narrow window muntin.
export function joineryBox() {
  const position = [], normal = [], index = [], uv = [];
  for (let corner = 0; corner < 8; corner++) {
    for (let face = 0; face < 3; face++) {
      for (let axis = 0; axis < 3; axis++) {
        const s = corner & (1 << axis) ? 1 : -1;
        position.push(s * (face === axis ? .5 : .483));
        normal.push(face === axis ? s : 0);
      }
      // A negative U distinguishes joinery from ordinary revolved surfaces.
      uv.push(-1, 0);
    }
  }
  const point = i => new THREE.Vector3().fromArray(position, i * 3);
  function triangle(a, b, c) {
    const origin = point(a);
    const cross = point(b).sub(origin).cross(point(c).sub(origin));
    if (cross.dot(origin) > 0) index.push(a, b, c);
    else index.push(a, c, b);
  }
  function quad(a, b, c, d) {
    triangle(a, b, c);
    triangle(a, c, d);
  }
  for (let i = 0; i < 8; i++) {
    const start = i * 3;
    triangle(start, start + 1, start + 2);
    for (let axis = 0; axis < 3; axis++) {
      const j = (axis + 1) % 3, k = (axis + 2) % 3;
      if (!(i & (1 << axis))) {
        const end = (i | (1 << axis)) * 3;
        quad(start + j, start + k, end + k, end + j);
      }
      if ((i & (1 << j)) || (i & (1 << k))) continue;
      const b = (1 << j) * 3, c = (1 << k) * 3;
      const a = start + axis;
      quad(a, a + b, a + b + c, a + c);
    }
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  mesh.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  mesh.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  mesh.setIndex(index);
  return mesh;
}

// Pack the long grain and surface stipple into one small, repeatable swatch.
// Mipmaps prevent the fibres shimmering on the approach from the garden.
export function surfaceSample() {
  const size = 256, data = new Uint8Array(size * size * 2);
  let seed = 309;
  const noise = () => ((seed = Math.imul(seed, 16807) >>> 0) / 4294967296 - .5);
  const turn = Math.PI * 2 / size;
  const drift = Array.from({ length: size }, (_, x) => Math.sin(x * turn) + .31 * Math.sin(x * turn * 3 + .41));
  for (let y = 0; y < size; y++) {
    const grain = noise() * 36;
    for (let x = 0; x < size; x++) {
      const v = y * turn + drift[x] * (.051 + .021 * Math.sin(y * turn * 4));
      const ridge = Math.sin(v * 23 + 2 * Math.cos(7 * v));
      const i = (x + y * size) * 2;
      data[i] = 127 + 38 * ridge + 22 * Math.cos(v * 59) + grain + 43 * noise();
      data[i + 1] = 127 + 190 * noise() + 19 * Math.sin(v * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Set the radius in metres, capped by the thinnest dimension. The same
// vertex transform is used for the colour and shadow passes.
const bevel = `
  vec3 span = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  if (uv.x < 0.0) {
    float edge = min(0.016, min(min(span.x, span.y), span.z) * 0.19);
    transformed = sign(position) * (0.5 - edge * (1.0 - abs(normal)) / max(span, vec3(0.00001)));
  }
`;

export function shapeEdges(shader) {
  shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>" + bevel);
}

// Finish is chosen once per vertex from the campus palette. Keep fittings,
// planks and painted mouldings in the same instanced batch.
export function finishSurfaces(shader, brass, gold) {
  shapeEdges(shader);
  shader.uniforms.brassTint = { value: new THREE.Color(brass) };
  shader.uniforms.goldTint = { value: new THREE.Color(gold) };
  const varying = "varying vec2 vFinish;\n";
  shader.vertexShader = varying + "uniform vec3 brassTint, goldTint;\n" + shader.vertexShader.replace("#include <project_vertex>", `
    vec3 p = transformed * span;
    vec3 face = abs(normal);
    vec2 plane = face.x > 0.5 ? p.zy : face.y > 0.5 ? p.xz : p.xy;
    vec2 size = face.x > 0.5 ? span.zy : face.y > 0.5 ? span.xz : span.xy;
    if (size.x < size.y) plane = plane.yx;
    vMapUv = uv.x < 0.0 ? (plane + instanceMatrix[3].xy) * vec2(0.56, 1.34) : uv;
    vec3 pigment = instanceColor / max(instanceColor.r, 0.001);
    float warm = 1.0 - smoothstep(0.34, 0.54, pigment.b);
    float delta = min(distance(instanceColor, brassTint), distance(instanceColor, goldTint));
    float metal = 1.0 - step(0.001, delta);
    vFinish = vec2(warm * (1.0 - metal) * step(0.17, pigment.g), metal);
    #include <project_vertex>
  `);
  shader.fragmentShader = varying + shader.fragmentShader
    .replace("#include <map_fragment>", `
      vec2 surface = texture2D(map, vMapUv).rg - 0.5;
      diffuseColor.rgb *= 1.0 + surface.x * vFinish.x * 0.49 + surface.y * 0.135;
    `)
    .replace("#include <roughnessmap_fragment>", `
      float roughnessFactor = roughness - dot(vFinish, vec2(0.08, 0.39)) + surface.y * 0.13;
    `)
    .replace("#include <metalnessmap_fragment>", "float metalnessFactor = mix(metalness, 0.37, vFinish.y);");
}

// Curved, folded lamina. Its midrib and edges bend differently so the
// leaves read as thin silhouettes when viewed from above.
export function blade() {
  const points = [], indices = [];
  for (let i = 0; i <= 7; i++) {
    const t = i / 7;
    const width = Math.pow(Math.sin(t * Math.PI), .8) * .97 + .02;
    for (const side of [-1, 0, 1]) {
      points.push(side * width, t * 2 - 1, t * t + width * (side ? -.19 : .12));
    }
    if (i === 0) continue;
    for (let j = i * 3; j < i * 3 + 2; j++) indices.push(j - 3, j - 2, j, j, j - 2, j + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function cushionGeometry() {
  // A shallow seam runs around the shared perimeter of the two fabric
  // panels. Tuck the corners in instead of stretching a sphere over them.
  const geometry = new THREE.SphereGeometry(1, 48, 24);
  const pos = geometry.attributes.position;
  const rounded = v => Math.sign(v) * Math.pow(Math.abs(v), .526);
  for (let i = 0; i < pos.count; i++) {
    const u = rounded(pos.getX(i)), v = rounded(pos.getY(i)), w = rounded(pos.getZ(i));
    const pinch = Math.pow(Math.abs(u), 5) * Math.pow(Math.abs(v), 3);
    const tension = Math.sin(22 * u + 2 * v) * Math.pow(Math.abs(v), 5);
    pos.setXYZ(i, u, v, w * (1 - .19 * pinch) + .127 * tension);
  }
  geometry.computeVertexNormals();
  return geometry;
}
