import { loadShellWorldSpec, validateShellBinding } from '../flow/shell-binder.mjs';
import {routeFor, sideTripFor, openingFor} from '../course/expedition.mjs';
import { worldGeometryHash } from './geometry-key.mjs';
import { localCheck } from '../course/teaching-team.mjs';

// Project actual bridge/portal topology onto the generic validator's adjacency graph.
// The renderer still reads the untouched shell with its original anchor coordinates.
function connectIslands(world, shell) {
  const regions = new Map(world.regions.map(r => [r.regionId, r]));
  for (const r of regions.values()) {
    r.connections ??= [];
    r.buildings = [...new Set([...(r.buildings || []), ...world.buildings.filter(b => b.extensions?.islandId === r.regionId).map(b => b.buildingId)])];
    r.npcs = [...new Set([...(r.npcs || []), ...world.npcs.filter(n => n.sceneId === r.regionId).map(n => n.npcId)])];
  }
  for (const activity of world.activities) {
    const place = shell.facilities.find(f => f.facilityId === activity.facilityId);
    if (place) activity.regionId = place.islandId;
    // The orientation stops are optional sightseeing, outside the assessed lesson.
    if (activity.activityId.startsWith('act.shell.orient.')) activity.required = false;
  }
  // Newer scene exports include native bridge paths and links. Fill only gaps
  // in older exports, preserving surfaces, waypoints and optional connections.
  function connect(from, to, type, via) {
    const edges = regions.get(from).connections;
    if (!edges.some(e => e.to === to && e.via === via)) edges.push({ type, via, to });
  }
  for (const { bridgeId, islandA, islandB, points, width } of shell.bridges) {
    const pathId = 'path.' + bridgeId;
    if (!world.paths.some(p => p.pathId === pathId)) {
      world.paths.push({ pathId, kind: 'bridge', from: islandA, to: islandB, points, width });
    }
    connect(islandA,islandB,'bridge',pathId);
    connect(islandB,islandA,'bridge',pathId);
  }
  for (const { portalId, from, to } of world.portals) {
    connect(from.scene,to.scene,'portal',portalId);
  }
}

export function describeHewang() {
  const world = loadShellWorldSpec();
  const shell = world.extensions.shell;
  connectIslands(world, shell);
  return {
    shellId:'shell.hewang', label:'河湾学苑 · 群岛探索',
    description:'世界之门开课，按课题匹配岛屿和实践设施。', roadKit:'islands',
    sites:shell.facilities.length, links:shell.bridges.length + world.portals.length,
    geometryHash:worldGeometryHash(world), master:false,
  };
}

function fieldAction(interaction, mission) {
  if(interaction.params?.order) return '把现场线索按先后排好，留意每一步依赖什么。';
  if(interaction.params?.matching) return '选中一条线索，找出和它对应的另一张卡。每张只能用一次。';
  if(interaction.params?.turns && interaction.params.turns[0]?.options?.length===3) return '从中点开始，每次排除不可能的区间，找到那台机器人。';
  return ({
    sort:'把每条线索分到你认为合适的一栏，想想为什么。',
    choice:'选出你更赞同的说法，想想依据是什么。',
    sequence:'试着把次序排好，看看哪一步必须在前面。',
    'field.rounds':'每轮带上刚刚确认的线索，再作一次判断。',
    'field.rhythm':'听一遍示范，把鼓点排回格子，再试听自己的版本。',
    'experiment.comparison':'先猜一猜，再只改变'+interaction.params?.variable+'，比较三组读数。',
  })[interaction.validator] || `试着${mission}。`;
}

