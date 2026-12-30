// Prompt contracts for topic-driven expeditions. These describe the runtime's
// capabilities. Only the gateway writes the mission, dialogue and questions.
import {families,pathById} from '../../../world-design-app/public/lesson-paths.js';
import {availableSites} from './expedition.mjs';
import {fieldInteraction,stationPlan} from './field-plan.mjs';
import {audience,modelIsPrimary} from './lesson-planning.mjs';
import {drawingBrief,drawingDecision} from './lesson-illustration.mjs';
import {representations} from './exploration.mjs';

export const worldOutline =
  '只依据学生提出的学习问题备课。保留学生的核心疑问，提纲要能直接回答它。每个知识点解决不同的子问题，逐步增加新的判断依据。自然现象讲观察、机制和边界，语言讲交际目的、具体表达与语境变化，史料讲出处、证据和推断边界，技能讲关键动作和可辨认的偏差。其他学科依其自身方法组织。探究一个变量时写清其他条件相同，不从多项同时变化推出单一原因。解释物理机制时用符合学段的语言说清什么物质、哪个量在哪里发生了什么变化，不能把减少说成消失。边界用能检验的条件变化，不凭空增加意外事件。不要拟造课堂、地点、人物或操作步骤。';

export const stationReview='逐题检查 candidates，point 后的数字对应 facts 中的 index。每题只考查它自己的知识点，允许考查反例、条件或应用边界，无需重复整课目标。学生作答时看到 prompt 和打乱后的 right、wrong，提交后才看到 why。先独立判断题干问的是预测结果，还是证据够不够。若要求唯一预测或归因，必须有充分条件。若题目问能否下结论，且 right 和 why 正确指出条件不足，这是有效的辨析题，不应要求改成单变量实验。核验 right 成立、wrong 不成立、why 有依据。只报告实际错误或两项都能成立的情况，不挑措辞。每个 reason 不超过60字，无误返回 {"issues":[]}。';

export const fieldRules={
  pairs:'把数量相等的两列线索一一配对，每条只能用一次。题干写清配对标准，每组只允许一种匹配，不另加答题或书写任务。让学生靠本课的关键条件区分，避免只看两边重复的物品名就能配对。',
  rounds:'每轮只能从两项中选一项，逐轮揭示条件。最后一轮要使用前面的信息。',
  order:'将给出的卡片排成唯一顺序。题干只给初始条件和排序要求，不按顺序列出卡片或中间环节。不要照抄导演的步骤，不让学生选择一整条链、写解释或做另一件事。',
  sort:'把卡片分入两个互斥类别。题干只要求分类。',
  binary:'在固定升序编号中逐轮选择搜索区间，程序计算每轮结果。',
  rhythm:'听一小节四拍鼓声，点选起音格并试听，不能录音或评分演奏。',
  simulation:'先预测，再改变一个量并比较三组模拟读数。只使用仪器提供的条件。',
};

// The surface form of an instruction is also the contract with the player.
// A location provides context and a mentor. It does not grant new equipment.
const actions={
  pairs:['配对两列文字卡',/配对|匹配|对应|连线|配成|配到|配给|找出.*搭档|pair|match/i],
  order:['给卡片排序',/排序|顺序|次序|排出|排成|排列|排好|先后|order|sequence/i],
  rounds:['逐轮选择回应',/选|判断|回应|回答|决定|核对|确认|接话|choose|respond|decide|pick|reply/i],
  sort:['卡片分类',/分[类组到成入进为]|归[入类到为进]|划分|classify|categorize|sort/i],
  binary:['查找编号',/查找|搜索|缩小|找到|定位|find|search/i],
  rhythm:['听鼓再排起音',/鼓|节拍|节奏|起音|beat|rhythm/i],
  simulation:['调模拟参数比较读数',/调|改变|预测|比较|对比|读数|模拟|观察|compare|predict/i],
};

export function contractError(plan,text) {
  if(typeof text!=='string') return '任务缺少现场指令';
  const [name,pattern]=actions[plan.mode];
  if(!pattern.test(text)) return '实际交互只能“'+name+'”。请明确要求该动作，不能让学生操作实体器材。';
  if(/实地测|亲手搭|现场搭|亲自去采|拍照上传|录一段|操作实物|按下开关|上传照片|录音提交|提交录音|(?:然后|并|再|请)(?:写下|写出|填写|输入|提交)(?:理由|答案|解释|结论|报告)/.test(text))
    return '只可操作已列明的界面，情境中的物件只能作为材料。';
  if(plan.mode!=='simulation' && /模拟实验支持|在模拟中|启动模拟|运行模拟|模拟器|调节参数|拖动滑块|读取仪表|(?:使用|操作|打开)(?:仪器|实验台)/.test(text))
    return '当前没有可操作的模拟器。请只描述题内的假设材料和实际任务。';
  return '';
}

