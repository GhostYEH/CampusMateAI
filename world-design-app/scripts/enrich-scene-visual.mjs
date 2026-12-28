import fs from 'node:fs';
import path from 'node:path';
import { applyVisualAssetSlots, curateSceneComposition, buildVisualPlan } from '../lib/scene-visual.js';

const root = path.resolve(import.meta.dirname, '..');
const subjects = ['matrix', 'physics', 'chemistry', 'history', 'programming', 'language'];
const boardThemes = new Set(['math-lab', 'history-archive', 'programming-studio', 'language-theater']);
const report = [];

for (const key of subjects) {
  const file = path.join(root, 'public/game/specs', `scene-${key}.json`);
  const spec = JSON.parse(fs.readFileSync(file, 'utf8'));
  const originalCount = spec.scene?.composition?.entities?.length ?? 0;
  let scene = curateSceneComposition({ ...spec.scene, title: spec.title });
  let visual = buildVisualPlan({ ...scene, title: spec.title });
  if (boardThemes.has(visual.themeId) && scene.composition?.layout?.focal) {
    scene.composition.layout.focal.position = [0, 1.35, -5.1];
    const widthByTheme = { 'math-lab': 8.5, 'history-archive': 8, 'programming-studio': 8, 'language-theater': 9.5 };
    scene.composition.layout.focal.size = [widthByTheme[visual.themeId] ?? 8, 3.2, 0.14];
  }
  if (visual.themeId === 'language-theater') {
    const byId = new Map(scene.composition.entities.map((entity) => [entity.entityId, entity]));
    for (const node of scene.composition.layout.nodes ?? []) {
      const entity = byId.get(node.entityId);
      if (!entity || entity.category !== 'interactive') continue;
      const [x, y, z] = node.position;
      if (Math.abs(x) < 5.2 && z < -1.7) {
        const next = [x >= 0 ? 5.5 : -5.5, y, z];
        entity.position = next;
        node.position = next;
      }
    }
  } else if (visual.themeId === 'physics-lab') {
    scene.composition.layout.focal.position = [0, 0.4, -4.2];
    scene.composition.layout.focal.size = [4.4, 3.2, 3.2];
  } else if (visual.themeId === 'chemistry-lab') {
    scene.composition.layout.focal.position = [0, 0.35, -4.35];
    scene.composition.layout.focal.size = [4.0, 3.0, 3.2];
  }
  if (!boardThemes.has(visual.themeId) && scene.composition?.layout?.focal) {
    // The apparatus is a wide teaching object; keep the rear task gates out
    // of its screen-space silhouette.
    const focalZ = scene.composition.layout.focal.position?.[2] ?? -4.5;
    const byId = new Map(scene.composition.entities.map((entity) => [entity.entityId, entity]));
    for (const node of scene.composition.layout.nodes ?? []) {
      const entity = byId.get(node.entityId);
      if (!entity || entity.category !== 'interactive') continue;
      const [x, y, z] = node.position;
      if (Math.abs(x) < 2.6 && z > focalZ + 0.4 && z < focalZ + 3.4) {
        const next = [x >= 0 ? 3.4 : -3.4, y, z];
        entity.position = next;
        node.position = next;
      }
    }
  }
  visual = buildVisualPlan({ ...scene, title: spec.title });
  applyVisualAssetSlots(scene.composition, visual);
  // Palette comes from the visual theme so the runtime lights, HUD and
  // procedural materials read as one designed environment rather than a
  // generic studio with recoloured trim.
  if (visual.palette && typeof visual.palette === 'object') {
    scene.palette = [
      visual.palette.background,
      visual.palette.floor,
      visual.palette.primary,
      visual.palette.accent,
      visual.palette.soft,
    ].filter(Boolean);
  }
  scene.composition.layout.visual = visual;
  scene.visual = visual;
  spec.scene = scene;
  spec.visualPlan = visual;
  fs.writeFileSync(file, `${JSON.stringify(spec, null, 2)}\n`);
  report.push({
    subject: key,
    file: path.relative(root, file),
    themeId: visual.themeId,
    entitiesBefore: originalCount,
    entitiesAfter: scene.composition.entities.length,
    focal: scene.composition.layout.focal,
    ok: visual.ok,
    failing: visual.checks.filter((check) => !check.ok).map((check) => check.code),
    assetPlan: visual.assetPlan,
  });
  console.log(key, visual.themeId, `${originalCount}→${scene.composition.entities.length}`, visual.ok ? 'ok' : visual.checks.filter((c) => !c.ok).map((c) => c.code));
}
fs.writeFileSync(path.join(root, 'data/scene-visual-enrich-report.json'), `${JSON.stringify({ generatedAt: new Date().toISOString(), report }, null, 2)}\n`);
