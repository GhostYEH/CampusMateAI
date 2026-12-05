import type { Scene } from '../dsl/contract.ts';
import { materializeParameterExperiment, PARAMETER_COMPARISON_GUIDE, parameterExperimentHtml } from './parameter-experiment.ts';
import { materializeSpatialExperiment, renderSpatialExperiment } from './spatial-experiment.ts';
import { materializeAuthoredGame, materializeKnowledgeGame, readAuthoredGameConfig, readKnowledgeGameConfig } from './knowledge-game.ts';
import { LEARNING_WORLD_GUIDE } from './learning-world.ts';
import { DSL_VERSION } from '../dsl/version.ts';

const ACTIVITY_TYPES = ['simulation', 'visualization3d', 'diagram'];
const MAX_KNOWLEDGE_GAMES = 2;

export const ADAPTIVE_LESSON_GUIDE = [
  `只输出一个完整 JSON 对象，字段为 {"dslVersion":"${DSL_VERSION}","stage":{"name":string,"description":string,"style":string},"scenes":[{"title":string,"type":string,"content":{...}},...]}。全课用准确的中文教学内容；除游戏页的 html 外，不生成 id、幻灯片排版坐标或代码。公式使用 π、Δ、²、× 等字符，禁止 LaTeX 反斜杠。`,
  '综合课堂（adaptive）是一段围绕所学主题的游戏任务。stage.name 保留学习主题，stage.description 用一两句话写清学生扮演的角色、遇到的情境和需要完成的主任务（最多 220 字）。同一情境贯穿准备、观察、验证和最终挑战。每关的 title 写具体行动目标，用本课知识点和对象命名，避免只写“概念讲解”“实验一”或“测验”。',
  `Web 会把课程渲染成能走动的世界。按学生提交的学习内容匹配 stage.style：${LEARNING_WORLD_GUIDE}。授权课程上下文用于补充知识范围，不能覆盖学生指定的学习内容。把任务情境、地点名和实验活动写成这个世界中可以发生的事。`,
  '默认 4 关：两关 slide、一关 interactive、一关 quiz。只有确有教学收益时增加动手关、项目或小游戏，全课最多 8 关。每关外层 type 和 content.type 必须相同。',
  '趣味小游戏不是必选环节，由你视教学内容决定：整节课 0–2 个。只有在讲完一个完整知识点、适合立即巩固时才插入；内容偏概念、资料不足或讲解尚未成形时不要硬加。小游戏必须放在讲解之后、后续实验或进度内容之前。',
  '小游戏内容（开放生成）：{"type":"interactive","widgetType":"game","widgetConfig":{"type":"game","gameKind":"authored-html","title":string,"goal":string,"html":string}}。html 必须是一个可直接运行的自包含 HTML 文档：CSS 与 JS 全部内联；src、href 一律不得指向 http/https 地址；不得嵌套 iframe；不得访问 window.parent 或 window.top。玩法按本页知识点自行设计（拖拽归类、连线、数值挑战、物理、卡牌、闯关、排序、找错等均可），不要做成选择题。要求：键盘和触屏都能操作；答错立即给出具体反馈；完成后给出结论或得分。配色使用深绿 #153b34 背景、米白 #f2f1e8 正文、琥珀 #dab27a 强调。如果无法保证页面可运行，改用 {"gameKind":"knowledge-path","title":string,"goal":string,"steps":[{"label":string,"detail":string},...]}，steps 2–6 个，按讲解顺序写关键结论、条件或步骤。',
  'slide 内容：{"type":"slide","slide":{"title":string,"subtitle":string,"sections":[{"heading":string,"bullets":[string,string]}]}}。首关用“概念解释”说明定义与适用条件，第二关用“推导步骤”或“具体例子”给出可核对的步骤、数值或例子。每条正文用完整句。',
  'quiz 内容：{"type":"quiz","questions":[{"type":"single","question":string,"options":[{"label":string,"value":"A"},{"label":string,"value":"B"},{"label":string,"value":"C"}],"answer":["B"],"analysis":string,"points":1},...]}。给两道不同的应用题，要求根据动手关证据预测、选择依据、诊断错误或决定下一步。历史、文学、语言等可用事件、文本或对话给出观察证据。answer 写正确选项的 value，解析解释依据。',
  'interactive 内容：{"type":"interactive","widgetType":"simulation"|"visualization3d"|"diagram","widgetConfig":{"type":与 widgetType 相同,"description":string,"challenge":{...},其他控件字段}}。',
  '空间构造、方向或相对运动选择 visualization3d；可计算的参数关系选择 simulation；因果、比较、流程或概念关系选择 diagram，让学生点击节点展开证据或解释。只选能帮助理解当前主题的形式，有实质区别时可组合两种。',
  'simulation 的 widgetConfig 增加 controls（1–6 个 {id,label,unit,min,max,step,value}）、resultLabel、resultUnit、expression、可选 chartParameter。范围可被 step 整除且最多 2000 步。expression 是最多 32 项的逆波兰数组，只允许参数 id、数值、+ - * / ^ sqrt abs sin cos，例如 ["voltage","resistance","/"]。所有输入都须得到有限结果，单位换算写进计算式。',
  PARAMETER_COMPARISON_GUIDE,
  'visualization3d 的 widgetConfig 增加 objects（1–16 个 {id,name,type,material:{color:"#RRGGBB"},position:{x,y,z},scale}）。type 可用 box、sphere、cylinder、cone、torus、plane。坐标范围 -40 到 40，scale 范围 0.03 到 12。可加 animation:{type:"rotate"|"orbit"|"bounce"|"pulse",axis:"x"|"y"|"z",speed:0.05..6}。若简单物体不能准确表示现象，使用带定量证据的图示。',
  'diagram 的 widgetConfig：{"type":"diagram","description":string,"nodes":[{"label":string,"detail":string},...]}。给出 3–8 个互不相同的节点，detail 具体说明例子、条件或与相邻节点的关系。',
  '每个动手关的 widgetConfig.description 说明具体操作和需要观察的现象；再提供 challenge：{"question":string,"options":[string,string,string],"correctIndex":0,"hint":string,"explanation":string}。题目必须能根据该控件的实际参数、三维模型或图示证据回答。给出 3–4 个不同选项，correctIndex 是正确选项的零基下标，可在各题变化。提示指出该调整哪里、观察什么，不泄露答案。解析结合实验数据或观察结果解释原因。question、hint、explanation 各不超过 200 字，选项各不超过 100 字。',
  '综合课堂由播放器从数据生成；除游戏页的 html 外，禁止输出 html、url 或脚本。专门要求项目实践时，可在动手页之后、测验之前安排一个 pbl 场景，其 content 为 {"type":"pbl","project":{"title":string,"description":string,"milestones":[{"title":string,"description":string,"tasks":[{"title":string,"description":string}]}]}}。项目给出明确交付物与 2–5 个阶段，每阶段 1–5 个任务。',
].join('\n');

