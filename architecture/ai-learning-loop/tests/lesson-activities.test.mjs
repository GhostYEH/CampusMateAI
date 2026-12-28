import test from 'node:test';
import assert from 'node:assert/strict';
import {designPlayableLesson} from '../course/playable-lesson.mjs';
import {activityFor, startActivity, playMove, divisionChoices} from '../../../world-design-app/public/lesson-activities.js';
import {activityBoard} from '../../../world-design-app/public/classroom-activities.js';
import {measurement} from '../../../world-design-app/public/classroom-models.js';
import {readStops,fieldGuide,fieldStatus} from '../../../world-design-app/public/classroom-stops.js';
import {lecturePages,requiredTabs,taskFor} from '../../../world-design-app/public/lesson-script.js';

const data=['观察初始条件','核对执行结果','说明适用范围'];
const course=async (courseName,n=3,duration=15)=>{
  const topics=data.slice(0,n).map((title,i)=>({knowledgePointId:'kp.'+i,title,sourceReferences:[{quote:'结合材料第'+(i+1)+'处的细节，'+title+'。'}]}));
  return (await designPlayableLesson({courseName,topics},{useLlm:false,duration})).studio;
};
function freeze(x) {
  if(x && typeof x==='object') {
    Object.values(x).forEach(freeze);
    Object.freeze(x);
  }
  return x;
}
function run(s) {
  freeze(s);
  const g=startActivity(s);
  const act=(op,i)=>{
    assert(activityBoard(s,g,{btn:t=>String(t),esc:String}).length);
    return playMove(s,g,op,i);
  };
  return {g,act,choose:i=>act('choose',i),check:()=>act('check')};
}
test('新生成的九类短课都有主玩法。只有一个材料点也保留不同任务及总时长',async()=>{
  const cases=[
    ['观察种子发芽的对照实验','experiment','compare','hypothesis'],
    ['计算三角形面积','reasoning','pairs','justify'],
    ['调试递归程序','debugging','testcase','testcase'],
    ['语文阅读分析证据','evidence','evidence','cite'],
    ['日本語会話','conversation','dialogue','dialogue'],
    ['人物写作','creation','revision','revision'],
    ['校园项目式学习','project','budget','budget'],
    ['视频剪辑操作步骤','procedure','checklist','checklist'],
    ['云的形成','explanation','explain','explain'],
  ];
  for(const [name,kind,normal,sparse] of cases) for(const n of [1,3]) {
    const s=await course(name,n);
    assert.equal(s.plan.kind,kind,name);
    assert.equal(s.plan.activity.type,n===1?sparse:normal,name);
    assert.deepEqual(s.plan.activity,activityFor(s));
    const tabs=s.plan.stages.map(t=>t.tab);
    assert(requiredTabs(s,tabs).includes('game'));
    const stage=s.plan.stages.find(t=>t.tab==='game');
    assert.equal(stage.title,s.plan.activity.title);
    assert.equal(stage.action,s.plan.activity.action);
    assert.equal(s.plan.stages.reduce((sum,t)=>sum+t.minutes,0),15);
    const {g}=run(s);
    const task=taskFor({tab:'game',lesson:s,state:{done:[],runs:{}},tabs,game:g});
    assert(task.need);
    assert.equal(task.title,stage.title);
  }
});

test('同题不同产出使用不同玩法，短课保留取材实验',async()=>{
  const a=await course('一次函数'),b=await course('用一次函数设计一张海报');
  assert.equal(a.plan.activity.type,'tune');
  assert.equal(b.plan.activity.type,'poster');
  assert.equal(a.lab.model,b.lab.model);
  for(const s of [a,b]) assert(s.plan.stages.find(t=>t.tab==='lab').minutes>0);
  assert.equal((await course('异分母分数减法')).plan.activity.type,'pairs');
  assert.equal((await course('日语问路')).plan.activity.type,'dialogue');
});

test('全部七种定量模型都有两个不同且可达的目标，秩允许等价参数',async()=>{
  for(const name of ['单摆','摩擦与停止距离','电阻对电流的影响','一次函数','二次函数','矩阵的秩','平均数']) {
    const s=await course(name);
    const {g,act,check}=run(s);
    assert.equal(g.type,'tune');
    assert.equal(new Set(g.sequence).size,2);
    for(const t of g.sequence) {
      const good=v=>measurement(s.lab.model,v)===t;
      act('dial',g.dials.findIndex(v=>!good(v)));
      assert(check().wrong);
      act('dial',g.dials.findLastIndex(good));
      assert.equal(check().wrong,undefined);
    }
    assert.equal(g.records.length,2);
    assert.equal(check(),undefined);
  }
});