const usable=(s,max=120)=>typeof s==='string' && s.trim().length>=3 && s.length<=max &&
  !/https?:|<\/?[a-z!][^>]*>|正确答案|点击按钮|打开课堂|上传文件|录音评分|提交视频|自动评分|现场实测|传送到/i.test(s);

// A generated sentence may describe an invented prop or an invented reading
// as if it came from the fixed world. Keep those claims out of every role's
// output. Hypothetical material inside a registered UI remains allowed.
export function unsupportedPlaceClaim(value) {
  if(value && typeof value==='object') return Object.values(value).some(unsupportedPlaceClaim);
  if(typeof value!=='string') return false;
  return /(?:这里|现场|本站|站里|场地|观测站|实验室|实验台|档案馆|展馆|剧场|工坊|跑道|公告板|沙盘|驿站|港口|仓库)(?:里|内|上|中)?[，,\s]*(?:已经|还|就|正|也|都|现|正好)?(?:有|提供|配备|摆着|放着|可用|留有|留下|记录着|显示|测得|测量到|读到|采集到)[^。！？\n]{0,45}(?:风扇|挡风盒|器材|设备|量筒|电表|摄像机|画板|乐器|样本|模型|仪器|装置|读数|数据|记录|测量结果)/.test(value)
    || /(?:本站|这里|现场|观测站|实验台|实验室)(?:里|内|上)?(?:刚刚|刚才|已经|实际)?(?:实测|测得|测出|采集到|测量到)[^。！？\n]{0,16}\d/.test(value);
}

export function modelRequired(stage,reason='') {
  const error=Object.assign(new Error('本机 AI 未完成「'+stage+'」'+(reason?'（'+reason+'）':'')+'。本次没有发布，请重试。'),
    {code:'model_stage_incomplete'});
  return error;
}