function sideLesson({ index, worldId, npc, points, allFacts, plan, slot }) {
  const focus = points[0] || allFacts[0];
  // Godot sorts the course menu by lessonId. Put the main lesson first.
  const lessonId = 'lesson.study.' + String(index).padStart(3,'0');
  const questId = 'quest.discovery.' + index;
  const activityId = 'act.discovery.' + index;
  const evidence = { evidenceId: 'ev.discovery.' + index };
  const knowledgePoint = { id: focus.id, title: focus.title };
  const quiz = plan.studio.stationChecks?.[focus.id] || (!plan.studio.plan.direction && localCheck(allFacts, allFacts.indexOf(focus)));
  if (!quiz) throw new Error('支线缺少足够的独立对照材料，请补充讲义');
  const rounds=points.map(p=>plan.studio.stationChecks?.[p.id]).filter(Boolean).slice(0,3);
  const interaction = rounds.length>1 ? { type:'challenge',validator:'field.rounds',params:{
    prompt:'沿着这几条线索依次核对，每次留意新出现的条件。',
    turns:rounds.map(q=>({text:q.prompt,options:q.options,answer:q.answer,why:q.feedback[q.answer]})),
  }} : { type: 'choice', validator: 'choice', params: {
    prompt: quiz.prompt, success: quiz.feedback[quiz.answer],
    options: quiz.options.map((text, i) => ({
      id:String(i+1), text, correct: i === quiz.answer, diagnosis:quiz.feedback[i], remedy:quiz.hint,
    })),
  } };
  const title = '另一条线索 · ' + focus.title;
  const pages = points.map(p => `${p.title}\n${p.detail}`);
  return {
    schemaVersion:'teaching-lesson/1.0', lessonId, worldId, npcId:npc.npcId, title, questId,
    knowledgePoint, estimatedMinutes:Math.max(3,Math.round(plan.duration/6)),
    steps: [
      {stepId:'concept',kind:'concept',title:'对照材料',pages, keyTerms:points.map(f=>({term:f.title,def:f.detail}))},
      {stepId:'application',kind:'application',title:'现场判断',activityId},
      {stepId:'summary',kind:'summary',title:'回看依据',points:[quiz.feedback[quiz.answer],focus.detail]},
    ].map(step=>({ ...step, speaker:npc.name })),
    activities: [{activityId, title, knowledgePointId:focus.id, knowledgePointIds:slot.knowledgePointIds,
      interaction,evidence,hints:[quiz.hint].filter(Boolean)}],
    stationBinding:{lessonActivityId:activityId, worldActivityId:activityId},
    provenance:{source:plan.source, llmGenerated:plan.source==='model'},
  };
}

