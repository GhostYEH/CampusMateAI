import { spawnSync } from 'node:child_process';

const MAX_BUFFER = 16 * 1024 * 1024;

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: MAX_BUFFER, shell: false });
  return {
    exitCode: result.status,
    stdout: result.stdout ?? '',
    stderr: String(result.stderr ?? '').trim(),
    error: result.error ? String(result.error.message) : '',
  };
}

/**
 * PDF 抽取：优先 pdftotext（PATH 内 D:\App\texlive\2025\bin\windows\pdftotext.exe），
 * 失败回退 python + pypdf。两次尝试都必须记录 exitCode 与 stderr；不静默吞错。
 */
export function readPdf(filePath) {
  const warnings = [];

  const pdftotext = run('pdftotext.exe', ['-enc', 'UTF-8', filePath, '-']);
  if (pdftotext.exitCode === 0 && pdftotext.stdout.trim()) {
    return { text: pdftotext.stdout, extraction: 'pdftotext', qualityWarning: null, warnings };
  }
  warnings.push(
    `pdftotext 抽取失败（exitCode=${pdftotext.exitCode}）：${[pdftotext.stderr, pdftotext.error].filter(Boolean).join(' · ').slice(0, 280)}`,
  );

  const script = [
    'import sys, pypdf',
    'reader = pypdf.PdfReader(sys.argv[1])',
    'print("\\n".join((page.extract_text() or "") for page in reader.pages))',
  ].join('\n');
  const pypdf = run('python', ['-c', script, filePath]);
  if (pypdf.exitCode === 0 && pypdf.stdout.trim()) {
    return { text: pypdf.stdout, extraction: 'pypdf', qualityWarning: null, warnings };
  }
  warnings.push(
    `pypdf 抽取失败（exitCode=${pypdf.exitCode}）：${[pypdf.stderr, pypdf.error].filter(Boolean).join(' · ').slice(0, 280)}`,
  );

  return { text: '', extraction: 'pypdf', qualityWarning: 'PDF 文本抽取失败：pdftotext 与 pypdf 均未返回可用文本', warnings };
}
