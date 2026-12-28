import {supportsOhmBench} from '../../../world-design-app/public/classroom-models.js';

const experiments = {
  'sliding-friction': {
    match: /(?:摩擦|粗糙).{0,24}(?:滑行|停止|小车|滑动|距离)|(?:滑行|停止|小车|滑动|距离).{0,24}(?:摩擦|粗糙)|(?:friction|coefficient).{0,40}(?:sliding|stopping)|sliding friction/i,
    title: '滑行距离对照台', variable: '滑动摩擦系数', inputUnit: '',
    observable: '停止距离', resultUnit: 'm', values: [0.15, 0.3, 0.6],
    controls: '锁轮滑车 · 初速度 3.0 m/s · 水平面 · g = 9.81 m/s²',
    prompt: '先预测摩擦系数变大后滑车会滑多远。逐组更换表面并释放锁住车轮的滑车，用三组数据提交结论。',
    explanation: '在相同初速度下，摩擦系数越大，减速越快，停止距离越短。',
    boundary: '只讨论滑动摩擦，使用锁轮滑车或滑块。测量中的操纵量是摩擦系数；不要把表面粗糙度与摩擦系数等同。',
  },
  'pendulum-period': {
    match: /单摆|摆长.{0,12}周期|\bpendulum\b/i,
    title: '单摆对照台', variable: '摆长', inputUnit: 'm', observable: '周期', resultUnit: 's',
    values: [0.25, 0.5, 1], controls: '初始摆角 8° · 相同摆球 · g = 9.81 m/s²',
    prompt: '先预测周期如何变化，只改变摆长，运行并记录三组结果。',
    explanation: '小摆角条件下，摆长越长，单摆周期越长。',
  },
  'ohm-current': {
    match: /欧姆定律|电阻.{0,20}电流|电流.{0,20}电阻|ohm(?:'s law)?/i,
    title: '电流对照台', variable: '电阻', inputUnit: 'Ω', observable: '电流', resultUnit: 'A',
    values: [3, 6, 12], controls: '电源电压 6 V · 单个理想电阻',
    prompt: '先预测电阻如何影响电流，再逐组切换电阻并读表，比较三次读数。',
    explanation: '固定电压时，电阻越大，电流越小。',
  },
};

export function experimentFor(title) {
  const match = Object.entries(experiments).find(([, config]) => config.match.test(title));
  if (!match) return null;
  const [model, { match: _match, ...params }] = match;
  if(model==='ohm-current' && !supportsOhmBench(title)) return null;
  return { kind: 'comparison', model, ...params };
}

export function labFor(title, experiment) {
  if (experiment) return { ...experiment, kind: 'simulation' };
  const models = [
    [/二分查找|折半与?查找|二分搜索|binary search/i, 'binary', '折半查找实验', '查找目标', [3, 8, 13], '升序整数 1 至 15，闭区间，取中点时向下取整'],
    [/一次函数|直线斜率|linear function/i, 'slope', '斜率与直线', '斜率 k', [-2, 0, 2], 'y = kx + 1，观察 x = 2 时的函数值'],
    [/二次函数|抛物线|quadratic function/i, 'quadratic', '抛物线的开口', '系数 a', [-1, 0.5, 2], 'y = ax²，观察 x = 2 时的函数值'],
    [/矩阵.{0,4}秩|矩阵秩|matrix rank/i, 'rank', '两列之间的关系', '右下角元素 t', [1, 2, 3], '矩阵为 [[1,1],[2,t]]，比较列向量与秩'],
    [/平均数|算术平均|arithmetic mean/i, 'mean', '平均数的移动', '第五个数据', [2, 6, 16], '固定前四个数据 2、3、4、5'],
  ];
  const hit = models.find(([match]) => match.test(title));
  if (!hit) return null;
  const [, model, name, variable, values, controls] = hit;
  return { kind: 'simulation', model, title: name, variable, values, controls };
}
