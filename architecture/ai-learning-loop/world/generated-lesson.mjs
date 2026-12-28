function stage(kind, title, fields) {
  return { stepId: kind.replaceAll('_', '-'), kind, title, ...fields };
}

function compileActivity(practice, title, topicId, activityId) {
  // Field activities are already compiled against a registered runtime
  // validator. Keep the params and evidence intact so the world shell can
  // open the same challenge the NPC described.
  if (practice?.interaction?.validator) {
    return {
      activityId, title: practice.title || title, knowledgePointId: topicId,
      interaction: practice.interaction,
      evidence: practice.evidence || { evidenceId: 'ev.generated.practice' },
    };
  }
  if (practice.kind === 'comparison') {
    const { kind: _kind, title: _title, ...params } = practice;
    return {
      activityId, title, knowledgePointId: topicId,
      interaction: { type: 'simulation', validator: 'experiment.comparison', params },
      evidence: { evidenceId: 'ev.generated.practice' },
    };
  }
  const categories = practice.categories.map((label, index) => ({ id: `category-${index + 1}`, label }));
  const cards = practice.cards.map((card, index) => ({ id: `card-${index + 1}`, label: card.text }));
  const answer = Object.fromEntries(cards.map((card, index) => [card.id, categories[practice.cards[index].category].id]));
  return {
    activityId, title, knowledgePointId: topicId,
    interaction: { type: 'classification', validator: 'sort', params: {
      prompt: practice.prompt, categories, cards, answer, feedback: practice.feedback,
      ...(practice.exploration && {exploration:practice.exploration}),
    } },
    evidence: { evidenceId: 'ev.generated.practice' },
  };
}

export function assembleGeneratedLesson(world, course, plan, optionalLessons) {
  const entrySpawn = world.spawnPoints['spawn.player.start'];
  const entry = world.regions.find(item => item.regionId === entrySpawn?.scene);
  const guide = world.npcs.find(npc => (npc.location?.scene || npc.sceneId) === entry?.regionId) || world.npcs[0];
  const slots = world.extensions?.knowledgeSlots || [];
  const slot = slots.find(item => item.consoleInteractableId && world.interactables.some(station => station.interactableId === item.consoleInteractableId && station.activityId));
  const station = world.interactables.find(item => item.interactableId === slot?.consoleInteractableId);
  const activity = world.activities.find(item => item.activityId === station?.activityId);
  const quest = world.quests.find(item => !item.prerequisites?.length);
  const topic = course.topics[0];
  const {practice} = plan;
  if (!entry || !guide || !topic || !station || !activity || !quest || !practice) {
    throw new Error('课程尚缺少可执行实践或可接入的场景站点');
  }
  const title = practice.title || plan.scene.station || '现场练习台';
  const lessonId = 'lesson.generated';
  const checkId = 'act.generated.check';
  const application = compileActivity(practice, title, topic.knowledgePointId, activity.activityId);
  const activities = [application];
  const steps = [
    stage('introduction', '提出问题', { pages: [plan.hook], objectives: [plan.goal] }),
    stage('concept', '理解原理', { pages: plan.explanation,
      keyTerms: (plan.studio?.facts || []).slice(0, 7).map(f => ({term:f.title, def:f.detail})) }),
    // The shipped formula panel has chemistry-specific copy. Render storyboards
    // as an illustrated concept with its own step ID on all existing clients.
    ...(plan.studio?.frames?.length ? [stage('concept', '观察变化', {
      stepId: 'observation',
      keyTerms: plan.studio.frames.map(f => ({term:f.label, def:f.change})),
      pages: plan.studio.frames.map(f => `${f.label} · ${f.change}\n${f.detail}`),
    })] : []),
    stage('worked_example', '看一个例子', { pages: [plan.example], takeaway: plan.summary[0] }),
  ];
  if (plan.check) {
    const { prompt, options, answer, feedback } = plan.check;
    activities.push({
      activityId: checkId, knowledgePointId: topic.knowledgePointId,
      interaction: { type: 'choice', validator: 'choice', params: {
        options: options.map((label, i) => ({
          id: String(i + 1), text: label, correct: i === answer, diagnosis: feedback[i], remedy: feedback[i],
        })),
        success: feedback[answer],
      } },
      evidence: { evidenceId: 'ev.generated.check' },
    });
    steps.push(stage('knowledge_check', '检查理解', { prompt, activityId: checkId,
      hints: [plan.check.hint, plan.studio?.remedy].filter(Boolean) }));
  }
  steps.push(
    stage('application', '在现场应用', { activityId: activity.activityId, guidance: `走到「${title}」，按 E 操作。` }),
    stage('summary', '解释结果', { points: plan.summary }),
  );

  station.name = title;
  delete station.extensions?.probe;
  Object.assign(slot, { label: title, regionId: entry.regionId, position: station.location.position, purpose: practice.prompt });
  delete slot.probe;
  Object.assign(activity, {
    title, type: application.interaction.type, regionId: entry.regionId,
    purpose: practice.prompt, interaction: application.interaction, required: true,
  });
  Object.assign(guide, { name: '课程导师', title: plan.title, dialogueTopics: [plan.goal] });
  Object.assign(quest, { giver: guide.npcId, regionId: entry.regionId, title: plan.title, activityIds: [activity.activityId], completion: '完成现场实践并提交学习记录。' });
  quest.rewards.unlockQuests = [];
  world.quests = [quest];
  for (const area of [...world.regions, ...world.interiors]) {
    if (Array.isArray(area.quests)) area.quests = area.quests.filter(id => id === quest.questId);
  }
  for (const npc of world.npcs) npc.questIds = npc === guide ? [quest.questId] : [];
  for (const item of world.activities) item.required = item === activity;
  for (const mapping of world.learningMappings) {
    const primary = mapping.slotId === slot.slotId;
    mapping.questIds = primary ? [quest.questId] : [];
    if (primary) {
      mapping.regionIds = [entry.regionId];
      mapping.objectiveSummary = plan.goal;
    }
  }

  const lesson = {
    schemaVersion: 'teaching-lesson/1.0', lessonId, worldId: world.worldId, npcId: guide.npcId,
    title: plan.title, questId: quest.questId, estimatedMinutes: plan.duration,
    knowledgePoint: { id: topic.knowledgePointId, title: topic.title },
    steps: steps.map(item => ({ ...item, speaker: guide.name })), activities,
    stationBinding: { interactableId: station.interactableId, stationName: title, lessonActivityId: activity.activityId, worldActivityId: activity.activityId },
    provenance: { source: plan.source, llmGenerated: plan.source === 'model' },
  };
  return [lesson, ...optionalLessons.filter(item => item.npcId !== guide.npcId)];
}
