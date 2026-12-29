import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

const profile = await read("../src/pages/ProfilePage.jsx");
const styles = await read("../src/styles/profile.css");
const profileSections = await read("../src/pages/ProfileSecondaryPage.jsx");

test("the bedroom banner shares its map with the current campus phase", () => {
  assert.match(profile, /className="profile-banner-art" aria-hidden="true"/);
  assert.match(styles, /\.profile-banner-art\s*\{[^}]*var\(--room-atlas\)/);
  assert.doesNotMatch(styles, /backdrop-filter|url\(http/);
});

test("all four secondary profile routes remain navigable with an accessible current item", () => {
  for (const key of ["favorites", "learning", "id-card", "files"]) {
    assert.ok(profile.includes('/profile/' + key));
    assert.ok(profileSections.includes(key));
  }
  assert.match(profileSections, /aria-current=\{active === key \? "page" : undefined\}/);
  assert.match(profileSections, /navigator\.clipboard\.writeText\(profile\.student_number\)/);
  assert.match(profileSections, /role="status"/);
});
