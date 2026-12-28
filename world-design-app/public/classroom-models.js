export function searchSteps(target) {
  const steps = [];
  let lo = 1, hi = 15;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const answer = target === mid ? 1 : target < mid ? 0 : 2;
    steps.push({ lo, hi, mid, answer });
    if (mid === target) break;
    if (target < mid) hi = mid - 1;
    else lo = mid + 1;
  }
  return steps;
}

// Shared by the course compiler and the classroom's local experiment author.
export function binaryInteraction(target, prompt = '') {
  const turns = searchSteps(target).map(({lo,hi,mid,answer}) => ({
    text:'当前区间 ['+lo+', '+hi+']，中点编号 '+mid+'。下一步怎么走？',
    options:['只留左半边','找到目标','只留右半边'],answer,
    why:target===mid?'中点正好等于目标。':'目标比中点'+(target<mid?'小，排除中点及右侧。':'大，排除中点及左侧。'),
  }));
  return {type:'challenge',validator:'field.rounds',params:{prompt:'在升序编号 1 至 15 中找到 '+target+' 号机器人。'+prompt,turns}};
}

export const round = n => Number(n.toFixed(3));
// Bounds match the physical assumptions and the visible scales in drawLab.
export const ranges = {
  'pendulum-period': [0.1, 1.1, 0.05],
  'sliding-friction': [0.15, 0.8, 0.01],
  'ohm-current': [3, 24, 0.5],
  lever: [5, 40, 1],
  'sun-angle': [15, 75, 5],
  'light-reflection': [5, 80, 1],
  'light-refraction': [5, 80, 1],
  binary: [1, 15, 1],
  slope: [-2, 2, 0.1],
  quadratic: [-1, 2, 0.1],
  rank: [0, 3, 0.1],
  mean: [0, 16, 1],
};
export function measurement(model, v) {
  switch (model) {
    case 'binary': return searchSteps(v).length + ' 轮';
    case 'pendulum-period': return round(2 * Math.PI * Math.sqrt(v / 9.81)) + ' s';
    case 'sliding-friction': return round(9 / (2 * v * 9.81)) + ' m';
    case 'ohm-current': return round(6 / v) + ' A';
    case 'lever': return round(20 / v) + ' N';
    case 'sun-angle': return round(1 / Math.tan(v * Math.PI / 180)) + ' m';
    case 'light-reflection':
    case 'light-refraction': {
      if (!Number.isFinite(v) || v < 0 || v >= 90) throw RangeError('入射角应在 0° 至 90° 之间，不含 90°');
      const out = model === 'light-reflection' ? v : Math.asin(Math.sin(v * Math.PI / 180) / (4/3)) * 180 / Math.PI;
      return round(out) + ' °';
    }
    case 'slope': return 'y = ' + round(v * 2 + 1);
    case 'quadratic': return 'y = ' + round(v * 4);
    case 'rank': return v === 2 ? '秩为 1' : '秩为 2';
    case 'mean': return '平均数 ' + round((14 + v) / 5);
    default: throw Error('没有相应的模拟模型');
  }
}


