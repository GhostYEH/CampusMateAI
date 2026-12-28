import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCENE_DESIGN_SCHEMA, SCENE_DESIGN_DRAFT_SCHEMA } from '../lib/scene-design.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const [file, title, schema] of [
  ['scene-design.schema.json', 'SceneDesignSpec', SCENE_DESIGN_SCHEMA],
  ['scene-design-draft.schema.json', 'SceneDesignDraft', SCENE_DESIGN_DRAFT_SCHEMA],
]) {
  const target = path.join(root, 'content', file);
  const document = { $schema: 'https://json-schema.org/draft/2020-12/schema', title, ...schema };
  fs.writeFileSync(target, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
  console.log(`wrote content/${file}`);
}
