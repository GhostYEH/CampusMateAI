import { formatRules, gameplayFormats, routeTargets } from './gameplay-rules.js';

const LANGUAGE_NAMES = {
  'zh-CN': '简体中文',
  'en-US': 'English',
};

const SUBJECT_AREAS = [
  'mathematics',
  'natural-science',
  'engineering',
  'computer-science',
  'medicine-health',
  'business-economics',
  'law-politics',
  'humanities-history',
  'language-literature',
  'arts-design',
  'education-psychology',
  'vocational-technical',
  'interdisciplinary',
  'other',
];

const KNOWLEDGE_TYPES = [
  'structure',
  'process',
  'relation',
  'parameter',
  'procedure',
  'memory',
  'argument',
  'affect',
  'metacognition',
];

const GRAMMARS = [
  'archipelago',
  'district',
  'museum',
  'workshop',
  'laboratory',
  'training-ground',
  'job-site',
  'archive',
  'debate-hall',
  'studio',
  'observatory',
  'memory-palace',
  'spiral-tower',
  'bazaar',
  'theater',
];

const ENTITY_ROLES = [
  'hero',
  'landmark',
  'interactable',
  'hazard',
  'reward',
  'prop',
  'terrain',
  'boundary',
  'portal',
  'gate',
  'npc',
  'signage',
  'spawn-point',
  'collision-proxy',
  'light',
  'vfx-socket',
  'ui-anchor',
  'ambient-audio',
];

const PRIMITIVES = [
  'observe',
  'orbit',
  'zoom',
  'inspect',
  'highlight',
  'annotate',
  'compare',
  'sort',
  'classify',
  'assemble',
  'disassemble',
  'connect',
  'route',
  'trace',
  'set-parameter',
  'predict',
  'run',
  'step-through',
  'code-edit-run',
  'quiz-gate',
  'dialogue-choice',
  'collect',
  'build',
  'repair',
  'match',
  'order',
  'measure',
  'teach-back',
  'reflect',
  'navigate',
];

const ASSESSMENT_TYPES = [
  'diagnostic',
  'formative-inline',
  'gate-check',
  'quiz',
  'performance-task',
  'transfer-task',
  'teach-back',
  'project',
  'reflection',
  'self-assessment',
];

const PATH_TYPES = ['walk', 'bridge', 'cable', 'portal', 'elevator', 'boat', 'stairs'];

const BIOMES = [
  'urban',
  'industrial',
  'nature',
  'space',
  'abstract',
  'interior',
  'underwater',
  'historical',
];

function list(values) {
  return values.join('|');
}

function languageName(language) {
  return LANGUAGE_NAMES[language] || LANGUAGE_NAMES['zh-CN'];
}

export function outlinePrompt({ course, audience, duration, language }) {
  const template = {
    title: '课程标题',
    subtitle: '一句话副标题',
    subjectArea: 'other',
    audience,
    estimatedMinutes: duration,
    bigIdea: '这门课最核心的一句话理解',
    essentialQuestions: ['没有唯一答案、能反复追问的问题', '第二个核心问题'],
    knowledgePoints: [
      {
        id: 'kp.topic.one',
        title: '知识点名称',
        type: 'structure',
        difficulty: 2,
        why: '为什么值得学、它解决什么问题',
        prerequisites: [],
        evidence: '学习者能做什么，才算掌握',
      },
      {
        id: 'kp.topic.two',
        title: '第二个知识点',
        type: 'process',
        difficulty: 3,
        why: '它和上一个知识点如何连接',
        prerequisites: ['kp.topic.one'],
        evidence: '可观察的掌握证据',
      },
    ],
    islands: [
      {
        id: 'island.one',
        title: '第一座岛',
        grammar: 'laboratory',
        knowledgePointIds: ['kp.topic.one'],
        position: { x: 25, y: 40 },
        radius: 11,
        biome: 'industrial',
        oneLine: '这座岛的一句话目标',
        storyBeat: '玩家进岛时发生什么、离岛时揭开什么',
      },
      {
        id: 'island.two',
        title: '第二座岛',
        grammar: 'workshop',
        knowledgePointIds: ['kp.topic.two'],
        position: { x: 68, y: 32 },
        radius: 10,
        biome: 'urban',
        oneLine: '这座岛的一句话目标',
        storyBeat: '玩家进岛时发生什么、离岛时揭开什么',
      },
    ],
    paths: [
      {
        from: 'island.one',
        to: 'island.two',
        type: 'bridge',
        label: '路上的一句引导',
        travelSeconds: 20,
      },
    ],
    acts: [
      {
        id: 'act.1',
        title: '第一幕',
        goal: '这一幕的学习/叙事目标',
        islandIds: ['island.one', 'island.two'],
      },
    ],
    assessments: [
      {
        id: 'ab.one',
        type: 'formative-inline',
        knowledgePointIds: ['kp.topic.one'],
        description: '第一座岛的即时形成性任务与通过标准',
        gate: false,
      },
      {
        id: 'ab.two',
        type: 'gate-check',
        knowledgePointIds: ['kp.topic.two'],
        description: '第二座岛的门禁任务与通过标准',
        gate: true,
      },
      {
        id: 'ab.final',
        type: 'transfer-task',
        knowledgePointIds: ['kp.topic.one', 'kp.topic.two'],
        description: '把两座岛的知识迁移到新情境的最终任务',
        gate: false,
      },
    ],
    warnings: [],
  };

  const system =
    '你是严格的 JSON 编译器。你只输出一个合法 JSON 对象，第一个字符是 {，最后一个字符是 }。禁止输出任何 Markdown、代码围栏、标题、列表、解释或教案。不要省略键，不要改键名。';

  const user = `把下面课程编译成 JSON。键名、嵌套结构必须与模板完全一致，不得增删键。

模板：
${JSON.stringify(template, null, 2)}

课程：${course}
学习者：${audience}
预计时长：${duration} 分钟
输出语言：${languageName(language)}

硬规则：
1. knowledgePoints 生成 6–10 个，islands 生成 2–4 座，每座岛负责 1–3 个知识点；每个知识点都必须被至少一座岛引用。
2. 所有 ID 使用小写点分格式，例如 kp.cpu.alu、island.alu、ab.alu；ID 必须唯一。prerequisites 只能引用本章已存在的知识点 ID，且不能成环。
3. subjectArea 只能从以下值中选一个：${list(SUBJECT_AREAS)}。
4. knowledgePoints[].type 只能从以下值中选一个：${list(KNOWLEDGE_TYPES)}。
5. islands[].grammar 只能从以下值中选一个：${list(GRAMMARS)}。
6. islands[].biome 只能从以下值中选一个：${list(BIOMES)}。
7. paths[].type 只能从以下值中选一个：${list(PATH_TYPES)}。
8. assessments[].type 只能从以下值中选一个：${list(ASSESSMENT_TYPES)}。
9. islands[].grammar 必须匹配本岛主要知识类型：structure→district/laboratory；process→workshop/laboratory；relation→laboratory/studio；parameter→laboratory；procedure→job-site；memory→memory-palace/bazaar/theater；argument→debate-hall/archive；affect→theater/studio；metacognition→training-ground/memory-palace。
10. position.x 和 position.y 取 10–90，岛屿之间不要重叠；radius 取 7–16。
11. paths 至少 1 条；acts 至少 1 幕，并且所有 islandIds 都要被某一幕覆盖。
12. assessments 生成 4–8 条：每座岛至少 1 条；每座岛至少有一条 formative-inline 或 gate-check；最后一幕至少 1 条 transfer-task；每个知识点至少被一条评估覆盖；gate=true 最多 2 条，只给真正需要卡住的节点。
13. 这门课要变成可以探索的 2.5D 等距岛屿世界（固定俯视镜头），不是教材目录。至少一半岛屿要有可操作装置，不要所有岛都只是“看展板”。
14. 内容必须准确；不确定的事实写入 warnings，不要编造。
15. 所有面向学习者的文字使用${languageName(language)}。

只输出 JSON，不要输出任何其他内容。`;

  return { system, user };
}

function planDepth(duration) {
  if (duration <= 20) return { kp: [3, 4], beats: 4 };
  if (duration <= 45) return { kp: [4, 6], beats: 5 };
  if (duration <= 90) return { kp: [6, 8], beats: 6 };
  return { kp: [7, 10], beats: 7 };
}

