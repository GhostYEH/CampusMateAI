import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {approaches,courseScope,recommendedApproach,selectApproach,loopTrace} from '../course/lesson-planning.mjs';
import {designPlayableLesson} from '../course/playable-lesson.mjs';
import {buildDesignFromCourseSpec,parseCourse,runPipeline} from '../course/course-parser.mjs';
import {readWork} from '../course/teaching-team.mjs';
import {requiredTabs,taskFor} from '../../../world-design-app/public/lesson-script.js';
import {tutorReply} from '../../../world-design-app/lib/ai-course/tutor.js';

function spec(courseName,n=5) {
  const titles=['确定角色','限定范围','观察条件','拆解过程','检查依据','比较差别','核对答案','反例分析','调整方案','边界复查','说明理由','反思改进'];
  return {courseName,educationLevel:'junior',chapters:titles.slice(0,n).map((title,i)=>({
    chapterId:'chapter.'+i,title:'阶段'+i,assessmentRequirements:[],learningObjectives:[]})),
    learningObjectives:[],subjectArea:'general',language:'zh-CN',
    topics:titles.slice(0,n).map((title,i)=>({
      chapterId:'chapter.'+i,title,knowledgePointId:'kp.'+i,kind:'concept',
      sourceReferences:[{quote:`做${title}时，应该结合材料第${i+1}项提供的条件判断，不宜忽略题目的限制。`}],
    }))};
}
const sourceText=s=>s.topics.map(t=>t.sourceReferences[0].quote).join('\n');
const work={prompt:'与同学用两轮问答确认一条去公园的路线。',criteria:['对话包含具体方向','复述对方所说路线'],hint:'先向对方礼貌问好。'};
const model=fn=>async ({system,user})=>({model:'fixture',data:fn(system.match(/你是(.+?)。/)[1],JSON.parse(user.split('\n')[0].slice(3))) || {}});
const station=(index,question='场景'+index)=>({index,question,correct:'检查条件',misconception:'忽略条件',why:'只有检查条件才能判断。'});

test('同学科依目标切换，数值模型和适用学段有明确约束',async()=>{
  for(const [t,k] of [['语文课写作','creation'],['语文课阅读','evidence'],['英语问路','conversation'],
    ['折纸工序','procedure'],['跨学科改进方案','project'],['概率推导','reasoning'],['调试循环','debugging'],
    ['测量变量','experiment'],['云的形成','explanation']]) assert.equal(recommendedApproach({courseName:t}),k);
  assert.equal(recommendedApproach({courseName:'查找'},'binary'),'debugging');
  assert.equal(recommendedApproach({courseName:'一次函数'},'slope'),'experiment');
  assert.equal((await parseCourse({courseName:'初一英语'})).educationLevel,'junior');
  assert.equal((await parseCourse({courseName:'怎样提高一倍效率'})).educationLevel,'general');
  assert.equal((await parseCourse({courseName:'跨学科项目',sourceText:'用数学统计分析'})).subject,'跨学科');
  assert.equal((await parseCourse({courseName:'高中物理',educationLevel:'primary'})).educationLevel,'primary');
});

test('九种课堂方案都能投影到正式教案，目标、顺序、任务与分钟数一致',async()=>{
  const topics=['变量测量','数学证明','Python 调试','史料研读','英语口语','写作','项目式学习','折纸工序','云层介绍'];
  const modes=new Set();
  for (const topic of topics) {
    const s=spec(topic,12);
    for(const duration of [15,20,45,60,90,120,180,600]){
      const teaching=await designPlayableLesson(s,{duration,useLlm:false});
      const {studio}=teaching;
      const {plan,validation}=buildDesignFromCourseSpec(s,{sourceText:sourceText(s),duration,teaching});
      modes.add(studio.plan.kind);
      assert(validation.designPlanOk,JSON.stringify({topic,duration,validation}));
      assert.equal(plan.primaryMethodId,studio.plan.methodId);
      assert.equal(plan.goals[0].transfer,studio.plan.work.prompt);
      assert.deepEqual(plan.knowledgePoints.map(k=>k.id),studio.facts.map(k=>k.id));
      assert.equal(plan.goals.flatMap(g=>g.knowledgePointIds).length,studio.facts.length);
      assert.deepEqual(plan.lessonFlow.map(r=>r.title),studio.plan.stages.filter(r=>!r.optional).map(r=>r.title));
      assert.equal(plan.lessonFlow.reduce((sum,r)=>sum+r.minutes,0),duration);
      assert.equal(studio.plan.extra.length+studio.facts.length,12);
    }
  }
  assert.deepEqual(modes,new Set(Object.keys(approaches)));
});

