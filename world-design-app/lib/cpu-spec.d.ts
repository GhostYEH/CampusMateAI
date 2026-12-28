export type CpuCase = {
  opcode: 'ADD' | 'SUB';
  rd: number;
  rs1: number;
  rs2: number;
  left: number;
  right: number;
};

export function normalizeCpuRounds(rounds: unknown): CpuCase[];
export function isCpuDatapathTopic(text: string): boolean;