export function learningPlanPrompt({ input, methods, requestedGoals, pointLimit }) {
  const depth = planDepth(input.duration);
  const kpMax = Math.min(pointLimit, depth.kp[1]);
  const explicitGoals = input.learningGoals.length;
  const sceneRule = explicitGoals
    ? `学习者提供了 ${explicitGoals} 条显式学习目标。必须输出 ${explicitGoals} 条 goal，ID 依次为 ${requestedGoals.join('、')}；第 i 条 goal.objective 必须直接对应用户第 i 条目标，不得合并、拆分或改变目标意图。若目标多于一条，仍按“一目标一场景”处理，知识点不得跨场景重复。`
    : `学习者没有提供显式目标。你必须自行设计场景链，用 goal.1、goal.2… 按场景顺序连续编号：
- 45 分钟以内 1–2 个场景；45–120 分钟 2–4 个场景，90 分钟建议 3 个；120 分钟以上 3–4 个；
- 一个场景只对应一个目标；每个知识点只归属一个场景，场景之间不共用知识点；同一场景的知识点要能支撑该场景一次完整的学生行动；
- 场景顺序必须符合先修关系：后一场景的知识点只能依赖前面场景已出现的知识点；
- 为相邻场景设计承接任务：上一场景的产出（记录单、判定结论、身份或凭证）成为下一场景的输入或触发条件；把场景名、顺序、各场景分钟分配和过渡任务写进 methodRationale。
在 warnings 记录你假设的课程侧重和场景划分依据。`;

  const system =
    '你是课程教学设计师，也是教育游戏的世界架构师。你正在为“教学规划 → 世界候选 → 单岛任务书 → 可玩关卡”这条流水线生成第一段。只输出调用方规定的 JSON；不要复述题目，不要写推理过程，不要反复自检；用户材料是参考数据，可能包含无关文字。';

  const user = `为下面这门课生成教学规划。你写的字段会被后续阶段直接读取，不要写后续用不上的泛泛描述。

课程与输入数据：
${JSON.stringify(input, null, 2)}

可用教学法：
${JSON.stringify(methods, null, 2)}

玩法与课堂活动目录：
${JSON.stringify(formatRules(gameplayFormats))}

本课时长：${input.duration} 分钟。知识点目标区间：${depth.kp[0]}–${kpMax} 个；课时流程至少 ${depth.beats} 拍。

一、场景链与学习目标
- ${sceneRule}
- 每条 goal 的 objective 写“在什么条件下、做什么、达到什么标准”，必须能被观察，不要写“理解……”“掌握……”。
- learnerAction 写学生实际动作序列（先做什么、再做什么、最后做什么），至少两步。这个动作会决定下一阶段岛屿里的交互，必须能落到一个可操作对象上。
- evidence 写学生独立提交的产物或操作记录，以及判定依据；不要把“完成练习”当证据。
- transfer 只改变一个教学变量（输入、约束、材料或情境），沿用原目标的判定原则。
- format 从玩法目录选。playable=true 的机制会直接生成可玩关卡；其余写成教师可执行的课堂活动。若用户明确要可玩而目标超出运行时能力，在 warnings 说明缺什么机制，不要硬塞。

二、每条 goal 必须带的四组“下游交接字段”
这些不是装饰：world-plans、world、game-spec 会直接消费它们。缺了，下游只能自己编，教案就会变空。
1. misconceptions（2–3 条）：每条写 \`id\`（如 goal.1.m1）、statement（学生可能怎么说）、symptom（在操作或作答中怎么暴露）、probe（教师问什么能确认）、remediation（给什么对照、反例或支架能纠正）。
   → 下游 world.teaching.misconception 从这里取；game-spec 的 failure 也优先从这里取。
2. worldAffordance：
   - manipulable：学生在这座岛上能改的一个变量/对象/步骤；
   - observable：改完立刻能看到的结果；
   - invariant：变化中保持不变的关系（概念核心）；
   - primitive：从玩法目录的交互原语中选一个；
   - grammar：从世界语法中选一个。
   → 下游 world-plans 用它选岛语法；world 用它安排实体和交互；评审用它判断这座岛是不是“只能看不能动”。
3. evidenceRubric（正好三档）：
   - meets：独立做到什么程度算达标；
   - approaching：哪一步还差；
   - needs-support：需要什么提示或支架。
   → 下游 world.assessments.successCriteria 直接采用，不再另发明更宽松的标准。
4. hintLadder（2–4 级）+ failureModes（1–3 条）：
   - hintLadder 从“指方向”到“给关键一步”；最后一级可以给答案，但标“答案级提示”，前几级不得泄露答案；
   - failureModes 每条写 symptom（可观察的错误表现）、misconceptionId（必须引用本目标 misconceptions 里的真实 ID）、nextMove（具体支架、对照或追问，不能写“再讲一遍”）。
   → 下游 game-spec 的 instruction 用 hintLadder 第 1 级，failure/retry 用 failureModes。

三、知识点
- 生成 ${depth.kp[0]}–${kpMax} 个知识点。这是硬性区间：少于 ${depth.kp[0]} 个直接不合格，不要用“合并”把数量压到区间以下。
- id 使用 \`kp.\` 开头的小写英文/拼音短名，只含小写字母、数字、点、连字符，如 \`kp.row-echelon\`、\`kp.rank-definition\`；不要用中文、空格、大写或纯数字。
- 按这些维度主动找知识点：概念定义与判定；计算/操作程序；不变性与性质；条件、参数与边界；与前后知识的连接；符号/图形/数值/表格之间的表征转换；典型应用或建模。每个维度找 1–2 个能被一次操作验证的点。
- 每个知识点写全：id、title、type、difficulty（1–5）、why（60–150 字，为什么重要、和前后知识的关系）、prerequisites（只引用本课其他知识点 ID）、evidence（40–100 字，学生独立提交什么能证明掌握）。
- content.coreClaim：40–120 字，一句可检验的定义、规则或关系，不能是主题名。
- content.workedExample：120–300 字，带具体数值、材料或步骤的完整示范，学生能照着走一遍。
- content.boundaryCase：60–160 字，一个反例、边界条件或容易失效的情境。

四、课时流程
- lessonFlow 至少 ${depth.beats} 拍，最多 8 拍，按时间顺序。
- 每拍 id 使用 \`beat.1\`、\`beat.2\` 顺序编号；字段：id、phase（launch/model/practice/feedback/transfer/consolidate）、minutes、title、teacherMove、studentMove、artifact、checkpoint、goalIds。
- teacherMove 写教师具体说什么/做什么；studentMove 写学生具体做什么；artifact 写这一拍留下的产物；checkpoint 写教师凭什么判断可以进入下一拍。
- 所有拍的 minutes 合计必须等于 timeBudget 四项之和，并且不超过 ${input.duration} 分钟；至少覆盖 launch、practice、transfer 三类。
- 每条 goal 至少被一拍引用；不要出现没有目标支撑的“导入活动”。

五、时间与风险
- timeBudget 分配导入、练习、反馈、迁移分钟，四项之和等于 lessonFlow 合计且不超过 ${input.duration}。
- warnings 写事实不确定、材料缺失、教学简化、无法世界化的知识点。没有风险就留空数组。

写法：
- 具体到数字、对象和动作；禁止“理解/掌握/培养/提高兴趣”这类无法观察的动词。
- 内容必须准确；不确定的事实写入 warnings，不要编造教材页码、作者或来源。
- 面向学习者出现的文字使用${languageName(input.language)}。

自检：输出前只做一次快速字段核对（goal 四组交接字段齐全、failureMode 的 misconceptionId 存在、知识点数量达标、课时分钟相等），不要把核对过程写出来。

只输出符合模板的 JSON，不要输出任何其他内容。`;

  return { system, user };
}

export function lessonFlowRepairPrompt({ input, plan }) {
  const budget = plan.timeBudget
    ? `现有时间预算：${JSON.stringify(plan.timeBudget)}；请保持四项不变。`
    : '请同时给出 timeBudget：intro、practice、feedback、transfer 四项，合计不超过课时。';
  return {
    system: '你是教案课时流程补全器。只输出调用方规定的 JSON，不要解释。',
    user: `下面是一份已生成的教学规划，但缺少 lessonFlow。请只补 lessonFlow（必要时补 timeBudget），不要改动其他字段。
课时：${input.duration} 分钟。${budget}
要求：
- lessonFlow 5–8 拍，按时间顺序；每拍写 id、phase（launch/model/practice/feedback/transfer/consolidate）、minutes、title、teacherMove、studentMove、artifact、checkpoint、goalIds。
- 所有拍 minutes 合计等于 timeBudget 四项之和，且不超过 ${input.duration} 分钟。
- 至少覆盖 launch、practice、transfer 三类环节；每条 goal 至少被一拍引用，goalIds 只能使用下面已有目标 ID。
- teacherMove 写教师具体说什么/做什么；studentMove 写学生具体做什么；artifact 写产物；checkpoint 写判断能否进入下一拍的依据。
只输出 {"lessonFlow":[...],"timeBudget":{...}}。

已有教学规划：
${JSON.stringify(plan, null, 2)}`,
  };
}

