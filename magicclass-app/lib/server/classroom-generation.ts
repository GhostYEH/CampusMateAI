import { callLLM } from '@/lib/ai/llm';
import { createStageAPI } from '@/lib/api/stage-api';
import type { StageStore } from '@/lib/api/stage-api-types';
import {
  applyOutlineFallbacks,
  generateSceneOutlinesFromRequirements,
  generateSceneActions,
  generateSceneContent,
  PBLGenerationError,
  withGenerationRetry,
  type AICallFn,
  type AgentInfo,
} from '@magicclass/generation';
import { createSceneWithActions } from '@/lib/server/scene-generation';
import {
  ensureClassroomMatchOutline,
  generateClassroomMatch,
  isPlannedMatch,
} from '@/lib/generation/classroom-match';
import {
  ensureFunctionAnimationOutline,
  generateFunctionAnimation,
  isPlannedFunctionAnimation,
  type FunctionAnimationContent,
} from '@/lib/generation/function-animation';
import { generatePBLV2Project } from '@/lib/pbl/v2/agents/planner';
import { getDefaultAgents } from '@/lib/orchestration/registry/store';
import { createLogger } from '@/lib/logger';
import { isProviderKeyRequired } from '@/lib/ai/providers';
import { resolveClassroomWebSearchConfig } from '@/lib/server/web-search-config';
import { resolveModel } from '@/lib/server/resolve-model';
import { getStageModel, type LlmStage } from '@/lib/server/model-routes';
import { getParallelSceneConcurrency } from '@/lib/server/provider-config';
import { createAdaptiveConcurrencyLimiter, lazyBoundedMap } from '@/lib/utils/concurrency';
import type { LanguageModel } from 'ai';
import type { ThinkingConfig } from '@/lib/types/provider';
import { resolveVocationalActive } from '@/lib/config/feature-flags';
import { buildSearchQuery } from '@/lib/server/search-query-builder';
import { formatSearchResultsAsContext, searchWeb } from '@/lib/web-search';
import type { BaiduSubSources, WebSearchProviderId } from '@/lib/web-search/types';
import {
  ClassroomAlreadyExistsError,
  CLASSROOM_ID_MAX_ATTEMPTS,
  generateClassroomId,
  persistClassroom,
  releaseClassroomReservation,
  reserveClassroom,
} from '@/lib/server/classroom-storage';
import {
  generateMediaForClassroom,
  replaceMediaPlaceholders,
  generateTTSForClassroom,
} from '@/lib/server/classroom-media-generation';
import { buildVideoManifestFromOutlines } from '@/lib/media/video-manifest';
import type { UserRequirements, SceneOutline } from '@/lib/types/generation';
import type { Scene, Stage } from '@/lib/types/stage';
import { AGENT_COLOR_PALETTE, AGENT_DEFAULT_AVATARS } from '@/lib/constants/agent-defaults';

const log = createLogger('Classroom');

export function containPBLGenerationError(error: unknown, sceneTitle: string): null {
  if (!(error instanceof PBLGenerationError)) throw error;
  log.warn(`PBL generation failed for scene "${sceneTitle}": ${error.message}`);
  return null;
}

function hasMixedLessonSequence(scenes: ReadonlyArray<{ type: string }>): boolean {
  const explanation = scenes.findIndex((scene) => scene.type === 'slide');
  const activity = scenes.findIndex((scene, index) => index > explanation && scene.type === 'interactive');
  return explanation >= 0 && activity >= 0 && scenes.some((scene, index) => index > activity && scene.type === 'quiz');
}

function hasPlayableContent(scene: Scene): boolean {
  const content = scene.content;
  if (content.type === 'interactive') return Boolean(content.html?.trim() || content.url?.trim());
  if (content.type === 'quiz') {
    return content.questions.some((question) => typeof question.question === 'string' && question.question.trim());
  }
  return true;
}

export interface GenerateClassroomInput {
  requirement: string;
  pdfContent?: { text: string; images: string[] };
  enableWebSearch?: boolean;
  webSearchProviderId?: WebSearchProviderId;
  webSearchApiKey?: string;
  webSearchModelId?: string;
  baiduSubSources?: BaiduSubSources;
  enableImageGeneration?: boolean;
  enableVideoGeneration?: boolean;
  enableTTS?: boolean;
  agentMode?: 'default' | 'generate';
}