test('短课兼顾首尾章节，长课按批讲解，缺失编号单独补写且不覆盖有效行',async()=>{
  const s=spec('史料证据',10);
  assert.deepEqual(courseScope(s,20).core.map(t=>t.knowledgePointId),['kp.0','kp.5','kp.9']);
  const batches=[];
  const teaching=await designPlayableLesson(s,{duration:150,useLlm:true,call:model((name,input)=>{
    if (name==='对话导师') {
      batches.push(input.facts.map(f=>f.index));
      return {lines:input.facts.filter(f=>batches.length!==1 || f.index!==2)
        .map(f=>({index:f.index,say:'看这里，我们先试一试'+f.title+'。',focus:f.title}))};
    }
    if (name==='地图任务设计师') return {tasks:input.facts.map(f=>station(f.index))};
    if (name==='课堂审校员') return {issues:[{id:'point7',reason:'题意不清'}]};
    if (name==='地图任务修订员') return {tasks:input.facts.map(f=>station(f.index,'修订后的新情境'))};
  })});
  assert.deepEqual(batches,[[0,1,2,3,4],[2],[0,1,2,3,4]]);
  assert.equal(teaching.studio.narration['kp.7'].focus,s.topics[7].title);
  assert.equal(teaching.studio.stationChecks['kp.7'].prompt,'修订后的新情境');
  assert.equal(teaching.studio.stationChecks['kp.2'].prompt,'场景2');
  assert.equal(teaching.agents.find(a=>a.id==='narrator').status,'partial');
  assert.deepEqual(teaching.studio.plan.coverage,{total:10,narrated:10,stations:10});
});

test('单段细读与史料互证分别规划，保留题目指定的材料数量',async()=>{
  const one=await designPlayableLesson(spec('语文细读一段文字，推断人物心情'),{duration:45,useLlm:true,
    call:model(name=>name==='课程导演'?{goal:'对照两条短文材料推测心情',title:'细读',hook:'怎样推断？',building:'讲堂',station:'工作台'}:null)});
  const two=await designPlayableLesson(spec('对两则史料进行互证'),{duration:45});
  assert.match(one.studio.goal,/同一段/);
  assert.match(one.studio.plan.work.prompt,/同一段/);
  assert.equal(one.studio.plan.stages.find(s=>s.tab==='lab').title,'细节辨析');
  assert.match(two.studio.plan.work.prompt,/两条材料/);
});

test('独立任务拒绝截断、无效标准和选择题，二次审校仍失败改用材料',async()=>{
  assert(readWork(work));
  assert(!readWork({...work,prompt:'请选择'+work.prompt}));
  assert(!readWork({...work,prompt:'问'.repeat(501)}));
  assert(!readWork({...work,criteria:['表达清晰','内容完整']}));
  let tries=0;
  const call=model((name,input)=>{
    if(name==='成果任务设计师') return {...work,prompt:work.prompt+(++tries)};
    if(name==='独立解题员') return {solution:'条件缺失，无法作答。',issue:'没有说明起点'};
    if(name==='课堂审校员') return {issues:[]};
  });
  const teaching=await designPlayableLesson(spec('英语口语'),{duration:20,useLlm:true,call});
  assert.equal(tries,2);
  assert.equal(teaching.studio.plan.work.source,'material');
  assert.equal(loopTrace(spec('Python 循环边界'),[{detail:'range(n) 与列表下标'}]).work.source,'computed');
  assert.equal(loopTrace(spec('Python 字符串'),[{detail:'range(n) 与列表下标'}]),null);
});

test('未知课程接受合法导演建议，拒绝未注册方法和未安装的数值模拟',async()=>{
  for (const [strategy,kind] of [['procedure','procedure'],['experiment','explanation'],['__proto__','explanation']]) {
    const teaching=await designPlayableLesson(spec('生活小技巧'),{duration:20,useLlm:true,
      call:model(name=>name==='课程导演'?{goal:'给出步骤',title:'小技巧',hook:'怎样操作？',building:'讲堂',station:'工作台',strategy,focus:990}:null)});
    assert.equal(teaching.studio.plan.kind,kind);
    assert.equal(teaching.studio.plan.focusId,'kp.0');
  }
});

test('必修导航与回顾不会跳过独立任务，可跳过短课加练，旧课没有额外关卡',async()=>{
  const {studio:lesson}=await designPlayableLesson(spec('英语口语'),{duration:20});
  const tabs=lesson.plan.stages.map(r=>r.tab);
  assert(!requiredTabs(lesson,tabs).includes('lab'));
  const state={done:['intro','demo','quiz','game','review'],runs:{}};
  const args={lesson,tabs,state,quizIndex:0};
  assert.equal(taskFor({...args,tab:'recap'}).next,'work');
  assert(taskFor({...args,tab:'work'}).need);
  state.done.push('work');
  assert(!taskFor({...args,tab:'work'}).need);
  assert.equal(taskFor({...args,tab:'recap'}).next,'world');
  delete lesson.plan;
  assert.equal(taskFor({...args,tab:'recap',tabs:tabs.filter(t=>t!=='work')}).next,'lab');
});

