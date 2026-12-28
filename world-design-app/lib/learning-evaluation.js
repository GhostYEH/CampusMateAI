import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  applyRowOperation, cloneMatrix, isReducedRowEchelon, matrixEquals, matrixKey, rank, validateRowOperation,
} from './matrix-row-ops.js';

export const LEARNING_EVALUATION_VERSION = '1.0';
export const LEARNING_EVALUATION_CONTRACT = 'learning-evaluation';
const MAX_EVENTS = 500;
const KINDS = new Set(['answer', 'operation', 'hint', 'undo', 'reset', 'submit', 'level-start', 'level-complete']);

export function normalizeEvaluationInput(body = {}) {
  if (typeof body.courseVersion !== 'string' || !/^course-[a-f0-9]{16}$/.test(body.courseVersion)) {
    fail('invalid_course_version', '缺少合法的 courseVersion');
  }
  if (typeof body.activityId !== 'string' || !body.activityId.trim()) {
    fail('invalid_activity_id', '缺少 activityId');
  }
  if (!Array.isArray(body.events) || body.events.length > MAX_EVENTS) {
    fail('invalid_events', `events 必须是 0–${MAX_EVENTS} 条记录`);
  }
  const events = body.events.map((event, index) => normalizeEvent(event, index));
  return {
    courseVersion: body.courseVersion,
    activityId: body.activityId,
    events,
    clientSummary: body.summary && typeof body.summary === 'object' ? body.summary : null,
    finalMatrix: Array.isArray(body.finalMatrix) ? cloneMatrix(body.finalMatrix) : null,
    reportedRank: Number.isInteger(body.reportedRank) ? body.reportedRank : null,
    targetCompleted: body.targetCompleted === true,
  };
}

export function evaluateMatrixClassroom(input, caseSpec) {
  const normalized = input?.events ? input : normalizeEvaluationInput(input);
  if (!caseSpec?.matrix?.initialMatrix) throw new Error('缺少矩阵课堂案例，无法验证学习结果');
  const initial = cloneMatrix(caseSpec.matrix.initialMatrix);
  const targetRank = Number.isInteger(caseSpec.matrix.targetRank)
    ? caseSpec.matrix.targetRank
    : rank(caseSpec.matrix.targetMatrix || initial);
  let current = cloneMatrix(initial);
  const history = [cloneMatrix(initial)];
  const repeated = new Map();
  const repeatedErrors = [];
  const objectiveCompletion = { 'goal.1': false, 'goal.2': false, 'goal.3': false };
  let correctOperations = 0;
  let incorrectOperations = 0;
  let hintsUsed = 0;
  let undoCount = 0;
  let resetCount = 0;
  let answeredChoice = false;
  let reportedRank = normalized.reportedRank;
  let submitCount = 0;
  let lastSubmitCorrect = false;

  for (const event of normalized.events) {
    if (event.kind === 'answer') {
      answeredChoice = true;
      if (event.correct) objectiveCompletion['goal.1'] = true;
      continue;
    }
    if (event.kind === 'hint') {
      hintsUsed += 1;
      continue;
    }
    if (event.kind === 'undo') {
      undoCount += 1;
      if (history.length > 1) current = history.pop();
      continue;
    }
    if (event.kind === 'reset') {
      resetCount += 1;
      const levelStart = caseSpec.levels?.find((level) => level.levelId === event.levelId)?.initialMatrix;
      current = cloneMatrix(levelStart || initial);
      history.length = 0;
      history.push(cloneMatrix(current));
      continue;
    }
    if (event.kind === 'level-complete') {
      if (event.correct && event.levelId === 'level.1') objectiveCompletion['goal.1'] = true;
      if (event.correct && event.levelId === 'level.2') objectiveCompletion['goal.2'] = true;
      if (event.correct && event.levelId === 'level.3') objectiveCompletion['goal.3'] = true;
      continue;
    }
    if (event.kind === 'submit') {
      submitCount += 1;
      if (Number.isInteger(event.reportedRank)) reportedRank = event.reportedRank;
      const matrixOk = isReducedRowEchelon(current);
      const rankOk = reportedRank === targetRank && rank(current) === targetRank;
      lastSubmitCorrect = matrixOk && rankOk;
      if (lastSubmitCorrect) {
        objectiveCompletion['goal.2'] = true;
        objectiveCompletion['goal.3'] = true;
      }
      continue;
    }
    if (event.kind !== 'operation') continue;
    const operation = event.operation;
    const validation = validateRowOperation(current, operation);
    if (!validation.ok) {
      incorrectOperations += 1;
      const signature = `${matrixKey(current)}|${operationSignature(operation)}`;
      const count = (repeated.get(signature) || 0) + 1;
      repeated.set(signature, count);
      if (count === 2) repeatedErrors.push(signature);
      continue;
    }
    const after = applyRowOperation(current, validation.operation);
    if (event.after && Array.isArray(event.after) && !matrixEquals(event.after, after)) {
      incorrectOperations += 1;
      const signature = `${matrixKey(current)}|${operationSignature(operation)}`;
      const count = (repeated.get(signature) || 0) + 1;
      repeated.set(signature, count);
      if (count === 2) repeatedErrors.push(signature);
      continue;
    }
    if (validation.noop) {
      // Legal but does not change the matrix. It is recorded as observed, not
      // counted as a correct goal-advancing operation.
      continue;
    }
    current = after;
    history.push(cloneMatrix(current));
    if (event.correct === false) incorrectOperations += 1;
    else correctOperations += 1;
  }

  const finalMatrix = current;
  const finalRank = rank(finalMatrix);
  const matrixRref = isReducedRowEchelon(finalMatrix);
  const targetCompleted = matrixRref && finalRank === targetRank && reportedRank === targetRank;
  if (targetCompleted) {
    objectiveCompletion['goal.2'] = true;
    objectiveCompletion['goal.3'] = true;
  }
  const summary = {
    correctOperations,
    incorrectOperations,
    repeatedErrors: repeatedErrors.length,
    repeatedErrorKeys: repeatedErrors.slice(0, 12),
    hintsUsed,
    undoCount,
    resetCount,
    answerSubmitted: answeredChoice,
    submitCount,
    lastSubmitCorrect,
    finalMatrix,
    finalRank,
    reportedRank,
    targetRank,
    targetCompleted,
    objectiveCompletion,
    finalResult: targetCompleted ? 'completed' : 'not-completed',
  };
  return {
    ok: true,
    contract: LEARNING_EVALUATION_CONTRACT,
    evaluationVersion: LEARNING_EVALUATION_VERSION,
    verified: true,
    verification: 'server-replay',
    summary,
  };
}

