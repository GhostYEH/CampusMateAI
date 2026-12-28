// The director selects a teaching approach, never arbitrary UI components.
// Each approach specifies what learners produce and how to check it.
import { knowledgeLimit } from '../../../world-design-app/lib/planning.js';
import { pathById, resolvePath, topicFamily, taskIn } from '../../../world-design-app/public/lesson-paths.js';
import {identifySpecialty} from '../../../world-design-app/public/learning-fields.js';
import { lessonSubject } from '../../../world-design-app/public/classroom-models.js';

export const approaches = {
  experiment: {
    label:'预测与验证',method:'deep-interactive',format:'experiment',primitive:'set-parameter',grammar:'laboratory',level:'analyze',
    work:'实验结论',lab:'变量对照',action:'先预测，再控制变量比较读数，用数据说明结论成立的条件。',
    demo:'标明操纵量、固定条件和读数，逐次比较变化趋势。',misstep:'同时改变两个条件就把差异归因于其中一个。',
    rescue:'固定其余条件，指出哪两次观察可以直接比较。',criteria:['写清操纵量和固定条件','用两组读数支持结论','说明结论的适用条件'],
  },
  reasoning: {
    label:'表示与推理',method:'understanding-by-design',format:'compare',primitive:'compare',grammar:'workshop',level:'apply',
    work:'推理过程',lab:'解法对照',action:'用图示或算式表示关系，写出每一步的理由，并换一种方式验算。',
    demo:'从具体数量或图形开始，每帧变换一种表示，最后验证结果。',misstep:'只记住操作步骤，没有检查单位和成立条件。',
    rescue:'给每一步标明保持不变的关系，再用简单数值验算。',criteria:['明确已知量和目标','关键步骤有推理依据','给出验算或反例'],
  },
  debugging: {
    label:'追踪与排错',method:'zone-of-proximal-development',format:'diagnose',primitive:'trace',grammar:'workshop',level:'analyze',
    work:'排错记录',lab:'边界测试',action:'记录输入与中间状态，定位第一次偏差，说明修正理由并用边界输入复查。',
    demo:'沿一次具体运行追踪输入、变量、输出，标出首次偏离预期的步骤。',misstep:'普通输入通过就断定所有输入都正确。',
    rescue:'挑选最小的边界输入，把每一步的预期值与实际值并排比较。',criteria:['说明输入和预期结果','定位偏差并解释修正','用边界用例复查'],
  },
  evidence: {
    label:'证据与论证',method:'deep-research',format:'investigate',primitive:'annotate',grammar:'archive',level:'evaluate',
    work:'证据短评',lab:'材料互证',action:'对照两条材料，区分事实和推断，写出有依据且有限定的判断。',
    demo:'从一处原文细节到第二处证据，展示判断如何随证据修正。',misstep:'把单一线索或转述当成独立、充分的证据。',
    rescue:'分别标出两条材料支持和不能支持的部分，再收窄结论。',criteria:['指明具体材料或细节','解释证据如何支持判断','说明局限或另一种可能'],
  },
  conversation: {
    label:'情境表达',method:'workshop-style',format:'dialogue',primitive:'compare',grammar:'theater',level:'apply',
    work:'情境对话',lab:'用语辨析',action:'根据角色和场合发起交流，回应对方，并确认双方的理解。',
    demo:'呈现同一对角色的连续对话，展示开场、回应以及如何确认或澄清。',misstep:'照搬例句，没有回应对方刚刚给出的信息。',
    rescue:'圈出对方的新信息，换一个合适的说法确认它。',criteria:['身份和语气符合场景','双方有具体问答','用追问或复述确认信息'],
  },
  creation: {
    label:'创作与修改',method:'workshop-style',format:'project',primitive:'assemble',grammar:'studio',level:'create',
    work:'创作草稿',lab:'版本评析',action:'针对明确的受众写出草稿或设计说明，对照要求修改一处并解释取舍。',
    demo:'保持主题和受众一致，展示初稿、一次针对性改动和改动后的效果。',misstep:'只描述个人偏好，没有检查作品能否传达预期信息。',
    rescue:'说明读者要先注意什么，比较两版处理对这一目标的影响。',criteria:['交代受众和目的','给出具体作品片段或设计安排','说明一处修改及理由'],
  },
  project: {
    label:'方案与权衡',method:'understanding-by-design',format:'project',primitive:'compare',grammar:'studio',level:'create',
    work:'方案提案',lab:'约束推演',action:'依据已有信息比较两种方案，说明限制、选择理由和如何验证效果。',
    demo:'从真实需求出发，比较备选方案，加入一项约束后重新做决定。',misstep:'只比较收益，忽略了限制条件或证据不足。',
    rescue:'列出最容易使方案失效的条件，说明如何验证。',criteria:['目标和约束具体','用依据比较备选方案','提出可以核对的验证办法'],
  },
  procedure: {
    label:'示范与操作',method:'vocational',format:'sequence',primitive:'trace',grammar:'training-ground',level:'apply',
    work:'操作说明',lab:'步骤核对',action:'写出操作顺序和每一步的检查点，说明出错后怎样调整。',
    demo:'逐步展示输入、操作和可观察结果，标出何时需要停下复查。',misstep:'只记动作顺序，没有观察是否达到下一步的条件。',
    rescue:'回到最后一个确定正确的结果，再逐步核对下一项条件。',criteria:['步骤与起始条件清晰','标出可观察的检查点','解释异常时的调整'],
  },
  explanation: {
    label:'解释与迁移',method:'feynman-learning',format:'teach-back',primitive:'compare',grammar:'workshop',level:'understand',
    work:'我的讲解',lab:'案例比较',action:'用自己的话解释核心关系，举一个例子和一个不适用的情形。',
    demo:'从具体例子提炼关键关系，再给出相似但不符合条件的反例。',misstep:'只重复术语，不能判断新例子是否符合条件。',
    rescue:'把术语换成日常说法，找出例子和反例间最重要的差异。',criteria:['用自己的话讲清关系','用具体例子说明','解释一个不适用的情形'],
  },
};

