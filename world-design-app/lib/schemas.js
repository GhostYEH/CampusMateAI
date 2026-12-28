import { gameplayFormats } from './gameplay-rules.js';

const SUBJECT_AREAS = [
  'mathematics',
  'natural-science',
  'engineering',
  'computer-science',
  'medicine-health',
  'business-economics',
  'law-politics',
  'humanities-history',
  'language-literature',
  'arts-design',
  'education-psychology',
  'vocational-technical',
  'interdisciplinary',
  'other',
];

const KNOWLEDGE_TYPES = [
  'structure',
  'process',
  'relation',
  'parameter',
  'procedure',
  'memory',
  'argument',
  'affect',
  'metacognition',
];

const GRAMMARS = [
  'archipelago',
  'district',
  'museum',
  'workshop',
  'laboratory',
  'training-ground',
  'job-site',
  'archive',
  'debate-hall',
  'studio',
  'observatory',
  'memory-palace',
  'spiral-tower',
  'bazaar',
  'theater',
];

const BIOMES = [
  'urban',
  'industrial',
  'nature',
  'space',
  'abstract',
  'interior',
  'underwater',
  'historical',
];

const PATH_TYPES = ['walk', 'bridge', 'cable', 'portal', 'elevator', 'boat', 'stairs'];

const ASSESSMENT_TYPES = [
  'diagnostic',
  'formative-inline',
  'gate-check',
  'quiz',
  'performance-task',
  'transfer-task',
  'teach-back',
  'project',
  'reflection',
  'self-assessment',
];

const ENTITY_ROLES = [
  'hero',
  'landmark',
  'interactable',
  'hazard',
  'reward',
  'prop',
  'terrain',
  'boundary',
  'portal',
  'gate',
  'npc',
  'signage',
  'spawn-point',
  'collision-proxy',
  'light',
  'vfx-socket',
  'ui-anchor',
  'ambient-audio',
];

const PRIMITIVES = [
  'observe',
  'orbit',
  'zoom',
  'inspect',
  'highlight',
  'annotate',
  'compare',
  'sort',
  'classify',
  'assemble',
  'disassemble',
  'connect',
  'route',
  'trace',
  'set-parameter',
  'predict',
  'run',
  'step-through',
  'code-edit-run',
  'quiz-gate',
  'dialogue-choice',
  'collect',
  'build',
  'repair',
  'match',
  'order',
  'measure',
  'teach-back',
  'reflect',
  'navigate',
];

function string(minLength = 1, maxLength = 600) {
  return { type: 'string', minLength, maxLength };
}

function array(items, minItems = 0, maxItems = 20) {
  return { type: 'array', items, minItems, maxItems };
}

export const OUTLINE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'title',
    'subtitle',
    'subjectArea',
    'audience',
    'estimatedMinutes',
    'bigIdea',
    'essentialQuestions',
    'knowledgePoints',
    'islands',
    'paths',
    'acts',
    'assessments',
    'warnings',
  ],
  properties: {
    title: string(1, 200),
    subtitle: string(1, 300),
    subjectArea: { type: 'string', enum: SUBJECT_AREAS },
    audience: string(1, 60),
    estimatedMinutes: { type: 'integer', minimum: 15, maximum: 600 },
    bigIdea: string(1, 500),
    essentialQuestions: array(string(1, 300), 1, 6),
    knowledgePoints: array(
      {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'title', 'type', 'difficulty', 'why', 'prerequisites', 'evidence'],
        properties: {
          id: string(1, 120),
          title: string(1, 200),
          type: { type: 'string', enum: KNOWLEDGE_TYPES },
          difficulty: { type: 'integer', minimum: 1, maximum: 5 },
          why: string(1, 600),
          prerequisites: array(string(1, 120), 0, 8),
          evidence: string(1, 400),
        },
      },
      4,
      10,
    ),
    islands: array(
      {
        type: 'object',
        additionalProperties: false,
        required: [
          'id',
          'title',
          'grammar',
          'knowledgePointIds',
          'position',
          'radius',
          'biome',
          'oneLine',
          'storyBeat',
        ],
        properties: {
          id: string(1, 120),
          title: string(1, 200),
          grammar: { type: 'string', enum: GRAMMARS },
          knowledgePointIds: array(string(1, 120), 1, 3),
          position: {
            type: 'object',
            additionalProperties: false,
            required: ['x', 'y'],
            properties: {
              x: { type: 'number', minimum: 10, maximum: 90 },
              y: { type: 'number', minimum: 10, maximum: 90 },
            },
          },
          radius: { type: 'number', minimum: 7, maximum: 16 },
          biome: { type: 'string', enum: BIOMES },
          oneLine: string(1, 300),
          storyBeat: string(1, 400),
        },
      },
      2,
      4,
    ),
    paths: array(
      {
        type: 'object',
        additionalProperties: false,
        required: ['from', 'to', 'type', 'label', 'travelSeconds'],
        properties: {
          from: string(1, 120),
          to: string(1, 120),
          type: { type: 'string', enum: PATH_TYPES },
          label: string(0, 200),
          travelSeconds: { type: 'integer', minimum: 5, maximum: 120 },
        },
      },
      1,
      8,
    ),
    acts: array(
      {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'title', 'goal', 'islandIds'],
        properties: {
          id: string(1, 80),
          title: string(1, 120),
          goal: string(1, 300),
          islandIds: array(string(1, 120), 1, 4),
        },
      },
      1,
      4,
    ),
    assessments: array(
      {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'type', 'knowledgePointIds', 'description', 'gate'],
        properties: {
          id: string(1, 120),
          type: { type: 'string', enum: ASSESSMENT_TYPES },
          knowledgePointIds: array(string(1, 120), 1, 4),
          description: string(1, 500),
          gate: { type: 'boolean' },
        },
      },
      3,
      8,
    ),
    warnings: array(string(1, 300), 0, 8),
  },
};

