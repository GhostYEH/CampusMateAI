import test from 'node:test';
import assert from 'node:assert/strict';
import {designPlayableLesson} from '../course/playable-lesson.mjs';
import {experimentFor,labFor} from '../course/simulations.mjs';
import {selectApproach} from '../course/lesson-planning.mjs';
import {unsoundOhmExplanation} from '../course/ohm-review.mjs';
import {families,resolvePath,topicFamily,pathById} from '../../../world-design-app/public/lesson-paths.js';
import {startActivity,playMove} from '../../../world-design-app/public/lesson-activities.js';
import {activityBoard} from '../../../world-design-app/public/classroom-activities.js';
import {currentAt,circuit} from '../../../world-design-app/public/ohm-circuit.js';
const titles=[
  ["把电流调到0.75A","控制变量研究电阻","测量误差与精度","观察单摆周期的变化趋势"],
  ["证明三角形的性质","用方程组建模","异分母分数通分","计算矩形的面积并验算"],
  ["二分查找","Python 循环越界","为程序设计单元测试","调试递归程序"],
  ["史料互证","从文字细节推断人物心情","赏析音乐作品的风格","判断证据能否支撑论点"],
  ["英语问路","采访同学并追问","就旅游目的地进行协商","在餐厅点餐"],
  ["用一次函数做海报","续写一个故事","为家长写一封邮件","写作与改稿"],
  ["校园项目的工时预算","校园食堂试点验证","比较两个改进方案","提出校园环保方案"],
  ["装配故障纠正","手工折纸","演奏指法与节拍","演示视频剪辑操作流程"],
  ["区分比喻与拟人","河流地貌成因","把知识迁移到生活中","用自己的话讲解原理"]
];
const paths=families.flatMap(f=>f.paths);
const courseName='初中物理：欧姆定律，怎样让 6 V 电路的电流恰好达到 0.75 A？';
const spec=name=>({courseName:name,educationLevel:'junior',topics:['区分概念','比较变化','明确条件'].map((title,i)=>({
  knowledgePointId:'kp.'+i,title,sourceReferences:[{quote:'第'+i+'条。根据现有材料，'+title+'，再核对自己的判断。'}]
}))});
const build=async(name,lessonPath,extra={})=>(await designPlayableLesson(spec(name),{useLlm:false,duration:20,lessonPath,...extra})).studio;
const board=(s,g)=>activityBoard(s,g,{btn:t=>String(t),esc:String});

