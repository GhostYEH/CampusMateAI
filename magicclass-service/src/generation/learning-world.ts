const WORLDS = {
  'learning-world:observatory': {
    name: '星空观测站',
    subjects: '天文、轨道、数学、几何、物理观测',
    indicators: [/天文|星系|恒星|行星|太阳系|卫星|万有引力|引力轨道|天体|开普勒|星座|凌星|astronomy|planet|orbit/u, /几何|圆柱|圆锥|空间坐标|透视|三维投影|几何变换|geometry/u, /光谱|光学|望远镜|反射定律|折射|双缝干涉|衍射/u],
  },
  'learning-world:forest': {
    name: '自然考察地',
    subjects: '生态、地理、生物观察、自然调查',
    indicators: [/生态|生物多样性|食物链|食物网|栖息地|生态位|ecology|ecosystem/u, /光合作用|种群|动植物|群落|湿地|植被|森林|物种|photosynthesis/u, /河流|水循环|地质|地貌|气候|流域|分水岭|沉积|自然地理|等高线|上升流|埃克曼/u],
  },
  'learning-world:archive': {
    name: '遗迹档案城',
    subjects: '历史、考古、人文、文学、社会变迁',
    indicators: [/工业革命|丝绸之路|古代文明|文化遗产|历史|考古|博物馆|archaeology|history/u, /唐朝|宋代|明清|文艺复兴|古希腊|古罗马|殖民/u, /文学|诗词|古文|社会变迁|政治制度|古籍/u],
  },
  'learning-world:workshop': {
    name: '工程实验港',
    subjects: '电学、电路、编程、工程实验、能源',
    indicators: [/欧姆定律|串联|并联|基尔霍夫|电路|电磁感应|\brlc\b|ohm|circuit/u, /电流|电阻|电压|电功率|电容|电感|发电|能源|电机|电池|voltage|resistance/u, /工程|编程|数据结构|控制系统|传感器|机械|算法|programming/u],
  },
} as const;

export type LearningWorldStyle = keyof typeof WORLDS;

export const LEARNING_WORLD_GUIDE = Object.entries(WORLDS)
  .map(([style, { name, subjects }]) => `${style}（${name}，${subjects}）`)
  .join('、');

export function isLearningWorldStyle(style: unknown): style is LearningWorldStyle {
  return typeof style === 'string' && Object.hasOwn(WORLDS, style);
}

export function learningWorldName(style: LearningWorldStyle): string {
  return WORLDS[style].name;
}

const COURSE_CONTEXT_MARKER = '\n\n请结合以下已授权课程上下文生成内容：\n';
const COURSE_REFERENCE = /本课(?:程|讲义|资料)|这门课|这节课|所选课程|课程(?:讲义|资料|大纲|章节)|第[一二三四五六七八九十百零〇\d]+(?:章|节|单元)|\b(?:this course|course materials|chapter \d+)\b/iu;

export function homeLearningPrompt(learnerContent: string, gatewayPrompt: string): string {
  const content = learnerContent.trim();
  if (!COURSE_REFERENCE.test(content)) return content;
  const boundary = gatewayPrompt.indexOf(COURSE_CONTEXT_MARKER, content.length);
  if (boundary < 0) return content;
  const context = gatewayPrompt.slice(boundary + COURSE_CONTEXT_MARKER.length).trim();
  return context ? `${content}\n\n相关课程资料（如缺失或与学习目标无关，则使用学科通用知识完成学习内容）：\n${context}` : content;
}

/** Explicit domains in the learner's own content take precedence over course context. */
export function matchLearningWorld(content: string): LearningWorldStyle | undefined {
  const text = content.normalize('NFKC').toLowerCase();
  let winner: LearningWorldStyle | undefined;
  let highest = 0;
  for (const style of Object.keys(WORLDS) as LearningWorldStyle[]) {
    const score = WORLDS[style].indicators.reduce((total, indicator, index) =>
      total + (indicator.test(text) ? 3 - index : 0), 0);
    if (score > highest) {
      winner = style;
      highest = score;
    } else if (score === highest) {
      winner = undefined;
    }
  }
  return winner;
}
