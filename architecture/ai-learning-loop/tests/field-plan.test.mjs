import test from 'node:test';
import assert from 'node:assert/strict';
import {disciplines,identifySpecialty} from '../../../world-design-app/public/learning-fields.js';
import {pathById} from '../../../world-design-app/public/lesson-paths.js';
import {measurement} from '../../../world-design-app/public/classroom-models.js';
import {availableSites} from '../course/expedition.mjs';
import {previewField,fieldInteraction,readFieldGame,stationPlan} from '../course/field-plan.mjs';
import {prepareTopic} from '../course/topic-material.mjs';
import {designPlayableLesson} from '../course/playable-lesson.mjs';
import {selectApproach} from '../course/lesson-planning.mjs';
import {practiceFor} from '../../../world-design-app/lib/ai-course/tutor.js';

const spec=courseName=>({courseName,educationLevel:'junior',topics:['旅人来意','地标','路线确认'].map((title,i)=>({
  knowledgePointId:'kp.'+i,title,sourceReferences:[{quote:title+'需要在对话中明确，根据上一句回应逐项复核。'}]
}))});

test('专题正名、练法和首站一致，地点可用，候选导师不重复',()=>{
  const topics=disciplines.flatMap(d=>d.topics), open=availableSites().map(s=>s.index);
  assert.equal(disciplines.length,24);
  assert.ok(topics.length>=130);
  assert.equal(new Set(topics.map(t=>t.id)).size,topics.length);
  const modes=new Set(),usedSites=new Set();
  for(const t of topics) {
    assert.equal(identifySpecialty(t.title)?.id,t.id);
    assert.ok(pathById(t.path));
    assert.ok(t.sites.every(s=>open.includes(s)), t.title);
    const p=previewField({courseName:t.title});
    assert.equal(p.path.id,t.path,t.title);
    assert.equal(p.stops[0].site,t.sites[0],t.title);
    assert.equal(new Set(p.stops.map(s=>s.mentor)).size,3,t.title);
    for(const s of p.stops)usedSites.add(s.site);
    modes.add(p.mode);
  }
  assert.deepEqual(modes,new Set(['simulation','rounds','order','pairs','binary','sort','rhythm']));
  assert.deepEqual(usedSites,new Set(open));
  assert.equal(previewField({courseName:'矿石是怎样形成的'}).stops[0].site,31);
  assert.equal(previewField({courseName:'火山的形成'}).stops[0].site,32);
  assert.equal(identifySpecialty('今日专题',['植物光合作用']).id,'life-plant');
  assert.equal(identifySpecialty('不要写海报，讲讲月相').id,'sky-moon');
  assert.throws(()=>identifySpecialty('',[],'__proto__'));
});

test('生活化问题保留具体目的地，学科名称不能抢走课题和练法',()=>{
  for(const [courseName,id,site] of [
    ['小学二年级数学，认识钟表','number-clock',4],['电脑为什么只认识0和1','digital-bits',15],
    ['大学计算机二进制加减法','digital-bits',15],['汉语拼音声母韵母','language-pinyin',24],
    ['为啥地球会有白天和夜晚','sky-day',20],['如何弹奏钢琴','music-performance',3],
    ['英语口语，在机场点咖啡','speech-service',27],['一次函数图像','number-linear',22],
    ['初中英语，在港口用英语问路，听到含糊的方向时学会追问和确认。','speech-directions',28],
    ['小学科学，为什么湿衣服在有风的地方干得更快？','physics-evaporation',21],
    ['冬天窗户为什么起雾','physics-condensation',21],['水的三态及其变化','physics-phase',10],
    ['为什么会有春夏秋冬','sky-seasons',20],['太阳高度角如何改变竖杆的影长？','sky-sun',20],
    ['五年级数学，单位换算','number-units',29],['探究从不同高度放开物体时下落速度的变化','mechanics-fall',10],
  ]){
    const p=previewField({courseName});
    assert.equal(p.specialty.id,id,courseName);
    assert.equal(p.stops[0].site,site,courseName);
  }
  assert.match(previewField({courseName:'小学数学，时针和分针'}).path.action,/时针/);
  assert.match(previewField({courseName:'用时钟做海报'}).path.id,/^creation-/);
});

test('相同学科切换成果，保留教师指定的行动与站点',()=>{
  const courseName='一次函数与斜率',specialtyId='number-linear';
  const plot=previewField({courseName,specialtyId});
  assert.equal(plot.mode,'simulation');
  assert.equal(plot.stops[0].site,22);
  for(const input of [{courseName:'用一次函数做海报',specialtyId},{courseName,specialtyId,lessonPath:'creation-poster'}]){
    const poster=previewField(input);
    assert.equal(poster.path.kind,'creation');
    assert.equal(poster.mode,'pairs');
    assert.equal(poster.stops[0].site,30);
  }
  assert.equal(previewField({courseName:'为什么有四季'}).mode,'rounds');
  assert.match(previewField({courseName:'初中英语问路'}).level,/初中/);
  assert.match(previewField({courseName:'初中英语问路',educationLevel:'primary'}).level,/小学/);
  const selection=selectApproach({courseName:'英语问路'});
  assert.equal(stationPlan(selection,null,'primary',45).count,2);
  assert.equal(stationPlan(selection,null,'senior',45).count,4);
});

