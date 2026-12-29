"""Refresh the campus map WebPs after editing the garden or its GLBs.
Use --hall to render the classroom's direct-entry background instead.

Run python scripts/render-campus-map.py [--output DIR] from webreact with
npm dependencies, Python Playwright and Chromium installed. This offline
artwork step uses the same scene as the homepage and needs no dev server.
"""

import argparse
import base64
import os
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "public" / "assets" / "campus"
ORIGIN = "http://campus.test/"
PAGE = """<!doctype html><script type="importmap">{"imports":{
  "three": "/node_modules/three/build/three.module.js",
  "three/addons/": "/node_modules/three/examples/jsm/"
}}</script>"""

RENDER = """
async hall => {
  const THREE = await import("three");
  const { buildGarden } = await import("/src/features/campus/gardenScene.js");
  const { ACADEMY, LAMPS, SPAWN } = await import("/src/features/campus/academyMap.js");
  const garden = await buildGarden();
  const { scene, student, sun } = garden;
  student.visible = false;
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  if (hall) {
    const { TEACHING_VIEW: view } = await import("/src/features/campus/teachingHall.js");
    const gate = ACADEMY.find(place => place.id === "teaching");
    const camera = new THREE.PerspectiveCamera(view.fov, 16 / 9, .15, 130);
    camera.position.set(gate.x - gate.sin * view.depth, view.eye, gate.z - gate.cos * view.depth);
    camera.rotation.set(view.tilt, gate.angle, 0, "YXZ");
    camera.updateMatrixWorld();
    renderer.setSize(1920, 1080);
    renderer.toneMappingExposure = garden.setLight(.28);
    garden.updateAmbient(3, true, gate.door, camera);
    renderer.render(scene, camera);
    return { "teaching-hall.webp": renderer.domElement.toDataURL("image/webp", .91) };
  }


  // Match AcademyRadar's XZ viewBox. Compensate for the camera tilt so a
  // metre on the ground occupies the same number of pixels along both axes.
  const width = 56, height = 50, centerZ = 8, tilt = .44;
  const half = height / (2 * Math.hypot(1, tilt));
  const camera = new THREE.OrthographicCamera(-width / 2, width / 2, half, -half, .01, 130);
  camera.position.set(0, 52, centerZ + 52 * tilt);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, centerZ);
  camera.updateMatrixWorld();
  const density = 20;
  renderer.setSize(width * density * 2, height * density * 2);

  // Keep entrance lights visible even at thumbnail size.
  const halo = document.createElement("canvas");
  halo.width = halo.height = 128;
  const brush = halo.getContext("2d");
  const glow = brush.createRadialGradient(64, 64, 0, 64, 64, 64);
  glow.addColorStop(0, "#fffbd2");
  glow.addColorStop(.07, "#fff8bc");
  glow.addColorStop(.14, "#ffc655dc");
  glow.addColorStop(.3, "#ff9c31a0");
  glow.addColorStop(.58, "#ff7a1440");
  glow.addColorStop(1, "#ff702000");
  brush.fillStyle = glow;
  brush.fillRect(0, 0, 128, 128);
  const light = new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(halo), depthTest: false, depthWrite: false,
    transparent: true, toneMapped: false,
  });
  const doors = ACADEMY.map(place => [...place.door, 5.2]);
  for (const [x, z, size] of [...LAMPS, ...doors, [-2.7, 26], [2.7, 26]]) {
    const lamp = new THREE.Sprite(light);
    lamp.position.set(x, size ? .4 : 2.57, z);
    lamp.scale.setScalar(size || 4.1);
    lamp.renderOrder = 500;
    scene.add(lamp);
  }

  const images = {};
  const phases = { day: [.28, 1.04], dawn: [.04, 1.18], night: [.69, 2.02], dusk: [.485, 1.37] };
  for (const [phase, [progress, exposure]] of Object.entries(phases)) {
    garden.setLight(progress);
    scene.fog.near = 90;
    scene.fog.far = 150;
    light.opacity = garden.night.value * .95;
    sun.shadow.intensity = .76;
    renderer.toneMappingExposure = exposure;
    garden.updateAmbient(3, true, SPAWN, camera);
    renderer.render(scene, camera);
    for (const [suffix, scale] of [["", density], ["-mini", 6]]) {
      const atlas = document.createElement("canvas");
      atlas.width = width * scale;
      atlas.height = height * scale;
      const ctx = atlas.getContext("2d", { alpha: false });
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(renderer.domElement, 0, 0, atlas.width, atlas.height);
      images[phase + suffix + ".webp"] = atlas.toDataURL("image/webp", .79);
    }
  }
  return images;
}
"""


def serve_local(route):
    url = route.request.url
    if url == ORIGIN:
        return route.fulfill(content_type="text/html", body=PAGE)
    if not url.startswith(ORIGIN):
        return route.abort()
    name = url[len(ORIGIN):]
    path = ROOT / ("public" if name.startswith("assets/") else "") / name
    if not path.is_file():
        return route.fulfill(status=404)
    route.fulfill(path=path, content_type="application/javascript" if path.suffix == ".js" else None)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--hall", action="store_true")
    args = parser.parse_args()
    output = args.output or (ASSETS if args.hall else ASSETS / "map")
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path=os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH"),
            args=["--enable-unsafe-swiftshader"],
        )
        page = browser.new_page()
        page.route("**/*", serve_local)
        page.goto(ORIGIN)
        images = page.evaluate(RENDER, args.hall)
        browser.close()
    output.mkdir(parents=True, exist_ok=True)
    for name, data in images.items():
        (output / name).write_bytes(base64.b64decode(data.split(",", 1)[1]))


if __name__ == "__main__":
    main()
