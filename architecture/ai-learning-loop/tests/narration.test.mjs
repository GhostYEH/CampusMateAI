import test from 'node:test';
import assert from 'node:assert/strict';
import { readNarration } from '../course/teaching-team.mjs';
import { speechClip } from '../../../world-design-app/lib/ai-course/speech.js';
import { spokenText, sentences, preferences } from '../../../world-design-app/public/lesson-speech.js';
import { lecturePages, demoCues, taskFor, dialoguePage, missionHint, reviewFor, mapProgress } from '../../../world-design-app/public/lesson-script.js';
import { drawLab } from '../../../world-design-app/public/classroom-lab.js';

const facts=[
  {id:'k1',title:'电流的大小',detail:'可用 I=U/R 计算电流。'},
  {id:'k2',title:'电阻',detail:'电压不变时，电阻变大，电流变小。'},
];
const say='看图里的电源和电阻，想一想电流表的读数。';
const studio={facts,goal:'学生能解释电流的变化。',hook:'读数会怎么变？',
  explanation:['电源电压相同。'],example:'把电阻翻倍。再读电流表。',quizzes:[{answer:0},{answer:1}],
  lab:{kind:'simulation',model:'ohm-current',variable:'电阻',observable:'电流',inputUnit:'Ω',values:[3,6,12]},
  frames:[{value:3},{value:6},{value:12}],itinerary:[
    {lessonId:'main',teacher:'阿禾',location:'实验台',title:'电阻'},
    {lessonId:'other',teacher:'小卷',location:'二号台',title:'电流'},
  ]};
const tabs=['intro','demo','quiz','lab','game','review','recap'];
const context={lesson:studio,tabs,state:{done:['intro','demo'],runs:{}},quizIndex:0};
const steps=[
  {kind:'introduction',pages:['为什么？']},
  {kind:'concept',pages:['看公式。','再来试试。']},
  {kind:'knowledge_check',prompt:'电阻如何改变？',hints:['考虑固定条件。']},
  {kind:'application',guidance:'请按地图提示前往实验台。'},
  {kind:'summary',points:['第一点。','第二点。']},
];
const spec={studio,lessons:[{lessonId:'main',steps}]};
const live={worldId:'world.demo',lessonId:'main',pageIndex:0,dialogueOpen:true};
const dialogue=(i,extra={})=>dialoguePage(spec,{...live,stepIndex:i,stepKind:steps[i].kind,...extra});