export type ClassroomGenerationStep =
  | 'initializing'
  | 'researching'
  | 'generating_outlines'
  | 'generating_scenes'
  | 'generating_media'
  | 'generating_tts'
  | 'persisting'
  | 'completed';

export interface ClassroomGenerationProgress {
  step: ClassroomGenerationStep;
  progress: number;
  message: string;
  scenesGenerated: number;
  totalScenes?: number;
}

export interface GenerateClassroomResult {
  id: string;
  url: string;
  stage: Stage;
  scenes: Scene[];
  scenesCount: number;
  createdAt: string;
}

type SceneConcurrencyLimiter = ReturnType<typeof createAdaptiveConcurrencyLimiter>;

function statusCodeOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const record = error as Record<string, unknown>;
  for (const key of ['statusCode', 'status', 'status_code']) {
    const raw = record[key];
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  }
  const response = record.response;
  if (typeof response === 'object' && response !== null) {
    const status = (response as Record<string, unknown>).status;
    if (typeof status === 'number' && Number.isFinite(status)) return status;
  }
  return undefined;
}

function isRateLimitFailure(error: unknown): boolean {
  if (statusCodeOf(error) === 429) return true;
  const message = error instanceof Error ? error.message : String(error);
  return /rate limit|too many requests/i.test(message);
}

function retryAfterMsOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const record = error as Record<string, unknown>;
  const retryAfterMs = record.retryAfterMs;
  if (typeof retryAfterMs === 'number' && Number.isFinite(retryAfterMs)) return retryAfterMs;
  const retryAfter = record.retryAfter;
  if (typeof retryAfter === 'number' && Number.isFinite(retryAfter)) return retryAfter * 1000;
  if (typeof retryAfter === 'string') {
    const seconds = Number.parseFloat(retryAfter);
    if (Number.isFinite(seconds)) return seconds * 1000;
  }
  return undefined;
}

/**
 * Feed every scene LLM call through one adaptive limiter. The scene pool already
 * bounds how many pages build at once; this additionally lowers the in-flight
 * request cap when the provider answers 429, instead of letting the whole pool
 * hammer the limit and retry independently.
 */
function limitAiCall(aiCall: AICallFn, limiter: SceneConcurrencyLimiter): AICallFn {
  return async (systemPrompt, userPrompt, images) => {
    try {
      return await limiter.run(() => aiCall(systemPrompt, userPrompt, images));
    } catch (error) {
      if (isRateLimitFailure(error)) limiter.rateLimited(retryAfterMsOf(error));
      throw error;
    }
  };
}

function createInMemoryStore(stage: Stage): StageStore {
  let state = {
    stage: stage as Stage | null,
    scenes: [] as Scene[],
    currentSceneId: null as string | null,
    mode: 'playback' as const,
  };

  const listeners: Array<(s: typeof state, prev: typeof state) => void> = [];

  return {
    getState: () => state,
    setState: (partial: Partial<typeof state>) => {
      const prev = state;
      state = { ...state, ...partial };
      listeners.forEach((fn) => fn(state, prev));
    },
    subscribe: (listener: (s: typeof state, prev: typeof state) => void) => {
      listeners.push(listener);
      return () => {
        const idx = listeners.indexOf(listener);
        if (idx >= 0) listeners.splice(idx, 1);
      };
    },
  };
}

function stripCodeFences(text: string): string {
  let cleaned = text.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '');
  }
  return cleaned.trim();
}

async function generateAgentProfiles(
  requirement: string,
  languageDirective: string,
  aiCall: AICallFn,
): Promise<AgentInfo[]> {
  const systemPrompt =
    'You are an expert instructional designer. Generate agent profiles for a multi-agent classroom simulation. Return ONLY valid JSON, no markdown or explanation.';

  const userPrompt = `Generate agent profiles for a course with this requirement:
${requirement}

Requirements:
- Decide the appropriate number of agents based on the course content (typically 3-5)
- Exactly 1 agent must have role "teacher", the rest can be "assistant" or "student"
- Each agent needs: name, role, persona (2-3 sentences describing personality and teaching/learning style)
- Language directive for this course: ${languageDirective}
  Agent names and personas must follow this language directive.

Return a JSON object with this exact structure:
{
  "agents": [
    {
      "name": "string",
      "role": "teacher" | "assistant" | "student",
      "persona": "string (2-3 sentences)"
    }
  ]
}`;

  const response = await aiCall(systemPrompt, userPrompt);
  const rawText = stripCodeFences(response);
  const parsed = JSON.parse(rawText) as {
    agents: Array<{ name: string; role: string; persona: string }>;
  };

  if (!parsed.agents || !Array.isArray(parsed.agents) || parsed.agents.length < 2) {
    throw new Error(`Expected at least 2 agents, got ${parsed.agents?.length ?? 0}`);
  }

  const teacherCount = parsed.agents.filter((a) => a.role === 'teacher').length;
  if (teacherCount !== 1) {
    throw new Error(`Expected exactly 1 teacher, got ${teacherCount}`);
  }

  return parsed.agents.map((a, i) => ({
    id: `gen-server-${i}`,
    name: a.name,
    role: a.role,
    persona: a.persona,
  }));
}