const SCENE_FOCAL_KINDS = [
  'matrix-board',
  'equation-board',
  'table-board',
  'diagram-board',
  'artifact-model',
  'apparatus',
  'map',
];
const SCENE_PROP_KINDS = ['board', 'label', 'console', 'specimen', 'diagram'];
const SCENE_PLACEMENTS = ['back', 'left', 'right', 'front'];

const sceneFocalSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['kind', 'title', 'subtitle', 'placement', 'data'],
  properties: {
    kind: { type: 'string', enum: SCENE_FOCAL_KINDS },
    title: string(1, 80),
    subtitle: string(0, 180),
    placement: { type: 'string', enum: SCENE_PLACEMENTS },
    data: { type: 'object', additionalProperties: true },
  },
};

const scenePropSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['kind', 'title', 'body', 'placement'],
  properties: {
    kind: { type: 'string', enum: SCENE_PROP_KINDS },
    title: string(1, 80),
    body: string(0, 240),
    placement: { type: 'string', enum: SCENE_PLACEMENTS },
  },
};

const sceneDesignSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['focal', 'props'],
  properties: {
    focal: sceneFocalSchema,
    props: array(scenePropSchema, 0, 4),
  },
};

export const WORLD_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'islandId',
    'title',
    'grammar',
    'oneLine',
    'entryState',
    'exitState',
    'teaching',
    'story',
    'art',
    'entities',
    'interactions',
    'assessments',
    'qaRisks',
  ],
  properties: {
    islandId: string(1, 120),
    title: string(1, 200),
    grammar: { type: 'string', enum: GRAMMARS },
    oneLine: string(1, 300),
    entryState: string(1, 400),
    exitState: string(1, 400),
    teaching: {
      type: 'object',
      additionalProperties: false,
      required: ['objective', 'misconception', 'evidence', 'transfer'],
      properties: {
        objective: string(1, 220),
        misconception: string(1, 220),
        evidence: string(1, 220),
        transfer: string(1, 220),
      },
    },
    story: {
      type: 'object',
      additionalProperties: false,
      required: ['premise', 'beat', 'obstacle', 'reveal'],
      properties: {
        premise: string(1, 400),
        beat: string(1, 300),
        obstacle: string(1, 400),
        reveal: string(1, 400),
      },
    },
    art: {
      type: 'object',
      additionalProperties: false,
      required: ['mood', 'palette', 'materials'],
      properties: {
        mood: string(1, 300),
        palette: array(
          { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
          3,
          6,
        ),
        materials: array(string(1, 80), 1, 6),
      },
    },
    sceneDesign: sceneDesignSchema,
    entities: array(
      {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'label', 'role', 'description', 'interactionPrimitive', 'assetId'],
        properties: {
          id: string(1, 120),
          label: string(1, 160),
          role: { type: 'string', enum: ENTITY_ROLES },
          description: string(1, 500),
          interactionPrimitive: { type: 'string', enum: PRIMITIVES },
          assetId: string(0, 100),
        },
      },
      8,
      12,
    ),
    interactions: array(
      {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'primitive', 'target', 'learnerAction', 'feedback'],
        properties: {
          id: string(1, 120),
          primitive: { type: 'string', enum: PRIMITIVES },
          target: string(1, 120),
          learnerAction: string(1, 400),
          feedback: string(1, 400),
        },
      },
      4,
      6,
    ),
    assessments: array(
      {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'type', 'prompt', 'successCriteria', 'gate'],
        properties: {
          id: string(1, 120),
          type: { type: 'string', enum: ASSESSMENT_TYPES },
          prompt: string(1, 500),
          successCriteria: array(string(1, 200), 1, 5),
          gate: { type: 'boolean' },
        },
      },
      2,
      3,
    ),
    qaRisks: array(string(1, 300), 0, 8),
  },
};

