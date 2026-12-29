import test from 'node:test'
import assert from 'node:assert/strict'
import {measurement,round} from '../../world-design-app/public/classroom-models.js'
import {fieldInteraction} from '../../architecture/ai-learning-loop/course/field-plan.mjs'
import {courses} from '../courses.mjs'
import {importActivities,normalize} from '../public/import.mjs'
import {makeExercise,modelFor,sampleIndex,simulate} from '../public/model-spec.mjs'
import {instrumentKit} from '../public/instruments.mjs'
import {LabSession} from '../public/session.mjs'
import {modelAssets} from '../paths.mjs'
import {serve} from '../start.mjs'
import {simulationStudy} from '../study-generator.mjs'

const specs=courses.map(normalize).map(modelFor).filter(Boolean)
const find=id=>specs.find(m=>m.id===id)

test('all four instrument kits carry only local shapes and survive the Godot bridge',()=>{
  for(const id of ['lever','ohm-current','sliding-friction','pendulum-period']){
    const kit=instrumentKit(id)
    assert.deepEqual(JSON.parse(JSON.stringify(kit)),kit)
    assert(kit.deskScale*kit.width<=3.2)
    assert(kit.deskScale*kit.depth<=1.7)
    for(const key of ['frame','car','bob','hanger','weight'])for(const part of kit[key]??[]){
      assert(['box','pin','ring','ball'].includes(part.type))
      assert(part.tone==='load'||Object.hasOwn(kit.finish,part.tone))
      assert([part.x,part.y,part.z].every(Number.isFinite))
      if(part.type==='box')assert(part.w>0&&part.d>0&&part.h>0&&part.r>=0)
      else assert(part.r>0)
      if(part.type==='ring')assert(part.r>part.t&&part.t>0)
      if(part.type==='pin')assert(part.h>0&&part.top>0)
    }
  }
  assert.equal(instrumentKit('constructor'),null)
  assert.equal(instrumentKit('user-script'),null)
})

test('the cart stops before the bumper and the longest pendulum clears the base',()=>{
  const track=instrumentKit('sliding-friction')
  const car=find('sliding-friction')
  const bumpers=track.frame.filter(p=>p.type==='box'&&p.tone==='foot')
  const [left,right]=bumpers.map(p=>p.x-Math.sign(p.x)*p.w/2)
  const halfWidth=p=>p.type==='box'?p.w/2:p.axis!=='x'?p.r+(p.t??0):p.type==='ring'?p.t:p.h/2
  const nose=Math.max(...track.car.map(p=>Math.abs(p.x)+halfWidth(p)))
  assert(track.start-nose>left)
  assert(track.start+track.metre*simulate(car,car.range[0]).result+nose<right)
  const rig=instrumentKit('pendulum-period')
  const bob=rig.bob.find(p=>p.type==='ball')
  assert(rig.top-rig.metre*find('pendulum-period').range[1]-bob.r>0)
})

test('the heaviest lever weight clears both sides of the stand and the plinth',()=>{
  const {frame,weight,pivot,pitch,axle,drop}=instrumentKit('lever')
  const beam=frame.find(p=>p.type==='box'&&p.y===axle&&p.tone==='jade')
  for(const distance of [-10,5,40])assert(Math.abs(pivot+pitch*distance)+.15<beam.w/2)
  const legs=frame.filter(p=>p.type==='box'&&p.tilt&&p.tone==='ink')
  const largest=Math.cbrt(4/2)
  const radius=largest*Math.max(...weight.map(p=>Math.max(p.r,p.top)))
  assert.equal(legs.length,4)
  for(const leg of legs)assert(Math.abs(leg.z)-leg.d/2>radius)
  const bottom=axle-drop+largest*Math.min(...weight.map(p=>p.y-p.h/2))
  const foot=frame.find(p=>p.type==='box'&&p.x===pivot&&p.tone==='brass')
  assert(bottom>foot.y+foot.h/2)
})

