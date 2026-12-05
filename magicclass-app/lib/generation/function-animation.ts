import type { GeneratedInteractiveContent } from '@magicclass/generation';
import type { Action } from '@/lib/types/action';
import type { SceneOutline } from '@/lib/types/generation';
import { functionAnimationPage, type FunctionAnimationMode } from './function-animation-page';

/**
 * Deterministic, autoplaying function visualizations. The outline model is
 * still free to plan a demo, but the classroom pipeline does not depend on an
 * LLM writing canvas code or on a learner discovering a "play" button.
 */
export const FUNCTION_ANIMATION_MARKER = 'classroom-animation:';

export const FUNCTION_ANIMATION_OUTLINE_GUIDE = [
  'For a lesson about functions, graphs, derivatives, limits, rates of change or transformations, include one interactive animated demonstration.',
  'Use type="interactive" and widgetOutline={challengeType:"classroom-animation:secant-tangent"} for a secant-to-tangent graph, or challengeType="classroom-animation:parameter" for a parameter-change graph. The page should autoplay and stay readable without narration.',
].join('\n');

const FUNCTION_TOPIC_RE =
  /函数|曲线|图像|导数|切线|割线|斜率|极限|变化率|瞬时|抛物线|坐标|单调|极值|最值|平移|伸缩|对称|三角函数|指数函数|对数函数|一次函数|二次函数|微积分|代数|几何|function|graph|curve|derivative|tangent|secant|slope|limit|parabola|calculus/i;

const MATH_SPECIFIC_RE =
  /导数|切线|割线|斜率|极限|变化率|瞬时|抛物线|坐标|单调|极值|最值|平移|伸缩|对称|三角函数|指数函数|对数函数|一次函数|二次函数|微积分|代数|几何|derivative|tangent|secant|slope|limit|parabola|calculus/i;

const ANIMATION_SIGNAL_RE =
  /动态|动画|演示|变化|趋近|逼近|滑动|拖动|探索|观察|animate|animation|demo|interactive|explore/i;

export interface FunctionAnimationContent extends GeneratedInteractiveContent {
  actions?: Action[];
}

function outlineText(outline: SceneOutline): string {
  return [outline.title, outline.description, ...(outline.keyPoints ?? [])].join(' ');
}

export function isFunctionTopic(text: string): boolean {
  if (!FUNCTION_TOPIC_RE.test(text)) return false;
  return MATH_SPECIFIC_RE.test(text);
}

export function inferFunctionAnimationMode(text: string): FunctionAnimationMode {
  return /导数|切线|割线|斜率|极限|变化率|瞬时|derivative|tangent|secant|slope|limit/i.test(text)
    ? 'secant'
    : 'parameter';
}

/** Recognize both our explicit marker and a model-authored animated demo. */
export function isPlannedFunctionAnimation(outline: SceneOutline): boolean {
  if (outline.type !== 'interactive') return false;
  if (outline.widgetType === 'game') return false;

  const marker = outline.widgetOutline?.challengeType ?? '';
  if (marker.startsWith(FUNCTION_ANIMATION_MARKER)) return true;

  const text = outlineText(outline);
  return isFunctionTopic(text) && ANIMATION_SIGNAL_RE.test(`${outline.title} ${outline.description}`);
}

/**
 * Guarantee one animated demonstration in function lessons. It is inserted
 * after the first teaching slides and before the practice quiz, using the
 * preceding explanations as its focus.
 */
export function ensureFunctionAnimationOutline(
  outlines: SceneOutline[],
  requirement: string,
): SceneOutline[] {
  if (outlines.some(isPlannedFunctionAnimation)) return outlines;

  const topicText = [requirement, ...outlines.map(outlineText)].join(' ');
  if (!isFunctionTopic(topicText)) return outlines;

  const teachingSlides = outlines.filter((outline) => outline.type === 'slide');
  if (teachingSlides.length < 2) return outlines;

  const zh = /[\u3400-\u9fff]/u.test(topicText);
  const quizIndex = outlines.findIndex((outline) => outline.type === 'quiz');
  const insertAt = quizIndex > 2 ? Math.min(3, quizIndex) : Math.min(3, outlines.length);
  const previousSlides = outlines
    .slice(0, insertAt)
    .filter((outline) => outline.type === 'slide')
    .slice(-3);
  const focus = previousSlides[previousSlides.length - 1]?.title?.trim() || (zh ? '函数图像' : 'function graph');
  const mode = inferFunctionAnimationMode(topicText);

  const animation: SceneOutline = {
    id: `scene_animation_${Date.now().toString(36)}`,
    type: 'interactive',
    title: zh ? `动画演示：${focus}` : `Animated demo: ${focus}`,
    description: zh
      ? '用自动播放的图形动画观察函数图像、割线和切线如何一起变化。'
      : 'Watch how the graph, secant and tangent change together in an autoplaying visual demo.',
    keyPoints: previousSlides
      .flatMap((outline) => outline.keyPoints ?? [])
      .map((point) => point.trim())
      .filter(Boolean)
      .slice(0, 4),
    teachingObjective: zh
      ? '把函数关系从符号转化为可观察的图像变化'
      : 'Turn the function relationship into an observable graph change',
    estimatedDuration: 120,
    order: insertAt + 1,
    widgetType: 'diagram',
    widgetOutline: {
      concept: focus,
      diagramType: 'system',
      challengeType: `${FUNCTION_ANIMATION_MARKER}${mode}`,
    },
  };

  return [...outlines.slice(0, insertAt), animation, ...outlines.slice(insertAt)].map(
    (outline, index) => ({ ...outline, order: index + 1 }),
  );
}