export const GAME_SPEC_SELECTION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'title',
    'verb',
    'goal',
    'success',
    'failure',
    'retry',
    'instruction',
    'learningObjectives',
    'nodeOrder',
    'assessmentId',
  ],
  properties: {
    title: string(1, 120),
    verb: { type: 'string', const: 'route' },
    goal: string(1, 300),
    success: string(1, 300),
    failure: string(1, 300),
    retry: string(1, 300),
    instruction: string(1, 300),
    learningObjectives: array(string(1, 240), 1, 4),
    nodeOrder: array(string(1, 120), 3, 6),
    assessmentId: string(1, 120),
  },
};

const { nodeOrder: _routeNodes, ...commonSelectionFields } = GAME_SPEC_SELECTION_SCHEMA.properties;
const branchKey = { type: 'integer', minimum: -9999, maximum: 9999 };
const cpuRegister = { type: 'integer', minimum: 1, maximum: 31 };
const cpuOperand = { type: 'integer', minimum: -99, maximum: 99 };

export const CPU_SELECTION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [...Object.keys(commonSelectionFields), 'rounds'],
  properties: {
    ...commonSelectionFields,
    verb: { type: 'string', const: 'cpu-datapath' },
    rounds: array({
      type: 'object',
      additionalProperties: false,
      required: ['opcode', 'rd', 'rs1', 'rs2', 'left', 'right'],
      properties: {
        opcode: { type: 'string', enum: ['ADD', 'SUB'] },
        rd: cpuRegister, rs1: cpuRegister, rs2: cpuRegister,
        left: cpuOperand, right: cpuOperand,
      },
    }, 2, 3),
  },
};

export const BRANCH_SELECTION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [...Object.keys(commonSelectionFields), 'rounds'],
  properties: {
    ...commonSelectionFields,
    verb: { type: 'string', const: 'branch' },
    rounds: array({
      type: 'object',
      additionalProperties: false,
      required: ['key', 'separators', 'branches'],
      properties: {
        key: branchKey,
        separators: array(branchKey, 1, 3),
        branches: array({
          type: 'object',
          additionalProperties: false,
          required: ['label', 'values'],
          properties: { label: string(1, 32), values: array(branchKey, 1, 5) },
        }, 2, 4),
      },
    }, 2, 3),
  },
};

export const INTERFACE_DESIGN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['layout', 'heading', 'primaryAction', 'feedbackPlacement', 'notes', 'frontendBrief', 'assetIds'],
  properties: {
    layout: { type: 'string', enum: ['focus', 'overview'] },
    heading: string(1, 48),
    primaryAction: string(1, 24),
    feedbackPlacement: { type: 'string', enum: ['inline', 'sidebar'] },
    notes: string(1, 280),
    frontendBrief: string(1, 1400),
    assetIds: array(string(1, 100), 0, 5),
  },
};

function object(properties) {
  return { type: 'object', additionalProperties: false, required: Object.keys(properties), properties };
}

export const PLANNED_ROUTE_SELECTION_SCHEMA = object({
  ...GAME_SPEC_SELECTION_SCHEMA.properties,
  clues: array(object({ entityId: string(1, 120), text: string(1, 120) }), 3, 6),
});

const id = { type: 'string', pattern: '^[a-z][a-z0-9]*(\\.[a-z0-9-]+)+$', maxLength: 120 };
const minutes = { type: 'integer', minimum: 1, maximum: 600 };

const LESSON_PHASES = ['launch', 'model', 'practice', 'feedback', 'transfer', 'consolidate'];
const RUBRIC_LEVELS = ['meets', 'approaching', 'needs-support'];
const misconceptionSchema = object({
  id,
  statement: string(1, 300),
  symptom: string(1, 300),
  probe: string(1, 300),
  remediation: string(1, 500),
});