export const audience = {
  primary:'小学，使用直观材料和短句，一次只推进一个动作',
  junior:'初中，由生活情境过渡到学科术语，显式解释推理依据',
  senior:'高中，比较模型或方法，解释条件、反例及边界',
  vocational:'职业学习，突出工作条件、操作标准和结果复核',
  undergraduate:'大学，交代假设、推导与可验证的论证',
  graduate:'研究生，检验证据、方法局限及替代解释',
  general:'未指定学段，从已给材料出发，首次出现的术语先解释',
};


export function modelIsPrimary(kind,model) {
  return Boolean(model) && (model==='binary' ? kind==='debugging' : kind==='experiment');
}

function requirements(spec) {
  const explicit=spec.assessmentRequirements || spec.chapters?.flatMap(c=>c.assessmentRequirements || []) || [];
  return explicit.filter(x=>typeof x==='string' && x.trim()).slice(0,4).map(x=>x.slice(0,180));
}
function objectives(spec) {
  return (spec.learningObjectives || []).filter(o=>o.sourceReferences?.length && o.statement && !o.statement.includes('结合原文定位'))
    .slice(0,3).map(o=>o.statement.slice(0,120));
}

export function selectApproach(spec,model,proposal,proposedGoal='',lessonPath,specialtyId) {
  const t=spec.courseName || '';
  const specialty=identifySpecialty(t,(spec.topics || []).map(p=>p.title),specialtyId);
  const recommended=pathById(specialty?.path);
  const manual=pathById(lessonPath);
  if(lessonPath && !manual) throw new Error('无法识别课堂细分目标');
  const choices=[
    ['teacher',manual?.kind,'教师选择的「'+manual?.name+'」'],
    ['topic',taskIn(t),'课题要求'],
    ['assessment',taskIn(requirements(spec).join('。')),'讲义中的考核要求'],
    ['objective',taskIn(objectives(spec).join('。')),'讲义中的学习目标'],
  ];
  const explicit=choices.find(([,kind])=>kind);
  let [basis,kind,reason]=explicit || [];
  if(!explicit && model) {
    basis='simulator';
    kind=model==='binary'?'debugging':'experiment';
    reason='可执行的查找或变量实验';
  }
  // Keep a concrete deliverable and the teacher's choice ahead of subject hints.
  // A generic subject in a title must not override the actual topic in a handout.
  if(!kind && recommended && (specialty.basis==='teacher' || !topicFamily(t) ||
      (specialty.basis==='topic' && !/写作|海报|口语|项目式|推导|史料|赏析|鉴赏|问路|调试|实验设计/.test(t)))) {
    kind=recommended.kind;
    basis=specialty.basis==='teacher'?'specialty':'topic-hint';
    reason='「'+specialty.title+'」的核心练习';
  }
  if(!kind) {
    kind=topicFamily(t);
    if(kind) {basis='topic-hint';reason='课题中的活动线索';}
  }
  const validProposal=typeof proposal==='string' && Object.hasOwn(approaches,proposal) && proposal!=='experiment';
  const grounded=validProposal && (proposedGoal.includes(approaches[proposal].work) || taskIn(proposedGoal)===proposal);
  if(validProposal && (!kind || (basis==='topic-hint' && grounded && proposal!==kind))) {
    kind=proposal;
    basis='director';
    reason='课程导演根据讲义和学段给出的建议';
  }
  if(!kind) {
    kind=({history:'evidence',literature:'evidence',mathematics:'reasoning','computer-science':'debugging'})[spec.subjectArea] || 'explanation';
    basis='default';
    reason='学科和材料的默认练习方式';
  }
  const supportingModel=Boolean(model) && !modelIsPrimary(kind,model);
  const signals=[t,requirements(spec).join('。'),objectives(spec).join('。')];
  if(basis==='assessment') signals.unshift(signals[1]);
  if(basis==='objective') signals.unshift(signals[2]);
  if(basis==='director') signals.unshift(proposedGoal);
  // Subject defaults fill gaps. A specific request such as “验算” or
  // “做海报” must stay in the selected family even with an explicit subject.
  const fallback=recommended?.kind===kind && basis!=='director' ? recommended.id : undefined;
  const path=manual || (fallback && t===specialty.title ? recommended : resolvePath(kind,signals,undefined,fallback));
  return {kind,basis,path,...(specialty?{specialty}:{}),supportingModel,reason:`根据${reason}，最后提交${approaches[kind].work}。`+
    (supportingModel?'先做模拟，选一条观察记录作为依据。':'')};
}

