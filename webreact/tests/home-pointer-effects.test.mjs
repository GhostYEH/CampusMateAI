import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const webRoot = new URL("../", import.meta.url);

test("homepage sky follows the pointer locally instead of messaging an iframe", async () => {
  const [heroSource, pageSource, styles, sceneSource] = await Promise.all([
    readFile(new URL("src/components/SylvaHomeHero.jsx", webRoot), "utf8"),
    readFile(new URL("src/pages/HomePage.jsx", webRoot), "utf8"),
    readFile(new URL("src/styles/campus-home.css", webRoot), "utf8"),
    readFile(new URL("src/components/campus/CampusIslandScene.jsx", webRoot), "utf8"),
  ]);

  assert.match(heroSource, /requestAnimationFrame/);
  assert.match(heroSource, /--campus-pointer-x/);
  assert.doesNotMatch(heroSource, /postMessage|<iframe/);
  assert.match(pageSource, /<SylvaHomeHero\s*\/>/);
  assert.match(styles, /\.sylva-cursor-reactive::before\s*\{/);
  assert.match(styles, /var\(--campus-pointer-x/);
  assert.match(styles, /prefers-reduced-motion:\s*reduce/);
  // The island is a real canvas with its own orbit controls, not an iframe.
  assert.match(sceneSource, /<Canvas/);
  assert.match(sceneSource, /OrbitControls/);
});
