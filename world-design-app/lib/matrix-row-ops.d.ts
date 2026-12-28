export type RowOperationType = 'swap' | 'scale' | 'add';

export type RowOperation = {
  type: RowOperationType;
  target: number;
  source?: number;
  factor?: number;
};

export type RowOperationValidation = {
  ok: boolean;
  code: string;
  message: string;
  noop?: boolean;
  operation?: RowOperation;
};

export const ROW_OPERATION_TYPES: readonly RowOperationType[];
export function cloneMatrix(matrix: number[][]): number[][];
export function isFiniteNumber(value: unknown): value is number;
export function cleanNumber(value: number): number;
export function matrixKey(matrix: number[][]): string;
export function matrixEquals(a: number[][], b: number[][]): boolean;
export function normalizeRowOperation(operation: Partial<RowOperation> & Record<string, unknown>): RowOperation;
export function describeRowOperation(operation: Partial<RowOperation> & Record<string, unknown>): string;
export function formatNumber(value: number): string;
export function validateRowOperation(matrix: number[][], operation: Partial<RowOperation> & Record<string, unknown>): RowOperationValidation;
export function applyRowOperation(matrix: number[][], operation: Partial<RowOperation> & Record<string, unknown>): number[][];
export function rowEchelon(matrix: number[][]): number[][];
export function reducedRowEchelon(matrix: number[][]): number[][];
export function targetRref(matrix: number[][]): number[][];
export function pivotColumns(matrix: number[][]): number[];
export function rank(matrix: number[][]): number;
export function isRowEchelon(matrix: number[][]): boolean;
export function isReducedRowEchelon(matrix: number[][]): boolean;