export function recommendedApproach(spec,model) {
  return selectApproach(spec,model).kind;
}

export function approachFor(kind,title='') {
  const base=approaches[kind];
  // A close reading can rely on several clues in one passage. Do not
  // silently turn it into historical corroboration across multiple sources.
  if (kind==='evidence' && !/史料|互证|多篇|两[则篇段]|两份|对读/.test(title)
      && /阅读|细读|赏析|人物|一[篇段首则]|close reading/i.test(title)) {
    return {...base,lab:'细节辨析',action:'围绕同一段材料，引用具体细节，解释由细节得到的推断，说明另一种可能。',
      demo:'先展示原文细节，再示范如何联系上下文，修正最初的推断。',
      rescue:'分别指出原文写了什么、自己推断了什么，再找一处支持或限制这个推断的细节。'};
  }
  return base;
}

export function pointText(topic) {
  return (topic.sourceReferences || []).map(r=>String(r.quote || '').trim()).filter(t=>t && t!==topic.title).join(' ').slice(0,500);
}

// Respect the V2 point cap. Take a representative from each chapter before
// filling gaps, retain original order, and keep the rest as optional reading.
export function courseScope(spec,duration) {
  const limit=Math.min(knowledgeLimit(duration),duration<=60?7:duration<=90?8:duration<=120?9:10);
  const valid=spec.topics.filter(t=>pointText(t));
  const items=valid.length>=3 ? valid : spec.topics;
  if (items.length<=limit) return {core:items,extra:spec.topics.filter(t=>!items.includes(t))};
  const chapters=new Map();
  items.forEach((t,i)=>{if(!chapters.has(t.chapterId)) chapters.set(t.chapterId,i);});
  const starts=[...chapters.values()], selected=new Set();
  const count=Math.min(starts.length,limit);
  for (let i=0;i<count;i++) selected.add(starts[Math.round(i*(starts.length-1)/Math.max(1,count-1))]);
  while (selected.size<limit) {
    let best=-1, distance=-1;
    for (let i=0;i<items.length;i++) {
      const gap=Math.min(...[...selected].map(n=>Math.abs(n-i)));
      if (gap>distance) {best=i;distance=gap;}
    }
    selected.add(best);
  }
  const core=items.filter((_,i)=>selected.has(i));
  return {core,extra:spec.topics.filter(t=>!core.includes(t))};
}

