// The model may pick among real, open places. Geometry, identities, gates,
// assessment keys and evidence always come from the shell and runtime.
import {loadShellWorldSpec} from '../flow/shell-binder.mjs';
import {identifySpecialty} from '../../../world-design-app/public/learning-fields.js';

const byTopic=[
  [/二分查找|循环|算法|编程|程序|代码|python|binary search/i,[15,13,9,14]],
  [/电流|电阻|欧姆|摩擦|摆长|单摆|力学|物理/,[10,8,22,14]],
  [/化学|分子|原子|溶液|化合/,[11,8,16,12]],
  [/生态|食物链|生物|植物|叶脉|光合|种子|森林/,[12,18,17,16]],
  [/水循环|水资源|水文|河流|降雨|流域/,[16,21,18,17]],
  [/火山|岩石|板块|地质|矿物/,[32,31,22,21]],
  [/星空|天文|星系|月相|天体|太阳系/,[20,21,22,10]],
  [/气象|气候|天气|风速|地理|云的形成|云层|下雨|降水|变成雨|彩虹|结露|凝结/,[21,16,22,18]],
  [/函数|分数|数学|概率|几何|面积|矩阵|方程|平均数/,[22,10,9,32]],
  [/史料|历史|文明|考古|历史学|古代|朝代/,[25,23,24,9]],
  [/机械|齿轮|装配|工程/,[13,14,30,15]],
  [/预算|贸易|金融|经济|理财/,[27,29,4,25]],
  [/诗词|修辞|语文|阅读|诗歌|小说|鉴赏/,[24,25,9,23]],
];
const byTask={
  debugging:[15,13,14,9],creation:[30,24,25,3],evidence:[25,23,24,9],
  explanation:[9,24,22,18],project:[4,29,13,27],reasoning:[22,10,9,32],
  conversation:[3,27,24,28],procedure:[13,14,30,15],experiment:[8,10,12,16],
};
const bySubject={physics:10,chemistry:11,biology:12,geography:21,geology:32,astronomy:20,history:25,
  environment:16,language:24,literature:24,art:30,engineering:13,mathematics:22,'computer-science':15,finance:27};
const byPath={'conversation-directions':[28,3,24],'conversation-service':[27,3,24],
  'project-budget':[27,29,4],'creation-poster':[30,24,25],'evidence-reading':[24,25,9],
  'evidence-critique':[24,23,25],'evidence-sources':[25,23,24],'procedure-motion':[3,30,13]};
const verbs={debugging:'追踪第一次偏差',creation:'比较修改前后的效果',evidence:'找出支持推断的证据',
  explanation:'分清条件和结果',project:'权衡两种安排',reasoning:'核对推理依据',
  conversation:'判断哪句回应更合适',procedure:'检查操作顺序',experiment:'检验你的预测'};
const GUIDE='npc.anchor.central.guide';

// These are existing ObservationCards / FieldLab experiences, not generated
// tasks. They give a related observation without pre-answering the main check.
const observations=[
  [/摆长|单摆|钟摆|pendulum/i,10,'校准钟摆','想让它跟上节拍，你准备先改什么？','还记得你校准钟摆时，改变了什么吗？'],
  [/程序|代码|循环|算法|机器人|编程|python|二分查找/i,15,'试跑机器人','先预测程序把电池送到哪里，再跑一遍看看。','试跑时的每一步都要和预想对得上。你会从哪里开始检查？'],
  [/史料|互证|来源独立|历史证据/,25,'看看那封信','档案员手上有两份抄本。你觉得他为什么还在找原件？','想想那两份抄本，哪些线索比笔迹更可靠？'],
  [/画作|鉴赏|绘画|展签/,24,'读一读展签','同一幅画的两张展签写着不同年份。你想先核对什么？','还记得两张展签上的年份各指什么吗？'],
  [/水量|水资源|节水|水利|水流量/,16,'调度水量','试试调节水量，留意哪一处的变化会影响下游。','用刚才调水的经历想一想，哪些量之间有联系？'],
  [/降雨|下雨|变成雨|降水|风速|气象|天气|气候/,21,'观察风杯','气象站留下了三段风杯记录。只看它们，你能判断什么？','风杯记录能告诉我们风的变化。要了解天气，还缺哪些信息？'],
  [/植物|幼苗|光合|控制变量|对照实验/,8,'看看幼苗','实验室里有两盆幼苗。怎样让比较更公平？','想想两盆幼苗，哪些条件需要保持相同？'],
  [/齿轮|传动/,14,'看看齿轮','先看相邻的齿轮，再猜最远的那一个会往哪边转。','刚才的齿轮换了几次方向？'],
  [/生态|种群|食物链|生物多样性/,18,'湖边观鸟','观察记录里有飞入和飞出的水鸟。你还想知道什么？','湖边的观察记录足够回答你的问题吗？'],
  [/天文|星空|星系|天体/,20,'看看星图','要比较几张星空照片，先找一个共同的参照。','星图上的参照物为什么重要？'],
];
export function sideTripFor(world, course) {
  const row=observations.find(([pattern])=>pattern.test(course.courseName || ''));
  if(!row) return null;
  const [,index,label,question,recall]=row;
  const match=availableSites(world).find(site=>site.index===index);
  if(!match) return null;
  return {facilityId:match.facility.facilityId,index,label,question,recall,
    place:match.area.name+' · '+match.facility.shortName};
}