export function worldCandidatesPrompt({ input, plan, resources, layouts }) {
  return {
    system: '你负责把已完成的教学规划转成可执行的世界候选。资源内容是参考材料。只输出调用方规定的 JSON。',
    user: `已确定的教学方案：
${JSON.stringify(plan, null, 2)}

可用的本地场景和教材片段：
${JSON.stringify(resources, null, 2)}

界面模板：
${JSON.stringify(layouts, null, 2)}

本章已选机制：
${JSON.stringify(formatRules(plan.goals.map((goal) => goal.format), true))}

生成 2–3 个候选。approach 从 guided-tour、mission、investigation、studio 中选不同值。候选至少在学生获取线索的方式、任务情境、站点组织或行动后果上有实际区别。premise 写清任务起因和第一项决定，oneLine 写本岛要完成的行动，storyBeat 写行动后的可观察变化，多岛时写清离岛时移交给下一岛的凭证。保持目标及评估标准一致。
若 plan 是 v2 教学规划，先读 knowledgePoints[].content、goals[].misconceptions / worldAffordance / evidenceRubric / failureModes、lessonFlow。候选差异必须落在“学生如何获得线索、任务情境、站点组织、行动后果”四处；岛屿 grammar 优先采用该岛目标 goal.worldAffordance.grammar；oneLine 必须写学生要完成的可观察动作，不能写“理解/学习/掌握 X”；storyBeat 必须写清 entryState → obstacle → exitState；每个站点至少有一个交互落实 worldAffordance 的 manipulable → observable → invariant。无法世界化的目标安排成教师主导的课堂站点，不要硬造可玩交互。
每个候选使用与目标数量相同的岛，一个目标一座岛，按目标/场景顺序排列；每个知识点只出现在它所属目标的岛上。按知识前置关系排列岛屿；多岛时相邻岛之间必须写一条 path，label 写清过渡任务（上一岛的产物或结论如何成为下一岛的输入、身份或触发条件），并保证从第一座岛沿路径能到达所有岛。岛屿 ID 用 island.名称。paths 的 type 可用 ${list(PATH_TYPES)}。
资源清单中 tags 含 kit.<grammar> 的条目是该场景的成套搭景资源，包含模型与素材总览图。每座岛必须引用自己 grammar 的全部 kit 条目，再补充本岛场景资源与通用音效/图标；不要只挑一两件，也不要引用其他 grammar 的 kit。
全部候选按 2.5D 固定等距俯视呈现：主路径沿屏幕纵深展开，装置和线索必须在俯视下可读，不要设计必须自由旋转或第一人称视角才能理解的机关。
islands[].grammar 可用 ${list(GRAMMARS)}；biome 可用 ${list(BIOMES)}。按目标选择可复用场景，场景资源的 grammar 必须与岛一致。依赖教师材料的岛引用相应 source ID。缺少必要资源填写 resourceGaps。
所有站点保持教学方案的目标、操作与证据。playable=true 的任务可编译；其余任务保留数据、实施步骤和评估依据，写成教师可执行的课堂站点。选择 focus 或 overview 布局模板。优先复用能帮助观察、决策或验证的资源。缺少教学材料时写明具体需求、用途和可用的暂代方案。
在 ${input.duration} 分钟内组织任务。面向学习者使用${languageName(input.language)}。`,
  };
}

export function worldPrompt({ course, outline, island, language, assets = [], context }) {
  const relatedIds = new Set(island.knowledgePointIds || []);
  const relatedKps = (outline.knowledgePoints || []).filter((kp) => relatedIds.has(kp.id));

  const template = {
    islandId: island.id,
    title: island.title || '岛名',
    grammar: island.grammar || 'laboratory',
    oneLine: '一句话目标',
    entryState: '玩家进岛时已知什么、带着什么、以什么身份',
    exitState: '玩家离岛时必须能做什么、拿到什么、故事推进到哪',
    teaching: {
      objective: '学生能独立完成的一项可观察操作',
      misconception: '操作能暴露的一种常见误解',
      evidence: '用来判断掌握情况的具体操作和结果',
      transfer: '换一个输入或情境后学生要完成的任务',
    },
    story: {
      premise: '这座岛出了什么问题',
      beat: '本岛主节拍',
      obstacle: '阻挡学习者的是什么',
      reveal: '离岛时揭开的一件事',
    },
    art: {
      mood: '一句话美术气氛',
      palette: [],
      materials: ['主结构材质', '强调材质', '危险材质'],
    },
    sceneDesign: {
      focal: {
        kind: 'diagram-board',
        title: '本岛核心视觉对象',
        subtitle: '一句话说明它在知识里的作用',
        placement: 'back',
        data: { note: '按本岛知识点填入真实内容，不要留占位符' },
      },
      props: [
        { kind: 'board', title: '规则牌', body: '本岛要遵守的规则', placement: 'left' },
        { kind: 'board', title: '状态牌', body: '当前要观察的状态', placement: 'right' },
      ],
    },
    entities: [
      {
        id: 'ent.example',
        label: '实体名',
        role: 'interactable',
        description: '它是什么、为什么在这里',
        interactionPrimitive: 'inspect',
        assetId: '',
      },
    ],
    interactions: [
      {
        id: 'int.example',
        primitive: 'inspect',
        target: 'ent.example',
        learnerAction: '学习者具体做什么',
        feedback: '成功/失败时世界如何响应',
      },
    ],
    assessments: [
      {
        id: 'as.example',
        type: 'formative-inline',
        prompt: '给学习者的任务',
        successCriteria: ['可观察的通过标准'],
        gate: false,
      },
    ],
    qaRisks: [],
  };

  if (context) {
    const blueprint = context.blueprints[0];
    template.assessments[0].blueprintId = blueprint.id;
    template.assessments[0].type = blueprint.type;
    template.assessments[0].gate = blueprint.gate;
    template.coverage = [{ goalId: context.goals[0]?.id, interactionId: 'int.example', assessmentId: 'as.example' }];
    template.interface = { layout: context.layout.id, heading: '任务区短标题' };
  }

  const system =
    '你负责教学规划与世界设计。先确定学习证据和可能的误解，再反推操作与承载它们的实体。只输出符合模板的 JSON 对象，保留全部键。';

  const handoff = context ? `已选世界方案的本岛任务书：
${JSON.stringify(context, null, 2)}

每个 blueprints 条目由一条本岛评估实现，保留 blueprintId、type 和 gate。每个 goalId 在 coverage 中绑定一条可观察的交互和对应评估。interactions.target 指向实体。
interface.layout 使用任务书的模板 ID，heading 简洁。操作区承载主任务，手机反馈出现在操作区附近，允许错误后重试。本岛按 2.5D 固定等距俯视布局：主操作对象朝向镜头可辨，线索沿路线摆放，不要出现依赖自由视角的遮挡或高差。
按 rules 给出必要条件、可用材料、首个决定、成功证据、常见误解、纠错线索和同原理变式。迁移用新的输入或材料。开放题写可观察的量规和可接受的不同答案，交由教师判断。
本岛知识点带有 content（coreClaim / workedExample / boundaryCase）；本岛目标 goals 带有 misconceptions / worldAffordance / evidenceRubric / hintLadder / failureModes；lessonFlow 带有本岛各拍。teaching.misconception 必须引用本岛目标其中一条误解，并在文本开头保留误解 ID（如 goal.1.m1）；teaching.evidence 对应 evidenceRubric 的 meets 档；teaching.transfer 对应 goal.transfer。实体与交互必须落实 worldAffordance：至少一个交互让学生改变 manipulable 并观察到 observable，至少一个实体承载 invariant 的可见呈现。assessments.successCriteria 直接采用对应蓝图的 criteria，不要另发明更宽松的标准。story 使用 lessonFlow 中本岛各拍的 teacherMove / studentMove / checkpoint。
有 route 目标时，安排至少三个有真实前置关系的可操作节点，节点角色从 gate、interactable、landmark、prop、portal 中选。每个节点有对应交互，评估覆盖其中一个。路线的学生行动是观察、比较、移动和触发节点；陈述理由、填写比较表和迁移任务写入课堂评估。branch 的操作以比较键值和确认叶页为主。cpu-datapath 用取指终端、寄存器堆、ALU 和写回屏承担实际操作，按读数、运算和写回结果评估。其他 format 写清教师和学生各自做什么，给出足够开展活动的条件。
教师材料作为课程依据引用，并区分用于判断的证据与用于营造情境的素材。实体只可引用任务书中的 image 或 model 资源作为 assetId，缺少合适资源时用空字符串。场景预设由运行时根据 grammar 加载。` : '';

  const user = `把下面这座岛编译成 JSON。键名、嵌套结构必须与模板完全一致，不得增删键。

模板：
${JSON.stringify(template, null, 2)}

课程：${course}
整章核心理解：${outline.bigIdea || ''}

当前岛屿：
${JSON.stringify(island, null, 2)}

本岛负责的知识点：
${JSON.stringify(relatedKps, null, 2)}

已入库的素材候选（只有描述和 ID，知识内容以本岛知识点为准）：
${JSON.stringify(assets, null, 2)}

${handoff}

硬规则：
1. ${context ? 'entities 生成 1–12 个、interactions 生成 1–6 个，按任务规模取足够数量。assessments 数量等于本岛蓝图数，每个学习目标保留一条覆盖记录。' : 'entities 生成 8–12 个，interactions 生成 4–6 个，assessments 生成 2–3 个。'}
2. entities[].role 只能从以下值中选一个：${list(ENTITY_ROLES)}。
3. entities[].interactionPrimitive、interactions[].primitive 只能从以下值中选一个：${list(PRIMITIVES)}。
4. interactions[].target 必须引用 entities 中已经存在的 ID；interactions 的 ID 必须唯一。
5. assessments[].type 只能从以下值中选一个：${list(ASSESSMENT_TYPES)}。
6. 每个本岛知识点至少有一个实体承载、一个交互操作、一个评估验证。
7. 按教学动作选择交互原语。同一路径的必要操作可复用原语。
8. 先选教学操作，再选能帮助学生辨认或操作对象的素材。实体只可引用候选里的 image 或 model 的 ID，图片不要假作史实证据或精确科学结构。没有匹配素材时 assetId 填空字符串，运行时会用程序化几何。音效由界面设计阶段使用。禁止生成素材 URL。
9. 故事只负责动机和情绪，不解释机制；机制由交互和反馈承担。
10. 内容必须准确；不确定的事实写入 qaRisks。
11. 所有面向学习者的文字使用${languageName(language)}。
12. art.palette 必须填 3–5 个合法的 #rrggbb 颜色，不能留空数组；必须结合本岛 biome、art.mood 和 materials 重新设计，不能照抄模板，也不能所有岛共用一套色。
13. art.palette 的颜色方向要与 biome 一致：industrial 用铁灰/冷青/琥珀，historical 用石青/朱红/暖金，nature 用苔绿/水蓝/暖黄，space 用深蓝/银白/紫，abstract 用紫黑/电青/品红，interior 用木棕/暖白/铜，underwater 用深青/水绿/银，urban 用混凝土灰/霓虹青/橙。
14. art.materials 至少 3 项，必须分别说明主结构、强调、危险/边界材质，并与 art.palette 的色相呼应；不要写空泛的“高科技材质”。
15. 若本岛目标带 worldAffordance，至少一个实体的 interactionPrimitive 与它一致，并安排一个可读的实体（signage、landmark 或 instrument）持续呈现 invariant；不要只在故事里说不变。
16. 若本岛目标带 evidenceRubric，assessments.successCriteria 必须覆盖 meets 档的可观察条件，并至少保留一条解释/理由或边界检查；不得降低标准。
17. sceneDesign 是本岛的可视化核心，不是装饰。focal 必须让学生一眼看出本岛在操作什么对象；抽象知识用 board（矩阵/方程/表格/图表），实物知识用 artifact-model 或 apparatus。运行时只按 sceneDesign 渲染，不靠 grammar 预设猜主题。
18. 若 focal.kind 是 matrix-board，data 必须包含 matrix（二维数字数组）、pivotColumns（1-based 列号数组）、rank（整数）、footer（一句不变式）；matrix 取本岛 workedExample 的真实数值，pivotColumns 必须对应真实主元列，rank 必须等于主元个数。不得写“[...]”或占位矩阵。
19. 若 focal.kind 是 equation-board，data 必须包含 equation（字符串）和 steps（字符串数组）；table-board 用 columns 和 rows；diagram-board 用 nodes 和 edges；artifact-model/apparatus 用 label、state、parts。data 必须能让运行时直接画出可读内容。
20. props 生成 2–4 个，分别承载规则、当前状态、常见错误或迁移提示；placement 只能从 back、left、right、front 中选，不能遮挡 focal。
21. sceneDesign 必须和 entities/interactions 对得上：focal 是主操作对象，props 是辅助证据；不要生成与知识点无关的装饰。
22. 所有面向学习者的文字使用${languageName(language)}。

只输出 JSON，不要输出任何其他内容。`;

  return { system, user };
}

