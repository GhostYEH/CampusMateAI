// Only the browser's request and local work are observable. Never infer a
// generation stage from time spent waiting, or keep the topic, notes or reply.
const steps=[
  {pending:'等待课堂响应',failed:'未收到课堂响应',action:'请求本机课堂'},
  {pending:'读取响应',done:'已读取响应',failed:'读取响应失败',action:'读取课程数据'},
  {pending:'本机校验',done:'已校验 2 张讲解卡和 3 个活动',failed:'本机校验失败',action:'检查课包格式和活动参数'},
  {pending:'切换课程',done:'已选中第一步',failed:'切换课程失败',action:'切换到新课的第一步'}
]

export function duration(ms){
  if(ms<1)return '不足 1 毫秒'
  return ms<1000?Math.round(ms)+' 毫秒':(ms/1000).toFixed(1)+' 秒'
}

export function studyJourney(panel,receipt,now=()=>performance.now()){
  let active
  // The terminal has a scrollable explanation column. A tap on its last
  // line should reveal the timeline without requiring a second gesture.
  receipt.addEventListener('toggle',()=>{
    if(receipt.open)receipt.scrollIntoView({block:'nearest'})
  })
  function node(tag,text=''){
    const el=panel.ownerDocument.createElement(tag)
    el.textContent=text
    return el
  }
  function stop(){
    if(active)clearInterval(active.timer)
    active=null
  }
  function reset(){
    stop()
    panel.hidden=true
    panel.open=false
    panel.replaceChildren()
  }
  function offline(origin){
    reset()
    const source=['离线演示课','离线课本','已导入课程包'].includes(origin)?origin:'本机课程'
    receipt.replaceChildren(node('summary','课程来源 · '+source),node('p','从本机打开已有课程，未发起出课请求。'))
    receipt.open=false
    receipt.hidden=false
  }
  function start({hasNotes=false}={}){
    reset()
    const summary=node('summary')
    const state=node('span')
    const total=node('span','0 秒')
    total.className='journey-time'
    total.setAttribute('role','timer')
    summary.append(node('b','本次出课'),state,total)
    const route=node('p',hasNotes?'附有学习材料，需由课程模型处理。':'先匹配内置课程，未匹配时再用课程模型。')
    const list=node('ol')
    panel.replaceChildren(summary,route,list)
    panel.hidden=false
    panel.open=true

    let index=0,row,model
    function beginStep(){
      state.textContent=steps[index].pending
      row=node('li',steps[index].action+'…')
      row.className='pending'
      list.append(row)
    }
    beginStep()
    const started=now()
    let since=started
    // Refresh only the stopwatch. A late or cancelled request cannot change a
    // subsequent attempt or replace the receipt of the lesson still in use.
    const run=active={timer:setInterval(()=>{
      total.textContent=Math.floor((now()-started)/1000)+' 秒'
    },1000)}
    function finishStep(label,outcome){
      const end=now()
      row.className=outcome
      row.replaceChildren(node('span',label),node('span',duration(end-since)))
      since=end
      total.textContent=duration(end-started)
    }
    function fail(cancelled=false,reason){
      if(active!==run)return
      stop()
      state.textContent=cancelled?'已取消':reason||steps[index].failed
      summary.className=cancelled?'cancelled':'failed'
      route.hidden=true
      finishStep(steps[index].action+' · '+(cancelled?'已取消':'未完成'),summary.className)
    }
    function advance(expected,label){
      if(active!==run||index!==expected)return
      finishStep(label||steps[index].done,'done')
      index++
      if(index<steps.length)return beginStep()
      stop()
      state.textContent=model?'模型生成':'内置课程'
      route.textContent=model?'课程模型提供课包，本机检查格式和活动参数。':
        '本机匹配到内置课程，无需调用课程模型。'
      receipt.replaceChildren(summary,route,list)
      receipt.open=false
      receipt.hidden=false
      panel.hidden=true
    }
    return {
      response(status){
        if(active!==run||index!==0)return
        if(!Number.isInteger(status)||status<100||status>599)return fail()
        if(status<200||status>=300)return fail(false,'课堂请求失败 · HTTP '+status)
        advance(0,'课堂响应 · HTTP '+status)
      },
      check:()=>advance(1),
      open(value){
        if(active!==run||index!==2)return
        model=value==='model'
        advance(2)
      },
      done:()=>advance(3),
      fail:cancelled=>fail(cancelled===true)
    }
  }
  return {start,reset,offline}
}
