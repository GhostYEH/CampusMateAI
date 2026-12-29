import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

const styles = await read("../src/styles.css");
const homeFooter = await read("../src/components/HomeFooter.jsx");
const particleText = await read("../src/components/ParticleText.jsx");
const classic = await read("../src/pages/home/ClassicHome.jsx");

test("the classic home still exposes retry, loading and the fixed brand footer", () => {
  assert.match(classic, /role="alert"/);
  assert.match(classic, /onReload\?\.\(\)/);
  assert.match(classic, /aria-busy="true"/);
  assert.match(classic, /<HomeFooter fixedBrand/);
});

test("the brand footer keeps its local particle canvas", () => {
  assert.match(homeFooter, /function HomeBrandCanvas\(\)/);
  assert.match(homeFooter, /<ParticleText/);
  assert.match(particleText, /ResizeObserver/);
  assert.match(particleText, /canvas\.addEventListener\("pointermove"/);
  assert.match(particleText, /<canvas ref=\{canvasRef\}/);
  assert.match(styles, /\.home-footer-brand\s*\{/);
});
