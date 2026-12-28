import test from 'node:test';
import assert from 'node:assert/strict';
import {fieldLab,fieldInteraction,stationPlan,previewField} from '../course/field-plan.mjs';
import {selectApproach} from '../course/lesson-planning.mjs';
import {prepareTopic} from '../course/topic-material.mjs';
import {readNarration} from '../course/teaching-team.mjs';
import {directorRequest,observationBrief} from '../course/world-prompts.mjs';
import {measurement,modelFrames,modelQuiz} from '../../../world-design-app/public/classroom-models.js';

test('同一地点按课题绑定教具，规划、导演和活动使用同一组参数',()=>{
  for(const [courseName,model,observable] of [
    ['光线光路','light-reflection','反射角'],
    ['初中物理，光的反射与光路图，入射角改变时反射光线怎么走？','light-reflection','反射角'],
    ['光的折射，从空气斜射入水','light-refraction','折射角'],
  ]){
    const spec={courseName,educationLevel:'junior'};
    const lab=fieldLab(courseName);
    assert.equal(lab.model,model);
    const initial=selectApproach(spec,lab.model);
    const preview=previewField(spec);
    assert.equal(preview.mode,'simulation');
    assert.equal(preview.activity,lab.title);
    assert.match(preview.stops[0].place,/物理实验台/);
    const {input}=directorRequest({spec,initial,lab,facts:[],duration:20});
    assert.equal(input.instrument.observable,observable);
    assert.ok(input.interactiveMethods.includes(initial.path.id));
    const plan=stationPlan(initial,lab,spec.educationLevel,20,courseName);
    const activity=fieldInteraction({...plan,modelLed:true},{prompt:'预测后改变入射角',model:'pendulum-period',values:[1,2,3]});
    assert.equal(activity.validator,'experiment.comparison');
    assert.deepEqual(activity.params.values,[20,40,60]);
    assert.equal(activity.params.model,model);
    assert.equal(activity.params.observable,observable);
    assert.equal(modelFrames(lab).length,3);
    assert.equal(new Set(modelQuiz(lab).options).size,3);
  }
  assert.deepEqual(fieldLab('光的反射，入射角为 35°').values,[20,35,40]);
  assert.equal(measurement('light-reflection',40),'40 °');
  assert.deepEqual([20,40,60].map(v=>measurement('light-refraction',v)),['14.863 °','28.822 °','40.505 °']);
  assert.throws(()=>measurement('light-refraction',90),RangeError);
});

test('不把其他光学现象、介质或操作要求冒充成固定的光路实验',()=>{
  for(const topic of ['凸透镜成像光路图','光的反射与折射','光的折射，光线从水中斜射入空气',
    '玻璃中的光的折射','平面镜成像作图','光的反射，入射角为90°','旋转平面镜观察反射角',
    '光的反射，光线与镜面夹角为30°','光的漫反射','光纤的全反射','光的反射，不要实验']){
    assert.equal(fieldLab(topic),null,topic);
    assert.notEqual(previewField({courseName:topic}).mode,'simulation',topic);
  }
  assert.match(previewField({courseName:'单摆周期'}).activity,/单摆/);
  assert.equal(previewField({courseName:'小学英语问路'}).mode,'rounds');
  assert.equal(previewField({courseName:'二分查找'}).mode,'binary');
  assert.equal(previewField({courseName:'初中历史，如何辨析史料'}).mode,'pairs');
});

test('只在真实知识原文与讲稿之间缩短高光，不改写讲解、不接纳杜撰词',()=>{
  const sentence='So I turn left at the second crossing, right?';
  const samples=[
    ['沿原路返回','光线垂直入射时，会沿着原路返回。','原路返回'],
    ['物距等于焦距时折射光平行射出','注意，物距等于焦距时折射光平行射出，接不到实像。','物距等于焦距'],
    [sentence,'先复述一句“'+sentence+'”，听听对方怎么说。','turn left'],
  ];
  for(const [focus,say,expected] of samples) {
    const facts=[{title:'概念',detail:focus,id:'p'}];
    const cue=readNarration({lines:[{index:0,focus,say}]},facts).p;
    assert.equal(cue.speech,say);
    assert.ok(cue.focus.includes(expected),cue.focus);
    assert.ok(focus.includes(cue.focus) && say.includes(cue.focus) && cue.focus.length<=12);
    assert.equal(readNarration({lines:[{index:0,focus:'捏造的高光',say}]},facts).p.focus,'');
  }
  const fact={title:'入射角',detail:'反射角等于入射角。',index:0};
  const hint=observationBrief(fact,fieldLab('光线光路'),0);
  assert.ok(hint.terms.includes('入射角'));
  assert.ok(!JSON.stringify(hint).includes('等于'));
});

test('提纲遇到临时错误只重试一次，拒绝时停止，不以本地教案替换',async()=>{
  for(const [status,expected] of [[503,2],[401,1],[403,1],[429,1]]) {
    let count=0;
    const response=await prepareTopic('单摆周期',{useLlm:true,expedition:true,modelLed:true,call:async request=>{
      assert.match(request.user,/初始摆角/);
      count++;
      throw Object.assign(Error('HTTP '+status),{code:'upstream_http_error'});
    }});
    assert.equal(count,expected);
    assert.equal(response.text,'');
  }
});
