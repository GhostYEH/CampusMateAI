// These formats are part of the learning-plan contract. Only formats with a browser
// player may be compiled to GameSpec. The others describe teacher-led activities.
export const gameplayRules = {
  route: {
    label: '空间路线', playable: true,
    fit: '操作有真实且唯一的先后依赖，或空间通路本身是学习目标。',
    setup: '3–6 个有实际交互的地点或装置。给出初始状态、可读线索与每一步成立的前提。节点标签、编号和美术提示保持中性。',
    loop: '读条件 → 判断下一个地点或装置 → 行进或触发 → 查看结果。',
    evidence: '记录在单步信标引导下触发节点的顺序。独立解释和新情境迁移作为课堂评估。',
    recovery: '每个节点提供一条说明前提或可观察条件的线索。错误与重开使用播放器既有状态。',
    variations: ['跟踪物料或数据从入口到终点', '按空间方位和可见地标定路线', '根据依赖条件选择后续工序'],
  },
  branch: {
    label: 'B+ 树分支点查', playable: true,
    fit: '根据内部节点分隔键选择含目标键的叶页，包括等于分隔键的情况。',
    setup: '2–3 轮单层点查。分隔键、页键、目标键和左右区间满足播放器的整数及排序校验。',
    loop: '比较目标键与分隔键 → 选叶页 → 在页内核对目标键。',
    evidence: '记录每轮选页、首次错误和提示使用。末轮独立检查新键与新分隔区间。',
    recovery: '保留当前题面，解释选错页的区间；学生可请求提示后重试。',
    variations: ['选左右边界间的键', '选恰好等于分隔键的键', '改用负数或不同分隔键数量'],
  },
  'cpu-datapath': {
    label: 'CPU 指令调试台', playable: true,
    fit: '根据 ADD/SUB 指令拆出两个源寄存器，选 ALU 运算，并把结果写入目的寄存器。',
    setup: '2–3 道有不同寄存器组合的 ADD/SUB 指令。绑定取指终端、寄存器堆、ALU 模块和写回监测屏。',
    loop: '在取指终端读取指令 → 按操作数位置选两个源寄存器 → 选择 ALU 运算 → 选择目的寄存器并写回。',
    evidence: '记录每轮实际指令、ALU 输出、修改的寄存器和纠错次数。最后一轮换指令或寄存器组合。',
    recovery: '指出错误发生在源寄存器、操作码或目的寄存器，保留已读的操作数和已算的结果。错误写回不改变存储值。',
    variations: ['更换源和目的寄存器', '交换减数与被减数形成对照', '从 ADD 迁移到 SUB'],
  },
  sequence: {
    label: '步骤编排', playable: false,
    fit: '学生需要重排工序或推理步骤，并找出先备条件。',
    setup: '给出步骤卡、输入状态、依赖关系和终态。若步骤可并行，允许所有满足依赖的顺序。',
    loop: '安排步骤 → 逐步验证 → 定位首个依赖冲突 → 调整原方案。',
    evidence: '顺序满足依赖，终态符合要求，学生指出首错原因。',
    recovery: '显示首个冲突和当前状态，保留学生已排好的部分。',
    variations: ['补一个缺失步骤', '修复混入错误步骤的流程', '比较两种合法顺序及适用条件'],
  },
  sort: {
    label: '分类与反例', playable: false,
    fit: '按明确特征区分概念、样本或史料，并处理边界情况。',
    setup: '准备分类标准、正反例和一个边界样本。多标签类别要写明兼容条件。',
    loop: '观察特征 → 分类 → 用标准说明理由 → 用反例核验。',
    evidence: '分类一致，并能指出决定归属的可观察特征。',
    recovery: '提示相冲突的分类条件，保留其他已确认分类。',
    variations: ['加入容易混淆的反例', '改变分类标准重新归类', '允许一个有依据的多标签样本'],
  },
  build: {
    label: '搭建与验证', playable: false,
    fit: '部件、连接和系统整体结构决定可观察功能。',
    setup: '列出可用部件、连接规则、容量或空间约束以及测试用例。允许多种可用结构。',
    loop: '拼接或修改结构 → 输入测试 → 观察输出 → 修正结构。',
    evidence: '结构满足约束并通过至少两个不同的功能测试。',
    recovery: '定位缺失连接或约束冲突，保留可复用部件。',
    variations: ['补全半成品', '在预算内重组', '修复只能通过单个测试的结构'],
  },
  tune: {
    label: '调参与预测', playable: false,
    fit: '理解参数、因果关系、限制条件或权衡。',
    setup: '说明输入、范围、步长、固定变量、计算规则、可观察输出和目标区间。',
    loop: '先预测 → 调整一个变量 → 观察结果 → 比较前后差异。',
    evidence: '在控制条件下预测结果方向，能解释变化及适用边界。',
    recovery: '保留前后两次输入输出，给出偏离方向，鼓励做对照。',
    variations: ['调到目标带', '判断一个反直觉的边界值', '保持输出，比较两组成本不同的参数'],
  },
  investigate: {
    label: '证据调查', playable: false,
    fit: '依靠多份材料构建解释，分辨证据强度与局限。',
    setup: '给出主张、带出处的材料、至少一个看似相关但不充分的线索，以及可接受的证据组合。',
    loop: '查看来源 → 选择证据 → 对应主张 → 解释局限或修订结论。',
    evidence: '引用可核对的片段，说明推理联系，并指出至少一项局限。',
    recovery: '指出证据支持的范围或缺的推理环节，允许保留和补选。',
    variations: ['比较两份材料对同一主张的支持', '发现来源冲突并缩小结论', '补一个能反驳原判断的证据'],
  },
  dialogue: {
    label: '情境抉择', playable: false,
    fit: '需要权衡多个视角、社会情境或可解释的决策后果。',
    setup: '明确角色、已知信息、可选行动和各选择的后果。价值判断用量规评价。',
    loop: '判断情境 → 选择并说明理由 → 看后果 → 调整方案。',
    evidence: '依据情境解释权衡，区分可辩护的不同做法。',
    recovery: '呈现具体后果与遗漏视角，允许回到关键决策点。',
    variations: ['交换角色视角', '改变资源或时间约束', '获得新信息后修改判断'],
  },
  diagnose: {
    label: '故障诊断', playable: false,
    fit: '需要从症状提出假设，用最小检查定位原因。',
    setup: '给可区分的故障假设、症状、可用检测和修复后预期。',
    loop: '发现异常 → 提出假设 → 做区分性检查 → 修复并复测。',
    evidence: '留下关键检查结果和排除理由，修复后通过对应复测。',
    recovery: '指出当前检查支持或排除哪个假设，保留检测记录。',
    variations: ['相似症状各有不同原因', '表面修复失败后查根因', '换一个初始数据复测'],
  },
  compare: {
    label: '对照辨析', playable: false,
    fit: '辨析两种表示、解释、方案或求解策略的适用条件。',
    setup: '提供共同评价维度、同条件对照以及一个能区分方案的反例。',
    loop: '对齐条件 → 标记差异 → 根据任务选择方案 → 验证反例。',
    evidence: '给出对齐后的差异、选择理由和一个失效情境。',
    recovery: '突出漏看的比较维度，邀请学生重新对齐样本。',
    variations: ['表面不同但等价', '表面相似但有关键差异', '改变条件后最优方案反转'],
  },
  predict: {
    label: '预测与解释', playable: false,
    fit: '验证学生能否从现有规则独立预测未见结果。',
    setup: '先显示可用条件和作答形式，再揭示可核对的结果。',
    loop: '提交预测和理由 → 查看结果 → 比较差异 → 更新解释。',
    evidence: '保存揭示结果之前的预测与理由，并区分修改后的解释。',
    recovery: '保留先前预测，引导定位缺少的条件或错误假设。',
    variations: ['预测下一状态', '预测边界输入的结果', '从结果倒推可行条件'],
  },
  'teach-back': {
    label: '复述与反例', playable: false,
    fit: '检查学生能否独立解释概念、使用条件与常见误解。',
    setup: '定义听众、必须解释的关系、一个新例子和教师评价维度。',
    loop: '独立讲解 → 回应一个追问 → 用自选反例修订解释。',
    evidence: '用自己的话解释关系，能用例子或反例说明适用边界。',
    recovery: '反馈遗漏的关系或证据，让学生补说该段。',
    variations: ['向初学者讲解', '纠正一段带误解的示范解释', '在新情境用图和文字各解释一次'],
  },
  project: {
    label: '约束型项目', playable: false,
    fit: '用多个知识点完成可展示产物并说明取舍。',
    setup: '明确交付物、材料预算、验收量规、检查点和备选方案。',
    loop: '提出方案 → 制作最小产物 → 对照量规 → 根据反馈迭代。',
    evidence: '提交产物、关键试验记录和能追溯的取舍依据。',
    recovery: '指出未通过的验收条件，允许保留已达标的部分。',
    variations: ['给不同使用者重做方案', '在约束收紧后迭代', '用失败样本验证改动'],
  },
  quiz: {
    label: '辨析测验', playable: false,
    fit: '快速检查概念辨析、必要知识或单步判断。',
    setup: '题干条件完整，选项使用平行表述；干扰项对应具体误解。',
    loop: '读题 → 独立作答 → 对照解释 → 完成一道变式。',
    evidence: '记录第一次判断与变式表现，教师可抽查解释。',
    recovery: '指出选择使用的错误条件，展示同一概念的新题。',
    variations: ['正反例辨析', '两个情境中选择适用者', '找出错误解释的具体句子'],
  },
  discussion: {
    label: '引导讨论', playable: false,
    fit: '需要从证据出发比较多个可辩护的观点。',
    setup: '准备共同材料、追问、讨论顺序和基于证据的评价量规。',
    loop: '独立提出观点 → 互查证据 → 回应质疑 → 修订。',
    evidence: '保留初始与修订观点，指出改动所依据的材料。',
    recovery: '给一个限缩问题或反例，让学生再组织论证。',
    variations: ['同一史料的两种解释', '互换观点后复述对方理由', '在补充材料后修订判断'],
  },
  experiment: {
    label: '对照实验', playable: false,
    fit: '用可记录的观察检验可证伪假设。',
    setup: '定义可测结果、对照条件、记录表和测量限制。通过小样本安全、可运行的材料或模拟开展。',
    loop: '写假设 → 设置对照 → 记录和比较 → 解释结果。',
    evidence: '保留条件与观察结果，说明证据对假设的支持程度。',
    recovery: '定位混入的变量或缺失测量，保留有效试次。',
    variations: ['比较处理组与对照组', '重复试次发现变异', '修改无法区分两种假设的实验'],
  },
  practice: {
    label: '分步练习', playable: false,
    fit: '在明确标准下模仿示范，再完成独立的同类任务。',
    setup: '提供一个示范、一个常见错误、可撤掉的支架和新样例。',
    loop: '看示范 → 独立做 → 对照标准 → 改错并迁移。',
    evidence: '保留独立完成的结果，区分主动使用的提示。',
    recovery: '给当前步骤的最小线索，保留可用工作。',
    variations: ['补全示范的遗漏处', '渐次减少提示', '换材料或输入完成同类任务'],
  },
};

export const gameplayFormats = Object.keys(gameplayRules);
export const routeNodeRoles = new Set(['gate', 'interactable', 'landmark', 'prop', 'portal']);

export function formatRules(formats, detail = false) {
  return [...new Set(formats)].map((id) => {
    const rule = gameplayRules[id];
    return detail ? { id, ...rule } : { id, label: rule.label, playable: rule.playable, fit: rule.fit };
  });
}

export function routeTargets(world) {
  const targets = new Set(world.interactions.map((item) => item.target));
  return new Set(world.entities.filter((item) => routeNodeRoles.has(item.role) && targets.has(item.id))
    .map((item) => item.id));
}