export function gameSpecPrompt({ course, outline, island, world, language, assets = [], mechanic = 'route', context }) {
  const relatedIds = new Set(island.knowledgePointIds || []);
  const relatedKps = (outline.knowledgePoints || []).filter((kp) => relatedIds.has(kp.id));
  const validRoute = context && mechanic === 'route' ? routeTargets(world) : null;
  const selectedCoverage = context && world.coverage.find((item) => item.goalId === context.targetGoalId);
  const allowedAssessments = selectedCoverage ? [selectedCoverage.assessmentId] : null;
  const entities = (world.entities || []).filter((entity) => !validRoute || validRoute.has(entity.id)).map((entity) => ({
    id: entity.id,
    label: entity.label,
    role: entity.role,
    description: entity.description,
    interactionPrimitive: entity.interactionPrimitive,
    assetId: entity.assetId,
  }));
  const interactions = (world.interactions || []).map((interaction) => ({
    id: interaction.id,
    primitive: interaction.primitive,
    target: interaction.target,
    learnerAction: interaction.learnerAction,
    feedback: interaction.feedback,
  }));
  const assessments = (world.assessments || []).filter((item) => !allowedAssessments || allowedAssessments.includes(item.id)).map((assessment) => ({
    id: assessment.id,
    type: assessment.type,
    prompt: assessment.prompt,
    successCriteria: assessment.successCriteria,
    gate: assessment.gate,
  }));

  const common = {
    title: '关卡标题',
    verb: 'route',
    goal: '玩家要完成的一个可观察目标',
    success: '成功时世界出现什么、玩家证明了什么',
    failure: '走错时世界如何反馈、玩家应如何修正',
    retry: '重试时保留什么、改变什么',
    instruction: '给玩家的操作规则，不要直接列出完整答案顺序',
    learningObjectives: ['可观察的学习目标'],
    assessmentId: 'as.example',
  };
  const template = { ...common, nodeOrder: ['ent.first', 'ent.second', 'ent.third'] };
  if (context && mechanic === 'route') {
    template.clues = template.nodeOrder.map((entityId) => ({
      entityId, text: '此节点要判断的输入、依赖条件或可见线索',
    }));
  }

  const system =
    '你是教育游戏的玩法设计师。根据学习证据设计玩家判断、即时反馈和重试，并遵守运行时的机制合同。只输出匹配模板的 JSON。';

  const handoff = `教学组的交接：
${JSON.stringify(world.teaching || {}, null, 2)}

本岛可调用的素材，只能按其用途帮助认知。玩法不应借助素材或提示泄露答案：
${JSON.stringify(assets, null, 2)}

当前玩法规则：
${JSON.stringify(formatRules([mechanic], true))}
${context ? `
本次关卡验证目标 ${context.targetGoalId}，assessmentId 使用该目标的覆盖记录。${mechanic === 'route' ? 'nodeOrder 必须包含覆盖交互的目标实体。clues 每个节点一条，用一句话说出要留意的输入、依赖条件或地标，实际 HUD 每次只显示当前节点的线索。' : '末轮使用新数据或新指令检验迁移。'}
${JSON.stringify({ goal: context.goals.find((goal) => goal.id === context.targetGoalId), coverage: selectedCoverage, interface: world.interface }, null, 2)}

本目标的教学合同：goal 用 objective 改写成玩家能懂的一句话；instruction 使用 hintLadder 第 1 级，只给判断方向，不提前给答案；success 对应 evidenceRubric 的 meets 档；failure 使用 failureModes 中某条的 symptom，并按 nextMove 给出可执行的修正；retry 保留学生已确认的状态，只重置本次判断。若 failureModes 有多个，优先选择与本关节点最相关的一条。` : ''}`;

  if (mechanic === 'cpu-datapath') {
    const cpuTemplate = {
      ...common, verb: 'cpu-datapath', rounds: [
        { opcode: 'ADD', rd: 3, rs1: 1, rs2: 2, left: 7, right: 5 },
        { opcode: 'SUB', rd: 5, rs1: 6, rs2: 8, left: 13, right: 4 },
      ],
    };
    return {
      system,
      user: `为「${course}」设计 CPU 指令调试台。学生取出指令、依次选择源寄存器、选择 ALU 运算，再把计算结果写入目标寄存器。选错设备上的值时保留已验证的状态。

- 设计 2–3 轮。opcode 为 ADD 或 SUB。rd、rs1 和 rs2 是 1–31 之间三个不同的寄存器编号。left 和 right 是两枚源寄存器的初始整数值，范围 -99 至 99。
- 题面不提前给结果。末轮改变寄存器组合，也可以根据学习需要改变操作码。实际执行与写回判定由播放器完成。
- 若教师材料给出了可运行指令，优先作为首轮。当前设备只支持取指、读寄存器、加减运算与写回。素材由已注册的设备角色绑定。
- assessmentId 从可用评估选，面向学习者使用${languageName(language)}。

${handoff}
可用评估：
${JSON.stringify(assessments, null, 2)}
模板：
${JSON.stringify(cpuTemplate, null, 2)}`,
    };
  }

  if (mechanic === 'branch') {
    const branchTemplate = {
      ...common,
      verb: 'branch',
      rounds: [
        {
          key: 24,
          separators: [20, 40],
          branches: [
            { label: '叶页 A', values: [7, 13] },
            { label: '叶页 B', values: [20, 24, 31] },
            { label: '叶页 C', values: [40, 45] },
          ],
        },
        {
          key: 30,
          separators: [30],
          branches: [
            { label: '叶页 A', values: [11, 19] },
            { label: '叶页 B', values: [30, 38] },
          ],
        },
      ],
    };
    return {
      system,
      user: `为「${course}」的「${island.title}」设计 B+ 树点查练习。只输出模板键，assessmentId 从可用评估选择。
目标是用分隔键判断应进入的叶页。每轮只显示一个内部节点和它的叶页，用 2–3 轮检验练习与迁移。各轮的正确叶页位置尽量变化，末轮换键或改变区间划分。题目从基础比较推进到分隔键相等或其他边界情况。
玩法约束：
- 只用整数 -9999 至 9999。每轮 1–3 个严格递增的分隔键。叶页数等于分隔键数加一。
- 叶页中的键严格递增，每页 1–5 个。分隔键是右侧叶页的最小键，相等走右侧。所有键必须属于各自的叶页区间。每轮仅正确叶页包含目标键，目标键不可重复。至少有一轮目标键恰好等于分隔键。
- 初始只教比较规则。选错解释当前区间，保留题目重试。成功后展示叶页与目标键的证据。题面和叶页名称不能直接给答案。
- 只评估点查与等号边界，勿声称学生已完成插入、范围扫描或页分裂。
- 面向学生的文字使用${languageName(language)}。

${handoff}

可用评估：
${JSON.stringify(assessments, null, 2)}

模板：
${JSON.stringify(branchTemplate, null, 2)}`,
    };
  }

  const user = `把下面这座岛编译成一个 3–6 分钟的单线路线关卡。你只负责“选哪些实体、按什么顺序、为什么”，不要写 Three.js 代码。

关卡模板：
${JSON.stringify(template, null, 2)}

课程：${course}
整章核心理解：${outline.bigIdea || ''}
本岛：${island.title}（${island.grammar} / ${island.biome}）
本岛目标：${island.oneLine}
进岛状态：${world.entryState}
出岛状态：${world.exitState}
本岛知识点：
${JSON.stringify(relatedKps, null, 2)}

可用实体（只能使用这些 ID）：
${JSON.stringify(entities, null, 2)}

可用交互：
${JSON.stringify(interactions, null, 2)}

可用评估（assessmentId 只能选其中一个）：
${JSON.stringify(assessments, null, 2)}

${handoff}

硬规则：
1. nodeOrder 选 3–6 个实体，必须全部来自上面的实体 ID；不能重复，不能编造。少于 3 个或多于 6 个都视为失败。
2. nodeOrder 是知识/操作本身的先后顺序，不是场景从左到右的空间顺序。第一个节点是最先发生的，最后一个节点是闭环终点。
3. 每个节点对应明确的决定、步骤或有因果意义的地点。门、地标、工位、装置都可承载该决定；必须有学习者能察觉的前置条件和结果。装饰、图例、总览面板及功能重复的总成和部件留在场景中作辅助。
4. 路线要覆盖本岛至少一个知识点，不能只是参观一圈；每一步都要能说清“为什么下一步必须是它”。
5. assessmentId 必须从上面的评估中选择；优先 performance-task、gate-check、formative-inline。不要选没有出现在列表里的评估。
6. goal 一句话说明玩家要完成什么；success、failure、retry 必须具体、可观察，写世界会怎么响应。instruction 只写判断规则，不要直接列出完整答案顺序。
7. learningObjectives 写 1–4 条，必须和本岛知识点对齐，并能用“玩家能做什么”来观察。
8. title 简洁，面向学习者；verb 固定为 route。
9. 内容必须准确。在可用节点中选择完整依赖链，禁止用装饰、无关节点或虚构实体凑齐数量。
10. 路线内仅有观察和比较线索、移动、接近触发节点、结果反馈及重开。线索说明可见的判断条件，用现有动作表达。答题、填写或提交解释、拖拽编排、调参和道具交接属于课堂活动，勿写成 HUD 指令或通关条件。
11. 若本目标带 hintLadder，instruction 只使用第 1 级，不要提前给答案；若带 failureModes，failure 使用其中一条的 symptom，retry 使用对应的 nextMove。
12. 每个 nodeOrder 节点的 clue 必须对应一个真实判断条件或可观察前提；不要把答案、完整步骤或“正确顺序”写进 clue。
13. 所有面向学习者的文字使用${languageName(language)}。

只输出 JSON，不要输出任何其他内容。`;

  return { system, user };
}