const worldAffordanceSchema = object({
  manipulable: string(1, 300),
  observable: string(1, 300),
  invariant: string(1, 300),
  primitive: { type: 'string', enum: PRIMITIVES },
  grammar: { type: 'string', enum: GRAMMARS },
});

const knowledgePointV2 = object({
  id,
  title: string(1, 200),
  type: { type: 'string', enum: KNOWLEDGE_TYPES },
  difficulty: { type: 'integer', minimum: 1, maximum: 5 },
  why: string(1, 600),
  prerequisites: array(id, 0, 8),
  evidence: string(1, 500),
  content: object({
    coreClaim: string(1, 500),
    workedExample: string(1, 700),
    boundaryCase: string(1, 400),
  }),
});

const goalV2 = object({
  id,
  objective: string(1, 500),
  methodId: id,
  knowledgePointIds: array(id, 1, 3),
  learnerAction: string(1, 600),
  evidence: string(1, 700),
  transfer: string(1, 500),
  format: { type: 'string', enum: gameplayFormats },
  misconceptions: array(misconceptionSchema, 2, 3),
  worldAffordance: worldAffordanceSchema,
  evidenceRubric: array(object({
    level: { type: 'string', enum: RUBRIC_LEVELS },
    descriptor: string(1, 400),
  }), 3, 3),
  hintLadder: array(string(1, 300), 2, 4),
  failureModes: array(object({
    symptom: string(1, 300),
    misconceptionId: id,
    nextMove: string(1, 500),
  }), 1, 3),
});

const lessonBeatSchema = object({
  id,
  phase: { type: 'string', enum: LESSON_PHASES },
  minutes: { type: 'integer', minimum: 1, maximum: 90 },
  title: string(1, 200),
  teacherMove: string(1, 500),
  studentMove: string(1, 500),
  artifact: string(1, 300),
  checkpoint: string(1, 300),
  goalIds: array(id, 1, 6),
});

// ---------------------------------------------------------------------------
// Learning Design extension of Learning Plan V2.
//
// Ownership rule: knowledge points, objectives and misconception statements are
// owned by Learning Plan V2. The design contract only adds fields that were not
// already represented (cognitive level, key concepts, formula/rule inventory,
// semantic relationships, misconception cause, assessment type) and references
// the existing entity ids instead of creating a parallel copy.
// ---------------------------------------------------------------------------

const COGNITIVE_LEVELS = ['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create'];
const RELATIONSHIP_TYPES = [
  'prerequisite',
  'part-of',
  'contrast',
  'application',
  'representation',
  'cause-effect',
];

const formulaSchema = object({
  expression: string(1, 200),
  meaning: string(1, 240),
  conditions: string(0, 240),
});

const designMisconceptionSchema = object({
  ...misconceptionSchema.properties,
  cause: string(1, 320),
  knowledgePointId: id,
});

const designKnowledgePointV2 = object({
  ...knowledgePointV2.properties,
  keyConcepts: array(string(1, 40), 2, 6),
  formulas: array(formulaSchema, 0, 4),
  rules: array(string(1, 240), 0, 4),
  relationships: array(object({
    targetId: id,
    type: { type: 'string', enum: RELATIONSHIP_TYPES },
    description: string(1, 260),
  }), 0, 6),
  sourceRefs: array(string(0, 180), 0, 4),
  content: object({
    ...knowledgePointV2.properties.content.properties,
    explanation: string(1, 600),
  }),
});

const designGoalV2 = object({
  ...goalV2.properties,
  cognitiveLevel: { type: 'string', enum: COGNITIVE_LEVELS },
  difficulty: { type: 'integer', minimum: 1, maximum: 5 },
  prerequisites: array(id, 0, 4),
  assessmentType: { type: 'string', enum: ASSESSMENT_TYPES },
  misconceptions: array(designMisconceptionSchema, 2, 3),
});

const learningScopeSchema = object({
  includes: array(string(1, 200), 1, 8),
  excludes: array(string(1, 200), 0, 8),
});

const prerequisiteGapSchema = object({
  description: string(1, 400),
  neededFor: id,
  suggestion: string(1, 400),
});

/**
 * Generation contract for the Learning Design endpoint. It is a Learning Plan
 * V2 with the design fields required, so the same generation call produces a
 * plan that can still feed world / game-spec without a second teaching pass.
 */
