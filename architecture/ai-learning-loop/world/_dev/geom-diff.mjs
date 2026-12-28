import path from 'node:path';
import { readJson } from '../../../world-generation/tools/lib/util.mjs';
import { listTemplates } from '../template-selector.mjs';
import { specializeWorldSpec } from '../specializer.mjs';

const courseSpec = readJson(process.argv[2]);
const tplId = process.argv[3];
const tpl = listTemplates().find((t) => t.templateId === tplId);
const source = readJson(tpl.sourceSpecPath);
const { report } = specializeWorldSpec(source, courseSpec, null, { worldId: 'world.x', chapterId: 'chap.x' });
console.log('invariant=', report.geometryInvariant, 'compared=', report.comparedFieldCount);
for (const d of report.differences) console.log(JSON.stringify(d));