// The catalog ranks suggestions. Only an explicit user requirement restricts
// the subject or method. A model may choose a site outside the ranked list.
export function directorRequest({spec,initial,lab,facts,duration}) {
  const pinned=['topic','assessment','objective'].includes(initial.basis);
  const methods=new Map();
  const sites=availableSites();
  for(const family of families) for(const item of family.paths) {
    if(initial.basis==='teacher' && item.id!==initial.path.id) continue;
    if(pinned && item.kind!==initial.kind) continue;
    const path=pathById(item.id);
    const choice={...initial,path,kind:path.kind};
    const plan=stationPlan(choice,lab,spec.educationLevel,duration,spec.courseName);
    methods.set(path.id,{choice,plan});
  }
  // A name match alone cannot decide whether the apparatus fits the question.
  // Ask the director to check the actual controls against the requested task.
  const preferred=methods.get(initial.path.id)?.plan;
  const equipment=preferred && (initial.basis==='simulator' || preferred.mode==='rhythm') &&
    ['simulation','binary','rhythm'].includes(preferred.mode);
  const matching=equipment ? [...methods].filter(([,m])=>m.plan.mode===preferred.mode).map(([id])=>id) : [];
  const input={
    topic:spec.courseName,subject:spec.subject,level:audience[spec.educationLevel]||audience.general,duration,facts,representations,
    ...(initial.specialty && {discipline:initial.specialty.discipline,specialty:initial.specialty.title,
      specialtyChosen:initial.specialty.basis==='teacher'}),
    methods:Object.fromEntries([...methods].map(([id,{choice,plan}])=>[id,choice.path.name+' / '+actions[plan.mode][0]+
      (plan.mode==='pairs'?'（'+plan.count+' 对）':plan.mode==='rounds'?'（'+plan.count+' 轮）':plan.mode==='order'?'（'+plan.count+' 步）':'')])),
    sites:Object.fromEntries(sites.map(s=>[s.index,s.area.name+' / '+s.facility.shortName+' / '+s.npc.name])),
    ...(matching.length && {interactiveMethods:matching}),
    ...(lab && {instrument:{model:lab.model,title:lab.title,variable:lab.variable,observable:lab.observable,controls:lab.controls,
      values:lab.values,inputUnit:lab.inputUnit,boundary:lab.boundary}}),
  };
  const task='你为已建好的探索世界决定学生要解决的问题、亲自做的事、导师与地点。先看原题和事实，自动识别的专题仅供参考。method 必须照抄 methods 的一个键，site 只填 sites 中一个数字，focus 是 facts 中一个 index。优先选择对该问题有专长的导师和真正相关的地点。有适用教具优先选对应的现场操作。无需任何新建筑。'+
    '地点只提供会面的环境和导师，不能声称那里有任何额外器材或实测数据。现场唯一能做的动作在 methods 斜杠后，mission 必须明确使用该动作。情境可以是假设材料，不能要求现场动手做物理实验。'+
    '另外选 representation，按学生要改变什么、观察到什么决定，不按学科名或主任务形式决定。仅当目标本身是验证两个命题间的真值运算才选 logic，一般判断题和含有“如果”的题不因此适用。学生要改变数值并计算才用 quantity，追踪明确的因果、依赖或反馈用 network。换视角、换条件比较不同回应、解释、证据或决策用 cases。已有适配的专用模拟、查找或节奏填 native。'+
    'mission 必须写出所选 method 斜杠后的动作词，只描述这一个动作与目标。建模师另配对照练习，可以与主任务玩法不同。若验证命题运算或寻找条件命题反例，应优先使用 logic 的四种组合。不要列左右栏、编号、答案或编造物品。'+
    'goal 和 mission 只聚焦 topic 明确询问的关系或技能，保留其中的条件与目标量。禁止将 facts 中的拓展问题加入主目标。宽泛主题才选一个代表性技能。focus 选最能说明原题的知识点，misstep 对准它。hook 抛出悬念，rescue 只给观察方向，不给结论。review 让学生带着活动中的依据回答原题，再试着改变一个条件。reason 只说明导师专长与课题、练法的联系。每项限45字。'+
    (matching.length?'核对原题与专用交互。能用现有操作直接探究原题时，从 interactiveMethods 选一种。只有教具条件不符或学生明确要练另一项能力时才改选其他 method，并在 mismatch 中写出具体冲突。':'')+
    drawingDecision+' 只为 focus 对应的导师讲解规划插图。';
  const shape='{"method":"方法键","site":数字,"focus":数字,"title":"短标题","goal":"目标","hook":"开场问题","mission":"实际操作","review":"回访追问","misstep":"一个具体误解","rescue":"针对误解的一句提示","reason":"选址及玩法理由"'+
    ',"representation":"logic 或 quantity 或 network 或 cases 或 native","drawing":"画面描述或空字符串"'+
    (matching.length?',"mismatch":"适用时留空，否则说明与原题冲突的具体条件"':'')+'}';
  function read(raw) {
    read.problem='请检查 method、site、focus 和必填字段，方法与场地都必须来自候选列表。';
    const method=methods.get(raw?.method),site=sites.find(s=>s.index===raw?.site);
    if(!method || !site || !Number.isInteger(raw.focus) || !facts[raw.focus]) return null;
    const skipped=matching.length && !matching.includes(raw.method);
    if(skipped && (!usable(raw.mismatch) || raw.mismatch.trim().length<8)) {
      read.problem='原题能用专用交互验证时，请从 '+matching.join('、')+' 选一个。确有冲突才改选，并写清 mismatch。';
      return null;
    }
    const {choice,plan}=method;
    const issue=contractError(plan,raw.mission);
    if(issue || unsupportedPlaceClaim(raw)) {
      read.problem=issue?'保留已选的 method '+raw.method+' 和 site '+site.index+'，修正 mission。'+issue+activityContract(plan)
        :'不要声称此地提供物件。只从 NPC 的专长解释选址，举例用假设语气。';
      return null;
    }
    if(plan.mode==='pairs' && /(?:左|右)(?:列|栏|侧|边)[^。！？]{0,45}(?:右|左)(?:列|栏|侧|边)/.test(raw.mission)){
      read.problem='仅写一一配对的判断依据。不要预先列出左栏、右栏的内容，由现场设计师生成数量相等的两列。';
      return null;
    }
    const fields=['title','goal','hook','mission','review','misstep','rescue','reason'];
    if(fields.some(k=>!usable(raw[k],k==='title'?42:150))) return null;
    const value=Object.fromEntries(fields.map(k=>[k,raw[k].trim()]));
    const selection={...choice,basis:'director',reason:value.reason,
      supportingModel:Boolean(lab?.model) && !modelIsPrimary(choice.kind,lab.model)};
    const representation=typeof raw.representation==='string' && Object.hasOwn(representations,raw.representation)?raw.representation:'cases';
    const drawing=drawingBrief(raw.drawing);
    return {...value,representation,...(drawing && {drawing}),...(skipped && {mismatch:raw.mismatch.trim()}),selection,site:site.index,focus:raw.focus,strategy:choice.kind,
      scene:{entry:site.area.name,building:site.facility.shortName,station:plan.title}};
  }
  return {input,task,shape,read};
}

