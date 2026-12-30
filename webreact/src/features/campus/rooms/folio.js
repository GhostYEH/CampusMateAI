import * as THREE from "three";
import { group, ivory, walnut } from "./roomKit.js";
import { circle, notebook, rule, text } from "./lettering.js";

function paper() {
  const canvas = document.createElement("canvas");
  canvas.width = 896;
  canvas.height = 536;
  const ctx = canvas.getContext("2d");
  const w = canvas.width, h = canvas.height;
  const shade = ctx.createLinearGradient(0, 0, w, 0);
  for (const [x, color] of [[0, "#d5be91"], [.08, "#f3e7c9"], [.44, "#f0e0bc"], [.5, "#967555"],
    [.56, "#eddeba"], [.93, "#f6ebce"], [1, "#d8c09c"]]) shade.addColorStop(x, color);
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.scale(1.01, .967);
  notebook(ctx, 887, 536);
  ctx.restore();
  ctx.fillStyle = "#e8d5ae";
  ctx.fillRect(589, 97, 269, 257);
  ctx.fillStyle = "#ad8962";
  ctx.fillRect(72, 38, 271, 55);
  text(ctx, "学 苑 藏 书", 207, 65, 31, "#4d3729", "center");
  const color = "#465550";
  for (const r of [64, 96, 104]) circle(ctx, 714, 224, r, color, 3);
  for (const x of [628, 714, 800]) rule(ctx, color, 2, x, 113, x, 334);
  rule(ctx, "#994530", 3, 612, 224, 714, 121, 816, 224, 714, 327, 612, 224);
  rule(ctx, color, 1.5, 603, 224, 829, 224);
  for (let i = 0; i < 2; i++) {
    ctx.strokeStyle = "#835a3d";
    ctx.lineWidth = 3;
    ctx.strokeRect(27 + i * 448, 24, 389, 489);
    text(ctx, i === 0 ? "34" : "35", 222 + i * 448, 482, 20, color, "center");
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export function folio(parent, kit) {
  const book = group(parent, 0, 1.599, .707);
  book.rotation.x = .69;
  const { box, animate } = kit;
  box(book, walnut, 0, -.117, 0, 2.482, .127, 1.494);
  for (const s of [-1, 1]) {
    box(book, "#64392d", s * .594, -.036, 0, 1.193, .06, 1.452);
    box(book, ivory, s * .571, .033, 0, 1.115, .101, 1.353);
    box(book, "#c59f77", s * .571, .045, .677, 1.094, .017, .012);
  }
  box(book, "#903630", -.322, .051, .728, .061, .021, .413);
  const map = paper();
  const width = 1.131, height = 1.355;
  const spread = new THREE.PlaneGeometry(width * 2, height, 48, 1);
  spread.rotateX(-Math.PI / 2);
  const points = spread.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const t = Math.abs(points.getX(i)) / width;
    points.setY(i, .098 + .073 * Math.sin(Math.PI * t));
  }
  spread.computeVertexNormals();
  const pages = new THREE.Mesh(spread, new THREE.MeshStandardMaterial({ map }));
  pages.receiveShadow = true;
  book.add(pages);

  // Hinge the sheet at the spine and curl its free edge during the turn.
  // Only a uniform changes per frame. The back of the leaf uses the left
  // page of the spread so the engraving is never shown back-to-front.
  const leaf = new THREE.PlaneGeometry(width, height, 24, 1);
  leaf.translate(width / 2, 0, 0);
  leaf.rotateX(-Math.PI / 2);
  const turn = { value: 0 };
  const stock = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: .87 });
  stock.onBeforeCompile = shader => {
    shader.uniforms.turn = turn;
    shader.vertexShader = "uniform float turn;\n" + shader.vertexShader
      .replace("#include <beginnormal_vertex>", `
        float bow = 0.073 + 0.12 * sin(turn);
        float arc = bow * sin(PI * uv.x);
        float slope = bow * PI * cos(PI * uv.x) / 1.131;
        float xAxis = cos(turn);
        float lift = sin(turn);
        float rise = arc * xAxis * xAxis;
        vec3 objectNormal = normalize(vec3(-lift - slope * xAxis * xAxis, xAxis, 0.0));`)
      .replace("#include <begin_vertex>", `
        vec3 transformed = vec3(position.x * xAxis - arc * lift,
          0.108 + position.x * lift + rise, position.z);`);
    shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
      vec2 pageUv = vec2(0.5 + vMapUv.x * (gl_FrontFacing ? 0.5 : -0.5), vMapUv.y);
      diffuseColor *= texture2D(map, pageUv);`);
  };
  const sheet = new THREE.Mesh(leaf, stock);
  book.add(sheet);
  animate(sheet, (node, time) => {
    const phase = (time + 1.15) % 11;
    const t = Math.min(1, phase / 2.84);
    turn.value = Math.PI * t * t * (3 - 2 * t);
    node.visible = t < 1;
  });
}
