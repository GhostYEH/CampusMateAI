import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const appShell = readFileSync(new URL("../src/components/AppShell.jsx", import.meta.url), "utf8");
const floatingNav = readFileSync(new URL("../src/components/FloatingNav/FloatingNav.jsx", import.meta.url), "utf8");
const preloadModule = new URL("../src/app/routePreload.js", import.meta.url);
const roomSource = readFileSync(new URL("../src/components/campus/CampusRoom.jsx", import.meta.url), "utf8");
const roomPreload = readFileSync(new URL("../src/features/campus/rooms/roomPreload.js", import.meta.url), "utf8");

test("primary navigation preloads the target route on pointer or keyboard intent", () => {
  assert.doesNotThrow(() => readFileSync(preloadModule, "utf8"));
  assert.match(appShell, /preloadRoute/);
  assert.match(appShell, /<FloatingNav[\s\S]*onIntent=\{preloadRoute\}/);
  assert.match(floatingNav, /onPointerOver/);
  assert.match(floatingNav, /onFocusCapture/);
  assert.match(floatingNav, /onIntent\?\.\(`\/\$\{item\.key\}`\)/);
});

test("global primary navigation does not sample or mutate scene contrast", () => {
  assert.doesNotMatch(floatingNav, /setInterval/);
  assert.doesNotMatch(floatingNav, /readPixels/);
  assert.doesNotMatch(floatingNav, /data-contrast|setAttribute\("data-contrast"/);
  assert.match(floatingNav, /floating-nav floating-nav--primary/);
});

test("the room renderer is deferred until a room is visited", () => {
  assert.doesNotMatch(appShell, /from "three"|Iridescence|Prism/);
  assert.match(appShell, /room \? <CampusRoom/);
  assert.match(roomSource, /preloadCampusRoom\(\)\.then/);
  assert.match(roomPreload, /import\("\.\/roomView\.js"\)/);
  assert.doesNotMatch(roomSource, /from "three"/);
});

test("failure to load the renderer leaves the scene's links and workspace mounted", () => {
  assert.match(roomSource, /\.catch\(fail\)/);
  assert.match(roomSource, /setStatus\("fallback"\)/);
  assert.match(roomSource, /controller\.abort\(\)/);
  assert.match(roomSource, /<Link .*className="room-pin"/);
  assert.match(roomSource, /className="room-workspace"/);
});