export const LEARNING_DESIGN_PLAN_SCHEMA = object({
  planVersion: { type: 'integer', const: 2 },
  title: string(1, 200),
  subject: string(1, 60),
  subjectArea: OUTLINE_SCHEMA.properties.subjectArea,
  bigIdea: string(1, 600),
  essentialQuestions: array(string(1, 300), 2, 6),
  primaryMethodId: id,
  methodRationale: string(1, 600),
  difficulty: { type: 'integer', minimum: 1, maximum: 5 },
  learningScope: learningScopeSchema,
  prerequisiteGaps: array(prerequisiteGapSchema, 0, 6),
  knowledgePoints: array(designKnowledgePointV2, 1, 10),
  goals: array(designGoalV2, 1, 6),
  lessonFlow: array(lessonBeatSchema, 3, 8),
  timeBudget: object({ intro: minutes, practice: minutes, feedback: minutes, transfer: minutes }),
  warnings: OUTLINE_SCHEMA.properties.warnings,
});

function schemaAt(root, path) {
  return path.reduce((node, key) => (key === 'items' ? node.items : node.properties[key]), root);
}

function omitRequiredFields(root, entries) {
  for (const [path, keys] of entries) {
    const node = schemaAt(root, path);
    node.required = node.required.filter((key) => !keys.includes(key));
  }
}

/**
 * Backward-compatible Learning Plan V2 schema. The design fields are accepted
 * but optional, so plans generated before this module existed remain valid and
 * can be projected into a Learning Design with explicit completeness warnings.
 */
export const LEARNING_PLAN_V2_SCHEMA = structuredClone(LEARNING_DESIGN_PLAN_SCHEMA);
omitRequiredFields(LEARNING_PLAN_V2_SCHEMA, [
  [[], ['subject', 'difficulty', 'learningScope', 'prerequisiteGaps']],
  [['knowledgePoints', 'items'], ['keyConcepts', 'formulas', 'rules', 'relationships', 'sourceRefs']],
  [['knowledgePoints', 'items', 'content'], ['explanation']],
  [['goals', 'items'], ['cognitiveLevel', 'difficulty', 'prerequisites', 'assessmentType']],
  [['goals', 'items', 'misconceptions', 'items'], ['cause', 'knowledgePointId']],
]);

export const LEARNING_PLAN_SCHEMA = object({
  title: string(1, 200),
  subjectArea: OUTLINE_SCHEMA.properties.subjectArea,
  bigIdea: string(1, 500),
  essentialQuestions: OUTLINE_SCHEMA.properties.essentialQuestions,
  primaryMethodId: id,
  methodRationale: string(1, 500),
  knowledgePoints: array(OUTLINE_SCHEMA.properties.knowledgePoints.items, 1, 10),
  goals: array(object({
    id, objective: string(1, 300), methodId: id, knowledgePointIds: array(id, 1, 3),
    learnerAction: string(1, 300), evidence: string(1, 300), transfer: string(1, 300),
    format: { type: 'string', enum: gameplayFormats },
  }), 1, 6),
  timeBudget: object({ intro: minutes, practice: minutes, feedback: minutes, transfer: minutes }),
  warnings: OUTLINE_SCHEMA.properties.warnings,
});

const layout = { type: 'string', enum: ['focus', 'overview'] };
const islandPlan = object({
  id, title: string(1, 200), grammar: { type: 'string', enum: GRAMMARS },
  biome: { type: 'string', enum: BIOMES }, goalIds: array(id, 1, 6),
  knowledgePointIds: array(id, 1, 10), resourceIds: array(id, 0, 20), layout,
  oneLine: string(1, 300), storyBeat: string(1, 400),
});

export const WORLD_CANDIDATES_SCHEMA = object({
  candidates: array(object({
    title: string(1, 200), premise: string(1, 300),
    approach: { type: 'string', enum: ['guided-tour', 'mission', 'investigation', 'studio'] },
    islands: array(islandPlan, 1, 4),
    paths: array(OUTLINE_SCHEMA.properties.paths.items, 0, 8),
    resourceGaps: array(string(1, 260), 0, 6),
  }), 2, 3),
});

const {
  assessments: legacyAssessments, entities: legacyEntities, interactions: legacyInteractions,
  art: worldArt, ...worldFields
} = WORLD_SCHEMA.properties;

export const PLANNED_WORLD_SCHEMA = object({
  ...worldFields,
  art: object({ ...worldArt.properties, palette: array(worldArt.properties.palette.items, 3, 5) }),
  entities: array(legacyEntities.items, 1, 12),
  interactions: array(legacyInteractions.items, 1, 6),
  assessments: array(object({ ...legacyAssessments.items.properties, blueprintId: id }), 1, 6),
  coverage: array(object({ goalId: id, interactionId: id, assessmentId: id }), 1, 6),
  interface: object({ layout, heading: string(1, 48) }),
});
