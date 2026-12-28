/**
 * Deterministic elementary-row-operation rules for the matrix classroom case.
 *
 * This module is intentionally matrix-specific. The generic classroom runtime
 * and evaluation pipeline must not import linear-algebra logic; only the matrix
 * activity and its server-side evidence replay do.
 */

const EPSILON = 1e-9;

export const ROW_OPERATION_TYPES = Object.freeze(['swap', 'scale', 'add']);

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

export function cloneMatrix(matrix) {
  if (!Array.isArray(matrix) || !matrix.length) throw fail('invalid_matrix', '矩阵必须是非空二维数组');
  const rows = matrix.length;
  const columns = Array.isArray(matrix[0]) ? matrix[0].length : 0;
  if (!columns) throw fail('invalid_matrix', '矩阵至少需要一列');
  if (!matrix.every((row) => Array.isArray(row) && row.length === columns && row.every(isFiniteNumber))) {
    throw fail('invalid_matrix', '矩阵必须是规则的数字二维数组');
  }
  return matrix.map((row) => row.map(cleanNumber));
}

export function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function cleanNumber(value) {
  const clean = Object.is(value, -0) ? 0 : value;
  if (Math.abs(clean) < EPSILON) return 0;
  const rounded = Math.round(clean);
  if (Math.abs(clean - rounded) < EPSILON) return rounded;
  return Number(clean.toFixed(10));
}

export function matrixKey(matrix) {
  return matrix.map((row) => row.map(cleanNumber).join(',')).join(';');
}

export function matrixEquals(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  return a.every((row, r) => Array.isArray(b[r])
    && row.length === b[r].length
    && row.every((value, c) => Math.abs(cleanNumber(value) - cleanNumber(b[r][c])) < EPSILON));
}

export function normalizeRowOperation(operation = {}) {
  const type = String(operation.type || operation.kind || '').trim();
  if (!ROW_OPERATION_TYPES.includes(type)) throw fail('invalid_operation', '行变换类型必须是 swap、scale 或 add');
  const target = Number(operation.target ?? operation.row ?? operation.targetRow);
  const source = Number(operation.source ?? operation.otherRow ?? operation.sourceRow);
  const factor = operation.factor === undefined || operation.factor === null || operation.factor === ''
    ? undefined
    : Number(operation.factor);
  if (!Number.isInteger(target)) throw fail('invalid_operation', '目标行必须是整数行号');
  if ((type === 'swap' || type === 'add') && !Number.isInteger(source)) {
    throw fail('invalid_operation', '参照行必须是整数行号');
  }
  if ((type === 'scale' || type === 'add') && !isFiniteNumber(factor)) {
    throw fail('invalid_operation', '倍数必须是有限数字');
  }
  return {
    type,
    target,
    ...(type === 'swap' || type === 'add' ? { source } : {}),
    ...(type === 'scale' || type === 'add' ? { factor: cleanNumber(factor) } : {}),
  };
}

export function describeRowOperation(operation) {
  const op = normalizeRowOperation(operation);
  if (op.type === 'swap') return `R${op.target} ↔ R${op.source}`;
  if (op.type === 'scale') return `R${op.target} ← ${formatNumber(op.factor)}·R${op.target}`;
  const factor = op.factor < 0 ? `− ${formatNumber(Math.abs(op.factor))}` : `+ ${formatNumber(op.factor)}`;
  return `R${op.target} ← R${op.target} ${factor}·R${op.source}`;
}

export function formatNumber(value) {
  const clean = cleanNumber(value);
  if (Number.isInteger(clean)) return String(clean);
  return String(clean);
}

/**
 * @returns {{ok: boolean, code: string, message: string, noop?: boolean, operation?: object}}
 */
export function validateRowOperation(matrix, operation) {
  let op;
  try {
    op = normalizeRowOperation(operation);
  } catch (error) {
    return { ok: false, code: error.code || 'invalid_operation', message: error.message };
  }
  const rows = matrix.length;
  const checkRow = (value, label) => {
    if (value < 1 || value > rows) return `${label} R${value} 超出矩阵范围（1–${rows}）`;
    return '';
  };
  const targetError = checkRow(op.target, '目标行');
  if (targetError) return { ok: false, code: 'row-out-of-range', message: targetError };
  if (op.type === 'swap' || op.type === 'add') {
    const sourceError = checkRow(op.source, '参照行');
    if (sourceError) return { ok: false, code: 'row-out-of-range', message: sourceError };
  }
  if (op.type === 'swap' && op.target === op.source) {
    return { ok: false, code: 'same-row-swap', message: '交换操作必须选择两个不同的行；R1↔R1 不改变矩阵，也不是初等行变换。' };
  }
  if (op.type === 'scale' && op.factor === 0) {
    return { ok: false, code: 'zero-scale', message: '倍乘的倍数必须非零；乘以 0 会丢失整行信息，无法还原。' };
  }
  if (op.type === 'add' && op.target === op.source) {
    return { ok: false, code: 'same-row-add', message: '行倍加的目标行与参照行必须不同；把一行加到它自己不属于初等行变换。' };
  }
  if (op.type === 'add' && op.factor === 0) {
    return { ok: true, code: 'legal-noop', message: '该操作合法，但倍数为 0，矩阵不会改变。', noop: true, operation: op };
  }
  return { ok: true, code: 'legal', message: '合法的初等行变换。', operation: op };
}

