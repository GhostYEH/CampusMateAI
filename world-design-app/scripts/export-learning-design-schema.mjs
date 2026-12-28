import fs from 'node:fs';
import path from 'node:path';
import { LEARNING_DESIGN_SCHEMA } from '../lib/learning-design.js';
import { LEARNING_DESIGN_PLAN_SCHEMA, LEARNING_PLAN_V2_SCHEMA } from '../lib/schemas.js';

const contentDir = path.resolve(import.meta.dirname, '..', 'content');
fs.mkdirSync(contentDir, { recursive: true });

const files = [
  ['learning-design.schema.json', LEARNING_DESIGN_SCHEMA],
  ['learning-plan-design.schema.json', LEARNING_DESIGN_PLAN_SCHEMA],
  ['learning-plan-v2.schema.json', LEARNING_PLAN_V2_SCHEMA],
];

for (const [name, schema] of files) {
  fs.writeFileSync(path.join(contentDir, name), `${JSON.stringify(schema, null, 2)}\n`, 'utf8');
  console.log(`wrote content/${name}`);
}
