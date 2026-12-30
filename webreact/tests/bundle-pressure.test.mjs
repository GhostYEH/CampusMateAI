import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync, gunzipSync } from "node:zlib";
import { readFileSync, readdirSync } from "node:fs";
import { MODELS } from "../src/features/campus/gardenModels.js";
import { CAMPUS_CLOCK_PHASES } from "../src/features/campus/campusClock.js";
import { STUDY_SCENES } from "../src/features/study/scenes.js";
import { fileURLToPath } from "node:url";
import { build } from "vite";

// Inspect the actual production dependency graph, including transitive imports.
const { output } = await build({
  root: fileURLToPath(new URL("..", import.meta.url)),
  logLevel: "silent",
  build: { write: false },
});
const chunks = new Map(output.filter((item) => item.type === "chunk").map((item) => [item.fileName, item]));
const entry = output.find((item) => item.type === "chunk" && item.isEntry && item.name === "main");

function dependencies(root) {
  const visited = new Set();
  function visit(file) {
    if (visited.has(file)) return;
    visited.add(file);
    for (const child of chunks.get(file)?.imports || []) visit(child);
  }
  visit(root.fileName);
  return [...visited].map((file) => chunks.get(file)).filter(Boolean);
}

test("startup excludes login effects, route engines and classroom styles", () => {
  const startup = dependencies(entry);
  const modules = startup.flatMap((chunk) => Object.keys(chunk.modules));
  for (const fragment of ["node_modules/three/", "node_modules/@react-three/", "node_modules/ogl/", "node_modules/qrcode/", "/pages/LoginPage.jsx", "/components/AppShell.jsx", "/features/hewan/live.css", "/features/classroom/online.css", "/styles/home-classic.css", "/styles/button-effects.css"]) {
    assert.ok(!modules.some((id) => id.includes(fragment)), `startup unexpectedly loads ${fragment}`);
  }
});

test("startup stays within the measured JavaScript and CSS budgets", () => {
  const startup = dependencies(entry);
  const gzipBytes = startup.reduce((total, chunk) => total + gzipSync(chunk.code).length, 0);
  const cssFiles = new Set(startup.flatMap((chunk) => [...chunk.viteMetadata.importedCss]));
  const cssBytes = [...cssFiles].reduce((total, file) => total + Buffer.byteLength(output.find((item) => item.fileName === file).source), 0);
  assert.ok(gzipBytes < 120_000, `startup JavaScript gzip: ${gzipBytes} bytes`);
  assert.ok(cssBytes < 220_000, `startup CSS: ${cssBytes} bytes`);
});

test("each packed campus model is byte-identical to its GLB after decoding", () => {
  const packed = output.filter(item => item.type === "asset" && item.fileName.startsWith("assets/campus/") && item.fileName.endsWith(".bin"));
  let total = 0;
  for (const key of MODELS) {
    const files = packed.filter(item => item.fileName.startsWith(`assets/campus/${key}.`));
    assert.equal(files.length, 1, key);
    const raw = readFileSync(new URL(`../public/assets/campus/${key}.glb`, import.meta.url));
    const bytes = files[0].source;
    assert.deepEqual(gunzipSync(bytes), raw, key);
    total += bytes.byteLength;
  }
  assert.ok(total < 2_500_000, `campus transfer: ${total} bytes`);
});

test("the map phases and study selector account for every shipped background", () => {
  const assets = new URL("../public/assets/", import.meta.url);
  const maps = CAMPUS_CLOCK_PHASES.flatMap(({ id }) => [id + ".webp", id + "-mini.webp"]);
  const scenes = STUDY_SCENES.map(({ asset }) => asset.split("/").pop());
  assert.deepEqual(readdirSync(new URL("campus/map/", assets)).sort(), maps.sort());
  assert.deepEqual(readdirSync(new URL("study/", assets)).sort(), scenes.sort());
});

test("every campus scene module and room illustration belongs to the production app", () => {
  const modules = [...chunks.values()].flatMap(chunk => Object.keys(chunk.modules));
  const campus = new URL("../src/features/campus/", import.meta.url);
  for (const file of readdirSync(campus, { recursive: true })) {
    if (!/\.[cm]?[jt]sx?$/.test(file)) continue;
    const suffix = "/src/features/campus/" + file.replaceAll("\\", "/");
    assert.ok(modules.some(id => id.endsWith(suffix)), `unused campus module: ${file}`);
  }

  const css = modules.filter(id => id.endsWith(".css") && id.includes("/src/styles/"))
    .map(id => readFileSync(id, "utf8")).join("\n");
  const artwork = new URL("../src/styles/engravings/", import.meta.url);
  for (const file of readdirSync(artwork)) {
    assert.ok(css.includes(`./engravings/${file}`), `unused room illustration: ${file}`);
  }
});

