import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Fieldbook} from '../public/fieldbook.mjs'
import {guideFor,readingFor,summaryFor} from '../public/investigation.mjs'
import {modelFor,simulate} from '../public/model-spec.mjs'
import {simulationStudy} from '../study-generator.mjs'

function model(topic){
  return modelFor(simulationStudy({topic,level:'start',notes:''}).activities[1])
}
test('each classroom grid has one minimal solution, proven by its adjacent measurement',()=>{
  for(const [topic,bound] of [['杠杆平衡',25],['欧姆定律',12],['滑动摩擦力',.31],['单摆周期',.65]]){
    const spec=model(topic)
    const [min,max,tick]=spec.range,solutions=[]
    for(let i=0;i<=Math.round((max-min)/tick);i++){
      const value=Number((min+i*tick).toFixed(6))
      const task=guideFor(spec,{value})
      if(task.reached)solutions.push(value)
      assert(Number.isFinite(simulate(spec,task.tryValue).result))
      assert.notEqual(task.tryValue,value)
    }
    assert.deepEqual(solutions,[bound],topic)
    const book=new Fieldbook(spec)
    const goal=guideFor(spec,{value:bound})
    const first=book.check({value:goal.neighbor},goal.explain.answer)
    assert.equal(first.reached,false)
    assert(!('correct' in first))
    assert.equal(book.check({value:bound}).reached,true)
    assert.equal(book.entry.reference,goal.neighbor)
    assert.equal(book.check({value:bound},1-goal.explain.answer).correct,false)
    assert.equal(book.check({value:bound},goal.explain.answer).correct,true)
    assert.match(book.summary,/^A .* B |^A .*B  /)
  }
})

test('imported pendulum gravity and fine resistance ticks affect the accepted boundary',()=>{
  for(const [gravity,target] of [[9,.59],[10,.65]]){
    const spec=modelFor({interaction:{validator:'experiment.pendulum',params:{
      lengthsCm:[25,100],angleDegrees:5,gravity,oscillations:10
    }}})
    assert(guideFor(spec,{value:target}).reached)
    assert(!guideFor(spec,{value:target-.01}).reached)
  }
  const fine=modelFor({interaction:{validator:'experiment.comparison',params:{
    values:[4,11.999,12],model:'ohm-current',inputUnit:'Ω',resultUnit:'A'
  }}})
  assert.equal(guideFor(fine,{value:12}).neighbor,11.999)
  assert.notEqual(readingFor(fine,11.999),readingFor(fine,12))
})

test('acknowledged measurements and original prediction survive a different what-if',()=>{
  const spec=model('欧姆定律'),book=new Fieldbook(spec)
  const action={action:'pick',sequence:3,label:'变大'}
  book.accept(null,{seq:3},{predicted:true,readings:[null,null,null]},action,0)
  const readings=[null,1,null]
  book.accept(null,{seq:4,busy:true},{predicted:true,readings},{...action,sequence:4},1)
  book.accept(null,{seq:5},{predicted:true,readings},action,1)
  assert.equal(book.entry,null)
  book.accept(null,{seq:5},{predicted:true,readings},{...action,sequence:5,label:'6 Ω'},1)
  assert.equal(book.prediction,'变大')
  assert.equal(book.summary,'6 Ω → 1 A')
  book.check({value:12})
  const report=book.export()
  assert.deepEqual(report.readings,[{input:6,result:1}])
  assert.equal(report.comparison.reference,11.5)
  assert.doesNotMatch(JSON.stringify(report),/equations|password|prompt|angles/)
})

test('binary review remembers the first unchanged interval, no later step is exposed',()=>{
  const spec=model('二分查找'),book=new Fieldbook(spec)
  const [a,b]=simulate(spec,spec.target)
  const action={action:'pick',sequence:7,label:'只留右半边'}
  book.accept({span:a},{span:b,seq:7},null,action)
  assert.equal(book.missed,null)
  book.accept({span:b},{span:b,seq:8},null,{...action,sequence:8,label:'找到目标'})
  book.accept({span:b},{span:b,seq:9},null,{...action,sequence:9})
  assert.equal(book.missed.step,1)
  assert.equal(book.missed.selected,'找到目标')
  assert.match(book.correction,/第 2 轮/)
  assert(!summaryFor(spec,book.missed).includes('→ 6'))
  assert(guideFor(spec,{value:2,step:2}).reached)
  assert(!guideFor(spec,{value:2,step:1}).reached)
  assert(!guideFor(spec,{value:10,step:2}).reached)
})

test('a bookmark contains no class text, engine parameters or grades and requires an exact valid grid',()=>{
  const spec=model('杠杆平衡'),book=new Fieldbook(spec)
  let raw
  const storage={setItem(_,v){raw=v},getItem(){return raw}}
  const trial={value:25,reference:24,step:0}
  book.save(storage,{...trial,correct:true,notes:'sensitive'})
  const saved=JSON.parse(raw)
  assert.doesNotMatch(raw,/notes|sensitive|correct|equations|title|session/)
  assert.deepEqual(book.read(storage),trial)
  assert.equal(new Fieldbook({...spec,values:[5,15,20]}).read(storage),null)
  for(const delta of [{value:25.5},{reference:-1},{step:2},{value:'25'},{step:1.2},{value:null}]){
    raw=JSON.stringify({...saved,...delta})
    assert.equal(book.read(storage),null)
  }
  raw='broken'
  assert.equal(book.read(storage),null)
})
