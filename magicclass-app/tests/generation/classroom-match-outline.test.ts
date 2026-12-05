import { describe, expect, it } from 'vitest';
import {
  ensureClassroomMatchOutline,
  isPlannedMatch,
} from '@/lib/generation/classroom-match';
import type { SceneOutline } from '@/lib/types/generation';

function outline(partial: Partial<SceneOutline> & Pick<SceneOutline, 'id' | 'type' | 'title' | 'order'>): SceneOutline {
  return {
    description: `${partial.title} description`,
    keyPoints: [`${partial.title} key point`],
    ...partial,
  } as SceneOutline;
}

describe('ensureClassroomMatchOutline', () => {
  it('inserts one matching game before the first quiz and renumbers orders', () => {
    const outlines: SceneOutline[] = [
      outline({ id: 's1', type: 'slide', title: '导入', order: 1 }),
      outline({ id: 's2', type: 'slide', title: '平均变化率', order: 2 }),
      outline({ id: 's3', type: 'slide', title: '导数的定义', order: 3 }),
      outline({ id: 'q1', type: 'quiz', title: '概念检查', order: 4 }),
    ];

    const result = ensureClassroomMatchOutline(outlines);

    expect(result).toHaveLength(5);
    const game = result.find(isPlannedMatch);
    expect(game).toBeDefined();
    expect(game?.order).toBe(4);
    expect(result.map((item) => item.order)).toEqual([1, 2, 3, 4, 5]);
    expect(result[3]).toBe(game);
    expect(result[4].type).toBe('quiz');
  });

  it('leaves an existing matching game untouched', () => {
    const existing = outline({
      id: 'game1',
      type: 'interactive',
      title: '小游戏：概念配对',
      order: 3,
      widgetType: 'game',
      widgetOutline: { gameType: 'puzzle', challengeType: 'label-match' },
    });
    const outlines = [
      outline({ id: 's1', type: 'slide', title: '导入', order: 1 }),
      outline({ id: 's2', type: 'slide', title: '概念', order: 2 }),
      existing,
    ];

    expect(ensureClassroomMatchOutline(outlines)).toBe(outlines);
  });

  it('skips one-slide lessons that cannot support a matching board', () => {
    const outlines = [outline({ id: 's1', type: 'slide', title: '导入', order: 1 })];
    expect(ensureClassroomMatchOutline(outlines)).toBe(outlines);
  });
});