export function applyRowOperation(matrix, operation) {
  const validation = validateRowOperation(matrix, operation);
  if (!validation.ok) {
    throw fail(validation.code, validation.message);
  }
  const op = validation.operation;
  const next = cloneMatrix(matrix);
  const target = op.target - 1;
  if (op.type === 'swap') {
    const source = op.source - 1;
    [next[target], next[source]] = [next[source], next[target]];
  } else if (op.type === 'scale') {
    next[target] = next[target].map((value) => cleanNumber(value * op.factor));
  } else {
    const source = op.source - 1;
    next[target] = next[target].map((value, column) => cleanNumber(value + op.factor * next[source][column]));
  }
  return next;
}

export function rowEchelon(matrix) {
  const next = cloneMatrix(matrix);
  const rows = next.length;
  const columns = next[0].length;
  let lead = 0;
  for (let row = 0; row < rows && lead < columns; row += 1) {
    let pivot = row;
    while (pivot < rows && Math.abs(next[pivot][lead]) < EPSILON) pivot += 1;
    if (pivot === rows) {
      lead += 1;
      row -= 1;
      continue;
    }
    if (pivot !== row) [next[pivot], next[row]] = [next[row], next[pivot]];
    const pivotValue = next[row][lead];
    for (let column = lead; column < columns; column += 1) {
      next[row][column] = cleanNumber(next[row][column] / pivotValue);
    }
    for (let other = row + 1; other < rows; other += 1) {
      const factor = next[other][lead];
      if (Math.abs(factor) < EPSILON) continue;
      for (let column = lead; column < columns; column += 1) {
        next[other][column] = cleanNumber(next[other][column] - factor * next[row][column]);
      }
    }
    lead += 1;
  }
  return next;
}

export function reducedRowEchelon(matrix) {
  const next = rowEchelon(matrix);
  const rows = next.length;
  const columns = next[0].length;
  const pivots = [];
  for (let row = 0; row < rows; row += 1) {
    const column = next[row].findIndex((value) => Math.abs(value) >= EPSILON);
    if (column >= 0) pivots.push({ row, column });
  }
  for (let index = pivots.length - 1; index >= 0; index -= 1) {
    const { row, column } = pivots[index];
    for (let above = row - 1; above >= 0; above -= 1) {
      const factor = next[above][column];
      if (Math.abs(factor) < EPSILON) continue;
      for (let c = column; c < columns; c += 1) {
        next[above][c] = cleanNumber(next[above][c] - factor * next[row][c]);
      }
    }
  }
  return next;
}

export function pivotColumns(matrix) {
  const rref = reducedRowEchelon(matrix);
  return rref
    .map((row) => row.findIndex((value) => Math.abs(value) >= EPSILON))
    .filter((column) => column >= 0)
    .map((column) => column + 1);
}

export function rank(matrix) {
  return reducedRowEchelon(matrix).filter((row) => row.some((value) => Math.abs(value) >= EPSILON)).length;
}

export function isRowEchelon(matrix) {
  const next = cloneMatrix(matrix);
  let lastPivot = -1;
  let sawZeroRow = false;
  for (const row of next) {
    const pivot = row.findIndex((value) => Math.abs(value) >= EPSILON);
    if (pivot < 0) {
      sawZeroRow = true;
      continue;
    }
    if (sawZeroRow) return false;
    if (pivot <= lastPivot) return false;
    lastPivot = pivot;
  }
  return true;
}

export function isReducedRowEchelon(matrix) {
  const next = cloneMatrix(matrix);
  if (!isRowEchelon(next)) return false;
  const pivots = [];
  for (let row = 0; row < next.length; row += 1) {
    const column = next[row].findIndex((value) => Math.abs(value) >= EPSILON);
    if (column < 0) continue;
    if (Math.abs(next[row][column] - 1) >= EPSILON) return false;
    pivots.push({ row, column });
  }
  for (const { row, column } of pivots) {
    for (let other = 0; other < next.length; other += 1) {
      if (other === row) continue;
      if (Math.abs(next[other][column]) >= EPSILON) return false;
    }
  }
  return true;
}

export function targetRref(matrix) {
  return reducedRowEchelon(matrix);
}