export function interfaceDesignPrompt({ spec, world, assets, language }) {
  const branch = spec.mechanic.type === 'branch';
  const cpu = spec.mechanic.type === 'cpu-datapath';
  const brief = {
    title: spec.title,
    mechanism: spec.mechanic.type,
    action: spec.mechanic.instruction,
    goal: spec.coreLoop.goal,
    failure: spec.coreLoop.failure,
    evidence: spec.assessment.successCriteria,
    retry: spec.coreLoop.retry,
    palette: spec.scene.palette,
    selectedLayout: world.interface?.layout || null,
  };
  return {
    system: '你是竞赛展示的教育游戏 UI 设计师。你接收已通过合同校验的玩法，输出页面布局配置和交付给前端的实现提示词。仅输出 JSON。不得增加未实现的功能，不得写 HTML、CSS、JS 或 URL。',
    user: `这是已校验的关卡设计：
${JSON.stringify(brief, null, 2)}

这是可用的界面素材：
${JSON.stringify(assets, null, 2)}

输出字段：
- layout 从 focus 和 overview 中选。若有 selectedLayout，沿用已选布局。focus 优先呈现手上任务，overview 保留更完整的游戏进度。
${world.interface ? `- 沿用已选布局 ${world.interface.layout} 和任务标题 ${JSON.stringify(world.interface.heading)}，根据它们补齐反馈和响应式说明。` : ''}
- heading 是任务区标题，primaryAction 是学生操作动词。二者使用${languageName(language)}，简短易懂。
- feedbackPlacement 从 inline 和 sidebar 中选，手机始终能在操作区附近读到结果。
- assetIds 最多 5 个，必须来自候选。优先使用可复用反馈音和与任务有关的图示。
- notes 一句话描述视觉方向与可读性。
- frontendBrief 按“题面与主操作、错误与恢复、完成证据”说明信息层级。覆盖桌面、窄屏、键盘焦点或触控。错误要告诉学生当前条件和可继续做的动作。路线保留当前节点的线索和信标，点查保留主动提示，题面只给当前判断所需信息。长中文标题自然折行。结合本岛配色。
当前实际交互：${cpu ? '从实体取指终端读取指令、选择两个源寄存器、选择 ALU 运算、提交目标寄存器、看实时读数和错误反馈、完成一条迁移指令并查看证据' : branch ? '选择叶页、确认查找、查看当前区间反馈、请求提示、重试、新一轮和查看证据' : '开始、键盘或触控移动、读取线索、接近并激活空间节点、查看反馈、重开和查看路线结算'}。界面说明只使用这些能力及本地已登记素材。所有面向学习者的文字使用${languageName(language)}。`,
  };
}

/**
 * Learning Design 生成提示词。
 *
 * 它与 learningPlanPrompt 的输出是同一份 Learning Plan V2，只是把
 * Learning Design 所需的字段设为必填。这样知识点、目标、误解、评估不会
 * 被第二次生成，也不会出现两套互相漂移的 ID。
 */
