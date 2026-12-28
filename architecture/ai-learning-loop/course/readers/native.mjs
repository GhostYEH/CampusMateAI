import fs from 'node:fs';

/**
 * 直读 UTF-8 文本类资料：.md / .txt / .csv 原样读取；.json 优先取
 * sourceText/content/text/body 字段，否则序列化整个对象，保证解析层有文本可处理。
 */
export function readNative(filePath, format) {
  const raw = fs.readFileSync(filePath, 'utf8');
  let text = raw;
  if (format === 'json') {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        text = parsed.sourceText ?? parsed.content ?? parsed.text ?? parsed.body ?? JSON.stringify(parsed, null, 2);
      } else {
        text = JSON.stringify(parsed, null, 2);
      }
    } catch {
      text = raw;
    }
  }
  return { text: String(text ?? ''), extraction: 'native', qualityWarning: null, warnings: [] };
}
