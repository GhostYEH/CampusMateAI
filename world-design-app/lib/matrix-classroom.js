import {
  applyRowOperation, cloneMatrix, matrixEquals, pivotColumns, rank, reducedRowEchelon,
} from './matrix-row-ops.js';

/**
 * Matrix is the first end-to-end classroom case, not a capability of the
 * generic engine. All matrix content and its level design live here.
 */
export function buildMatrixClassroomCase({ learningDesign, gameDesign, sceneDesign }) {
  const focal = sceneDesign?.focal || sceneDesign?.composition?.focal || {};
  const focalData = focal.data && typeof focal.data === 'object' ? focal.data : {};
  const initialMatrix = normalizeCaseMatrix(focalData.matrix);
  const initialRank = rank(initialMatrix);
  const initialPivots = pivotColumns(initialMatrix);

  const guideOne = applyRowOperation(initialMatrix, { type: 'add', target: 2, source: 1, factor: -4 });
  const guideTwo = applyRowOperation(guideOne, { type: 'add', target: 3, source: 1, factor: -7 });
  const guideThree = applyRowOperation(guideTwo, { type: 'add', target: 3, source: 2, factor: -2 });
  const targetMatrix = reducedRowEchelon(guideThree);
  const targetRank = rank(targetMatrix);
  const targetPivots = pivotColumns(targetMatrix);

  const taskById = new Map((gameDesign?.gameTasks || []).map((task) => [task.taskId, task]));
  const objectiveTitle = (goalId) => learningDesign?.learningObjectives
    ?.find((goal) => goal.objectiveId === goalId)?.description || '';
  const misconception = learningDesign?.misconceptions?.[0];

  const caseSpec = {
    contract: 'classroom-case',
    caseVersion: '1.0',
    activityId: 'act.matrix-row-echelon',
    activityType: 'matrix-row-ops',
    runtime: 'game-vite',
    title: focal.title || '主矩阵 A 与目标行操作',
    subtitle: '在 3×3 矩阵上执行三类初等行变换，化为简化行阶梯形，并报告矩阵的秩。',
    sceneRef: sceneDesign?.sceneDesignId || '',
    learningDesignRef: learningDesign?.designId || '',
    gameDesignRef: gameDesign?.gameDesignId || '',
    teaching: {
      objective: '在 3×3 矩阵上执行三类初等行变换，化为简化行阶梯形，并报告矩阵的秩。',
      misconception: misconception?.description || misconception?.misconception || '倍乘的倍数可以取 0。',
      evidence: learningDesign?.learningObjectives?.find((goal) => goal.objectiveId === 'goal.2')?.expectedEvidence
        || '提交完整的行变换操作记录、最终矩阵与秩。',
      transfer: learningDesign?.learningObjectives?.find((goal) => goal.objectiveId === 'goal.3')?.transfer
        || '换一个矩阵，仍按主元列顺序消元并报告秩。',
    },
    conceptCards: [
      {
        id: 'operations',
        title: '三类初等行变换',
        body: '交换两行 Rᵢ↔Rⱼ；非零倍乘 Rᵢ←cRᵢ（c≠0）；行倍加 Rᵢ←Rᵢ+cRⱼ（i≠j）。每次都必须作用于整行。',
      },
      {
        id: 'legality',
        title: '合法性边界',
        body: '倍乘 0 会丢失整行信息；交换同一行或把一行加到它自己都不是初等行变换。行倍加倍数为 0 时合法，但矩阵不变。',
      },
      {
        id: 'equivalence',
        title: '行等价',
        body: '初等行变换都可逆，因此不改变行等价类、矩阵的秩和线性方程组的解集。',
      },
      {
        id: 'echelon',
        title: '行阶梯形与简化行阶梯形',
        body: '行阶梯形：主元列从左到右严格右移，零行在底部。简化行阶梯形还要求主元为 1，且主元列其余元素为 0。',
      },
      {
        id: 'rank',
        title: '矩阵的秩',
        body: `秩 = 非零行数 = 主元列数。当前矩阵有 ${initialRank} 个主元列：第 ${initialPivots.join('、')} 列。`,
      },
    ],
    levels: [
      {
        levelId: 'level.1',
        sequence: 1,
        mode: 'exploration',
        taskIds: ['task.1'],
        objectiveIds: ['goal.1'],
        kind: 'legal-operation-check',
        validatorId: 'matrix.legal-operation',
        title: '观察并识别合法操作',
        instruction: '从下面四条候选操作中选出所有合法的初等行变换。可以多选。',
        hint: '先排除“只改一个元素”“倍乘 0”“同一行交换”这三类边界，再核对整行与可逆条件。',
        choices: [
          { id: 'swap', label: 'R1 ↔ R3', correct: true, why: '交换两个不同行是初等行变换，且交换两次即可还原。' },
          { id: 'scale-zero', label: 'R1 ← 0·R1', correct: false, why: '倍乘 0 会把整行变成 0，信息丢失后无法还原，不是初等行变换。' },
          { id: 'add', label: 'R2 ← R2 − 4R1', correct: true, why: '把 R1 的 −4 倍加到 R2，是合法的行倍加，整行参与运算。' },
          { id: 'single-cell', label: '只把 a₂₁ 从 4 改成 0', correct: false, why: '初等行变换必须作用于整行，不能只改单个元素。' },
        ],
        success: '判断正确：交换和行倍加合法；倍乘 0 与只改单个元素不合法。',
        failure: '还有边界没有排除。回到“整行、非零倍数、不同行”三个条件再判断。',
      },
      {
        levelId: 'level.2',
        sequence: 2,
        mode: 'simulation',
        taskIds: ['task.2'],
        objectiveIds: ['goal.1', 'goal.2'],
        kind: 'guided-row-operations',
        validatorId: 'matrix.row-echelon',
        title: '在操作台上执行消元',
        instruction: '选择目标行、操作类型和参数，执行行变换；把矩阵逐步化为行阶梯形。',
        hint: '用行倍加把主元下方的元素消成 0：先用 R1 消去 R2、R3 的首元，再用 R2 消去 R3 的第二个元素。',
        initialMatrix,
        steps: [
          {
            id: 'step-1',
            title: '消去 R2 的首元',
            prompt: '把 R2 的首元 4 消成 0。提示：目标行 R2，参照行 R1，倍数为 −4。',
            expectedMatrix: guideOne,
            expectedOperation: { type: 'add', target: 2, source: 1, factor: -4 },
          },
          {
            id: 'step-2',
            title: '消去 R3 的首元',
            prompt: '把 R3 的首元 7 消成 0。提示：目标行 R3，参照行 R1，倍数为 −7。',
            expectedMatrix: guideTwo,
            expectedOperation: { type: 'add', target: 3, source: 1, factor: -7 },
          },
          {
            id: 'step-3',
            title: '消去 R3 的第二个元素',
            prompt: '把 R3 的第二个元素 −6 消成 0，得到行阶梯形。提示：目标行 R3，参照行 R2，倍数为 −2。',
            expectedMatrix: guideThree,
            expectedOperation: { type: 'add', target: 3, source: 2, factor: -2 },
          },
        ],
        success: '行阶梯形已完成：零行在底部，主元列从左到右为第 1、2 列。下一步把主元化为 1 并清理主元上方。',
        failure: '还没有达到当前步骤的目标矩阵。检查目标行、参照行和倍数。',
      },
      {
        levelId: 'level.3',
        sequence: 3,
        mode: 'challenge',
        taskIds: ['task.3', 'task.6'],
        objectiveIds: ['goal.2', 'goal.3'],
        kind: 'rref-and-rank',
        validatorId: 'matrix.rank-report',
        title: '化为简化行阶梯形并报告秩',
        instruction: '独立完成剩余行变换，使矩阵满足简化行阶梯形；然后提交最终矩阵与秩。',
        hint: '先把 R2 的首元 −3 化为 1（R2←−1/3·R2），再用 R2 消去 R1 的第二个元素（R1←R1−2R2）。',
        initialMatrix: guideThree,
        targetMatrix,
        targetRank,
        targetPivotColumns: targetPivots,
        rankOptions: [1, 2, 3],
        success: '矩阵已是简化行阶梯形，秩报告正确。',
        failure: '还未满足简化行阶梯形或秩报告不一致。检查主元是否为 1、主元列其余是否为 0。',
      },
    ],
    matrix: {
      initialMatrix,
      targetMatrix,
      initialRank,
      targetRank,
      initialPivotColumns: initialPivots,
      targetPivotColumns: targetPivots,
    },
    activityTasks: ['task.1', 'task.2', 'task.3', 'task.6'].map((taskId) => ({
      taskId,
      objectiveId: taskById.get(taskId)?.objectiveId || '',
      mode: taskById.get(taskId)?.mode || '',
      validatorId: taskById.get(taskId)?.validationRule?.validatorId || '',
    })),
    evaluation: {
      endpoint: '/api/learning-evaluation',
      contract: 'learning-evaluation',
      evidenceFields: [
        'correctOperations',
        'incorrectOperations',
        'repeatedErrors',
        'hintsUsed',
        'finalMatrix',
        'finalRank',
        'objectiveCompletion',
      ],
      objectives: [
        { objectiveId: 'goal.1', title: '识别三类初等行变换与合法性边界', levelId: 'level.1' },
        { objectiveId: 'goal.2', title: '用行变换化为行阶梯形与简化行阶梯形', levelId: 'level.2' },
        { objectiveId: 'goal.3', title: '由主元列报告矩阵的秩', levelId: 'level.3' },
      ],
    },
  };

  // Fail loudly if the authored case no longer agrees with the deterministic
  // linear-algebra module. This protects the classroom from stale fixtures.
  if (!matrixEquals(guideThree, caseSpec.levels[1].steps.at(-1).expectedMatrix)) {
    throw new Error('矩阵课堂案例的模拟步骤与确定性计算不一致');
  }
  if (!matrixEquals(guideThree, caseSpec.levels[2].initialMatrix)) {
    throw new Error('矩阵课堂案例的挑战起点与模拟终点不一致');
  }
  return caseSpec;
}

function normalizeCaseMatrix(value) {
  if (Array.isArray(value) && value.length === 3 && value.every((row) => Array.isArray(row) && row.length === 3)) {
    const matrix = cloneMatrix(value);
    if (matrixEquals(matrix, [[1, 2, 3], [4, 5, 6], [7, 8, 9]])) return matrix;
  }
  return [[1, 2, 3], [4, 5, 6], [7, 8, 9]];
}

export function targetMatrixForLevel(level) {
  return cloneMatrix(level?.targetMatrix || level?.expectedMatrix || []);
}
