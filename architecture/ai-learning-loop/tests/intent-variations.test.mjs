import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCourse} from '../course/course-parser.mjs';
import {labFor,experimentFor} from '../course/simulations.mjs';
import {selectApproach} from '../course/lesson-planning.mjs';

const variations=[
  ['小学音乐：从两次录音中的旋律和速度找出情绪变化的证据','evidence'],
  ['语文：根据这段对话续写人物后来的经历','creation'],
  ['用英语点一杯咖啡，听错后向店员再次确认','conversation'],
  ['钢琴：学习左右手交替弹奏，逐步检查指法','procedure'],
  ['初二物理：单摆，写一篇面向低年级的科普短文','creation'],
  ['计算机：分析排序函数性能并用反例说明最坏情况','reasoning'],
  ['设计一套可重复的单摆实验并记录每组周期','experiment'],
  ['初中信息技术：查出这段程序的错误并解释修复过程','debugging'],
  ['语文写作：比较两篇影评，分析观点有何不同','evidence'],
  ['英语：请写一封邀请函，检查礼貌程度','creation'],
  ['历史博物馆：依据展品信息写一份导览词','creation'],
  ['环境科学：帮学校选择节电方案并说明收益与代价','project'],
];

test('不同材料的教学动作能区分创作、论证、演奏、交流与实验',async()=>{
  for (const [courseName,expected] of variations) {
    const spec=await parseCourse({courseName});
    const lab=labFor(courseName,experimentFor(courseName));
    assert.equal(selectApproach(spec,lab?.model).kind,expected,courseName);
  }
});