export function openingFor(site, studio, point, first) {
  if(site.lead?.question) return site.lead.question;
  const lab = studio.lab?.model;
  const question = {
    'pendulum-period':'如果把摆线加长一点，你猜它来回一次会更快，还是更慢？',
    'sliding-friction':'起步一样快，换一种接触面，滑块还会停在同一个地方吗？',
    'ohm-current':'电压保持不变，换一个阻值更大的电阻，电流表会怎样变化？',
    binary:'有一排从小到大的编号。你会先看哪一个，才能最快缩小范围？',
    rank:'两列数字看起来很像，它们能撑开一个平面吗？你会怎样判断？',
    mean:'只改一个人的记录，全组的平均数会跟着变化多少？',
  }[lab];
  if(first && question && !studio.plan?.selection?.supportingModel) return question;
  const topic=studio.plan?.selection?.specialty;
  if(first && topic && topic.path===studio.plan.path?.id) return topic.question;
  const focus = point.title.slice(0,40);
  if(!first) return `刚才有人问起「${focus}」。如果换一个例子，你会怎么解释？`;
  return `我在${site.facility.shortName}碰到了一个问题。说到「${focus}」，你会先看哪条线索？`;
}
export function availableSites(world=loadShellWorldSpec()) {
  const shell=world.extensions.shell;
  const anchors=shell.npcAnchors.filter(a=>a.anchorId!==GUIDE && world.npcs.some(n=>n.npcId===a.anchorId) &&
    shell.facilities.some(f=>f.facilityId===a.linkedFacilityId && f.unlock?.state==='unlocked'));
  const sites=[];
  for(const f of shell.facilities) {
    if(f.unlock?.state!=='unlocked' || !f.interaction?.interactableId ||
      !world.interactables.some(i=>i.interactableId===f.interaction.interactableId) ||
      !['panel','station','shop','inventory','abilities','quest-board','resource','fast-travel'].includes(f.interaction.type)) continue;
    const area=world.regions.find(r=>r.regionId===f.islandId);
    if(!area) continue;
    const peers=anchors.filter(a=>a.islandId===f.islandId).sort((a,b)=>{
      const distance=n=>n.linkedFacilityId===f.facilityId?-1:Math.hypot(n.position[0]-f.position[0],n.position[2]-f.position[2]);
      return distance(a)-distance(b);
    });
    if(!peers.length) continue;
    const anchor=peers.find(a=>a.linkedFacilityId===f.facilityId) ||
      peers.find(a=>a.linkedFacilityId.endsWith(({15:'engineering-workbench',22:'weather-station',25:'museum',8:'knowledge-library',3:'npc-hub',29:'engineering-workbench'})[f.index] || '.none')) || peers[0];
    const home=shell.facilities.find(item=>item.facilityId===anchor.linkedFacilityId);
    sites.push({index:f.index,anchor,facility:f,area,npc:world.npcs.find(n=>n.npcId===anchor.anchorId),
      meeting:area.name+' · '+(home?.shortName || f.shortName),
      station:world.interactables.find(i=>i.interactableId===f.interaction.interactableId),interactableId:f.interaction.interactableId});
  }
  return sites;
}
export function rankSites(spec,kind,path,model,world,specialty) {
  const t=(spec.courseName || '').replace(/(?:不要|无需|不必|不需要|禁止|不要求)[^，。；,]+/g,'');
  const profile=specialty || identifySpecialty(t,(spec.topics||[]).map(p=>p.title));
  const primary=byTopic.find(([re])=>re.test(t))?.[1] || [];
  const task=byPath[path?.id] || byTask[kind] || [];
  const fixed=kind==='experiment' && ['ohm-current','pendulum-period','sliding-friction','light-reflection','light-refraction'].includes(model)?[10]:[];
  const actionFirst=['creation','conversation','project','procedure'].includes(kind) || byPath[path?.id];
  // When the end product changes (e.g. a poster about a function), visit
  // the studio first and keep the subject specialists as potential partners.
  // One geologist covers two locations. Pick the appropriate facility before
  // collapsing repeated mentors or a mineral question always goes to the volcano.
  const related=profile?.id==='earth-geology' && /矿物|矿石|矿产/.test(t) ?
    [31,...profile.sites.filter(id=>id!==31)] : profile?.sites || [];
  const preferred=actionFirst && profile?.path?.split('-')[0]!==kind ?
    [task[0],...related,...primary,...task] : [...related,...primary,...task];
  const subject=bySubject[spec.subjectArea];
  const order=[...new Set([...fixed,...preferred,subject,35,9,24,30,18,22])];
  const all=availableSites(world);
  const ranked=order.map(n=>all.find(s=>s.index===n)).filter(Boolean);
  const rest=all.filter(s=>!ranked.includes(s));
  const ordered=[...ranked,...rest];
  // Give the small model distinct people to choose from even where one
  // engineer or curator looks after several nearby facilities.
  const offered=new Set();
  const distinct=[],shared=[];
  for(const s of ordered) {
    (offered.has(s.anchor.anchorId) ? shared : distinct).push(s);
    offered.add(s.anchor.anchorId);
  }
  return [...distinct,...shared];
}