test("production packs only the active campus inventory and preserves every guide motion", () => {
  const base = new URL("../public/assets/campus/", import.meta.url);
  const read = path => readFileSync(new URL(path, base));
  const files = [...MODELS].map(key => key + ".glb");
  files.push("map", "heyu", "leaf_sprays.svg", "teaching-hall.webp", "animated-characters-protagonists-LICENSE.txt");
  assert.deepEqual(readdirSync(base).sort(), files.sort());
  const { FileReferences: refs } = JSON.parse(read("heyu/Heyu.model3.json"));
  const entries = Object.entries(refs.Motions);
  const guide = [refs.Moc, ...refs.Textures, refs.DisplayInfo, "Heyu.model3.json", "Heyu.svg"];
  for (const [, clips] of entries) {
    assert.equal(clips.length, 1);
    guide.push(clips[0].File);
  }
  assert.deepEqual(readdirSync(new URL("heyu/", base)).sort(), guide.sort());
  const packs = output.filter(item => item.type === "asset" && item.fileName.startsWith("assets/campus/heyu/"));
  assert.equal(packs.length, 2);
  const unpack = name => gunzipSync(packs.find(item => item.fileName.startsWith("assets/campus/heyu/" + name + ".")).source);
  assert.deepEqual(unpack("Heyu"), read("heyu/" + refs.Moc));
  const clips = JSON.parse(unpack("motions"));
  assert.deepEqual(clips, Object.fromEntries(entries.map(([key, [clip]]) =>
    [key, JSON.parse(read("heyu/" + clip.File))])));
  assert.ok(packs.reduce((bytes, file) => bytes + file.source.length, 0) < 290_000);
});

test("navigation and room preloads do not import a renderer until needed", () => {
  const shell = [...chunks.values()].find(chunk => chunk.facadeModuleId?.endsWith("/components/AppShell.jsx"));
  const room = [...chunks.values()].find(chunk => chunk.facadeModuleId?.endsWith("/features/campus/rooms/roomView.js"));
  assert.ok(shell && room?.isDynamicEntry);
  const inventory = chunk => dependencies(chunk).flatMap(dep => Object.keys(dep.modules));
  assert.ok(!inventory(shell).some(id => /node_modules\/(?:three|@react-three)\//.test(id)));
  assert.ok(inventory(room).some(id => id.includes("node_modules/three/")));
  assert.ok(!inventory(room).some(id => id.includes("node_modules/@react-three/")));
});

test("each 3D scene loads only one copy of Three, including when the lab has its own release", () => {
  for (const file of ["gardenView.js", "roomView.js", "CampusIslandScene.jsx"]) {
    const chunk = [...chunks.values()].find(item => item.facadeModuleId?.endsWith("/" + file));
    assert.ok(chunk, file);
    const modules = dependencies(chunk).flatMap(dep => Object.keys(dep.modules));
    for (const part of ["three.core.js", "three.module.js"]) {
      const engines = modules.filter(id => id.endsWith("/three/build/" + part));
      assert.equal(engines.length, 1, file + " pulls " + engines.length + " copies of " + part);
    }
  }
});

test("the homepage shell does not fetch the separate 3D engine at startup", () => {
  const home = output.find((item) => item.type === "chunk" && Object.keys(item.modules).some((id) => id.endsWith("/pages/HomePage.jsx")));
  assert.ok(home, "homepage chunk exists");
  const modules = dependencies(home).flatMap((chunk) => Object.keys(chunk.modules));
  assert.ok(!modules.some((id) => id.includes("node_modules/three/") || id.includes("node_modules/@react-three/")));
});

test("password sign-in does not download the QR encoder", () => {
  const login = output.find((item) => item.type === "chunk" && item.facadeModuleId?.endsWith("/pages/LoginPage.jsx"));
  assert.ok(login, "login chunk exists");
  const modules = dependencies(login).flatMap((chunk) => Object.keys(chunk.modules));
  assert.ok(!modules.some((id) => id.includes("node_modules/qrcode/")));
});

test("the campus walk loads Three without the island's React renderer", () => {
  const walk = output.find((item) => item.type === "chunk" && Object.keys(item.modules).some((id) => id.endsWith("/features/campus/gardenView.js")));
  assert.ok(walk, "campus walk chunk exists");
  const modules = dependencies(walk).flatMap((chunk) => Object.keys(chunk.modules));
  assert.ok(modules.some((id) => id.includes("node_modules/three/")));
  assert.ok(!modules.some((id) => id.includes("node_modules/@react-three/")));
});

test("the campus island scene is a lazy chunk that owns the 3D engine", () => {
  const scene = output.find((item) => item.type === "chunk" && Object.keys(item.modules).some((id) => id.endsWith("/components/campus/CampusIslandScene.jsx")));
  assert.ok(scene, "campus scene chunk exists");
  assert.ok(scene.isDynamicEntry, "campus scene must be a dynamic entry");
  const modules = dependencies(scene).flatMap((chunk) => Object.keys(chunk.modules));
  assert.ok(modules.some((id) => id.includes("node_modules/three/")), "campus scene loads three");
  assert.ok(modules.some((id) => id.includes("node_modules/@react-three/fiber/")), "campus scene loads react-three-fiber");
});

test("the profile route no longer pulls the settings-only Three UI engine", () => {
  const profile = output.find((item) => item.type === "chunk" && item.facadeModuleId?.endsWith("/pages/ProfilePage.jsx"));
  assert.ok(profile, "profile chunk exists");
  const modules = dependencies(profile).flatMap((chunk) => Object.keys(chunk.modules));
  assert.ok(!modules.some((id) => id.includes("node_modules/three/") || id.includes("node_modules/@react-three/") || id.includes("node_modules/@designcodeio/threeui/")));
});

test("a direct classroom entry includes its progress and error styles", () => {
  const classroom = output.find((item) => item.type === "chunk" && item.facadeModuleId?.endsWith("/pages/HewanClassroomPage.jsx"));
  assert.ok(classroom, "classroom entry chunk exists");
  const cssFiles = new Set(dependencies(classroom).flatMap((chunk) => [...chunk.viteMetadata.importedCss]));
  const css = [...cssFiles].map((file) => output.find((item) => item.fileName === file).source).join("\n");
  assert.ok(css.includes(".hewan-classroom-status"), "cold entry includes its loading and error states");
});