/**
 * Reserve the classroom id before generating any media or TTS.
 *
 * Media and TTS write into `<CLASSROOMS_DIR>/<id>/{media,audio}`, so the id must
 * be claimed first: if the collision were only detected at persist time, the
 * retry would already have written the new classroom's media into an existing
 * classroom's directory and the retried document's media URLs would still point
 * at that other id. The reservation is an exclusive create of the classroom file
 * with a placeholder document (`reserved: true`, empty scenes) — the only token
 * that atomically covers the whole collision namespace, because a classroom
 * created through `POST /api/classroom` has a JSON file but no directory.
 * `readClassroom` hides reserved documents, so an in-flight (or crashed)
 * reservation is never served as an empty classroom. On `EEXIST` a fresh id is
 * generated and retried, bounded exactly like the create route. The process now
 * owns the id, so the final persist is an ordinary overwrite of that same file.
 */
async function reserveGeneratedClassroom(
  buildStage: (id: string) => Stage,
): Promise<{ id: string; stage: Stage }> {
  for (let attempt = 0; ; attempt += 1) {
    const id = generateClassroomId();
    const stage = buildStage(id);
    try {
      await reserveClassroom(id, stage);
      return { id, stage };
    } catch (error) {
      if (
        !(error instanceof ClassroomAlreadyExistsError) ||
        attempt >= CLASSROOM_ID_MAX_ATTEMPTS - 1
      ) {
        throw error;
      }
      log.warn(`Classroom id "${id}" already exists; reserving a fresh id`);
    }
  }
}

