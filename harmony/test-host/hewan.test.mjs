import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const file = new URL('../entry/src/main/ets/features/courses/HewanLink.ets', import.meta.url);
const source = readFileSync(file, 'utf8').replace('export function', 'function');
const link = runInNewContext(stripTypeScriptTypes(source) + '\nhewanLink');
test('河湾学苑只传课程 ID，保留主站入口', () => {
  assert.equal(link('https://campus.example.edu/', '', true, ''), 'https://campus.example.edu/classroom');
  assert.equal(link('https://campus.example.edu:443', '', true, '课/1?#'),
    'https://campus.example.edu:443/courses/%E8%AF%BE%2F1%3F%23/classroom');
  assert.equal(link('', 'localhost', false, ''), 'http://127.0.0.1:5174/classroom');
});
test('拒绝明文生产地址、凭据、任意路径及错误配置', () => {
  for (const address of ['', 'https://a/b', 'http://localhost:5174', 'https://host:65536',
    'https://user@host', 'https://example.org?token=x', 'https://host#x', 'javascript:x']) {
    assert.equal(link(address, 'localhost', true, ''), '');
  }
  assert.equal(link('https://campus.example.edu', '', false, '..'), '');
});
