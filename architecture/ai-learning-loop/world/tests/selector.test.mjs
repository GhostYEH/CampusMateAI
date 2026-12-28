/**
 * 模板选择器测试：六 fixture 各命中一个模板；评分矩阵七维完整；理由引用课程字段。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { selectTemplate } from '../template-selector.mjs';

const FIX_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');

const EXPECTED = {
  literature: 'tpl.academy',
  'modern-history': 'tpl.historic',
  'organic-chemistry': 'tpl.laboratory',
  ecosystem: 'tpl.nature',
  algorithms: 'tpl.nexus',
  mechatronics: 'tpl.workshop',
};

const DIMENSIONS = ['subjectFit', 'activityFit', 'experimentNeed', 'spatialExpression', 'interactionFit', 'capacityFit', 'assetAvailability'];

function loadFixture(slug) {
  const spec = JSON.parse(fs.readFileSync(path.join(FIX_DIR, slug, 'course-spec.json'), 'utf8'));
  return spec;
}

test('六个 fixture 分别命中六个不同模板', () => {
  const selected = {};
  for (const [slug, tpl] of Object.entries(EXPECTED)) {
    const sel = selectTemplate(loadFixture(slug));
    selected[slug] = sel.selected;
    assert.equal(sel.selected, tpl, `${slug} 应命中 ${tpl}`);
  }
  const unique = new Set(Object.values(selected));
  assert.equal(unique.size, 6, '六个模板应被各命中一次');
});

test('评分矩阵：六行 × 七维 + total + confidence 完整', () => {
  for (const slug of Object.keys(EXPECTED)) {
    const sel = selectTemplate(loadFixture(slug));
    assert.equal(sel.scores.length, 6, `${slug} 应对六个模板评分`);
    for (const row of sel.scores) {
      for (const dim of DIMENSIONS) {
        assert.ok(typeof row.dimensions[dim] === 'number', `${slug}/${row.templateId} 缺维度 ${dim}`);
        assert.ok(row.dimensions[dim] >= 0 && row.dimensions[dim] <= 1, `${dim} 应在 0–1`);
      }
      assert.ok(row.total >= 0 && row.total <= 1);
    }
    assert.ok(sel.confidence >= 0 && sel.confidence <= 1);
    assert.ok(typeof sel.needsUserConfirmation === 'boolean');
    // 容量字段完整
    const cap = sel.capacity;
    for (const k of ['knowledgeSlots', 'slotCapacity', 'totalCapacity', 'requiredSlots', 'requiredPoints', 'overflowPoints']) {
      assert.ok(k in cap, `capacity 缺 ${k}`);
    }
  }
});

test('理由条目引用课程具体字段（subjectArea / 知识点数量等）', () => {
  const spec = loadFixture('organic-chemistry');
  const sel = selectTemplate(spec);
  assert.ok(sel.rationale.length >= 5);
  const joined = sel.rationale.join('\n');
  assert.ok(joined.includes(`subjectArea=${spec.subjectArea}`), '理由应引用 subjectArea 字段值');
  assert.ok(joined.includes(String(spec.topics.length)), '理由应引用知识点数量');
  // 置信度公式写入理由
  assert.ok(joined.includes('confidence ='));
});
