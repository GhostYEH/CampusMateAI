import {modelQuiz,searchSteps,ranges} from '../../../world-design-app/public/classroom-models.js';
import {identifySpecialty} from '../../../world-design-app/public/learning-fields.js';
import {fieldBrief} from './expedition.mjs';
import {audience, selectApproach} from './lesson-planning.mjs';
import {experimentFor,labFor} from './simulations.mjs';
import {detectEducationLevel} from './parse-deterministic.mjs';

// This plan is made before the writing agents run. Only registered activities
// can be proposed. A model can supply examples, never a model id or a formula.
const reasoningLabs={slope:'函数值',quadratic:'函数值',mean:'平均数',rank:'矩阵的秩'};
const instruments={
  'mechanics-lever':{model:'lever',title:'杠杆平衡台',variable:'右臂长度',inputUnit:'cm',values:[5,10,20],
    observable:'平衡所需的右侧力',resultUnit:'N',controls:'水平轻杆，左侧 2 N 距支点 10 cm，两力均竖直向下'},
  'sky-sun':{model:'sun-angle',title:'日影观测盘',variable:'太阳高度角',inputUnit:'°',values:[30,45,60],
    observable:'杆影长度',resultUnit:'m',controls:'水平地面上有一根 1 m 竖杆，模拟三种太阳高度角，和当前游戏时间无关'},
};
// The interface and direction are fixed. An unsupported apparatus is better
// handled as a reasoning task than silently replaced with a different one.
function opticsLab(topic) {
  const text=String(topic).normalize('NFKC').replace(/\s+/g,'');
  if(/透镜|棱镜|成像|焦距|小孔|曲面|凹面|凸面|漫反射|全反射|多次反射|潜望镜|散射|色散|衍射|干涉|直线传播|光纤|镜面?旋转|转动.{0,3}镜|(?:不要|不需要|无需|不做).*(?:实验|模拟|反射|折射)|lens|prism|diffuse|totalinternal/i.test(text)) return null;
  const refracts=/折射|光.{0,6}从空气.{0,6}入水|refraction/i.test(text);
  const reflects=/反射|平面镜|reflection/i.test(text);
  if(/垂直入射|正入射|掠入射|转动平面镜|旋转.{0,4}镜|镜面?.{0,2}转动|两面镜|双镜|两块.{0,3}镜/.test(text)) return null;
  if(refracts && (reflects || /玻璃|冰|油|水晶|酒精|钻石|水.{0,7}(?:入|向|到|至)空气|水下|折射率[为是=]?\d|glass|watertoair/i.test(text))) return null;
  if(reflects && /水面|水中|水下|玻璃|金属表面|反射率/.test(text)) return null;
  if(!refracts && !reflects && !/^(?:小学|初中|高中)?(?:物理)?(?:光学)?[，,、]?(?:光线(?:与|和|、)?)?光路(?:图)?(?:怎么画|如何画)?[？?。]?$|^raydiagram$/i.test(text)) return null;
  const model=refracts?'light-refraction':'light-reflection';
  const [min,max]=ranges[model];
  const specified=[...text.matchAll(/(-?\d+(?:\.\d+)?|[零一二两三四五六七八九十百点]+)(?:°|度)/g)].map(m=>Number(m[1]));
  if(specified.length && /与镜面|和镜面|镜面夹角|增大了|减少了|减小了|转过|增加了|转了/.test(text)) return null;
  if(specified.length>3 || specified.some(v=>!Number.isInteger(v) || v<min || v>max)) return null;
  const values=[...new Set([...specified,20,40,60])].slice(0,3).sort((a,b)=>a-b);
  return {kind:'simulation',model,values,variable:'入射角',inputUnit:'°',resultUnit:'°',
    title:refracts?'光路台 · 空气射入水':'光路台 · 平面镜反射',
    observable:refracts?'折射角':'反射角',
    controls:(refracts?'空气射入水 · 水平水面 · 折射率分别取 1 和 4/3':'固定平面镜 · 空气中斜入射')+' · 入射点不动 · 两角均从法线量起',
    boundary:refracts?'仅追踪从空气斜射入水的透射光线，不展示同时发生的反射。不可把靠近法线与折射角随入射角的变化混为一谈。':
      '以单块静止平面镜的一次反射探究光路，区分光线与法线的夹角和光线与镜面的夹角。不转动镜面，不演示成像。镜面和入射点固定仅为实验控制条件，不是反射定律的前提。镜面即使转动，两角仍须相对当时的法线测量，定律仍成立。'};
}
// These are fixed scenarios. Do not silently change a requested apparatus,
// pole height or arm length to fit one of them.
export function fieldLab(title, specialtyId) {
  const id=identifySpecialty(title,[],specialtyId)?.id;
  if(id==='physics-optics') return opticsLab(title);
  if(!instruments[id] || /(?:不要|不需要|无需).*(?:杠杆|影长|日晷)/i.test(title)) return null;
  const text=String(title||'').normalize('NFKC').replace(/\s+/g,'');
  if(id==='sky-sun') {
    if(!/太阳高度|日晷|影长|日影|影子长短|杆影/.test(text) || /斜坡上|倾斜地面|斜杆|杆倾斜/.test(text)) return null;
    const lengths=text.matchAll(/(\d+(?:\.\d+)?|[零一二两三四五六七八九十百千点半]+)(毫米|厘米|公分|分米|米|mm\b|cm\b|dm\b|m\b)/gi);
    const oneMetre={毫米:1000,mm:1000,厘米:100,公分:100,cm:100,分米:10,dm:10,米:1,m:1};
    for(const [,n,unit] of lengths) {
      const value=({一:1,十:10,一百:100,一千:1000})[n] ?? Number(n);
      if(value!==oneMetre[unit.toLowerCase()]) return null;
    }
    for(const [,angle] of text.matchAll(/(\d+(?:\.\d+)?|[零一二两三四五六七八九十百点]+)(?:°|度)/g)) {
      const degrees=({三十:30,四十五:45,六十:60})[angle] ?? Number(angle);
      if(!instruments[id].values.includes(degrees)) return null;
    }
  } else if(/\d(?:厘米|米|牛|cm|m\b|N\b)/i.test(text)) return null;
  return {...instruments[id],kind:'simulation'};
}
const modes={
  experiment:['变量对照','围绕同一问题给出多轮预测与读数判断，每轮只改变一个条件，最后说明结论的适用范围。'],
  conversation:['接话与确认','你扮演对话另一方。各轮在同一场景，上一轮已确认的信息必须影响下一轮。每轮给一句台词和两种回应，台词或题干说明本轮唯一要确认的信息。错误项须漏掉该信息或与已知条件矛盾，不能把另一种同样可用的澄清问法判错。下一轮不能作为本轮的解题依据。外语课给自然的目标语台词。'],
  creation:['作品改稿','给一个有具体读者和目的的小作品。让学生先选修改稿，再在新限制下改一处，使用可核查的要求，避免只比审美偏好。'],
  project:['条件变化再决策','给出可核算的预算或时间限制和两个可行性不同的选项。下一轮改变一个条件，使原方案需要调整。'],
  evidence:['证据追问','给短材料，先判断哪条证据切题，再揭示一个出处或上下文，追问原推断还能保留多少。史料不得伪造引文。'],
  reasoning:['推理接力','围绕同一道题逐步推理，下一轮引用前一轮推得的条件，最后验算或检查反例。'],
};
const ordered={
  debugging:['复原运行轨迹','按一个具体输入的真实执行先后还原状态，每步含不同的变量值。'],
  procedure:['还原操作顺序','给每个动作一个可观察的完成标志，后一步必须依赖前一步。'],
  explanation:['还原因果链','让后一变化直接依赖前一条件，给出一个起点和明确的终点。'],
};
const matching={
  evidence:['证据与结论连线','从材料中提取不同的证据，每一条只能直接支持一个结论。没有原始史料时注明假设，不编造引文。'],
  'creation-revision':['改稿工作台','左边写作品片段和具体问题，右边给出能真正修复该问题的修改稿。保留受众与原意。'],
  'creation-poster':['海报排版台','给出假设海报的受众与目标。左边是待放入的信息，右边是符合阅读顺序与层次要求的位置和样式。'],
  'reasoning-representation':['寻找等值表示','将条件、图形的文字描述或式子，与对应的另一种表示配对。条件要完备，不能靠同义词猜测。'],
  'reasoning-modeling':['条件与关系式','每条情境有明确的已知数和未知量，右边给出有意义的数量关系式。逐项核对单位。'],
  'experiment-conditions':['找出合适的对照','左边是一组模拟实验记录，右边是只改变指定变量的另一组记录。不同组应有不同的控制条件。'],
  'project-tradeoff':['约束与方案','给出几种不同的委托，各有一项硬性限制。每份委托只能匹配一份满足条件的具体方案。'],
};
const fieldActions={
  'number-clock':['读公告里的时刻，把时针和分针的位置配到对应的时间。','为什么过了半点，短针就不再对准原来的数字？'],
  'number-count':['按组清点，把每一组和剩下的数量分开记，再合起来核对。','两次数量不同时，你会怎样找出漏数或重复的部分？'],
  'number-arithmetic':['算一笔店里的账，再用另一种算法核对结果。','你检查的是总价、差额还是每份的数量？'],
  'number-units':['把仓库里写法不同的数量换成同一种单位，再核对清单。','数量没变，为什么换个单位数字就变了？'],
  'number-graph':['核对图像的特征，找出相应的函数表示或条件。','你用哪一个特征排除了另一幅图？'],
  'digital-bits':['看清每一位代表的量，把编码和对应的数值配起来。','同样写成 10，为什么要先说明进制？'],
  'mechanics-fall':['找出能公平比较下落过程的两组记录，注意起始条件。','如果把物体向下抛，两次记录还能直接比较吗？'],
  'sky-day':['从地球自转开始，排出一个地点从白天进入夜晚的过程。','同一时刻，地球另一侧为什么会有不同的景象？'],
  'language-pinyin':['看清音节和声调，把词语按指定的读音特征分组。','你是根据声母、韵母还是声调分开的？'],
  'language-hanzi':['把展签中缺失的字补回原句，结合偏旁和句意核对。','哪处上下文帮你排除了另一个字？'],
};
export function stationPlan(selection,lab,level,duration=20,topic='') {
  const {kind,path,specialty}=selection;
  const count=level==='primary'||duration<=15 ? 2 : duration>=45 ? 4 : 3;
  const [focus,review]=specialty?.path===path.id && fieldActions[specialty.id] || [path.action,path.check];
  const common={count,pathId:path.id,focus,review};
  if(specialty?.id==='music-rhythm' && path.id==='procedure-motion' && !/拍号|复拍|混合拍|[235679]\s*\/|三拍|二拍|六拍|八拍/.test(topic)) {
    const beats=level==='primary' || duration<=15 ? [1,0,1,1] :
      duration>=45 || /切分/.test(topic) ? [1,0,0,1,0,1,1,0] : [1,0,1,1,0,0,1,0];
    const subdivisions=beats.length/4;
    return {...common,mode:'rhythm',title:'剧场节奏回声',
      focus:'听完四拍鼓声，把起音放回格子，再试听自己的版本。',review:'哪一拍最容易漏掉？停顿时你怎样保持速度？',params:{
      beats,subdivisions,prompt:'听一小节四拍的鼓点，看光点走过每一格。'+
        (subdivisions===1?'一格一拍。':'每拍分两格。')+'点亮有鼓声的格子，试听并比对自己的节奏。',
    }};
  }
  if (kind==='experiment') {
    const registered=lab?.kind==='simulation' && lab.model!=='binary' && Object.hasOwn(ranges,lab.model);
    const equipment=registered && lab;
    if(equipment) {
      const {model,title,controls,variable,observable=reasoningLabs[model],values,inputUnit='',resultUnit=''}=equipment;
      const prompt=model==='rank'?'观察两列向量，比较三次矩阵的秩，注意中间的读数。':
        '先预测，再改变'+variable+'，比较'+observable+'。';
      return {...common,mode:'simulation',title,focus:prompt,
        review:'你改了'+variable+'，哪两组读数能说明'+observable+'怎样变化？',
        params:{model,controls,variable,observable,values,inputUnit,resultUnit,prompt:equipment.prompt||prompt}};
    }
  }
  if(kind==='debugging' && lab?.model==='binary' && ['debugging-boundary','debugging-search','debugging-trace'].includes(path.id))
    return {...common,mode:'binary',title:'机器人编号查找',focus:'逐轮比较中点编号，排除不可能的区间。',review:'你凭什么断定目标不在刚刚排除的那一半？'};
  const pair=matching[path.id] || matching[kind];
  if(pair) return {...common,mode:'pairs',title:pair[0],assignment:pair[1]};
  if(path.id!=='explanation-contrast' && path.id!=='explanation-teachback' && ordered[kind]) {
    const [title,assignment]=ordered[kind];
    return {...common,mode:'order',title,assignment,count:Math.max(3,count)};
  }
  if(modes[kind]) {
    const [title,assignment]=modes[kind];
    return {...common,mode:'rounds',title,assignment};
  }
  return {...common,mode:'sort',title:kind==='experiment'?'筛选对照记录':'材料辨析'};
}

