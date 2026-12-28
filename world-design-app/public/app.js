const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const state = {
  outline: null,
  draft: null,
  selectedIslandId: null,
  world: null,
  worldIslandId: null,
  worldRequest: null,
  gameSpec: null,
  gameSpecIslandId: null,
  gameSpecPlayUrl: null,
  gameSpecPending: null,
  assetCatalog: new Map(),
  teachingPlan: null,
  teachingMethodNames: {},
  teachingFormats: [],
  busy: false,
};

const AUDIENCE_LABELS = {
  'k12-primary': '小学',
  'k12-junior': '初中',
  'k12-senior': '高中',
  undergraduate: '本科',
  graduate: '研究生',
  professional: '职场/专业',
  lifelong: '终身学习',
};

const GRAMMAR_LABELS = {
  archipelago: '群岛',
  district: '城区',
  museum: '博物馆',
  workshop: '工坊',
  laboratory: '实验室',
  'training-ground': '训练场',
  'job-site': '作业现场',
  archive: '档案馆',
  'debate-hall': '辩论厅',
  studio: '工作室',
  observatory: '天文台',
  'memory-palace': '记忆宫殿',
  'spiral-tower': '螺旋塔',
  bazaar: '集市',
  theater: '剧场',
};

const TYPE_LABELS = {
  structure: '结构',
  process: '流程',
  relation: '关系',
  parameter: '参数',
  procedure: '工序',
  memory: '记忆',
  argument: '论证',
  affect: '情感',
  metacognition: '元认知',
};

const ROLE_LABELS = {
  hero: '主角',
  landmark: '地标',
  interactable: '可交互',
  hazard: '危险',
  reward: '奖励',
  prop: '道具',
  terrain: '地形',
  boundary: '边界',
  portal: '传送门',
  gate: '门禁',
  npc: '引导者',
  signage: '路牌',
  'spawn-point': '出生点',
  'collision-proxy': '碰撞代理',
  light: '灯光',
  'vfx-socket': '特效挂点',
  'ui-anchor': 'UI 锚点',
  'ambient-audio': '环境音',
};

const ASSESSMENT_LABELS = {
  diagnostic: '诊断',
  'formative-inline': '即时形成性',
  'gate-check': '门禁',
  quiz: '测验',
  'performance-task': '表现性任务',
  'transfer-task': '迁移任务',
  'teach-back': '教回',
  project: '项目',
  reflection: '反思',
  'self-assessment': '自评',
};

const PHASE_LABELS = {
  launch: '导入',
  model: '示范',
  practice: '练习',
  feedback: '反馈',
  transfer: '迁移',
  consolidate: '巩固',
};

const LEVEL_LABELS = {
  meets: '达标',
  approaching: '接近达标',
  'needs-support': '需要支持',
};

const MATERIAL_KIND_LABELS = {
  source: '来源材料',
  'worked-example': '示范例',
  dataset: '数据集',
  visual: '图示',
  tool: '工具',
};

const PRIMITIVE_LABELS = {
  observe: '观察',
  orbit: '环视',
  zoom: '缩放',
  inspect: '查看',
  highlight: '高亮',
  annotate: '标注',
  compare: '比较',
  sort: '分类',
  classify: '归类',
  assemble: '组装',
  disassemble: '拆解',
  connect: '连接',
  route: '路线',
  trace: '追踪',
  'set-parameter': '调参',
  predict: '预测',
  run: '运行',
  'step-through': '单步',
  'code-edit-run': '改代码并运行',
  'quiz-gate': '答题门禁',
  'dialogue-choice': '对话选择',
  collect: '收集',
  build: '搭建',
  repair: '修复',
  match: '匹配',
  order: '排序',
  measure: '测量',
  'teach-back': '复述',
  reflect: '反思',
  navigate: '导航',
};

const PLANNER_LABELS = {
  curriculum: '课程规划',
  outline: '课程规划',
  world: '世界规划',
  teaching: '教学设计',
  gameplay: '玩法设计',
  interface: '界面设计',
  assets: '素材匹配',
  compiler: '本地编译',
  validation: '合同校验',
};

const ASSET_KIND_LABELS = { image: '图像', audio: '音效', model: '3D 模型（2.5D 场景用）' };

const ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ESCAPE_MAP[char]);
}

function localGamePath(value, prefix) {
  if (typeof value !== 'string' || !value) return '';
  try {
    const url = new URL(value, window.location.origin);
    return url.origin === window.location.origin && url.pathname.startsWith(prefix)
      ? `${url.pathname}${url.search}${url.hash}`
      : '';
  } catch {
    return '';
  }
}

function sourceLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

function asNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function isHexColor(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

function minutesLabel(minutes) {
  const value = asNumber(minutes, 90);
  if (value < 60) return `${value} 分钟`;
  const hours = value / 60;
  return Number.isInteger(hours) ? `${hours} 小时` : `${hours.toFixed(1)} 小时`;
}

async function fetchJson(url, options = {}, timeoutMs = 200_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) {
      throw new Error(data.error || `请求失败（HTTP ${response.status}）`);
    }
    return data;
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('请求超时。模型可能还在生成，请稍后重试。');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function setStatus(stateName, text) {
  const status = $('#api-status');
  status.dataset.state = stateName;
  $('#status-text').textContent = text;
}

async function checkHealth() {
  try {
    const data = await fetchJson('/api/health');
    if (data.hasApiKey) {
      setStatus('online', `${data.model} · 已配置`);
    } else {
      setStatus('offline', '未配置 API Key');
    }
  } catch {
    setStatus('offline', '后端未启动');
  }
}

function showError(message) {
  $('#error-text').textContent = message;
  $('#error-banner').classList.remove('hidden');
}

function hideError() {
  $('#error-banner').classList.add('hidden');
}

function setFormBusy(busy) {
  state.busy = busy;
  $('#generate-outline').disabled = busy;
  $('#generate-first-game').disabled = busy;
  $$('#teaching-planner button').forEach((button) => { button.disabled = busy; });
}

function setPipelineStatus(message = '') {
  const status = $('#pipeline-status');
  status.hidden = !message;
  status.textContent = message;
}

function showOutlineLoading(title, description) {
  $('#empty-state').classList.add('hidden');
  $('#result').classList.add('hidden');
  $('#loading').classList.remove('hidden');
  $('#loading-title').textContent = title;
  $('#loading-sub').textContent = description;
}

function hideLoading() {
  $('#loading').classList.add('hidden');
  $('#result').classList.toggle('hidden', !state.outline);
  $('#empty-state').classList.toggle('hidden', Boolean(state.outline || state.draft));
}

function showWorldLoading(button) {
  button.disabled = true;
  button.firstElementChild.textContent = '正在规划场景…';
}

function restoreWorldButton(button) {
  if (!button) return;
  button.disabled = false;
  button.firstElementChild.textContent = '生成这座岛';
}

function renderOutline(outline, { scroll = true } = {}) {
  state.outline = outline;
  state.world = null;
  state.worldIslandId = null;
  state.worldRequest = null;
  state.gameSpec = null;
  state.gameSpecIslandId = null;
  state.gameSpecPlayUrl = null;
  state.selectedIslandId = outline.islands[0]?.id || null;
  const planned = Boolean(outline.teachingPlan);
  $('#selected-teaching-plan').classList.toggle('hidden', !planned);
  if (planned) {
    $('#selected-teaching-plan-content').innerHTML = renderTeachingPlan(outline.teachingPlan, outline.methodNames, outline.formats);
  }

  $('#result-title').textContent = outline.title || '未命名课程';
  $('#result-subtitle').textContent = outline.subtitle || '';
  $('#big-idea').textContent = outline.bigIdea || '—';

  const meta = [
    ['学科', outline.subjectArea || '—'],
    ['学习者', AUDIENCE_LABELS[outline.audience] || outline.audience || '—'],
    ['时长', minutesLabel(outline.estimatedMinutes)],
    ['知识点', `${outline.knowledgePoints.length} 个`],
    ['岛屿', `${outline.islands.length} 座`],
    ['评估', `${outline.assessments.length} 个`],
  ];

  $('#result-meta').innerHTML = meta
    .map(([label, value]) => `<span class="meta-tag">${esc(label)} <b>${esc(value)}</b></span>`)
    .join('');

  const questions = outline.essentialQuestions || [];
  $('#essential-questions').innerHTML = questions
    .map((question) => `<span>${esc(question)}</span>`)
    .join('');

  renderMap(outline);
  renderKnowledgeList(outline);
  renderActs(outline);
  renderWarnings(outline);

  hideLoading();
  $('#result').classList.remove('hidden');

  if (state.selectedIslandId) {
    selectIsland(state.selectedIslandId, { scroll: false });
  } else {
    renderDetailPlaceholder();
  }

  if (scroll) $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderMap(outline) {
  const svg = $('#map-lines');
  const nodes = $('#map-nodes');
  svg.replaceChildren();
  nodes.replaceChildren();

  const islandById = new Map(outline.islands.map((island) => [island.id, island]));

  for (const path of outline.paths || []) {
    const from = islandById.get(path.from);
    const to = islandById.get(path.to);
    if (!from || !to) continue;

    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', String(asNumber(from.position?.x, 20)));
    line.setAttribute('y1', String(asNumber(from.position?.y, 30)));
    line.setAttribute('x2', String(asNumber(to.position?.x, 80)));
    line.setAttribute('y2', String(asNumber(to.position?.y, 70)));
    line.setAttribute('class', 'map-line');
    line.dataset.from = path.from;
    line.dataset.to = path.to;

    const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
    title.textContent = `${from.title} → ${to.title}${path.label ? `：${path.label}` : ''}`;
    line.append(title);
    svg.append(line);
  }

  outline.islands.forEach((island, index) => {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'island-node';
    node.dataset.id = island.id;
    node.dataset.grammar = island.grammar || 'laboratory';
    node.style.setProperty('--x', String(asNumber(island.position?.x, 20 + index * 20)));
    node.style.setProperty('--y', String(asNumber(island.position?.y, 30 + (index % 3) * 20)));
    node.style.setProperty('--r', String(asNumber(island.radius, 11)));

    node.innerHTML = `
      <span class="island-index">${esc(GRAMMAR_LABELS[island.grammar] || island.grammar || '岛屿')}</span>
      <strong>${esc(island.title)}</strong>
      <small>${island.knowledgePointIds?.length || 0} 个知识点</small>
    `;

    node.addEventListener('click', () => selectIsland(island.id));
    nodes.append(node);
  });

  $('#map-legend').innerHTML = `
    <span><i class="legend-dot"></i>实验室 / 工坊</span>
    <span><i class="legend-dot amber"></i>博物馆 / 档案馆</span>
    <span><i class="legend-dot green"></i>城区 / 作业现场</span>
    <span><i class="legend-dot violet"></i>天文台 / 螺旋塔</span>
  `;

  highlightMap();
}

function highlightMap() {
  $$('.island-node').forEach((node) => {
    const active = node.dataset.id === state.selectedIslandId;
    node.classList.toggle('active', active);
    node.setAttribute('aria-pressed', String(active));
  });

  $$('.map-line').forEach((line) => {
    const active =
      line.dataset.from === state.selectedIslandId || line.dataset.to === state.selectedIslandId;
    line.classList.toggle('active', active);
  });
}

function selectIsland(islandId, { scroll = true } = {}) {
  const island = state.outline?.islands.find((item) => item.id === islandId);
  if (!island) return;

  if (state.selectedIslandId !== islandId) state.worldRequest = null;
  state.selectedIslandId = islandId;
  if (state.worldIslandId !== islandId) {
    state.world = null;
    state.worldIslandId = null;
  }
  if (state.gameSpecIslandId !== islandId) {
    state.gameSpec = null;
    state.gameSpecIslandId = null;
    state.gameSpecPlayUrl = null;
  }

  highlightMap();
  renderDetail(island);

  if (scroll) {
    $('#detail-panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function renderDetailPlaceholder() {
  $('#world-panel')?.classList.add('hidden');
  $('#detail-panel').innerHTML = `
    <div class="detail-placeholder">
      <span class="eyebrow">ISLAND</span>
      <h3>选择一座岛</h3>
      <p>点击地图上的岛屿节点，查看它负责的知识点、故事节拍，并生成单岛世界草案。</p>
    </div>
  `;
}

function renderDetail(island) {
  const outline = state.outline;
  const kps = outline.knowledgePoints.filter((kp) => island.knowledgePointIds?.includes(kp.id));
  const act = outline.acts.find((item) => item.islandIds?.includes(island.id));
  const pathCount = outline.paths.filter(
    (path) => path.from === island.id || path.to === island.id,
  ).length;

  const kpItems = kps.length
    ? kps
        .map(
          (kp) => `
            <li>
              <strong>${esc(kp.title)}</strong>
              <span class="detail-kp-meta">${esc(TYPE_LABELS[kp.type] || kp.type)} · 难度 ${esc(kp.difficulty)}</span>
            </li>
          `,
        )
        .join('')
    : '<li>这座岛还没有绑定知识点。</li>';

  const worldHtml =
    state.world && state.worldIslandId === island.id ? renderWorld(state.world) : '';
  const worldPanel = $('#world-panel');
  if (worldPanel) {
    worldPanel.innerHTML = worldHtml;
    worldPanel.classList.toggle('hidden', !worldHtml);
    bindWorldActions();
  }

  $('#detail-panel').innerHTML = `
    <div class="detail-header">
      <span class="eyebrow">ISLAND / ${esc((GRAMMAR_LABELS[island.grammar] || island.grammar || '岛屿').toUpperCase())}</span>
      <h3>${esc(island.title)}</h3>
      <p>${esc(island.oneLine || '把知识点变成可以走进去的空间。')}</p>
      <div class="detail-tags">
        <span class="tag cyan">${esc(GRAMMAR_LABELS[island.grammar] || island.grammar)}</span>
        <span class="tag">${esc(island.biome || 'abstract')}</span>
        <span class="tag">${kps.length} 个知识点</span>
        <span class="tag">${pathCount} 条连接</span>
        ${act ? `<span class="tag amber">${esc(act.title)}</span>` : ''}
      </div>
    </div>

    <div class="detail-block">
      <h4>负责知识点</h4>
      <ul class="detail-kp-list">${kpItems}</ul>
    </div>

    <div class="detail-block">
      <h4>故事节拍</h4>
      <p>${esc(island.storyBeat || '进入时看见问题，离开时带走一个可验证的结论。')}</p>
    </div>

    <div class="detail-actions">
      <button type="button" class="primary-btn" id="generate-world" ${state.worldRequest ? 'disabled' : ''}>
        <span>${state.worldRequest ? '正在规划场景…' : '生成这座岛'}</span><span class="btn-arrow" aria-hidden="true">→</span>
      </button>
    </div>
  `;

  $('#generate-world')?.addEventListener('click', (event) => generateWorld(event.currentTarget));
}

function renderWorld(world) {
  const entityLabel = new Map((world.entities || []).map((entity) => [entity.id, entity.label]));
  const palette = (world.art?.palette || []).filter(isHexColor);
  const candidates = Array.isArray(world.assetCandidates) ? world.assetCandidates : [];
  const teaching = world.teaching;
  const showTeaching = teaching && !(state.gameSpecIslandId === world.islandId && state.gameSpec?.lessonDesign);

  const entities = (world.entities || [])
    .map(
      (entity) => `
        <article class="entity-card">
          <strong>${esc(entity.label)}</strong>
          <p>${esc(entity.description)}</p>
          <span class="tag">${esc(ROLE_LABELS[entity.role] || entity.role)}</span>
          ${entity.assetId ? `<span class="entity-asset">素材 <span data-asset-label="${esc(entity.assetId)}">${esc(state.assetCatalog.get(entity.assetId)?.label || entity.assetId)}</span></span>` : ''}
        </article>
      `,
    )
    .join('');

  const interactions = (world.interactions || [])
    .map(
      (interaction) => `
        <div class="interaction-row">
          <code>${esc(interaction.primitive)}</code>
          <div>
            <strong>${esc(entityLabel.get(interaction.target) || interaction.target || '目标实体')}</strong>
            <p>${esc(interaction.learnerAction)}</p>
            <p>${esc(interaction.feedback)}</p>
          </div>
        </div>
      `,
    )
    .join('');

  const assessments = (world.assessments || [])
    .map(
      (assessment) => `
        <article class="assessment-card">
          <strong>${esc(ASSESSMENT_LABELS[assessment.type] || assessment.type)}${assessment.gate ? ' · 门禁' : ''}</strong>
          <p>${esc(assessment.prompt)}</p>
          ${
            assessment.successCriteria?.length
              ? `<p><b>通过标准：</b>${assessment.successCriteria.map(esc).join('；')}</p>`
              : ''
          }
        </article>
      `,
    )
    .join('');

  const risks = (world.qaRisks || []).length
    ? `<div class="world-section">
        <h4>待确认风险 <span>${world.qaRisks.length} 条</span></h4>
        <ul class="risk-list">${world.qaRisks.map((risk) => `<li>${esc(risk)}</li>`).join('')}</ul>
      </div>`
    : '';

  return `
    <div class="world-result" id="world-result">
      <div class="world-result-head">
        <span class="eyebrow">单岛草案</span>
        <h3>${esc(world.title)}</h3>
        <p>${esc(world.oneLine)}</p>
      </div>

      <section class="world-section game-section" aria-labelledby="game-design-title">
        <h4 id="game-design-title">${world.playable === false ? '课堂活动任务书' : '关卡设计与试玩'}</h4>
        ${showTeaching ? `<div class="draft-teaching">${renderDesignDetails('本岛教学设计', teachingDetails(teaching))}</div>` : ''}
        <div id="game-slot">${renderGameSlot(world)}</div>
      </section>

      ${candidates.length ? `
        <details class="design-disclosure candidate-list">
          <summary>本岛素材候选 <span>${candidates.length} 项</span></summary>
          <ul>
            ${candidates.map((value) => {
              const id = typeof value === 'string' ? value : value?.id;
              return id ? `<li data-asset-label="${esc(id)}">${esc(state.assetCatalog.get(id)?.label || id)}</li>` : '';
            }).join('')}
          </ul>
        </details>` : ''}

      <div class="world-section">
        <h4>故事接力</h4>
        <div class="story-card">
          <p><b>进岛：</b>${esc(world.entryState)}</p>
          <p><b>出岛：</b>${esc(world.exitState)}</p>
          <p><b>障碍：</b>${esc(world.story?.obstacle)}</p>
          <p><b>揭示：</b>${esc(world.story?.reveal)}</p>
        </div>
      </div>

      <div class="world-section">
        <h4>美术方向 <span>${esc(world.art?.mood || '')}</span></h4>
        <div class="palette-row">
          ${palette.map((color) => `<span class="swatch" style="background:${esc(color)}" title="${esc(color)}"></span>`).join('')}
        </div>
      </div>

      <div class="world-section">
        <h4>实体 <span>${world.entities?.length || 0} 个</span></h4>
        <div class="entity-grid">${entities}</div>
      </div>

      <div class="world-section">
        <h4>交互 <span>${world.interactions?.length || 0} 个</span></h4>
        <div class="interaction-list">${interactions}</div>
      </div>

      <div class="world-section">
        <h4>评估 <span>${world.assessments?.length || 0} 个</span></h4>
        <div class="assessment-list">${assessments}</div>
      </div>

      ${risks}
    </div>
  `;
}

function renderAsset(asset) {
  const src = localGamePath(asset.src, '/game/assets/');
  const source = sourceLink(asset.source);
  const label = asset.label || asset.id;
  const credit = [asset.author, asset.license].filter(Boolean).map(esc).join(' · ');
  let preview = '';
  if (src && asset.kind === 'image') {
    preview = `<div class="asset-image"><img src="${esc(src)}" alt="${esc(label)}" loading="lazy" /></div>`;
  } else if (src && asset.kind === 'audio') {
    preview = `<audio controls preload="none" src="${esc(src)}" aria-label="试听 ${esc(label)}"></audio>`;
  } else if (src) {
    const thumbnail = localGamePath(asset.previewSrc || state.assetCatalog.get(asset.id)?.previewSrc, '/game/assets/');
    preview = `${thumbnail ? `<div class="asset-image"><img src="${esc(thumbnail)}" alt="${esc(label)}的模型预览" loading="lazy" /></div>` : ''}
      <a class="asset-file" href="${esc(src)}" download>下载模型 <span aria-hidden="true">↓</span></a>`;
  }
  return `<article class="asset-record">
    <div class="asset-record-head">
      <strong>${esc(label)}</strong><span>${esc(ASSET_KIND_LABELS[asset.kind] || '素材')}</span>
    </div>
    ${asset.purpose ? `<p>${esc(asset.purpose)}</p>` : ''}
    ${preview}
    ${credit || source ? `<div class="asset-credit">${credit ? `<span>${credit}</span>` : ''}${source ? `<a href="${esc(source)}" target="_blank" rel="noopener">来源</a>` : ''}</div>` : ''}
  </article>`;
}

function renderAssetCatalog() {
  const kind = $('#catalog-kind').value;
  const assets = [...state.assetCatalog.values()].filter((asset) => !kind || asset.kind === kind);
  $('#catalog-content').innerHTML = assets.length ? assets.map(renderAsset).join('') : '<p>该类型暂无素材。</p>';
}

async function loadAssetCatalog() {
  const target = $('#catalog-content');
  target.textContent = '正在读取素材目录…';
  try {
    const response = await fetchJson('/api/assets', {}, 12_000);
    const assets = Array.isArray(response.assets) ? response.assets.filter((item) => item?.id) : [];
    state.assetCatalog = new Map(assets.map((asset) => [asset.id, asset]));
    $('#catalog-count').textContent = assets.length ? `${assets.length} 项` : '';
    renderAssetCatalog();
    for (const label of $$('[data-asset-label]')) {
      const asset = state.assetCatalog.get(label.dataset.assetLabel);
      if (asset) label.textContent = asset.label || asset.id;
    }
  } catch {
    target.innerHTML = '<p>暂时无法读取素材目录。</p><button type="button" class="ghost-btn" id="retry-catalog">重试</button>';
    $('#retry-catalog').addEventListener('click', loadAssetCatalog);
  }
}

function renderDesignDetails(title, rows) {
  const entries = rows.filter(([, value]) => typeof value === 'string' && value.trim());
  if (!entries.length) return '';
  return `<section class="design-detail">
    <h6>${esc(title)}</h6>
    <dl>${entries.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
  </section>`;
}

function teachingDetails(teaching) {
  return [['学习目标', teaching.objective], ['常见误解', teaching.misconception], ['学习证据', teaching.evidence], ['迁移任务', teaching.transfer]];
}

function renderLessonDesign(design) {
  if (!design) return '';
  const teaching = design.teaching || {};
  const gameplay = design.gameplay || {};
  const ui = design.interface || {};
  const stages = Array.isArray(design.stages) ? design.stages.filter((stage) => stage?.role) : [];
  const assets = Array.isArray(design.assets) ? design.assets.filter((asset) => asset?.id) : [];
  const warnings = Array.isArray(design.warnings) ? design.warnings.filter(Boolean) : [];
  const uiAssetLabels = Array.isArray(ui.assetIds) ? ui.assetIds.map((id) => assets.find((asset) => asset.id === id)?.label || id) : [];
  return `<div class="lesson-design">
    ${stages.length ? `<ol class="planner-stages" aria-label="关卡规划阶段">
      ${stages.map((stage) => `<li data-status="${stage.status === 'fallback' ? 'fallback' : 'completed'}">
        <span>${esc(PLANNER_LABELS[stage.role] || stage.role)}</span>
        <small>${stage.status === 'fallback' ? '备用方案' : '已完成'}${stage.model ? ` · ${esc(stage.model)}` : ''}</small>
      </li>`).join('')}
    </ol>` : ''}
    <div class="design-details-grid">
      ${renderDesignDetails('目标与证据', teachingDetails(teaching))}
      ${renderDesignDetails('规则与反馈', [['玩家任务', gameplay.goal], ['成功判定', gameplay.success], ['出错反馈', gameplay.failure], ['重试方式', gameplay.retry]])}
      ${renderDesignDetails('布局与文案', [['标题', ui.heading], ['主操作', ui.primaryAction], ['布局', { focus: '专注布局', overview: '总览布局' }[ui.layout]], ['反馈位置', { inline: '任务区内', sidebar: '侧栏' }[ui.feedbackPlacement]], ['界面素材', uiAssetLabels.join('、')], ['界面说明', Array.isArray(ui.notes) ? ui.notes.join(' · ') : ui.notes]])}
    </div>
    ${ui.frontendBrief ? `<details class="design-disclosure" open>
      <summary>前端布局简报</summary>
      <div class="brief-content">
        <p id="frontend-brief">${esc(ui.frontendBrief)}</p>
        <button type="button" class="ghost-btn" id="copy-brief">复制简报</button>
        <small id="brief-status" role="status"></small>
      </div>
    </details>` : ''}
    ${assets.length ? `<details class="design-disclosure" open>
      <summary>本关已选素材 <span>${assets.length} 项</span></summary>
      <div class="selected-asset-grid">${assets.map(renderAsset).join('')}</div>
    </details>` : ''}
    ${warnings.length ? `<details class="design-disclosure" open>
      <summary>需要复核 <span>${warnings.length} 项</span></summary>
      <ul class="risk-list">${warnings.map((warning) => `<li>${esc(warning)}</li>`).join('')}</ul>
    </details>` : ''}
  </div>`;
}

function renderGameSlot(world, selectedGoalId = state.gameSpec?.assessment?.goalId) {
  if (world.playable === false) {
    return '<p>这座岛提供课堂活动任务书。可按任务书中的交互说明开展活动，并用通过标准检查学习结果。</p>';
  }
  const pending = state.gameSpecPending === world;
  const goals = state.outline?.teachingPlan?.goals.filter((goal) => (
    world.coverage?.some((entry) => entry.goalId === goal.id)
    && (state.outline.formats?.find((format) => format.id === goal.format)?.playable
      ?? ['route', 'branch'].includes(goal.format))
  )) || [];
  const goalPicker = goals.length > 1 ? `
    <label class="field">
      <span>本次关卡目标</span>
      <select id="game-goal" ${pending ? 'disabled' : ''}>
        ${goals.map((goal) => `<option value="${esc(goal.id)}" ${goal.id === selectedGoalId ? 'selected' : ''}>${esc(goal.objective)}</option>`).join('')}
      </select>
    </label>` : '';
  const generationNote = pending ? '<p class="plan-progress" role="status"><span class="mini-spinner" aria-hidden="true"></span> 正在生成玩法并规划素材与界面。完成后会显示设计结果和试玩入口。</p>' : '';
  const ready = state.gameSpec && state.gameSpecIslandId === world.islandId;
  if (!ready) {
    return `
      <div class="game-spec-empty">
        ${generationNote || '<p>用本岛的目标、交互和素材生成关卡，随后查看设计方案并试玩。</p>'}
        ${goalPicker}
        <button type="button" class="primary-btn" id="generate-game" ${pending ? 'disabled' : ''}>
          <span>${pending ? '正在生成…' : '生成可玩关卡'}</span><span class="btn-arrow" aria-hidden="true">→</span>
        </button>
      </div>
    `;
  }

  const spec = state.gameSpec;
  const playUrl = `/ai-course.html?topic=${encodeURIComponent($('#course').value.trim())}`;
  const nodes = (spec.entities || [])
    .map((entity, index) => `<span class="node-pill"><b>${index + 1}</b>${esc(entity.label)}</span>`)
    .join('');

  return `
    <div class="game-spec-card ready">
      <div class="game-spec-head">
        <div>
          <h5>${esc(spec.title)}</h5>
          <p>${esc(spec.coreLoop?.goal || spec.mechanic?.instruction || '')}</p>
        </div>
        <span class="game-duration">${esc(spec.durationMinutes)} 分钟</span>
      </div>
      ${goalPicker}
      <div class="game-plan-actions">
        <a class="primary-btn game-launch" href="${esc(playUrl)}" target="_blank" rel="noopener">
          <span>在 Godot 中生成世界</span><span class="btn-arrow" aria-hidden="true">→</span>
        </a>
        <button type="button" class="ghost-btn" id="generate-game" ${pending ? 'disabled' : ''}>${pending ? '正在生成…' : '重新生成'}</button>
      </div>
      ${generationNote}
      ${spec.lessonDesign ? renderLessonDesign(spec.lessonDesign) : `<div class="node-pills">${nodes}</div>`}
    </div>
  `;
}

function bindWorldActions() {
  $('#generate-game')?.addEventListener('click', (event) => generateGameSpec(event.currentTarget));
  $('#copy-brief')?.addEventListener('click', copyFrontendBrief);
}

async function copyFrontendBrief() {
  const brief = $('#frontend-brief');
  const status = $('#brief-status');
  try {
    await navigator.clipboard.writeText(brief.textContent);
    status.textContent = '已复制。';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(brief);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    status.textContent = '已选中简报，可以手动复制。';
  }
}

async function generateGameSpec(button, { course = $('#course').value.trim(), language = $('#language').value } = {}) {
  const { outline, world, selectedIslandId: islandId } = state;
  if (!outline || !world || !islandId || !button || button.disabled || state.gameSpecPending === world) return;
  if (state.worldIslandId !== islandId) {
    showError('单岛草案和当前岛屿不一致，请重新生成这座岛。');
    return;
  }

  hideError();
  const restoreFocus = document.activeElement === button;
  const goalId = $('#game-goal')?.value;
  state.gameSpecPending = world;
  const slot = $('#game-slot');
  slot.innerHTML = renderGameSlot(world, goalId);
  bindWorldActions();
  let failure = '';

  try {
    const data = await fetchJson('/api/game-spec', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        course: course || outline.title,
        outline,
        islandId,
        world,
        language,
        goalId,
      }),
    }, 650_000);

    if (state.outline !== outline || state.world !== world) return;
    state.gameSpec = data.gameSpec;
    state.gameSpecIslandId = data.gameSpec.islandId;
    state.gameSpecPlayUrl = data.playUrl;
    if (data.gameSpec.lessonDesign) $('.draft-teaching')?.remove();
  } catch (error) {
    failure = error.message || '生成可玩关卡失败。';
  } finally {
    if (state.gameSpecPending === world) state.gameSpecPending = null;
    if (state.outline === outline && state.world === world) {
      const currentSlot = $('#game-slot');
      const mayFocus = restoreFocus && document.activeElement === document.body;
      currentSlot.innerHTML = renderGameSlot(world, goalId);
      if (failure) {
        currentSlot.insertAdjacentHTML('afterbegin', `<div class="inline-error" role="alert">${esc(failure)}</div>`);
      }
      bindWorldActions();
      if (mayFocus) $(failure ? '#generate-game' : '.game-launch', currentSlot)?.focus({ preventScroll: true });
    }
  }
  return !failure && state.outline === outline && state.world === world;
}

function renderKnowledgeList(outline) {
  const items = outline.knowledgePoints
    .map((kp, index) => {
      const island = outline.islands.find((item) => item.knowledgePointIds?.includes(kp.id));
      return `
        <article class="knowledge-item" data-kp="${esc(kp.id)}">
          <span class="kp-index">${String(index + 1).padStart(2, '0')}</span>
          <div>
            <strong>${esc(kp.title)}</strong>
            <p>${esc(kp.why)}</p>
          </div>
          <span class="kp-meta">
            <span>${esc(TYPE_LABELS[kp.type] || kp.type)}</span>
            <span>难度 ${esc(kp.difficulty)}</span>
            ${island ? `<span>${esc(island.title)}</span>` : ''}
          </span>
        </article>
      `;
    })
    .join('');

  $('#knowledge-list').innerHTML = items;

  $$('.knowledge-item').forEach((item) => {
    item.addEventListener('click', () => {
      const island = outline.islands.find((candidate) =>
        candidate.knowledgePointIds?.includes(item.dataset.kp),
      );
      if (island) selectIsland(island.id);
    });
  });
}

function renderActs(outline) {
  $('#acts-list').innerHTML = outline.acts
    .map(
      (act, index) => `
        <article class="act-item">
          <span class="act-number">${String(index + 1).padStart(2, '0')}</span>
          <div>
            <strong>${esc(act.title)}</strong>
            <p>${esc(act.goal)}</p>
            <p class="muted-small">${act.islandIds?.length || 0} 座岛</p>
          </div>
        </article>
      `,
    )
    .join('');
}

function renderWarnings(outline) {
  const warnings = outline.warnings || [];
  const panel = $('#warnings-panel');
  if (!warnings.length) {
    panel.classList.add('hidden');
    return;
  }
  panel.classList.remove('hidden');
  $('#warnings-list').innerHTML = warnings.map((warning) => `<li>${esc(warning)}</li>`).join('');
}

const LEGACY_FORMAT_LABELS = {
  route: '2.5D 路线', branch: 'B+ 树点查', 'cpu-datapath': 'CPU 指令调试台', quiz: '测验', discussion: '讨论', experiment: '实验', practice: '练习',
};
const WORLD_APPROACH_LABELS = {
  'guided-tour': '导览', mission: '任务', investigation: '调查', studio: '工作室',
};

function renderTeachingPlan(plan, methodNames = {}, formats = []) {
  state.teachingPlan = plan;
  state.teachingMethodNames = methodNames;
  state.teachingFormats = formats;
  const { intro, practice, feedback, transfer } = plan.timeBudget;
  const formatById = new Map(formats.map((format) => [format.id, format]));
  const methodLine = `<p><strong>${esc(methodNames[plan.primaryMethodId] || plan.primaryMethodId)}</strong> · ${esc(plan.methodRationale)}</p>`;
  const download = '<button class="ghost-btn" type="button" data-download-lesson>下载教案 Markdown</button>';

  if (plan.planVersion !== 2) {
    return `
      ${methodLine}
      <p class="muted">导入 ${intro} 分 / 练习 ${practice} 分 / 反馈 ${feedback} 分 / 迁移 ${transfer} 分</p>
      <div class="planning-cards">
        ${plan.goals.map((goal) => {
          const format = formatById.get(goal.format);
          const label = format?.label || LEGACY_FORMAT_LABELS[goal.format] || goal.format;
          const playable = format?.playable ?? ['route', 'branch'].includes(goal.format);
          return `<article class="assessment-card">
          <strong>${esc(goal.objective)}</strong>
          <p>${esc(methodNames[goal.methodId] || goal.methodId)} · ${esc(label)} · ${playable ? '可玩关卡' : '课堂活动'}</p>
          <p>操作 · ${esc(goal.learnerAction)}</p>
          <p>证据 · ${esc(goal.evidence)}</p>
          <p>迁移 · ${esc(goal.transfer)}</p>
        </article>`;
        }).join('')}
      </div>
      ${plan.warnings.length ? `<ul class="risk-list">${plan.warnings.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>` : ''}
      ${download}
    `;
  }

  const knowledge = (plan.knowledgePoints || []).map((kp) => {
    const content = kp.content || {};
    return `
      <details class="dossier-card">
        <summary>
          <strong>${esc(kp.title)}</strong>
          <span class="muted">${esc(TYPE_LABELS[kp.type] || kp.type)} · 难度 ${esc(kp.difficulty)} · ${esc(kp.id)}</span>
        </summary>
        <p><span class="dossier-label">为什么重要</span>${esc(kp.why)}</p>
        <p><span class="dossier-label">核心规则</span>${esc(content.coreClaim)}</p>
        <p><span class="dossier-label">示范例</span>${esc(content.workedExample)}</p>
        <p><span class="dossier-label">边界/反例</span>${esc(content.boundaryCase)}</p>
        <p><span class="dossier-label">掌握证据</span>${esc(kp.evidence)}</p>
      </details>`;
  }).join('');

  const goals = (plan.goals || []).map((goal) => {
    const format = formatById.get(goal.format);
    const label = format?.label || LEGACY_FORMAT_LABELS[goal.format] || goal.format;
    const playable = format?.playable ?? ['route', 'branch'].includes(goal.format);
    const world = goal.worldAffordance || {};
    const misconceptions = (goal.misconceptions || []).map((item) => `
      <article class="misconception-card">
        <strong>${esc(item.statement)}</strong>
        <p><span class="muted">表现</span> ${esc(item.symptom)}</p>
        <p><span class="muted">探查</span> ${esc(item.probe)}</p>
        <p><span class="muted">支架</span> ${esc(item.remediation)}</p>
        <code>${esc(item.id)}</code>
      </article>`).join('');
    const rubric = (goal.evidenceRubric || []).map((item) => `
      <tr><td>${esc(LEVEL_LABELS[item.level] || item.level)}</td><td>${esc(item.descriptor)}</td></tr>`).join('');
    const hints = (goal.hintLadder || []).map((hint) => `<li>${esc(hint)}</li>`).join('');
    const failures = (goal.failureModes || []).map((item) => `
      <li><b>${esc(item.symptom)}</b> → <code>${esc(item.misconceptionId)}</code><br>${esc(item.nextMove)}</li>`).join('');
    return `
      <article class="assessment-card goal-card">
        <strong>${esc(goal.id)} · ${esc(goal.objective)}</strong>
        <p>${esc(methodNames[goal.methodId] || goal.methodId)} · ${esc(label)} · ${playable ? '可玩关卡' : '课堂活动'}</p>
        <p><span class="dossier-label">操作</span>${esc(goal.learnerAction)}</p>
        <p><span class="dossier-label">证据</span>${esc(goal.evidence)}</p>
        <p><span class="dossier-label">迁移</span>${esc(goal.transfer)}</p>
        <div class="world-affordance">
          <span class="tag cyan">可改 · ${esc(world.manipulable)}</span>
          <span class="tag">可见 · ${esc(world.observable)}</span>
          <span class="tag amber">不变 · ${esc(world.invariant)}</span>
          <span class="tag">${esc(PRIMITIVE_LABELS[world.primitive] || world.primitive)}</span>
          <span class="tag">${esc(GRAMMAR_LABELS[world.grammar] || world.grammar)}</span>
        </div>
        <div class="misconception-grid">${misconceptions}</div>
        <table class="rubric-table"><thead><tr><th>档位</th><th>可观察描述</th></tr></thead><tbody>${rubric}</tbody></table>
        <details><summary>提示阶梯（${(goal.hintLadder || []).length} 级）</summary><ol class="hint-list">${hints}</ol></details>
        <details><summary>错误诊断（${(goal.failureModes || []).length} 条）</summary><ul class="failure-list">${failures}</ul></details>
      </article>`;
  }).join('');

  const flow = (plan.lessonFlow || []).map((beat) => `
    <li>
      <div class="flow-head"><strong>${esc(beat.title)}</strong><span class="tag">${esc(PHASE_LABELS[beat.phase] || beat.phase)} · ${esc(beat.minutes)} 分</span></div>
      <p><span class="dossier-label">教师</span>${esc(beat.teacherMove)}</p>
      <p><span class="dossier-label">学生</span>${esc(beat.studentMove)}</p>
      <p><span class="dossier-label">产出</span>${esc(beat.artifact)}</p>
      <p><span class="dossier-label">检查点</span>${esc(beat.checkpoint)}</p>
      <p class="muted">目标 ${(beat.goalIds || []).map(esc).join('、')}</p>
    </li>`).join('');

  return `
    ${methodLine}
    <p class="muted">导入 ${intro} 分 / 练习 ${practice} 分 / 反馈 ${feedback} 分 / 迁移 ${transfer} 分 · 共 ${plan.knowledgePoints.length} 个知识点 · ${plan.goals.length} 个场景</p>
    <details class="dossier-block" open>
      <summary>知识结构（${(plan.knowledgePoints || []).length}）</summary>
      ${knowledge}
    </details>
    <details class="dossier-block" open>
      <summary>学习目标与下游交接（${(plan.goals || []).length}）</summary>
      <div class="planning-cards">${goals}</div>
    </details>
    <details class="dossier-block" open>
      <summary>课时流程（${(plan.lessonFlow || []).length} 拍）</summary>
      <ol class="flow-list">${flow}</ol>
    </details>
    <details class="dossier-block">
      <summary>风险与待补</summary>
      ${plan.warnings.length ? `<ul class="risk-list">${plan.warnings.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>` : '<p class="muted">未记录风险。</p>'}
    </details>
    ${download}
  `;
}

function renderDraft() {
  const panel = $('#teaching-planner');
  panel.classList.toggle('hidden', !state.draft);
  if (!state.draft) return;
  const { plan, methods, formats, candidates, resourceNames = {} } = state.draft;
  const methodNames = Object.fromEntries(methods.map((method) => [method.id, method.name]));
  panel.innerHTML = `
    <h2 id="teaching-plan-title" tabindex="-1">${esc(plan.title)}</h2>
    ${renderTeachingPlan(plan, methodNames, formats)}
    <button class="primary-btn" type="button" id="generate-world-plans">生成世界候选</button>
    ${candidates ? `
      <h3 id="world-candidate-title" tabindex="-1">选择世界方案</h3>
      <div class="planning-cards">
        ${candidates.map((candidate, index) => `<article class="assessment-card">
          <strong>${esc(candidate.title)}</strong>
          <p>${esc(WORLD_APPROACH_LABELS[candidate.approach])} · ${esc(candidate.premise)}</p>
          <ol>${candidate.islands.map((island) => `<li><b>${esc(island.title)}</b> · ${esc(island.oneLine)}
            <br><small>${island.layout === 'focus' ? '专注布局' : '带进度布局'}</small>
            ${island.resourceIds.length ? `<br><small>复用资源 · ${island.resourceIds.map((id) => esc(resourceNames[id] || id)).join('、')}</small>` : ''}
          </li>`).join('')}</ol>
          ${candidate.resourceGaps.length ? `<p>待补资源 · ${candidate.resourceGaps.map(esc).join('；')}</p>` : ''}
          <button class="ghost-btn" type="button" data-candidate="${index}">采用「${esc(candidate.title)}」</button>
        </article>`).join('')}
      </div>` : ''}
  `;
  $('#generate-world-plans').addEventListener('click', () => generateWorldPlans());
  $$('[data-candidate]', panel).forEach((button) => {
    button.addEventListener('click', () => selectWorldPlan(Number(button.dataset.candidate)));
  });
}

function postPlanning(url, body) {
  return fetchJson(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }, 600_000);
}

async function generateOutline({ playFirst = false } = {}) {
  if (state.busy) return;

  hideError();
  const course = $('#course').value.trim();
  if (course.length < 2) {
    showError('请先输入课程主题，至少 2 个字。');
    $('#course').focus();
    return;
  }

  setFormBusy(true);
  setPipelineStatus('正在生成教学规划…');
  showOutlineLoading('正在生成教学规划…', '模型会匹配教学法，确定学生的操作、证据和课时分配。');

  try {
    const data = await postPlanning('/api/learning-plan', {
      course,
      audience: $('#audience').value,
      duration: Number($('#duration').value),
      language: $('#language').value,
      background: $('#background').value,
      sourceText: $('#source-text').value,
      learningGoals: $('#learning-goals').value.split(/\r?\n/u).map((goal) => goal.trim()).filter(Boolean),
    });
    state.draft = { input: data.input, plan: data.plan, methods: data.methods, formats: data.formats, playFirst };
    renderDraft();
    $('#teaching-plan-title').focus();
  } catch (error) {
    showError(error.message || '生成教学规划失败。');
    return;
  } finally {
    hideLoading();
    setPipelineStatus();
    setFormBusy(false);
  }
  if (playFirst) await generateWorldPlans();
}

async function generateWorldPlans() {
  if (!state.draft || state.busy) return;
  hideError();
  setFormBusy(true);
  setPipelineStatus('正在匹配资源与生成世界候选…');
  try {
    const { input, plan } = state.draft;
    const data = await postPlanning('/api/world-plans', { input, plan });
    state.draft.candidates = data.candidates;
    state.draft.resourceNames = data.resourceNames;
    renderDraft();
    $('#world-candidate-title').focus();
  } catch (error) {
    showError(error.message || '生成世界候选失败。');
  } finally {
    setPipelineStatus();
    setFormBusy(false);
  }
}

async function selectWorldPlan(index) {
  if (!state.draft?.candidates || state.busy) return;
  const { input, plan, candidates, playFirst } = state.draft;
  hideError();
  setFormBusy(true);
  try {
    const { outline } = await postPlanning('/api/select-world-plan', { input, plan, candidates, index });
    state.draft = null;
    renderDraft();
    renderOutline(outline);
    if (!playFirst) return;
    const playableFormats = new Set(outline.formats.filter((format) => format.playable).map((format) => format.id));
    const playable = new Set(plan.goals.filter((goal) => playableFormats.has(goal.format)).map((goal) => goal.id));
    const first = outline.islands.find((island) => island.goalIds.some((id) => playable.has(id)));
    if (!first) {
      setPipelineStatus('本方案由课堂活动组成。可选择一座岛生成任务书。');
      return;
    }
    selectIsland(first.id, { scroll: false });
    setPipelineStatus('世界方案已选定，正在生成首座可玩的岛…');
    const world = await generateWorld($('#generate-world'), { scroll: false });
    if (!world) {
      setPipelineStatus('世界方案已保留，可再次生成单岛。');
      return;
    }
    setPipelineStatus('首岛草案已生成，正在生成关卡设计…');
    const ready = await generateGameSpec($('#generate-game'));
    if (ready) {
      setPipelineStatus('首个关卡已生成，可以试玩。');
      $('#game-slot')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      $('.game-launch')?.focus({ preventScroll: true });
    } else {
      setPipelineStatus('首岛草案已保留。可从关卡设计面板继续。');
      if (state.world === world) $('#game-slot')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  } catch (error) {
    setPipelineStatus();
    showError(error.message || '采用世界方案失败。');
  } finally {
    setFormBusy(false);
  }
}

async function generateWorld(button, { course = $('#course').value.trim(), language = $('#language').value, scroll = true } = {}) {
  const { outline, selectedIslandId: islandId } = state;
  if (!outline || !islandId || !button || button.disabled) return;

  hideError();
  showWorldLoading(button);
  const request = Symbol('world');
  state.worldRequest = request;

  try {
    const data = await fetchJson('/api/world', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        course: course || outline.title,
        outline,
        islandId,
        language,
      }),
    }, 400_000);

    if (state.worldRequest !== request) return;
    state.worldRequest = null;
    state.world = data.world;
    state.worldIslandId = data.world.islandId;
    state.gameSpec = null;
    state.gameSpecIslandId = null;
    state.gameSpecPlayUrl = null;
    const island = outline.islands.find((item) => item.id === islandId);
    if (island) renderDetail(island);
    if (scroll) $('#world-result')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return data.world;
  } catch (error) {
    if (state.worldRequest !== request) return;
    restoreWorldButton($('#generate-world'));
    showError(error.message || '生成单岛草案失败。');
  } finally {
    if (state.worldRequest === request) state.worldRequest = null;
  }
}