export const worldTeacher='你是现场导师。用口语从学生原问题讲到原因和适用边界。example 用一个短例子示范如何推理，分清假设与实际观测。summary 是学生带着发现回来后的两句话，第一句直接回答原题，第二句说出依据或边界，每句不超过45字。不要复述题干、预告卡片细节或宣称学生已给出某个答案。避免“例题”“结论一”等讲义标签。地图只提供地点、NPC和导航背景。不能编造道具、设备、数据或宣称实测。';
export const worldCheck='你和学生还在交谈。用一个具体的生活情境让他先猜一次，诊断 misstep。只问一件事。3个不同选项只有一个成立，answer 从0计数。反馈分别说明依据，不引用甲乙丙或选项编号。提示只指向观察方法。解释单一因素时保持其余条件一致。';
const guideRules='每个 question 以问号结尾，单独读就能知道情境和条件。预测增减时说明哪个量往哪个方向变，比较时说清保持什么不变。信息不足时请学生指出缺什么，不要逼他猜一个方向。尽量用40字以内的口语，必要条件不能省略，每句最多85字。clue 引导学生注意问题里已有的某条线索，不偷换条件，不提前说结论。不能要求看不存在的模型或测量没有提供的数值。不要编造地名、人名、操作、奖励。';
export const worldGuide='你是岛上的向导。第一项严格使用 start，其余从 options 中选两名不同伙伴，恰好三项。第一位导师从自己的专长出发，围绕学生原题和已确认的 mission 抛出一个具体的悬念。用生活中的困惑开场，别复述任务步骤、问学生如何证明他做了操作，或照搬诊断题 firstQuestion。第二位换一个情境追问如何应用。第三位请学生辨别一个常见误解、判断证据是否够用或找一个反例。可参考 misstep，别把错误观点当事实。每位导师都可能是学生第一个遇见的人，不假定他已完成别的任务。'+guideRules;

export const beforeObservation='学生还没操作教具。讲变量含义、控制条件、观察方法或如何发现比较不公平，给学生留下预测和验证的空间。即使材料中有数据，也不能直接说本次实验的变化趋势、给出具体读数、展示计算结果或替学生作预测。';

// Before a prediction, give the narrator the instrument and source terms,
// not a paragraph which may already contain the result to be discovered.
export function observationBrief(fact,instrument,ordinal) {
  const {variable,observable,controls}=instrument;
  const terms=[variable,observable,...String(controls||'').split(/[\s·,，、；;。]+/u)]
    .filter(t=>typeof t==='string' && t.length>=2 && t.length<=12 && /\p{L}/u.test(t))
    .filter(t=>fact.title.includes(t) || fact.detail.includes(t));
  const angles=['先讲清要观察的量指什么，怎样辨认一次有效观察','如何只改变研究的量，排除其他条件的干扰',
    '用一次容易弄错的比较，说明要查哪条观察依据','怎样记录或复查两组读数','如何分清模拟的假设和真实情境的差异'];
  const angle=angles[ordinal%angles.length];
  return terms.length ? {index:fact.index,terms:[...new Set(terms)],angle} : {...fact,angle};
}
export const observationCheck='学生要在稍后的实验中自己判断变化方向。现在只出一道关于如何公平比较、应该观察什么或怎样控制条件的三选一诊断题，不能把稍后的趋势预测改成选择题。三个选项只有一个成立，answer 从0计数，反馈逐项讲原因，hint 不直接给答案。'+beforeObservation;
export const observationOpening='首站只围绕 instrument 的真实变量提出猜想，保持原题的研究对象和条件。不能换成物理机制不同的类比，不能先说出结果再问为什么。把结论留给回访。';
export const transferRule='回访只问一个新问题，按学段用通顺短句，不堆叠疑问词。生成时没有学生的回答，不得声称学生说过什么、选择了什么或答错了。firstQuestion 和 example 各有独立情境，不能把其中的条件或答案当成现场任务的结果。若照读 summary 就能回答，换成让学生找证据、辨别一个反例或判断还缺什么条件。若改变条件后无法唯一预测，应追问怎样验证，不能为消除歧义而退回原题。';

