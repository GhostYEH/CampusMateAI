import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { ACADEMY } from "../src/features/campus/academyMap.js";
import { CAMPUS_CLOCK_PHASES } from "../src/features/campus/campusClock.js";
import { STUDENT_MODELS } from "../src/features/campus/campusAssets.js";

const webRoot = new URL("../", import.meta.url);

test("every building and both student models are complete binary glTF assets", async () => {
  for (const name of [...ACADEMY.map(place => place.model), ...STUDENT_MODELS]) {
    const file = await readFile(new URL(`public/assets/campus/${name}.glb`, webRoot));
    assert.equal(file.toString("ascii", 0, 4), "glTF", name);
    assert.equal(file.readUInt32LE(4), 2, name);
    assert.equal(file.readUInt32LE(8), file.length, name);
    const manifest = JSON.parse(file.toString("utf8", 20, 20 + file.readUInt32LE(12)));
    assert.ok(manifest.meshes.length > 0, name);
    if (name === "char-student-01") {
      const clips = manifest.animations.map(clip => clip.name);
      for (const animation of ["idle", "walk", "run"]) assert.ok(clips.includes(animation));
    }
  }
});

test("homepage keeps a fixed living campus scene as its background", async () => {
  const [heroSource, homeSource] = await Promise.all([
    readFile(new URL("src/components/SylvaHomeHero.jsx", webRoot), "utf8"),
    readFile(new URL("src/pages/HomePage.jsx", webRoot), "utf8"),
  ]);

  assert.match(heroSource, /lazy\(\(\)\s*=>\s*import\(["']\.\/campus\/CampusIslandScene\.jsx["']\)\)/);
  assert.doesNotMatch(heroSource, /@designcodeio\/threeui\/components\/SylvaHero/);
  assert.doesNotMatch(heroSource, /<iframe/);
  assert.match(heroSource, /sylva-scene-background/);
  assert.match(heroSource, /CampusSceneFallback/);
  assert.match(heroSource, /requestAnimationFrame/);
  assert.match(heroSource, /prefers-reduced-motion/);
  assert.match(heroSource, /bulletin=\{bulletin\}/);
  assert.match(heroSource, /onNavigate=\{onNavigate\}/);
  assert.match(homeSource, /<SylvaHomeHero\b/);
  assert.match(homeSource, /bulletin=\{\{/);
  assert.match(homeSource, /id=["']campus-dashboard["']/);
  assert.match(homeSource, /<ClassicHome/);
});

test("homepage renders the immersive campus first screen", async () => {
  const homeSource = await readFile(new URL("src/pages/HomePage.jsx", webRoot), "utf8");
  const overviewSource = await readFile(new URL("src/pages/home/SylvaCampusOverview.jsx", webRoot), "utf8");

  assert.match(homeSource, /<section[^>]*className=["']home-stage["']/);
  assert.match(homeSource, /<SylvaCampusOverview\s+state=\{state\}[^>]*onNavigate=\{handleNavigate\}[^>]*\/>/);
  assert.match(overviewSource, /className=["']campus-hero-copy/);
  assert.match(overviewSource, /className=["']campus-stage-center["']/);
  assert.doesNotMatch(overviewSource, /campus-tour-dock|campus-shortcuts/);
  assert.match(overviewSource, /<CampusTimeControl\s*\/>/);
  assert.match(overviewSource, /campus-focus-bar/);
  const guide = await readFile(new URL("src/components/campus/CampusGuide.jsx", webRoot), "utf8");
  assert.match(guide, /tour \? CAMPUS_BUILDINGS : ACADEMY/);
  assert.doesNotMatch(overviewSource, /SylvaPriorityCard|SylvaScheduleCard|HomeLearningPulse/);
});

test("roadside boards expose the real schedule and priority state", async () => {
  const [boardsSource, homeSource] = await Promise.all([
    readFile(new URL("src/components/campus/CampusBoards.jsx", webRoot), "utf8"),
    readFile(new URL("src/pages/HomePage.jsx", webRoot), "utf8"),
  ]);

  assert.match(homeSource, /todayCourses:\s*state\.todayCourses/);
  assert.match(homeSource, /scheduleLoading:\s*state\.scheduleLoading/);
  assert.match(homeSource, /priorityItems:\s*state\.filteredDueItems/);
  assert.match(homeSource, /pendingCount:\s*state\.overviewMetrics\.pendingCount/);

  assert.match(boardsSource, /todayCourses\.slice\(0,\s*2\)/);
  assert.match(boardsSource, /priorityItems\.slice\(0,\s*2\)/);
  assert.match(boardsSource, /scheduleLoading/);
  assert.match(boardsSource, /deadlineLabel\(item\.due,\s*now\)/);
  assert.match(boardsSource, /今天没有排课/);
  assert.match(boardsSource, /没有临近截止事项/);
  assert.match(boardsSource, /onNavigate\?\.\(\s*["']\/profile\/academic["']/);
  assert.match(boardsSource, /onNavigate\?\.\(\s*["']\/tasks["']/);
});

test("the dashboard below changes responsibility instead of repeating the first screen", async () => {
  const classicSource = await readFile(new URL("src/pages/home/ClassicHome.jsx", webRoot), "utf8");
  const overviewSource = await readFile(new URL("src/pages/home/SylvaCampusOverview.jsx", webRoot), "utf8");

  // The first screen is the campus itself; the lower dashboard keeps the
  // deeper workbench instead of repeating schedule, priority and pulse cards.
  assert.doesNotMatch(overviewSource, /HomeLearningPulse|SylvaPriorityCard|SylvaScheduleCard/);
  assert.doesNotMatch(classicSource, /HomeLearningPulse/);
  assert.doesNotMatch(classicSource, /simple-priority-panel/);
  assert.doesNotMatch(classicSource, /HomeLearningCommand|HomeSchedulePanel|simple-home-command-stack|simple-home-grid|simple-quick-section/);
  assert.match(classicSource, /<HomeFooter fixedBrand>/);
});

test("the first screen keeps the campus full-bleed with floating editorial controls", async () => {
  const campusStyles = await readFile(new URL("src/styles/campus-home.css", webRoot), "utf8");

  assert.doesNotMatch(campusStyles, /grid-template-columns:\s*minmax\(300px/);
  assert.match(campusStyles, /\.sylva-campus-overview\s*\{/);
  assert.match(campusStyles, /\.campus-hero-copy\s*\{/);
  assert.match(campusStyles, /\.campus-stage-center\s*\{/);
  assert.match(campusStyles, /\.campus-focus-bar\s*\{/);
  assert.match(campusStyles, /\.campus-board-panel\s*\{/);
  assert.doesNotMatch(campusStyles, /campus-tour-dock|campus-shortcuts/);
  assert.match(campusStyles, /@media\s*\(max-width:\s*899px\)/);
});

test("each lighting phase has a complete map and a small radar image for fallback navigation", async () => {
  for (const { id } of CAMPUS_CLOCK_PHASES) {
    for (const suffix of ["", "-mini"]) {
      const path = `public/assets/campus/map/${id}${suffix}.webp`;
      const image = await readFile(new URL(path, webRoot));
      assert.equal(image.toString("ascii", 0, 4), "RIFF", path);
      assert.equal(image.toString("ascii", 8, 12), "WEBP", path);
      assert.equal(image.readUInt32LE(4) + 8, image.length, path);
    }
  }
});

test("the fixed background layer does not move or transform with scroll", async () => {
  const sylvaStyles = await readFile(new URL("src/styles/sylva-home.css", webRoot), "utf8");

  assert.match(sylvaStyles, /\.sylva-home-hero\.sylva-scene-background\s*,[^}]*\.shader-frame\s*\{[\s\S]*?position:\s*fixed/);
  assert.match(sylvaStyles, /inset:\s*0;/);
  assert.match(sylvaStyles, /100svh/);
  assert.match(sylvaStyles, /pointer-events:\s*none/);
  assert.doesNotMatch(sylvaStyles, /scrollY/);
});

test("shared navigation keeps its active state and capsule shape without backdrop filters", async () => {
  const navStyles = await readFile(new URL("src/styles/floating-layout.css", webRoot), "utf8");
  const studyStyles = await readFile(new URL("src/styles/study-summer.css", webRoot), "utf8");
  const controls = await readFile(new URL("src/styles/control-shapes.css", webRoot), "utf8");

  assert.match(controls, /\.floating-nav-glass, \.topbar-chrome-glass\)\s*\{[^}]*border-radius: 999px[^}]*backdrop-filter: none/);
  assert.match(navStyles, /--floating-nav-foreground:\s*#17304f/);
  assert.match(navStyles, /--floating-nav-active-foreground:\s*#073b70/);
  assert.match(navStyles, /background:\s*transparent/);
  assert.doesNotMatch(navStyles, /data-(?:ogui-tone|contrast)/);
  assert.doesNotMatch(navStyles, /--floating-nav-active-background/);
  assert.doesNotMatch(navStyles, /rgba\(34,\s*40,\s*31,\s*\.74\)/);
  assert.doesNotMatch(studyStyles, /\.app-layout\.study-mode \.floating-nav\s*\{[^}]*background/);
  assert.doesNotMatch(studyStyles, /\.app-layout\.study-mode \.floating-nav-button/);
});
