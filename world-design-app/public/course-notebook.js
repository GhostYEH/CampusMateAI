import { excerpt, notebookStage } from './course-notes.js';
import { drawings } from './notebook-art.js';
import { createAtlas } from './course-atlas.js';

export function createNotebook(host, topic, still = false, atlas) {
  const book = document.createElement('article');
  book.className = 'field-book' + (still ? ' nb-still' : '');
  book.setAttribute('aria-label', '课堂笔记本');
  // Only authored, static markup lives in this template. Model text always
  // goes through textContent, including during corrections and reconnects.
  book.innerHTML = `
    <section class="nb-paper nb-left">
      <header class="nb-label">
        <svg viewBox="0 0 26 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 4q5 -2 10 1q5 -3 10 -1v15q-5 -1 -10 1q-5 -2 -10 -1ZM13 5v15M6 8l4 .4M6 12l4 .4M16 8.4l4 -.4M16 12.4l4 -.4"/>
        </svg>课程大纲<span class="nb-count"></span>
      </header>
      <h2 class="nb-topic"></h2>
      <ol class="nb-list" aria-label="本课知识点"></ol>
    </section>
    <div class="nb-spine" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
    <section class="nb-paper nb-right">
      <div class="nb-stamp" aria-hidden="true"></div>
      ${drawings}
      <div class="nb-info" role="status" aria-atomic="true">
        <h3 class="nb-stage"></h3>
        <p class="nb-detail"></p>
      </div>
      <ol class="nb-steps" aria-label="课堂准备进度">
        <li>大纲</li><li>备课</li><li>布景</li><li>启程</li>
      </ol>
    </section>`;
  const find = selector => book.querySelector(selector);
  const list = find('.nb-list');
  const steps = book.querySelectorAll('.nb-steps li');
  const name = find('.nb-topic');
  name.textContent = name.title = topic;
  // Allow long questions to use both lines before truncating at small sizes.
  name.style.setProperty('--columns', Math.ceil(Array.from(topic || '').length / 2) + .5);
  host.append(book);

  function outline(items, expected, draft, focus) {
    atlas?.update(topic, items, focus);
    const count = Math.min(7, Math.max(items.length, expected || (draft ? list.children.length || 3 : 1)));
    const before = list.querySelectorAll('.nb-written').length;
    while (list.children.length > count) list.lastChild.remove();
    for (let i = 0; i < count; i++) {
      let row = list.children[i];
      if (!row) {
        row = document.createElement('li');
        row.innerHTML = '<span class="nb-number" aria-hidden="true"></span><div><strong></strong><p></p></div>';
        row.firstChild.textContent = (i + 1) + '.';
        list.append(row);
      }
      const item = items[i];
      const heading = row.querySelector('strong'), line = row.querySelector('p');
      const title = item?.title || '', summary = item?.summary || '';
      row.classList.toggle('nb-next', i === items.length);
      row.classList.toggle('nb-written', Boolean(item));
      row.classList.toggle('nb-focus', Boolean(focus && title === focus));
      if (!item) row.setAttribute('aria-label', '等待生成');
      else row.removeAttribute('aria-label');
      if (heading.textContent === title && line.textContent === summary) continue;
      row.style.setProperty('--wait', Math.min(4, Math.max(0, i - before)) * 165 + 'ms');
      heading.textContent = heading.title = title;
      line.textContent = summary;
      line.title = item?.full || summary;
    }
    find('.nb-count').textContent = draft ? '草稿 · ' + items.length + ' / ' + count : items.length + ' 个要点';
  }

  function status({ step, art, title, detail }) {
    book.dataset.art = art;
    steps.forEach((el, index) => {
      el.classList.toggle('nb-done', index < step);
      if (index === step) el.setAttribute('aria-current', 'step');
      else el.removeAttribute('aria-current');
    });
    const stage = find('.nb-stage');
    const sub = find('.nb-detail');
    if (stage.textContent !== title) stage.textContent = title;
    if (sub.textContent !== (detail || '')) sub.textContent = detail || '';
  }

  function update(job) {
    const page = job.notebook;
    const expected = job.agents?.find(agent => agent.id === 'outline')?.expected;
    if (Array.isArray(page?.items)) outline(page.items, page.draft ? expected : page.items.length, page.draft, page.focus);
    else if (!list.children.length || expected && !list.querySelector('.nb-written')) outline([], expected, true);
    status(notebookStage(job));
  }
  return { book, outline, status, update };
}

// The exported player already verifies worldId and fetches the actual bundle.
// Reuse its download meter, failures and first-frame signal without another
// request, storage entry or a second estimate of the player's progress.
export function showTravelNotes(cover, studio, still) {
  const message = cover.querySelector('#message'), meter = cover.querySelector('#loading');
  if (!message || !meter || !studio?.facts?.length || cover.hidden || meter.hidden) return;
  const first = studio.itinerary?.[0] || {};
  const atlas = createAtlas(cover, still);
  const { book, outline, status } = createNotebook(cover, studio.plan?.topic || studio.title, still, atlas);
  const rows = studio.facts.map(item => ({
    title: excerpt(item.title, 36), summary: excerpt(item.detail), full: item.detail,
  }));
  const focus = studio.facts.find(item => item.id && item.id === studio.plan?.focusId);
  outline(rows, rows.length, false, excerpt(focus?.title, 36));
  status({ step: 3, art: 'ship', title: first.start || first.location || '前往河湾群岛',
    detail: first.question || studio.hook || first.mission });
  const teacher = book.querySelector('.nb-stage');
  if (first.teacher) {
    const by = document.createElement('span');
    by.textContent = first.teacher;
    teacher.after(by);
  }
  const steps = book.querySelector('.nb-steps');
  const preparing = document.createElement('div');
  preparing.className = 'nb-rendering';
  preparing.textContent = '世界建设中 · 正在绘制岛屿';
  steps.replaceWith(meter, message, preparing);
  cover.classList.add('nb-travel');
  const cleanup = new MutationObserver(() => {
    if (cover.hidden || meter.hidden) {
      cleanup.disconnect();
      if (meter.hidden) {
        cover.append(meter, message);
        cover.classList.remove('nb-travel');
        atlas.remove();
        book.remove();
      }
    }
  });
  cleanup.observe(cover, { attributes: true, attributeFilter: ['hidden'] });
  cleanup.observe(meter, { attributes: true, attributeFilter: ['hidden'] });
}
