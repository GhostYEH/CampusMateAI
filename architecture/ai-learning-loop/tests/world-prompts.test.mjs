import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setImmediate as nextTurn } from 'node:timers/promises';
import {runPipeline} from '../course/course-parser.mjs';
import {createAgentQueue} from '../course/agent-queue.mjs';
import {directorRequest,contractError,fieldTrial} from '../course/world-prompts.mjs';
import {selectApproach} from '../course/lesson-planning.mjs';
import {stationPlan} from '../course/field-plan.mjs';
import {fieldBrief,routeFor} from '../course/expedition.mjs';
import {loadShellWorldSpec} from '../flow/shell-binder.mjs';
import {designPlayableLesson} from '../course/playable-lesson.mjs';

const spec={courseName:'小学科学，为什么湿衣服在有风的地方干得更快？',educationLevel:'primary'};
const facts=[
  {index:0,title:'水会蒸发',detail:'水在常温下会变成水蒸气进入空气。'},
  {index:1,title:'风带走水汽',detail:'风把湿布旁边含水汽较多的空气换掉，蒸发会更快。'},
  {index:2,title:'控制条件',detail:'比较风的作用时，布的大小、温度和空气湿度要保持相同。'},
];

test('导演只能从真实地点和已注册玩法中选择，拒绝声称场地配有器材',()=>{
  const initial=selectApproach(spec);
  const request=directorRequest({spec,initial,lab:null,facts,duration:20});
  const base={
    method:'experiment-conditions',site:21,focus:2,title:'风的对照',
    goal:'能说明怎样公平比较风的作用。',
    hook:'两块一样湿的布，哪一块会先干？',
    mission:'在气象观测站，小风扇和挡风盒可用，比较两块布。',
    review:'如果布的大小不同，还能只归因于风吗？',
    misstep:'有风就一定会干得快。',
    rescue:'先检查除了有风以外的条件是否相同。',
    reason:'气象观测站有风扇和挡风盒，能直接做对照。',
  };
  assert.equal(request.read(base),null);
  assert.match(request.read.problem,/实体器材|不要声称|物件|设备/);
  const inventedReading={...base,mission:'把两组假设材料卡一一配对，只改变有风和无风条件，判断哪组会先干。',reason:'气象观测站记录着风杯读数和干燥数据，适合直接验证。'};
  assert.equal(request.read(inventedReading),null);
  assert.match(request.read.problem,/不要声称|物件|设备/);
  const good={...base,
    mission:'把两组假设材料卡一一配对，只改变有风和无风条件，判断哪组会先干。',
    reason:'气象导师熟悉风与蒸发的关系，适合追问控制条件。',
  };
  const result=request.read(good);
  assert.equal(result.site,21);
  assert.equal(result.selection.basis,'director');
  const plan=stationPlan(result.selection,null,'primary',20,spec.courseName);
  assert.equal(contractError(plan,good.mission),'');
  assert.match(contractError(plan,'请学生到现场亲手搭建风扇实验'),/只能|操作/);
  assert.equal(request.read({...good,mission:'把两列文字卡配对，左列有风与无风，右列材质、水量、温度、面积。'}),null);
  assert.match(contractError({mode:'order'},'模拟实验支持。排序从扇风开始。'),/模拟器/);
});

test('导演选中的首站会排在候选伙伴之前，且仍保持导师不重复',()=>{
  const b=fieldBrief({courseName:'矿石是怎样形成的'},'explanation',{id:'explanation-cause'},undefined,undefined,31);
  assert.equal(b.start,31);
  assert.equal(new Set(b.options.map(x=>x.mentor)).size,b.options.length);
  assert.equal(b.options[0].place.includes('矿山探险区'),true);
});

test('分类指令识别常用近义动词，依然拒绝额外操作',()=>{
  for(const verb of ['分入','分进','分为','归入']) {
    assert.equal(contractError({mode:'sort'},'把四张卡片'+verb+'两类。'),'');
  }
  assert.ok(contractError({mode:'sort'},'将卡片分入两类并提交理由。'));
  assert.ok(contractError({mode:'sort'},'将两列卡片一一配对。'));
});