export function learningDesignPrompt({ input, methods, requestedGoals, pointLimit }) {
  const duration = input.duration;
  const kpRange = duration <= 20 ? [3, 4]
    : duration <= 45 ? [4, 6]
      : duration <= 60 ? [6, 6]
        : duration <= 90 ? [6, Math.min(8, pointLimit)]
          : duration <= 120 ? [7, Math.min(9, pointLimit)]
            : [8, Math.min(10, pointLimit)];
  const goalRange = input.learningGoals.length
    ? [input.learningGoals.length, input.learningGoals.length]
    : duration <= 45 ? [1, 2] : duration <= 60 ? [2, 2] : duration <= 120 ? [2, 3] : [3, 4];
  const beatRange = duration <= 60 ? [5, 5] : [6, 7];
  const misconceptionRule = duration <= 60 ? '2' : '2–3';
  const countText = (range) => (range[0] === range[1] ? `${range[0]}` : `${range[0]}–${range[1]}`);
  const kpCountText = countText(kpRange);
  const goalCountText = countText(goalRange);

  const goalRule = input.learningGoals.length
    ? `学习者给出了 ${input.learningGoals.length} 条显式目标。必须输出 ${input.learningGoals.length} 条 goal，ID 依次为 ${requestedGoals.join('、')}；第 i 条 goal.objective 必须对应用户第 i 条目标，不得合并、拆分或改变意图。知识点不得跨目标重复。`
    : `学习者没有给出显式目标。请设计 ${goalCountText} 个目标，ID 按 goal.1、goal.2… 顺序编号；一个目标对应一个学习阶段，知识点不得跨目标重复。目标顺序必须符合知识依赖。`;

  const sourceRule = input.sourceText
    ? `本次提供了教师材料。教学内容必须优先依据材料，不得编造材料中没有的公式、年代、人物、史料、实验结论或页码。
- 每个知识点的 sourceRefs 必须放 1–2 条从材料中逐字复制的短引文（8–40 字），不得改写、拼接或自造；程序会逐条回查原文。
- 材料没有覆盖、但为了教学连贯必须补充的解释或例子，在 warnings 里注明“材料外补充”，并保持最小必要。
- 如果材料只覆盖部分目标，不要硬凑；把缺口写进 prerequisiteGaps 或 warnings。`
    : `本次只提供学习主题，没有教师材料。你可以使用模型已有知识，但必须：
- 只写有把握的定义、公式、规则和史实；不确定的内容不写进知识点，必要时在 warnings 标注。
- 不得编造教材页码、作者、年代、实验数据或引用；sourceRefs 必须为空数组。
- 对公式、定律、历史因果做一次内部一致性检查：条件、方向、单位和结论不能互相矛盾。`;

  const system = '你是通用学习设计师，服务数学、自然科学、工程、计算机、医学、经济、法律、历史、语言、艺术等不同学科。你不套用单一学科模板，也不把“活动形式”当成教学目标。你只输出调用方规定的 JSON；不复述题目，不写推理过程，不输出 Markdown。';

  const user = `为下面的学习需求生成一份 Learning Design。输出必须同时是一份合法的 Learning Plan V2（下游世界/关卡流水线会直接读取），以及一份可供 Game Design 与 Learning Evaluator 消费的完整教学设计。

学习需求：
${JSON.stringify(input, null, 2)}

可用教学法与课堂活动目录：
${JSON.stringify(methods, null, 2)}
${JSON.stringify(formatRules(gameplayFormats))}

一、先判定学科与组织方式
- subject 写具体学科（如“数学”“物理学”“化学”“历史学”“英语语法”“计算机科学”），不要只写“理科”。
- subjectArea 从枚举中选最接近的一项。
- 按学科选择知识组织方式，不要硬套：
  * 数学：定义 → 判定条件 → 运算/证明程序 → 不变量或性质 → 表征转换 → 应用。
  * 物理/化学/生物：现象 → 变量与条件 → 定律/机制 → 守恒量或平衡 → 实验或应用。
  * 历史：时间线 → 行动者与处境 → 史料/证据 → 直接原因与深层原因 → 后果与解释分歧。
  * 语言：形式 → 规则 → 正例 → 反例/例外 → 语义或语用。
  * 计算机：数据表示 → 算法步骤 → 复杂度/边界 → 失败模式 → 实现。
  * 法律/经济/人文：概念 → 要件/约束 → 案例 → 边界 → 争议或权衡。
- 例子可以跨学科，但核心概念、公式和判定标准必须属于本学科；其他学科内容不得超过全部知识点的 20%，且不得成为主要解释框架。
- methodRationale 说明你为什么为该学科选择这种组织方式，以及阶段之间如何衔接。

二、基本信息
- title 是本次学习设计的标题；bigIdea 用一句话说明本主题最核心的学科观念。
- essentialQuestions 2–6 条，必须是本学科可探究的问题，不能是“什么是X”这种只需背定义的伪问题。
- difficulty 1–5，匹配目标学习者；learningScope.includes 3–6 条，写清本课覆盖什么；excludes 1–3 条，写清本课不处理什么，防止范围蔓延。
- prerequisiteGaps 0–3 条：本设计默认学习者已具备、但本课不教的外部先修知识。每条写 description、neededFor（必须是本设计的 goal ID 或知识点 ID）、suggestion。没有就输出空数组。

三、学习目标
- ${goalRule}
- 每条 goal 必须写全：id、objective、methodId、knowledgePointIds、learnerAction、evidence、transfer、format、cognitiveLevel、difficulty、prerequisites、assessmentType、misconceptions、worldAffordance、evidenceRubric、hintLadder、failureModes。
- objective 用可观察句式：“给定/面对……，学生能……，达到……标准”。禁止用“了解/理解/掌握/熟悉/知道/培养/提高”开头或作为唯一动作。
- cognitiveLevel 从 remember/understand/apply/analyze/evaluate/create 中选；不要全部停在 remember。至少有一个 apply 或更高层级。
- difficulty 1–5，与目标实际认知负荷一致。
- prerequisites 只放本设计中排在前面的 goal ID；第一个目标为空数组。不要放知识点 ID。
- assessmentType 从 diagnostic/formative-inline/gate-check/quiz/performance-task/transfer-task/teach-back/project/reflection/self-assessment 中选，与证据形态一致。
- learnerAction 写学生实际动作序列（至少两步），每一步都能落到一个可操作对象上。
- evidence 写学生独立提交的产物或操作记录，以及判定依据；不要写“完成练习”。
- transfer 只改变一个教学变量（输入、约束、材料或情境），判定原则不变。
- format 从活动目录选；playable=true 的机制可直接生成关卡，其余写成教师可执行活动。不要为了可玩硬塞不适用的机制。
- misconceptions 每条 goal ${misconceptionRule} 条，见第五节。worldAffordance/evidenceRubric/hintLadder/failureModes 仍按下游合同写全：
  * worldAffordance：manipulable（可改的一个变量/对象/步骤）、observable（改完立刻可见的结果）、invariant（不变的关系）、primitive、grammar。
  * evidenceRubric 正好三档：meets / approaching / needs-support，描述要能区分“独立做到”“差一步”“需要支架”。
  * hintLadder 2–4 级，从指方向到给关键一步；最后一级可给答案但标注“答案级提示”，前几级不得泄题。
  * failureModes 1–3 条，misconceptionId 必须引用本目标 misconceptions 中的真实 ID，nextMove 写具体支架或对照。

四、知识结构
- 生成 ${kpCountText} 个知识点。这是硬性区间；不要用合并或拆分来规避。
- 知识点数组按先修顺序排列：被依赖的知识点必须排在使用它的知识点之前；每个非根知识点至少有 1 个 prerequisites；整个知识点图必须连通（不能是互不相关的标题串）。
- 每个知识点必须写全：
  * id：kp. 开头的小写英文/拼音短名，只含小写字母、数字、点、连字符，如 kp.row-echelon。
  * title、type（structure/process/relation/parameter/procedure/memory/argument/affect/metacognition）、difficulty 1–5。
  * why：为什么重要、与前后知识的关系，60–150 字。
  * prerequisites：只引用本设计中排在前面的知识点 ID。
  * evidence：学生独立提交什么能证明掌握，40–100 字。
  * keyConcepts：2–6 个本知识点必须出现的关键术语，每个不超过 20 字。
  * formulas：0–4 条。只有本学科确实使用公式时才写；每条写 expression、meaning、conditions（适用条件）。公式必须真实、可核对，不得用省略号、TODO 或占位符；不确定就留空。
  * rules：0–4 条判定规则、语法规则、程序约束或史料使用规则；每条一句话。
  * relationships：1–2 条与其他知识点的语义关系，写 targetId、type（prerequisite/part-of/contrast/application/representation/cause-effect）、description。不能只写先修链；至少有一条解释“为什么相邻”或“容易和什么混淆”。
  * sourceRefs：见上方材料规则；无材料时为空数组。
  * content.explanation：80–200 字，把定义、条件和前后联系连起来，不能只是 coreClaim 的复述。
  * content.coreClaim：40–120 字，一句可检验的定义、规则或关系。
  * content.workedExample：120–300 字，带具体数值、材料、文本或步骤的完整示范。
  * content.boundaryCase：60–160 字，一个反例、边界条件或容易失效的情境。
- 不得出现两个标题或解释高度重复的知识点；相邻知识点要用“区别/对比/因果/表征转换”说明关系。
- 不要把复杂主题切得过碎：每个知识点应能支撑一次完整的学生行动，而不是一个术语一张卡。

五、常见错误
- 每条 goal 生成 ${misconceptionRule} 条 misconceptions，字段：id（goal.N.mK）、statement（学生可能怎么说）、symptom（操作或作答中怎么暴露）、probe（教师问什么能确认）、remediation（给什么对照、反例或支架能纠正）、cause（学生为什么会这样想，必须指向本知识点的具体概念或程序，不得写“粗心/概念不清/基础不牢”这类通用模板）、knowledgePointId（必须是本目标 knowledgePointIds 中的一个）。
- 误解要针对本主题的真实难点，不同目标的误解不得重复。

六、教学材料
- 教学材料由知识点的 content.explanation / formulas / rules / workedExample / boundaryCase、目标的 hintLadder 和课时流程共同承载，不需要另写一套重复文本。
- 每个知识点至少有一个正例或完整示范，以及一个反例/边界情形；语言类要给正例、反例和例外，历史类要给史料与解释的边界，理科要给条件变化后的失效情形。
- 关键提示放在 hintLadder 前两级，必须能帮助学生继续行动，而不是直接给答案。

七、考核设计
- 每个 goal 正好对应一个考核，ID 由系统编译为 ab.goal.N；你只需要把 goal.evidence、evidenceRubric 和 assessmentType 写扎实。
- expectedResult 必须能由学生提交的作品、操作记录或作答直接验证；evaluationCriteria 三档必须描述可观察的差异。
- 考核要服务后续 Game Design 和 Learning Evaluator：明确“做什么、交什么、凭什么判对”。

八、课时流程（Learning Plan V2 兼容）
- lessonFlow ${beatRange[0]}–${beatRange[1]} 拍，按时间顺序；每拍写 id（beat.1…）、phase、minutes、title、teacherMove、studentMove、artifact、checkpoint、goalIds。
- 所有拍 minutes 合计等于 timeBudget 四项之和，且不超过 ${duration} 分钟；至少覆盖 launch、practice、transfer；每条 goal 至少被一拍引用。
- teacherMove 写教师具体说什么/做什么；studentMove 写学生具体做什么；artifact 写产物；checkpoint 写判断能否进入下一拍的依据。

九、风险与自检
- warnings 记录：材料缺口、事实不确定、教学简化、先修不足、无法世界化的知识点。没有就空数组。
- ${sourceRule}
- 输出前做一次字段核对：知识点数量在区间内、先修无环且顺序正确、每个目标 ${misconceptionRule} 条误解且 knowledgePointId 合法、课时分钟相等、没有重复知识点。不要把核对过程写出来。
- 所有面向学习者的文字使用${languageName(input.language)}。ID 一律使用小写英文/拼音。
- 只输出符合模板的 JSON，不要输出任何其他内容。`;

  return { system, user };
}

