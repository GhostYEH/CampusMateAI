import { parseJsonResponse, type AICallFn, type GeneratedInteractiveContent } from '@magicclass/generation';
import { z } from 'zod';
import type { SceneOutline } from '@/lib/types/generation';
import { matchPageHtml } from './classroom-match-page';

// Only the per-scene outline API offers these two activities. Existing games
// and other entry points keep their original widget generation.
export const MATCH_OUTLINE_GUIDE = [
  'After a teaching slide, include ONE short hands-on matching game when learners can use the material just taught to identify a feature, example, or consequence. Keep the course practice quiz as a separate scene.',
  'For this activity use type="interactive", widgetType="game", widgetOutline={gameType:"puzzle",challengeType:"label-match",concept:"the specific relationship"}. Give the page a meaningful action title in the lesson language. Include the relationships and evidence from the previous slide in keyPoints.',
  'For a worked area-between-curves example using exactly y=2x and y=x² on [0,2], use challengeType="area-2x-x2" to let the learner place bounds and endpoints on the actual graph. Use this board only for those equations. When the topic would benefit more from an experiment, discussion or ordinary quiz, keep that activity.',
].join('\n');

const short = z.string().trim().min(1).max(80);
const pairSchema = z.object({
  label: short,
  target: z.string().trim().min(1).max(120),
  reason: z.string().trim().min(1).max(220),
});
const pairList = z.object({ pairs: z.array(pairSchema).min(2).max(4) });

export type MatchPair = z.infer<typeof pairSchema>;
export interface MatchRound {
  prompt: string;
  labels: string[];
  targets: string[];
  // The correct target index for each label. Some boards include distractors.
  answers: number[];
  reasons: string[];
  hint?: string;
}
export interface MatchBoard {
  title: string;
  zh: boolean;
  graph: boolean;
  rounds: MatchRound[];
  conclusion: string;
}

export function isPlannedMatch(outline: SceneOutline) {
  return outline.type === 'interactive' && outline.widgetType === 'game' &&
    ['label-match', 'area-2x-x2'].includes(outline.widgetOutline?.challengeType ?? '');
}

/**
 * Guarantee one matching game in a generated course. The outline model is
 * allowed to choose activities freely, but when it skips the game entirely the
 * lesson reaches the classroom as plain explanation + quiz. Insert one board
 * before the first quiz (or after the opening slides) using the material the
 * learner has just seen.
 */
export function ensureClassroomMatchOutline(outlines: SceneOutline[]): SceneOutline[] {
  if (outlines.some(isPlannedMatch)) return outlines;

  const teachingSlides = outlines.filter((outline) => outline.type === 'slide');
  if (teachingSlides.length < 2) return outlines;

  const zh = /[\u3400-\u9fff]/u.test(
    outlines.map((outline) => `${outline.title} ${outline.description}`).join(' '),
  );
  const quizIndex = outlines.findIndex((outline) => outline.type === 'quiz');
  const insertAt = quizIndex > 1 ? quizIndex : Math.min(2, outlines.length);

  const previousSlides = outlines
    .slice(0, insertAt)
    .filter((outline) => outline.type === 'slide')
    .slice(-2);
  const keyPoints = previousSlides
    .flatMap((outline) => outline.keyPoints)
    .map((point) => point.trim())
    .filter(Boolean)
    .slice(0, 4);
  const focus = previousSlides[previousSlides.length - 1]?.title.trim();

  const game: SceneOutline = {
    id: `scene_match_${Date.now().toString(36)}`,
    type: 'interactive',
    title: zh
      ? `小游戏：${focus ? `${focus} · ` : ''}概念配对`
      : `Mini-game: ${focus ? `${focus} · ` : ''}match the concepts`,
    description: zh
      ? '把刚学的核心概念与对应例子或描述配对，立即检验是否真正理解。'
      : 'Match each core concept with its example or description to check understanding.',
    keyPoints:
      keyPoints.length > 0
        ? keyPoints
        : [zh ? '本课核心概念与对应例子' : 'Core concepts and their examples'],
    teachingObjective: zh ? '通过配对检查概念理解' : 'Check conceptual understanding by matching',
    estimatedDuration: 180,
    order: insertAt + 1,
    widgetType: 'game',
    widgetOutline: {
      concept: focus ?? (zh ? '本课核心概念' : 'Core lesson concepts'),
      gameType: 'puzzle',
      challengeType: 'label-match',
      challenge: zh
        ? '把左侧概念拖到右侧对应的例子或描述上。'
        : 'Drag each concept onto its matching example or description.',
      playerControls: zh ? ['选择标签', '拖放到目标'] : ['Select a label', 'Drag it onto a target'],
    },
  };

  return [...outlines.slice(0, insertAt), game, ...outlines.slice(insertAt)].map(
    (outline, index) => ({ ...outline, order: index + 1 }),
  );
}