test('折半查找每轮先取中点，刷新保留目标，错误点击不改变区间',async()=>{
  const s=await course('二分查找');
  const {g,choose}=run(s);
  for(const [at,step] of g.sequence.entries()){
    if(step.lo<step.hi) {assert(choose(step.hi).wrong);assert.equal(g.at,at);}
    assert.equal(choose(step.mid).done,step.mid===g.target);
    assert.deepEqual(JSON.parse(JSON.stringify(g)),g);
  }
});

test('分数块必须保持长度，排错台必须先定位再复查',async()=>{
  const {g,act,check}=run(await course('异分母分数加法'));
  for(const [a,b] of g.sequence){
    const choices=divisionChoices(a,b);
    assert(act('grid',choices.find(x=>x%a || x%b)).wrong);
    const m=choices.find(x=>!(x%a || x%b));
    act('grid',m);
    assert(check().wrong);
    act('fillA',m/a); act('fillB',m/b);
    check();
  }
  assert.equal(g.records.length,2);
  const s=await course('Python 调试列表下标 range(len(b))');
  const loop=run(s);
  assert.equal(loop.g.type,'loop');
  assert(loop.choose(0).wrong);
  loop.choose(loop.g.items.length);
  assert(loop.choose(2).wrong);
  loop.choose(1);
  assert(loop.choose(1).done);
});

test('工序修复与输出断点复用同一演示，但通过条件不同',async()=>{
  const frames=data.map((label,i)=>({label,before:'输入'+i,after:'输出'+i,change:'改变'+i,detail:'检查'+i}));
  for(const [name,expected] of [['演奏指法','process'],['调试递归','repair']]){
    const s={...await course(name),frames};
    const {g,act,check,choose}=run(s);
    assert.equal(g.type,expected);
    if(expected==='repair'){
      const bad=g.order.findIndex((x,i)=>x!==i);
      assert(choose(bad+1).wrong);
      choose(bad);
      assert(choose(bad).done);
    }else{
      assert(check().wrong);
      for(let i=0;i<frames.length;i++) while(g.order.indexOf(i)>i) act('up',g.order.indexOf(i));
      check();
      assert(choose(g.probe).done);
    }
  }
});

test('连线不可重复得分，对照需两组，摘录和自主表达不作内容判分',async()=>{
  const pairs=run(await course('数学推导'));
  pairs.act('left',0);assert(pairs.choose(1).wrong);pairs.choose(0);
  assert(!pairs.choose(0));
  for(let i=1;i<pairs.g.sequence.length;i++) {pairs.act('left',i);pairs.choose(i);}
  assert.equal(pairs.g.at,3);
  const compare=run(await course('对照实验'));
  compare.act('mark',1);assert(!compare.check().done);
  compare.act('mark',0);compare.check();
  compare.g.text='固定条件不同，不能直接比较。';assert(compare.check().done);
  for(const name of ['操作步骤','调试程序','史料互证']) {
    const one=run(await course(name,1));
    one.check();assert.equal(one.g.at,0);
    one.act('mark',0);one.check();
    one.g.text='我提出的假设';one.g.why='对照材料核对';
    assert(one.check().done);assert.equal(one.g.misses,0);
  }
  const play=run(await course('法语点餐会话'));
  for(const line of ['Bonjour !','Bonjour, vous désirez ?','Un café, merci.']) {play.g.text=line;play.check();}
  assert.equal(play.g.at,3);
  assert.equal(play.g.records.length,3);
});

