import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generate, listWorldShells } from '../lib/pipeline.mjs';
import { prepareTopic } from '../course/topic-material.mjs';
import { designPlayableLesson } from '../course/playable-lesson.mjs';
import { readQuiz } from '../course/teaching-team.mjs';
import { loadShellWorldSpec, SHELL_BUNDLE_PATH } from '../flow/shell-binder.mjs';
import { answerText, tutorReply } from '../../../world-design-app/lib/ai-course/tutor.js';
import { searchSteps, measurement, ranges, modelQuiz } from '../../../world-design-app/public/classroom-models.js';
import { drawLab } from '../../../world-design-app/public/classroom-lab.js';

const courseName = '二分查找的适用条件与区间更新';
const facts = [
  ['二分查找的有序性前提','对升序数组，可以比较中点和目标值，确定排除方向。'],
  ['单调性与二段性判定条件','一般情况下，判定结果可以在分界点的一侧全为真，另一侧全为假。'],
  ['闭区间与半开区间的写法','区分右端点是否属于搜索范围，选择合适的边界更新规则。'],
  ['中点计算与溢出防范','计算中点时，先算区间长度的一半再加左端点，可以避免非负下标直接相加溢出。'],
  ['边界收缩的正确性维护','分析中点与目标值的大小，保证区间每次严格收缩且不会丢掉可能的解。'],
];
const spec = { courseName, topics:facts.map(([title,quote],i)=>({
  title, knowledgePointId:'kp.'+i,sourceReferences:[{quote}],
})) };
const quiz = {
  prompt:'如何先排除一部分候选值？', options:['分组','掷骰子','与中点比较'], answer:2,
  hint:'先利用顺序。', feedback:['分组并未排除候选。','随机操作缺少保证。','比较之后可以排除一侧。'],
};
const material = ['# '+courseName, '学科：计算机科学', '课时：45 分钟', '## 第1章 主题讲解与应用',
  ...facts.map(([heading,body],i)=>`### 1.${i+1} ${heading}\n\n- ${body}`)].join('\n\n');