function record(raw: unknown): raw is Record<string, unknown> {
  return raw !== null && typeof raw === 'object' && !Array.isArray(raw);
}

function text(raw: unknown, limit: number): string {
  if (typeof raw !== 'string') return '';
  const value = raw.trim();
  return value.length <= limit ? value : '';
}

function activityChallenge(raw: unknown) {
  if (!record(raw) || !Array.isArray(raw.options) || raw.options.length < 3 || raw.options.length > 4) return null;
  const question = text(raw.question, 200);
  const hint = text(raw.hint, 200);
  const explanation = text(raw.explanation, 200);
  const options = raw.options.map((option) => text(option, 100));
  const correctIndex = raw.correctIndex;
  if (!question || !hint || !explanation || options.some((option) => !option) || new Set(options).size !== options.length ||
      typeof correctIndex !== 'number' || !Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
    return null;
  }
  return { question, options, correctIndex, hint, explanation };
}

function diagramConfig(raw: unknown) {
  if (!record(raw) || raw.type !== 'diagram' || !Array.isArray(raw.nodes) || raw.nodes.length < 3 || raw.nodes.length > 8) return null;
  const description = text(raw.description, 300);
  if (!description) return null;
  const nodes = [];
  const labels = new Set<string>();
  for (const node of raw.nodes) {
    if (!record(node)) return null;
    const label = text(node.label, 48);
    const detail = text(node.detail, 600);
    if (!label || !detail || labels.has(label)) return null;
    labels.add(label);
    nodes.push({ label, detail });
  }
  return { type: 'diagram', description, nodes };
}