export function areaBoard(title: string, zh: boolean): MatchBoard {
  return {
    title, zh, graph: true,
    rounds: [
      {
        prompt: zh ? '把上下边界放到对应的曲线上' : 'Place each boundary on its curve',
        labels: zh ? ['上边界', '下边界'] : ['Upper boundary', 'Lower boundary'],
        targets: ['y = 2x', 'y = x²'], answers: [0, 1],
        reasons: zh ? ['直线在区间内更高。', '抛物线在区间内更低。'] : ['The line is higher on this interval.', 'The parabola is lower on this interval.'],
        hint: zh ? '取 x = 1，直线高为 2，抛物线高为 1。再比较一次。' : 'At x = 1 the line is at 2 and the parabola at 1. Compare their heights.',
      },
      {
        prompt: zh ? '在横轴上标出积分的左右端点' : 'Mark the limits of integration on the x-axis',
        labels: zh ? ['左端点', '右端点'] : ['Left limit', 'Right limit'],
        targets: ['x = 0', 'x = 1', 'x = 2', 'x = 3'], answers: [0, 2],
        reasons: zh ? ['两条曲线在原点相交，区域从这里开始。', '两条曲线在 (2, 4) 相交，区域在这里结束。'] : ['The region begins at the origin.', 'The region ends at the intersection (2, 4).'],
        hint: zh ? '积分端点取两条曲线交点的横坐标。解 x² = 2x，再辨别左右。' : 'Solve x² = 2x, then order the two intersection coordinates.',
      },
    ],
    conclusion: zh ? '切片高为 2x − x²。从 0 积到 2，所围面积为 4/3。' : 'Integrating the slice height 2x − x² from 0 to 2 gives area 4/3.',
  };
}

export async function generateClassroomMatch(
  outline: SceneOutline, outlines: SceneOutline[], language: string | undefined, aiCall: AICallFn,
): Promise<GeneratedInteractiveContent | null> {
  // Titles are already generated in the course language (UI locale may differ).
  const zh = /[\u3400-\u9fff]/u.test(outline.title);
  let board: MatchBoard;
  if (outline.widgetOutline?.challengeType === 'area-2x-x2') {
    board = areaBoard(outline.title, zh);
  } else {
    const previous = outlines.filter((s) => s.type === 'slide' && s.order < outline.order)
      .sort((a, b) => b.order - a.order)[0];
    const response = await aiCall(
      'Create 2–4 unambiguous matching pairs supported by this lesson. Return JSON {"pairs":[{"label":"short concept","target":"distinct example or description","reason":"why they match, usable as corrective feedback"}]}. Write in the lesson language. Plain text only. Do not number the answers.',
      JSON.stringify({ language, title: outline.title, description: outline.description, keyPoints: outline.keyPoints,
        precedingSlide: previous && { title: previous.title, keyPoints: previous.keyPoints, description: previous.description } }),
    );
    const parsed = pairList.safeParse(parseJsonResponse(response));
    if (!parsed.success) return null;
    const { pairs } = parsed.data;
    const unique = (field: 'label' | 'target') => new Set(pairs.map((p) => p[field].normalize('NFKC').toLowerCase())).size === pairs.length;
    if (!unique('label') || !unique('target')) return null;
    board = {
      title: outline.title, zh, graph: false, conclusion: '',
      rounds: [{
        prompt: zh ? '把概念放到对应的实例或描述上' : 'Match each concept with its example or description',
        labels: pairs.map((p) => p.label), targets: pairs.map((p) => p.target),
        answers: pairs.map((_, i) => i), reasons: pairs.map((p) => p.reason),
      }],
    };
  }
  return {
    html: matchPageHtml(board), widgetType: 'game',
    widgetConfig: { type: 'game', gameType: 'puzzle', description: board.title, profile: 'classroom-match/1',
      scoring: { correctPoints: 100, penalty: 20 }, board },
  };
}