test('补齐提纲只要求缺少的知识点，保留已经通过的内容', async t=>{
  const requests = [];
  t.mock.method(globalThis,'fetch', async (_,opts)=>{
    const user = JSON.parse(opts.body).messages.at(-1).content;
    requests.push(user);
    const rows = requests.length === 1 ? [facts[0],facts[0],facts[1]] : [facts[2]];
    const concepts = rows.map(([title,explanation])=>({title,explanation}));
    return Response.json({model:'test',choices:[{message:{content:JSON.stringify({subject:'计算机',concepts})}}],
      usage:{prompt_tokens:40,completion_tokens:30}});
  });
  const r = await prepareTopic(courseName,{useLlm:true,duration:20});
  assert.equal(requests.length,2);
  assert.match(requests[1],/输出 1 个/);
  assert.equal(r.text.match(/^### /gm).length,3);
  assert.deepEqual(r.llm.usage,{inputTokens:80,outputTokens:60});
});

test('并发有上限，只重试损坏的岗位，其他结果原样保留，迁移题得到首题和例题',async t=>{
  const saved = process.env.COURSE_AGENT_CONCURRENCY;
  process.env.COURSE_AGENT_CONCURRENCY = '2';
  t.after(()=>{ if (saved === undefined) delete process.env.COURSE_AGENT_CONCURRENCY; else process.env.COURSE_AGENT_CONCURRENCY=saved; });
  let active = 0, peak = 0, coachInput = '';
  const count = {};
  const responses = {
    课程导演:{title:'查找',hook:'怎样缩小范围？',goal:'能更新区间',building:'工坊',station:'查找台'},
    主讲教师:{explanation:['先看有序性','再选闭区间'],summary:['检查边界','注意终止条件'],example:'在有序数据中定位目标值。'},
    随堂测验员:quiz,
    地图任务设计师:{tasks:[{index:2,question:'右端点包含在内吗？',correct:'闭区间包含',misconception:'闭区间不含',why:'两端均取到'}]},
    迁移教练:{...quiz,prompt:'如果数据顺序未知呢？',remedy:'先想一下字典的排列顺序。'},
    课堂审校员:{issues:[]},
  };
  const progress=[];
  const plan = await designPlayableLesson(spec,{duration:45,useLlm:true,progress:rows=>progress.push(rows),
    call:async ({system,user})=>{
      const name=system.match(/你是(.+?)。/)[1];
      count[name]=(count[name]||0)+1;
      active++;
      peak=Math.max(peak,active);
      await new Promise(r=>setTimeout(r,4));
      active--;
      if(name==='迁移教练') coachInput=user;
      return {model:'test',data:responses[name] || {cards:[]},usage:{prompt_tokens:10,completion_tokens:20}};
    }});
  assert.equal(peak,2);
  assert.equal(count.游戏设计师,2);
  assert.equal(count.主讲教师,1);
  assert.equal(count.演示设计师,undefined);
  assert(coachInput.includes(quiz.prompt) && coachInput.includes(responses.主讲教师.example));
  assert.equal(plan.studio.stationChecks['kp.2'].prompt,'右端点包含在内吗？');
  assert(plan.studio.stationChecks['kp.4'].prompt.includes(facts[4][1]));
  assert.equal(plan.studio.game.cards.length,4);
  assert.equal(plan.agents.find(a=>a.id==='game').status,'fallback');
  assert.equal(progress[0][0].status,'running');
  assert.equal(progress.at(-1).some(a=>a.status==='running'),false);
  assert.equal(plan.usage.inputTokens,plan.calls.length*10);
});

test('网关断连后停止发请求，已有材料可独立构成课堂',async ()=>{
  let calls=0;
  const p=await designPlayableLesson({...spec,courseName:'材料分析'},{useLlm:true,duration:20,
    call:async()=>{ calls++; throw Object.assign(Error('unavailable'),{code:'connection_failed'}); }});
  assert.equal(calls,1);
  assert.equal(p.source,'material');
  assert.equal(p.studio.lab.kind,'cases');
  assert.equal(p.studio.lab.trials.length,3);
  assert.equal(p.studio.quizzes.length,2);
  assert(p.studio.game.cards.every(c=>p.studio.game.categories[c.category]));
});

test('审校发现歧义后仅替换问题项，带理由重新设计思想实验',async()=>{
  const lab = value => ({title:'辨析',variable:'描述方式',controls:'同一场景',trials:[1,2,3].map(i=>({
    value:value+i,result:'归类'+i,reason:'解释'+i,
  }))});
  const responses = {
    随堂测验员:quiz,探究设计师:lab('抽象描述'),
    课堂审校员:{issues:[{id:'lab',reason:'需要补充完整情境'},{id:'check',reason:'选项存在歧义'}]},
    探究修订员:lab('完整情境'),
  };
  let revision;
  const plan = await designPlayableLesson({...spec,courseName:'修辞表达'}, {duration:20,useLlm:true,call:async({system,user})=>{
    const name=system.match(/你是(.+?)。/)[1];
    if (name === '探究修订员') revision=user;
    return {data:responses[name]};
  }});
  assert.match(revision,/需要补充完整情境/);
  assert.equal(plan.studio.lab.trials[0].value,'完整情境1');
  assert.notEqual(plan.studio.quizzes[0].prompt,quiz.prompt);
  assert.deepEqual(plan.agents.find(r=>r.id==='review').revisions,['lab','check']);
});

test('助教可接收纯文本，坏题、越界答案及重复选项不可用于判分',async()=>{
  assert.equal(answerText({raw:'## 先**比较**中点'}),'先比较中点');
  assert.equal(answerText({raw:'{"reply":"截断'}),'');
  assert.equal(readQuiz({...quiz,answer:3}),null);
  assert.equal(readQuiz({...quiz,options:['A','B','A']}),null);
  assert.equal(readQuiz({...quiz,feedback:'ABC'}),null);
  assert.deepEqual(readQuiz({quiz}),quiz);
  const result=await tutorReply({facts:[],quizzes:[quiz]},{mode:'practice',question:'加练'},async()=>({data:quiz}));
  assert.equal(result,null);
});

test('临场演示优先考虑当前导师的内容，丢失变化条件时不渲染残缺的帧',async()=>{
  const lesson = {facts:[{id:'a',title:'起点'},{id:'b',title:'终点'}],
    itinerary:[{lessonId:'end',title:'终点站',knowledgePointIds:['b']}]};
  const args = {mode:'retell',lessonId:'end',question:'换成坐公交车'};
  const frames = ['上车','换乘','到站'].map(label=>({label,before:'出发',after:'到达',detail:'示例',change:'乘车'}));
  const retold = await tutorReply(lesson,args,async({user})=>{
    assert(user.indexOf('"id":"b"') < user.indexOf('"id":"a"'));
    assert(user.includes(args.question));
    return { data:{frames} };
  });
  assert.deepEqual(retold.frames,frames);
  delete frames[1].after;
  assert.equal(await tutorReply(lesson,args,async()=>({data:{frames}})),null);
});

test('八个实验的动画、边界和计算题可执行，计算加练不依赖模型',async()=>{
  const titles=['摆长如何影响单摆周期','摩擦系数和滑行距离','欧姆定律',courseName,'一次函数','二次函数','矩阵的秩','算术平均数'];
  const seen=new Set();
  for (const title of titles) {
    const local=await prepareTopic(title,{useLlm:false,duration:120});
    assert.equal(local.text.match(/^### /gm).length,7);
    const plan=await designPlayableLesson({...spec,courseName:title},{useLlm:false,duration:20});
    const {lab,frames}=plan.studio;
    assert.equal(lab.kind,'simulation');
    seen.add(lab.model);
    assert(frames.every(f=>Number.isFinite(f.value)));
    const [min,max]=ranges[lab.model];
    for(const v of [min,...lab.values,max]) {
      assert.doesNotMatch(measurement(lab.model,v),/NaN|Infinity/);
      for(const t of [0,0.9,6]) assert.doesNotMatch(drawLab(lab.model,v,t),/NaN|Infinity|undefined/);
    }
    for(let i=0;i<24;i++) {
      const q=modelQuiz(lab,i);
      assert(readQuiz(q),lab.model+' #'+i);
      if(lab.model==='binary') {
        const target=Number(q.prompt.match(/查找 (\d+)/)[1]);
        assert.equal(q.answer,searchSteps(target)[i%2].answer);
      }
    }
    const reply = await tutorReply(plan.studio,{mode:'practice'},()=>assert.fail('不应请求模型'));
    assert(readQuiz(reply.quiz));
  }
  assert.equal(seen.size,8);
  assert.equal(measurement('pendulum-period',1),'2.006 s');
  assert.equal(measurement('ohm-current',3),'2 A');
  assert.deepEqual(searchSteps(13).map(s=>s.mid),[8,12,14,13]);
});

test('河湾地图可承载多目标共享站点，站点间任务、导师和成绩互不覆盖',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'studio-river-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const input=path.join(root,'lesson.md');
  fs.writeFileSync(input,material);
  const original=fs.readFileSync(SHELL_BUNDLE_PATH);
  const result=generate(input,{out:path.join(root,'out'),worldShell:'shell.hewang',mode:'deterministic',template:'tpl.nexus'});
  assert.equal(result.ok,true,JSON.stringify(result.error));
  assert.equal(result.aiUsed,false);
  assert.equal(result.coverage.bound,5);
  assert.equal(result.geometryHash,listWorldShells().shells.find(s=>s.shellId==='shell.hewang').geometryHash);
  const {worldSpec:w}=JSON.parse(fs.readFileSync(result.bundlePath));
  const {studio,lessons}=w.extensions.teaching;
  assert.deepEqual(w.extensions.shell,loadShellWorldSpec().extensions.shell);
  assert.equal(new Set(w.paths.map(p=>p.pathId)).size,w.paths.length);
  for (const p of loadShellWorldSpec().paths) assert.deepEqual(w.paths.find(x=>x.pathId===p.pathId),p);
  for (const r of w.regions) assert.equal(new Set(r.connections.map(c=>c.via+'-'+c.to)).size,r.connections.length);
  assert.deepEqual(fs.readFileSync(SHELL_BUNDLE_PATH),original);
  assert.equal(studio.lab.model,'binary');
  assert.equal(studio.allowTutor,false);
  assert.equal(studio.facts.length,5);
  assert(lessons.length>=2);
  assert.equal(studio.itinerary.length,lessons.length);
  assert(w.learningMappings.length>lessons.length,'需要覆盖同一站点多个评估目标的情形');
  assert.deepEqual(lessons.map(l=>l.lessonId),lessons.map(l=>l.lessonId).sort());
  for(const key of ['lessonId','questId','activityId','evidenceId','teacher']) {
    assert.equal(new Set(studio.itinerary.map(s=>s[key])).size,lessons.length,key);
  }
  for(const m of w.learningMappings) {
    const stop=studio.itinerary.find(s=>s.activityId===m.activityIds[0]);
    assert.equal(w.assessmentPlan.find(a=>a.assessmentId===m.assessmentId).evidenceId,stop.evidenceId);
    assert(w.quests.some(q=>q.questId===stop.questId && q.activityIds.includes(stop.activityId)));
    const activity=w.activities.find(a=>a.activityId===stop.activityId);
    assert.equal(activity.evidence.evidenceId,stop.evidenceId);
    if (activity.type==='choice') assert.equal(activity.interaction.params.prompt,studio.stationChecks[activity.knowledgePointId].prompt);
  }
});