export function readIssues(data,candidates) {
  if(!Array.isArray(data?.issues)) return null;
  const result=new Map();
  for(const item of data.issues) {
    if(typeof item?.id!=='string' || !Object.hasOwn(candidates,item.id) ||
       typeof item.reason!=='string' || !item.reason.trim() || result.has(item.id)) return null;
    result.set(item.id,item.reason.trim().slice(0,300));
  }
  return result;
}

// An opening may be heard before any other encounter. A question and its
// matching clue form one revision unit. Sites stay under server control.
function guideLines(guide) {
  const lines={review:{question:guide.review}};
  guide.encounters.forEach(({question,clue},i)=>{
    lines['visit'+i]={question,clue};
  });
  return lines;
}

export async function reviewGuide({role,guide,read,context}) {
  const checks=['review-guide','review-guide-recheck','review-guide-2-recheck'];
  let pending;
  for(const [pass,id] of checks.entries()) {
    const lines=guideLines(guide);
    const candidates=pending ? Object.fromEntries([...pending].map(key=>[key,lines[key]])) : lines;
    // Static dialogue is generated before the player has given an answer.
    // Send invented quotations through the same scoped rewrite as model findings.
    const inspect=data=>{
      const result=readIssues(data,candidates);
      if(!result) return null;
      for(const [key,line] of Object.entries(candidates)) {
        if([line.question,line.clue].some(s=>/^你(?:刚才|刚刚|已经|之前)?(?:说(?!说|一说|呢|怎么|[，,])|回答了|选了|猜的是|判断是)[^?？]{1,35}[，,。！!]/u.test(s))) {
          result.set(key,['没有学生作答记录，去掉预设回答，用假设或直接提问。',result.get(key)].filter(Boolean).join(' '));
        }
      }
      return result;
    };
    const issues=await role(id,'对话审校员',
      'visit 是首次见面的独立对话，学生还没有听到 summary，开场问到总结里的知识是合理的。检查是否要求在信息不足时二选一，如预测增减却未给输入变化方向。clue 可以指出观察角度，但不能与 question 矛盾或直接给出答案。允许反例、开放追问和教具之外的假设，允许不同站点改变不同变量。问还缺什么证据时允许缺条件，不要求补出答案。只报告 candidates 中确实影响学习的问题。同一组对话的所有错误合并一条，reason 限45字，无误返回空数组。'+
        (candidates.review?'仅 review 在听完总结后出现，因此只对 review 检查是否简单重复 summary 或 firstQuestion。'+transferRule:'')+
        (context.instrument?'只有首站 visit0 可操作 instrument。支线可以讨论假设，不得把其他地点描述成配备同一台实验仪器。':'')+
        (candidates.visit0 && context.instrument?'另查首站 visit0。'+observationOpening:''),
      '{"issues":[{"id":"照抄 candidates 的键名","reason":"具体缺陷和修订要求"}]}',
      inspect,{...context,candidates},2);
    if(!issues) throw modelRequired(pass?'对话复审':'对话审校');
    if(!issues.size) return guide;
    if(pass===checks.length-1) break;
    pending=new Set(issues.keys());
    const readChanges=data=>{
      readChanges.problem='只返回 defects 的每个键一次。visit 必须包含 question 和匹配的新 clue。review 只需 question。不能原样返回被退回的一组。';
      if(!Array.isArray(data?.changes) || data.changes.length!==pending.size) return null;
      const updates=new Map();
      for(const row of data.changes) {
        if(!pending.has(row?.id) || updates.has(row.id) || typeof row.question!=='string') return null;
        const question=row.question.trim();
        const clue=row.id==='review' ? undefined : typeof row.clue==='string' ? row.clue.trim() : '';
        if(question===lines[row.id].question && clue===lines[row.id].clue) return null;
        updates.set(row.id,{question,clue});
      }
      return read({encounters:guide.encounters.map((row,i)=>({...row,...updates.get('visit'+i)})),
        review:updates.get('review')?.question??guide.review});
    };
    // Keep the example and opening quiz available for the duplication check,
    // but do not feed either one's data into a new follow-up scenario.
    const {firstQuestion,example,...revisionContext}=context;
    guide=await role(pass?'expedition-revision-2':'expedition-revision','向导台词修订员',
      '只修订 defects 指出的对话，每个键恰好一次。visit 返回 question 和 clue 两句，注意按原因改对句子，检查这两句是否互相匹配。review 只返回 question。'+guideRules+
      '不要求学生操作其他设备。保留原任务和人物。'+
        (pass?'上一版仍有问题。请舍弃未通过的情境，从本课材料中重新选一个更简单的例子，不再添加假想数值或复杂的对比。先在心里试答，再核对问题和线索是否谈同一件事。':'')+
        (pending.has('review')?transferRule:'')+
        (pending.has('visit0') && context.instrument?observationOpening:''),
      '{"changes":[{"id":"照抄 defects 的键名","question":"完整问题","clue":"仅 visit 需要的提示"}]}',readChanges,
      {...revisionContext,lines:candidates,defects:Object.fromEntries(issues)},2);
    if(!guide) throw modelRequired('向导台词修订');
  }
  throw modelRequired('对话复审');
}