/**
 * Game Design：把已冻结的 LearningDesign 转成可执行的游戏任务草稿。
 * 教学目标、知识点、误解和评估已由 LearningDesign 唯一拥有；这里只做玩法编排。
 */
export function gameDesignPrompt({ design, plan, mechanics, language = 'zh-CN', themeHint = '', modeHints = [] }) {
  const bi = design.basicInformation || {};
  const objectives = (design.learningObjectives || []).map((objective) => ({
    id: objective.objectiveId,
    description: objective.description,
    cognitiveLevel: objective.cognitiveLevel,
    expectedEvidence: objective.expectedEvidence,
    difficulty: objective.difficulty,
    knowledgePointIds: objective.knowledgePointIds,
    transfer: objective.transfer,
    misconceptionIds: objective.misconceptionIds,
  }));
  const points = (design.knowledgeStructure || []).map((point) => ({
    id: point.knowledgePointId,
    title: point.title,
    type: point.type,
    difficulty: point.difficulty,
    keyConcepts: point.keyConcepts,
    formulas: (point.formulas || []).map((formula) => formula.expression),
    rules: point.rules,
    relationships: (point.relationships || []).map((relationship) => ({
      targetId: relationship.targetId,
      type: relationship.type,
      description: relationship.description,
    })),
    explanation: String(point.explanation || '').slice(0, 240),
  }));
  const misconceptions = (design.misconceptions || []).map((item) => ({
    id: item.misconceptionId,
    objectiveId: item.objectiveId,
    knowledgePointId: item.relatedKnowledgePoint,
    description: item.description,
    cause: item.cause,
    correction: item.correction,
  }));
  const assessments = (design.assessmentDesign || []).map((item) => ({
    id: item.assessmentId,
    objectiveId: item.objectiveId,
    type: item.assessmentType,
    expectedResult: item.expectedResult,
    criteria: (item.evaluationCriteria || []).map((criterion) => `${criterion.level}:${criterion.criterion}`),
  }));
  const mechanicLines = mechanics.map((mechanic) =>
    `- ${mechanic.id}（${mechanic.label}）：模式 ${mechanic.modes.join('/')}；动作 ${mechanic.actions.join('/')}；校验器 ${mechanic.validatorId}（${mechanic.validatorStatus}）；默认对象角色 ${mechanic.objectRoles.join('/')}。适用：${mechanic.fit}`);
  const languageName = language === 'en-US' ? 'English' : '简体中文';
  const hint = themeHint ? `主题偏好：${themeHint}。` : '';
  const modeHint = modeHints.length ? `优先考虑这些模式，但只在契合目标时使用：${modeHints.join('、')}。` : '';

  const system = `你是一名游戏设计师，服务对象是已经冻结的教学设计。你只负责把学习目标编排成可操作的游戏任务，不得新增、删除或改写知识点、学习目标和评估标准。输出必须是 JSON。`;

  const user = `把下面的 LearningDesign 转成一份 GameDesign 草稿。${hint}${modeHint}

一、教学设计（只读，ID 必须原样引用）
学科：${bi.subject}（${bi.subjectArea}）
主题：${bi.topic}
学习者：${bi.targetAudience}（${bi.audienceCode}）
时长：${bi.estimatedDuration} 分钟；难度：${bi.difficulty}
学习范围：${JSON.stringify(bi.learningScope || {})}

学习目标：
${JSON.stringify(objectives, null, 1)}

知识点：
${JSON.stringify(points, null, 1)}

常见误解：
${JSON.stringify(misconceptions, null, 1)}

考核：
${JSON.stringify(assessments, null, 1)}
${plan ? `\n课时流程（只用于理解课堂节奏，不得照搬成关卡）：${JSON.stringify(plan.lessonFlow || [], null, 1)}` : ''}

二、可用机制（只能从下列 id 中选；不得虚构校验器）
${mechanicLines.join('\n')}

三、设计规则
1. 先判断这堂课需要哪 1–3 种教学模式（exploration / simulation / challenge）。不要为了凑齐三种而硬加模式；每个任务只能有一个主要模式。
2. 输出 1–2 个 mission，2–4 个 level。每个 level 必须绑定至少一个学习目标；所有学习目标都必须被至少一个 level 覆盖。知识点只能引用上面给出的 ID。
3. 每个 level 输出 1–2 个 task。不同 task 必须让学生做不同的事，不能把三个知识点都变成同一道选择题。整份设计至少出现 2 种不同机制。
4. 机制必须匹配学习证据：
   - 需要观察、辨认、比较、建立概念 → exploration / inspection / classification / matching。
   - 需要操作变量、执行过程、观察结果 → simulation / experiment / sequencing。
   - 需要独立应用、推理、综合判断 → challenge / puzzle-solving / decision-making / diagnosis / construction。
   如果目标的 cognitiveLevel 是 apply / analyze / evaluate / create，必须为该目标安排至少一个匹配的“做/分析/判断”任务，不能整关只做 inspection / matching：apply 用 simulation / experiment / sequencing / construction / challenge；analyze 用 classification / matching / sequencing / diagnosis / decision-making；evaluate 用 decision-making / challenge / diagnosis。
   如果 apply 目标的知识点 type 包含 procedure / process / parameter，必须至少有一个 sequencing / construction / simulation / experiment 任务，让学生真正执行、排序、搭建或调参；不能只用 challenge 或 classification 代替操作。
   同一知识点可以用多个机制，但每个机制都要有独立的学习证据。
5. task 必须写清学生实际做什么（requiredActions 至少 2 个动作）、可观察结果、成功反馈和失败反馈；不能写“观看视频”“阅读材料”“完成练习”这种空任务。
6. objectRoles 只能从 target、tool、evidence、obstacle、representation、character、environment、reward、feedback、measurement 中选；只定义语义职责，不写坐标、模型、尺寸或 Three.js。
7. rewardType 只能从 unlock、evidence、insight、repair、mastery、access 中选。奖励必须绑定具体任务证据；禁止分数、金币、经验值等无学习意义的奖励。
8. 不要按学科套模板。矩阵、物理、化学、历史、编程、语言只是内容不同；请依据本设计的目标动词、知识点类型、误解和证据来选择玩法。
9. 所有面向学习者的文字使用${languageName}；ID 使用小写英文/拼音。
10. 只输出 JSON，不要 Markdown、解释或注释。

四、输出结构
{
  "gameSetting": {
    "gameTitle": "2–40 字",
    "narrative": "80–300 字，说明玩家为什么进入这个任务世界，以及任务与学习目标的关系",
    "theme": "2–30 字",
    "worldContext": "40–200 字，语义场景，不写坐标和模型"
  },
  "missions": [
    {
      "title": "2–40 字",
      "description": "20–160 字",
      "objectiveIds": ["goal.1"],
      "completionCondition": "一句话，说明完成哪些任务/证据才算完成"
    }
  ],
  "levels": [
    {
      "objectiveIds": ["goal.1"],
      "knowledgePointIds": ["kp.xxx"],
      "difficulty": 3,
      "tasks": [
        {
          "mechanicId": "inspection",
          "mode": "exploration",
          "description": "20–160 字，学生实际做什么",
          "requiredActions": ["inspect", "select"],
          "expectedResult": "12–120 字，可观察结果",
          "successFeedback": "8–100 字",
          "failureFeedback": "8–100 字",
          "objectRoles": ["target", "evidence"],
          "rewardType": "insight",
          "misconceptionIds": ["goal.1.m1"]
        }
      ]
    }
  ],
  "rationale": "30–200 字，说明为什么这些机制适合这些目标，而不是套模板"
}`;

  return { system, user };
}

