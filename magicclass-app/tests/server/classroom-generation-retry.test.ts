import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ClassroomAlreadyExistsError } from '@/lib/server/classroom-storage';
import type { GenerateClassroomInput } from '@/lib/server/classroom-generation';

const mocks = vi.hoisted(() => ({
  resolveModel: vi.fn(),
  isProviderKeyRequired: vi.fn(),
  generateSceneOutlinesFromRequirements: vi.fn(),
  applyOutlineFallbacks: vi.fn(),
  generateSceneContent: vi.fn(),
  generateSceneActions: vi.fn(),
  createSceneWithActions: vi.fn(),
  reserveClassroom: vi.fn(),
  releaseClassroomReservation: vi.fn(),
  persistClassroom: vi.fn(),
  generateClassroomId: vi.fn(),
  generateMediaForClassroom: vi.fn(),
  replaceMediaPlaceholders: vi.fn(),
  generateTTSForClassroom: vi.fn(),
  callLLM: vi.fn(),
}));
const PBLGenerationErrorMock = vi.hoisted(
  () =>
    class PBLGenerationError extends Error {
      readonly statusCode?: number;

      constructor(message: string, options?: { statusCode?: number }) {
        super(message);
        this.name = 'PBLGenerationError';
        this.statusCode = options?.statusCode;
      }
    },
);

vi.mock('@/lib/server/resolve-model', () => ({
  resolveModel: mocks.resolveModel,
}));

vi.mock('@/lib/ai/providers', async (importOriginal) => ({
  // The module graph now reaches the settings store (stage store -> settings),
  // whose init reads PROVIDERS - keep the real exports and stub only the probe.
  ...(await importOriginal<typeof import('@/lib/ai/providers')>()),
  isProviderKeyRequired: mocks.isProviderKeyRequired,
}));

vi.mock('@/lib/ai/llm', () => ({
  callLLM: mocks.callLLM,
}));

vi.mock('@magicclass/generation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@magicclass/generation')>()),
  generateSceneOutlinesFromRequirements: mocks.generateSceneOutlinesFromRequirements,
  applyOutlineFallbacks: mocks.applyOutlineFallbacks,
  generateSceneContent: mocks.generateSceneContent,
  generateSceneActions: mocks.generateSceneActions,
  PBLGenerationError: PBLGenerationErrorMock,
}));

vi.mock('@/lib/server/scene-generation', () => ({
  createSceneWithActions: mocks.createSceneWithActions,
}));

vi.mock('@/lib/server/classroom-storage', async (importOriginal) => ({
  // Keep the real module (including the real ClassroomAlreadyExistsError) and
  // stub only the calls that touch the filesystem, so the generation path's
  // collision handling is exercised against the actual error class.
  ...(await importOriginal<typeof import('@/lib/server/classroom-storage')>()),
  reserveClassroom: mocks.reserveClassroom,
  releaseClassroomReservation: mocks.releaseClassroomReservation,
  persistClassroom: mocks.persistClassroom,
  generateClassroomId: mocks.generateClassroomId,
}));

vi.mock('@/lib/server/classroom-media-generation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/classroom-media-generation')>()),
  generateMediaForClassroom: mocks.generateMediaForClassroom,
  replaceMediaPlaceholders: mocks.replaceMediaPlaceholders,
  generateTTSForClassroom: mocks.generateTTSForClassroom,
}));

