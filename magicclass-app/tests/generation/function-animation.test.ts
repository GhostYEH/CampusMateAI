import { describe, expect, it } from 'vitest';
import {
  ensureFunctionAnimationOutline,
  generateFunctionAnimation,
  inferFunctionAnimationMode,
  isFunctionTopic,
  isPlannedFunctionAnimation,
} from '@/lib/generation/function-animation';
import type { SceneOutline } from '@/lib/types/generation';

function outline(partial: Partial<SceneOutline> & Pick<SceneOutline, 'id' | 'type' | 'title' | 'order'>): SceneOutline {
  return {
    description: `${partial.title} description`,
    keyPoints: [`${partial.title} key point`],
    ...partial,
  } as SceneOutline;
}

describe('function animation planning', () => {
  it('inserts one animated demo after the opening slides and before the quiz', () => {
    const outlines = [
      outline({ id: 's1', type: 'slide', title: '导入：瞬时速度', order: 1 }),
      outline({ id: 's2', type: 'slide', title: '平均变化率', order: 2 }),
      outline({ id: 's3', type: 'slide', title: '割线与切线', order: 3 }),
      outline({ id: 'q1', type: 'quiz', title: '概念检查', order: 4 }),
    ];

    const result = ensureFunctionAnimationOutline(outlines, '导数的概念与几何意义');

    expect(result).toHaveLength(5);
    const animation = result.find(isPlannedFunctionAnimation);
    expect(animation).toBeDefined();
    expect(animation?.order).toBe(4);
    expect(animation?.widgetOutline?.challengeType).toBe('classroom-animation:secant');
    expect(result[4].type).toBe('quiz');
    expect(result.map((item) => item.order)).toEqual([1, 2, 3, 4, 5]);
  });

  it('leaves an existing animated demo untouched', () => {
    const existing = outline({
      id: 'demo1',
      type: 'interactive',
      title: '动画演示：割线趋近切线',
      order: 3,
      widgetType: 'diagram',
      widgetOutline: { diagramType: 'system', challengeType: 'classroom-animation:secant' },
    });
    const outlines = [
      outline({ id: 's1', type: 'slide', title: '导入', order: 1 }),
      outline({ id: 's2', type: 'slide', title: '概念', order: 2 }),
      existing,
    ];

    expect(ensureFunctionAnimationOutline(outlines, '导数')).toBe(outlines);
  });

  it('does not mistake a programming function lesson for a math graph', () => {
    const outlines = [
      outline({ id: 's1', type: 'slide', title: 'Python 函数定义', order: 1 }),
      outline({ id: 's2', type: 'slide', title: '参数与返回值', order: 2 }),
    ];

    expect(isFunctionTopic('Python 函数定义与调用')).toBe(false);
    expect(ensureFunctionAnimationOutline(outlines, 'Python 函数')).toBe(outlines);
  });

  it('chooses a parameter animation for transformation topics', () => {
    expect(inferFunctionAnimationMode('二次函数图像的平移与伸缩')).toBe('parameter');
    expect(inferFunctionAnimationMode('导数的几何意义')).toBe('secant');
  });
});

describe('generateFunctionAnimation', () => {
  it('returns an autoplaying secant page with a synchronized action script', () => {
    const animation = generateFunctionAnimation(outline({
      id: 'demo1',
      type: 'interactive',
      title: '动画演示：割线趋近切线',
      order: 4,
      widgetType: 'diagram',
      widgetOutline: { diagramType: 'system', challengeType: 'classroom-animation:secant' },
    }));

    expect(animation.widgetType).toBe('diagram');
    expect(animation.html).toContain('requestAnimationFrame');
    expect(animation.html).toContain('SET_WIDGET_STATE');
    expect(animation.html).toContain('k(h)');
    expect(animation.html).toContain('切线');
    expect(animation.actions?.map((action) => action.type)).toEqual([
      'speech', 'widget_setState', 'speech', 'widget_highlight', 'widget_setState', 'speech',
    ]);
  });

  it('returns a parameter page when the outline asks for one', () => {
    const animation = generateFunctionAnimation(outline({
      id: 'demo2',
      type: 'interactive',
      title: '动画演示：参数变化',
      order: 4,
      widgetType: 'diagram',
      widgetOutline: { diagramType: 'system', challengeType: 'classroom-animation:parameter' },
    }));

    expect(animation.html).toContain('参数变化');
    expect(animation.html).toContain('y = a x');
    expect(animation.actions?.some((action) => action.type === 'widget_setState')).toBe(true);
  });
});
