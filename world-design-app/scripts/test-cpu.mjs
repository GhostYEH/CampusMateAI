import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeCpuRounds, CPU_STATIONS, isCpuDatapathTopic } from '../lib/cpu-spec.js';
import { publicAssets } from '../lib/asset-catalog.js';

const rounds = [
  {opcode: 'ADD', rd: 3, rs1: 1, rs2: 2, left: 7, right: 5},
  {opcode: 'SUB', rd: 10, rs1: 5, rs2: 7, left: 2, right: 7},
];

test('CPU topics bind the four teaching stations to the course catalog', () => {
  assert.ok(isCpuDatapathTopic('CPU 数据通路与写回'));
  assert.ok(!isCpuDatapathTopic('历史事件排序'));
  const assets = new Set(publicAssets().map(asset => asset.id));
  assert.deepEqual(CPU_STATIONS.map(s => s.stage), ['fetch', 'decode', 'execute', 'writeback']);
  for (const station of CPU_STATIONS) assert.ok(assets.has(station.assetId), station.assetId);
});

test('CPU activities reject unusable instructions and repeated transfer exercises', () => {
  assert.deepEqual(normalizeCpuRounds(rounds), rounds);
  for (const patch of [{opcode: 'MUL'}, {rd: 0}, {rd: 5}, {left: 100}, {right: 1.5}]) {
    assert.throws(() => normalizeCpuRounds([rounds[0], {...rounds[1], ...patch}]));
  }
  assert.throws(() => normalizeCpuRounds([rounds[0], rounds[0]]));
});