test('配对与排序都能还原，坏题和含答案的指令不会进入正式互动',()=>{
  const rows=['一','二','三'].map(i=>({text:'条件'+i,right:'判断'+i,why:'依据为条件'+i}));
  const raw={prompt:'检查手里的证据',steps:rows};
  for(const mode of ['order','pairs']){
    const plan={mode,count:3};
    const parsed=readFieldGame(raw,plan);
    const {params}=fieldInteraction(plan,parsed);
    for(const c of params.cards){
      const i=rows.findIndex(r=>r.text===c.label);
      assert.equal(params.answer[c.id],'position-'+(i+1));
      if(mode==='pairs')assert.equal(params.categories[i].label,rows[i].right);
    }
    assert.equal(readFieldGame({...raw,prompt:'请点击 https://invalid.example'},plan),null);
    assert.equal(readFieldGame({...raw,steps:rows.slice(1)},plan),null);
    assert.equal(readFieldGame({...raw,steps:[rows[0],...rows.slice(0,2)]},plan),null);
    if(mode==='pairs') assert.equal(readFieldGame({...raw,steps:rows.map(s=>({...s,right:'重复'}))},plan),null);
  }
});

test('小模型断线时问路仍可完成，教师只收到当前动作和提示',async()=>{
  const courseName='港口英语问路';
  const lesson=await designPlayableLesson(spec(courseName),{expedition:true,duration:20,useLlm:true,
    call:async()=>{throw Object.assign(Error('disconnected'),{code:'connection_failed'})}});
  const {interaction}=lesson.practice;
  assert.match(lesson.check.prompt,/Turn at the bridge/);
  assert.equal(interaction.validator,'field.rounds');
  assert.equal(lesson.practice.source,'material');
  assert.equal(interaction.params.turns.length,3);
  assert.match(interaction.params.turns[1].text,/right/);
  const publicView=practiceFor({stationBinding:{lessonActivityId:'task'},activities:[{activityId:'task',interaction}]});
  assert.doesNotMatch(JSON.stringify(publicView),/answer|turns|why/);
});

test('新教具支持离线备课，只有对应课题能启用定量模型',async()=>{
  for(const [courseName,id] of [['日晷与影长','sun-angle'],['杠杆平衡','lever'],['四拍节奏的听辨','field.rhythm'],['二分查找','field.rounds'],['矩阵的秩','rank']]) {
    const notes=await prepareTopic(courseName,{useLlm:false,expedition:true});
    assert.ok(notes.text.length>60,courseName);
    const lesson=await designPlayableLesson(spec(courseName),{useLlm:false,expedition:true});
    const {interaction}=lesson.practice;
    assert.equal(interaction.params.model||interaction.validator,id);
    assert.doesNotMatch(lesson.check.prompt,/阅读下面的材料/);
    assert.equal(new Set(lesson.check.options).size,3);
    if(id==='field.rhythm'){
      assert.match(lesson.check.prompt,/第三拍/);
      const {path,review}=previewField({courseName});
      assert.equal(lesson.studio.plan.path.action,path.action);
      assert.match(path.action,/鼓声/);
      assert.match(review,/停顿/);
    }
  }
  assert.equal(measurement('lever',10),'2 N');
  assert.equal(measurement('sun-angle',45),'1 m');
  assert.equal(measurement('pendulum-period',1),'2.006 s');
  for(const courseName of ['1米的竖杆影长','一米竖杆的日影','100厘米的竖杆影长','太阳高度角从30°到60°']) {
    assert.equal(previewField({courseName}).mode,'simulation',courseName);
  }
  for(const courseName of ['3米高竖杆的影长','两米高的杆影','斜坡上的竖杆影长','太阳高度角为75度时的影长','为什么有四季']) {
    assert.notEqual(previewField({courseName}).mode,'simulation',courseName);
  }
});

test('现场审校退回有误回合，单独重写并复审，不重跑提纲和向导',async()=>{
  const seen=[];
  const challenge=label=>({prompt:'问路确认',steps:['起点','终点','转向'].map(x=>({
    text:label+'核对'+x,right:'保留'+x,wrong:'丢弃'+x,why:'这里需要再次确认'+x
  }))});
  const call=async({system})=>{
    seen.push(system);
    let data={};
    if(system.includes('情境推演设计师')) data=challenge(seen.filter(s=>s.includes('情境推演设计师')).length===1?'初稿':'改稿');
    if(system.includes('现场试做员')) data={issue:seen.filter(s=>s.includes('现场试做员')).length===1?'条件不全':''};
    return {data};
  };
  const lesson=await designPlayableLesson(spec('英语问路'),{expedition:true,useLlm:true,call});
  assert.equal(lesson.practice.source,'model');
  assert.match(lesson.practice.interaction.params.turns[0].text,/改稿/);
  assert.equal(lesson.agents.filter(a=>a.id==='expedition').length,1);
  assert.ok(lesson.agents.some(a=>a.id==='review-field-recheck'&&a.status==='done'));
});
