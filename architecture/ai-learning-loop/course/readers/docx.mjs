import { spawnSync } from 'node:child_process';

const MAX_BUFFER = 16 * 1024 * 1024;

/**
 * DOCX 抽取：python + python-docx，读取段落与表格单元格文本。
 * 子进程 exitCode / stderr 全部记录到 warnings，失败不静默吞掉。
 */
export function readDocx(filePath) {
  const warnings = [];
  const script = [
    'import sys, docx',
    'document = docx.Document(sys.argv[1])',
    'parts = [paragraph.text for paragraph in document.paragraphs]',
    'for table in document.tables:',
    '    for row in table.rows:',
    '        parts.append(" | ".join(cell.text for cell in row.cells))',
    'print("\\n".join(parts))',
  ].join('\n');

  const result = spawnSync('python', ['-c', script, filePath], { encoding: 'utf8', maxBuffer: MAX_BUFFER, shell: false });
  const exitCode = result.status;
  const stderr = String(result.stderr ?? '').trim();
  const stdout = result.stdout ?? '';

  if (exitCode !== 0 || !stdout.trim()) {
    warnings.push(`python-docx 抽取失败（exitCode=${exitCode}）：${[stderr, result.error?.message].filter(Boolean).join(' · ').slice(0, 280)}`);
    return { text: '', extraction: 'python-docx', qualityWarning: 'DOCX 文本抽取失败：python-docx 未返回可用文本', warnings };
  }
  return { text: stdout, extraction: 'python-docx', qualityWarning: null, warnings };
}