export function activityContract(plan) {
  if(!plan) return '';
  const limits=plan.mode==='simulation'?'只可使用给定的模拟教具。':'材料放在题目里，不声称可以操作模拟器或实测。';
  return fieldRules[plan.mode]+limits+'判断依据在题内给全。对学生只说情境和任务，禁止复述系统限制或功能说明。'+
    (plan.pathId?.startsWith('experiment-')?'对照时只改变作为研究对象的条件。':'');
}

// Solve the compiled activity with its real shuffle. The answering agent
// sees no key, author rationale, future hints or inferred correct positions.
export function fieldTrial(plan,challenge) {
  if(!['pairs','order','rounds','sort'].includes(plan.mode)) return null;
  const student={prompt:challenge.prompt};
  let expected, instruction;
  if(plan.mode==='sort') {
    student.categories=challenge.categories;
    student.cards=challenge.cards.map(c=>c.text);
    expected=challenge.cards.map(c=>c.category);
    instruction='按 cards 出现顺序，逐个填入对应的 categories 下标。';
  } else {
    const {params}=fieldInteraction(plan,challenge);
    if(plan.mode==='rounds') {
      student.turns=params.turns.map(({text,options})=>({text,options}));
      expected=params.turns.map(t=>t.answer);
      instruction='按轮次各填一个 options 下标。作答时不能借用后续轮次透露的信息。若两种回应都符合当时的目标，必须指出歧义。';
    } else {
      student.cards=params.cards.map(c=>c.label);
      const positions=params.cards.map(c=>params.categories.findIndex(k=>k.id===params.answer[c.id]));
      if(plan.mode==='pairs') {
        student.matches=params.categories.map((c,id)=>({id,label:c.label}));
        expected=positions;
        instruction='按 cards 出现顺序，每张卡从 matches 找出唯一匹配的 label，填入它标出的 id 数字。每个 id 只用一次，交叉检查其他配法。';
      } else {
        expected=params.categories.map((_,i)=>positions.indexOf(i));
        instruction='按正确先后顺序依次填入 cards 下标，第一项是最先发生的卡片。不允许把同时发生的事件强排先后。';
      }
    }
  }
  const task='独立试做，先只读学生看到的材料。所有下标从 0 开始。'+instruction+
    '共 '+expected.length+' 个整数。发现多解、条件缺失、无解、题干和材料不符或相反的事实时，issue 写清哪一项为什么有误，answers 可留空数组。能唯一解出时 issue 为空字符串。';
  function read(data) {
    read.problem='按上面的指定顺序返回恰好 '+expected.length+' 个从 0 开始的整数。确认题目有问题时必须写出具体 issue。';
    if(typeof data?.issue!=='string') return null;
    if(data.issue.trim()) return {issue:data.issue.trim().slice(0,180)};
    if(!Array.isArray(data.answers)) return null;
    const n=plan.mode==='rounds'||plan.mode==='sort'?2:expected.length;
    if(data.answers.length!==expected.length || data.answers.some(i=>!Number.isInteger(i) || i<0 || i>=n) ||
      (['pairs','order'].includes(plan.mode) && new Set(data.answers).size!==n)) return null;
    const wrong=expected.findIndex((v,i)=>v!==data.answers[i]);
    return {issue:wrong<0?'':'独立试做与答案在第 '+(wrong+1)+' 项不一致。请检查题干是否遗漏条件，重写有歧义的材料，确保唯一可解。'};
  }
  return {student,task,shape:'{"answers":[整数下标],"issue":""}',read};
}