export function localWork(spec,points,kind,lab) {
  const a=approachFor(kind,spec.courseName);
  const requirement=requirements(spec).find(t=>taskIn(t)===kind);
  const task=requirement || lessonSubject(spec.courseName,lab?.model,resolvePath(kind,[spec.courseName])) || points[0]?.title || '';
  const lead=`本课任务为「${task.slice(0,180)}」。`;
  const evidence=lab?.model && !modelIsPrimary(kind,lab.model)
    ? `参考「${lab.title}」中${lab.variable}分别取${lab.values.map(v=>v+(lab.inputUnit||'')).join('、')}时的课堂记录，举出其中一例。` : '';
  const focus=!evidence && points[0]?.title && !task.includes(points[0].title)?`用上「${points[0].title.slice(0,60)}」的知识。`:'';
  let action=a.action, criteria=[...a.criteria];
  if(evidence && kind==='creation') {
    action='写出创作说明。读者第一眼应该看到什么？你会如何呈现这条记录，让同学一看就懂？再修改一处，解释原因。';
    criteria=['写清目标读者和核心信息','将一项具体观察落实到作品的内容或布局','比较修改前后并说明理由'];
  } else if(evidence && kind==='project') {
    action='提出两个备选方案，说明各自受到哪些限制。课堂模拟数据只用作假设示例，请写清它能说明什么，还需要怎样验证方案。';
    criteria=['给出两个方案和约束','引用模拟记录并说明与实际场景的差异','说明怎样核对方案效果'];
  } else if(evidence && kind==='reasoning') {
    action='从例子中找出一个猜想，用一般的符号关系推导，说明为什么其他符合条件的数值也成立。';
  }
  return {source:'material',prompt:lead+focus+evidence+action,criteria,hint:a.rescue};
}

// The classroom and the plan must refer to the same apparatus. A model
// may create a hypothetical transfer question, never new equipment settings.
export function simulationWork(lab) {
  if (!lab?.model) return null;
  const values=lab.values.map(v=>v+(lab.inputUnit || '')).join('、');
  if (lab.model==='binary') return {source:'computed',
    prompt:`${lab.controls}。从本课查找目标（${values}）中挑两个，写下各轮的区间与中点。有人在中点值偏小时把左端点更新为中点本身，请举一个可能卡住的区间，说明怎样修正。`,
    hint:'把候选范围缩到只剩两个相邻整数，观察下一轮是否还会回到原来的范围。',
    criteria:['两次查找的区间与中点有记录','能指出某次更新为何没有缩小范围','给出修正并用原来的例子复查']};
  const target=lab.observable || ({slope:'函数值',quadratic:'函数值',rank:'矩阵的秩',mean:'平均数'})[lab.model] || '结果';
  return {source:'computed',
    prompt:`回看「${lab.title}」的记录。条件为${lab.controls}。把${lab.variable}分别设为${values}时，${target}有什么变化？选两组记录写出数据和比较过程，再说明改变哪个条件后需要重新判断。`,
    criteria:[`指出改变的是${lab.variable}，并说明固定条件`,`写出两组${lab.variable}与${target}的对应记录`,'用记录支持结论，指出结论的适用条件'],
    hint:`先把两次${lab.variable}的取值和对应的${target}并排列出来，再比较。`};
}

