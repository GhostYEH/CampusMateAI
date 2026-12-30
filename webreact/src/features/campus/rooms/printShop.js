import * as THREE from "three";

// Stationery, labels and dials all use the same physical resolution. Rasterise
// once, then bake the fixed planes into one lit atlas with a two-pixel gutter.
// The callback draws in hundredths of a metre regardless of device resolution.
export function printShop(root) {
  const sheets = [];
  const density = 224;
  function plate(parent, x, y, z, width, height, draw) {
    const mount = new THREE.Object3D();
    mount.position.set(x, y, z);
    parent.add(mount);
    sheets.push({
      mount, draw, width, height,
      w: Math.ceil(density * width), h: Math.ceil(density * height),
    });
    return mount;
  }
  function bind() {
    if (!sheets.length) return;
    sheets.sort((a, b) => b.h - a.h);
    const canvas = document.createElement("canvas");
    const wrap = Math.max(1024, ...sheets.map(s => s.w + 4));
    let x = 0, y = 0, right = 0, bottom = 0;
    for (const sheet of sheets) {
      if (x + sheet.w + 4 > wrap) {
        y = bottom;
        x = 0;
      }
      sheet.x = x + 2;
      sheet.y = y + 2;
      x += sheet.w + 4;
      right = Math.max(right, x);
      bottom = Math.max(bottom, y + sheet.h + 4);
    }
    canvas.width = right;
    canvas.height = bottom;
    const ctx = canvas.getContext("2d");
    root.updateMatrixWorld(true);
    const inverse = root.matrixWorld.clone().invert();
    const matrix = new THREE.Matrix4();
    const normal = new THREE.Vector3();
    const point = new THREE.Vector3();
    const position = [], normals = [], uv = [], indices = [];
    for (const { mount, draw, width, height, x, y, w, h } of sheets) {
      ctx.save();
      ctx.translate(x, y);
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.clip();
      ctx.scale(w / (width * 100), h / (height * 100));
      draw(ctx, width * 100, height * 100);
      ctx.restore();
      matrix.multiplyMatrices(inverse, mount.matrixWorld);
      normal.set(0, 0, 1).transformDirection(matrix);
      const i = position.length / 3;
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        point.set((u - .5) * width, (v - .5) * height, 0).applyMatrix4(matrix);
        position.push(...point);
        normals.push(...normal);
        uv.push((x + u * w) / right, 1 - (y + (1 - v) * h) / bottom);
      }
      indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
      mount.removeFromParent();
    }
    sheets.length = 0;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const material = new THREE.MeshStandardMaterial({ map, roughness: .84, alphaTest: .32 });
    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(indices);
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  return { plate, bind };
}