export function bindHewang(base, course, plan, bindings) {
  const world = loadShellWorldSpec();
  const shell = world.extensions.shell;
  if (base.worldId === world.worldId) throw new Error('该标识属于河湾底图，请使用独立课程 ID');
  const guide = world.npcs.find(n => n.npcId === 'npc.anchor.central.guide');
  if (!guide) throw new Error('河湾课程缺少引导员');
  connectIslands(world, shell);

  const teaching = base.extensions.teaching;
  const main = teaching.lessons[0];
  const mainId = main.stationBinding.worldActivityId;
  const mainSlot = bindings.bindings.find(s => s.activityId === mainId);
  if (!mainSlot) throw new Error('找不到主线知识槽');
  const slots = [mainSlot, ...bindings.bindings.filter(s => s !== mainSlot && s.knowledgePointIds.length)];
  const destinations=routeFor(world,course,teaching.studio,slots.length);
  const sideTrip=sideTripFor(world,course);
  const lessons = [], sites = [], stationBindings = [], itinerary = [];
  const allFacts = teaching.studio.facts;
  const bySlot = new Map();
  const byAssessment = new Map();

  for (const [index, slot] of slots.entries()) {
    const destination = destinations[index];
    const {area, facility, station, interactableId} = destination;
    const npc = destination.npc;
    const regionId = area.regionId;
    const location = `${area.name} · ${facility.shortName || facility.name}`;
    const points = slot.knowledgePointIds.map(id => allFacts.find(f => f.id === id)).filter(Boolean);
    // Text-only headings may be bound by the generic template but supply no quote.
    if (!points.length) points.push(allFacts[index % allFacts.length]);
    const lesson = index === 0 ? main : sideLesson({index, worldId:base.worldId, npc, points, allFacts, plan, slot});
    const { lessonId, questId } = lesson;
    const practice = lesson.activities.find(a => a.activityId === lesson.stationBinding.lessonActivityId);
    lesson.knowledgePoint = { id:points[0].id, title:points[0].title };
    for (const a of lesson.activities) a.knowledgePointId = points[0].id;
    const { activityId, interaction, evidence:{ evidenceId } } = practice;
    const prompt = interaction.params.prompt;
    const start=destination.meeting;
    const directed=index===0 && plan.studio.plan.direction;
    if(directed && destination.mission!==prompt) throw new Error('首站任务与审校通过的活动说明不一致。');
    const action=directed ? prompt : fieldAction(interaction,destination.mission);
    const exploration=interaction.params.exploration;
    const warmup=exploration?'在「'+exploration.title+'」里先预测，对照两种情况。然后，':'';
    const guidance = `去${facility.shortName}看看。${warmup}${action} 回来跟我说说你的发现吧。`;
    lesson.npcId = npc.npcId;
    const challenge=index===0 ? plan.studio.plan.fieldPlan : null;
    const mission=index===0 ? destination.mission : '在'+facility.shortName+'核对「'+points[0].title+'」的线索。';
    const clue=destination.lead?.clue || (index===0 ? plan.studio.plan?.path?.action : points[0].title);
    practice.hints ??= [...new Set([clue,plan.studio.plan?.rescue].filter(Boolean))];
    lesson.encounter={mentorId:npc.npcId,facilityId:facility.facilityId,islandId:regionId,
      ...(index===0 && sideTrip ? {sideTrip} : {}),
      ...(directed && {review:directed.review}),
      location,start,mission,clue};
    const question=openingFor(destination,plan.studio,points[0],index===0);
    // A template may store the key concept in an optional slot. Include its
    // explanation on the main visit without moving its assessment or evidence.
    const key=directed && plan.studio.plan.focusId;
    const spoken=key ? allFacts.filter(f=>f.id===key || points.some(p=>p.id===f.id)) : points;
    const idea=spoken.map(p=>plan.studio.narration?.[p.id]?.speech || p.detail);
    const focus=spoken.map(p=>plan.studio.narration?.[p.id]?.focus || p.title);
    const stages=lesson.steps;
    lesson.steps=[
      {stepId:'meeting',kind:'introduction',title:'相遇',pages:[question]},
      {stepId:'clues',kind:'concept',title:'找线索',pages:idea,focus},
      ...(index===0 && plan.example ? [{stepId:'example',kind:'worked_example',title:'举个例子',pages:[plan.example],optional:true}] : []),
      ...stages.filter(s=>['knowledge_check','application','summary'].includes(s.kind)),
    ];
    lesson.steps.forEach(step => { step.speaker = npc.name; });
    if(index===0 && plan.studio.plan.direction) {
      const summaryStep=lesson.steps.find(s=>s.kind==='summary');
      if(summaryStep) summaryStep.points=[...summaryStep.points,plan.studio.plan.direction.review];
    }
    lesson.steps.find(step => step.kind === 'application').guidance = guidance;
    Object.assign(lesson.stationBinding, { interactableId, facilityId:facility.facilityId,stationName:facility.shortName || facility.name,
      promptReady:`E 试一试 · ${practice.title}`,promptDone:`带上发现，回去找${npc.name}` });
    const checked = validateShellBinding({lesson,binding:destination,shell});
    if (!checked.ok) throw new Error(checked.issues.join(' / '));
    const summary = `先在${start}与「${npc.name}」按 E 对话。${guidance}`;
    if (index === 0) {
      lesson.title = plan.title;
      lesson.subtitle = plan.goal;
      teaching.studio.route = summary;
      teaching.studio.hook = question;
      Object.assign(guide,{dialogueTopics:[plan.goal],barks:[`${npc.name}在${start}等你。${question}`]});
      sites.push({role:'entry',name:guide.name});
    }
    npc.questIds = [...new Set([...(npc.questIds || []),questId])];
    // FacilityInteractable resolves the active teaching station by interaction ID;
    // keep its existing sightseeing action intact.
    station.activityId ||= activityId;
    const quest = {
      questId, title:lesson.title, summary, type:index === 0 ? 'main' : 'side',
      giver:npc.npcId, regionId:npc.sceneId, prerequisites:[], objectiveIds:slot.objectiveIds,
      activityIds:[activityId], evidenceIds:[evidenceId], mapBadge:[npc.position[0],npc.position[2]],
      completion:'完成现场任务，再回访'+npc.name+'记下发现。',rewards:{unlockQuests:[],unlockRegions:[],items:[]},
    };
    if (index === 0) world.quests.unshift(quest);
    else world.quests.push(quest);
    world.activities.push({
      ...practice, type:interaction.type, regionId, npcId:npc.npcId, interactableId, facilityId:facility.facilityId,
      knowledgePointIds:slot.knowledgePointIds,objectiveIds:slot.objectiveIds,assessmentId:slot.assessmentId,
      purpose:prompt,required:index===0,
    });
    const target = { activityId,evidenceId,regionId,interactableId };
    Object.assign(slot,target);
    bySlot.set(slot.slotId,{...target,questId,npcId:npc.npcId,station,title:practice.title,prompt,interaction});
    lessons.push(lesson);
    sites.push({ role:index === 0 ? 'practice' : 'review', name:location });
    itinerary.push({lessonId,questId,title:lesson.title,teacher:npc.name,npcId:npc.npcId,facilityId:facility.facilityId,
      mission,question,start,location,activityId,evidenceId,
      challenge:challenge?.title || (interaction.validator==='field.rounds'?'多轮核对':'现场判断'),validator:interaction.validator,
      knowledgePointIds:points.map(p => p.id)});
    stationBindings.push({facilityId:facility.facilityId,interactableId,lessonActivityId:activityId,contentSlot:facility.contentSlot});
  }
  const mappings = base.learningMappings.filter(m=>bySlot.has(m.slotId));
  for (const m of mappings) {
    const t = bySlot.get(m.slotId);
    // A shared station can assess more than one learning objective. Each
    // mapping has its own assessmentId even when the slot stores only the first.
    byAssessment.set(m.assessmentId, t);
    Object.assign(m, {regionIds:[t.regionId],npcIds:[t.npcId],interactableIds:[t.interactableId],questIds:[t.questId],
      activityIds:[t.activityId],evidenceId:t.evidenceId,evidenceDescription:t.prompt});
  }
  const assessments = base.assessmentPlan.filter(a => byAssessment.has(a.assessmentId));
  for (const a of assessments) {
    const t = byAssessment.get(a.assessmentId);
    Object.assign(a,{evidenceId:t.evidenceId,validator:t.interaction.validator,passCriteria:[t.prompt]});
  }
  for (const kp of base.knowledgePointCoverage) {
    const t = byAssessment.get(kp.assessmentId);
    if (t) Object.assign(kp,{activityIds:[t.activityId],regionIds:[t.regionId]});
  }
  for (const e of bindings.coverageReport.entries) {
    const t = bySlot.get(e.slotId);
    if (t) Object.assign(e,{activityId:t.activityId,evidenceId:t.evidenceId,regionId:t.regionId,interactableId:t.interactableId});
  }
  const knowledgeSlots = base.extensions.knowledgeSlots.filter(s=>bySlot.has(s.slotId));
  for (const s of knowledgeSlots) {
    const t = bySlot.get(s.slotId);
    delete s.probe;
    Object.assign(s,{regionId:t.regionId,position:t.station.location.position,consoleInteractableId:t.interactableId,
      label:t.title,purpose:t.prompt,status:'bound'});
  }
  Object.assign(bindings,{bindings:slots,mappings,assessments});
  Object.assign(teaching,{lessons});
  teaching.studio.itinerary = itinerary;
  Object.assign(world,{
    worldId:base.worldId,courseId:base.courseId,chapterId:base.chapterId,title:`${course.courseName} · 河湾学苑`,
    revision:0,chapters:course.chapters,mainStory:teaching.studio.hook,learningMotivation:plan.goal,
    learningMappings:mappings,knowledgePointCoverage:base.knowledgePointCoverage,
    assessmentPlan:assessments,coverageReport:bindings.coverageReport,
  });
  Object.assign(world.extensions,{teaching,knowledgeSlots,courseBinding:{
    contract:'shell-course-binding/1.0',shellId:shell.shellId,lessonId:main.lessonId,
    npcBindings:lessons.map(l=>({anchorId:l.npcId,lessonId:l.lessonId})),stationBindings,
  }});
  return { world, mapDesign:{
    source:'world-shell',fixed:true,shellId:'shell.hewang',shellHash:worldGeometryHash(world),
    roadKit:'islands',paths:world.paths.length,roadTiles:0,route:teaching.studio.route,sites,itinerary,
  }};
}
