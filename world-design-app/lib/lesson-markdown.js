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

function text(value, fallback = '—') {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function list(values, fallback = '—') {
  return Array.isArray(values) && values.length ? values.join('、') : fallback;
}

function table(headers, rows) {
  const line = `| ${headers.join(' | ')} |`;
  const divider = `| ${headers.map(() => '---').join(' | ')} |`;
  return [line, divider, ...rows.map((row) => `| ${row.join(' | ')} |`)].join('\n');
}

export function lessonPlanMarkdown(plan, { methodNames = {}, formats = [] } = {}) {
  if (!plan) return '';
  const method = methodNames[plan.primaryMethodId] || plan.primaryMethodId || '—';
  const formatLabels = new Map((formats || []).map((item) => [item.id, item.label]));
  const budget = plan.timeBudget || {};
  const lines = [];

  lines.push(`# ${text(plan.title, '未命名教案')}`);
  lines.push('');
  lines.push(`- 学科：${text(plan.subjectArea)}｜主方法：${method}｜课时：${(budget.intro || 0) + (budget.practice || 0) + (budget.feedback || 0) + (budget.transfer || 0)} 分钟`);
  lines.push(`- 时间预算：导入 ${budget.intro || 0} 分｜练习 ${budget.practice || 0} 分｜反馈 ${budget.feedback || 0} 分｜迁移 ${budget.transfer || 0} 分`);
  lines.push('');
  lines.push('## 核心理解');
  lines.push('');
  lines.push(text(plan.bigIdea));
  lines.push('');

  if (plan.essentialQuestions?.length) {
    lines.push('## 本质问题');
    lines.push('');
    plan.essentialQuestions.forEach((question, index) => lines.push(`${index + 1}. ${question}`));
    lines.push('');
  }

  if (plan.methodRationale) {
    lines.push('## 场景链与方法选择');
    lines.push('');
    lines.push(plan.methodRationale);
    lines.push('');
  }

  if (plan.knowledgePoints?.length) {
    lines.push('## 知识结构');
    lines.push('');
    for (const point of plan.knowledgePoints) {
      lines.push(`### ${text(point.title)}（\`${point.id}\`，${point.type || '—'}，难度 ${point.difficulty ?? '—'}）`);
      lines.push('');
      lines.push(`- 为什么重要：${text(point.why)}`);
      lines.push(`- 前置：${list(point.prerequisites, '无')}`);
      lines.push(`- 掌握证据：${text(point.evidence)}`);
      if (point.content) {
        lines.push(`- 核心规则：${text(point.content.coreClaim)}`);
        lines.push(`- 示范例：${text(point.content.workedExample)}`);
        lines.push(`- 边界/反例：${text(point.content.boundaryCase)}`);
      }
      lines.push('');
    }
  }

  if (plan.goals?.length) {
    lines.push('## 学习目标与下游交接');
    lines.push('');
    for (const goal of plan.goals) {
      lines.push(`### ${goal.id}　${text(goal.objective)}`);
      lines.push('');
      lines.push(`- 关联知识点：${(goal.knowledgePointIds || []).join('、') || '—'}`);
      lines.push(`- 方法/机制：${methodNames[goal.methodId] || goal.methodId || '—'}｜${formatLabels.get(goal.format) || goal.format || '—'}`);
      lines.push(`- 学生动作：${text(goal.learnerAction)}`);
      lines.push(`- 证据：${text(goal.evidence)}`);
      lines.push(`- 迁移：${text(goal.transfer)}`);
      if (goal.worldAffordance) {
        const world = goal.worldAffordance;
        lines.push(`- 世界化：可改「${text(world.manipulable)}」→ 可见「${text(world.observable)}」；不变量「${text(world.invariant)}」`);
        lines.push(`- 交互原语：${world.primitive || '—'}｜推荐语法：${world.grammar || '—'}`);
      }
      if (goal.evidenceRubric?.length) {
        lines.push('');
        lines.push('| 档位 | 可观察描述 |');
        lines.push('| --- | --- |');
        for (const item of goal.evidenceRubric) {
          lines.push(`| ${LEVEL_LABELS[item.level] || item.level} | ${item.descriptor} |`);
        }
      }
      if (goal.misconceptions?.length) {
        lines.push('');
        lines.push('| 误解 | 学生表现 | 探查问题 | 纠正支架 |');
        lines.push('| --- | --- | --- | --- |');
        for (const item of goal.misconceptions) {
          lines.push(`| \`${item.id}\` ${item.statement} | ${item.symptom} | ${item.probe} | ${item.remediation} |`);
        }
      }
      if (goal.hintLadder?.length) {
        lines.push('');
        lines.push('提示阶梯：');
        goal.hintLadder.forEach((hint, index) => lines.push(`${index + 1}. ${hint}`));
      }
      if (goal.failureModes?.length) {
        lines.push('');
        lines.push('| 错误表现 | 对应误解 | 下一步支架 |');
        lines.push('| --- | --- | --- |');
        for (const item of goal.failureModes) {
          lines.push(`| ${item.symptom} | \`${item.misconceptionId}\` | ${item.nextMove} |`);
        }
      }
      lines.push('');
    }
  }

  if (plan.lessonFlow?.length) {
    lines.push('## 课时流程');
    lines.push('');
    lines.push(table(
      ['#', '环节', '分钟', '教师动作', '学生动作', '产出', '检查点', '目标'],
      plan.lessonFlow.map((beat, index) => [
        String(index + 1),
        PHASE_LABELS[beat.phase] || beat.phase,
        String(beat.minutes),
        beat.teacherMove,
        beat.studentMove,
        beat.artifact,
        beat.checkpoint,
        (beat.goalIds || []).join('、'),
      ]),
    ));
    lines.push('');
  }

  if (plan.warnings?.length) {
    lines.push('## 风险与待补');
    lines.push('');
    plan.warnings.forEach((warning) => lines.push(`- ${warning}`));
    lines.push('');
  }

  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}