test('未发布的地图改名、删除和停用站点时只按可验证的绑定生成入口',async()=>{
  const s=await course('英语口语');
  const stop={title:'研习任务',teacher:'旧导师',lessonId:'lesson.2',location:'旧地点',knowledgePointIds:['kp.1','missing','kp.1']};
  const lesson={lessonId:stop.lessonId,npcId:'npc',title:'研习任务',stationBinding:{interactableId:'facility'},knowledgePoint:{id:'kp.1'}};
  const world=freeze({npcs:[{npcId:'npc',name:'新导师'}],interactables:[{interactableId:'facility',name:'新地点'}],
    extensions:{teaching:{studio:{...s,itinerary:[stop,stop]},lessons:[lesson]}}});
  const [bound,...rest]=readStops(world);
  assert.deepEqual(rest,[]);
  assert.equal(bound.location,'新地点');assert.equal(bound.teacher,'新导师');
  assert.equal(bound.points.length,1);assert.equal(bound.tasks.length,1);
  assert(lecturePages(s).some(p=>p.pointId===bound.points[0].id));
  assert.deepEqual(readStops({...world,interactables:[]}),[]);
  assert.deepEqual(readStops({...world,npcs:[]}),[]);
  const unlisted=readStops({...world,extensions:{teaching:{studio:s,lessons:[lesson]}}});
  assert.equal(unlisted[0].tasks[0].point.id,'kp.1');
  assert.deepEqual(readStops({}),[]);
  assert.equal(fieldStatus(bound,[{lessonId:'elsewhere',pointId:'kp.1'}]).count,0);
  assert(fieldStatus(bound,[{lessonId:stop.lessonId,pointId:'kp.1'}]).finished);
});

test('当前世界的实时站点优先，忽略其他世界的存档和过期导师，不代交任务',()=>{
  const itinerary=['a','b'].map(lessonId=>({lessonId,teacher:lessonId,title:lessonId,location:'设施'+lessonId}));
  const saved=freeze({worldId:'w',flags:{'teach.active':'b','teach.progress.a':{completed:true},'teach.progress.b':{stage:'application'}}});
  const s=freeze({itinerary});
  assert.equal(fieldGuide(s,'w',saved,{worldId:'else',lessonId:'a'}).next.lessonId,'b');
  assert.equal(fieldGuide(s,'w',saved,{worldId:'w',lessonId:'missing'}).next.lessonId,'b');
  assert.equal(fieldGuide(s,'else',saved).next.lessonId,'a');
  const live=freeze({worldId:'w',lessonId:'a',stationMode:'ready'});
  const guide=fieldGuide(s,'w',saved,live);
  assert.equal(guide.next.lessonId,'a');assert(!guide.completed.has('a'));
  assert.match(guide.mission.body,/设施a/);
  assert.equal(fieldGuide(s,'w',saved,{worldId:'w',lessonId:'b',lessonCompleted:true}).next,undefined);
  assert.equal(fieldGuide(s,'w',null,{worldId:'w',lessonId:'b',applicationDone:true}).mission.title,'回到导师处');
});

test('地图迁址以活动关联和最新区域为准，共用设施允许并存入岛任务',async()=>{
  const s=await course('电阻对电流的影响');
  const binding={worldActivityId:'act.class',interactableId:'bench'};
  const studio={...s,itinerary:[{lessonId:'class',location:'旧区域 · 实验台',knowledgePointIds:['kp.1']}]};
  const lesson={lessonId:'class',npcId:'mentor',title:'模拟练习',stationBinding:binding};
  const assigned={activityId:'act.class',interactableId:'bench',knowledgePointIds:['kp.0'],interaction:{type:'simulation'}};
  const host=freeze({npcs:[{npcId:'mentor',name:'导师'}],regions:[{regionId:'r',name:'新区域'}],
    interactables:[{interactableId:'bench',name:'实验台',activityId:'act.arrival',location:{scene:'r'}}],
    activities:[assigned],extensions:{teaching:{studio,lessons:[lesson]}}});
  const [stop]=readStops(host);
  assert.equal(stop.location,'新区域 · 实验台');
  assert.equal(stop.preferred,'lab');
  assert.deepEqual(stop.points.map(f=>f.id),['kp.0']);
  assert.deepEqual(readStops({...host,activities:[{...assigned,interactableId:'other'}]}),[]);
  assert.deepEqual(readStops({...host,activities:[]}),[]);
  assert.deepEqual(readStops({...host,activities:[{...assigned,enabled:false}]}),[]);
});

test('旧课只能使用课程内容推断练习，不能向原始对象补写教案',async()=>{
  const {plan,...s}=await course('二分查找');
  freeze(s);
  assert.equal(activityFor(s).type,'binary');
  assert(!('plan' in s));
  const untrusted={...s,plan:{...plan,kind:'creation',activity:{type:'unknown',title:'未知行为'}},title:'科普海报'};
  assert.equal(activityFor(untrusted).type,'poster');
});