test('各大类四个目标，36 个课题的生成页建议和备课入口一致',()=>{
  assert.equal(families.length,9);
  assert.equal(new Set(paths.map(p=>p.id)).size,36);
  families.forEach((f,i)=>{
    assert.equal(f.paths.length,4);
    f.paths.forEach((path,j)=>{
      const t=titles[i][j];
      assert.equal(resolvePath(topicFamily(t),[t])?.id,path.id,t);
      assert.equal(selectApproach(spec(t),labFor(t,experimentFor(t))?.model).path.id,path.id,t);
      assert(path.action && path.check);
      assert(!('match' in pathById(path.id)));
    });
  });
  assert.equal(pathById('__proto__'),null);
  assert.throws(()=>selectApproach(spec(courseName),undefined,undefined,'','invalid-path'),/细分目标/);
  assert.equal(topicFamily('不要设计海报，改为演练问路对话'),'conversation');
  assert.equal(topicFamily('地理课，水循环是怎么形成的'),'explanation');
});
test('教师指定的全部目标传入教案和学生任务，离线仍能启动，学时不漂移',async()=>{
  for(const path of paths) {
    const s=await build('阅读课堂材料，找出具体证据',path.id);
    assert.equal(s.plan.path.id,path.id);
    assert.equal(s.plan.kind,path.kind);
    assert.equal(s.plan.selection.basis,'teacher');
    assert(s.plan.work.criteria.includes(path.check),path.id);
    const g=startActivity(s);
    assert.equal(s.plan.activity.type,g.type);
    assert(g.sequence.length && board(s,g).length);
    assert.equal(s.plan.stages.reduce((n,x)=>n+x.minutes,0),20);
  }
});
test('课题可含模拟模型，但教师指定的交付物决定玩法，弱模型无法改选',async()=>{
  const calls=[];
  const s=await build(courseName,'creation-poster',{useLlm:true,call:async({user,system})=>{
    calls.push([system,user]);
    return {data:{goal:'学习调参',hook:'怎样调参',title:'课堂',building:'实验室',station:'入口',strategy:'experiment'}};
  }});
  assert.equal(s.plan.path.id,'creation-poster');
  assert.equal(s.plan.activity.type,'poster');
  assert.equal(s.plan.selection.supportingModel,true);
  for(const label of ['课程导演','主讲教师','对话导师']) {
    assert(calls.some(([system,user])=>system.includes(label) && user.includes('creation-poster')),label);
  }
});
test('反推实验只接受命中目标的读数，课内图和投影表共用电流值',async()=>{
  const s=await build(courseName,'experiment-calibrate'),g=startActivity(s);
  assert.equal(g.type,'tune');
  assert.equal(g.sequence[0],'0.75 A');
  assert.match(s.plan.work.prompt,/0\.75 A/);
  for(const [v,y] of [[3,2],[6,1],[12,.5],[8,.75]]) {
    assert.equal(currentAt(v),y);
    assert(circuit(v).includes(y.toFixed(2)+' A'));
    playMove(s,g,'dial',g.dials.indexOf(v));
    const move=playMove(s,g,'check');
    if(v!==8) assert(move.wrong && g.at===0);
  }
  assert.equal(g.at,1);
  assert.equal(g.misses,3);
  assert.equal(s.quizzes[0].options[s.quizzes[0].answer],'不变，仍为 2 A');
});
test('同一组欧姆定律材料可练筛选对照或检查仪表，错误保留当前步骤',async()=>{
  for(const [suffix,type] of [['conditions','control'],['measurement','reading']]) {
    const s=await build('欧姆定律','experiment-'+suffix);
    const g=JSON.parse(JSON.stringify(startActivity(s)));
    assert.equal(g.type,type);
    assert.equal(g.sequence.length,3);
    for(const step of g.sequence) {
      assert(board(s,g).includes(step.prompt));
      const at=g.at;
      assert(playMove(s,g,'choose',step.options.findIndex(t=>t!==step.answer)).wrong);
      assert.equal(g.at,at);
      assert(!playMove(s,g,'choose',step.options.indexOf(step.answer)).wrong);
    }
    assert.equal(g.records.length,3);
  }
});
test('备选方案与试点验证遇到新限制时需要重新作答，保留两轮提交',async()=>{
  for(const suffix of ['tradeoff','pilot']) {
    const s=await build('改善校园午休','project-'+suffix),g=startActivity(s);
    assert.equal(g.type,'decision');
    g.text='第一组做法';g.why='另一组做法';
    playMove(s,g,'check');
    assert.match(board(s,g),/减半|缩短/);
    assert.equal(g.text+g.why,'');
    Object.assign(g,g.initial);
    assert.equal(playMove(s,g,'check').done,false);
    g.text='根据新条件修改安排';
    assert(playMove(s,g,'check').done);
    assert.equal(g.records.length,2);
  }
});
test('模型给出的过度限定会被拦截，非 6 V 或不可达的题目不套固定模拟器',()=>{
  for(const t of ['准确达到目标还需电阻值可取任意连续值。','若改成两个电阻串起来，反比关系就不适用了。','反比关系只在单个理想电阻时成立。']) assert(unsoundOhmExplanation(t),t);
  assert(!unsoundOhmExplanation('电压固定时，电流与总电阻成反比。'));
  for(const t of ['欧姆定律，电压 12 V','电阻与电流，调到 0.1 A','欧姆定律与串联电路']) assert.equal(experimentFor(t),null);
  assert.equal(experimentFor(courseName).model,'ohm-current');
});
