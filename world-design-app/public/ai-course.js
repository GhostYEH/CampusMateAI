/* AI 课程生成页前端逻辑：表单 → 上传 → 轮询真实 job 状态 → 结果/失败卡片 → 世界列表。
 * 不使用任何外部 CDN；阶段状态全部来自服务端 job.stages，前端不做假动画推进。 */

import {families,pathById,resolvePath,topicFamily} from './lesson-paths.js';
import {disciplines,identifySpecialty,specialtyById} from './learning-fields.js';
const ALLOWED_EXT = ['.md', '.txt', '.json', '.csv', '.pdf', '.docx', '.pptx'];

const STAGE_LABELS = {
  'course-parse': '课程解析',
  'world-compose': '地图设计与世界组装',
  'schema-validation': 'Schema 校验',
  'asset-retrieval': '资产检索',
  'quality-control': '质量控制',
  'publish': '发布',
  'token-summary': 'Token 汇总',
};

const state = {
  file: null,
  pollTimer: null,
  jobId: null,
  templates: [],
  worldShells: [],
};

const $ = (id) => document.getElementById(id);

/* ------------------------------ 工具 ------------------------------ */

function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMs(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n)) return '—';
  if (n < 1000) return `${Math.round(n)} ms`;
  return `${(n / 1000).toFixed(1)} s`;
}

function formatSize(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n)) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function formatTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('zh-CN', { hour12: false });
}

function readAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('文件读取失败'));
    reader.readAsDataURL(file);
  });
}

async function fetchJSON(url, options) {
  const resp = await fetch(url, options);
  let body = null;
  try { body = await resp.json(); } catch { body = null; }
  if (!resp.ok) {
    const message = body?.error || body?.message || `HTTP ${resp.status}`;
    const err = new Error(message);
    err.status = resp.status;
    err.body = body;
    throw err;
  }
  return body;
}

function setNote(message, isError = false) {
  const note = $('form-note');
  note.textContent = message || '';
  note.classList.toggle('error', Boolean(isError));
}

/* ------------------------------ 服务状态 ------------------------------ */

async function loadHealth() {
  try {
    const h = await fetchJSON('/api/ai-course/health');
    const model = h.model || {};
    const status = model.status;
    $('health-text').textContent = !h.cliExists ? '生成服务未就绪' : status === 'ok' ? '模型服务已连接'
      : status === 'blocked' ? '模型凭据被拒绝 · 可用规则模式' : '模型服务未连接 · 可用规则模式';
    $('health-badge').dataset.state = h.cliExists ? (status === 'ok' ? 'ok' : 'warn') : 'fail';
  } catch (err) {
    $('health-text').textContent = '服务不可用';
    $('health-badge').dataset.state = 'fail';
  }
}

async function loadTemplates() {
  try {
    const data = await fetchJSON('/api/ai-course/templates');
    state.templates = data.templates || [];
    const select = $('template-select');
    for (const t of state.templates) {
      const opt = document.createElement('option');
      opt.value = t.templateId;
      opt.textContent = `${t.title}（${t.templateId}）`;
      select.appendChild(opt);
    }
  } catch {
    /* 模板列表失败不阻塞表单提交 */
  }
}

async function loadWorldShells() {
  try {
    const data = await fetchJSON('/api/ai-course/world-shells');
    state.worldShells = data.shells || [];
    const select = $('world-shell-select');
    const randomOption = select.querySelector('option[value="random"]');
    for (const shell of state.worldShells) {
      if ([...select.options].some(o => o.value === shell.shellId)) continue;
      const opt = document.createElement('option');
      opt.value = shell.shellId;
      opt.textContent = shell.master ? shell.label : `固定 · ${shell.label}`;
      opt.title = shell.description || '';
      select.insertBefore(opt, randomOption);
    }
    if (state.worldShells.some(shell => shell.shellId === 'shell.hewang') && select.value === 'master' && !select.dataset.chosen) {
      select.value = 'shell.hewang';
    }
    if (!state.worldShells.some((shell) => shell.master) && select.value === 'master') {
      select.value = 'fixed';
    }
  } catch {
    /* 骨架列表失败时仍可用 fixed / random 两个默认值 */
  }
}