test('八套模拟的独立任务只能引用实验台上已有的条件与变量',async()=>{
  for (const title of ['单摆','摩擦与停止距离','电阻对电流的影响','二分查找','一次函数','二次函数','矩阵的秩','平均数']) {
    const {studio:{lab,plan}}=await designPlayableLesson(spec(title),{duration:45});
    assert.equal(lab.kind,'simulation',title);
    assert.equal(plan.work.source,'computed',title);
    assert(plan.work.prompt.includes(lab.controls),title);
    for(const v of lab.values) assert(plan.work.prompt.includes(String(v)+(lab.inputUnit||'')),title);
  }
});

test('同一份讲义增加作品要求后，保留数值模拟并改为创作任务',async t=>{
  const out=mkdtempSync(join(tmpdir(),'lesson-output-'));
  t.after(()=>rmSync(out,{recursive:true,force:true}));
  const input=join(out,'lesson.md');
  const body='# 一次函数\n## 第一章 观察直线\n### 斜率\n- 在直线 y = kx + 1 上，横坐标每增加一，纵坐标就增加 k。\n### 截距\n- 当横坐标等于零时，纵坐标等于一。不同斜率的这些直线都经过同一个点。\n### 变化方向\n- 斜率为正时直线向右上方延伸，为负时直线向右下方延伸。';
  const generate=async text=>{
    writeFileSync(input,text);
    const result=await runPipeline({input,courseName:'一次函数',out},{makePlayable:true,useLlm:false,duration:20});
    assert(result.parseReport.usableForWorldGeneration,JSON.stringify(result.parseReport.validation));
    const {studio}=JSON.parse(readFileSync(join(out,'playable-lesson.json')));
    assert.equal(studio.lab.model,'slope');
    assert.equal(result.built.plan.goals[0].transfer,studio.plan.work.prompt);
    return studio.plan;
  };
  assert.equal((await generate(body)).kind,'experiment');
  const plan=await generate(body+'\n## 考核要求\n- 设计一张斜率科普海报，提交配图与文字说明。');
  assert.equal(plan.kind,'creation');
  assert.equal(plan.selection.basis,'assessment');
  assert(plan.selection.supportingModel && plan.work.prompt.includes('海报'));
  assert.equal(plan.stages.find(s=>s.tab==='lab').title,'实验取材');
});

test('导演可以据明确目标修正弱提示，但不能越过教师指定的产出',async()=>{
  assert.equal(selectApproach({courseName:'英语口语'},null,'creation','写一篇采访稿').kind,'creation');
  assert.equal(selectApproach({courseName:'英语口语'},null,'creation','了解基础概念').kind,'conversation');
  const s=spec('一次函数：设计一张科普海报');
  const result=await designPlayableLesson(s,{duration:20,useLlm:true,call:model(name=>name==='课程导演'?
    {goal:'只需记录实验读数',hook:'测量什么？',title:'测量',station:'站点',building:'讲堂',strategy:'experiment'}:null)});
  assert.equal(result.studio.plan.kind,'creation');
  assert.equal(result.agents.find(a=>a.id==='director').status,'fallback');
  assert(!result.goal.includes('只需记录实验读数'));
  assert.match(result.studio.plan.work.prompt,/海报/);
});

test('从错题进入选修加练后返回原题，不按常规路线越过未完成步骤',async()=>{
  const {studio:lesson}=await designPlayableLesson(spec('数学推理'),{duration:15});
  const tabs=lesson.plan.stages.map(t=>t.tab);
  const task=taskFor({lesson,tabs,tab:'game',state:{done:['intro','demo','game'],runs:{},practiceReturn:{via:'game',to:'quiz'}},
    quizIndex:0,game:{at:3,sequence:[0,1,2]}});
  assert.equal(task.next,'quiz');
});

test('助教点评能看到独立任务和标准，不把自由回答计为判分题',async()=>{
  const lesson={title:'问路',plan:{work},facts:[],quizzes:[]};
  let prompt;
  const result=await tutorReply(lesson,{mode:'work',question:'我的回答'},async ({user})=>{
    prompt=user;return {data:{reply:'再确认路线。'}};
  });
  assert(prompt.includes(work.criteria[0]) && prompt.includes('我的回答'));
  assert.deepEqual(result,{reply:'再确认路线。'});
});

test('课题模式的提纲诊断位于报告，课程规范无未知字段',async t=>{
  const out=mkdtempSync(join(tmpdir(),'lesson-planning-'));
  t.after(()=>rmSync(out,{recursive:true,force:true}));
  const input=join(out,'input.txt');
  writeFileSync(input,'小学折纸');
  const concepts=spec('小学折纸',3).topics.map(t=>({title:t.title,explanation:t.sourceReferences[0].quote}));
  t.mock.method(globalThis,'fetch',async()=>Response.json({model:'mock',choices:[{message:{content:JSON.stringify({concepts})}}]}));
  const result=await runPipeline({input,out,courseName:'小学折纸'},{duration:20,topicOnly:true,useLlm:true});
  assert.equal(result.parseReport.validation.courseSpecOk,true,JSON.stringify(result.parseReport.validation));
  assert.equal(result.parseReport.outline.attempts,1);
  assert.equal(JSON.parse(readFileSync(join(out,'course-spec.json'))).parseMetadata.llm.attempts,undefined);
});