function downloadJson() {
  if (!state.outline) return;
  const payload = {
    exportedAt: new Date().toISOString(),
    outline: state.outline,
    world: state.world,
    gameSpec: state.gameSpec,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `world-design-${Date.now()}.json`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

async function downloadLessonPlan(button) {
  if (!state.teachingPlan || button.disabled) return;
  button.disabled = true;
  try {
    const data = await fetchJson('/api/lesson-plan/markdown', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        plan: state.teachingPlan,
        methodNames: state.teachingMethodNames,
        formats: state.teachingFormats,
      }),
    }, 60_000);
    const blob = new Blob([data.markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `教案-${state.teachingPlan.title || '未命名'}.md`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    showError(error.message || '导出教案失败。');
  } finally {
    button.disabled = false;
  }
}

async function restoreLatest() {
  try {
    const response = await fetch('/api/latest', { cache: 'no-store' });
    if (!response.ok) return;

    const data = await response.json();
    if (!data.outline || state.outline || state.busy) return;

    renderOutline(data.outline, { scroll: false });

    if (data.gameSpec?.islandId) {
      state.gameSpec = data.gameSpec;
      state.gameSpecIslandId = data.gameSpec.islandId;
      state.gameSpecPlayUrl = data.playUrl || data.gameSpec.playUrl || null;
    }

    if (data.world?.islandId) {
      state.world = data.world;
      state.worldIslandId = data.world.islandId;
      const island = data.outline.islands.find((item) => item.id === data.world.islandId);
      if (island) selectIsland(island.id, { scroll: false });
    }
  } catch (error) {
    // 没有历史结果时静默忽略，不影响正常使用。
    console.warn('[restore] 无法恢复上次结果', error);
  }
}

$('#outline-form').addEventListener('submit', (event) => {
  event.preventDefault();
  if (event.submitter?.id === 'generate-first-game') {
    location.href = `/ai-course.html?topic=${encodeURIComponent($('#course').value.trim())}`;
    return;
  }
  generateOutline();
});

$$('.example-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    $('#course').value = chip.dataset.course || '';
    $('#course').focus();
  });
});

$('#error-close').addEventListener('click', hideError);
$('#download-json').addEventListener('click', downloadJson);
document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-download-lesson]');
  if (button) downloadLessonPlan(button);
});
$('#open-asset-library').addEventListener('click', () => { $('#asset-library').open = true; });
$('#catalog-kind').addEventListener('change', renderAssetCatalog);
if (location.hash === '#asset-library') $('#asset-library').open = true;

checkHealth();
restoreLatest();
loadAssetCatalog();