export function recordLearningEvaluation({ input, caseSpec, evaluation, directory }) {
  const normalized = input?.events ? input : normalizeEvaluationInput(input);
  const result = evaluation || evaluateMatrixClassroom(normalized, caseSpec);
  if (!result.ok) return result;
  const recordId = `eval-${randomUUID()}`;
  const courseDir = path.join(directory, normalized.courseVersion);
  fs.mkdirSync(courseDir, { recursive: true });
  const filePath = path.join(courseDir, `${recordId}.json`);
  const record = {
    contract: LEARNING_EVALUATION_CONTRACT,
    evaluationVersion: LEARNING_EVALUATION_VERSION,
    recordId,
    courseVersion: normalized.courseVersion,
    activityId: normalized.activityId,
    recordedAt: new Date().toISOString(),
    verified: true,
    verification: result.verification,
    summary: result.summary,
    events: normalized.events,
    clientSummary: normalized.clientSummary,
  };
  fs.writeFileSync(filePath, `${JSON.stringify(record, null, 2)}\n`);
  return {
    ...result,
    recordId,
    filePath,
    relativePath: path.relative(path.dirname(directory), filePath),
  };
}

export function findClassroomCase(specs, courseVersion) {
  for (const spec of specs) {
    if (spec?.classroom?.courseVersion === courseVersion && spec.classroom?.case?.matrix) {
      return { spec, caseSpec: spec.classroom.case };
    }
  }
  return null;
}

function normalizeEvent(event, index) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) fail('invalid_event', `events[${index}] 必须是对象`);
  const kind = String(event.kind || event.type || '');
  if (!KINDS.has(kind)) fail('invalid_event_kind', `events[${index}] 的类型 ${kind} 不受支持`);
  const normalized = {
    kind,
    at: typeof event.at === 'string' ? event.at.slice(0, 40) : '',
    levelId: typeof event.levelId === 'string' ? event.levelId.slice(0, 80) : '',
    phase: typeof event.phase === 'string' ? event.phase.slice(0, 80) : '',
    correct: event.correct === true,
  };
  if (kind === 'operation') {
    if (!event.operation || typeof event.operation !== 'object') fail('invalid_operation_event', `events[${index}] 缺少 operation`);
    normalized.operation = {
      type: String(event.operation.type || ''),
      target: Number(event.operation.target),
      source: event.operation.source === undefined ? undefined : Number(event.operation.source),
      factor: event.operation.factor === undefined ? undefined : Number(event.operation.factor),
    };
    if (Array.isArray(event.before)) normalized.before = cloneMatrix(event.before);
    if (Array.isArray(event.after)) normalized.after = cloneMatrix(event.after);
    if (typeof event.code === 'string') normalized.code = event.code.slice(0, 80);
    if (typeof event.message === 'string') normalized.message = event.message.slice(0, 300);
    if (event.noop === true) normalized.noop = true;
  }
  if (kind === 'answer') {
    normalized.answerId = typeof event.answerId === 'string' ? event.answerId.slice(0, 80) : '';
    normalized.answerIds = Array.isArray(event.answerIds)
      ? event.answerIds.filter((id) => typeof id === 'string').slice(0, 8)
      : [];
  }
  if (kind === 'hint') {
    normalized.hintId = typeof event.hintId === 'string' ? event.hintId.slice(0, 80) : '';
  }
  if (kind === 'submit') {
    normalized.reportedRank = Number.isInteger(event.reportedRank) ? event.reportedRank : null;
  }
  if (kind === 'reset' && Array.isArray(event.matrix)) normalized.matrix = cloneMatrix(event.matrix);
  return normalized;
}

function operationSignature(operation) {
  return [operation?.type, operation?.target, operation?.source, operation?.factor].join(':');
}

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  error.status = 400;
  throw error;
}
