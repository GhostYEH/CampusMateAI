import {readdirSync} from "node:fs";
import {join, extname} from "node:path";
import {fileURLToPath} from "node:url";
import {browserTest} from "../../iot-lab/test/browser.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const models = join(root, "src/features/inquiry");
const mp = join(root, "node_modules/@mediapipe/tasks-vision");
const assets = new Map([["/mp.js", join(mp, "vision_bundle.mjs")]]);
for (const name of readdirSync(join(mp, "wasm"))) assets.set("/wasm/" + name, join(mp, "wasm", name));
for (const name of readdirSync(models)) {
  if (/\.(js|task|tflite)$/.test(name)) assets.set("/" + name, join(models, name));
}

const mime = {
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".mp4": "video/mp4",
  ".wasm": "application/wasm", ".mjs": "text/javascript", ".js": "text/javascript",
};

// No listener or camera. Playwright supplies only the indexed inputs and local assets.
export function withVisionBrowser(inputs, run) {
  const origin = "http://127.0.0.1:15174";
  return browserTest({close: async () => {}}, async page => {
    await page.context().route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || route.request().method() !== "GET") return route.abort();
      if (url.pathname === "/") return route.fulfill({body: "<!doctype html><title>Local vision</title>", contentType: "text/html"});
      const match = url.pathname.match(/^\/frame\/(\d+)$/);
      const path = match ? inputs[Number(match[1])]?.path : assets.get(url.pathname);
      if (!path) return route.abort();
      return route.fulfill({path, contentType: mime[extname(path).toLowerCase()] || "application/octet-stream"});
    });
    await page.goto(origin);
    await run(page);
  }, {serviceWorkers: "block"});
}