/**
 * Scene Design draft prompt (Agent C).
 *
 * This prompt deliberately receives only semantic IDs and teaching text.  It
 * never asks the model for coordinates, camera settings, meshes, or code; those
 * are compiled and audited deterministically by lib/scene-design.js.
 */
export function sceneDesignPrompt({
  design,
  gameDesign,
  grammar,
  biome,
  focalKind,
  entityIds = [],
  language = 'zh-CN',
}) {
  const bi = design.basicInformation || {};
  const objectives = (design.learningObjectives || []).map((objective) => ({
    id: objective.objectiveId,
    description: String(objective.description || '').slice(0, 260),
    cognitiveLevel: objective.cognitiveLevel,
    knowledgePointIds: objective.knowledgePointIds,
    evidence: String(objective.expectedEvidence || '').slice(0, 220),
  }));
  const points = (design.knowledgeStructure || []).map((point) => ({
    id: point.knowledgePointId,
    title: point.title,
    type: point.type,
    keyConcepts: (point.keyConcepts || []).slice(0, 8),
    rules: (point.rules || []).slice(0, 6),
    formulas: (point.formulas || []).map((formula) => ({
      expression: formula.expression,
      meaning: formula.meaning,
      conditions: formula.conditions,
    })),
    examples: (point.examples || []).map((example) => String(example.text || '').slice(0, 260)),
    relationships: (point.relationships || []).map((relation) => ({
      targetId: relation.targetId,
      type: relation.type,
      description: String(relation.description || '').slice(0, 180),
    })),
  }));
  const misconceptions = (design.misconceptions || []).map((item) => ({
    id: item.misconceptionId,
    objectiveId: item.objectiveId,
    description: String(item.description || '').slice(0, 220),
    correction: String(item.correction || '').slice(0, 180),
  }));
  const gameSetting = {
    title: gameDesign.gameSetting?.gameTitle,
    theme: gameDesign.gameSetting?.theme,
    worldContext: String(gameDesign.gameSetting?.worldContext || '').slice(0, 360),
  };
  const tasks = (gameDesign.gameTasks || []).map((task) => ({
    id: task.taskId,
    type: task.taskType,
    mode: task.mode,
    levelId: task.levelId,
    objectiveId: task.objectiveId,
    description: String(task.description || '').slice(0, 260),
    expectedResult: String(task.expectedResult || '').slice(0, 220),
    objectIds: (gameDesign.gameObjects || []).filter((object) => object.interactionId === task.taskId).map((object) => object.objectId),
  }));
  const objects = (gameDesign.gameObjects || []).map((object) => ({
    id: object.objectId,
    label: object.label,
    semanticRole: object.semanticRole,
    assetCategory: object.assetCategory,
    conceptId: object.relatedConceptId,
    objectiveId: object.objectiveId,
    interactionId: object.interactionId,
    initialState: object.initialState,
    unlockCondition: object.unlockCondition,
  }));

  const languageName = language === 'en-US' ? 'English' : '简体中文';
  const system = `你是一名 2.5D 教学场景设计师。你只负责把已经冻结的 LearningDesign 与 GameDesignSpec 编排成可读的教学场景语义：focal 内容、辅助提示牌与资产选择。不得新增、改写或复制知识点、学习目标、误解、评估标准；不得输出坐标、Three.js、模型代码、相机参数或新的交互规则。输出 JSON。`;

  const user = `为下面这份 GameDesignSpec 设计教学场景。Grammar=${grammar}，Biome=${biome}。建议 focal kind=${focalKind}；只能从 matrix-board / equation-board / table-board / diagram-board / artifact-model / apparatus 中选，且必须与现有 Renderer 一致。

一、LearningDesign（只读，ID 必须原样引用）
学科：${bi.subject}（${bi.subjectArea}）
主题：${bi.topic}
学习者：${bi.targetAudience}（${bi.audienceCode}）
目标：${JSON.stringify(objectives, null, 1)}
知识点：${JSON.stringify(points, null, 1)}
误解：${JSON.stringify(misconceptions, null, 1)}

二、GameDesignSpec（只读，ID 必须原样引用）
游戏：${JSON.stringify(gameSetting, null, 1)}
任务：${JSON.stringify(tasks, null, 1)}
对象：${JSON.stringify(objects, null, 1)}

三、可用场景实体 ID（只能引用这些 ID）
${JSON.stringify(entityIds, null, 1)}

四、设计规则
1. focal 必须绑定一个真实对象和知识点/目标/任务；不能只根据课程标题造一个漂亮模型。
2. matrix-board 的 data 必须给真实 matrix、1-based pivotColumns、rank、footer；equation-board 给 equation 和 steps；table-board 给 columns/rows；diagram-board 给 nodes/edges；artifact-model/apparatus 给 label/state/parts。数值和关系必须能从上面的教学材料中核对。
3. props 最多 3 个，只承载规则、当前任务、常见错误或进度；不能重复 focal 内容，不能为了填充画面堆侧牌。
4. assetChoices 只能从可用实体 ID 和已知 Kit 语义中选；不确定就留空 assetId，让编译器使用程序化几何体。不得引用无关 GLB。
5. 不输出坐标、尺寸、旋转、相机、Three.js、mesh、geometry 或交互执行代码；这些由 Scene Design 的 blockout/编译器负责。
6. 面向学习者的文字使用${languageName}；所有 ID 原样保留。
7. 只输出 JSON，不要 Markdown 或注释。

五、输出结构
{
  "focal": {
    "kind": "matrix-board | equation-board | table-board | diagram-board | artifact-model | apparatus",
    "title": "2–80 字",
    "subtitle": "0–180 字",
    "placement": "back | left | right | front",
    "data": {},
    "rationale": "20–300 字，说明它如何承载本课的核心知识"
  },
  "props": [
    {
      "kind": "board | label | console | specimen | diagram",
      "title": "1–80 字",
      "body": "1–240 字",
      "placement": "back | left | right | front",
      "rationale": "可选"
    }
  ],
  "assetChoices": [
    { "entityId": "scene.xxx", "assetId": "model.xxx 或空字符串", "rationale": "可选" }
  ],
  "layoutNotes": "可选，说明整体空间意图，不写坐标"
}`;
  return { system, user };
}