function teamFixture({beforeReply,progress,duration=20}={}) {
  const input={
    courseName:spec.courseName,educationLevel:'primary',
    topics:facts.map((f,i)=>({knowledgePointId:'kp.'+i,title:f.title,sourceReferences:[{quote:f.detail}]})),
  };
  const responses={
    director:{
      method:'experiment-conditions',site:21,focus:2,title:'风的对照',
      goal:'学生能说明怎样公平比较风的作用。',
      hook:'两块一样湿的布，哪一块会先干？',
      mission:'把两组假设材料卡一一配对，再比较有风和无风的条件。',
      review:'如果布的大小不同，还能把差异只归因于风吗？',
      misstep:'有风就一定会干得快。',
      rescue:'先检查除了风以外的条件是否相同。',
      reason:'气象导师熟悉风与蒸发的关系，适合追问控制条件。',
    },
    teacher:{explanation:['水会变成水蒸气。','风会带走水汽，条件相同才可比较。'],summary:['先控制条件。','再比较风的作用。'],example:'两块相同湿布只改变有无风。'},
    check:{prompt:'两块布怎样放才可以比较风的作用？',options:['大小不同','大小相同，只改变有无风','都放在风扇前'],answer:1,hint:'先找只改变一个条件的安排。',feedback:['大小不同会混入另一个因素。','只有有无风不同，才可比较。','两块都有风，不能比较有无风。']},
    'field-game':{prompt:'把材料卡一一配对，再指出哪组只改变有无风。',steps:[
      {text:'同样大小的布，放在有风处',right:'同样大小的布，放在无风处',why:'大小相同，只留下有无风的差别。'},
      {text:'同样温度的空气，保持湿度相近',right:'只改变有风和无风',why:'温度和空气条件相同，比较才公平。'},
    ]},
    stations:{tasks:facts.map(({index,title})=>({index,question:title+'，哪种比较更公平？',correct:'保持其他条件相同再比较。',misconception:'同时改变布的大小和风。',why:'只改变一个条件才能归因。'}))},
    narrator:{lines:[
      {index:0,focus:'常温下',say:'常温下水会慢慢变成水蒸气。你可以想想，布变干时水去了哪里？'},
      {index:1,focus:'风把',say:'风把湿布旁边的空气换掉，水汽更容易离开。要是空气已经很潮，会怎样？'},
      {index:2,focus:'布的大小',say:'布的大小要保持相同才适合直接比较。还有哪一个条件也应保持一样？'},
    ]},
    expedition:{review:'换一种材料，你会用哪两条记录判断？',encounters:[
      {site:21,question:'两块同样湿的布，哪一块会先干？',clue:'先找出除了有无风以外的相同条件。'},
      {site:8,question:'如果布的大小不同，还能归因于风吗？',clue:'把容易混淆的条件单独列出来。'},
      {site:10,question:'你会怎样复核刚才的比较？',clue:'回看哪一个条件只改变了一处。'},
    ]},
    'review-field':input=>({issue:'',answers:input.cards.map(c=>c.includes('布')?0:1)}),
    review:{issues:[]},'review-stations-1':{issues:[]},'review-guide':{issues:[]},
    'model-design':{kind:'cases',title:'检查对照条件',context:'假设同一批布料，哪些记录可以直接比较？',
      cases:['只换风速','同时升温','又换了布料'].map((condition,i)=>({label:'样本'+i,condition,
        outcome:i?'还缺对照':'可以比较',alternative:i?'可以比较':'还缺对照',why:'只比较风速时其余条件应一致。'}))},
    'model-trial':({student})=>({answers:student.conditions.map(({A},i)=>A===(i?'还缺对照':'可以比较')?'A':'B'),issue:''}),
    'model-fit':{target:'比较条件',observed:'比较不同记录',issue:''},
  };
  const requests=[];
  const run=()=>designPlayableLesson(input,{
    duration,useLlm:true,modelLed:true,expedition:true,progress,
    call:async({agentId,user,reasoningEffort,timeoutMs,signal})=>{
      const data=JSON.parse(user.split('\n')[0].slice(3));
      requests.push({id:agentId,data,user,reasoningEffort,timeoutMs});
      if(beforeReply) await beforeReply(agentId,signal);
      const response=responses[agentId];
      return {model:'stub-model',data:typeof response==='function'?response(data):response,usage:{prompt_tokens:1,completion_tokens:1}};
    },
  });
  return {run,responses,requests,input};
}

function concurrency(t,value) {
  const saved=process.env.COURSE_AGENT_CONCURRENCY;
  const set=limit=>{
    if(limit==null) delete process.env.COURSE_AGENT_CONCURRENCY;
    else process.env.COURSE_AGENT_CONCURRENCY=String(limit);
  };
  set(value);
  t.after(()=>set(saved));
  return set;
}

test('并发配置限制在每门课 1 到 6 个请求，取消当前课不会影响另一门课',async t=>{
  const set=concurrency(t);
  for(const [value,expected] of [[-2,1],['invalid',4],[30,6]]) {
    set(value);
    const queue=createAgentQueue(),other=createAgentQueue();
    const slots=[];
    const requests=Array.from({length:8},async()=>{
      const release=await queue.acquire();
      if(release) slots.push(release);
    });
    await nextTurn();
    assert.equal(slots.length,expected);
    queue.cancel();
    await Promise.all(requests);
    for(const release of slots) release();
    assert.equal(slots.length,expected);
    assert.equal(await queue.acquire(),null);
    assert(!other.signal.aborted);
    const release=await other.acquire();
    release();
  }
});