const models = {
  lever:{formula:'水平平衡时两边力矩相等，右侧力为 20 N·cm 除以右力臂。',samples:[5,8,10,16,20]},
  'sun-angle':{formula:'水平地面上，竖杆的影长等于杆高除以太阳高度角的正切。',samples:[30,40,45,50,60]},
  'light-reflection':{formula:'平面镜反射时，两角都从法线量起，反射角等于入射角。',samples:[15,25,35,45,55]},
  'light-refraction':{formula:'从空气斜射入水时，折射角的正弦为入射角正弦的四分之三。两角都从法线量起。',samples:[15,25,35,45,55]},
  'pendulum-period': { formula:'小摆角下 T ≈ 2π√(L / 9.81)，L 以米计。', samples:[0.36,0.64,0.81,1.44,1.96] },
  'sliding-friction': { formula:'停止距离 s = v₀² / (2μg)，这里 v₀ = 3 m/s，g = 9.81 m/s²。', samples:[0.12,0.2,0.25,0.4,0.5] },
  'ohm-current': { formula:'电流 I = U / R，电压固定为 6 V。', samples:[2,4,8,10,15] },
  slope:{ formula:'代入 x = 2，得到 y = 2k + 1。', samples:[-3,-1,1,3,4] },
  quadratic:{ formula:'代入 x = 2，得到 y = 4a。', samples:[-3,-2,1,3,4] },
  rank:{ formula:'两列都是以 1 开头的非零向量。仅当 t = 2 时两列相同，其余情况两列线性无关。', samples:[0,2,-1,2,4] },
  mean:{ formula:'五个数相加再除以 5。前四个数之和为 14。', samples:[1,5,11,21,26] },
};
// Both quantities change. Calculating the new current and isolating a causal
// relationship are distinct tasks, so make the question unambiguous.
// Explicit conditions outside the fixed bench are taught with case material.
// Never silently change a requested voltage or an unreachable current target.
export function supportsOhmBench(topic) {
  const volts=[...topic.matchAll(/(-?\d+(?:\.\d+)?)\s*(?:V\b|伏特?)/ig)];
  if(volts.some(m=>Number(m[1])!==6) || /串联|并联|灯泡|非线性|交流电|毫安|mA\b/i.test(topic)) return false;
  const amps=[...topic.matchAll(/(-?\d+(?:\.\d+)?)\s*(?:A\b|安培|安(?!全))/ig)];
  return amps.length<=1 && amps.every(m=>Number(m[1])===round(6/targetResistance(topic)));
}
export function lessonSubject(topic,model,path) {
  if(model!=='ohm-current' || path?.id!=='experiment-calibrate') return topic;
  // Give the planning agents the skill, not the answer to the closing challenge.
  return topic.replace(/\d+(?:\.\d+)?\s*(?:A\b|安培|安)/ig,'指定的目标电流');
}
export function targetResistance(topic='') {
  const requested=Number(topic.match(/(\d+(?:\.\d+)?)\s*(?:A\b|安培|安)/i)?.[1]);
  const r=round(6/requested);
  return r>=3 && r<=24 && round(6/r)===requested?r:8;
}
export function ohmDiagnosis() {
  return {
    prompt:'理想电路从 6 V、3 Ω 变为 12 V、6 Ω。电压和电阻都翻倍，电流将怎样变化？',
    options:['减半，变为 1 A','不变，仍为 2 A','翻倍，变为 4 A'],answer:1,
    hint:'对两种情况分别算一次电压除以电阻。只改变电阻时，电流才会按反比变化。',
    feedback:['你考虑了电阻翻倍，还要把电压也翻倍。算一算 12 除以 6。','两次都是 2 A。两个量同时改变，不能据此断言电阻对电流没有影响。','电压翻倍了，分母中的电阻也翻倍了。比较 6 除以 3 和 12 除以 6。'],
  };
}
export function modelQuiz(lab, variant = 0) {
  if (lab?.kind !== 'simulation') return null;
  const { model, controls, variable, inputUnit = '' } = lab;
  if (model === 'binary') {
    const target = [11,6,15,4,1,10,5,12,14,9,2,7][variant % 12];
    const steps = searchSteps(target);
    const {lo,hi,mid,answer} = steps[variant % 2 ? 1 : 0];
    const options = [`保留 [${lo}, ${mid-1}]`, `在 ${mid} 命中`, `保留 [${mid+1}, ${hi}]`];
    const reason = `中点值 ${mid} ${['大于','等于','小于'][answer]}目标值 ${target}，因此应${options[answer]}。`;
    return {
      prompt: `在升序整数 1 到 15 中查找 ${target}。当前候选是闭区间 [${lo}, ${hi}]，向下取整取中点。比较一次后怎么办？`,
      options, answer, hint:'先求两个端点的平均值，再向下取整。比较目标和中点的大小。',
      feedback: ['左侧的数都小于中点。','只有相等时才算命中。','右侧的数都大于中点。'].map((x,i)=>i===answer ? reason : x+reason),
    };
  }
  const m = models[model];
  if (!m) return null;
  const v = m.samples[variant % m.samples.length];
  const correct = measurement(model, v);
  const options = model === 'rank' ? ['秩为 0','秩为 1','秩为 2'] : [correct,
    measurement(model,m.samples[(variant+1)%m.samples.length]),measurement(model,m.samples[(variant+2)%m.samples.length])];
  if (model !== 'rank') options.splice(variant % 3,0,options.shift());
  const answer = options.indexOf(correct);
  return {
    prompt: `${controls}。将${variable}设为 ${v} ${inputUnit}，${lab.observable || '结果'}是多少？${lab.resultUnit ? '选择最接近的值。' : ''}`,
    options, answer, hint:m.formula,
    feedback: options.map((o,i)=> i===answer ? `正确，${m.formula} 结果为${correct}。` : `再检查一次。得到“${o}”时，你代入的${variable}是 ${v} ${inputUnit} 吗？${m.formula}`),
  };
}
export function modelFrames(lab) {
  if (lab?.kind !== 'simulation') return null;
  if (lab.model === 'binary') {
    const value = 13;
    return searchSteps(value).map(({lo,hi,mid,answer},step) => ({
      label: `区间 [${lo}, ${hi}]`, change: `比较 ${mid} 和 ${value}`,
      detail: `中点取 ⌊(${lo} + ${hi}) / 2⌋ = ${mid}。` + [
        `中点过大，右端点更新为 ${mid-1}。`, '目标与中点相等，查找结束。', `中点过小，左端点更新为 ${mid+1}。`,
      ][answer], value, step,
    }));
  }
  const model = models[lab.model];
  if (!model) return null;
  return lab.values.map(value => ({
    label: `${lab.variable} ${value} ${lab.inputUnit||''}`, change: `只改变${lab.variable}`,
    detail: `${model.formula} 本组得到${measurement(lab.model,value)}。`, value,
  }));
}