vi.mock('@/lib/logger', () => ({
  createLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

const outline = {
  id: 'outline-1',
  type: 'slide',
  title: 'Retry Basics',
  description: 'Explain retries',
  keyPoints: ['Retry transient failures'],
  order: 1,
} as const;

const slideContent = {
  elements: [],
  remark: 'Retry transient failures',
};

async function generateWithProgress(input: Partial<GenerateClassroomInput> = {}) {
  const progress: Array<{ message: string; progress: number }> = [];
  const { generateClassroom } = await import('@/lib/server/classroom-generation');
  const result = await generateClassroom(
    { requirement: 'Teach retry basics', ...input },
    {
      baseUrl: 'http://localhost',
      onProgress: (event) => {
        progress.push({ message: event.message, progress: event.progress });
      },
    },
  );
  return { result, progress };
}

async function withSceneConcurrency<T>(value: string, run: () => Promise<T>): Promise<T> {
  const previous = process.env.PARALLEL_SCENE_CONCURRENCY;
  process.env.PARALLEL_SCENE_CONCURRENCY = value;
  try {
    return await run();
  } finally {
    if (previous === undefined) delete process.env.PARALLEL_SCENE_CONCURRENCY;
    else process.env.PARALLEL_SCENE_CONCURRENCY = previous;
  }
}

describe('classroom scene generation retries', () => {
  beforeEach(() => {
    for (const mock of Object.values(mocks)) {
      mock.mockReset();
    }
    mocks.resolveModel.mockResolvedValue({
      model: { id: 'language-model' },
      modelInfo: {},
      modelString: 'test:model',
      providerId: 'test',
      apiKey: '',
    });
    mocks.isProviderKeyRequired.mockReturnValue(false);
    mocks.callLLM.mockResolvedValue({ text: 'ok' });
    mocks.generateSceneOutlinesFromRequirements.mockResolvedValue({
      success: true,
      data: {
        languageDirective: 'Use English.',
        outlines: [outline],
      },
    });
    mocks.applyOutlineFallbacks.mockImplementation((value) => value);
    mocks.generateSceneActions.mockResolvedValue([]);
    mocks.createSceneWithActions.mockImplementation((sceneOutline, content, actions, api) => {
      const sceneResult = api.scene.create({
        type: sceneOutline.type,
        title: sceneOutline.title,
        order: sceneOutline.order,
        content: {
          type: 'slide',
          canvas: {
            id: 'slide-1',
            viewportSize: 1000,
            viewportRatio: 0.5625,
            elements: content.elements,
          },
        },
        actions,
      });
      return sceneResult.success ? (sceneResult.data ?? null) : null;
    });
    mocks.persistClassroom.mockImplementation(async ({ id, stage, scenes }) => ({
      id,
      url: `http://localhost/classroom/${id}`,
      stage,
      scenes,
      createdAt: '2026-06-22T00:00:00.000Z',
    }));
    mocks.reserveClassroom.mockResolvedValue(undefined);
    mocks.releaseClassroomReservation.mockResolvedValue(undefined);
    mocks.generateMediaForClassroom.mockResolvedValue({});
    mocks.replaceMediaPlaceholders.mockImplementation(() => undefined);
    mocks.generateTTSForClassroom.mockResolvedValue(undefined);
    mocks.generateClassroomId.mockReturnValue('stagegen01');
  });

  it('retries an empty scene content result before skipping the scene', async () => {
    mocks.generateSceneContent.mockResolvedValueOnce(null).mockResolvedValueOnce(slideContent);

    const { result, progress } = await generateWithProgress();

    expect(result.scenesCount).toBe(1);
    expect(mocks.generateSceneContent).toHaveBeenCalledTimes(2);
    expect(progress.some((event) => event.message.includes('Retrying scene 1/1 content'))).toBe(
      true,
    );
  });

  it('replans a mixed topic and publishes only a complete learning sequence', async () => {
    const outlines = [outline,
      { ...outline, id: 'outline-2', type: 'interactive', title: 'Activity', order: 2 },
      { ...outline, id: 'outline-3', type: 'quiz', title: 'Practice', order: 3 },
    ];
    mocks.generateSceneOutlinesFromRequirements.mockResolvedValueOnce({ success: true, data: { outlines: [outline] } })
      .mockResolvedValueOnce({ success: true, data: { outlines, languageDirective: 'Use English.' } });
    mocks.generateSceneContent.mockImplementation((sceneOutline) => ({
      slide: { type: 'slide', canvas: { id: 'slide-1', viewportSize: 1000, viewportRatio: 0.5625, elements: [] } },
      interactive: { type: 'interactive', html: '<button>Observe</button>' },
      quiz: { type: 'quiz', questions: [{ id: 'q-1', type: 'single', question: 'Which failures should you retry?',
        options: [{ label: 'Transient', value: 'a' }, { label: 'Permanent', value: 'b' }], answer: ['a'], points: 1 }] },
    })[sceneOutline.type as 'slide' | 'interactive' | 'quiz']);
    mocks.createSceneWithActions.mockImplementation((sceneOutline, content, actions, api) => {
      const result = api.scene.create({ type: sceneOutline.type, title: sceneOutline.title,
        order: sceneOutline.order, content, actions });
      return result.success ? result.data : null;
    });
    const { result } = await generateWithProgress({ requirement: 'CampusMate 综合课堂\nLearn retry behavior' });
    expect(result.scenes.map((scene) => scene.type)).toEqual(['slide', 'interactive', 'quiz']);
    expect(mocks.generateSceneOutlinesFromRequirements).toHaveBeenCalledTimes(2);
    expect(mocks.persistClassroom).toHaveBeenCalledTimes(1);
  });

  it('keeps an incomplete mixed topic out of the saved classroom list', async () => {
    await expect(generateWithProgress({ requirement: 'CampusMate 综合课堂\nLearn retry behavior' })).rejects.toThrow('未能编排完整');
    expect(mocks.generateSceneOutlinesFromRequirements).toHaveBeenCalledTimes(2);
    expect(mocks.persistClassroom).not.toHaveBeenCalled();
  });

  it('forwards classroom thinking config to scene retry LLM calls', async () => {
    const thinkingConfig = { enabled: true, effort: 'high' };
    mocks.resolveModel.mockResolvedValue({
      model: { id: 'language-model' },
      modelInfo: {},
      modelString: 'test:model',
      providerId: 'test',
      apiKey: '',
      thinkingConfig,
    });
    mocks.generateSceneContent.mockImplementation(async (_outline, aiCall) => {
      await aiCall('system', 'user');
      return slideContent;
    });

    await generateWithProgress();

    expect(mocks.callLLM).toHaveBeenCalledWith(
      expect.objectContaining({ maxRetries: 0 }),
      'generate-classroom-scene',
      undefined,
      thinkingConfig,
    );
  });

  it('retries retryable action generation errors', async () => {
    mocks.generateSceneContent.mockResolvedValue(slideContent);
    mocks.generateSceneActions
      .mockRejectedValueOnce(Object.assign(new Error('rate limited'), { statusCode: 429 }))
      .mockResolvedValueOnce([]);

    const { result, progress } = await generateWithProgress();

    expect(result.scenesCount).toBe(1);
    expect(mocks.generateSceneActions).toHaveBeenCalledTimes(2);
    expect(progress.some((event) => event.message.includes('Retrying scene 1/1 actions'))).toBe(
      true,
    );
  });

  it('does not retry non-retryable action generation errors', async () => {
    const unauthorized = Object.assign(new Error('Unauthorized'), { statusCode: 401 });
    mocks.generateSceneContent.mockResolvedValue(slideContent);
    mocks.generateSceneActions.mockRejectedValue(unauthorized);

    await expect(generateWithProgress()).rejects.toBe(unauthorized);

    expect(mocks.generateSceneActions).toHaveBeenCalledTimes(1);
  });

  it('converts only PBLGenerationError to a null scene result', async () => {
    const { containPBLGenerationError } = await import('@/lib/server/classroom-generation');

    expect(
      containPBLGenerationError(
        new PBLGenerationErrorMock('both planners failed'),
        'Failed PBL scene',
      ),
    ).toBeNull();

    const unrelated = new Error('unrelated failure');
    expect(() => containPBLGenerationError(unrelated, 'Other scene')).toThrow(unrelated);
  });

  it('does not retry a status-less PBL failure and completes surrounding slides', async () => {
    const outlines = [
      { ...outline, id: 'outline-slide-1', title: 'Opening slide', order: 0 },
      {
        ...outline,
        id: 'outline-pbl',
        type: 'pbl' as const,
        title: 'Practice project',
        order: 1,
        pblConfig: {
          projectTopic: 'Retries',
          projectDescription: 'Practice resilient generation',
          targetSkills: ['Retry handling'],
        },
      },
      { ...outline, id: 'outline-slide-2', title: 'Closing slide', order: 2 },
    ];
    mocks.generateSceneOutlinesFromRequirements.mockResolvedValue({
      success: true,
      data: { languageDirective: 'Use English.', outlines },
    });
    mocks.generateSceneContent.mockImplementation(async (sceneOutline) => {
      if (sceneOutline.type === 'pbl') {
        throw new PBLGenerationErrorMock('both planners failed');
      }
      return slideContent;
    });

    const { result } = await generateWithProgress();
    const pblCalls = mocks.generateSceneContent.mock.calls.filter(
      ([sceneOutline]) => sceneOutline.type === 'pbl',
    );

    expect(result.scenesCount).toBe(2);
    expect(result.scenes.map((scene) => scene.title)).toEqual(['Opening slide', 'Closing slide']);
    expect(pblCalls).toHaveLength(1);
  });

  it('does not retry a 401 PBL failure and completes surrounding slides', async () => {
    const outlines = [
      { ...outline, id: 'outline-slide-1', title: 'Opening slide', order: 0 },
      {
        ...outline,
        id: 'outline-pbl',
        type: 'pbl' as const,
        title: 'Practice project',
        order: 1,
        pblConfig: {
          projectTopic: 'Retries',
          projectDescription: 'Practice resilient generation',
          targetSkills: ['Retry handling'],
        },
      },
      { ...outline, id: 'outline-slide-2', title: 'Closing slide', order: 2 },
    ];
    mocks.generateSceneOutlinesFromRequirements.mockResolvedValue({
      success: true,
      data: { languageDirective: 'Use English.', outlines },
    });
    mocks.generateSceneContent.mockImplementation(async (sceneOutline) => {
      if (sceneOutline.type === 'pbl') {
        throw new PBLGenerationErrorMock('provider key rejected', { statusCode: 401 });
      }
      return slideContent;
    });

    const { result } = await generateWithProgress();
    const pblCalls = mocks.generateSceneContent.mock.calls.filter(
      ([sceneOutline]) => sceneOutline.type === 'pbl',
    );

    expect(result.scenesCount).toBe(2);
    expect(result.scenes.map((scene) => scene.title)).toEqual(['Opening slide', 'Closing slide']);
    expect(pblCalls).toHaveLength(1);
  });

  it('retries a 429 PBL failure before skipping it and completing surrounding slides', async () => {
    vi.useFakeTimers();
    try {
      const outlines = [
        { ...outline, id: 'outline-slide-1', title: 'Opening slide', order: 0 },
        {
          ...outline,
          id: 'outline-pbl',
          type: 'pbl' as const,
          title: 'Practice project',
          order: 1,
          pblConfig: {
            projectTopic: 'Retries',
            projectDescription: 'Practice resilient generation',
            targetSkills: ['Retry handling'],
          },
        },
        { ...outline, id: 'outline-slide-2', title: 'Closing slide', order: 2 },
      ];
      mocks.generateSceneOutlinesFromRequirements.mockResolvedValue({
        success: true,
        data: { languageDirective: 'Use English.', outlines },
      });
      mocks.generateSceneContent.mockImplementation(async (sceneOutline) => {
        if (sceneOutline.type === 'pbl') {
          throw new PBLGenerationErrorMock('provider rate limited', { statusCode: 429 });
        }
        return slideContent;
      });

      const generation = generateWithProgress();
      await vi.runAllTimersAsync();
      const { result } = await generation;
      const pblCalls = mocks.generateSceneContent.mock.calls.filter(
        ([sceneOutline]) => sceneOutline.type === 'pbl',
      );

      expect(result.scenesCount).toBe(2);
      expect(result.scenes.map((scene) => scene.title)).toEqual(['Opening slide', 'Closing slide']);
      expect(pblCalls).toHaveLength(6);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reserves the id before generating and overwrites it on persist', async () => {
    mocks.generateSceneContent.mockResolvedValue(slideContent);

    await generateWithProgress();

    expect(mocks.reserveClassroom).toHaveBeenCalledTimes(1);
    const [reservedId, reservedStage] = mocks.reserveClassroom.mock.calls[0];
    expect(reservedId).toBe('stagegen01');
    expect(reservedStage.id).toBe('stagegen01');

    // The id is already owned, so the final persist is a plain overwrite.
    expect(mocks.persistClassroom).toHaveBeenCalledTimes(1);
    const [data, baseUrl, options] = mocks.persistClassroom.mock.calls[0];
    expect(baseUrl).toBe('http://localhost');
    expect(options).toBeUndefined();
    expect(data.id).toBe('stagegen01');
    expect(data.stage.id).toBe('stagegen01');
    for (const scene of data.scenes) {
      expect(scene.stageId).toBe('stagegen01');
    }
  });

  it('releases the reservation when generation fails before the final persist', async () => {
    // Zero outlines reach the "No scenes were generated" failure after the id
    // has already been reserved.
    mocks.generateSceneOutlinesFromRequirements.mockResolvedValue({
      success: true,
      data: { languageDirective: 'Use English.', outlines: [] },
    });

    await expect(generateWithProgress()).rejects.toThrow('No scenes were generated');

    expect(mocks.reserveClassroom).toHaveBeenCalledTimes(1);
    expect(mocks.reserveClassroom).toHaveBeenCalledWith('stagegen01', expect.anything());
    expect(mocks.persistClassroom).not.toHaveBeenCalled();
    expect(mocks.releaseClassroomReservation).toHaveBeenCalledTimes(1);
    expect(mocks.releaseClassroomReservation).toHaveBeenCalledWith('stagegen01');
  });

  it('does not release the reservation after a successful persist', async () => {
    mocks.generateSceneContent.mockResolvedValue(slideContent);

    const { result } = await generateWithProgress();

    expect(result.id).toBe('stagegen01');
    expect(mocks.persistClassroom).toHaveBeenCalledTimes(1);
    expect(mocks.releaseClassroomReservation).not.toHaveBeenCalled();
  });

  it('retries a colliding reservation before media and only generates for the final id', async () => {
    mocks.generateSceneContent.mockResolvedValue(slideContent);
    mocks.generateClassroomId.mockReturnValueOnce('stagegen01').mockReturnValueOnce('stagegen02');
    mocks.reserveClassroom
      .mockRejectedValueOnce(new ClassroomAlreadyExistsError('stagegen01'))
      .mockResolvedValueOnce(undefined);

    const { result } = await generateWithProgress({
      enableImageGeneration: true,
      enableTTS: true,
    });

    expect(result.id).toBe('stagegen02');
    expect(result.stage.id).toBe('stagegen02');

    // The colliding id is rejected at reservation time and replaced.
    expect(mocks.reserveClassroom).toHaveBeenCalledTimes(2);
    expect(mocks.reserveClassroom.mock.calls[0][0]).toBe('stagegen01');
    expect(mocks.reserveClassroom.mock.calls[1][0]).toBe('stagegen02');

    // Media and TTS run only after the winning reservation, and only for the
    // final id — never for the id that collided.
    expect(mocks.generateMediaForClassroom).toHaveBeenCalledTimes(1);
    expect(mocks.generateMediaForClassroom.mock.calls[0][1]).toBe('stagegen02');
    expect(mocks.generateTTSForClassroom).toHaveBeenCalledTimes(1);
    expect(mocks.generateTTSForClassroom.mock.calls[0][1]).toBe('stagegen02');
    const winningReservationOrder = mocks.reserveClassroom.mock.invocationCallOrder[1];
    expect(winningReservationOrder).toBeLessThan(
      mocks.generateMediaForClassroom.mock.invocationCallOrder[0],
    );
    expect(winningReservationOrder).toBeLessThan(
      mocks.generateTTSForClassroom.mock.invocationCallOrder[0],
    );

    // The final persist overwrites the reserved id; there is no post-media retry.
    expect(mocks.persistClassroom).toHaveBeenCalledTimes(1);
    const [retry] = mocks.persistClassroom.mock.calls[0];
    expect(retry.id).toBe('stagegen02');
    expect(retry.stage.id).toBe('stagegen02');
    for (const scene of retry.scenes) {
      expect(scene.stageId).toBe('stagegen02');
    }
  });

  it('builds scene content concurrently when PARALLEL_SCENE_CONCURRENCY opts in', async () => {
    await withSceneConcurrency('3', async () => {
      const outlines = [0, 1, 2].map((index) => ({
        ...outline,
        id: `outline-${index}`,
        title: `Scene ${index + 1}`,
        order: index,
      }));
      mocks.generateSceneOutlinesFromRequirements.mockResolvedValue({
        success: true,
        data: { languageDirective: 'Use English.', outlines },
      });

      let inFlight = 0;
      let peak = 0;
      const releases: Array<() => void> = [];
      mocks.generateSceneContent.mockImplementation(async () => {
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        await new Promise<void>((resolve) => releases.push(resolve));
        inFlight -= 1;
        return slideContent;
      });

      const generation = generateWithProgress();
      await vi.waitFor(() => expect(mocks.generateSceneContent).toHaveBeenCalledTimes(3));
      expect(peak).toBe(3);

      releases.splice(0).forEach((release) => release());
      const { result, progress } = await generation;

      expect(result.scenesCount).toBe(3);
      // Parallel completions must never move the reported progress backwards.
      expect(
        progress.every((event, index) => index === 0 || event.progress >= progress[index - 1].progress),
      ).toBe(true);
    });
  });

  it('keeps the final scene order when parallel pages finish out of order', async () => {
    await withSceneConcurrency('3', async () => {
      const outlines = [0, 1, 2].map((index) => ({
        ...outline,
        id: `outline-${index}`,
        title: `Scene ${index + 1}`,
        order: index,
      }));
      mocks.generateSceneOutlinesFromRequirements.mockResolvedValue({
        success: true,
        data: { languageDirective: 'Use English.', outlines },
      });

      let releaseFirst: (() => void) | undefined;
      const firstSceneGate = new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
      mocks.generateSceneContent.mockImplementation(async (sceneOutline) => {
        if (sceneOutline.title === 'Scene 1') await firstSceneGate;
        return slideContent;
      });

      const generation = generateWithProgress();
      await vi.waitFor(() => expect(mocks.createSceneWithActions).toHaveBeenCalledTimes(2));
      releaseFirst?.();
      const { result } = await generation;

      expect(result.scenes.map((scene) => scene.title)).toEqual([
        'Scene 1',
        'Scene 2',
        'Scene 3',
      ]);
    });
  });

  it('keeps scene generation serial when PARALLEL_SCENE_CONCURRENCY=1', async () => {
    await withSceneConcurrency('1', async () => {
      const outlines = [0, 1, 2].map((index) => ({
        ...outline,
        id: `outline-${index}`,
        title: `Scene ${index + 1}`,
        order: index,
      }));
      mocks.generateSceneOutlinesFromRequirements.mockResolvedValue({
        success: true,
        data: { languageDirective: 'Use English.', outlines },
      });

      let inFlight = 0;
      let peak = 0;
      mocks.generateSceneContent.mockImplementation(async () => {
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 5));
        inFlight -= 1;
        return slideContent;
      });

      await generateWithProgress();

      expect(peak).toBe(1);
    });
  });
});