// Keep the selected path id for the planner. Give the mentor and the route
// preview the same practical instruction without changing the shared catalog.
export function fieldPath(path,plan) {
  return plan ? {...path,action:plan.focus,check:plan.review} : path;
}

export function fieldDiagnosis(plan,lab,topic) {
  if(!plan) return null;
  if(plan.mode==='rhythm') return {
    prompt:'我敲了前两拍，第三拍停一下，第四拍再敲。第三拍你打算怎么跟？',
    options:['心里继续数，等到第四拍再敲','紧接第二拍就敲第四拍','停下来，听见鼓声再从第一拍开始'],answer:0,
    hint:'想一想，鼓声停了，数拍子的速度需要变吗？',
    feedback:['对，安静的那一拍也占时间。等会儿听鼓点时试着在心里数。','这样就把第四拍提前了。试着匀速数到四。','这一小节还没结束。听不见鼓声的时候也跟着数。'],
  };
  if(plan.mode==='simulation' && plan.params.model==='sun-angle') return {
    prompt:'我想知道太阳升高时杆影会怎么变。下面哪两次记录最适合比较？',
    options:['一次在坡上，一次在平地','同一根竖杆在同一块平地上，太阳高度角不同','同一时刻在平地上换两根高矮不同的杆'],answer:1,
    hint:'要判断太阳位置的影响，先想好哪些条件应该保持一样。',
    feedback:['坡度也会改变影长，先把地面条件统一。','这样就只改了太阳高度角。等会儿从杆底量到影尖。','换杆能比较杆高的影响。我们想比较太阳的位置。'],
  };
  if(plan.mode==='binary' || plan.mode==='simulation') return modelQuiz(lab,1);
  if(plan.mode==='rounds' && plan.pathId==='conversation-directions' && isHarbourEnglish(topic)) return {
    prompt:'一位旅人听见 “Turn at the bridge.” 就往左走了。你会先替他问哪一句？',
    options:['How far is the bridge?','Is the bridge old?','Should I turn left or right?'],answer:2,
    hint:'桥告诉我们在哪里转弯。还缺哪条信息？',
    feedback:['How far 问的是距离。到桥头后，该往哪边走呢？','桥的年代帮不了他判断方向。','对，at the bridge 只给了地点。问清 left 或 right 再走。'],
  };
  return null;
}

