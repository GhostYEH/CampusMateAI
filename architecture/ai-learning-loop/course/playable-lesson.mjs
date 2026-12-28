import { teach } from './teaching-team.mjs';
import { experimentFor } from './simulations.mjs';
import { courseScope,pointText } from './lesson-planning.mjs';

function text(value, max = 240) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function sourceFacts(topics) {
  return topics.map(topic => ({
    id: topic.knowledgePointId, title: topic.title,
    detail: text(pointText(topic),360),
  })).filter(topic => topic.detail);
}

function localPlan(spec, facts) {
  const first = facts[0];
  if (!first) return null;
  const examples = [...new Map(facts.map(f => [f.title, f])).values()].slice(0, 4);
  const alternatives = [...new Set(facts.map(item => item.title))].slice(0, 3);
  return {
    title: spec.courseName, goal: '能用材料中的事实解释概念，并完成现场应用。',
    hook: `这一课要解决的问题是「${spec.courseName}」。先看一个例子，再到学习台核对判断。`,
    explanation: examples.slice(0, 3).map(item => item.detail),
    example: examples[1]?.detail || first.detail,
    check: alternatives.length >= 2 ? {
      prompt: `阅读下面的材料，判断它主要说明哪个概念。\n${first.detail}`,
      options: alternatives, answer: 0, hint: '对照关键词和适用条件。',
      feedback: alternatives.map((title, index) => index === 0
        ? `正确，材料直接描述了「${title}」。`
        : `重点找出材料讲的对象和条件，再与「${title}」的定义比较。`),
    } : null,
    summary: examples.slice(0, 2).map(item => item.detail),
    scene: { entry: '课程前庭', building: '研习馆', station: '材料研习台' },
    practice: examples.length >= 2 ? {
      kind: 'classification', prompt: '阅读每张材料卡，将它归到对应的概念下。',
      categories: examples.map(item => item.title),
      cards: examples.map((item, index) => ({ text: item.detail, category: index })),
      feedback: '对照材料中的对象、条件和结果，再找对应概念。',
    } : null,
  };
}


export async function designPlayableLesson(spec, options={}) {
  const duration=options.duration || 20;
  const {core,extra}=courseScope(spec,duration);
  const facts = sourceFacts(core);
  const fallback = localPlan(spec, facts);
  if (!fallback) return null;
  const experiment = experimentFor(spec.courseName);
  if (experiment) {
    const parameters = experiment;
    fallback.summary = [experiment.explanation, fallback.summary[0]];
    fallback.check = {
      prompt: `为了单独检验「${parameters.variable}」对「${parameters.observable}」的影响，应该怎样安排三组测量？`,
      options: ['同时改变实验条件，多做几次取平均', `只改变${parameters.variable}，保持其他条件一致`, '每组选择不同的测量方法'],
      answer: 1, hint: '每次只改变一个条件。',
      feedback: ['重复测量不能排除其他变量的影响。', '只改变要研究的变量，才能比较它对观测结果的影响。', '测量方法也需保持一致，才能公平比较。'],
    };
  }
  const lesson = await teach({ spec, facts, fallback, experiment, ...options, duration });
  lesson.studio.plan.extra=sourceFacts(extra);
  return { ...lesson, version: 'playable-lesson/2.1', duration };
}
