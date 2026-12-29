import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

const page = await read("../src/pages/ParityPages.jsx");
const styles = await read("../src/styles/campus-academics.css");

test("course books show the teaching details supplied by the server", () => {
  assert.match(page, /course\.teacher_name \|\| course\.teacher/);
  assert.match(page, /course\.name \|\| course\.title/);
  assert.match(page, /course\.semester/);
  assert.match(page, /course\.code/);
  assert.doesNotMatch(page, /MagicClassHome|api\.getMagicClassRecent|<AnimatedList/);
});

test("every book links to its encoded course id and the classroom remains reachable", () => {
  assert.match(page, /<Link key=\{course\.id\} className="course-volume"/);
  assert.match(page, /\/courses\/\$\{encodeURIComponent\(course\.id\)\}/);
  assert.match(page, /to="\/classroom"/);
});

test("keyboard focus opens the book cover like hover and long lists cap their entry delay", () => {
  assert.match(styles, /\.course-volume:is\(:hover,:focus-visible\) \.volume-cover\s*\{[^}]*rotateY/);
  assert.match(styles, /animation: card-arrival .*var\(--order\)/);
  assert.match(page, /"--order": Math.min\(index, 8\)/);
  assert.doesNotMatch(page, /onPointerMove|<canvas/);
});