test('首题先返回即可设计和试做现场任务，站点慢时仍能建模，向导等全部复核',async t=>{
  concurrency(t,4);
  const hold=new Map();
  const held=['teacher','stations','model-trial','illustrator','review-stations-1'];
  const {run,responses,requests}=teamFixture({
    beforeReply:id=>held.includes(id) ? new Promise(resolve=>hold.set(id,resolve)) : null,
  });
  responses.director.drawing='描绘两块大小一致的湿布，突出对照条件。';
  responses.illustrator=()=>{throw Object.assign(Error('offline'),{code:'connection_failed'});};
  const asked=id=>requests.find(r=>r.id===id);
  const done=run();
  await nextTurn();
  assert.equal(asked('field-game').data.firstQuestion,responses.check.prompt);
  assert(asked('review-field') && asked('review'));
  assert.deepEqual(asked('review').data.candidates.check,responses.check);
  assert(!asked('stations') && !asked('narrator'));
  hold.get('teacher')();
  await nextTurn();
  assert.equal(asked('stations').data.example,responses.teacher.example);
  assert.equal(asked('illustrator').data.pages[0].example,responses.narrator.lines[2].say);
  assert(asked('model-trial') && asked('model-fit'));
  assert(!asked('review-stations-1') && !asked('expedition'));
  hold.get('stations')();
  hold.get('model-trial')();
  hold.get('illustrator')();
  await nextTurn();
  assert(asked('review-stations-1') && !asked('expedition'));
  hold.get('review-stations-1')();
  const lesson=await done;
  assert.equal(lesson.agents.find(a=>a.id==='illustrator').status,'skipped');
  assert.equal(lesson.studio.visual,undefined);
  assert.equal(asked('expedition').data.mission,lesson.practice.prompt);
  assert.equal(lesson.agents.some(a=>a.status==='running'),false);
});

test('整堂课共用请求上限，串行与并行得到相同课件和用量',async t=>{
  const set=concurrency(t);
  let serial;
  for(const cap of [1,2,undefined]) {
    set(cap);
    let active=0,peak=0;
    const {run,responses}=teamFixture({beforeReply:async()=>{
      peak=Math.max(peak,++active);
      await nextTurn();
      active--;
    }});
    responses.director.drawing='描绘两块大小一致的湿布，突出对照条件。';
    responses.illustrator={pictures:[]};
    const {calls,agents,...lesson}=await run();
    assert.equal(peak,cap || 4);
    assert.equal(active,0);
    assert.equal(agents.some(a=>a.status==='running'),false);
    assert.equal(calls.length,15);
    assert.deepEqual(lesson.usage,{inputTokens:15,outputTokens:15});
    if(cap===1) serial=lesson;
    else assert.deepEqual(lesson,serial);
  }
});

test('短时限流后整课降低并发且只重发受影响请求，长冷却不继续请求',async t=>{
  concurrency(t,4);
  let slow=false,active=0,peak=0;
  const {run,requests}=teamFixture({beforeReply:async id=>{
    if(!slow && id==='check') {
      slow=true;
      throw Object.assign(Error('HTTP 429'),{upstreamStatus:429,retryAfter:'0'});
    }
    if(slow) {
      peak=Math.max(peak,++active);
      await nextTurn();
      active--;
    }
  }});
  const lesson=await run();
  assert.equal(peak,2);
  assert.equal(requests.filter(r=>r.id==='teacher').length,1);
  const checks=requests.filter(r=>r.id==='check');
  assert.equal(checks.length,2);
  assert.deepEqual(checks[0],checks[1]);
  assert.equal(lesson.agents.find(a=>a.id==='check').attempts,2);
  assert.equal(lesson.calls.filter(c=>c.status==='unavailable').length,1);
  assert.equal(lesson.usage.inputTokens,lesson.calls.length-1);
  const blocked=teamFixture({beforeReply:()=>{
    throw Object.assign(Error('HTTP 429'),{upstreamStatus:429,retryAfter:'120'});
  }});
  await assert.rejects(blocked.run,{code:'model_stage_incomplete'});
  assert.deepEqual(blocked.requests.map(r=>r.id),['director']);
});

test('必需复核失败会中止并行请求，保留原始失败原因并停止更新进度',async t=>{
  concurrency(t,4);
  let cancelled=false;
  const progress=[];
  const {run,responses,requests}=teamFixture({
    progress:rows=>progress.push(rows),
    beforeReply:(id,signal)=>{
      if(id==='review-stations-1') return nextTurn();
      if(id==='model-design') return new Promise((resolve,reject)=>{
        signal.addEventListener('abort',()=>{cancelled=true;reject(signal.reason);},{once:true});
      });
    },
  });
  delete responses['review-stations-1'];
  await assert.rejects(run,{code:'model_stage_incomplete',message:/站点题审校员/});
  assert(cancelled);
  assert(!requests.some(r=>['model-trial','model-fit','expedition'].includes(r.id)));
  assert(!progress.at(-1).some(a=>a.status==='running'));
  const count=progress.length;
  await nextTurn();
  assert.equal(progress.length,count);
});

