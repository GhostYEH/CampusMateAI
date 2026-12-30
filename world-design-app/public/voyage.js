import { followCourse, submitCourse } from './course-jobs.js';
import { travelUrl } from './world-visits.js';
import { createNotebook } from './course-notebook.js';
import { createAtlas } from './course-atlas.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const reduceMotion = params.get('motion') === 'off';
if (reduceMotion) document.body.classList.add('still');
// The parent owns the same hall backdrop that was visible through the campus arch.
if (window.parent !== window && params.get('entry') === 'teaching') {
  document.body.classList.add('hall');
}

const atlas = createAtlas(document.body, reduceMotion);
function preview() {
  const value = $('topic').value.trim();
  atlas.update(value.length >= 2 ? value : '');
}
$('topic').addEventListener('input', event => {
  if (!event.isComposing) preview();
});
$('topic').addEventListener('compositionend', preview);
preview();

let notebook;
const samples = document.querySelectorAll('[data-topic]');
const offline = new Set([...samples].flatMap(button => [button.dataset.topic, button.textContent]));
for (const sample of samples) {
  sample.onclick = () => {
    $('topic').value = sample.dataset.topic;
    preview();
    $('error').hidden = true;
    $('topic').focus();
  };
}

function edit(message) {
  $('progress').append($('recovery'));
  notebook?.book.remove();
  notebook = null;
  document.body.classList.remove('preparing');
  preview();
  $('departure').hidden = false;
  $('progress').hidden = true;
  $('error').hidden = !message;
  $('error').textContent = message;
  $('topic').focus();
}

function showStatus(title, detail = '', art = 'ship', step = 3) {
  $('departure').hidden = true;
  $('progress').hidden = false;
  $('travel').hidden = Boolean(notebook);
  if (notebook) notebook.status({ title, detail, art, step });
  else {
    $('stage').textContent = title;
    $('detail').textContent = detail;
  }
  $('recovery').hidden = true;
}

function reconnect(message, retry) {
  showStatus('暂时无法出发', message, 'check', -1);
  $('recovery').hidden = false;
  $('retry').onclick = retry;
  $('retry').focus();
}

// The course bundle can be published before the optional Web player is installed.
// Retrying here must never start a second generation job.
async function board(url) {
  if (notebook) showStatus('世界建设中', '课堂已发布，正在连接播放器');
  else showStatus('正在前往河湾群岛');
  try {
    const player = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(8000) });
    if (!player.ok) throw new Error();
  } catch {
    reconnect('三维播放器尚未就绪。请确认已导出 Web 播放器，再重新连接。', () => board(url));
    return;
  }
  document.body.classList.add('boarding');
  await Promise.allSettled(document.getAnimations().filter(a => a.animationName === 'sail').map(a => a.finished));
  // Only signal a change of layout. The topic, job and world ID stay on the studio origin.
  window.parent.postMessage('hewan:boarding', '*');
  location.replace(url + (reduceMotion ? '&motion=off' : ''));
}

async function observe(id) {
  $('recovery').hidden = true;
  let job;
  try {
    job = await followCourse(id, snapshot => notebook.update(snapshot),
      count => showStatus('正在恢复连接', `第 ${count} / 4 次尝试`, 'check', -1),
      snapshot => snapshot.mode === 'deterministic' ? 350 : snapshot.notebook?.draft === false ? 1200 : 600);
  } catch {
    reconnect('暂时读不到生成进度。重新连接可继续查看本次任务。', () => {
      showStatus('正在恢复连接', '正在读取上次的课堂笔记', 'check', -1);
      return observe(id);
    });
    return;
  }
  const url = travelUrl(job.worldId, true);
  if (job.status !== 'done' || !job.result?.published || !url) {
    edit(offline.has($('topic').value.trim())
      ? '示例未能发布，请检查课程生成工作台后重试。'
      : '课题未能生成。请检查 AI 服务，或选择上方的离线示例。');
    return;
  }
  await board(url);
}

$('departure').onsubmit = async event => {
  event.preventDefault();
  if ($('departure').hidden) return;
  const courseName = $('topic').value.trim();
  if (courseName.length < 2) return edit('请至少输入两个字。');
  document.body.classList.add('preparing');
  notebook = createNotebook($('progress'), courseName, reduceMotion, atlas);
  notebook.book.querySelector('.nb-right').append($('recovery'));
  notebook.outline([], 3, true);
  showStatus('正在提交课题', '', 'outline', 0);
  const mode = offline.has(courseName) ? 'deterministic' : 'ai';
  try {
    const id = await submitCourse({ courseName, mode, worldShell: 'shell.hewang' });
    await observe(id);
  } catch {
    edit('暂时无法提交课题，请确认课程生成服务已启动。');
  }
};
$('edit').onclick = () => edit('');
$('roam').onclick = () => board(travelUrl('world.shell.hewang'));
window.parent.postMessage('hewan:voyage-ready', '*');
