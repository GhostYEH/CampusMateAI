import test from 'node:test';
import assert from 'node:assert/strict';
import {compileExploration,explorationTrial,buildExploration} from '../course/exploration.mjs';

const common={title:'对照',context:'假设有以下条件，判断结果。'};
const logic={...common,kind:'logic',p:'P',q:'Q',operator:'implies'};
const quantity={...common,kind:'quantity',x:'件数',y:'总数',inputs:[3,1,2],steps:[{op:'multiply',n:5},{op:'add',n:7}]};
const graph={...common,kind:'network',nodes:['a','b','c'],links:[
  {from:0,to:1,relation:'first',why:'one'},{from:1,to:2,relation:'next',why:'two'},
]};
const cases={...common,kind:'cases',cases:['a','b','c'].map(key=>({label:key,condition:key,outcome:'yes'+key,alternative:'no'+key,why:'because'+key}))};
const solve=(trial,answers)=>trial.read({answers,issue:''});

test('逻辑按真值求解，四种组合都可达，试做员不接收答案或选项编号',()=>{
  for(const [operator,expected] of Object.entries({implies:'真假真真',and:'真假假假',or:'真真真假',xor:'假真真假',iff:'真假假真'})){
    const model=compileExploration({...logic,operator});
    const trial=explorationTrial(model);
    assert.equal(new Set(model.states.map(s=>s.bits.join())).size,4);
    assert.equal(model.states.map(s=>s.choices[s.answer]).join(''),expected);
    assert.doesNotMatch(JSON.stringify(trial.student),/"(choices|why|answer|states|bits)"/);
    assert.equal(solve(trial,[...expected]).issue,'');
    assert.ok(solve(trial,[true,true,true,true]).issue);
    assert.equal(solve(trial,[1,0,1,1]),null);
  }
});

test('数值由已注册运算求解，盲测独立列式，保留小数的字符串只作数字处理',()=>{
  const model=compileExploration(quantity);
  const trial=explorationTrial(model);
  assert.deepEqual(model.states.map(s=>s.result),[12,17,22]);
  assert.doesNotMatch(JSON.stringify(trial.student),/"(rule|result|choices|answer|why|steps)"/);
  assert.equal(solve(trial,['12.00000',17,22]).issue,'');
  assert.ok(solve(trial,[12,17,22.00001]).issue);
  for(const item of [true,'','12元','0xc',{},null,Infinity]) assert.equal(solve(trial,[item,17,22]),null);
  const run=steps=>compileExploration({...quantity,steps}).states.map(s=>s.result);
  assert.deepEqual(run([{op:'square'},{op:'sqrt'}]),[1,2,3]);
  assert.deepEqual(run([{op:'inverse',n:6},{op:'divide',n:2}]),[3,1.5,1]);
  assert.deepEqual(run([...quantity.steps,{op:'divideByInput'}]),[12,8.5,7.33333]);
});

test('关系图无孤点，按节点名试做，情境按各自的选项试做',()=>{
  const links=explorationTrial(compileExploration(graph));
  assert.doesNotMatch(JSON.stringify(links.student),/"(from|to|answer|why|choices)"/);
  assert.equal(solve(links,['b','c']).issue,'');
  assert.ok(solve(links,['c','a']).issue);
  const trial=explorationTrial(compileExploration(cases));
  const answers=trial.student.conditions.map(c=>c.A.startsWith('yes')?'A':'B');
  assert.equal(solve(trial,answers).issue,'');
  assert.equal(solve(trial,[0,0,2]),null);
  assert.ok(trial.read({issue:'条件不足'}).issue);
});

