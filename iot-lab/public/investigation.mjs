import {simulate} from './model-spec.mjs'

// The challenge shares the instrument's equations, including the gravity and
// tick spacing of an imported lesson. Never pick a target from a saved answer.
const tasks={
  lever:{
    question:'右侧用力不超过 0.8 N，右臂最短能调到哪一格？',
    limit:.8, angle:'scale', focus:'沿刻度看力臂',
    hint:'保持左边不动。在右边试出一格能做到、再短一格就做不到的位置。',
    detail:'从支点量到力的作用线。这里轻杆水平，两力竖直，刻度差就是力臂。',
    explain:{prompt:'再短一格，为什么就超出用力上限？',options:['左侧重物变重了','右力臂缩短，要增大力才能平衡'],answer:1,
      why:'左侧力矩始终是 20 N·cm。右臂缩短时，右侧的力必须增大，才能保持相同的力矩。'}
  },
  'ohm-current':{
    question:'让电流不超过 0.5 A，最小可以用多大的电阻？',
    limit:.5, angle:'load', focus:'看电阻剖面',
    hint:'电源保持 6 V。先让指针落在上限以内，再往回调一格试试。',
    detail:'剖面只示意绕线电阻的结构。金色光点表示约定电流方向，动画速度不代表电子速度。',
    explain:{prompt:'再减小一格电阻，为什么会超过限流值？',options:['电压不变，电阻越小电流越大','减小电阻会提高电源电压'],answer:0,
      why:'电源保持 6 V。用同一个电压除以更小的电阻，得到的电流就更大。'}
  },
  'sliding-friction':{
    question:'小车要在 1.5 m 内停住，最小的摩擦系数是哪一格？',
    limit:1.5, angle:'road', focus:'看停车刻度',
    hint:'从同一起点、同一初速出发。找到能停住的路面，再试小一格的摩擦系数。',
    detail:'这是水平路面上的锁轮滑行。两车同时出发，停车距离不含驾驶员的反应距离。',
    explain:{prompt:'系数再小一格，为什么车会滑过界线？',options:['起步速度变大了','减速度的大小变小了'],answer:1,
      why:'初速始终是 3 m/s。摩擦系数减小后，减速度的大小 μg 也减小，车要滑得更远才会停。'}
  },
  'pendulum-period':{
    question:'一次往返至少用 1.6 s，最短的摆长是哪一格？',
    limit:1.6, rising:true, angle:'arc', focus:'看一次往返',
    hint:'摆球回到同一侧的出发点才算一次往返。保持初始摆角和重力加速度不变。',
    detail:'摆长量到摆球的质心。模型采用小角度近似，忽略空气阻力和绳子的质量。',
    explain:{prompt:'摆长再短一格，周期为什么会不够长？',options:['同一地点，周期随摆长的平方根减小','绳子变短让当地重力加速度变大'],answer:0,
      why:'重力加速度不变。小角度下，周期与摆长的平方根成正比。'}
  }
}

const rounded=x=>Number(x.toFixed(8))
const unit=(n,u)=>n+(u?' '+u:'')
const valid=(spec,x)=>Number.isFinite(x)&&x>=spec.range[0]&&x<=spec.range[1]

export const formatResult=(spec,result)=>Number(result.toFixed(spec.range[2]<.01?6:3))
export const readingFor=(spec,x)=>unit(formatResult(spec,simulate(spec,x).result),spec.resultUnit)

function binaryTask(spec,value,step) {
  const turns=simulate(spec,value)
  const current=turns[step]
  if(!current)throw RangeError('这一轮不在查找路径中')
  const found=current[2]===value
  const reached=value<8&&found&&step===2
  return {
    question:'找一个小于 8 的编号，恰好在第 3 轮命中它。',
    angle:'middle', focus:'看当前中点',
    hint:'从 1 到 15 开始。每一轮先看中点，再决定保留哪一半。用「下一步」核对路径。',
    detail:'编号按升序排列。每次排除已经比较过的中点，新区间仍须包含目标。',
    reached,tryValue:value===8?1:8,tryLabel:value===8?'换到最左端':'换到正中间',
    feedback:reached?'第 3 轮命中。现在解释每次为什么能排除半边。':value>=8?'把目标放到 8 号的左边。':
      found?'第 '+(step+1)+' 轮命中，换个编号再试。':step>=2?'第 3 轮还没命中。换一个更早成为中点的编号。':
        '第 '+(step+1)+' 轮的中点是 '+current[2]+' 号。继续核对下一轮。',
    explain:{prompt:'第一次比较后，为什么能排除 8 号和右边的全部编号？',
      options:['编号升序，右边都比目标大','每次固定去掉右半边'],answer:0,
      why:'目标小于 8，升序队列中 8 号及右侧的编号都大于目标。换成无序队列就不能这样排除。'}
  }
}

export function guideFor(spec,{value,step=0}) {
  if(spec.id==='binary')return binaryTask(spec,value,step)
  const task=tasks[spec.id]
  const result=simulate(spec,value).result
  const [min,max,tick]=spec.range
  const previous=rounded(value-tick)
  const neighbor=previous>=min?previous:null
  const passes=r=>task.rising?r>=task.limit:r<=task.limit
  const inside=passes(result)
  const reached=inside&&neighbor!==null&&!passes(simulate(spec,neighbor).result)
  // Imported groups may allow half ticks that the standard lessons don't.
  // Offer an exact ratio only if it lands on the grid, otherwise use an endpoint.
  const double=rounded(2*value),half=rounded(value/2)
  const fits=x=>valid(spec,x)&&Math.abs((x-min)/tick-Math.round((x-min)/tick))<1e-7
  const tryValue=fits(double)?double:fits(half)?half:value===max?min:max
  const name=spec.variable.split(' ')[0]
  const tryLabel=tryValue===double?name+'翻倍呢？':tryValue===half?name+'减半呢？':'换到 '+unit(tryValue,spec.unit)
  const feedback=reached?'刚好卡在边界。对照小一格的读数，解释为什么不能再减。':
    inside?'满足条件了。继续减小，找出刚好达标的那一格。':
      (task.rising?'周期还不够长。':spec.observable+'超出上限。')+'试着增大'+name+'。'
  return {...task,neighbor,tryValue,tryLabel,feedback,reached,inside}
}

// Only describe the steps the student actually reached. In particular a
// partial binary replay must not reveal a later midpoint or the answer path.
export function summaryFor(spec,{value,reference,step=0}) {
  if(spec.id==='binary'){
    const turns=simulate(spec,value)
    if(!turns[step])throw RangeError('这一轮不在查找路径中')
    const [lo,hi,mid]=turns[step]
    return '找 '+value+' 号 · 中点 '+turns.slice(0,step+1).map(s=>s[2]).join(' → ')+
      ' · 区间 ['+lo+', '+hi+']'+(mid===value?'，已命中':'')
  }
  const row=x=>unit(x,spec.unit)+' → '+readingFor(spec,x)
  return valid(spec,reference)&&reference!==value?'A  '+row(reference)+'　B  '+row(value):row(value)
}
