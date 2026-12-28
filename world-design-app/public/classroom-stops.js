// Read-only adapter. A route is a snapshot for the classroom, never an update
// to worldSpec, a quest, the teaching runtime or the player's save file.
import {mapProgress, missionHint} from './lesson-script.js';
import {activityKind} from './lesson-activities.js';

const fieldPrompts={
  experiment:'记下改变了什么、哪些条件保持不变，回来用两组结果验证。',
  reasoning:'找出能支持下一步的已知条件，并换一种表示核对。',
  debugging:'记录第一次偏离预期的地方，再用一个边界情况复查。',
  evidence:'从材料中找一处可以引用的细节，想一想它不能证明什么。',
  conversation:'记下对方给出的一个具体信息，在对话中复述并确认。',
  creation:'选一条适合作品的素材，比较修改前后读者先看到什么。',
  project:'找一个会影响方案的限制，想一想如何验证效果。',
  procedure:'找出下一步开始前必须核对的结果。',
  explanation:'找一个例子，试着向同学解释原因和适用条件。',
};
const nativeActions={classification:'案例分拣',choice:'情境判断',simulation:'模拟操作',sequence:'顺序操作'};
const array=v=>Array.isArray(v)?v:[];
const label=v=>typeof v==='string'?v.trim():'';
function practiceAt(s,station,activity) {
  const kind=activityKind(s);
  const capabilities=array(station?.extensions?.capabilities);
  const type=activity?.interaction?.type;
  const options={experiment:['experiment','data'],debugging:['craft','experiment'],evidence:['items','collect'],
    creation:['craft','items'],conversation:['dialogue'],project:['data','craft'],procedure:['craft']};
  const equipped=options[kind]?.some(k=>capabilities.includes(k));
  // Only suggest a classroom action. The native panel may implement a
  // different assessment at the very same facility.
  const lab=s.lab?.kind==='simulation' && (type==='simulation' || (equipped && ['experiment','debugging'].includes(kind)));
  return {preferred:type==='choice'?'point':lab?'lab':'game',
    practice:label(activity?.title) || nativeActions[type] || '',
    prompt:fieldPrompts[kind] || '选一个要点，说明它在实践中怎么用。'};
}

export function readStops(world) {
  const teaching=world?.extensions?.teaching, s=teaching?.studio;
  if(!s) return [];
  const route=array(s.itinerary), classes=array(teaching.lessons);
  const list=route.length?route:classes.map(l=>({lessonId:l.lessonId}));
  const result=[],seen=new Set();
  for(const row of list) {
    const id=label(row?.lessonId);
    if(!id || seen.has(id)) continue;
    const lesson=classes.find(l=>l.lessonId===id);
    if(classes.length && !lesson) continue;
    const binding=lesson?.stationBinding;
    const npc=array(world.npcs).find(n=>n.npcId && n.npcId===lesson?.npcId);
    const station=array(world.interactables).find(o=>o.interactableId && o.interactableId===binding?.interactableId);
    if(lesson?.npcId && Array.isArray(world.npcs) && !npc) continue;
    if(binding?.interactableId && Array.isArray(world.interactables) && !station) continue;
    const taskId=binding?.worldActivityId || row.activityId;
    const assigned=array(world.activities).find(a=>a.activityId && a.activityId===taskId);
    // A facility can also host a default orientation quest. Check the actual
    // course assignment, never compare only the default station.activityId.
    if(binding?.worldActivityId && Array.isArray(world.activities) && !assigned) continue;
    if(assigned?.interactableId && binding?.interactableId && assigned.interactableId!==binding.interactableId) continue;
    if(assigned?.facilityId && station?.facilityId && assigned.facilityId!==station.facilityId) continue;
    if(assigned?.enabled===false || station?.enabled===false || npc?.enabled===false) continue;
    const activity=array(lesson?.activities).find(a=>a.activityId===(binding?.lessonActivityId || row.activityId)) || assigned;
    const teacher=label(npc?.name) || label(row.teacher);
    const name=label(station?.name).split('（')[0].trim();
    const regionFor=id=>label(array(world.regions).find(r=>id && r.regionId===id)?.name);
    const region=regionFor(station?.location?.scene || assigned?.regionId);
    const location=region && name?region+' · '+name:
      name && !label(row.location).includes(name)?name:label(row.location) || name || label(binding?.stationName);
    const home=regionFor(npc?.location?.scene || npc?.sceneId);
    const origin=label(row.start);
    const start=home && (!origin || (origin.includes(' · ') && !origin.startsWith(home+' · ')))?home:origin;
    const title=label(lesson?.title) || label(row.title);
    if(!teacher || !location || !title) continue;
    const keys=array(assigned?.knowledgePointIds).length?assigned.knowledgePointIds:array(row.knowledgePointIds).length?row.knowledgePointIds:
      [...array(activity?.knowledgePointIds),activity?.knowledgePointId,lesson?.knowledgePoint?.id];
    const points=[...new Set(keys)].map(k=>array(s.facts).find(f=>f.id && f.id===k)).filter(Boolean);
    const tasks=points.flatMap(f=>{
      const q=s.stationChecks?.[f.id];
      return label(q?.prompt) && Array.isArray(q.options) && q.options.length>=2 && q.options.every(label) &&
        Number.isInteger(q.answer) && q.answer>=0 && q.answer<q.options.length ? [{point:f,q}]:[];
    });
    result.push({lessonId:id,teacher,location,start,title,points,tasks,...practiceAt(s,station,activity)});
    seen.add(id);
  }
  return result;
}

export function fieldGuide(s,worldId,saved,current) {
  const progress=mapProgress(s,saved?.worldId===worldId?saved:null);
  const matches=current?.worldId===worldId && s.itinerary.some(t=>t.lessonId===current.lessonId);
  const live=matches?current:progress.live;
  if(live?.lessonCompleted) progress.completed.add(live.lessonId);
  else if(matches) progress.completed.delete(live.lessonId);
  const active=s.itinerary.find(t=>t.lessonId===live?.lessonId);
  const next=active && !live.lessonCompleted?active:s.itinerary.find(t=>!progress.completed.has(t.lessonId));
  return {...progress,live,active,next,mission:missionHint(s,live,progress.completed)};
}

export function fieldStatus(stop,notes=[]) {
  const done=new Set(notes.filter(n=>n?.lessonId===stop.lessonId).map(n=>n.pointId));
  const remaining=stop.tasks.filter(t=>!done.has(t.point.id));
  const total=stop.tasks.length;
  return {total,count:total-remaining.length,current:remaining[0],finished:total>0 && !remaining.length};
}
