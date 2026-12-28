import fs from 'node:fs';
import path from 'node:path';
import { GAME_DESIGN_DRAFT_SCHEMA, GAME_DESIGN_SCHEMA } from '../lib/game-design.js';

const contentDir = path.resolve(import.meta.dirname, '..', 'content');
fs.mkdirSync(contentDir, { recursive: true });

const files = [
  ['game-design.schema.json', GAME_DESIGN_SCHEMA],
  ['game-design-draft.schema.json', GAME_DESIGN_DRAFT_SCHEMA],
];

for (const [name, schema] of files) {
  fs.writeFileSync(path.join(contentDir, name), `${JSON.stringify(schema, null, 2)}\n`, 'utf8');
  console.log(`wrote content/${name}`);
}