// A worked trace is computed from data, never by running generated code.
export function loopTrace(spec,facts) {
  if (!/python/i.test(spec.courseName) || !/循环|range/i.test(spec.courseName)
      || !/越界|漏掉|边界/.test(spec.courseName)
      || !facts.some(f=>/range\(/i.test(f.detail) && /列表|下标/.test(f.detail))) return null;
  const items=[3,7,2], total=items.reduce((s,n)=>s+n,0);
  return {
    example:`要给列表 a = [${items.join(', ')}] 求和。从 0 开始累加，range(len(a) - 1) 只给出下标 0、1，得到 ${items[0]+items[1]}，漏掉最后的 ${items[2]}。改成 range(len(a))，依次取下标 0、1、2，总和为 ${total}。结束值 3 不会取到。`,
    work:{source:'computed',prompt:'要按顺序打印 b = [4, 9] 的每个元素一次。程序写成 for i in range(len(b) + 1): print(b[i])。写出实际下标和第一次出错的位置，修正循环范围，再用空列表和单元素列表复查。',
      criteria:['按顺序列出了每轮下标和打印结果或报错原因','说明了修正后访问的首尾位置','写出了空列表和单元素列表的复查结果'],
      hint:'先写出列表长度，再分别列出合法下标与循环产生的下标。'},
  };
}

function allocate(rows,total) {
  const free=total-rows.length, sum=rows.reduce((n,r)=>n+r.weight,0);
  const raw=rows.map(r=>r.weight*free/sum);
  const minutes=raw.map(v=>1+Math.floor(v));
  let rest=total-minutes.reduce((n,v)=>n+v,0);
  for (const i of raw.map((_,i)=>i).sort((a,b)=>raw[b]%1-raw[a]%1)) {
    if (rest--<=0) break;
    minutes[i]++;
  }
  // Long workshops also obey the schema's 90-minute ceiling per beat.
  let overflow=0;
  for (let i=0;i<minutes.length;i++) if (minutes[i]>90) {
    overflow+=minutes[i]-90;
    minutes[i]=90;
  }
  while (overflow>0 && minutes.some(n=>n<90)) {
    const i=minutes.indexOf(Math.min(...minutes));
    minutes[i]++;
    overflow--;
  }
  return minutes;
}

// The field itinerary follows the conversation and its evidence. A player
// should never be assigned a second copy of the activity as written homework.
export function expeditionSequence({studio,focus,field,mission,review,mentor,location}) {
  const all=studio.facts.map(f=>f.id);
  const first=studio.encounters[0], quiz=studio.quizzes[0];
  const steps=[
    ['intro','launch','遇见'+mentor,first.question,'说出初步猜想，或先去寻找线索。',studio.goal,2],
    ['demo','model','听导师讲线索',studio.narration[focus.id].speech,'对照例子，找出影响判断的条件。',first.clue,4],
    ['quiz','feedback','说说你的判断',quiz.prompt,'选出自己的判断，听取导师的回应。',quiz.hint,3,[focus.id]],
    ['game','practice',field.title,'引导学生到'+location+'。',mission,studio.goal,7],
    ['work','transfer','带着发现回访',review,'结合刚才的选择或记录回答导师。',studio.goal,3],
    ['recap','consolidate','记下发现',studio.summary[0],'记下发现，自选下一位导师或结束探索。',studio.goal,1],
  ];
  const minutes=allocate(steps.map(row=>({weight:row[6]})),studio.duration);
  return steps.map(([tab,phase,title,teacher,action,checkpoint,,pointIds=all],i)=>
    ({tab,phase,title,teacher,action,checkpoint,pointIds,minutes:minutes[i],optional:false}));
}

export function buildSequence({kind,topic,duration,facts,goal,focus,misstep,work,available,model,activity}) {
  const a=approachFor(kind,topic), key=focus || facts[0] || {}, compact=duration<=20;
  const produce=['creation','project','conversation'].includes(kind);
  const supporting=model && !modelIsPrimary(kind,model);
  const ids=facts.map(f=>f.id);
  const steps={
    intro:['launch','问题导入', '提出本节问题，讲解关键概念。', '从例子里找出需要解释的现象。', '能说清本节要解决的问题',20,ids],
    demo:['model',kind==='conversation'?'示范对话':kind==='debugging'?'运行追踪':'示范推演',a.demo,'对照变化前后，解释变化的原因。','能说出改变的条件和结果',14,[key.id]],
    quiz:['feedback','诊断误区','围绕容易出错的地方提问。', '独立判断，答错时按提示订正。','能纠正这一误解：'+misstep,8,[key.id]],
    lab:['practice',a.lab,'展示可对照的条件，要求先预测后核对。',model?'逐组预测并对照测量或查找结果。':'比较具体材料，选择有依据的解释。','完成各组记录并能解释差别',kind==='experiment'?27:15,ids],
    game:['practice',activity?.title || '课堂挑战',activity?.teacher || a.demo,activity?.action || a.action,activity?.checkpoint || a.criteria[0],9,ids],
    review:['transfer','迁移判断','改变情境，检验能否独立判断。','在新情境中选择做法并核对理由。','能说明原有方法何时适用',duration>=45?15:9,ids],
    work:['transfer',a.work,'展示任务与自查要求。',work.prompt,work.criteria.join('、'),produce?31:17,ids],
    recap:['consolidate','课堂回顾','归纳要点，指出下一步练习。','对照目标复盘错误和适用条件。',goal,6,ids],
  };
  if (supporting) {
    steps.demo[1]=model==='binary'?'查找演示':'变量演示';
    steps.demo[2]='展示变化过程，指出哪一条记录可以用来支持最后的'+a.work+'。';
    steps.lab[1]=model==='binary'?'追踪记录':'实验取材';
    steps.lab[3]='先预测再观察，选一条能支持'+a.work+'的记录。';
  }
  // The activity that supplies evidence must precede the judgment using it.
  const middle={
    experiment:['quiz','demo','lab','game'],
    debugging:['quiz','demo','lab','game'],
    conversation:['demo','quiz','game','lab'],
    evidence:['lab','demo','quiz','game'],
    procedure:['demo','game','quiz','lab'],
    project:['demo','lab','quiz','game'],
    creation:['demo','lab','game','quiz'],
  };
  const order=['intro',...(middle[kind] || ['demo','quiz','lab','game']),'review','work','recap'];
  const rows=order.filter(tab=>available?.[tab]!==false).map(tab=>{
    const [phase,title,teacher,action,checkpoint,weight,pointIds]=steps[tab];
    // Short lessons still play their core activity. Keep numerical lab readings
    // for the final work and move a second, overlapping exercise to extra time.
    const optional=compact && tab===(model || available?.lab===false?'review':'lab');
    return {tab,phase,title,teacher,action,checkpoint,weight,pointIds,optional};
  });
  const minutes=allocate(rows.filter(r=>!r.optional),duration);
  return rows.map(({weight,...r})=>({...r,minutes:r.optional?0:minutes.shift()}));
}

export function planningBrief(spec,kind,duration) {
  const a=approachFor(kind,spec.courseName);
  return {approach:a.label,audience:audience[spec.educationLevel] || audience.general,
    focus:objectives(spec),requirements:requirements(spec),
    outcome:a.action,artifact:a.work,lookFor:a.criteria,
    scope:duration<=20?'短课，只攻克一个关键障碍。独立任务限3分钟，2到3句话或两轮对话。':duration<=45?'标准课，完成示范、独立练习和迁移。':'长课，分段练习，包含独立产出、反例和改进。'};
}
