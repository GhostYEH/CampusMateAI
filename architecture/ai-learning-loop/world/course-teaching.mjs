import { assembleGeneratedLesson } from './generated-lesson.mjs';

function step(kind, title, fields = {}) {
  return { stepId: kind.replaceAll('_', '-'), kind, title, ...fields };
}

function checkActivity(id, topicId, prompt, options, success) {
  return {
    activityId: id,
    knowledgePointId: topicId,
    interaction: { type: 'choice', validator: 'choice', params: { options, success } },
    evidence: { evidenceId: `ev.${id}` },
  };
}

function comparisonProbe(topic, pool) {
  const quote = topic.sourceReferences?.map(ref => ref.quote).find(text => text && text !== topic.title);
  const alternatives = [...new Set(pool.filter(other => other.title !== topic.title).map(other => other.title))].slice(0, 2);
  if (!quote || alternatives.length < 2) return null;
  const options = [...alternatives, topic.title].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  return {
    prompt: `以下材料最直接对应哪个概念？\n${quote}`,
    options,
    answer: options.indexOf(topic.title),
    success: `这段材料在讲「${topic.title}」。`,
    failure: '对照讲解中的定义，找出材料所描述的对象、行为或条件。',
  };
}

function embedMaterialLessons(world, course) {
  const topics = course.topics.filter(topic => topic.sourceReferences?.some(ref => ref.quote && ref.quote !== topic.title));
  if (!topics.length) return [];
  const byId = new Map(topics.map(topic => [topic.knowledgePointId, topic]));

  for (const slot of world.extensions?.knowledgeSlots || []) {
    const mapping = world.learningMappings.find(entry => entry.slotId === slot.slotId);
    const topic = mapping?.knowledgePointIds.map(id => byId.get(id)).find(Boolean);
    const probe = topic && comparisonProbe(topic, topics);
    if (!probe) continue;
    slot.probe = probe;
    const station = world.interactables.find(object => object.interactableId === slot.consoleInteractableId);
    if (station) {
      station.name = `${topic.title}研习台`;
      station.extensions = { ...station.extensions, probe };
    }
  }

  return world.npcs.map((npc, index) => {
    const topic = topics[index % topics.length];
    const primary = topics.slice(index % topics.length, index % topics.length + 2);
    const pages = primary.flatMap(point => point.sourceReferences.slice(0, 2).map(ref => ref.quote))
      .filter(Boolean);
    const probe = comparisonProbe(topic, topics);
    const lessonId = `lesson.material.${npc.npcId}`;
    const checkId = `act.material.${npc.npcId}.check`;
    const steps = [
      step('introduction', '开场', { pages: [`今天讨论「${topic.title}」。`] }),
      step('concept', '概念', { pages }),
    ];
    const activities = [];
    if (probe) {
      steps.push(step('knowledge_check', '检查', { prompt: probe.prompt, activityId: checkId, hints: [probe.failure] }));
      activities.push(checkActivity(checkId, topic.knowledgePointId, probe.prompt, probe.options.map((title, i) => ({
        id: String(i), text: title, correct: i === probe.answer, diagnosis: probe.failure,
      })), probe.success));
    }
    steps.push(step('summary', '总结', { points: pages }));
    return {
      schemaVersion: 'teaching-lesson/1.0', lessonId, worldId: world.worldId, npcId: npc.npcId,
      title: topic.title, knowledgePoint: { id: topic.knowledgePointId, title: topic.title },
      steps, activities, provenance: { source: 'course-material', llmGenerated: course.parseMetadata?.llmUsed === true },
    };
  });
}

export function attachCourseTeaching(world, course, plan) {
  let lessons = embedMaterialLessons(world, course);
  if (plan) {
    lessons = assembleGeneratedLesson(world, course, plan, lessons);
  }
  world.extensions.teaching = { lessons, ...(plan?.studio ? { studio: plan.studio } : {}) };
  return {
    agents: plan?.agents || [],
    studio: plan?.studio ? {
      frames: plan.studio.frames.length, quizzes: plan.studio.quizzes.length,
      lab: plan.studio.lab?.title, cards: plan.studio.game?.cards.length || 0,
      field: plan.studio.plan?.fieldPlan?.title || null,
    } : null,
    lessonCount: lessons.length,
    source: plan?.source ?? 'existing',
    mainLesson: plan ? { title: lessons[0].title, practice: plan.practice.kind,
      model: plan.practice.model || plan.practice.interaction?.params?.model || null,
      validator: lessons[0].activities[0]?.interaction.validator } : null,
    experiments: lessons.flatMap(lesson => lesson.activities)
      .filter(activity => activity.interaction.validator.startsWith('experiment.')).map(activity => activity.title),
  };
}
