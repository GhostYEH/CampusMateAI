import {measurement} from './classroom-models.js';

// Return plain data so a saved round keeps its shuffled choices on reload.
export function instrumentRounds(type,shuffle) {
  const choice=(prompt,answer,others,why,hint)=>({prompt,answer,options:shuffle([answer,...others]),why,hint});
  const amps=v=>measurement('ohm-current',v);
  return type==='control'?[
    choice('基准为 6 V、6 Ω。要单独考察电阻的影响，选哪组对照？','6 V、12 Ω',['12 V、6 Ω','12 V、12 Ω'],
      '电压保持 6 V，只有电阻从 6 Ω 变到 12 Ω。','看清电压一栏，它必须与基准组相同，而且电阻要改变。'),
    choice('6 V、6 Ω 的电流是 '+amps(6)+'。改成 6 V、12 Ω 后怎样变化？',amps(12),[amps(3),amps(6)],
      '同样是 6 V，电阻翻倍，电流减半。','保持分子为 6，只把分母变为 12。'),
    choice('若两组分别为 6 V、6 Ω 和 12 V、12 Ω，能据此说电阻没有影响吗？','不能，电压也变了',['能，读数相同','能，电阻不同'],
      '两组都是 1 A，但电压和电阻同时改变，无法单独归因。','判断一个因素的作用，需要排除其他变化。')
  ]:[
    choice('理想电路为 6 V、12 Ω。哪条记录的数值和电流单位都正确？',amps(12),['0.5 V','5 A'],
      '电流的单位是安培，6 除以 12 等于 0.5。','先检查单位，再用电压除以电阻。'),
    choice('模拟抄表记录为 0.52 A，参考值为 0.50 A。绝对误差是多少？','0.02 A',['0.02 Ω','0.52 A'],
      '绝对误差是读数与参考值之差的绝对值，单位仍是安培。','计算两数之差的绝对值，保留电流单位。'),
    choice('只凭这一条差值，能否判断误差来自哪里？','还要复测，并检查仪表和读数过程',['一定是电源变化','一定是抄错了'],
      '这条记录只用于模拟误差分析。有差异并不能指明原因。','同样的差值可能来自不同环节。')
  ];
}

export function decisionRounds(id) {
  return id==='project-pilot'?[
    ['先把成功条件写清楚。','试点范围和做法','可以观察的成效指标'],
    ['试点时间缩短一半，怎样判断是否推广？','用作对照的数据和采集时间','继续或停止推广的判断标准']
  ]:[
    ['围绕同一目标，提出两种不同的做法。','方案甲','方案乙'],
    ['实施时间减半，仍要达到原目标。按同一标准比较两种方案。','你会怎样选择？','比较依据和放弃另一方案的理由']
  ];
}