export function previewField({courseName,educationLevel,lessonPath,specialtyId,duration}) {
  const level=detectEducationLevel(courseName,educationLevel);
  const spec={courseName,educationLevel:level};
  const lab=labFor(courseName,experimentFor(courseName)) || fieldLab(courseName,specialtyId);
  const selection=selectApproach(spec,lab?.model,undefined,'',lessonPath,specialtyId);
  const {path,kind,specialty}=selection;
  const field=fieldBrief(spec,kind,path,lab?.model,specialty);
  const plan=stationPlan(selection,lab,level,duration,courseName);
  return {path:fieldPath(path,plan),specialty,activity:plan.title,mode:plan.mode,level:audience[level]||audience.general,
    stops:field.options.slice(0,3).map(({site,place,mentor})=>({site,place,mentor})),review:plan.review};
}

const line=(value,max=75)=>{
  if(typeof value!=='string') return '';
  const s=value.trim().replace(/\s+/g,' ');
  return s.length<=max && !/https?:|<\/?[a-z!][^>]*>|\x60|正确答案|点击|提交答案|上传|传送到|按[下键 ]?[A-Z]/i.test(s)?s:'';
};
export function readFieldGame(raw,plan) {
  const prompt=line(raw?.prompt,135);
  if(!prompt) return null;
  if(plan.mode==='binary'){
    const target=raw.target;
    if(!Number.isInteger(target) || target<1 || target>15 || searchSteps(target).length<2) return null;
    return {prompt,target};
  }
  if(plan.mode==='rhythm'){
    const beats=raw.beats;
    if(!Array.isArray(beats) || beats.length!==plan.params.beats.length || beats.some(v=>v!==1 && v!==0)
      || !beats.includes(0) || !beats.includes(1)) return null;
    return {prompt,beats};
  }
  if(plan.mode==='simulation') return {prompt};
  if(!Array.isArray(raw?.steps) || raw.steps.length!==plan.count) return null;
  const steps=raw.steps.map(x=>({text:line(x?.text,105),why:line(x?.why,120),
    ...(plan.mode==='rounds'?{right:line(x?.right,105),wrong:line(x?.wrong,105)}:
        plan.mode==='pairs'?{right:line(x?.right,66)}:{})}));
  if(steps.some(s=>s.text.length<3 || s.why.length<4 || /^(第[一二三四五\d]+[步轮]|[A-D\d][、.．)）])/.test(s.text)) ||
      new Set(steps.map(s=>s.text)).size!==steps.length) return null;
  if(plan.mode==='rounds' && steps.some(s=>!s.right || !s.wrong || s.right===s.wrong ||
      /^(?:[A-D][、.．)）]|正确|错误)/.test(s.right) || /^(?:[A-D][、.．)）]|正确|错误)/.test(s.wrong))) return null;
  if(plan.mode==='pairs' && (new Set(steps.map(s=>s.right)).size!==steps.length ||
      steps.some(s=>!s.right || s.text===s.right || /^[A-D][、.．)）]/.test(s.right)))) return null;
  return {prompt,steps};
}

