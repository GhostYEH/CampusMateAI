import {compileExploration} from '../architecture/ai-learning-loop/course/exploration.mjs'

// These are authored examples, compiled by the same generator as local courses.
function lesson(title,model,prompt,options,answer,reason) {
  return {title,interaction:{type:'choice',validator:'choice',params:{
    exploration:compileExploration(model),prompt,success:reason,
    options:options.map((text,i)=>({id:'opt-'+i,text,correct:i===answer,
      diagnosis:i===answer?reason:'这与刚才的观察不一致。',remedy:'回看探究记录，再检查题目条件。'}))
  }}}
}

export const inquiries=[
  lesson('逻辑｜花园该浇水了吗',{
    kind:'logic',title:'同时满足两个条件',context:'花园给自动浇水器设了两道条件。用四种组合判断开泵信号。',
    p:'土壤偏干',q:'水箱有水',operator:'and'
  },'为了避免空转，水箱无水时，即使土壤很干也要怎样做？',
    ['立即开泵','保持停泵','等到夜晚开泵'],1,'开泵需要两个条件同时成立，水箱无水时不满足。'),
  lesson('数学｜租车费用怎么变',{
    kind:'quantity',title:'固定费用与骑行时长',context:'每次租车收取 2 元服务费，再按每小时 3 元计费。只考虑整小时。',
    x:'骑行时长（小时）',y:'总费（元）',inputs:[1,2,4],steps:[{op:'multiply',n:3},{op:'add',n:2}]
  },'如果一次骑行 5 小时，合计要付多少钱？',['15 元','25 元','17 元'],2,'5 小时的骑行费是 15 元，另加一次 2 元服务费。'),
  lesson('物联网｜按钮消息去了哪里',{
    kind:'network',title:'追踪一次上报',context:'沿着本实验室的操作上报路径，追踪从按下旋钮到游戏执行动作的过程。',
    nodes:['按压动作','交互台客户端','MQTT 代理','游戏网关','课堂面板'],
    links:[
      {from:0,to:1,relation:'输入事件先由设备端软件读取',why:'交互台客户端把输入转换为带序号的消息。'},
      {from:1,to:2,relation:'客户端向消息服务发布事件',why:'消息由代理按主题分发。'},
      {from:2,to:3,relation:'消息到达订阅了设备上报主题的接收端',why:'网关校验事件所属的课程和状态。'},
      {from:3,to:4,relation:'通过校验后，游戏执行本次操作',why:'课堂面板更新选项或实验记录，判分仍由游戏负责。'}
    ]
  },'切换课程后，网关收到上一课迟到的按键消息，应该如何处理？',
    ['按当前题目执行','按版本识别并忽略','直接提交本题'],1,'版本和状态序号可以阻止旧操作落到新题上。'),
  lesson('语文｜同一句话该怎么说',{
    kind:'cases',title:'根据对象调整表达',context:'请比较说话对象和目的。选出符合当前情境的说法。',
    cases:[
      {label:'借书',condition:'第一次见到管理员，想请教借书流程。',outcome:'您好，请问怎样借书？',alternative:'快告诉我借书流程。',why:'初次见面，礼貌提问更合适。'},
      {label:'通知',condition:'给全班发通知。已知明天下午三点在图书馆集合。',outcome:'明天下午三点在图书馆集合。',alternative:'明天找个时间集合吧。',why:'正式通知要交代清楚时间和地点。'},
      {label:'致谢',condition:'同学刚帮你整理了展板，想表达感谢。',outcome:'多亏你帮我整理展板，谢谢！',alternative:'明天继续帮我整理展板。',why:'点明对方的具体帮助，能传达谢意。'}
    ]
  },'要发布一条明确的排练通知，以下哪句信息完整？',
    ['周五下午四点在礼堂排练。','周五大家早点来。','这周去礼堂看看吧。'],0,'时间、地点和事项都明确。')
]
