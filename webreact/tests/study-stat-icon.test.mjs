import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const styles = await readFile(new URL("../src/styles/campus-workspace.css", import.meta.url), "utf8");

test("campus metric icons keep their SVG centered inside the icon tile", () => {
  const iconRule = styles.match(/\.stat-grid \.stat-icon\s*\{([^}]*)\}/)?.[1] || "";

  assert.match(iconRule, /display:\s*grid/);
  assert.match(iconRule, /place-items:\s*center/);
});
