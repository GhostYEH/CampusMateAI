export const CPU_STATIONS = [
  { stage: 'fetch', assetId: 'model.control-terminal', zh: '取指终端', en: 'Instruction terminal' },
  { stage: 'decode', assetId: 'model.register-bank', zh: '寄存器堆', en: 'Register bank' },
  { stage: 'execute', assetId: 'model.alu-module', zh: 'ALU 运算模块', en: 'ALU module' },
  { stage: 'writeback', assetId: 'model.control-screen', zh: '写回监测屏', en: 'Writeback monitor' },
];

export function isCpuDatapathTopic(text) {
  return /cpu|risc[-\s]?v|处理器|数据通路|算术逻辑单元|寄存器|central processing/i.test(text)
    && /\b(?:add|sub|alu)\b|加法|减法|加减|数据通路|写回|read.{0,30}register|write.?back/i.test(text);
}

function inRange(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

export function normalizeCpuRounds(rounds) {
  if (!Array.isArray(rounds) || rounds.length < 2 || rounds.length > 3) {
    throw new Error('指令台需要 2–3 轮可验证的练习');
  }
  const seenInstructions = new Set();
  return rounds.map((item, index) => {
    const { opcode, rd, rs1, rs2, left, right } = item || {};
    const registers = [rd, rs1, rs2];
    if (!['ADD', 'SUB'].includes(opcode) || !registers.every((reg) => inRange(reg, 1, 31))
      || new Set(registers).size !== 3 || !inRange(left, -99, 99) || !inRange(right, -99, 99)) {
      throw new Error(`第 ${index + 1} 轮须使用 ADD/SUB、三个不同的 x1–x31 寄存器和 -99 至 99 的输入值`);
    }
    const instruction = `${opcode}:${registers.join(',')}`;
    if (seenInstructions.has(instruction)) throw new Error('迁移轮需要换一条指令或更换寄存器组合');
    seenInstructions.add(instruction);
    return { opcode, rd, rs1, rs2, left, right };
  });
}
