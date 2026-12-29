import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

const counselorPage = await read("../src/pages/CounselorPage.jsx");
const ripple = await read("../src/components/RippleDistortion.jsx");
const styles = await read("../src/styles/workshop.css");

test("the workshop uses the campus clock for the header ripple", () => {
  assert.match(counselorPage, /useCampusClock\(\)/);
  assert.match(counselorPage, /<RippleDistortion className="counselor-ripple"/);
  assert.match(counselorPage, /\/assets\/campus\/map\/\$\{phaseId\}\.webp/);
  assert.match(counselorPage, /enabled=\{!reduceMotion\}/);
  assert.match(ripple, /from ["']ogl["']/);
  assert.match(ripple, /RenderTarget/);
  assert.match(ripple, /pointermove/);
});

test("ripple distortion avoids unconditional and offscreen animation loops", () => {
  assert.match(ripple, /IntersectionObserver/);
  assert.match(ripple, /hasActiveWaves/);
  assert.match(ripple, /shouldContinue/);
  assert.doesNotMatch(ripple, /raf = requestAnimationFrame\(loop\); const delta/);
});

test("the workspace adapts to available desk width and shares its navigation with the other rooms", () => {
  assert.match(styles, /\.counselor-reference-grid\s*\{[^}]*grid-template-columns: minmax\([^)]+\) minmax\([^)]+\) minmax\([^)]+\)/);
  assert.match(styles, /@container workspace \(max-width: 1100px\)/);
  assert.doesNotMatch(styles, /\.topbar|\.sidebar|\.floating-nav/);
  assert.match(counselorPage, /aria-pressed=\{panel === key\}/);
  for (const panel of ["chat", "sessions", "companion"]) {
    assert.ok(styles.includes('[data-panel="' + panel + '"]'));
  }
  assert.match(counselorPage, /<DigitalHumanPanel/);
  assert.match(counselorPage, /policyDialog && <Modal/);
});
