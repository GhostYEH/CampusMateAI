import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

const webRoot = new URL("../", import.meta.url);

const requiredAssets = Object.freeze([
  ["public/landing-pages/inner-green-assets/three.min.js", "8a5f7249903b54d30f79f708699d2fed2d6a1d0741a4cd41377d1f01bb5a2271"],
  ["public/landing-pages/inner-green-assets/card-ecostove.jpg", "70ce084084902bc502f00c366405b661ecdff90dee95d363b36a6e146829e433"],
  ["public/landing-pages/inner-green-assets/card-ethos.jpg", "337627390f499b3ae272cec9e2f83c817694a82f42e1aa10a7b26a2c7d679dff"],
  ["public/landing-pages/inner-green-assets/lexend-latin.woff2", "1ec8f6ee2750554b4bc59ff0b507d316a82a7ba37e0e5bebc41d3bd9b9faad46"],
]);

test("Sylva homepage keeps every registered runtime asset byte-exact", async () => {
  for (const [path, expectedHash] of requiredAssets) {
    const contents = await readFile(new URL(path, webRoot));
    assert.equal(createHash("sha256").update(contents).digest("hex"), expectedHash, path);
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
  assert.match(overviewSource, /className=["']campus-tour-dock["']/);
  assert.match(overviewSource, /<CampusTimeControl\s*\/>/);
  assert.match(overviewSource, /campus-focus-bar/);
  assert.match(overviewSource, /CAMPUS_BUILDINGS\.map/);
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
  assert.match(campusStyles, /\.campus-tour-dock\s*\{/);
  assert.match(campusStyles, /@media\s*\(max-width:\s*899px\)/);
});

test("the Sylva scene hides its editorial layer and keeps only the living scene", async () => {
  const sceneSource = await readFile(new URL("public/landing-pages/inner-green-3d.html", webRoot), "utf8");

  assert.match(sceneSource, /html\.bg-only/);
  assert.match(sceneSource, /\.headline/);
  assert.match(sceneSource, /\.card/);
  assert.match(sceneSource, /\.stat/);
  assert.doesNotMatch(sceneSource, /<div class="dock-wrap">/);
  assert.doesNotMatch(sceneSource, /initDock\(\);/);
});

test("the fixed background layer does not move or transform with scroll", async () => {
  const sylvaStyles = await readFile(new URL("src/styles/sylva-home.css", webRoot), "utf8");

  assert.match(sylvaStyles, /\.sylva-home-hero\.sylva-scene-background\s*,[^}]*\.shader-frame\s*\{[\s\S]*?position:\s*fixed/);
  assert.match(sylvaStyles, /inset:\s*0;/);
  assert.match(sylvaStyles, /100svh/);
  assert.match(sylvaStyles, /pointer-events:\s*none/);
  assert.doesNotMatch(sylvaStyles, /scrollY/);
});

test("global navigation keeps one liquid-glass state system across page scenes", async () => {
  const navStyles = await readFile(new URL("src/styles/floating-layout.css", webRoot), "utf8");
  const studyStyles = await readFile(new URL("src/styles/study-summer.css", webRoot), "utf8");

  assert.match(navStyles, /--floating-nav-foreground:\s*#17304f/);
  assert.match(navStyles, /--floating-nav-active-foreground:\s*#073b70/);
  assert.match(navStyles, /background:\s*transparent/);
  assert.doesNotMatch(navStyles, /data-(?:ogui-tone|contrast)/);
  assert.doesNotMatch(navStyles, /--floating-nav-active-background/);
  assert.doesNotMatch(navStyles, /rgba\(34,\s*40,\s*31,\s*\.74\)/);
  assert.doesNotMatch(studyStyles, /\.app-layout\.study-mode \.floating-nav\s*\{[^}]*background/);
  assert.doesNotMatch(studyStyles, /\.app-layout\.study-mode \.floating-nav-button/);
});
