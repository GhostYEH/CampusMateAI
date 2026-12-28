/** 开发期：输出六夹具 × 六模板评分矩阵。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { selectTemplate } from '../template-selector.mjs';

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const slugs = fs.readdirSync(FIX).filter((d) => fs.existsSync(path.join(FIX, d, 'course-spec.json')));
for (const slug of slugs) {
  const spec = JSON.parse(fs.readFileSync(path.join(FIX, slug, 'course-spec.json'), 'utf8'));
  const sel = selectTemplate(spec);
  console.log(`\n== ${slug} (${spec.subjectArea}) -> ${sel.selected} confidence=${sel.confidence} overflow=${sel.overflow}`);
  for (const s of sel.scores) {
    const dim = s.dimensions;
    console.log(`  ${s.templateId.padEnd(18)} total=${s.total.toFixed(3)} subj=${dim.subjectFit.toFixed(2)} act=${dim.activityFit.toFixed(2)} exp=${dim.experimentNeed.toFixed(2)} spa=${dim.spatialExpression.toFixed(2)} int=${dim.interactionFit.toFixed(2)} cap=${dim.capacityFit.toFixed(2)} ast=${dim.assetAvailability.toFixed(2)}`);
  }
}