async function loadWorlds() {
  const tbody = $('worlds-tbody');
  try {
    const data = await fetchJSON('/api/ai-course/worlds');
    const worlds = (data.worlds || []).sort((a,b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
    const recent = worlds.filter(w=>w.studio).slice(0,4);
    $('recent-studios').innerHTML = recent.length ? '<h3>最近的探索任务</h3>' + recent.map(w=>
      `<a href="/play/index.html?world=${encodeURIComponent(w.worldId)}">${escapeHtml(w.title)}</a>`).join('') : '';
    tbody.innerHTML = '';
    if (!worlds.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="worlds-empty">暂无已发布世界</td></tr>';
      return;
    }
    for (const w of worlds) {
      const tr = document.createElement('tr');
      const worldId = escapeHtml(w.worldId);
      tr.innerHTML = `
        <td>${escapeHtml(w.title)}</td>
        <td>${escapeHtml(w.courseId || '—')}</td>
        <td>rev ${Number.isInteger(w.worldRevision) ? w.worldRevision : 0}</td>
        <td>${escapeHtml(w.mode || '—')}</td>
        <td>${w.manifestCount ?? '—'}</td>
        <td>${formatTime(w.publishedAt)}</td>
        <td><button class="world-enter" data-world="${worldId}">进入世界</button></td>`;
      tbody.appendChild(tr);
    }
    tbody.querySelectorAll('.world-enter').forEach((btn) => {
      btn.addEventListener('click', () => {
        const url = `/play/index.html?world=${encodeURIComponent(btn.dataset.world)}`;
        window.open(url, '_blank', 'noopener');
      });
    });
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" class="worlds-empty">加载失败：${escapeHtml(err.message)}</td></tr>`;
  }
}

/* ------------------------------ 文件选择 ------------------------------ */

function setFile(file) {
  const ext = `.${(file.name.split('.').pop() || '')}`.toLowerCase();
  if (!ALLOWED_EXT.includes(ext)) {
    setNote(`不支持的文件类型 ${ext}；仅允许 ${ALLOWED_EXT.join(' / ')}`, true);
    return;
  }
  state.file = file;
  $('file-chip-name').textContent = `${file.name}（${formatSize(file.size)}）`;
  $('file-chip').hidden = false;
  setNote('');
}

function clearFile() {
  state.file = null;
  $('file-input').value = '';
  $('file-chip').hidden = true;
}

function initFilePicker() {
  const dz = $('dropzone');
  const input = $('file-input');

  dz.addEventListener('click', () => input.click());
  dz.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
  });
  input.addEventListener('change', () => { if (input.files[0]) setFile(input.files[0]); });

  ['dragover', 'dragenter'].forEach((ev) => dz.addEventListener(ev, (e) => {
    e.preventDefault();
    dz.classList.add('dragover');
  }));
  ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => {
    e.preventDefault();
    dz.classList.remove('dragover');
  }));
  dz.addEventListener('drop', (e) => {
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) setFile(file);
  });

  $('file-chip-remove').addEventListener('click', clearFile);
}

/* ------------------------------ 提交与轮询 ------------------------------ */

function stopPolling() {
  if (state.pollTimer) { clearTimeout(state.pollTimer); state.pollTimer = null; }
}

function startPolling(jobId) {
  stopPolling();
  $('route-preview').hidden = true;
  $('status-title').textContent = '生成进度';
  $('status-empty').hidden = true;
  $('status-body').hidden = false;
  $('result-card').hidden = true;
  $('failed-card').hidden = true;
  $('job-id').textContent = jobId;
  $('agent-list').textContent = '';
  setNote('可保留此页面或稍后刷新继续查看生成进度。');
  try { sessionStorage.setItem('course-job', jobId); } catch { /* 本次仍可轮询 */ }

  let interruptions = 0;
  const tick = async () => {
    try {
      const data = await fetchJSON(`/api/ai-course/jobs/${encodeURIComponent(jobId)}`);
      if (interruptions) setNote('已恢复连接，正在读取生成进度。');
      interruptions = 0;
      const job = data.job || data;
      renderJob(job);
      if (job.status === 'done' || job.status === 'failed') {
        stopPolling();
        setNote('');
        $('generate-btn').disabled = false;
        if (job.status === 'done') loadWorlds();
        return;
      }
      state.pollTimer = setTimeout(tick, 1200);
    } catch (err) {
      if ((!err.status || err.status >= 500) && ++interruptions <= 4) {
        setNote(`暂时无法获取进度，正在重连（${interruptions}/4）…`);
        state.pollTimer = setTimeout(tick, 1200 * interruptions);
        return;
      }
      setNote(`未能读取任务进度，请刷新页面重新连接。${err.message}`, true);
      stopPolling();
      $('generate-btn').disabled = false;
    }
  };
  tick();
}

