import fs from 'node:fs';
import path from 'node:path';
import { readNative } from './native.mjs';
import { readPdf } from './pdf.mjs';
import { readDocx } from './docx.mjs';
import { readPptx } from './pptx.mjs';

const FORMAT_BY_EXT = Object.freeze({
  md: 'md',
  txt: 'txt',
  json: 'json',
  csv: 'csv',
  pdf: 'pdf',
  docx: 'docx',
  pptx: 'pptx',
});

function collectFiles(dirPath, acc) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) collectFiles(full, acc);
    else acc.push(full);
  }
  return acc;
}

function readOne(filePath, documentId) {
  const ext = path.extname(filePath).slice(1).toLowerCase();
  const format = FORMAT_BY_EXT[ext];
  if (!format) {
    throw new Error(`不支持的文件类型：${filePath}（.${ext}）`);
  }

  let result;
  switch (format) {
    case 'pdf':
      result = readPdf(filePath);
      break;
    case 'docx':
      result = readDocx(filePath);
      break;
    case 'pptx':
      result = readPptx(filePath);
      break;
    default:
      result = readNative(filePath, format);
  }

  const warnings = [...(result.warnings || [])];
  const text = String(result.text ?? '');
  if (!text.trim()) {
    throw new Error(`资料抽取结果为空，无法作为课程输入：${filePath}`);
  }

  return {
    documentId,
    path: filePath,
    format,
    text,
    chars: text.length,
    extraction: result.extraction,
    qualityWarning: result.qualityWarning,
    warnings,
  };
}

/**
 * 读取课程输入。支持单文件或目录（递归收集受支持扩展名，路径排序保证确定性）。
 * 文件不存在 / 类型不支持 / 抽取为空 → 抛错（CLI 据此 exit 1），不返回空文档冒充成功。
 */
export function readCourseInput(input, options = {}) {
  const inputPath = path.resolve(String(input));
  let stat;
  try {
    stat = fs.statSync(inputPath);
  } catch {
    throw new Error(`输入路径不存在：${inputPath}`);
  }

  let files;
  let inputMode;
  if (stat.isDirectory()) {
    inputMode = 'directory';
    files = collectFiles(inputPath, [])
      .filter((file) => FORMAT_BY_EXT[path.extname(file).slice(1).toLowerCase()])
      .sort((a, b) => a.localeCompare(b, 'zh-CN'));
    if (!files.length) throw new Error(`目录中未找到受支持的课程资料：${inputPath}`);
  } else {
    inputMode = 'file';
    files = [inputPath];
  }

  const documents = [];
  const warnings = [];
  files.forEach((file, index) => {
    const document = readOne(file, `doc.${index + 1}`);
    documents.push(document);
    warnings.push(...document.warnings);
    delete document.warnings;
  });

  const sourceText = documents.map((document) => document.text).join('\n\n');
  return { documents, sourceText, warnings, inputMode, options };
}

export { FORMAT_BY_EXT };
