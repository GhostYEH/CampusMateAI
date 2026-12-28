import {fieldInteraction} from '../architecture/ai-learning-loop/course/field-plan.mjs'
import {experimentFor} from '../architecture/ai-learning-loop/course/simulations.mjs'
import {inquiries} from './inquiry.mjs'
import {searchSteps} from '../world-design-app/public/classroom-models.js'
const a=(title,plan,authored,hardware)=>({title,interaction:fieldInteraction(plan,authored),hardware});
const pair=a("历史｜展签引用了谁",{mode:'pairs'},{prompt:"将每段模拟史料与它最直接支持的判断配对。",steps:[{text:"甲记：我在东堤亲眼见到洪水漫过石阶。",right:"当事人自述",why:"甲自称曾在现场。 "},{text:"乙记：据甲的日记，东堤发生过洪水。",right:"转引甲文",why:"乙引用甲的日记。 "},{text:"丙记：只听说河边出过事，具体年月不详。",right:"时间待核",why:"缺少年月。"}]});
const order=a("地理｜云滴怎样形成",{mode:'order'},{prompt:"把一团湿空气抬升形成云滴的简化过程按先后排好。",steps:["湿空气上升","气压降低，空气膨胀冷却","水汽接近饱和","水汽在凝结核上凝结成小水滴"].map(text=>({text,why:"结合前后条件重新判断。"}))});
const binary=a("算法｜查找 13 号机器人",{mode:'binary',count:4},{target:13,prompt:"按中点排除不可能的区间。"},{mode:'binary',intervals:searchSteps(13).map(({lo,hi,mid})=>[lo,hi,mid])});

const friction = {
  title:'物理｜小车刹停距离',
  interaction:{type:'experiment',validator:'experiment.comparison',params:{
    model:'sliding-friction', variable:'滑动摩擦系数', observable:'停止距离', inputUnit:'', resultUnit:'m',
    values:[0.15,0.3,0.6], controls:'水平面 · 同一辆小车 · 初速度 3 m/s · 重力加速度 9.81 m/s²',
    prompt:'先预测，再按任意顺序试三组路面。根据模型计算的距离，判断变化趋势。'
  }}
}
const language = {
  title:'语文｜诗句里的动与静',
  interaction:{type:'classification',validator:'sort',params:{
    prompt:'根据诗中描写的画面，判断每个短句主要写动景还是静景。',
    categories:[{id:'still',label:'静景'},{id:'motion',label:'动景'}],
    cards:[{id:'a',label:'两只黄鹂鸣翠柳'},{id:'b',label:'窗含西岭千秋雪'},
           {id:'c',label:'门泊东吴万里船'},{id:'d',label:'一行白鹭上青天'}],
    answer:{a:'motion',b:'still',c:'still',d:'motion'}, feedback:'看看鸣、上和泊表达的状态。'
  }}
}
const beat = {
  title:'音乐｜找出停顿',
  interaction:{type:'challenge',validator:'field.rhythm',params:{
    beats:[1,0,0,1], subdivisions:1, prompt:'先听示范，再点亮有鼓声的位置。再次按同一格可以取消。'
  }}
}
function physics(topic) {
  const {model,variable,observable,inputUnit,resultUnit,values,controls,prompt}=experimentFor(topic)
  return a('物理｜'+topic,{mode:'simulation',params:{model,variable,observable,inputUnit,resultUnit,values,controls,prompt}})
}
export const courses = [binary,pair,order,friction,language,beat,...inquiries,
  physics('单摆的周期'),physics('欧姆定律')]