test('a lever uses a 20 N·cm fixed moment at every supported arm length, including exported lessons',()=>{
  const plan=simulationStudy({topic:'杠杆平衡',level:'practice',notes:''})
  const lever=modelFor(plan.activities[1])
  assert.deepEqual(lever.values,[5,10,20])
  assert.deepEqual(lever.values.map(x=>simulate(lever,x).result),[4,2,1])
  for(let x=5;x<=40;x++){
    const {result}=simulate(lever,x)
    assert.ok(Math.abs(result*x-20)<1e-10)
    assert.equal(round(result)+' N',measurement('lever',x))
  }
  const exercise=makeExercise(lever,40,10)
  const again=modelFor(importActivities(JSON.parse(JSON.stringify(exercise))).result[0])
  assert.deepEqual(again.values,[10,40])
  assert.throws(()=>simulate(lever,4),RangeError)
  assert.throws(()=>simulate(lever,41),RangeError)
})

test('generated binary models follow all 15 classroom plans without carrying any scoring keys',()=>{
  for(let target=1;target<=15;target++) {
    const interaction=fieldInteraction({mode:'binary'},{target,prompt:'逐轮查找。'})
    const activity=normalize({interaction})
    const spec=modelFor(activity)
    assert.equal(spec.target,target)
    assert.deepEqual(simulate(spec,target),activity.hardware.intervals)
    assert.doesNotMatch(JSON.stringify(spec),/answer|turns|feedback/)
    interaction.params.turns[0].text='没有标准区间的分轮题'
    assert.equal(modelFor(normalize({interaction})),null)
  }
  assert.throws(()=>simulate(find('binary'),3.5),RangeError)
})

test('all free slider values agree with the shared course generator and respect model limits',()=>{
  assert.deepEqual(specs.map(s=>s.id),['binary','sliding-friction','pendulum-period','ohm-current'])
  for(const spec of specs.filter(s=>s.id!=='binary')) {
    const [min,max,step]=spec.range
    for(let i=0;i<=Math.round((max-min)/step);i++) {
      const x=round(min+i*step)
      const state=simulate(spec,x)
      assert.equal(round(state.result)+' '+spec.resultUnit,measurement(spec.id,x))
    }
    for(const x of [NaN,Infinity,0,min-step,max+step])assert.throws(()=>simulate(spec,x),RangeError)
  }
})

test('the cart stops without reversing, the oscillator uses the imported gravity, and the meter follows 6 V',()=>{
  const track=find('sliding-friction')
  for(const x of track.values) {
    const {duration,result}=simulate(track,x)
    assert.equal(simulate(track,x,0).speed,3)
    assert.ok(Math.abs(simulate(track,x,duration/2).distance-.75*result)<1e-9)
    const stop=simulate(track,x,duration+1)
    assert.ok(Math.abs(stop.distance-result)<1e-9)
    assert.ok(stop.speed<1e-9)
  }
  const pendulum=modelFor(normalize({interaction:{validator:'experiment.pendulum',params:{
    prompt:'摆长与周期',lengthsCm:[25,64,100],gravity:9.5,angleDegrees:6,oscillations:3
  }}}))
  assert.deepEqual(pendulum.values,[.25,.64,1])
  const {result,angle}=simulate(pendulum,.64)
  assert.equal(result,2*Math.PI*Math.sqrt(.64/9.5))
  assert.equal(angle,Math.PI/30)
  assert.equal(simulate(pendulum,.64,result/2).angle,-angle)
  const circuit=find('ohm-current')
  assert.equal(simulate(circuit,6).result,1)
  assert.equal(simulate(circuit,12,1).phase*2,simulate(circuit,6,1).phase)
})

test('only bounded, recognized models with compatible units generate scenes, imported code is ignored',()=>{
  const lesson=structuredClone(courses[3])
  const p=lesson.interaction.params
  p.equations=[{id:'result',expr:'leak()'}]
  p.scene='https://example.org/example.js'
  const spec=modelFor(normalize(lesson))
  assert.equal(JSON.stringify(spec).includes('leak'),false)
  assert.equal(JSON.stringify(spec).includes('example.org'),false)
  const unusual=structuredClone(courses.find(c=>c.interaction.params.model==='pendulum-period'))
  unusual.interaction.params.values=[.36,.64,.81]
  assert.equal(modelFor(normalize(unusual)).range[2],.01)
  assert.equal(find('pendulum-period').range[2],.05)
  p.values=[.1,.25,.5]
  assert.equal(modelFor(normalize(lesson)),null)
  p.values=[.2,.3]
  p.resultUnit='cm'
  assert.equal(modelFor(normalize(lesson)),null)
  p.model='lever'
  assert.equal(modelFor(normalize(lesson)),null)
})