function orderedStops(ranked,start) {
  if(start===undefined) return ranked;
  const first=ranked.find(s=>s.index===start);
  if(!first) throw Error('导师选择的地点当前未开放，无法使用这份路线。');
  const mentors=new Set([first.anchor.anchorId]);
  return [first,...ranked.filter(s=>{
    if(mentors.has(s.anchor.anchorId)) return false;
    mentors.add(s.anchor.anchorId);
    return true;
  })];
}

export function fieldBrief(spec,kind,path,model,specialty,start) {
  const ranked=orderedStops(rankSites(spec,kind,path,model,undefined,specialty),start);
  const options=ranked.slice(0,5).map(({index,area,facility,npc,meeting})=>({
    site:index,place:area.name+' · '+facility.shortName,meeting,mentor:npc.name,role:npc.title,skills:facility.capabilities,
  }));
  return {start:options[0]?.site,options,mission:path?.action || verbs[kind]};
}

export function readInvitations(data,brief) {
  const options=brief.options;
  const rows=[];
  for(const row of Array.isArray(data?.encounters)?data.encounters:[]) {
    const place=options.find(s=>s.site===row?.site);
    if(!place || rows.some(r=>r.site===place.site)) continue;
    const clean=x=>typeof x==='string'?x.replace(/\s+/g,' ').trim():'';
    const question=clean(row.question),clue=clean(row.clue);
    if([question,clue].some(s=>s.length<6 || s.length>85 || /[<>`]|https?:|正确答案|提交答案|点击|传送到|按[键下 ]?[A-Z]|打开课堂/.test(s))) continue;
    rows.push({site:place.site,question,clue});
  }
  return rows.length?rows:null;
}
export function routeFor(world,course,studio,count) {
  const plan=studio.plan || {};
  const ranked=orderedStops(rankSites(course,plan.kind,plan.path,studio.lab?.model,world,plan.selection?.specialty),plan.direction?.site);
  if(!ranked.length) throw Error('没有开放的导师实践点');
  const chosen=[],seen=new Set();
  const leads=readInvitations({encounters:studio.encounters},{options:ranked.slice(0,5).map(s=>({site:s.index}))}) || [];
  const add=site=>{
    if(!site || seen.has(site.anchor.anchorId) || chosen.length>=count) return;
    seen.add(site.anchor.anchorId);
    chosen.push({...site,lead:leads.find(x=>x.site===site.index),
      mission:plan.direction?.mission || plan.path?.action || verbs[plan.kind] || '验证判断'});
  };
  add(ranked[0]);
  if(plan.direction) {
    for(const lead of leads) add(ranked.find(s=>s.index===lead.site));
  }
  // Prefer a related second subject over an unrelated detour proposed by the model.
  const anchors=plan.selection?.specialty?.sites || [];
  for(const site of ranked.slice(1,5)) if(anchors.includes(site.index)) {add(site);break;}
  for(const lead of leads) add(ranked.slice(1,5).find(s=>s.index===lead.site));
  for(const site of ranked) add(site);
  // More learning slots than available mentors are routed by LessonLibrary
  // to the first unfinished lesson for that mentor.
  return Array.from({length:count},(_,i)=>chosen[i%chosen.length]);
}