test('长课跨批乱序返回时按原编号去重，修订单独复核，不覆盖已通过的站点题',async t=>{
  concurrency(t,30);
  const hold=new Map();
  const {run,input,responses,requests}=teamFixture({
    duration:45,beforeReply:id=>['stations','narrator','review-stations-1-recheck'].includes(id)
      ? new Promise(resolve=>hold.set(id,resolve)) : null,
  });
  const extra=['布料','温度','湿度'];
  for(const [i,title] of extra.entries()) input.topics.push({title,knowledgePointId:'kp.'+(3+i),
    sourceReferences:[{quote:'比较时要保持'+title+'相同。'}]});
  const task=(index,question)=>({...responses.stations.tasks[0],index,question});
  const line=(index,focus)=>({index,focus,say:'比较之前，先想想'+focus+'改变时会有什么影响？'});
  responses.stations.tasks.push(task(3,'怎样比较布料？'),task(4,'怎样比较温度？'));
  responses.narrator.lines.push(line(3,'布料'),line(4,'温度'));
  responses['narrator-2']={lines:[line(0,'湿度')]};
  responses['stations-2']={tasks:[task(0,responses.stations.tasks[0].question)]};
  responses['stations-2-repair']={tasks:[task(0,'怎样比较湿度？')]};
  const issue=id=>({id:'point'+id,reason:'条件不足'});
  responses['review-stations-1']={issues:[issue(0),issue(2)]};
  responses['review-stations-2']={issues:[issue(3),issue(5)]};
  responses['stations-revision']={tasks:[task(0,'零号修订'),task(2,'二号修订'),task(3,'三号修订')]};
  responses['stations-revision-batch-2']={tasks:[task(0,'五号修订')]};
  responses['review-stations-1-recheck']={issues:[issue(2)]};
  responses['review-stations-2-recheck']={issues:[]};
  responses['stations-revision-2']={tasks:[task(2,'二号再修订')]};
  responses['review-stations-1-2-recheck']={issues:[]};
  const asked=id=>requests.find(r=>r.id===id);
  const done=run();
  await nextTurn();
  assert(asked('stations-2') && asked('narrator-2'));
  assert(!asked('stations-2-repair'));
  hold.get('narrator')();
  hold.get('stations')();
  await nextTurn();
  assert(asked('review-stations-2-recheck') && !asked('stations-revision-2'));
  assert(!asked('expedition'));
  hold.get('review-stations-1-recheck')();
  const {studio,agents}=await done;
  assert.equal(studio.narration['kp.5'].focus,'湿度');
  assert.equal(asked('stations-2-repair').data.facts[0].title,'湿度');
  assert.deepEqual(Object.keys(asked('review-stations-2-recheck').data.candidates),['point5']);
  assert.equal(asked('stations-revision-2').data.facts[0].rejected.prompt,'二号修订');
  assert.equal(new Set(agents.map(a=>a.id)).size,agents.length);
  assert.deepEqual(Object.values(studio.stationChecks).map(q=>q.prompt),[
    '零号修订',responses.stations.tasks[1].question,'二号再修订','三号修订','怎样比较温度？','五号修订',
  ]);
});

test('只有导演选定画面后才画首站插图，图稿失败不影响已经复核的现场任务',async()=>{
  for(const mode of ['none','valid','invalid']) {
    const {run,responses,requests}=teamFixture();
    if(mode!=='none') responses.director.drawing='描绘两块大小一致的湿布，突出对照条件。';
    responses.illustrator={pictures:[{page:1,title:'对照条件',paths:[
      {fill:'mint',d:'M 40 40 L 120 40 L 120 130 L 40 130 Z'},
      {fill:'mint',d:mode==='invalid'?'<svg/>':'M 180 40 L 260 40 L 260 130 L 180 130 Z'}],
      points:[{label:'布的大小',x:80,y:65,note:'两组要保持同样的大小。'}]}]};
    const lesson=await run();
    assert.equal(lesson.practice.source,'model');
    const calls=requests.filter(r=>r.id==='illustrator');
    assert.equal(calls.length,mode==='none'?0:1);
    if(calls.length) assert.equal(calls[0].data.pages[0].body,facts[2].detail);
    assert.equal(lesson.studio.visual?.title,mode==='valid'?'对照条件':undefined);
    assert(!JSON.stringify(lesson.studio).includes('描绘两块'));
  }
});

test('导演决定首站，经过审校的任务和回访问题贯穿到向导、路线与计划',async()=>{
  const {run,responses,requests}=teamFixture();
  const lesson=await run();
  const plan=lesson.studio.plan;
  assert.equal(lesson.practice.source,'model');
  assert.equal(plan.direction.site,21);
  const mission=responses['field-game'].prompt;
  assert.equal(plan.path.action,mission);
  assert.equal(plan.direction.mission,mission);
  assert.equal(plan.direction.review,responses.expedition.review);
  assert.equal(plan.path.check,plan.direction.review);
  assert.equal(plan.work.prompt,mission);
  assert.equal(lesson.hook,responses.expedition.encounters[0].question);
  const guide=requests.find(r=>r.id==='expedition');
  assert.equal(guide.data.mission,mission);
  assert.equal(guide.data.misstep,responses.director.misstep);
  assert.ok(guide.user.includes('"site":'+guide.data.start));
  assert.match(requests.find(r=>r.id==='review-guide').user,/仅 review 在听完总结后出现/);
  assert.ok(requests.indexOf(guide)>requests.findIndex(r=>r.id==='review-field'));
  assert.ok(!requests.find(r=>r.id==='teacher').user.includes(responses.director.review));
  const route=routeFor(loadShellWorldSpec(),spec,lesson.studio,2);
  assert.deepEqual(route.map(s=>s.index),[21,8]);
  assert.equal(route[0].mission,mission);
  assert.match(route[1].meeting,/知识情报馆/);
  assert.equal(plan.stages.filter(s=>s.action===mission).length,1);
  assert.equal(plan.stages.reduce((v,s)=>v+s.minutes,0),20);
  assert.equal(lesson.practice.interaction.validator,'sort');
  assert.equal(lesson.studio.plan.work.source,'model');
  assert.deepEqual(lesson.agents.filter(a=>/^review/.test(a.id)).map(a=>a.status),['done','done','done','done']);
  assert.equal(lesson.agents.some(a=>['fallback','failed','skipped'].includes(a.status)),false);
});