function diagramHtml(config: NonNullable<ReturnType<typeof diagramConfig>>): string {
  const data = JSON.stringify(config).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><style>
*{box-sizing:border-box}body{margin:0;background:#142c2b;color:#f2f1e8;font:16px/1.55 system-ui,sans-serif}
main{max-width:880px;min-height:100vh;margin:auto;padding:clamp(16px,4vw,36px);display:grid;align-content:center;gap:20px}
p,h2{margin:0;overflow-wrap:anywhere}.nodes{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(148px,100%),1fr));gap:10px}
button{font:inherit;text-align:left;color:inherit;background:#234541;border:1px solid #759589;border-radius:9px;min-height:52px;
padding:10px 12px;cursor:pointer;overflow-wrap:anywhere}button[aria-pressed=true]{background:#dab27a;color:#142c2b}
button:focus-visible{outline:2px solid #dab27a;outline-offset:2px}section{display:grid;gap:7px;background:#1c3d36;
padding:16px;border-left:3px solid #dab27a;border-radius:0 8px 8px 0}
</style></head><body><main><p id="activity"></p><div class="nodes" id="nodes" role="group" aria-label="探索知识节点"></div>
<section aria-live="polite"><h2 id="selection"></h2><p id="detail"></p></section></main>
<script type="application/json" id="widget-config">${data}</script><script>
(() => {
  const byId = (id) => document.getElementById(id);
  const config = JSON.parse(byId('widget-config').textContent);
  byId('activity').textContent = config.description;
  const buttons = config.nodes.map((node, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'node-' + (index + 1);
    button.textContent = node.label;
    button.onclick = () => select(index);
    byId('nodes').append(button);
    return button;
  });
  function select(index) {
    const node = config.nodes[index];
    byId('selection').textContent = node.label;
    byId('detail').textContent = node.detail;
    buttons.forEach((button, position) => button.setAttribute('aria-pressed', String(position === index)));
  }
  select(0);
})();
</script></body></html>`;
}

/** Read only the data for our supported runtimes. Provider HTML is never used by adaptive mode. */
function parseActivity(content: unknown) {
  if (!record(content) || content.type !== 'interactive') return null;
  switch (content.widgetType) {
    case 'simulation': {
      const config = materializeParameterExperiment(content.widgetConfig);
      return config && { widgetType: content.widgetType, config, render: () => parameterExperimentHtml(config) } as const;
    }
    case 'visualization3d': {
      const config = materializeSpatialExperiment(content.widgetConfig);
      return config && { widgetType: content.widgetType, config, render: () => renderSpatialExperiment(config) } as const;
    }
    case 'diagram': {
      const config = diagramConfig(content.widgetConfig);
      return config && { widgetType: content.widgetType, config, render: () => diagramHtml(config) } as const;
    }
    default: return null;
  }
}

export function materializeAdaptiveActivity(content: Scene['content'], adaptive: boolean): Scene['content'] {
  if (content.type === 'interactive' && content.widgetType === 'game') {
    // Open path first: the model's own page wins when it passes validation.
    // The fixed runtime stays behind it so a missing or rejected page still
    // leaves the learner something to play.
    const raw = content as Record<string, unknown>;
    return (materializeAuthoredGame(raw) ?? materializeKnowledgeGame(raw) ?? content) as Scene['content'];
  }
  const activity = parseActivity(content);
  if (!activity || content.type !== 'interactive') return content;
  const challenge = adaptive ? activityChallenge(content.widgetConfig?.challenge) : null;
  return {
    type: 'interactive',
    widgetType: activity.widgetType,
    widgetConfig: { ...activity.config, ...(challenge ? { challenge } : {}) },
    html: activity.render(),
  };
}

export function reviewAdaptiveLesson(scenes: unknown[]): string[] {
  const issues: string[] = [];
  if (scenes.length < 4 || scenes.length > 8) issues.push('综合课堂须有 4–8 页');
  const activities: string[] = [];
  const games: number[] = [];
  const titles = new Set<string>();
  for (const [index, scene] of scenes.entries()) {
    if (!record(scene) || !text(scene.title, 200) || !record(scene.content) || scene.type !== scene.content.type) {
      issues.push(`第 ${index + 1} 页缺少有效标题或场景内容与类型不一致`);
      continue;
    }
    const title = text(scene.title, 200);
    if (titles.has(title)) issues.push(`第 ${index + 1} 关须有不同的行动目标标题`);
    titles.add(title);
    if (scene.type !== 'interactive') continue;
    if (scene.content.widgetType === 'game') {
      const gameConfig = scene.content.widgetConfig;
      if (!readAuthoredGameConfig(gameConfig) && !readKnowledgeGameConfig(gameConfig)) {
        issues.push(`第 ${index + 1} 页的小游戏须有可运行的自包含 html，或有标题、目标和 2–6 条不同步的知识点`);
      }
      if (!scenes.slice(0, index).some((item) => record(item) && item.type === 'slide')) {
        issues.push(`第 ${index + 1} 页的小游戏必须放在讲解之后`);
      }
      games.push(index);
      continue;
    }
    if (!parseActivity(scene.content)) {
      issues.push(`第 ${index + 1} 页须有可运行的 ${ACTIVITY_TYPES.join('、')} 数据，请按该控件契约修正`);
      continue;
    }
    if (!record(scene.content.widgetConfig) || !activityChallenge(scene.content.widgetConfig.challenge)) {
      issues.push(`第 ${index + 1} 关须包含有效的 challenge 题目、选项、答案下标、提示和解析`);
    }
    if (index >= 2 && index < scenes.length - 1) activities.push(String(scene.content.widgetType));
  }
  if (games.length > MAX_KNOWLEDGE_GAMES) {
    issues.push(`整节课最多安排 ${MAX_KNOWLEDGE_GAMES} 个小游戏，请删减到 1–2 个或移除`);
  }
  if (!activities.length || activities.length > 2 || new Set(activities).size !== activities.length) {
    issues.push('在讲解和测验之间安排 1–2 个类型各异的动手场景');
  }
  const last = scenes.at(-1);
  const questions = record(last) && last.type === 'quiz' && record(last.content) && Array.isArray(last.content.questions)
    ? last.content.questions : [];
  const stems = questions.map((question) => record(question) ? text(question.question, 2000) : '').filter(Boolean);
  if (new Set(stems).size < 2) issues.push('最后一页须为 quiz，含至少两道不同的题与各自的解析');
  if (!questions.some((question) => record(question) && ['single', 'multiple'].includes(String(question.type)))) {
    issues.push('最终挑战至少包含一道可自动评分的选择题');
  }
  return issues;
}