export async function generateClassroom(
  input: GenerateClassroomInput,
  options: {
    baseUrl: string;
    onProgress?: (progress: ClassroomGenerationProgress) => Promise<void> | void;
  },
): Promise<GenerateClassroomResult> {
  const { requirement, pdfContent } = input;
  const mixedLesson = requirement.startsWith('CampusMate 综合课堂\n');

  await options.onProgress?.({
    step: 'initializing',
    progress: 5,
    message: 'Initializing classroom generation',
    scenesGenerated: 0,
  });

  const {
    model: languageModel,
    modelInfo,
    modelString,
    providerId,
    apiKey,
    thinkingConfig: classroomThinking,
  } = await resolveModel({ stage: 'generate-classroom' });
  log.info(`Using server-configured model: ${modelString}`);

  // Fail fast if the resolved provider has no API key configured
  if (isProviderKeyRequired(providerId) && !apiKey) {
    throw new Error(
      `No API key configured for provider "${providerId}". ` +
        `Set the appropriate key in .env.local or server-providers.yml (e.g. ${providerId.toUpperCase()}_API_KEY).`,
    );
  }

  // The web-search query rewrite is a light, separable stage operators may route
  // to a cheaper model. It defaults to the classroom model and is only
  // re-resolved lazily (inside the web-search branch, and only when a route is
  // configured). This keeps a misconfigured optional route from aborting all
  // classroom generation, and skips the extra resolution when web search is off.
  let searchQueryModel = languageModel;
  let searchQueryThinking = classroomThinking;

  const aiCall: AICallFn = async (systemPrompt, userPrompt, _images) => {
    const result = await callLLM(
      {
        model: languageModel,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        maxOutputTokens: modelInfo?.outputWindow,
      },
      'generate-classroom',
      undefined,
      classroomThinking,
    );
    return result.text;
  };

  // Per-stage model resolution for the scene pipeline. The classroom used to
  // bind a single `languageModel` (from the `generate-classroom` stage) into one
  // `sceneAiCall` closure shared by scene-content and scene-actions. That made
  // every `MODEL_ROUTES` entry for `scene-content` / `scene-content:<type>` /
  // `scene-actions` a no-op on this path — the browser UI already routes each
  // stage independently via /api/generate/*, but the one-shot skill API did not.
  //
  // Each stage is resolved lazily and only when a route is actually configured
  // (getStageModel returns undefined), so unrouted deployments pay zero extra
  // cost and reuse the classroom model. Resolution failure (e.g. an unknown
  // provider in the route) degrades to the classroom model with a warn, mirroring
  // the existing web-search-query-rewrite handling below — a misconfigured
  // optional route never aborts classroom generation.
  const stageModelCache = new Map<
    LlmStage,
    {
      model: LanguageModel;
      outputWindow?: number;
      thinking: ThinkingConfig | undefined;
    }
  >();

  const resolveStageModel = async (
    stage: LlmStage,
  ): Promise<{
    model: LanguageModel;
    outputWindow?: number;
    thinking: ThinkingConfig | undefined;
  }> => {
    const cached = stageModelCache.get(stage);
    if (cached) return cached;

    // No route configured → reuse the classroom model, no extra resolution.
    if (!getStageModel(stage)) {
      const fallback = {
        model: languageModel,
        outputWindow: modelInfo?.outputWindow,
        thinking: classroomThinking,
      };
      stageModelCache.set(stage, fallback);
      return fallback;
    }

    try {
      const resolved = await resolveModel({ stage });
      const entry = {
        model: resolved.model,
        outputWindow: resolved.modelInfo?.outputWindow,
        thinking: resolved.thinkingConfig,
      };
      log.info(`Stage "${stage}" routed to model: ${resolved.modelString}`);
      stageModelCache.set(stage, entry);
      return entry;
    } catch (err) {
      log.warn(
        `Stage "${stage}" route "${getStageModel(stage)}" could not be resolved; ` +
          `falling back to the generate-classroom model.`,
        err,
      );
      const fallback = {
        model: languageModel,
        outputWindow: modelInfo?.outputWindow,
        thinking: classroomThinking,
      };
      stageModelCache.set(stage, fallback);
      return fallback;
    }
  };

  // scene-content routes per outline type via the composite key
  // `scene-content:<type>` (slide/quiz/interactive/pbl), falling back to the
  // base `scene-content` route — same resolution the browser UI uses at
  // /api/generate/scene-content. Returns the aiCall plus the resolved model
  // and thinking config, because PBL scene generation drives its own LLM
  // calls through the model object (generatePBLSceneContent) rather than the
  // aiCall closure, and consumes the route's thinking config separately.
  const resolveSceneContentCall = async (outlineType?: string) => {
    const stage = (outlineType ? `scene-content:${outlineType}` : 'scene-content') as LlmStage;
    const { model, outputWindow, thinking } = await resolveStageModel(stage);
    const aiCall: AICallFn = async (systemPrompt, userPrompt, _images) => {
      const result = await callLLM(
        {
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          maxOutputTokens: outputWindow,
          maxRetries: 0,
        },
        'generate-classroom-scene',
        undefined,
        thinking,
      );
      return result.text;
    };
    return { aiCall, model, thinking };
  };

  // agent-profiles routes via the `agent-profiles` stage (matches the browser
  // UI's /api/generate/agent-profiles). Lazy + cached like the scene stages.
  let agentProfilesAiCall: AICallFn | undefined;
  const getAgentProfilesAiCall = async (): Promise<AICallFn> => {
    if (agentProfilesAiCall) return agentProfilesAiCall;
    const { model, outputWindow, thinking } = await resolveStageModel('agent-profiles');
    agentProfilesAiCall = async (systemPrompt, userPrompt, _images) => {
      const result = await callLLM(
        {
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          maxOutputTokens: outputWindow,
        },
        'generate-classroom',
        undefined,
        thinking,
      );
      return result.text;
    };
    return agentProfilesAiCall;
  };

  // scene-actions routes via the `scene-actions` stage.
  let sceneActionsAiCall: AICallFn | undefined;
  const getSceneActionsAiCall = async (): Promise<AICallFn> => {
    if (sceneActionsAiCall) return sceneActionsAiCall;
    const { model, outputWindow, thinking } = await resolveStageModel('scene-actions');
    sceneActionsAiCall = async (systemPrompt, userPrompt, _images) => {
      const result = await callLLM(
        {
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          maxOutputTokens: outputWindow,
          maxRetries: 0,
        },
        'generate-classroom-scene',
        undefined,
        thinking,
      );
      return result.text;
    };
    return sceneActionsAiCall;
  };

  const searchQueryAiCall: AICallFn = async (systemPrompt, userPrompt, _images) => {
    const result = await callLLM(
      {
        model: searchQueryModel,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        maxOutputTokens: 256,
      },
      'web-search-query-rewrite',
      undefined,
      searchQueryThinking,
    );
    return result.text;
  };

  const requirements: UserRequirements = {
    requirement,
  };
  const vocationalActive = resolveVocationalActive(requirements);
  const pdfText = pdfContent?.text || undefined;

  await options.onProgress?.({
    step: 'researching',
    progress: 10,
    message: 'Researching topic',
    scenesGenerated: 0,
  });

  // Web search (optional, graceful degradation)
  let researchContext: string | undefined;
  if (input.enableWebSearch) {
    const webSearchConfig = resolveClassroomWebSearchConfig(input);
    if (webSearchConfig) {
      // Re-resolve the query-rewrite model only when explicitly routed. If
      // resolution itself fails (e.g. unknown provider in the route), fall back
      // to the classroom model here; a route with a missing key resolves fine
      // and surfaces only later in callLLM, which the outer try/catch below
      // degrades gracefully — either way the pipeline still works.
      const rewriteRoute = getStageModel('web-search-query-rewrite');
      if (rewriteRoute) {
        try {
          const rewriteResolved = await resolveModel({ stage: 'web-search-query-rewrite' });
          searchQueryModel = rewriteResolved.model;
          searchQueryThinking = rewriteResolved.thinkingConfig;
        } catch (err) {
          log.warn(
            `web-search-query-rewrite route "${rewriteRoute}" unavailable; using classroom model for query rewrite`,
            err,
          );
        }
      }
      try {
        const searchQuery = await buildSearchQuery(requirement, pdfText, searchQueryAiCall);

        log.info('Running web search for classroom generation', {
          hasPdfContext: searchQuery.hasPdfContext,
          rawRequirementLength: searchQuery.rawRequirementLength,
          rewriteAttempted: searchQuery.rewriteAttempted,
          finalQueryLength: searchQuery.finalQueryLength,
        });

        const searchResult = await searchWeb({
          providerId: webSearchConfig.providerId,
          query: searchQuery.query,
          apiKey: webSearchConfig.apiKey,
          baseUrl: webSearchConfig.baseUrl,
          baiduSubSources: webSearchConfig.baiduSubSources,
          claudeModelId: webSearchConfig.claudeModelId,
        });
        researchContext = formatSearchResultsAsContext(searchResult);
        if (researchContext) {
          log.info(`Web search returned ${searchResult.sources.length} sources`);
        }
      } catch (e) {
        log.warn('Web search failed, continuing without search context:', e);
      }
    } else {
      log.warn('enableWebSearch is true but no web search API key configured, skipping web search');
    }
  }

  await options.onProgress?.({
    step: 'generating_outlines',
    progress: 15,
    message: 'Generating scene outlines',
    scenesGenerated: 0,
  });

  const outlineOptions = {
    imageGenerationEnabled: input.enableImageGeneration,
    videoGenerationEnabled: input.enableVideoGeneration,
    researchContext,
  };
  let outlinesResult = await generateSceneOutlinesFromRequirements(requirements, pdfText, undefined, aiCall, outlineOptions);
  if (mixedLesson && outlinesResult.data && !hasMixedLessonSequence(outlinesResult.data.outlines)) {
    outlinesResult = await generateSceneOutlinesFromRequirements(
      { ...requirements, requirement: `${requirement}\n请重新编排，确保 slide、interactive、quiz 依次出现。` },
      pdfText, undefined, aiCall, outlineOptions,
    );
  }

  if (!outlinesResult.success || !outlinesResult.data) {
    log.error('Failed to generate outlines:', outlinesResult.error);
    throw new Error(outlinesResult.error || 'Failed to generate scene outlines');
  }

  const { languageDirective, courseTitle } = outlinesResult.data;
  // Student-facing lessons always leave room for one matching game. The outline
  // model may skip it; the classroom then reads as explanation + quiz only, so
  // add the board deterministically before the first quiz.
  const wantsMatchGame =
    mixedLesson || requirement.includes('面向学生本人的学习任务');
  const animatedOutlines = ensureFunctionAnimationOutline(
    outlinesResult.data.outlines,
    requirement,
  );
  const outlines = wantsMatchGame
    ? ensureClassroomMatchOutline(animatedOutlines)
    : animatedOutlines;
  if (mixedLesson && !hasMixedLessonSequence(outlines)) {
    throw new Error('未能编排完整的讲解、动手活动和随堂测验，请重试当前主题。');
  }
  log.info(
    `Generated ${outlines.length} scene outlines (languageDirective: ${languageDirective}, courseTitle: ${courseTitle ?? 'n/a'})`,
  );

  await options.onProgress?.({
    step: 'generating_outlines',
    progress: 30,
    message: `Generated ${outlines.length} scene outlines`,
    scenesGenerated: 0,
    totalScenes: outlines.length,
  });

  // Resolve agents based on agentMode — now AFTER outlines so we can use languageDirective
  let agents: AgentInfo[];
  const agentMode = input.agentMode || 'default';
  if (agentMode === 'generate') {
    log.info('Generating custom agent profiles via LLM...');
    try {
      const agentProfilesCall = await getAgentProfilesAiCall();
      agents = await generateAgentProfiles(requirement, languageDirective, agentProfilesCall);
      log.info(`Generated ${agents.length} agent profiles`);
    } catch (e) {
      log.warn('Agent profile generation failed, falling back to defaults:', e);
      agents = getDefaultAgents();
    }
  } else {
    agents = getDefaultAgents();
  }

  const { id: stageId, stage } = await reserveGeneratedClassroom((id) => ({
    id,
    name: courseTitle || outlines[0]?.title || requirement.slice(0, 50),
    description: undefined,
    languageDirective,
    videoManifest: buildVideoManifestFromOutlines(outlines),
    style: 'interactive',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    // For LLM-generated agents, embed full configs so the client can
    // hydrate the agent registry without prior IndexedDB data.
    // For default agents, just record IDs — the client already has them.
    ...(agentMode === 'generate'
      ? {
          generatedAgentConfigs: agents.map((a, i) => ({
            id: a.id,
            name: a.name,
            role: a.role,
            persona: a.persona || '',
            avatar: AGENT_DEFAULT_AVATARS[i % AGENT_DEFAULT_AVATARS.length],
            color: AGENT_COLOR_PALETTE[i % AGENT_COLOR_PALETTE.length],
            priority: a.role === 'teacher' ? 10 : a.role === 'assistant' ? 7 : 5,
          })),
        }
      : {
          agentIds: agents.map((a) => a.id),
        }),
  }));

  // The reservation above claims the id; everything below owns it. If
  // generation throws before `persistClassroom` succeeds, release the
  // placeholder so a failed run does not burn the id or leave an unreadable
  // file behind. `persisted` is the completion marker.
  let persisted: Awaited<ReturnType<typeof persistClassroom>> | undefined;
  try {
    const store = createInMemoryStore(stage);
    const api = createStageAPI(store);

    log.info('Stage 2: Generating scene content and actions...');
    let generatedScenes = 0;
    let lastReportedProgress = 0;
    let lastReportedScenes = 0;
    let hasFatalSceneError = false;
    let fatalSceneError: unknown;

    // Parallel tasks finish out of outline order. Keep the job's progress and
    // scene count monotonic so a late-finishing early page cannot move the bar
    // backwards, and let `onProgress` stay the only writer.
    const reportProgress = async (event: ClassroomGenerationProgress) => {
      if (event.progress < lastReportedProgress) return;
      const scenesGenerated = Math.max(event.scenesGenerated, lastReportedScenes);
      lastReportedProgress = event.progress;
      lastReportedScenes = scenesGenerated;
      await options.onProgress?.({ ...event, scenesGenerated });
    };

    const sceneConcurrency = getParallelSceneConcurrency();
    const useParallelScenes = sceneConcurrency > 1 && outlines.length > 1;
    const limiter = useParallelScenes
      ? createAdaptiveConcurrencyLimiter(sceneConcurrency)
      : undefined;
    const sceneTotal = Math.max(outlines.length, 1);

    /**
     * Build one page from its outline. Content has no cross-scene dependency on
     * this path (the browser-only `previousSpeeches` context is not passed), so
     * every outline can run independently. Scenes are created through the
     * store's `order` field, which keeps the final classroom in outline order
     * even when content finishes out of order.
     */
    const buildScene = async (
      index: number,
      outline: SceneOutline,
      reportStart: boolean,
    ): Promise<boolean> => {
      const safeOutline = applyOutlineFallbacks(outline, true, {
        allowProceduralSkill: vocationalActive,
      });
      const progressStart = 30 + Math.floor((index / sceneTotal) * 60);

      if (reportStart) {
        await reportProgress({
          step: 'generating_scenes',
          progress: Math.max(progressStart, 31),
          message: `Generating scene ${index + 1}/${outlines.length}: ${safeOutline.title}`,
          scenesGenerated: generatedScenes,
          totalScenes: outlines.length,
        });
      }

      const reportSceneRetry = async (
        phase: 'content' | 'actions',
        event: { attempt: number; maxAttempts: number; reason: string },
      ) => {
        const nextAttempt = Math.min(event.attempt + 1, event.maxAttempts);
        const message = `Retrying scene ${index + 1}/${outlines.length} ${phase} (${nextAttempt}/${event.maxAttempts}): ${safeOutline.title}`;
        log.warn(`${message} — ${event.reason}`);
        await reportProgress({
          step: 'generating_scenes',
          // Parallel retries must not advance the bar by outline index: only
          // completed scenes own forward progress there.
          progress: useParallelScenes
            ? Math.max(lastReportedProgress, 31)
            : Math.max(progressStart, 31),
          message,
          scenesGenerated: generatedScenes,
          totalScenes: outlines.length,
        });
      };

      // Resolve this scene's content model lazily, per outline type. The package
      // gets the provider-bound AICallFn and the app injects its agentic PBL loop
      // as the classified fallback, preserving single-call → loop routing.
      const contentCall = await resolveSceneContentCall(safeOutline.type);
      const contentAiCall = limiter ? limitAiCall(contentCall.aiCall, limiter) : contentCall.aiCall;
      const content = await (async () => {
        try {
          return await withGenerationRetry(
            async () => {
              if (isPlannedFunctionAnimation(safeOutline)) {
                try {
                  return generateFunctionAnimation(safeOutline);
                } catch (error) {
                  log.warn(
                    `Function animation generation failed for "${safeOutline.title}", falling back to the standard widget:`,
                    error,
                  );
                }
              }

              if (isPlannedMatch(safeOutline)) {
                try {
                  const matchContent = await generateClassroomMatch(
                    safeOutline,
                    outlines,
                    languageDirective,
                    contentAiCall,
                  );
                  if (matchContent) return matchContent;
                } catch (error) {
                  log.warn(
                    `Match board generation failed for "${safeOutline.title}", falling back to the standard widget:`,
                    error,
                  );
                }
              }

              return generateSceneContent(safeOutline, contentAiCall, {
                agents,
                languageDirective,
                allowProceduralSkill: vocationalActive,
                ...(safeOutline.type === 'pbl'
                  ? {
                      pblLoopFallback: (input) =>
                        generatePBLV2Project(
                          input,
                          contentCall.model,
                          callLLM,
                          { logger: log },
                          contentCall.thinking,
                        ),
                    }
                  : {}),
              });
            },
            {
              label: `scene ${index + 1}/${outlines.length} content`,
              shouldRetryResult: (result) => result === null,
              onRetry: (event) => reportSceneRetry('content', event),
            },
          );
        } catch (error) {
          return containPBLGenerationError(error, safeOutline.title);
        }
      })();
      if (!content) {
        log.warn(`Skipping scene "${safeOutline.title}" — content generation failed`);
        return false;
      }

      const actionsAiCall = await getSceneActionsAiCall();
      const limitedActionsAiCall = limiter ? limitAiCall(actionsAiCall, limiter) : actionsAiCall;
      const plannedActions = (content as unknown as FunctionAnimationContent).actions;
      const actions = plannedActions ?? await withGenerationRetry(
        () =>
          generateSceneActions(safeOutline, content, limitedActionsAiCall, {
            agents,
            languageDirective,
          }),
        {
          label: `scene ${index + 1}/${outlines.length} actions`,
          onRetry: (event) => reportSceneRetry('actions', event),
        },
      );
      log.info(
        `Scene "${safeOutline.title}": ${actions.length} actions${plannedActions ? ' (animation script)' : ''}`,
      );

      const sceneId = createSceneWithActions(safeOutline, content, actions, api);
      if (!sceneId) {
        log.warn(`Skipping scene "${safeOutline.title}" — scene creation failed`);
        return false;
      }

      generatedScenes += 1;
      const progressEnd = Math.min(90, 30 + Math.floor((generatedScenes / sceneTotal) * 60));
      await reportProgress({
        step: 'generating_scenes',
        progress: progressEnd,
        message: `Generated ${generatedScenes}/${outlines.length} scenes`,
        scenesGenerated: generatedScenes,
        totalScenes: outlines.length,
      });
      return true;
    };

    if (useParallelScenes) {
      log.info(
        `Generating ${outlines.length} scenes with PARALLEL_SCENE_CONCURRENCY=${sceneConcurrency}`,
      );
      // Pre-resolve per-type scene models once: parallel tasks would otherwise
      // race the same lazy cache and resolve the same stage model repeatedly.
      const sceneTypes = [...new Set(outlines.map((outline) => outline.type))];
      await Promise.all([
        ...sceneTypes.map((type) => resolveSceneContentCall(type)),
        getSceneActionsAiCall(),
      ]);

      await reportProgress({
        step: 'generating_scenes',
        progress: 31,
        message: `Generating ${outlines.length} scenes (up to ${sceneConcurrency} in parallel)`,
        scenesGenerated: 0,
        totalScenes: outlines.length,
      });

      // The pool is a barrier on purpose: every page is independent, so it is
      // safe to let the whole outline run in parallel, and waiting here keeps
      // the scene store, progress counts and failure reporting deterministic.
      await Promise.all(
        lazyBoundedMap(
          outlines,
          sceneConcurrency,
          async (outline, index) => {
            try {
              await buildScene(index, outline, false);
            } catch (error) {
              if (!hasFatalSceneError) {
                hasFatalSceneError = true;
                fatalSceneError = error;
              }
            }
          },
          { shouldContinue: () => !hasFatalSceneError },
        ),
      );

      if (hasFatalSceneError) throw fatalSceneError;
    } else {
      for (const [index, outline] of outlines.entries()) {
        await buildScene(index, outline, true);
      }
    }

    const scenes = store.getState().scenes;
    log.info(`Pipeline complete: ${scenes.length} scenes generated`);

    if (scenes.length === 0) {
      throw new Error('No scenes were generated');
    }
    if (mixedLesson && !hasMixedLessonSequence(scenes.filter(hasPlayableContent))) {
      throw new Error('综合课堂缺少完整的讲解、动手活动或随堂测验，请重试当前主题。');
    }
    if (outlines.some((outline) => outline.type === 'quiz') &&
        !scenes.some((scene) => scene.type === 'quiz' && hasPlayableContent(scene))) {
      throw new Error('未能生成可作答的随堂练习，请重试当前主题。');
    }

    // Phase: Media generation (after all scenes generated)
    if (input.enableImageGeneration || input.enableVideoGeneration) {
      await options.onProgress?.({
        step: 'generating_media',
        progress: 90,
        message: 'Generating media files',
        scenesGenerated: scenes.length,
        totalScenes: outlines.length,
      });

      try {
        const mediaMap = await generateMediaForClassroom(outlines, stageId, options.baseUrl);
        replaceMediaPlaceholders(scenes, mediaMap);
        log.info(`Media generation complete: ${Object.keys(mediaMap).length} files`);
      } catch (err) {
        log.warn('Media generation phase failed, continuing:', err);
      }
    }

    // Phase: TTS generation
    if (input.enableTTS) {
      await options.onProgress?.({
        step: 'generating_tts',
        progress: 94,
        message: 'Generating TTS audio',
        scenesGenerated: scenes.length,
        totalScenes: outlines.length,
      });

      try {
        await generateTTSForClassroom(scenes, stageId, options.baseUrl);
        log.info('TTS generation complete');
      } catch (err) {
        log.warn('TTS generation phase failed, continuing:', err);
      }
    }

    await options.onProgress?.({
      step: 'persisting',
      progress: 98,
      message: 'Persisting classroom data',
      scenesGenerated: scenes.length,
      totalScenes: outlines.length,
    });

    // The id was reserved before media/TTS generation, so the process owns it and
    // this is an ordinary overwrite that replaces the placeholder.
    persisted = await persistClassroom({ id: stageId, stage, scenes }, options.baseUrl);

    log.info(`Classroom persisted: ${persisted.id}, URL: ${persisted.url}`);

    await options.onProgress?.({
      step: 'completed',
      progress: 100,
      message: 'Classroom generation completed',
      scenesGenerated: persisted.scenes.length,
      totalScenes: outlines.length,
    });

    return {
      id: persisted.id,
      url: persisted.url,
      stage: persisted.stage,
      scenes: persisted.scenes,
      scenesCount: persisted.scenes.length,
      createdAt: persisted.createdAt,
    };
  } finally {
    if (!persisted) {
      await releaseClassroomReservation(stageId);
    }
  }
}
