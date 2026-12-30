import * as THREE from "three";
import { brass, gold, group, ink, walnut, wood } from "./roomKit.js";

function crystal() {
  // A continuous turned profile with a narrow neck, rounded shoulders
  // and a flat seat inside each brass ferrule.
  const half = [[.045, 0], [.049, .045], [.089, .112], [.171, .203], [.363, .433],
    [.493, .591], [.608, .767], [.667, .918], [.673, 1.008], [.651, 1.073],
    [.592, 1.117], [.506, 1.142], [.421, 1.152]];
  const curve = new THREE.SplineCurve(half.map(([x, y]) => new THREE.Vector2(x, y)));
  const points = curve.getPoints(24);
  const profile = points.slice(1).reverse().map(p => new THREE.Vector2(p.x, -p.y)).concat(points);
  const geometry = new THREE.LatheGeometry(profile, 64);
  // Thin glass gets grazing reflections without a transmission render
  // target, a second camera or a second transparent pass.
  const material = new THREE.MeshPhongMaterial({
    color: "#add4d3", specular: "#fff9dd", shininess: 73, transparent: true, depthWrite: false, opacity: .118,
  });
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      vec3 eye = normalize(vViewPosition);
      float rim = pow(1.0 - abs(dot(eye, normal)), 2.6);
      vec3 ray = reflect(-eye, normal);
      float pane = smoothstep(0.965, 0.99, dot(ray, normalize(vec3(-0.87,0.23,0.19))));
      float glint = 0.65 * smoothstep(0.987, 0.996, dot(ray, normalize(vec3(0.97,0.24,-0.35))));
      float shine = max(pane, glint);
      outgoingLight += vec3(0.55,0.72,0.78) * (rim + shine);
      diffuseColor.a = min(0.77, opacity + rim * 0.7 + shine * 0.58);
      #include <opaque_fragment>
    `);
  };
  return new THREE.Mesh(geometry, material);
}

export function hourglass(p, kit, furniture) {
  const { box, post, rod, animate } = kit;
  for (const [y, width, depth, height, color] of [[.127, 3.663, 1.474, .179, walnut],
    [.243, 3.511, 1.386, .067, brass], [.363, 3.427, 1.351, .202, wood],
    [.494, 3.549, 1.427, .088, walnut]]) {
    box(p, color, 0, y, 0, width, height, depth);
  }
  const centre = 2.211;
  for (const s of [-1, 1]) {
    const x = s * 1.545;
    post(p, wood, x, 1.383, 0, .103, 1.697);
    for (const h of [.612, .792, 2.019]) post(p, brass, x, h, 0, .141, .086);
    post(p, brass, x, centre, 0, .196, .278).rotation.z = Math.PI / 2;
    post(p, ink, x, centre, .169, .101, .051).rotation.x = Math.PI / 2;
    post(p, gold, x, centre, .204, .062, .035).rotation.x = Math.PI / 2;
    furniture.plant(p, 1.98 * s, 0, -.494, 1.088);
  }
  const cage = group(p, 0, centre, 0);
  cage.add(crystal());
  for (const s of [-1, 1]) {
    for (const [r, y, h, c] of [[.578, 1.133, .052, brass], [.749, 1.183, .067, walnut],
      [.858, 1.257, .089, wood], [.882, 1.311, .032, brass]]) {
      post(cage, c, 0, y * s, 0, r, h);
    }
    post(cage, brass, s * 1.122, 0, 0, .05, .937).rotation.z = Math.PI / 2;
    for (const z of [-.349, .349]) {
      const x = s * .715;
      post(cage, brass, x, 0, z, .024, 2.485);
      rod(cage, brass, [x, 0, z], [.839 * s, 0, 0], .021);
      for (const y of [-1.124, 1.124]) post(cage, gold, x, y, z, .057, .144);
    }
  }
  const upper = post(cage, "#d9a559", 0, .38, 0, 1, 1, "cone");
  upper.rotation.z = Math.PI;
  const heap = post(cage, "#d9a559", 0, -.772, 0, 1, 1, "cone");
  const fall = post(cage, "#ffdc90", 0, -.299, 0, .014, .714);
  // The cone volumes scale with the cube of their linear dimensions.
  // Keep the trickle attached to the pile and stop it during the turn.
  animate(cage, (node, t) => {
    const seconds = (t + 7) % 43;
    const turn = Math.max(0, (seconds - 41) / 2);
    const part = Math.min(1, seconds / 41);
    const left = Math.cbrt(1 - part), received = Math.cbrt(part);
    const roll = turn * turn * (3 - 2 * turn);
    node.rotation.z = Math.PI * roll;
    const level = .636 * left;
    upper.visible = left > 0;
    upper.scale.set(.519 * left, level, .519 * left);
    upper.position.y = level / 2;
    // As the bulb tips up, the collected sand slides down to its neck.
    // The filled lower cone meets the next upper cone in world space.
    const slide = Math.max(0, roll * 2 - 1);
    const height = (.503 + .133 * slide) * received;
    const r = (.582 - .063 * slide) * received;
    heap.scale.set(r, height, r);
    heap.position.y = (-1.095 + height / 2) * (1 - slide) - height / 2 * slide;
    fall.visible = turn === 0;
    fall.scale.y = .006 + 1.095 - height;
    fall.position.y = .003 - fall.scale.y / 2;
  }, upper, heap, fall);
}