test('不支持的运算、非法文本、空状态和不可区分的选项都拒绝',()=>{
  for(const data of [
    {...logic,kind:'constructor'},{...logic,p:'<script>'},{...logic,p:logic.q},{...logic,operator:'toString'},
    {...quantity,steps:[{op:'eval'}]},{...quantity,steps:[{op:'divide',n:0}]},
    {...quantity,inputs:[-1,0,1],steps:[{op:'sqrt'}]},{...quantity,inputs:[0,0,1]},
    {...quantity,steps:[{op:'multiply',n:0}]},{...quantity,inputs:[Infinity,2,3]},
    {...graph,nodes:['a','b','c','d']},{...graph,links:[...graph.links,graph.links[0]]},
    {...graph,links:[...graph.links,{...graph.links[0],to:4}]},
    {...cases,cases:[]},{...cases,cases:cases.cases.map(c=>({...c,alternative:c.outcome}))},
  ]) assert.throws(()=>compileExploration(data));
});

test('算对了旁支问题也要重做，目标审校只对原题，不继承提纲偏差',async()=>{
  const calls=[];
  const model=await buildExploration(async(id,label,task,shape,read,input)=>{
    calls.push(id);
    if(id==='model-design') return read({...quantity,y:'另一个量'});
    if(id==='model-design-2') {
      assert.equal(input.revision.issue,'偏离要求');
      return read(quantity);
    }
    if(id.startsWith('model-trial')) return solve({read},[12,17,22]);
    assert.deepEqual(Object.keys(input),['topic','model']);
    return read({target:'总数',observed:input.model.y,issue:input.model.y==='总数'?'':'偏离要求'});
  },{topic:'总数的变化',goal:'拓展到另一个量'},'quantity');
  assert.equal(model.y,'总数');
  assert.deepEqual(calls,['model-design','model-trial','model-fit','model-design-2','model-trial-2','model-fit-2']);
});

test('试做与目标核对并行，两个意见在同一轮修订中处理，新模型必须重新试做',async()=>{
  let solve;
  const model=await buildExploration(async(id,label,task,shape,read,input)=>{
    switch(id) {
      case 'model-design': return read(logic);
      case 'model-trial': return new Promise(resolve=>{solve=()=>resolve(read({issue:'条件不足'}));});
      case 'model-fit':
        solve();
        return read({target:'追踪过程',observed:'真假判断',issue:'未追踪过程',switchTo:'network'});
      case 'model-design-2':
        assert.equal(input.revision.issue,'条件不足 未追踪过程');
        return read(graph);
      case 'model-trial-2': return read({answers:['b','c'],issue:''});
      case 'model-fit-2': return read({target:'追踪过程',observed:'关系图',issue:''});
      default: throw Error(id);
    }
  },{topic:'追踪过程'},'logic');
  assert.equal(model.kind,'network');
});

test('有实质分歧时仅重做模型，不能跳过盲测或在服务不可用时发布',async()=>{
  const inputs=[];
  const fixture=async(id,label,task,shape,read,input)=>{
    inputs.push({id,input});
    if(id.startsWith('model-design')) return read(id.endsWith('-3')?cases:logic);
    if(id==='model-fit-3') return read({target:'t',observed:'o',issue:''});
    if(id==='model-trial-3') return solve({read},input.student.conditions.map(c=>c.A.startsWith('yes')?'A':'B'));
    return read({issue:'情境缺条件'});
  };
  const model=await buildExploration(fixture,{topic:'未知课题'},'logic');
  assert.equal(model.kind,'cases');
  assert.equal(inputs.find(x=>x.id==='model-design-2').input.revision.issue,'情境缺条件');
  assert.deepEqual(inputs.map(x=>x.id),['','-2','-3'].flatMap(suffix=>
    ['model-design','model-trial','model-fit'].map(name=>name+suffix)));
  assert.equal(await buildExploration(async()=>null,{},'cases'),null);
  assert.equal(await buildExploration(async id=>id.startsWith('model-design')?model:null,{},'cases'),null);
  assert.equal(await buildExploration(async id=>id.startsWith('model-design')?model:{issue:'仍不成立'},{},'cases'),null);
});