export function fieldWriter(plan) {
  if(plan?.modelLed && plan.mode==='rhythm') return {role:'节奏任务设计师',
    task:'围绕学习目标设计一小节四拍节奏。beats 恰好 '+plan.params.beats.length+' 个整数，每拍 '+plan.params.subdivisions+' 格，1 表示鼓声起音，0 表示安静，两者都要有。prompt 指导先听、点亮起音、再试听，不写具体答案。',
    shape:'{"prompt":"现场引导","beats":[整数列表]}'};
  if(plan?.modelLed && plan.mode==='binary') return {role:'查找任务设计师',
    task:'为有序编号 1 到 15 选一个查找目标，避开正中间编号。prompt 只引导学生比较中点并缩小区间，不写编号，系统会显示目标。',
    shape:'{"prompt":"现场引导","target":整数}'};
  if(plan?.modelLed && plan.mode==='simulation') return {role:'实验任务设计师',
    task:'结合 instrument 的变量和观测量写一句给学生的操作任务。要求先预测，再只改变给定变量，对比三组模拟读数。不写具体数值、趋势答案或不存在的操作。',
    shape:'{"prompt":"实验任务"}'};
  if(plan?.mode==='pairs') return {role:'配对挑战设计师',task:plan.assignment+' 练习目标为'+plan.focus+
    ' 设计恰好'+plan.count+'组一一对应的内容。prompt 写明配对标准。学生只看到 prompt、text 和 right，判断所需的证据都须在其中。每个 text、right 须独立、各不超过45字，不能带序号或代号暗示答案，why 写明对应依据。每组的右项不能适用于其他左项，不能推断材料没有交代的事实或动机。',
    shape:'{"prompt":"具体场景和配对标准","steps":[{"text":"左项","right":"右项","why":"对应的依据"}]}'};
  if(!['rounds','order'].includes(plan?.mode)) return null;
  const role=plan.mode==='order'?'顺序挑战设计师':'情境推演设计师';
  const task=plan.assignment+' 练习重点为'+plan.focus+(plan.modelLed?'': ' 核对标准为'+plan.review)+' 以指定导师的视角写。围绕本次知识点设计恰好'+plan.count+'步。材料、约束必须写在题内，假设情境须标明假设。不要写步骤序号、选项字母、提示按钮或答案标记。'+
    'prompt 最多90字，text 15至50字，why 是具体的核对理由，最多65字。'+
    (plan.mode==='order'?'prompt 只写起点和排序目标，禁止预先列出过程。选一条单线过程，各步必须依赖上一步产生的结果。不要把并行或可互换的过程强行排序。steps 按正确顺序给出，由程序打乱。':'二选一须有唯一正确项，按明确条件判断。避免问个人偏好或非必要的先后次序。right、wrong 各不超过50字符且长度接近，错误项是常见误解。why 直接说明正确回应的依据，不能引用选项位置、字母或“该做法”等指代不明的词。');
  const shape=plan.mode==='order'?'{"prompt":"情境和起点","steps":[{"text":"动作和结果","why":"依赖什么条件"}]}':
    '{"prompt":"情境和目标","steps":[{"text":"本轮问题或对方的台词","right":"合适做法","wrong":"容易混淆的做法","why":"依据"}]}';
  return {role,task,shape};
}

