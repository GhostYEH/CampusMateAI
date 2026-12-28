// Only a deployment origin and a single encoded course ID belong in the browser URL.
export function hewanLink(configured: string, devHost: string, production: boolean, courseId: string): string {
  let origin: string = configured.trim().replace(/\/$/, '');
  if (origin === '' && !production && (devHost === '127.0.0.1' || devHost === 'localhost')) {
    origin = 'http://127.0.0.1:5174';
  }
  const match: RegExpExecArray | null = /^(https?):\/\/([a-zA-Z0-9.-]+)(?::([0-9]{1,5}))?$/.exec(origin);
  if (!match || (match[3] !== undefined && (Number(match[3]) < 1 || Number(match[3]) > 65535))) return '';
  const labels: string[] = match[2].split('.');
  for (let i: number = 0; i < labels.length; i++) {
    if (!labels[i] || labels[i].startsWith('-') || labels[i].endsWith('-')) return '';
  }
  if (match[1] === 'http' && (production || (match[2] !== '127.0.0.1' && match[2] !== 'localhost'))) return '';
  const id: string = courseId.trim();
  if (id === '.' || id === '..') return '';
  return origin + (id ? '/courses/' + encodeURIComponent(id) : '') + '/classroom';
}