test('现场盲测看不到答案，独立试做不一致时只重写活动并复审，再把改稿传给向导',async()=>{
  const {run,responses,requests}=teamFixture();
  const trial=responses['review-field'];
  responses['review-field']=input=>({...trial(input),answers:trial(input).answers.reverse()});
  responses['field-revision']={...responses['field-game'],prompt:'把条件一致的假设记录一一配对。'};
  responses['review-field-recheck']=trial;
  responses['review-challenge-recheck']={issues:[]};
  const lesson=await run();
  assert.equal(lesson.studio.plan.direction.mission,responses['field-revision'].prompt);
  assert.equal(requests.find(r=>r.id==='expedition').data.mission,responses['field-revision'].prompt);
  assert.doesNotMatch(JSON.stringify(requests.find(r=>r.id==='review-field').data),/"(why|right|answer|solution)"/);
  assert.match(requests.find(r=>r.id==='field-revision').data.revision.reason,/独立试做/);
  for(const id of ['director','stations','narrator','teacher','expedition','review-field-recheck','review-challenge-recheck'])
    assert.equal(requests.filter(r=>r.id===id).length,1,id);
});

test('多解配对改为逐轮推演，使用新玩法试做，最终向导和计划使用同一道主任务',async()=>{
  const {run,responses,requests}=teamFixture();
  responses['review-field']={issue:'多解'};
  responses['field-revision']={...responses['field-game'],prompt:'核对假设记录，按相同条件配对。'};
  responses['review-field-recheck']={issue:'仍有多种配法'};
  responses['review-challenge-recheck']={issues:[{id:'challenge',reason:'假设条件不完整'}]};
  responses['field-revision-2']={prompt:'根据假设记录，逐轮判断哪些条件相同。',steps:['温度','湿度','面积'].map(k=>({
    text:k+'不同时还能比较吗？',right:'不能',wrong:'能',why:k+'也会影响结果。'}))};
  responses['review-field-2-recheck']=({turns})=>({answers:turns.map(t=>t.options.indexOf('不能')),issue:''});
  responses['review-challenge-2-recheck']={issues:[]};
  const lesson=await run();
  assert.equal(lesson.studio.plan.fieldPlan.mode,'rounds');
  assert.match(requests.find(r=>r.id==='field-revision-2').data.revision.reason,/仍有多种配法 假设条件不完整/);
  assert.equal(lesson.practice.interaction.validator,'field.rounds');
  assert.equal(requests.find(r=>r.id==='expedition').data.mission,lesson.practice.prompt);
  assert.equal(requests.find(r=>r.id==='model-design').data.mission,lesson.practice.prompt);
});

test('现场任务二次修订带回最新审校意见，仍需独立试做和内容复审',async()=>{
  for(const failed of ['','review-field-2-recheck','review-challenge-2-recheck']) {
    const {run,responses,requests}=teamFixture();
    const trial=responses['review-field'];
    responses['review-field']={issue:'材料不足'};
    responses['field-revision']={...responses['field-game'],prompt:'核对假设记录，按相同条件配对。'};
    responses['review-field-recheck']=trial;
    responses['review-challenge-recheck']={issues:[{id:'challenge',reason:'第二组理由无依据'}]};
    responses['field-revision-2']={...responses['field-game'],prompt:'把湿度一致的假设记录一一配对。'};
    responses['review-field-2-recheck']=trial;
    responses['review-challenge-2-recheck']={issues:[]};
    if(failed) {
      delete responses[failed];
      await assert.rejects(run,{code:'model_stage_incomplete'});
      assert.ok(!requests.some(r=>r.id==='expedition'));
    } else {
      const lesson=await run();
      assert.equal(lesson.studio.plan.direction.mission,responses['field-revision-2'].prompt);
      assert.equal(requests.find(r=>r.id==='field-revision-2').data.revision.reason,'第二组理由无依据');
      assert.equal(requests.filter(r=>r.id==='director').length,1);
    }
  }
});

