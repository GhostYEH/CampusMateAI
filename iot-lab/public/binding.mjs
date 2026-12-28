import {explorationBinding} from './exploration.mjs'
// Derive only the *current* device labels and visual feedback from a Godot snapshot.
// Scoring keys, later rounds and models stay on the game side of MQTT.
const option=(label,i,extra={})=>({label,act:'pick',i,...extra})
export function binding(activity,s) {
  const {params:p,validator}=activity.interaction
  if(s.explore?.visible)return explorationBinding(p.exploration,s)
  const r=s.payload, m=r.assignments||{}
  const done=Object.keys(m).length
  let head=p.prompt, buttons=[], span=null, count=done, total=p.cards?.length||1
  let mode, detail='', feedback=s.result.feedback||s.note||''
  switch(validator) {
    case 'field.rounds': {
      mode=activity.hardware?'二分查找':'分轮决策'
      count=r.choices.length
      total=p.turns.length
      const turn=p.turns[count]
      if(turn) {
        head=turn.text
        buttons=turn.options.map((t,i)=>option(t,i))
        span=activity.hardware?.intervals[count]
        detail=p.prompt
      }
      break
    }
    case 'choice':
      mode='单项选择'
      count=Number(!!r.choiceId)
      buttons=p.options.map((x,i)=>option(x.text,i,{on:r.choiceId===x.id}))
      break
    case 'sort':
      if(p.order) {
        mode='步骤排序'
        head='第 '+(done+1)+' 步应该发生什么？'
        buttons=p.cards.flatMap((c,i)=>m[c.id]?[]:[option(c.label,i)])
        detail=p.cards.filter(c=>m[c.id]).sort((a,b)=>+m[a.id].split('-')[1]- +m[b.id].split('-')[1]).map(c=>c.label.slice(0,60)).join(' → ')
      } else {
        mode=p.matching?'线索配对':'卡片归类'
        const card=p.cards.findIndex(c=>!m[c.id])
        if(card>=0) {
          head=p.cards[card].label
          buttons=p.categories.flatMap((x,i)=>p.matching&&Object.values(m).includes(x.id)?[]:[option(x.label,i,{card})])
        }
        detail=p.cards.flatMap((c,i)=>m[c.id]?[String(i+1)+' → '+p.categories.find(x=>x.id===m[c.id])?.label.slice(0,40)]:[]).join('   /   ')
      }
      break
    case 'experiment.pendulum': {
      mode='单摆模型'
      total=p.lengthsCm.length
      count=r.readings.filter(x=>x!==null).length
      if(!r.predicted || (count===total&&!r.concluded)) {
        head=(r.predicted?'下结论':'先预测')+' · 摆长增加时，周期怎么变？'
        buttons=['变长','不变','变短'].map((t,i)=>option(t,i))
      } else if (count<total) {
        head='选择摆长，每组测量 '+p.oscillations+' 次往返'
        buttons=p.lengthsCm.flatMap((x,i)=>r.readings[i]===null?[option(x+' 厘米',i)]:[])
      } else {
        head='调整最长周期与最短周期的比值 · '+r.ratio.toFixed(1)
        buttons=['加 1','加 0.1','减 0.1','减 1'].map((t,i)=>option(t,i))
      }
      detail=p.lengthsCm.flatMap((x,i)=>r.readings[i]===null?[]:[x+' cm → '+r.readings[i].toFixed(2)+' s']).join('   /   ')
      break
    }
    case 'experiment.comparison': {
      mode='模型实验'
      total=p.values.length
      count=r.readings.filter(x=>x!==null).length
      const trends=['变大','变小','不变']
      if(p.model==='rank') trends.push('先变小，再恢复')
      if(!r.predicted||count===total) {
        head=(r.predicted?'下结论':'先预测')+' · '+p.variable+'增大，'+p.observable+'怎么变？'
        buttons=trends.map((t,i)=>option(t,i))
      } else {
        head='选择下一组'+p.variable+'，运行模型'
        buttons=p.values.flatMap((x,i)=>r.readings[i]===null?[option(x+' '+p.inputUnit,i)]:[])
      }
      detail=p.values.flatMap((x,i)=>r.readings[i]===null?[]:[x+' → '+r.readings[i].toFixed(2)+' '+p.resultUnit]).join('   /   ')
      break
    }
    case 'field.rhythm':
      mode='节奏复现'
      total=r.hits.length
      count=r.hits.filter(Boolean).length
      head=r.heard?'按亮有鼓声的位置，再按一次可取消':'先听鼓点，注意每一拍的停顿'
      if(r.heard) buttons=r.hits.map((v,i)=>option('第 '+(i+1)+' 格',i,{on:!!v}))
      buttons.push(option(r.heard?'重听示范':'播放示范',total))
      break
    default: throw Error('该活动类型尚未适配。')
  }
  const ok=s.result.ok
  if (s.busy) {
    head=validator==='field.rhythm'?'正在播放示范…':'正在运行这一组…'
    buttons=[]
  } else if (ok===true) {
    head='活动完成'
    buttons=[]
  } else if (s.canSubmit && !buttons.length) {
    head=ok===false?'可以撤回上一步再改':'操作完成，可以提交了'
  }
  if (!s.busy&&ok!==true) {
    if (s.canSubmit && !(ok===false&&!buttons.length)) buttons.push({label:'提交判定',act:'submit'})
    if (validator==='sort'&&done) buttons.push({label:'撤回上一步',act:'undo'})
    if (validator==='experiment.pendulum'&&r.concluded) buttons.push({label:'重选结论',act:'undo'})
    if (p.exploration) buttons.push({label:'回看探究记录',act:'review'})
  }
  if (!s.busy&&ok!==undefined) buttons.push({label:ok?'再来一次':'重置本题',act:'retry'})
  const leds=Array.from({length:16},(_,j)=>{
    if(ok===true) return 'pass'
    if(ok===false) return 'miss'
    if(span) return j+1===span[2]?'mid':j+1>=span[0] && j+1<=span[1]?'lit':'off'
    if(validator==='field.rhythm') return r.hits[Math.floor(j*total/16)]?'lit':'off'
    return j < Math.round(count/total*16)?'lit':'off'
  })
  return {rev:s.rev,seq:s.seq,mode,head,buttons,leds,span,detail,feedback,score:s.result.score,attempts:s.result.attempts,
    progress:s.progress,busy:s.busy,ok,night:s.hour>=18}
}

export function nextNight(wasNight,value) {
  return value<30 || (wasNight && value<=55)
}

// A packet is valid for a specific task and a single rendered state.
export function accept(packet,device,state,last) {
  return !!state && packet?.rev===state.rev && packet.seq===state.seq &&
    Number.isSafeInteger(packet.id) && packet.id>last && (
      device==='dial' ? Number.isInteger(packet.index) && !!state.buttons[packet.index] :
      device==='light' && Number.isFinite(packet.value) && packet.value>=0 && packet.value<=100)
}
