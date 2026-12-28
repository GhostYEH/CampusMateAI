import test from 'node:test'
import assert from 'node:assert/strict'
import {PinTimeline} from '../pins.mjs'

const first='000000000001',second='000000000002'
test('nonuniform simulation intervals preserve debounced edge spacing',()=>{
  let now=0,total=0,level=1
  const pins=new PinTimeline(()=>now)
  const edges=[]
  for (const time of [21,45,63,123,204,270,345,470,541,545,612]){
    if(now<43&&time>=43){now=43;pins.push('down '+first)}
    if(now<543&&time>=543){now=543;pins.push('up '+first)}
    now=time
    for (const [ticks,changes] of pins.sample(first)){
      if(changes[6]!==level){edges.push(total);level=changes[6]}
      total+=ticks
    }
  }
  assert.deepEqual(edges,[43,543])
  assert.equal(total,now)
})
test('no queued press or rotation can cross a display or a reconnection',()=>{
  let now=0
  const pins=new PinTimeline(()=>now)
  const sample=id=>{now+=40;return pins.sample(id)}
  pins.push('R '+first)
  pins.push('P '+first)
  assert.deepEqual(sample(second),[[40,{6:1}]])
  for(let i=0;i<100;i++)pins.push('P '+second)
  assert.equal(sample(second).length,6)
  for(let i=0;i<7;i++)assert.deepEqual(sample(second),[[40,{6:1}]])
  pins.push('L '+second)
  sample('')
  assert.deepEqual(sample(first),[[40,{6:1}]])
  pins.push('down '+first)
  assert.equal(sample(first).at(-1)[1][6],0)
  assert.equal(sample(second).at(-1)[1][6],1)
})
