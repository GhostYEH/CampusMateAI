import { spawnSync } from 'node:child_process';

const MAX_BUFFER = 16 * 1024 * 1024;

const PPTX_WARNING = 'pptx 为 zipfile+XML 抽取，丢失版式/表格/图表结构';

/**
 * PPTX 基础文本抽取：python 标准库 zipfile + XML 解析 ppt/slides/slide*.xml，
 * 读取 <a:t> 文本节点。python-pptx 不可用，不假装可用；版式、表格、图表结构
 * 一律丢失，并在 qualityWarning 中如实标注。
 */
export function readPptx(filePath) {
  const warnings = [];
  const script = [
    'import sys, re, zipfile, xml.etree.ElementTree as ET',
    'ns = "{http://schemas.openxmlformats.org/drawingml/2006/main}"',
    'with zipfile.ZipFile(sys.argv[1]) as archive:',
    '    slides = sorted(n for n in archive.namelist() if re.match(r"ppt/slides/slide\\d+\\.xml$", n))',
    '    blocks = []',
    '    for name in slides:',
    '        root = ET.fromstring(archive.read(name))',
    '        texts = [node.text or "" for node in root.iter(ns + "t")]',
    '        blocks.append("\\n".join(texts))',
    'print("\\n--- slide ---\\n".join(blocks))',
  ].join('\n');

  const result = spawnSync('python', ['-c', script, filePath], { encoding: 'utf8', maxBuffer: MAX_BUFFER, shell: false });
  const exitCode = result.status;
  const stderr = String(result.stderr ?? '').trim();
  const stdout = result.stdout ?? '';

  if (exitCode !== 0 || !stdout.trim()) {
    warnings.push(`pptx XML 抽取失败（exitCode=${exitCode}）：${[stderr, result.error?.message].filter(Boolean).join(' · ').slice(0, 280)}`);
    return { text: '', extraction: 'pptx-xml-basic', qualityWarning: 'PPTX 文本抽取失败：zipfile+XML 未返回可用文本', warnings };
  }
  return { text: stdout, extraction: 'pptx-xml-basic', qualityWarning: PPTX_WARNING, warnings };
}