async function handleSubmit(e) {
  e.preventDefault();
  const mode = document.querySelector('input[name="mode"]:checked').value;
  const template = $('template-select').value;
  const worldShell = $('world-shell-select').value || 'master';
  const courseName = $('course-name').value.trim();
  if (!state.file && courseName.length < 2) { setNote('请输入学习主题或上传课程资料', true); return; }

  setNote('正在上传…');
  $('generate-btn').disabled = true;

  try {
    const body = { mode, template, worldShell };
    if (state.file) {
      const dataUrl = await readAsDataURL(state.file);
      body.fileName = state.file.name;
      body.contentBase64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    }
    if (courseName) body.courseName = courseName;
    Object.assign(body,planningOptions());

    const resp = await fetchJSON('/api/ai-course/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    state.jobId = resp.jobId;
    startPolling(resp.jobId);
    $('status-title').closest('section').scrollIntoView({ block:'start' });
  } catch (err) {
    setNote(`提交失败：${err.message}`, true);
    $('generate-btn').disabled = false;
  }
}

/* ------------------------------ 渲染 ------------------------------ */

function stateLabel(status) {
  return { pending: '等待', running: '进行中', done: '完成', failed: '失败' }[status] || status;
}

function renderStages(stages) {
  const grid = $('stage-grid');
  grid.innerHTML = '';
  for (const s of stages) {
    const cell = document.createElement('div');
    cell.className = 'stage-cell';
    cell.dataset.status = s.status;
    const label = STAGE_LABELS[s.name] || s.name;
    cell.innerHTML = `
      <div class="stage-name">${escapeHtml(label)}</div>
      <div class="stage-row">
        <span class="stage-state">${escapeHtml(stateLabel(s.status))}</span>
        <span class="stage-ms">${s.ms ? formatMs(s.ms) : ''}</span>
      </div>`;
    grid.appendChild(cell);
  }
}

function agentSummary(agent) {
  const local = agent.id === 'specialty' ? '目录匹配' : agent.id === 'activity' ? '绑定互动' : '本地材料';
  const labels = {local, computed:'程序计算', fallback:'已用材料补齐', partial:'部分通过', running:'备课中',
    done:'完成', unchecked:'仅结构校验', repaired:'已补齐', failed:'失败', skipped:'未执行'};
  const task = agent.id?.endsWith('-repair') ? '补写' : agent.id?.endsWith('-recheck') ? '复审' : '';
  const details = [agent.label + task, labels[agent.status] || '待命'];
  if (Number.isInteger(agent.accepted) && agent.expected > 0) {
    details.push((agent.status === 'repaired' ? '初稿 ' : '') + agent.accepted + '/' + agent.expected);
  }
  if (agent.corrected > 0) details.push('更正 ' + agent.corrected + ' 处');
  if (agent.attempts > 1) details.push('第 ' + agent.attempts + ' 次');
  if (agent.revisions?.length) details.push('退回 ' + agent.revisions.length + ' 项');
  return details.join(' · ');
}

function renderJob(job) {
  $('job-stage').textContent = job.status === 'done' ? '已完成'
    : STAGE_LABELS[job.failedStage || job.stage] || job.stage || stateLabel(job.status);
  const agents = job.agents || [];
  $('agent-list').innerHTML = agents.length ? '<h3>协作备课</h3>' + agents.map(a =>
    `<span data-status="${escapeHtml(a.status)}">${escapeHtml(agentSummary(a))}</span>`).join('') : '';
  const elapsed = job.result && Number.isFinite(Number(job.result.elapsedMs))
    ? job.result.elapsedMs
    : Date.now() - new Date(job.createdAt).getTime();
  $('job-elapsed').textContent = formatMs(elapsed);
  renderStages(job.stages || []);

  if (job.status === 'done' && job.result) renderResult(job);
  if (job.status === 'failed') renderFailed(job);
}

function pct(value) {
  if (value === null || value === undefined) return '—';
  const n = Number(value);
  return Number.isFinite(n) ? `${(n * 100).toFixed(1)}%` : '—';
}

function renderResult(job) {
  const r = job.result || {};
  const card = $('result-card');
  card.hidden = false;
  $('failed-card').hidden = true;

  const counts = r.counts || {};
  const validation = r.validation || {};
  const assets = r.assets || {};
  const quality = r.quality || {};
  const token = r.tokenSummary || {};
  const experiments = r.teaching?.experiments || [];
  const schedule=r.teaching?.plan;
  const direction=schedule?.direction;
  const model=schedule?.fieldPlan?.exploration;
  const modelType=({logic:'真值实验',quantity:'数量变化图',network:'关系图',cases:'情境推演'})[model?.kind];
  const fieldTitle=schedule?.fieldPlan?.title || (r.teaching?.mainLesson?.practice === 'comparison' ? '对照测量' : '案例分类');

  const aiUsed = r.aiUsed;
  const aiUsedText = aiUsed === true ? '是' : aiUsed === false ? '否' : '未回传';
  const genMode = r.generationMode || job.mode || '—';
  const confidence = qualityConfidence(r);

  const countChips = [
    ['知识点', counts.knowledgePoints],
    ['学习目标', counts.learningObjectives],
    ['任务', counts.quests],
    ['NPC', counts.npcs],
    ['活动', counts.activities],
    ['区域', counts.regions],
    ['章节', counts.chapters],
    ['资产', counts.assets],
  ].map(([label, value]) => `
    <div class="count-chip"><strong>${value ?? '—'}</strong>${escapeHtml(label)}</div>`).join('');

  const warnings = Array.isArray(r.warnings) && r.warnings.length
    ? `<ul class="warning-list">${r.warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}</ul>`
    : '';

  const visualLine = quality.visualAuditRequired
    ? '待人工视觉审查；程序化通过不代表美术质量通过'
    : '—';
  const visualInfo = quality.visual || quality.visualAudit || (quality.dualGate && quality.dualGate.visual) || null;
  const visualDetail = visualInfo && visualInfo.status
    ? `（${escapeHtml(visualInfo.status)}${visualInfo.level ? ` · 等级 ${escapeHtml(visualInfo.level)}` : ''}）`
    : '';

  const inputTok = token.totalInput ?? token.inputTokens;
  const outputTok = token.totalOutput ?? token.outputTokens;

  const costText = token.estimatedCost === null || token.estimatedCost === undefined
    ? '不可用'
    : `${token.estimatedCost} ${escapeHtml(token.currency || 'CNY')}`;

  const enterUrl = job.godotUrl
    || (r.worldId ? `/play/index.html?world=${encodeURIComponent(r.worldId)}` : null);

  card.innerHTML = `
    <div class="result-head">
      <div>
        <h3>${escapeHtml(r.courseName || r.worldId || '生成完成')}</h3>
        <p class="muted">${escapeHtml(r.worldId || '')}</p>
      </div>
      <span class="badge ${r.published ? 'ok' : 'warn'}">${r.published ? '已发布' : '未发布'}</span>
    </div>

    ${r.teaching?.studio ? `<div class="course-ready">
      <strong>${escapeHtml(r.teaching.mainLesson.title)}</strong>
      ${schedule?.fieldPlan ? `<p>${escapeHtml([schedule.selection?.specialty?.discipline,schedule.selection?.specialty?.title,schedule.fieldPlan.title].filter(Boolean).join(' · '))}</p>` : ''}
      ${direction ? `<p>${escapeHtml(schedule.path.name)}　${escapeHtml(direction.reason)}</p>
        ${direction.mismatch ? `<p>更换玩法的原因　${escapeHtml(direction.mismatch)}</p>` : ''}`
        : schedule?.path ? `<p>${escapeHtml(schedule.path.name)}　${escapeHtml(schedule.path.action)}</p>` : ''}
      <p>${escapeHtml(r.mapDesign?.route || '先与入口导师对话，按照实践指引探索世界。')}</p>
      ${r.mapDesign?.itinerary?.length ? `<p>按 T 找导师，按 E 交谈。先探索哪一站由你决定。</p>
        ${r.mapDesign.itinerary.map(stop=>`<p><b>${escapeHtml(stop.teacher)}</b>　${escapeHtml(stop.start || stop.location)}${stop.start && stop.start!==stop.location?' → '+escapeHtml(stop.location):''}<br>${escapeHtml(stop.question || stop.mission || stop.title)}</p>`).join('')}` : ''}
      ${direction?.review ? `<details><summary>查看导师的回访问题</summary><p>${escapeHtml(direction.review)}</p></details>` : ''}
      <div class="result-actions"><a class="enter-btn" href="${escapeHtml(enterUrl)}${r.mapDesign?.itinerary?.[0]?.npcId?'&amp;meet=1':''}" target="_blank" rel="noopener">进入世界找导师 ↗</a></div>
    </div>` : ''}
    <div class="result-grid">
      <div class="result-block">
        <h4>生成方式</h4>
        <dl>
          <dt>生成模式</dt><dd>${escapeHtml(genMode)}</dd>
          <dt>是否调用模型</dt><dd>${escapeHtml(aiUsedText)}</dd>
          <dt>${r.mapDesign ? '教学骨架' : '世界模板'}</dt><dd>${escapeHtml(r.template || '—')}</dd>
          <dt>世界布局</dt><dd>${r.worldShell ? `固定 · ${escapeHtml(r.worldShell)}` : '每课单独设计'}</dd>
          <dt>模板置信度</dt><dd>${confidence}</dd>
          <dt>知识点容量</dt><dd>${r.coverage?.complete ? '已全部安排' : r.overflow ? '部分知识点待安排' : '已安排'}</dd>
          ${modelType ? `<dt>互动模型</dt><dd>${escapeHtml(model.title)} · ${modelType} · ${escapeHtml(String(model.states))} 组条件</dd>` : ''}
          <dt>现场探究</dt><dd>${escapeHtml(schedule?.fieldPlan?.title || r.teaching?.studio?.lab || experiments.join('、') || '材料研习')}</dd>
          ${r.teaching?.mainLesson ? `<dt>首站任务</dt><dd>${escapeHtml(r.teaching.mainLesson.title)} · ${escapeHtml(fieldTitle)}</dd>` : ''}
        </dl>
      </div>

      <div class="result-block">
        <h4>世界规模</h4>
        <div class="count-chips">${countChips}</div>
        ${r.mapDesign ? `<dl>
          <dt>布局来源</dt><dd>${r.mapDesign.fixed ? `固定世界骨架 · ${escapeHtml(r.mapDesign.shellId || '')}` : r.mapDesign.source === 'map-agent' ? '地图 Agent' : '布局规则'}${r.mapDesign.fallbackReason ? ` · ${escapeHtml(r.mapDesign.fallbackReason)}` : ''}</dd>
          <dt>建筑</dt><dd>${r.mapDesign.sites.map(site => escapeHtml(site.name)).join('、')}</dd>
          <dt>路网</dt><dd>${r.mapDesign.roadKit === 'islands' ? '群岛与桥梁' : r.mapDesign.roadKit === 'campus' ? '校园路' : '园区步道'} · ${r.mapDesign.paths} 条路径</dd>
        </dl>` : ''}
      </div>

      <div class="result-block">
        <h4>校验与资产</h4>
        <dl>
          <dt>Schema 校验</dt><dd>${validation.ok ? 'PASS' : 'FAIL'}（errors ${validation.errors ?? '—'} / warnings ${validation.warnings ?? '—'}）</dd>
          <dt>资产解析率</dt><dd>${pct(assets.resolvedRate)}</dd>
          <dt>缺失 / 引用</dt><dd>${assets.missing ?? '—'} / ${assets.totalRefs ?? '—'}</dd>
        </dl>
      </div>

      <div class="result-block">
        <h4>程序化质量</h4>
        <dl>
          <dt>结构门禁失败</dt><dd>${quality.gateFail ?? '—'}</dd>
          <dt>pass / warn / fail</dt><dd>${quality.pass ?? '—'} / ${quality.warn ?? '—'} / ${quality.fail ?? '—'}</dd>
          <dt>质量分</dt><dd>${quality.score ?? '—'}</dd>
          <dt>视觉审查</dt><dd>${escapeHtml(visualLine)}${visualDetail}</dd>
        </dl>
      </div>

      <div class="result-block">
        <h4>Token 用量</h4>
        <dl>
          <dt>状态</dt><dd>${escapeHtml(token.status || '—')}</dd>
          <dt>输入 / 输出</dt><dd>${inputTok ?? '—'} / ${outputTok ?? '—'}</dd>
          <dt>预估成本</dt><dd>${costText}</dd>
          <dt>计价</dt><dd>${escapeHtml(token.pricing || 'unavailable')}</dd>
        </dl>
      </div>

      <div class="result-block">
        <h4>发布信息</h4>
        <dl>
          <dt>世界 ID</dt><dd>${escapeHtml(r.worldId || '—')}</dd>
          <dt>修订版本</dt><dd>rev ${r.worldRevision ?? 0}</dd>
          <dt>Bundle</dt><dd>${escapeHtml(r.bundlePath || '—')}</dd>
          <dt>总耗时</dt><dd>${formatMs(r.elapsedMs)}</dd>
        </dl>
      </div>
    </div>

    ${warnings}

    <div class="result-actions">
      ${enterUrl && !r.teaching?.studio ? `<a class="enter-btn" href="${escapeHtml(enterUrl)}" target="_blank" rel="noopener">进入世界 ↗</a>` : ''}
    </div>`;
}

function qualityConfidence(r) {
  const c = r.templateConfidence;
  if (c === null || c === undefined) return '—';
  const n = Number(c);
  return Number.isFinite(n) ? `${(n * 100).toFixed(1)}%` : '—';
}

function renderFailed(job) {
  const card = $('failed-card');
  card.hidden = false;
  $('result-card').hidden = true;
  const err = job.error || {};
  card.innerHTML = `
    <h3>生成失败</h3>
    <div class="failed-detail">
      <div class="row"><span class="label">失败阶段：</span>${escapeHtml(job.failedStage || '—')}</div>
      <div class="row"><span class="label">错误码：</span>${escapeHtml(err.code || '—')}</div>
      <div class="row"><span class="label">错误信息：</span>${escapeHtml(err.message || '—')}</div>
      ${(job.result?.error?.reasons || []).map(reason => `<div class="row">${escapeHtml(reason)}</div>`).join('')}
    </div>`;
}

/* ------------------------------ 初始化 ------------------------------ */

function initPaths() {
  const family=$('lesson-family'),select=$('lesson-path'),topic=$('course-name');
  const selected=pathById(new URLSearchParams(location.search).get('lessonPath'));
  for(const row of families) family.add(new Option(row.label,row.kind));
  const describe=()=>{
    const chosen=pathById(select.value);
    const t=topic.value.trim();
    const suggestion=chosen || resolvePath(topicFamily(t),[t]);
    $('path-guide').textContent=chosen ? chosen.action+' '+chosen.check :
      suggestion?'初步建议 · '+suggestion.name+'。生成时结合讲义和考核目标确认。':'由教学团队选择，也可以指定要练的能力。';
  };
  function changeFamily(preferred) {
    const group=families.find(g=>g.kind===family.value);
    select.disabled=!group;
    select.replaceChildren();
    if(!group) select.add(new Option('跟随大类',''));
    else {
      for(const p of group.paths) select.add(new Option(p.name,p.id));
      select.value=preferred || resolvePath(group.kind,[topic.value]).id;
    }
    describe();
  }
  family.onchange=()=>changeFamily();
  topic.addEventListener('input',describe);
  select.onchange=describe;
  family.value=selected?.kind || '';
  changeFamily(selected?.id);
}

function planningOptions() {
  const options={};
  if ($('lesson-path').value) options.lessonPath=$('lesson-path').value;
  if ($('specialty-topic').value) options.specialtyId=$('specialty-topic').value;
  if ($('education-level').value) options.educationLevel=$('education-level').value;
  if ($('course-duration').value) options.duration=Number($('course-duration').value);
  return options;
}

function initSpecialties() {
  const discipline=$('specialty-discipline'), topic=$('specialty-topic'), input=$('course-name');
  const query=new URLSearchParams(location.search);
  const requested=specialtyById(query.get('specialty'));
  $('specialty-count').textContent=disciplines.length+' 类 · '+disciplines.reduce((sum,d)=>sum+d.topics.length,0)+' 个专题';
  for(const row of disciplines) discipline.add(new Option(row.name,row.key));
  function fill(id) {
    const group=disciplines.find(row=>row.key===discipline.value);
    topic.disabled=!group;
    topic.replaceChildren();
    if(!group) topic.add(new Option('跟随课题',''));
    else {
      for(const item of group.topics) topic.add(new Option(item.title,item.id));
      const matching=id || identifySpecialty(input.value)?.id;
      topic.value=group.topics.find(t=>t.id===matching)?.id || group.topics[0].id;
    }
  }
  if(requested) discipline.value=disciplines.find(row=>row.topics.some(t=>t.id===requested.id)).key;
  fill(requested?.id);
  if(query.has('level')) $('education-level').value=query.get('level');
  let lastSuggestion='';
  function offerTitle() {
    if(state.file || (input.value.trim() && input.value!==lastSuggestion)) return;
    lastSuggestion=specialtyById(topic.value)?.title || '';
    input.value=lastSuggestion;
    input.dispatchEvent(new Event('input'));
  }
  discipline.addEventListener('change',()=>{fill();offerTitle();});
  topic.addEventListener('change',offerTitle);
  let timer,version=0;
  const preview=$('route-preview');
  function suggest() {
    const request=++version;
    clearTimeout(timer);
    preview.hidden=true;
    const courseName=input.value.trim();
    const options=planningOptions();
    // Auto detection is a suggestion. Only explicit selections are sent as overrides.
    const profile=identifySpecialty(courseName,[],options.specialtyId);
    $('specialty-guide').textContent=profile
      ? (options.specialtyId?'已指定':'初步识别')+' · '+profile.discipline+' / '+profile.title+'。'+profile.question
      : '专题会决定优先拜访的导师、设施和现场玩法。';
    if(courseName.length<2 || $('world-shell-select').value!=='shell.hewang') return;
    timer=setTimeout(async()=>{
      try {
        const {plan}=await fetchJSON('/api/ai-course/preview',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({courseName,...options})});
        if(request!==version || $('generate-btn').disabled) return;
        const esc=escapeHtml;
        $('path-guide').textContent=(options.lessonPath?'已指定':'初步建议')+' · '+plan.path.name+'。'+plan.path.action;
        preview.innerHTML='<small>河湾学苑　/　探索路线预览</small><h3>'+esc(plan.activity)+' · '+esc(plan.path.name)+'</h3>'+
          '<p>'+esc(plan.path.action)+'</p><ol>'+plan.stops.map((s,i)=>
            '<li><small>'+(i?'候选伙伴 '+i:'先去找')+'</small><b>'+esc(s.mentor)+'</b>'+esc(s.place)+'</li>').join('')+
          '</ol><p>回来和导师聊聊　'+esc(plan.review)+'</p><small>'+esc(plan.level)+'。最终站点会结合讲义和任务数量确定。</small>';
        preview.hidden=false;
      } catch { /* Older servers can still accept a course without previews. */ }
    },220);
  }
  input.addEventListener('input',suggest);
  for(const key of ['specialty-discipline','specialty-topic','lesson-family','lesson-path','education-level','course-duration','world-shell-select'])
    $(key).addEventListener('change',suggest);
  if(requested) offerTitle();
  suggest();
}
document.addEventListener('DOMContentLoaded', () => {
  $('course-name').value = (new URLSearchParams(location.search).get('topic') || '').slice(0, 120);
  initPaths();
  initSpecialties();
  initFilePicker();
  const updateMode = () => {
    $('mode-note').textContent = document.querySelector('.mode-option input:checked').parentElement.querySelector('small').textContent;
  };
  document.querySelector('.mode-field').addEventListener('change', updateMode);
  updateMode();
  let lastJob;
  try { lastJob = sessionStorage.getItem('course-job'); } catch { /* 无会话缓存 */ }
  if (lastJob && !location.search) {
    $('generate-btn').disabled = true;
    startPolling(lastJob);
  }
  $('course-form').addEventListener('submit', handleSubmit);
  $('topic-samples').onclick = e => {
    const sample = e.target.closest('[data-topic]');
    if (!sample) return;
    for(const id of ['specialty-discipline','lesson-family']) {
      $(id).value='';
      $(id).dispatchEvent(new Event('change'));
    }
    $('course-name').value = sample.dataset.topic;
    $('course-name').dispatchEvent(new Event('input'));
    $('course-name').focus();
    $('course-name').scrollIntoView({block:'center'});
    if (state.file) setNote('将结合已选的课程资料备课。');
    else if (document.querySelector('[name=mode]:checked').value === 'deterministic' && /史料|拟人/.test(sample.dataset.topic)) {
      setNote('此示例需要混合模式、AI 增强或上传讲义。');
    } else setNote('');
  };
  $('world-shell-select').addEventListener('change', e => { e.target.dataset.chosen = '1'; });
  $('refresh-worlds').addEventListener('click', loadWorlds);
  loadHealth();
  loadTemplates();
  loadWorldShells();
  loadWorlds();
});
