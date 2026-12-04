import { describe, expect, it } from 'vitest';
import { generateSceneContent, generateSceneOutlinesFromRequirements } from '@magicclass/generation';

const requirement = { requirement: 'Explain unreliable narrators' };
const teaching = {
  id: 'narrator', type: 'slide', title: 'Narrator and evidence', description: 'Compare the narrator with other accounts.',
  keyPoints: ['Check a claim against its independent source.'], order: 1,
};

describe('course-wide practice generation', () => {
  it('plans a topic-specific quiz when the model only outlines a lesson', async () => {
    const response = await generateSceneOutlinesFromRequirements(requirement, undefined, undefined, async () =>
      JSON.stringify({ courseTitle: 'Unreliable narrators', outlines: [teaching] }));
    const practice = response.data?.outlines[1];
    expect(practice).toMatchObject({ type: 'quiz', order: 2, keyPoints: teaching.keyPoints });
    expect(practice?.description).toContain('Unreliable narrators');
    if (!practice) throw new Error('Missing practice outline');

    const question = {
      type: 'single', question: 'What evidence best tests the narrator’s claim?',
      options: [{ label: 'A witness account', value: 'A' }, { label: 'The cover', value: 'B' }],
      answer: ['A'], analysis: 'A witness can provide independent evidence.', points: 1,
    };
    const unusable = await generateSceneContent(practice, async () => JSON.stringify([{ ...question, answer: ['missing'] }]));
    expect(unusable).toBeNull();
    const content = await generateSceneContent(practice, async () => JSON.stringify([question]));
    expect(content).toMatchObject({ questions: [question] });
  });

  it('keeps a quiz already present in the plan without adding a duplicate', async () => {
    const quiz = { ...teaching, id: 'practice', type: 'quiz', order: 2 };
    const response = await generateSceneOutlinesFromRequirements(requirement, undefined, undefined, async () =>
      JSON.stringify({ outlines: [teaching, quiz] }));
    expect(response.data?.outlines).toEqual([teaching, quiz]);
  });
});