// A fallback must use the actual handout. Never invent a causal order from
// unrelated facts or teach a generic experimental method in a language course.
export const isHarbourEnglish=title=>/英语|英文|english/i.test(title) && /问路|指路|方向确认|directions/i.test(title);
export function fallbackFieldGame(plan, facts, checks, topic='') {
  if (!plan || !['rounds','order','pairs'].includes(plan.mode)) return null;
  if(plan.mode==='rounds' && plan.pathId==='conversation-directions' && isHarbourEnglish(topic)) {
    const steps=[
      {text:'Hello! Can I help you?',right:'Excuse me, how do I get to the shop?',wrong:'Excuse me, how much is this ticket?',why:'用 How do I get to 问去商店的路，how much 问的是价钱。'},
      {text:'Walk past the sign, then turn right.',right:'Past the sign first, then right?',wrong:'Right first, then past the sign?',why:'then 前的动作先发生，要先经过标牌，再右转。'},
      {text:'Go past the stall and turn at the corner.',right:'Left or right at the corner?',wrong:'How much is a drink at the stall?',why:'对方给了转弯地点，还没有给方向。用 left or right 询问缺少的信息。'},
      {text:'Left. The shop is opposite the café.',right:'Left, then across from the café. Is that right?',wrong:'Left, then next to the café. Is that right?',why:'opposite 和 across from 都表示在对面，next to 表示紧挨着。'},
    ];
    return rounds('港口问路练习。假设你要去商店，请用英语确认先后顺序和地标。练习路线只用于对话。',steps.slice(0,plan.count));
  }
  if(plan.mode==='pairs' || plan.mode==='order') {
    const rows=[...new Map(facts.map(f=>[f.title,f])).values()].slice(0,plan.count);
    if(rows.length>=2 && new Set(rows.map(f=>f.detail)).size===rows.length) {
      return fieldInteraction({mode:'pairs'},{prompt:'对照导师给的材料，找出每条线索对应的概念。',
        steps:rows.map(f=>({text:f.detail,right:f.title,why:f.detail.slice(0,85)}))});
    }
  }
  const turns=[];
  for(const f of facts) {
    const q=checks[f.id];
    if (!q || turns.some(t=>t.text===q.prompt)) continue;
    turns.push({text:q.prompt,options:q.options,answer:q.answer,why:q.feedback[q.answer]});
    if(turns.length>=plan.count) break;
  }
  return turns.length>=2 ? {type:'challenge',validator:'field.rounds',params:{
    prompt:'用导师给的线索逐条核对材料。每答完一轮，就能看到下一条。',turns,
  }} : null;
}