function buildActions(outline: SceneOutline, zh: boolean, mode: FunctionAnimationMode): Action[] {
  if (mode === 'parameter') {
    return [
      {
        id: `${outline.id}_anim_1`,
        type: 'speech',
        text: zh
          ? '老师：先看参数 a 变化时，抛物线怎样变宽、变窄，最后怎样翻折。'
          : 'Teacher: Watch how the parabola widens, narrows and finally flips as a changes.',
      },
      {
        id: `${outline.id}_anim_2`,
        type: 'widget_setState',
        state: { phase: 'parameter' },
      },
      {
        id: `${outline.id}_anim_3`,
        type: 'speech',
        text: zh
          ? '小陈：a 越大，图像越窄；a 越小，图像越宽。虚线是 a = 1 的参照。'
          : 'Chen: Larger a narrows the graph; smaller a widens it. The dashed curve is a = 1.',
      },
      {
        id: `${outline.id}_anim_4`,
        type: 'widget_setState',
        state: { phase: 'flip' },
      },
      {
        id: `${outline.id}_anim_5`,
        type: 'speech',
        text: zh
          ? '老师：当 a 小于 0，图像关于 x 轴翻折，开口向下。参数改变的是形状，不是 x 本身。'
          : 'Teacher: When a is negative the graph flips over the x-axis. The parameter changes the shape, not x itself.',
      },
    ];
  }

  return [
    {
      id: `${outline.id}_anim_1`,
      type: 'speech',
      text: zh
        ? '老师：先看动画。点 B 沿曲线向 A 靠近，注意橙色割线怎样跟着转动。'
        : 'Teacher: Watch the animation. As B moves toward A, notice how the orange secant rotates.',
    },
    {
      id: `${outline.id}_anim_2`,
      type: 'widget_setState',
      state: { phase: 'approach' },
    },
    {
      id: `${outline.id}_anim_3`,
      type: 'speech',
      text: zh
        ? '小陈：h 越来越小，割线斜率 k 从 3.2 慢慢靠近 2。'
        : 'Chen: As h shrinks, the secant slope k moves from 3.8 toward 2.',
    },
    {
      id: `${outline.id}_anim_4`,
      type: 'widget_highlight',
      target: '#v2',
      content: zh ? '盯住这个斜率值' : 'Watch this slope value',
    },
    {
      id: `${outline.id}_anim_5`,
      type: 'widget_setState',
      state: { phase: 'tangent' },
    },
    {
      id: `${outline.id}_anim_6`,
      type: 'speech',
      text: zh
        ? '老师：当 h 趋近 0，割线的极限位置就是切线，所以 f′(1) = 2。这就是导数的几何意义。'
        : 'Teacher: As h tends to 0, the secant reaches the tangent, so f′(1) = 2. That is the geometric meaning of the derivative.',
    },
  ];
}

export function generateFunctionAnimation(outline: SceneOutline): FunctionAnimationContent {
  const zh = /[\u3400-\u9fff]/u.test(outline.title);
  const marker = outline.widgetOutline?.challengeType ?? '';
  const mode: FunctionAnimationMode = marker === `${FUNCTION_ANIMATION_MARKER}parameter`
    ? 'parameter'
    : marker === `${FUNCTION_ANIMATION_MARKER}secant`
      ? 'secant'
      : inferFunctionAnimationMode(outlineText(outline));

  return {
    html: functionAnimationPage({ title: outline.title, zh, mode }),
    widgetType: 'diagram',
    widgetConfig: {
      type: 'diagram',
      diagramType: 'system',
      description: outline.description,
      profile: 'classroom-animation/1',
      animationMode: mode,
    },
    actions: buildActions(outline, zh, mode),
  };
}