test('站点复审按原知识点判断证据是否足够，二次修订只传仍未通过的题和最新反馈',async()=>{
  for(const outcome of ['pass','unresolved','missing']) {
    const {run,responses,requests}=teamFixture();
    const first={id:'point0',reason:'第一题缺少条件'};
    const last={id:'point2',reason:'第三题的判断依据不清'};
    const next={id:'point2',reason:'要判断证据是否够用，保留两个不同条件'};
    const edit=(index,question)=>({...responses.stations.tasks[index],question});
    responses['review-stations-1']={issues:[first,last]};
    responses['stations-revision']={tasks:[edit(0,'比较同样大小的湿布时怎样控制条件？'),edit(2,'有风的布更小，能确定是风的作用吗？')]};
    responses['review-stations-1-recheck']={issues:[next]};
    const revised='两块布的面积和通风情况都不一样，这些证据够吗？';
    responses['stations-revision-2']={tasks:[edit(2,revised)]};
    if(outcome!=='missing') responses['review-stations-1-2-recheck']={issues:outcome==='pass'?[]:[next]};
    if(outcome==='pass') {
      const lesson=await run();
      assert.equal(lesson.studio.stationChecks['kp.2'].prompt,revised);
      assert.equal(lesson.studio.stationChecks['kp.0'].prompt,responses['stations-revision'].tasks[0].question);
      assert.equal(lesson.studio.stationChecks['kp.1'].prompt,responses.stations.tasks[1].question);
      assert.equal(lesson.agents.some(a=>a.status==='failed'),false);
    } else {
      await assert.rejects(run,{code:'model_stage_incomplete'});
      assert.ok(!requests.some(r=>r.id==='expedition'));
    }
    const second=requests.find(r=>r.id==='stations-revision-2').data;
    assert.deepEqual(second.facts.map(f=>f.index),[2]);
    assert.equal(second.facts[0].reason,next.reason);
    assert.equal(second.facts[0].rejected.prompt,responses['stations-revision'].tasks[1].question);
    const review=requests.find(r=>r.id==='review-stations-1-2-recheck');
    assert.deepEqual(Object.keys(review.data.candidates),['point2']);
    assert.equal(review.data.facts[0].index,2);
    assert.ok(!('goal' in review.data));
    assert.match(review.user,/证据够不够/);
  }
});

test('向导审校只修订退回的对话，拒绝越权改写或复审仍不合格的内容',async()=>{
  for(const error of ['','extra','unresolved','missing']) {
    const {run,responses,requests}=teamFixture();
    const text='两块一样湿的布只改变有无风，哪块会先干？';
    const issue={id:'visit0',reason:'没有给出两块布分别处于什么环境。'};
    responses['review-guide']={issues:[issue]};
    const revision={id:issue.id,question:text,clue:responses.expedition.encounters[0].clue};
    responses['expedition-revision']={changes:[revision]};
    responses['review-guide-recheck']={issues:[]};
    if(error==='extra') responses['expedition-revision'].changes.push({id:'review',question:'擅自改写回访？'});
    if(error==='unresolved') {
      responses['review-guide-recheck']={issues:[issue]};
      responses['expedition-revision-2']={changes:[{...revision,clue:'你可以先留意房间里有没有风。'}]};
      responses['review-guide-2-recheck']={issues:[issue]};
    }
    if(error==='missing') delete responses['review-guide'];
    if(error) {
      await assert.rejects(run,{code:'model_stage_incomplete'});
      if(error==='unresolved') {
        const retry=requests.find(r=>r.id==='expedition-revision-2');
        assert.deepEqual(Object.keys(retry.data.lines),['visit0']);
        assert.equal(retry.data.lines.visit0.question,text);
        assert.match(retry.user,/重新选一个更简单的例子/);
      }
      continue;
    }
    const lesson=await run();
    const {encounters,review}=responses.expedition;
    assert.deepEqual(lesson.studio.encounters,[{...encounters[0],question:text},...encounters.slice(1)]);
    assert.equal(lesson.hook,text);
    assert.equal(lesson.studio.plan.direction.review,review);
    assert.deepEqual(requests.find(x=>x.id==='expedition-revision').data.defects,{visit0:issue.reason});
    assert.deepEqual(requests.find(x=>x.id==='review-guide-recheck').data.candidates,
      {visit0:{question:text,clue:revision.clue}});
    assert.equal(requests.filter(x=>x.id==='field-game').length,1);
  }
});

test('静态回访不得假称学生已经作答，即使模型审校漏报也交回向导单独改写',async()=>{
  const {run,requests,responses}=teamFixture();
  const question='如果你说有风的布一定先干，还要先检查什么？';
  responses.expedition.review='你说有风的布先干，那要看什么证据？';
  responses['expedition-revision']={changes:[{id:'review',question}]};
  responses['review-guide-recheck']={issues:[]};
  const result=await run();
  const edit=requests.find(r=>r.id==='expedition-revision').data;
  assert.deepEqual(Object.keys(edit.defects),['review']);
  assert.ok(!('firstQuestion' in edit) && !('example' in edit));
  assert.equal(requests.find(r=>r.id==='review-guide-recheck').data.firstQuestion,responses.check.prompt);
  assert.match(edit.defects.review,/没有学生作答记录/);
  assert.deepEqual(result.studio.encounters,responses.expedition.encounters);
  assert.equal(result.studio.plan.direction.review,question);
});