// Opaque ids are local to a challenge. The only authority on completion is
// the player validator. No model response can supply ids or a passing result.
function rounds(prompt,steps) {
  const turns=steps.map((s,i)=>{
    const reversed=(i+prompt.length+s.text.length)%2===1;
    return {text:s.text,why:s.why,options:reversed?[s.wrong,s.right]:[s.right,s.wrong],answer:reversed?1:0};
  });
  if(turns.length>1 && turns.every(t=>t.answer===turns[0].answer)) {
    const turn=turns[prompt.length%turns.length];
    turn.options.reverse();
    turn.answer=1-turn.answer;
  }
  return {type:'challenge',validator:'field.rounds',params:{prompt,turns}};
}

export function fieldInteraction(plan,authored) {
  if(!plan) return null;
  if(plan.modelLed && !authored) return null;
  if(plan.mode==='rhythm') return {type:'challenge',validator:'field.rhythm',params:{...plan.params,...authored}};
  if(plan.mode==='simulation') return {type:'simulation',validator:'experiment.comparison',params:{...plan.params,...(authored && {prompt:authored.prompt})}};
  if(plan.mode==='binary') {
    const target=authored?.target ?? (plan.count===2?4:plan.count===4?13:6);
    const turns=searchSteps(target).map(({lo,hi,mid,answer})=>({
      text:'当前区间 ['+lo+', '+hi+']，中点编号 '+mid+'。下一步怎么走？',
      options:['只留左半边','找到目标','只留右半边'],answer,
      why:target===mid?'中点正好等于目标。':'目标比中点'+(target<mid?'小，排除中点及右侧。':'大，排除中点及左侧。'),
    }));
    return {type:'challenge',validator:'field.rounds',params:{prompt:'在升序编号 1 至 15 中找到 '+target+' 号机器人。'+(authored?.prompt||''),turns}};
  }
  if(!authored) return null;
  if(plan.mode==='rounds') return rounds(authored.prompt,authored.steps);
  if(plan.mode==='order' || plan.mode==='pairs') {
    const paired=plan.mode==='pairs';
    const arranged=[...authored.steps];
    for(let i=arranged.length-1;i>0;--i){
      const j=(authored.prompt.length+arranged[i].text.length)%(i+1);
      [arranged[i],arranged[j]]=[arranged[j],arranged[i]];
    }
    if(!paired && arranged.every((step,i)=>step===authored.steps[i])) arranged.push(arranged.shift());
    const categories=authored.steps.map((step,index)=>({id:'position-'+(index+1),label:paired?step.right:'第'+(index+1)+'步'}));
    const cards=arranged.map((step,index)=>({id:'step-'+(index+1),label:step.text}));
    const answer=Object.fromEntries(authored.steps.map((step,index)=>[
      'step-'+(arranged.indexOf(step)+1),'position-'+(index+1),
    ]));
    return {type:'classification',validator:'sort',params:{prompt:authored.prompt,
      categories,cards,answer,...(paired?{matching:true,clues:Object.fromEntries(cards.map((c,i)=>[c.id,arranged[i].why]))}:
        {order:true,reasons:authored.steps.map(s=>s.why)})}};
  }
  return null;
}
