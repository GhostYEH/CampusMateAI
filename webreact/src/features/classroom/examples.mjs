import { compileOnline } from "./design.mjs";

// Hand-authored lessons are available even on a disconnected browser. They
// are always labelled as examples and never substituted for an unknown topic.
const library = [
  {
    topic: "机会成本", subject: "经济学", title: "免费的活动也有成本吗？", task: "情境判断",
    goal: "能说出一次选择中放弃的最佳替代方案，并解释它为什么有价值。",
    warm: { question: "周六上午只有两个选择。你去看免费展览，就不能做收入 80 元的兼职。看展的机会成本是什么？", right: "放弃的 80 元兼职收入", wrong: "零，因为门票免费", why: "同一个上午只能用一次。门票为零，仍然要放弃兼职带来的 80 元收入。" },
    cards: [
      {title: "先找出互斥的选择", body: "如果选了甲就不能选乙，才有取舍。把真正可行、又会占用同一份资源的方案列出来。已经选中的那一项带来的是收益。", example: "今晚只能做一件事。你选了去练球，就放弃了在同一时段看电影的快乐。"},
      {title: "只比较放弃的最佳方案", body: "机会成本等于被放弃的最佳替代方案的价值。如果两个备选也互相排斥，你本来最多只能得到其中一个。", example: "你用一小时排练节目，错过了两份同时开始的兼职。报酬分别是 45 和 60 元，若只比较报酬，机会成本就是 60 元。"},
    ],
    pitfall: "把所有备选的价值加起来，会把同一份时间重复计算。快乐、休息和经验也可能有价值。",
    game: {mode:"rounds",prompt:"你有一间空教室，周日下午只能安排一项活动。根据每轮给出的条件做选择。",
      steps:[
        {text:"选择自用。唯一可行的替代方案是出租，净收入 90 元。你放弃了什么？",right:"90 元租金",wrong:"自用带来的收获",why:"自用是已经选择的方案，租金才是因此放弃的价值。"},
        {text:"仍然自用。另一位租客也来询价，净收入 130 元。只比较收入，机会成本是多少？",right:"130 元",wrong:"220 元",why:"只能租给其中一位，最高可得 130 元。"},
        {text:"报价 130 元的租客临时取消，原来 90 元的租约依然可签。现在呢？",right:"90 元",wrong:"130 元",why:"已经取消的方案不再可行，需要重新比较剩下的选择。"},
      ]},
    transfer: {question:"决赛与旅行撞期了。你更重视参赛，最终放弃了一次很期待的免费旅行。能说机会成本为零吗？",right:"不能，要看那次旅行对你的价值",wrong:"能，因为没有损失现金",why:"免费旅行是被放弃的可行选择，它的体验对你有价值。"},
    recall:"说出你今天做的一个决定。你原本还能做什么？其中哪个选择最有价值？",
    reference:"比如我用午休练琴，放弃了散步和午睡。两者只能选一个，我当时最需要休息，因此机会成本是午睡带来的恢复。",
    next:"沉没成本为什么会影响选择",
  },
  {
    topic:"为什么看见云却没有下雨",subject:"地理",title:"有云就一定会下雨吗？",task:"过程排序",
    goal:"用水滴大小、上升气流和云下湿度解释地面是否有雨。",
    warm:{question:"抬头看见厚厚的云，能仅凭这一点断定脚下马上要下雨吗？",right:"还要看水滴能否落到地面",wrong:"云里有水，就一定会下雨",why:"云中有小水滴或冰晶。它们能否长大、落下并到达地面，取决于多种条件。"},
    cards:[
      {title:"从云滴到雨滴",body:"以温暖的云为例，微小云滴下落得很慢，容易随上升气流移动。较大的水滴下落得较快，会碰到并合并其他小水滴。",example:"想象两滴大小不同的水相继往下落，后面较大的一滴追上前面的小滴，合并后又大了一点。"},
      {title:"落出云底以后",body:"当水滴相对空气的下落速度大过当地的上升气流速度，它就能向地面移动。若下方空气很干，小雨滴还可能在半途完全蒸发。",example:"有时云下拖着一条灰色的雨线，越向下越淡，地面却是干的。这种现象叫雨幡。"},
    ],
    pitfall:"从云底落下和到达地面是两个判断。观察地面有没有雨，要把云下这段路也考虑进去。",
    game:{mode:"order",prompt:"追踪一滴最终没有落地的水，按事件发生的先后还原它的经历。",steps:[
      {text:"小云滴碰并成一颗较大的水滴",why:"这颗水滴先在暖云中长大。"},
      {text:"水滴向下穿过云底",why:"水滴的下落速度超过了当地上升气流的速度。"},
      {text:"在云下的干空气中完全蒸发",why:"落出云底后才进入这层干空气。"},
    ]},
    transfer:{question:"两阵大小相近的雨滴从同样的高度落下，温度和风相同。哪一阵更可能到达地面？",right:"经过较湿空气的一阵",wrong:"经过较干空气的一阵",why:"其他条件相同，湿度较高时雨滴蒸发得慢一些。"},
    recall:"为什么云下可能有雨线，站在地面却感觉不到雨？",reference:"有些雨滴已离开云底，但在到达地面前进入干燥空气，逐渐变小并完全蒸发。",
    next:"为什么山的两侧降水不同",
  },
  {
    topic:"英语问路",subject:"英语",title:"听到 turn right，在哪里转？",task:"线索配对",
    goal:"听懂三个常用的英文指路表达，遇到不清楚的地标会追问。",
    warm:{question:"对方说 Turn right at the library. 你应该在哪里右转？",right:"到图书馆时",wrong:"立刻右转",why:"at the library 给出了执行转弯动作的地点。"},
    cards:[
      {title:"先听动作，再找位置",body:"把指路句拆成动作和地标。turn left 是向左转，go straight 是直走。at 后面常跟执行动作的位置。",example:"Turn left at the bank. 到银行那里再左转。"},
      {title:"遇到歧义就确认",body:"如果沿途有两个相似的地标，重复关键信息，再用一个能区分它们的特征提问。",example:"Do you mean the bank next to the park? 你指的是公园旁边那家银行吗？"},
    ],
    pitfall:"go past 意思是从某处经过。如果对方让你 go past the gate，走到门口还要继续往前。",
    game:{mode:"pairs",prompt:"你正在去车站的路上。把英语提示和地图上要做的动作配对。",steps:[
      {text:"Go past the school.",right:"经过学校，继续前进",why:"past 表示从旁边经过。"},
      {text:"Turn left at the bridge.",right:"到桥边左转",why:"at the bridge 指明了转弯点。"},
      {text:"Stop in front of the station.",right:"停在车站前",why:"in front of 指向车站前方的位置。"},
    ]},
    transfer:{question:"街上有两家咖啡店。对方让你在咖啡店转弯，怎样确认自己没找错？",right:"Do you mean the café by the river?",wrong:"How much is a coffee?",why:"by the river 提供了可以区分两家店的位置线索。"},
    recall:"你要提醒朋友先经过公园，再到医院右转。你会怎么说？",reference:"Go past the park. Then turn right at the hospital.",
    next:"用英语描述两个地点的相对位置",
  },
];

export const examples = library.map(({topic,title,subject,task})=>({topic,title,subject,task}));
export function exampleLesson(topic) {
  const draft=library.find(item=>item.topic===topic);
  return draft && compileOnline({topic,level:"start"},draft,"sample");
}