test('a new task can be exported and re-imported as an activity, a bound world spec or a bundle',()=>{
  for(const spec of specs) {
    const exercise=makeExercise(spec,spec.range[1],spec.range[0])
    const {title,interaction}=exercise
    const activity={title,interaction,activityId:'task'}
    const lessons=[{activities:[activity]}, {activities:[activity],stationBinding:{lessonActivityId:'task'}}]
    const worldSpec={extensions:{teaching:{lessons}}}
    for(const data of [activity,worldSpec,{worldSpec}]) {
      const {result,skipped}=importActivities(JSON.parse(JSON.stringify(data)))
      assert.equal(skipped,0)
      assert.deepEqual(result,[exercise])
      const next=modelFor(result[0])
      assert.equal(next.id,spec.id)
      if(spec.id==='binary')assert.equal(next.target,15)
      else assert.deepEqual(next.values,[spec.range[0],spec.range[1]])
    }
  }
  assert.throws(()=>makeExercise(find('binary'),16),RangeError)
  assert.throws(()=>makeExercise(find('ohm-current'),22.5,22),/读数太接近/)
  assert.throws(()=>makeExercise(find('sliding-friction'),.3,.3),/读数太接近/)
  const timing={lengthsCm:[25,64,100],gravity:9.5,angleDegrees:6,oscillations:3}
  const timed=modelFor(normalize({interaction:{validator:'experiment.pendulum',params:{prompt:'自定义',...timing}}}))
  const custom=makeExercise(timed,.7,.33)
  assert.deepEqual(custom.interaction.params,{...timing,lengthsCm:[33,70],prompt:custom.interaction.params.prompt})
})

test('measurements use the live, shrinking button list and cannot double as a prediction or a conclusion',()=>{
  const screen={buttons:[{act:'pick',i:2},{act:'review'}]}
  const data={predicted:true,readings:[3,1,null]}
  assert.equal(sampleIndex(screen,data,2),0)
  assert.equal(sampleIndex(screen,data,0),-1)
  assert.equal(sampleIndex(screen,{...data,predicted:false},2),-1)
  assert.equal(sampleIndex(screen,{...data,readings:[3,1,0]},2),-1)
  assert.equal(sampleIndex({...screen,busy:true},data,2),-1)
  assert.equal(sampleIndex({...screen,stage:'explore'},data,2),-1)
})

test('the observation appears only on the matching MQTT acknowledgement and is cleared on course change',()=>{
  const messages=[],views=[]
  const lab=new LabSession({send:(topic,data)=>messages.push([topic,structuredClone(data)]),
    display:(screen,obs)=>views.push([screen,obs]),sky(){},log(){},notice(){},change(){}})
  lab.load(courses[3])
  lab.network(true)
  lab.report({ready:true})
  const payload={predicted:true,readings:[null,1.529,null]}
  lab.report({rev:lab.rev,seq:lab.seq,payload,result:{},hour:9,progress:'已测量 1/3 组'})
  const [topic,wire]=messages.find(([t])=>t==='binding/dial')
  assert.equal(views.length,0)
  assert.doesNotMatch(JSON.stringify(wire),/readings|predicted|equations/)
  assert.equal(lab.receive(topic,{...wire,seq:0}),false)
  assert.equal(views.length,0)
  lab.receive(topic,wire)
  assert.deepEqual(views[0][1],payload)
  lab.load(courses[0])
  assert.equal(lab.observation,null)
  assert.equal(lab.receive(topic,wire),false)
  assert.equal(views.length,1)
})

test('local asset routes serve only the pinned model modules',async t=>{
  const lab=await serve(0)
  t.after(lab.close)
  for(const name of modelAssets.keys()) {
    const res=await fetch(lab.url+name,{method:'HEAD'})
    assert.equal(res.status,200,name)
    assert.match(res.headers.get('content-type'),/javascript/)
  }
  for(const name of ['/three/package.json','/visualize/scene.mjs','/node_modules/three/build/three.core.js',
    '/world-design-app/public/classroom-lab.js','/visualize/%2e%2e%2fstart.mjs']) {
    assert.equal((await fetch(lab.url+name)).status,404,name)
  }
})