test('听辨题不另设教室，退回场地冲突时只重做当前任务并同步实际起音',async()=>{
  const {run,input,requests,responses}=teamFixture();
  input.courseName='小学音乐，怎么听出四拍节奏里哪一拍停顿，并把听到的鼓点还原出来？';
  responses.director.method='procedure-motion';
  responses.director.site=3;
  responses.director.mission='听鼓声，把四拍里每一拍的起音点亮。';
  const beats=[1,1,0,1];
  const prompt='先听四拍鼓声，点亮起音格，再试听一次。';
  let count=0;
  responses['field-game']=()=>({prompt:++count===1?'到音乐教室，'+prompt:prompt,beats});
  responses['review-field']={issue:''};
  const draft=responses.expedition;
  responses.expedition=({options})=>({...draft,encounters:draft.encounters.map((s,i)=>({...s,site:options[i].site}))});
  const result=await run();
  assert.equal(count,2);
  assert.equal(requests.filter(r=>r.id==='director').length,1);
  assert.match(requests.filter(r=>r.id==='field-game')[1].user,/去掉地点名称/);
  assert.equal(result.studio.plan.direction.mission,prompt);
  assert.deepEqual(result.practice.interaction.params.beats,beats);
});

test('教具试做不接收回访草稿，预测前泄露读数的讲解定点改写，保留总结',async()=>{
  const {run,input,requests,responses}=teamFixture();
  input.courseName='太阳高度角如何改变竖杆的影长？';
  responses.director.method='experiment-trend';
  responses.director.mission='调节太阳高度角比较三组影长。';
  responses.director.drawing='画出竖杆和投影的位置。';
  responses.illustrator={pictures:[]};
  responses['field-game']={prompt:'先预测，再只改变太阳高度角，比较三组影长读数。'};
  responses['review-field']={issue:''};
  const draft=responses.expedition;
  responses.expedition=({options})=>({...draft,encounters:draft.encounters.map((s,i)=>({...s,site:options[i].site}))});
  responses.review={issues:[{id:'example',reason:'给出了模拟结果'},{id:'line2',reason:'提前给出趋势'}]};
  const example='想想怎样公平比较，只改变一个量。';
  const say='布的大小属于比较条件，先想想哪些条件应保持不变。';
  responses['clues-revision']={changes:[{id:'example',say:example},{id:'line2',say,focus:'布的大小'}]};
  responses['review-example-recheck']={issues:[]};
  const result=await run();
  const req=id=>requests.find(x=>x.id===id).data;
  assert.ok(req('director').interactiveMethods.includes('experiment-trend'));
  assert.equal(req('review-field').instrument.model,'sun-angle');
  assert.ok(!Object.hasOwn(req('review-field'),'review'));
  assert.ok(!Object.hasOwn(req('field-game').instrument,'prompt'));
  assert.equal(result.practice.interaction.validator,'experiment.comparison');
  assert.equal(result.studio.narration['kp.2'].speech,say);
  assert.equal(result.studio.narration['kp.0'].speech,responses.narrator.lines[0].say);
  assert.deepEqual(req('review-example-recheck').candidates,{example,line2:say});
  assert.equal(req('expedition').example,example);
  assert.equal(req('illustrator').pages[0].example,say);
  assert.deepEqual(result.studio.summary,responses.teacher.summary);
});

function temporaryCourse(t,topic) {
  const out=fs.mkdtempSync(path.join(os.tmpdir(),'hewang-agents-'));
  t.after(()=>fs.rmSync(out,{recursive:true,force:true}));
  const input=path.join(out,'topic.txt');
  fs.writeFileSync(input,topic);
  return {input,out};
}

test('严格模式在无法定位提纲更正时停止，逐岗审查只写本地文件',async t=>{
  const args=temporaryCourse(t,spec.courseName);
  const calls=[];
  const call=async({agentId})=>{
    calls.push(agentId);
    return {model:'stub',data:agentId==='outline'
      ?{subject:'小学科学',concepts:facts.map(f=>({title:f.title,explanation:f.detail}))}
      :{corrections:[{index:1,before:'不存在的原文片段',after:'替换片段',reason:'原文无法定位'}]}};
  };
  await assert.rejects(runPipeline(args,{topicOnly:true,expedition:true,makePlayable:true,useLlm:true,requireModel:true,auditAgents:true,call}),
    {code:'model_stage_incomplete',message:/学科校对/});
  assert.deepEqual(calls,['outline','outline-review','outline-review']);
  const read=name=>JSON.parse(fs.readFileSync(path.join(args.out,name+'.json'),'utf8'));
  const trace=read('agent-outputs');
  assert.deepEqual(trace.map(r=>r.id),calls);
  assert.equal(trace.at(-1).attempt,2);
  assert.match(trace.at(-1).prompt.user,/重新核对/);
  assert.equal(read('agents').at(-1).status,'failed');
  assert.doesNotMatch(JSON.stringify(read('agents')),/不存在的原文片段|重新核对/);
  assert.equal(fs.existsSync(path.join(args.out,'playable-lesson.json')),false);
});

test('内置主题遇到断线，AI 模式拒绝替代，混合模式可使用本地材料',async t=>{
  const args=temporaryCourse(t,'摆长如何影响单摆周期');
  const opts={topicOnly:true,expedition:true,makePlayable:true,useLlm:true,
    call:async()=>{throw Object.assign(new Error('offline'),{code:'connection_failed'});}};
  await assert.rejects(runPipeline(args,{...opts,requireModel:true}),{code:'model_outline_failed'});
  const {parseReport}=await runPipeline(args,opts);
  assert.equal(parseReport.usableForWorldGeneration,true);
  assert.equal(parseReport.llmUsed,false);
  assert.equal(parseReport.teaching.source,'material');
  assert.equal(fs.existsSync(path.join(args.out,'agent-outputs.json')),false);
});

