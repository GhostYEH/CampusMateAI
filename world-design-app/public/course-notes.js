// Use the same short text in the draft and the player. English phrases
// and formulas need less space than the same number of Chinese characters.
export function excerpt(value, limit) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  const letters = Array.from(text);
  if (limit == null) {
    let width = 0;
    limit = 0;
    for (const char of letters) {
      width += char.codePointAt(0) < 128 ? 1 : 2;
      if (width > 64) break;
      limit++;
    }
  }
  if (letters.length <= limit) return text;
  const start = letters.slice(0, limit).join('');
  return start.match(/^.{9,}(?:[。！？!?]|\.(?=\s|$))/u)?.[0] ||
    start.replace(/\s+[a-z]+$/i, '').trimEnd() + '…';
}

const pipeline = {
  'world-compose': ['island', '正在规划探索路线'],
  'schema-validation': ['check', '正在核对课堂任务'],
  'asset-retrieval': ['island', '正在布置岛上设施'],
  'quality-control': ['check', '正在检查课堂内容'],
  publish: ['check', '正在发布课堂世界'],
  'token-summary': ['check', '正在整理课堂记录'],
};

function roleTask(id, notes) {
  if (id === 'director') return ['lesson', '设计本课目标', '从大纲中选出本课重点'];
  if (id === 'teacher') return ['lesson', '编写导师讲解', notes.question];
  if (id === 'illustrator') return ['lesson', '绘制课堂插图', notes.focus];
  if (id.startsWith('narrator')) return ['talk', '编写导师对话', notes.question];
  if (id.startsWith('stations')) return ['island', '设计探索站点'];
  if (id.startsWith('check') || id === 'coach') return ['quiz', '准备随堂练习', notes.question];
  if (id.startsWith('review-guide')) return ['check', '校对导师对话', notes.mentor];
  if (id.startsWith('review-stations')) return ['check', '核对站点任务', notes.place];
  if (id.startsWith('review-field')) return ['check', '试做课堂挑战'];
  if (id.startsWith('review') || id.includes('audit')) return ['check', '校对练习题'];
  if (id === 'expedition') return ['island', '安排首站引导'];
  if (id.startsWith('model-trial')) return ['check', '试做互动演示', notes.quiz];
  if (id.startsWith('model-fit')) return ['check', '核对学习目标', notes.focus && '本课重点 · ' + notes.focus];
  if (id.startsWith('model-') || id === 'visual') return ['lesson', '制作互动演示', notes.quiz];
  return ['quiz', '设计课堂活动'];
}

// Phases depend on observed work, never on the time spent waiting. Teacher,
// quiz, guide and review jobs may run concurrently or go back for revisions.
export function notebookStage(job) {
  const { notebook = {}, agents = [], stage, result, status } = job;
  const route = [notebook.place, notebook.mentor].filter(Boolean).join(' · ');
  const activity = result?.teaching?.plan?.fieldPlan?.title || notebook.activity;
  if (status === 'done' && result?.published) {
    return { step: 3, art: 'ship', title: '课堂已就绪', detail: route || activity };
  }
  if (Object.hasOwn(pipeline, stage)) {
    const [art, title] = pipeline[stage];
    return { step: 2, art, title: '世界建设中', detail: [title, route || activity].filter(Boolean).join(' · ') };
  }
  // Between two compiler steps currentStage can be null, even after publish.
  if (job.stages?.some(s => s.name === 'course-parse' && s.status === 'done')) {
    const published = job.stages.some(s => s.name === 'publish' && s.status === 'done');
    return { step: 2, art: published ? 'check' : 'island',
      title: published ? '正在整理课堂记录' : '世界建设中', detail: route || activity };
  }
  const active = agents.filter(agent => agent.status === 'running');
  const outline = agents.find(agent => agent.id === 'outline');
  const review = active.find(agent => agent.id === 'outline-review');
  if (review) return { step: 0, art: 'check', title: '正在校对大纲', detail: '逐条核对概念和适用条件' };
  if (outline?.status === 'running' || notebook.draft || (!agents.length && !notebook.items?.length)) {
    const count = notebook.items?.length || 0;
    const expected = outline?.expected;
    return { step: 0, art: 'outline', title: '正在编写课程大纲',
      detail: count ? '已写下 ' + count + (expected ? ' / ' + expected : '') + ' 个要点，待校对' :
        outline?.attempts > 1 ? '正在补充缺少的知识点' : '正在梳理课题中的关键概念' };
  }
  // An optional drawing can span several required reviews. Keep those
  // visible even if the drawing request was the first one to start.
  const current = active.find(agent => agent.id !== 'illustrator') || active[0];
  const [art, task, preview] = current ? roleTask(current.id, notebook) : ['lesson', '整理课堂活动'];
  const parallel = new Set(active.map(agent => roleTask(agent.id, notebook)[1]));
  parallel.delete(task);
  const detail = current?.attempts > 1 ? '正在修订第 ' + current.attempts + ' 稿' :
    preview || (parallel.size ? '同时' + [...parallel].join('、') : art === 'island' ? route : activity);
  return { step: 1, art, title: '正在' + task, detail };
}
