// A teaching goal and an interaction are separate. The goal guides the team;
// the playable interaction is picked later, after checking the available data.
const groups = {
  experiment:['预测与验证',[
    ['calibrate','目标调参',/调参|目标(?:读数|电流|阻值|参数)|反推|校准|调到|调至|恰好达到/,'从目标读数反推设置，再用一次试验验证。','比较目标与实际读数，说明参数要往哪边调。'],
    ['conditions','控制变量',/控制变量|固定|保持|一定时|不变|对照实验|公平实验/,'找出唯一能改变的量，比较两组条件。','指出哪个条件必须相同，排除同时改变两个量的记录。'],
    ['measurement','测量与误差',/测量|误差|精度|读数|估读/,'先看量程和单位，再比较记录之间的差异。','写明单位和误差来源，区分模拟值与实测值。'],
    ['trend','规律探究',/实验|趋势|变量|单摆|电阻|欧姆定律|滑动摩擦|一次函数|二次函数|平均数|矩阵的秩/,'先预测变化方向，再用两组记录检验。','说出变化规律和适用条件。'],
  ]],
  reasoning:['表示与推理',[
    ['proof','证明与反例',/证明|反证|反例|推导|prove\b/i,'从前提逐步推出结论，再试着拿掉一个条件。','每一步都有依据，能说明删掉条件后是否仍成立。'],
    ['modeling','数量建模',/建模|解方程|方程组|列式|应用题/,'从情境找已知量、未知量及其关系。','把结果代回原情境，检查单位和取值。'],
    ['representation','图形与等值变换',/通分|等值|分数|图形|面积|几何|数形结合/,'把同一数量换一种表示，再用图或实物解释。','标出变换时保持不变的量。'],
    ['verify','计算与验算',/验算|计算|概率|数学|运算/,'分步计算并用另一种办法复查。','对照两种算法，指出最容易出错的一步。'],
  ]],
  debugging:['追踪与排错',[
    ['search','搜索与区间',/二分查找|折半|二分搜索|区间更新|binary search/i,'逐轮标出搜索范围和中点。','解释排除哪一半，并检查目标没有被排除。'],
    ['boundary','循环与边界',/越界|循环(?:边界|变量|语句|条件|体|嵌套)|(?:for|while|编程|程序|嵌套|死)\s*循环|下标|range\s*\(/i,'追踪首尾下标，定位多做或少做的一轮。','修正后用最小输入和普通输入复查。'],
    ['testing','测试用例设计',/用例|单元测试|回归测试|输入校验/,'列出输入和预期，设计能暴露错误的最小用例。','至少检查普通情况和一个特殊情况。'],
    ['trace','执行追踪',/排错|调试|编程|递归|代码|程序|算法/,'逐步对照输入、变量和输出，找首个偏差。','说明修复前后的状态差异。'],
  ]],
  evidence:['证据与论证',[
    ['sources','史料互证',/史料|档案|史实|历史结论|同源|互证|证词|文献|印证|佐证/,'对照作者、时间和原文，检查来源是否独立。','区分转述和独立证据，写出结论边界。'],
    ['reading','文本细读',/细读|人物|文字细节|心情|阅读理解|诗歌鉴赏/,'在同一段文字中摘录细节，联系语境解释。','说明证据怎样支持推断，再给出另一种解释。'],
    ['critique','作品鉴赏',/赏析|鉴赏|审美|风格|乐曲|欣赏/,'选出作品中的具体细节，联系表达效果。','用作品细节解释判断，区分事实和个人偏好。'],
    ['argument','论点与证据',/论据|论点|论证|可靠|可信|证据|阅读/,'分开写材料事实和个人推断。','指出证据能支持到哪一步，还缺什么信息。'],
  ]],
  conversation:['情境表达',[
    ['directions','问路与确认',/问路|指路|路线确认|方向确认/,'听清顺序、转向和地标，复述路线。','信息不全时主动澄清，再向对方确认。'],
    ['interview','采访与追问',/访谈|采访|面谈|interview/i,'先问开放问题，根据对方的回答追问。','追问中引用对方刚刚提供的一条信息。'],
    ['negotiate','协商与回应',/谈判|协商|分歧|冲突|辩论|劝说/,'提出不同需求，先复述对方立场再提出折中。','方案回应双方的具体顾虑。'],
    ['service','日常交际',/口语|对话|会话|会話|交际|点餐|购物|接待|求助/,'按场合提出请求、回应并确认关键信息。','核对对方需求，使用合适的语气。'],
  ]],
  creation:['创作与修改',[
    ['poster','海报与版式',/海报|宣传画|版式|排版|招贴|poster\b/i,'选出读者应先看到的信息，调整色彩和层级。','对照两版说明读者的视线会发生什么变化。'],
    ['story','叙事与描写',/动作描写|描写|叙事|故事|续写|小说|心情|童话/,'用动作、场景或台词替换一句空泛叙述。','保留前后两版，说明细节对读者的影响。'],
    ['copy','应用写作',/邮件|文案|书信|演讲|讲稿|通知|广告|导览词|解说词/,'确定受众和目的，写出最希望读者记住的句子。','检查关键信息和行动要求是否明确。'],
    ['revision','作品改稿',/创作|美术|配色|绘画|改写|写作|作文|作曲|诗歌/,'先制作一个片段，再围绕目标修改一处。','说明改动、原因和效果。'],
  ]],
  project:['方案与权衡',[
    ['budget','资源调度',/工时|预算|人力|成本|资源|排队|排班|调度/,'在资源上限内安排试行，条件收紧后再分配。','保留验证的资源，并解释放弃了什么。'],
    ['pilot','试点验证',/试点|试行|成效|效果评估|验证方案/,'写出成功指标，安排小范围对照。','明确记录哪些数据、何时决定是否推广。'],
    ['tradeoff','方案比较',/权衡|选型|利弊|决策|备选|比较.{0,8}方案/,'按同一组标准比较两个候选方案。','说明关键约束变化后是否会改选。'],
    ['proposal','项目提案',/跨学科|方案|项目|提案|计划书/,'从真实需求拆出目标、行动和验收步骤。','提案中有可执行的第一步和核对办法。'],
  ]],
  procedure:['示范与操作',[
    ['repair','异常处理',/返工|错位|故障|纠正|补救|异常处理/,'找到最后一个正确结果，从出错步骤重新操作。','明确停下、调整、复查的顺序。'],
    ['craft','制作与装配',/折纸|书签|制作步骤|制作流程|手工|组装|编织/,'按材料变化恢复动作顺序，每步停下核对。','指出下一步开始前应看到什么。'],
    ['motion','动作与节奏',/指法|演奏|姿势|动作要领|节拍|舞蹈/,'把连续动作拆成准备、执行和收尾。','标出动作衔接的检查点和节奏。'],
    ['workflow','工具操作',/操作|工序|流程|剪辑|工具使用/,'写清输入、操作和预期结果。','给每个关键步骤一个可观察的完成信号。'],
  ]],
  explanation:['解释与迁移',[
    ['contrast','概念辨析',/辨析|区分|差别|区别|比喻|拟人/,'对照两个相似例子，找出决定分类的条件。','给出一个容易混淆的反例。'],
    ['cause','因果推演',/为什么|如何形成|怎[样么]形成|成因|原因|机制|形成过程|演化|水循环|物质循环|血液循环/,'串起起始条件、中间变化和最终结果。','解释删去一个关键条件，结果会怎样改变。'],
    ['transfer','跨情境迁移',/迁移|换个情境|实际应用|应用场景|生活中/,'在新情境中找出与原例相同的关系。','指出新旧情境的共同条件与不同限制。'],
    ['teachback','通俗讲解',/讲解|解释|概念|用自己的话|入门/,'把术语换成日常语言，再讲给同学听。','给出一个适用例子和一个不适用情形。'],
  ]],
};

export const families=Object.entries(groups).map(([kind,[label,rows]])=>({
  kind,label,paths:rows.map(([suffix,name,match,action,check])=>({id:kind+'-'+suffix,kind,name,match,action,check})),
}));
const paths=families.flatMap(g=>g.paths);
export function pathById(id) {
  const row=paths.find(p=>p.id===id);
  if(!row) return null;
  const {match,...data}=row;
  return data;
}
export function resolvePath(kind,signals=[],override,fallback) {
  const chosen=pathById(override);
  if(chosen && chosen.kind===kind) return chosen;
  const family=families.find(g=>g.kind===kind);
  if(!family) return null;
  for(const signal of signals.filter(Boolean)){
    const text=signal.replace(/(?:不要|无需|不必|不需要|禁止|不要求)[^，。；,]+/g,'');
    const specific=({
      experiment:/误差|估读|精度/.test(text)?'measurement':null,
      project:/试点验证|效果评估/.test(text)?'pilot':/方案比较|权衡|比较.{0,6}方案/.test(text)?'tradeoff':null,
      debugging:/测试用例|单元测试|回归测试/.test(text)?'testing':/循环|越界|下标/.test(text)?'boundary':null,
      reasoning:/验算|复算/.test(text)?'verify':null,
      evidence:/赏析|作品鉴赏/.test(text)?'critique':null,
    })[kind];
    if(specific) return pathById(kind+'-'+specific);
    // A subject label alone does not ask for a calculation.
    const terms=kind==='reasoning' && fallback ? text.replace(/数学/g,'') : text;
    const found=family.paths.find(p=>p.match.test(terms));
    if(found) return pathById(found.id);
  }
  const suggested=pathById(fallback);
  return suggested?.kind===kind ? suggested : pathById(family.paths.at(-1).id);
}
// An explicit deliverable takes precedence over a subject noun. For a
// multi-step request the last explicit action is usually the end product.
const taskPatterns = [
  ['evidence',/(?:史料|档案|史实|证词|文献)[^，。！？,!?]{0,14}(?:互证|相互证明|互相证明|印证|佐证|同源|独立)/gi],
  ['project',/(?:制定|提交|提出|选择|设计|比较|论证|评估|优化|改进|撰写|拟定|权衡).{0,12}(?:方案|决策|提案|计划书)|方案评估|权衡利弊|决策建议|propose a plan|trade.?off/gi],
  ['creation',/改写|续写|仿写|创作|润色|作曲|编曲|(?:写|起草)(?:出|好)?(?:一封|一首|一篇|一则.{0,5}广告)|(?:写|设计|制作|做|绘制|画|起草).{0,16}(?:邮件|短文|文案|海报|文章|故事|作品|插图|剧本|诗歌|广告|散文|漫画|图标|宣传页|讲稿|演讲词|解说词|导览词)|(?:write|create|design).{0,24}(?:story|email|poster|poem|letter)/gi],
  ['debugging',/调试|排错|修复.{0,12}(?:错误|代码|程序)|追踪.{0,8}(?:循环|执行|状态)|编写.{0,10}(?:程序|代码|函数|循环)|debug|trace the code/gi],
  ['evidence',/史料互证|细读|赏析|鉴赏|分析.{0,8}(?:观点|论据|文本)|(?:比较|评价|评析|评审|辨别|判断|评估|质疑|核查).{0,24}(?:风格|版本|两张|两版|观点|证据|论据|可靠|可信|充分|依据|局限)|推断.{0,8}(?:人物|动机|心情)|(?:给出|寻找|引用|找出|提取).{0,12}(?:证据|依据)|source criticism|close reading/gi],
  ['conversation',/(?:模拟|完成|练习|进行|编写|演练|扮演).{0,12}(?:问答|沟通|采访|对话|交谈|会话|协商|点餐|问路)|(?:与|向).{0,6}(?:同伴|路人|同学|店员|顾客|服务员|前台).{0,6}(?:对话|交流|问路|询问|确认|打听|道歉)|role.?play/gi],
  ['procedure',/(?:按|写出|示范|练习|完成|执行|演示|检查|核对).{0,10}(?:步骤|操作|流程|工序|指法|姿势)|折出|折叠|组装|演奏技巧|操作要领|how to use/gi],
  ['reasoning',/推导|证明|验算|解方程|计算.{0,8}(?:面积|概率|周长)|derive|prove that/gi],
  ['explanation',/用自己的话|举例解释|讲给.{0,8}听|向.{1,10}讲清|用.{0,6}例子解释|通俗地?解释|teach.?back|explain in your own words/gi],
  ['experiment',/控制变量|目标调参|反推电阻|测量误差|验证假设|设计.{0,8}(?:对照|实验)|记录.{0,8}读数|改变.{0,10}(?:观察|测量)|conduct an experiment/gi],
];

export function taskIn(text) {
  let best;
  for(const [kind,pattern] of taskPatterns) {
    for(const match of text.matchAll(pattern)) {
      const prefix=text.slice(Math.max(0,match.index-4),match.index);
      if (/(?:不要|无需|不必|不需要|禁止|不要求)$/.test(prefix)) continue;
      const end=match.index+match[0].length;
      if(!best || end>best.end) best={kind,end};
    }
  }
  return best?.kind;
}

const hints=[
  ['project',/跨学科|项目式|改进方案|决策|制定方案|project.based/i],
  ['creation',/写作|作文|美术|绘画|海报|排版|配色|poster|creative writing/i],
  ['debugging',/程序设计|代码|循环边界|二分查找|编程|python|algorithm/i],
  ['conversation',/问路|口语|情境对话|会话|会話|交际|角色扮演|点餐|情景对话|speaking|conversation|dialogue|role.?play/i],
  ['evidence',/史料|互证|阅读|论证|史实|文本分析|赏评|音乐欣赏/i],
  ['procedure',/操作流程|操作步骤|操作技能|制作流程|工序|手工|折纸|编织|演奏|指法|动作要领|工艺|操作演示|step.by.step|procedure/i],
  ['reasoning',/分数|通分|异分母|方程|几何|函数|概率|数学|calculus|geometry|fraction/i],
  ['experiment',/实验|变量|测量|对照观察|experiment/i],
];
export function topicFamily(text) {
  if(!text) return undefined;
  const explicit=taskIn(text);
  if(explicit) return explicit;
  const topic=text.replace(/(?:不要|无需|不必|不需要|禁止|不要求)[^，。；,]+/g,'');
  if(/一次函数|二次函数|矩阵的秩|算术平均|欧姆定律|单摆/.test(topic)) return 'experiment';
  return hints.find(([,regex])=>regex.test(topic))?.[0] || paths.find(p=>p.match.test(topic))?.kind;
}