test('补讲仍误引高亮时只使用原文与已生成对话的公共词，不编造讲稿',async()=>{
  for(const shared of [true,false]) {
    const {run,responses}=teamFixture();
    const say=shared?'请看湿布边上的水汽，风能把这些水汽带离吗？':'请看桌子前方一棵开满花的大树。';
    const line={index:1,focus:'不存在的短语',say};
    responses.narrator.lines[1]=line;
    responses['narrator-repair']={lines:[line]};
    if(!shared) {
      await assert.rejects(run,{code:'model_stage_incomplete',message:/NPC/});
      continue;
    }
    const cue=(await run()).studio.narration['kp.1'];
    assert.equal(cue.speech,say);
    assert.equal(cue.focus,'水汽');
  }
});

test('严格模式只补讲稿中缺失的高光，外语站点选项超出限制时保留整句或补写',async()=>{
  const {run,responses,requests}=teamFixture();
  const original=responses.narrator.lines[1];
  responses.narrator.lines[1]={...original,focus:'空气换掉',say:'这个讲解没有包含该条指定的高光。'};
  responses['narrator-repair']={lines:[original]};
  const tasks=responses.stations.tasks;
  tasks[0].correct='x'.repeat(93)+' end.';
  responses['stations-repair']={tasks:[{...tasks[2]}]};
  tasks[2].correct='x'.repeat(200);
  const {studio}=await run();
  assert.equal(studio.narration['kp.1'].focus,original.focus);
  assert.ok(studio.stationChecks['kp.0'].options.includes(tasks[0].correct));
  assert.deepEqual(requests.find(r=>r.id==='narrator-repair').data.facts.map(f=>f.index),[1]);
  assert.deepEqual(requests.find(r=>r.id==='stations-repair').data.facts.map(f=>f.index),[2]);
});

test('必需审校失效或复审仍有歧义时拒绝发布，向导不接收缺陷题目',async()=>{
  for(const key of ['review','review-field','review-stations-1','review-field-recheck']) {
    const {run,responses,requests}=teamFixture();
    if(key==='review-field-recheck') {
      responses['review-field']={answers:[],issue:'两项都成立'};
      responses['field-revision']={...responses['field-game'],prompt:'重新核对条件后配对。'};
      responses[key]={answers:[],issue:'仍然多解'};
    } else delete responses[key];
    await assert.rejects(run,{code:'model_stage_incomplete'});
    assert.ok(!requests.some(r=>r.id==='expedition'));
  }
});

test('超时只重试当前岗位，越界审校只重查合法候选项，两者的提示相互独立',async()=>{
  const {run,responses,requests}=teamFixture();
  let reviewCount=0,guideCount=0;
  responses.review=()=>({issues:reviewCount++?[]:[{id:'facts[0].detail',reason:'修改参考资料'}]});
  responses['review-guide']=()=>{
    if(!guideCount++) throw Object.assign(new Error('slow'),{code:'timeout'});
    return {issues:[]};
  };
  const result=await run();
  const attempted=key=>requests.filter(r=>r.id===key);
  assert.equal(attempted('review').length,2);
  assert.match(attempted('review')[1].user,/只允许这些键名/);
  assert.doesNotMatch(attempted('review')[1].user,/连接超时/);
  const guideChecks=attempted('review-guide');
  assert.equal(guideChecks.length,2);
  assert.deepEqual(guideChecks[0].data,guideChecks[1].data);
  assert.match(guideChecks[1].user,/连接超时/);
  assert.doesNotMatch(guideChecks[1].user,/上次未通过校验/);
  assert.equal(guideChecks[1].reasoningEffort,'low');
  assert.ok(guideChecks[1].timeoutMs>guideChecks[0].timeoutMs);
  for(const key of ['teacher','check','director','field-game','expedition']) assert.equal(attempted(key).length,1);
  assert.equal(result.agents.find(a=>a.id==='review-guide').status,'done');
});

test('盲测使用真实排序及选项顺序，拒绝超范围、重复和错误解',()=>{
  const steps=['A','B','C'].map(k=>({text:k,right:'ok'+k,wrong:'no'+k,why:'reason'+k}));
  for(const mode of ['order','rounds','sort']) {
    const trial=fieldTrial({mode,modelLed:true},{prompt:'task',steps,categories:['x','y'],cards:steps.map((s,i)=>({...s,category:i%2}))});
    const answers=mode==='order'?steps.map(s=>trial.student.cards.indexOf(s.text)):mode==='rounds'?
      trial.student.turns.map(t=>t.options.indexOf('ok'+t.text)):[0,1,0];
    assert.deepEqual(trial.read({answers,issue:''}),{issue:''});
    assert.equal(trial.read({answers:[3,1,0],issue:''}),null);
    if(mode==='order') assert.equal(trial.read({answers:[1,1,2],issue:''}),null);
    const wrong=[...answers];
    if(mode==='order') wrong.reverse();
    else wrong[0]=1-wrong[0];
    assert.match(trial.read({answers:wrong,issue:''}).issue,/不一致/);
  }
});
