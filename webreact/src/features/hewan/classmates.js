export const classmates = [
  { id: "answer", name: "小跃", trait: "爱抢答", intro: "看到新题就举手，点我听解题思路。" },
  { id: "notes", name: "小笺", trait: "爱记笔记", intro: "跟着每一步记题目、实验读数和反馈。" },
  { id: "ask", name: "阿澈", trait: "爱追问", intro: "换一个条件，再想想结论还成立吗？" },
];

// These classmates reason only from the presented task and visible observations.
// They never read the lesson package, choose on the dial or award a score.
export function explain(lesson) {
  if (!lesson) return null;
  const { title, mode, task, context, choices, detail, passed, actions } = lesson;
  if (passed) return {
    hint: "这次通过了！我想听听你怎么判断的。",
    answer: `这轮一共确认了 ${actions} 次操作。${detail ? "最后的记录是 " + detail : "可以对着小笺的笔记，把每一步的依据串起来。"}`,
    question: "换一道相似的题，你会先确认哪个条件？",
  };
  if (/可以提交|操作完成/.test(task)) return {
    hint: "先回看一遍刚才的选择，再提交判定。",
    answer: detail ? `我的核对清单是 ${detail}。再和题目要求对一遍吧。` : "我会从最后一步倒推，检查每一步是否都满足了题目的限制。",
    question: "哪一步最容易出错？有没有第二种办法核对它？",
  };
  const target = /(?:找到|查找)\s*(\d+)\s*号/.exec(context + " " + title);
  const range = /\[(\d+),\s*(\d+)\].*中点编号\s*(\d+)/.exec(task);
  if (target && range && mode === "二分查找") {
    const goal = Number(target[1]), mid = Number(range[3]);
    const right = goal > mid;
    return {
      hint: `我来！先比较目标 ${goal} 和中点 ${mid}。`,
      answer: goal === mid ? `中点正好是 ${goal}，已经找到目标，可以停止查找了。`
        : `编号按升序排列，${goal} ${right ? "大于" : "小于"} ${mid}。我会只留${right ? "右" : "左"}半边，把区间缩到 [${right ? mid + 1 : range[1]}, ${right ? range[2] : mid - 1}]。`,
      question: goal === mid ? "如果还有同号的机器人，怎样找到最靠左的那个？" : `如果编号改成降序，比较完 ${mid} 还会保留同一边吗？`,
    };
  }
  const truth = /P 为(真|假)，Q 为(真|假).*P 且 Q/.exec(task);
  if (truth) return {
    hint: "我把两个开关串起来想，只有两个都接通才会亮。",
    answer: `P 为${truth[1]}，Q 为${truth[2]}。“且”要求两项同时为真，所以这一组为${truth[1] === "真" && truth[2] === "真" ? "真" : "假"}。`,
    question: "如果把“且”改成“或”，这一组的结果会改变吗？",
  };
  const hours = /(?:取\s*|骑行\s*)(\d+)(?:，总费|\s*小时)/.exec(task);
  if (hours && /租车费用/.test(title)) return {
    hint: "先把一次性收费和按小时收费分开算。",
    answer: `骑行 ${hours[1]} 小时，租车费是 3 × ${hours[1]} 元，服务费只加一次。合计 ${3 * Number(hours[1]) + 2} 元。`,
    question: "租两次车，每次一小时，和连续骑两小时一样贵吗？",
  };
  if (/小车刹停距离/.test(title)) return {
    hint: detail ? "我会把三组路面按摩擦系数从小到大排一遍。" : "我猜摩擦越大，车就停得越快。先让三次的初速度相同。",
    answer: "同一辆车从相同速度开始刹车，摩擦越大，单位距离消耗的动能越多，所以停下所需的距离越短。",
    question: "如果第二次同时改变初速度，还能把距离变化归因于摩擦吗？",
  };
  if (/展签引用了谁/.test(title)) return {
    hint: "我先找这段话里能说明消息来源的词。",
    answer: /亲眼/.test(task) ? "“亲眼”表明写作者当时在场，可以判断是当事人自述。"
      : /据甲/.test(task) ? "“据甲的日记”说明信息来自别人的记录，这是转引。" : "注意“听说”和“年月不详”。定下事件时间之前，还需要找到带日期的记录。",
    question: "两份记录如果都引用同一本日记，能算两条独立证据吗？",
  };
  if (/云滴/.test(title)) return {
    hint: "我会沿着空气上升后的温度变化往下推。",
    answer: "湿空气上升，周围气压降低，空气膨胀冷却。水汽接近饱和后，在凝结核上凝结成小水滴。",
    question: "如果上升的空气很干，降温后一定能形成云滴吗？",
  };
  if (/诗句里的动与静/.test(title)) return {
    hint: "把诗句想成镜头，看看画面里什么在动。",
    answer: /鸣|上青天/.test(task) ? "我会选动景。鸣叫或飞上天空都让我们感到动作在发生。" : "我会看画面有没有连续变化。停泊的船和窗中的积雪都能构成静景。",
    question: "画面里如果只有声音没有位移，你还会觉得它是静止的吗？",
  };
  if (/按钮消息|关系图探究/.test(title + mode)) return {
    hint: "我沿着上报方向一次只找一跳。",
    answer: /上一课/.test(task) ? "课程版本已经变了，迟到的消息应该被忽略，避免上节课的按键影响新题。"
      : "按压由交互台客户端读取，经 MQTT 代理发给订阅它的游戏网关，校验通过后课堂面板才更新。",
    question: "同一次按键被重复投递两次，接收端怎么知道只应该处理一次？",
  };
  if (/同一句话|情境探究/.test(title + mode)) return {
    hint: "先分清是在请教、通知，还是道谢。",
    answer: /通知/.test(task) ? "我会逐项检查时间、地点和事项，读完就知道什么时候到哪里做什么。"
      : /帮|谢/.test(task) ? "我会把对方做的事说具体，再告诉对方这件事帮了我什么忙。" : "第一次见面可以先问好，再用“请问”说清想了解的事情。",
    question: "如果把听众从熟悉的同学换成陌生人，哪些信息要补充？",
  };
  if (mode === "节奏复现") return {
    hint: "停顿也占时间。我会先匀速打拍，再找鼓声。",
    answer: "听示范时按格默数，每个时隙都数一次。只标出听见鼓声的格子，重听时检查停顿的位置。",
    question: "如果把速度放慢一半，停顿所在的格子会变吗？",
  };
  if (/模型|实验/.test(mode)) return {
    hint: "先记下预测，每次只改变一个条件。",
    answer: detail ? `我记录到 ${detail}。先按输入值排序，再看相邻两组读数的变化方向是否一致。` : "我会让其他条件保持相同，选两组差别明显的输入，比较对应的读数，再用第三组验证趋势。",
    question: "多测一组中间值，能帮助排除哪些解释？",
  };
  return {
    hint: choices.length ? "我想先排除一个和题意冲突的选项。" : "我来梳理一下这一步要解决的问题。",
    answer: choices.length > 1
      ? `我会把“${choices[0]}”和“${choices[1]}”分别代回题目，对照条件找出两者会产生的不同结果。`
      : `先用自己的话复述“${task || title}”，分清已知条件和要验证的结论，再找一条能支持结论的证据。`,
    question: "如果只能保留一条证据，你会选哪一条？为什么？",
  };
}

export function recordStep(notes, lesson, scope) {
  if (!lesson?.task || /^正在/.test(lesson.task)) return notes;
  const { title, rev, task, actions, passed, detail, feedback, progress, context } = lesson;
  const key = JSON.stringify([scope, title, rev, actions, task, passed]);
  const lines = [...new Set([actions === 0 && context, task, detail, feedback].filter(Boolean))];
  const previous = notes.at(-1);
  const sameStep = previous?.key === key;
  if (sameStep && previous.progress === progress && JSON.stringify(previous.lines) === JSON.stringify(lines)) return notes;
  const source = scope === "local" ? "个人练习" : "同步课堂";
  const note = { key, title, actions, passed, progress, lines, source };
  return [...(sameStep ? notes.slice(0, -1) : notes.slice(-79)), note];
}

export function noteCaption({ source, actions, passed, progress }) {
  return [source, actions ? `第 ${actions} 步` : "开始探究", progress, passed && "已通过"].filter(Boolean).join(" · ");
}

export function formatNotes(notes) {
  return notes.map((note) => [note.title, noteCaption(note), ...note.lines].join("\n")).join("\n\n");
}