test('讲解员只能给已知知识点写讲稿，高光必须出自原文',()=>{
  const data=readNarration({lines:[{index:1,say,focus:'并不存在'},{index:0,say,focus:'I=U/R'}]},facts);
  assert.equal(data.k1.focus,'I=U/R');
  assert.equal(data.k2.focus,'');
  assert.equal(readNarration({lines:[{index:99,say},{index:1,say:'<script>这段内容不应作为课堂讲稿'}]},facts),null);
  assert.equal(readNarration({lines:[{index:0,say:facts[0].detail}]},facts),null);
});
test('新课保留原文并使用口语，旧课和缺稿条目可以听讲',()=>{
  const old=lecturePages(studio);
  const pages=lecturePages({...studio,narration:{k1:{speech:say,focus:'I=U/R'}}});
  assert(old.some(p=>p.tag==='串联'));
  assert.deepEqual(old[0].cues.map(c=>c.target),['hook','goal']);
  assert.equal(pages[1].body,facts[0].detail);
  assert.deepEqual(pages[1].cues[0],{line:say,focus:'I=U/R',target:'concept'});
  assert.equal(pages[2].cues.map(c=>c.line).join(''),facts[1].detail);
  assert.equal(pages.at(-1).tag,'例题');
});
test('分句避免断开代理对和不等号，数学符号、单位、小数可朗读',()=>{
  assert.equal(spokenText('电流 I = U / R'),'电流等于电压除以电阻');
  assert.equal(spokenText('I=6÷12=0.5 A'),'电流等于6除以12等于0点五 安培');
  assert.equal(spokenText('0.05 Ω'),'0点零五 欧姆');
  assert.equal(spokenText('[2, 7)'),'从2到7的左闭右开区间');
  assert.equal(spokenText('x != y'),'x 不等于 y');
  const long='词'.repeat(59)+'🍎'+'看图。'.repeat(22);
  assert.equal(sentences(long).join(''),long);
  assert(sentences(long).every(s=>s.length<=60 && s.isWellFormed()));
  assert.equal(sentences('x!=y。').length,1);
  assert.deepEqual(preferences(),{voice:'Yaoyao',auto:true,rate:1,muted:false});
});
test('拒绝无效音色、空白文本或超长片段',async()=>{
  for (const args of [['  '],['请听','unknown'],['听'.repeat(241)]]) await assert.rejects(speechClip(...args),RangeError);
});
test('网关较慢时按问题和所在页面取课内讲解，未提交时只提供提示',()=>{
  const lesson={...studio,narration:{k2:{speech:say}},quizzes:[{hint:'想想哪一个量不变。',answer:0}]};
  assert.equal(reviewFor(lesson,{tab:'intro',question:'电阻变大的时候呢？'}),say);
  assert.equal(reviewFor(lesson,{tab:'intro',point:facts[0].title}),facts[0].detail);
  assert.match(reviewFor(lesson,{tab:'demo',frame:2}),/0.5 A/);
  assert.equal(reviewFor(lesson,{tab:'quiz',quizIndex:0,task:{need:true},question:'告诉我答案。'}),lesson.quizzes[0].hint);
  assert.doesNotMatch(reviewFor(lesson,{tab:'lab',trial:{index:2},task:{need:true,instruction:'预测电流的变化。'}}),/0.5 A/);
});
test('测量读数、数轴中点和高光使用同一个模型',()=>{
  const demo=demoCues(studio,2);
  assert(demo.some(c=>c.focus==='0.5 A' && c.target==='detail'));
  assert(demo.some(c=>c.target==='figure' && c.line.includes('1 A')));
  assert.match(drawLab('ohm-current',6,2),/reading-spot/);
  const binary={lab:{kind:'simulation',model:'binary',values:[11]},frames:[{step:1,value:11}]};
  assert.match(demoCues(binary,0).map(c=>c.line).join(''),/正中间取12/);
  assert.match(drawLab('binary',11,0,1),/mid = 12/);
});
test('答错和未答都需要输入，答对后先探究，小游戏不会自动作答',()=>{
  for (const selected of [-1,2]) assert.equal(taskFor({...context,tab:'quiz',selected}).need,true);
  const passed=taskFor({...context,tab:'quiz',selected:0});
  assert.equal(passed.need,false);
  assert.equal(passed.next,'lab');
  const game={sequence:[0,1],at:0};
  assert.equal(taskFor({...context,tab:'game',game}).need,true);
  assert.equal(taskFor({...context,tab:'game',game:{...game,at:2}}).next,'review');
});
test('预测结束才能切到下一组，重做已完成的实验也需要学生作答',()=>{
  const lab={...context,tab:'lab',trial:{index:0,revealed:true}};
  assert.equal(taskFor(lab).next,'trial');
  const state={done:['quiz'],runs:{0:'2 A',1:'1 A',2:'0.5 A'}};
  assert.equal(taskFor({...lab,state}).next,'game');
  assert.equal(taskFor({...lab,state,trial:{index:0,revealed:false}}).need,true);
});
test('地图对白只在讲授页翻页，测验、实践、回顾和关窗都不能代操作',()=>{
  assert.equal(dialogue(0).advance,true);
  assert.equal(dialogue(1).advance,true);
  assert.notEqual(dialogue(1).signature,dialogue(1,{pageIndex:1}).signature);
  assert.equal(dialogue(1,{workspaceOpen:true}),null);
  assert.equal(dialogue(1,{dialogueOpen:false}),null);
  assert.equal(dialogue(1,{stepKind:'application'}),null);
  for (const i of [2,3,4]) assert.equal(dialogue(i).advance,false);
  assert.equal(dialogue(2,{checkPassed:true}).advance,false);
  assert(dialogue(2,{hintsUsed:1}).lines.includes('考虑固定条件。'));
  assert.equal(dialogue(4).lines.length,2);
});
test('地图任务依次提醒找老师、答题、实践、回访与下一位老师',()=>{
  assert.match(missionHint(studio,null).body,/阿禾/);
  assert.equal(missionHint(studio,{...live,stepKind:'knowledge_check'}).title,'等待作答');
  assert.match(missionHint(studio,{...live,stationMode:'ready',dialogueOpen:false}).body,/实验台/);
  assert.equal(missionHint(studio,{...live,applicationDone:true}).title,'回到导师处');
  assert.match(missionHint(studio,{...live,lessonCompleted:true}).body,/小卷/);
});
test('课堂总结和地图指引按存档跳过已完成导师，旧版标记也可恢复',()=>{
  const saved={flags:{'teach.active':'other','teach.progress.main':{completed:true}},
    learning:{summary:{lessons:{other:{stage:'application'},unused:{completed:true}}}}};
  const hint=()=>{
    const {entries,live,completed}=mapProgress(studio,saved);
    assert.equal(entries.size,2);
    return missionHint(studio,live,completed);
  };
  assert.match(hint().body,/二号台/);
  saved.learning.summary.lessons.other.applicationDone=true;
  assert.match(hint().body,/小卷/);
  saved.learning.summary.lessons.other.completed=true;
  assert.equal(hint().title,'地图回顾');
});
