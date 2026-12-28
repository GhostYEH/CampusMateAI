/**
 * B+ 树分支点查规则。
 * 运行时播放器已移除，本文件只保留内容生成与校验所需的纯规则。
 */

const MIN_KEY = -9999;
const MAX_KEY = 9999;

function assertRule(condition, message) {
  if (!condition) throw new Error(message);
}

function assertKey(value, label) {
  assertRule(
    Number.isInteger(value) && value >= MIN_KEY && value <= MAX_KEY,
    `${label}必须是 -9999 至 9999 的整数`,
  );
}

function normalizeSeparators(separators, label) {
  assertRule(
    Array.isArray(separators) && separators.length >= 1 && separators.length <= 3,
    `${label}分隔键需要 1–3 个`,
  );
  return separators.map((value, index) => {
    assertKey(value, `${label}分隔键`);
    if (index > 0) {
      assertRule(value > separators[index - 1], `${label}分隔键必须严格递增`);
    }
    return value;
  });
}

function normalizeBranches(branches, separators, label) {
  assertRule(
    Array.isArray(branches) && branches.length === separators.length + 1,
    `${label}叶页数必须等于分隔键数加一`,
  );
  const labels = new Set();
  return branches.map((branch, index) => {
    assertRule(branch && typeof branch === 'object' && !Array.isArray(branch), `${label}叶页必须是对象`);
    const name = typeof branch.label === 'string' ? branch.label.trim() : '';
    assertRule(name.length >= 1 && name.length <= 32, `${label}叶页名称长度必须为 1–32`);
    assertRule(!labels.has(name), `${label}叶页名称不能重复`);
    labels.add(name);

    assertRule(
      Array.isArray(branch.values) && branch.values.length >= 1 && branch.values.length <= 5,
      `${label}每页需要 1–5 个键`,
    );
    const values = branch.values.map((value, valueIndex) => {
      assertKey(value, `${label}叶页键`);
      if (valueIndex > 0) {
        assertRule(value > branch.values[valueIndex - 1], `${label}叶页键必须严格递增`);
      }
      return value;
    });

    const lower = index === 0 ? -Infinity : separators[index - 1];
    const upper = index === separators.length ? Infinity : separators[index];
    for (const value of values) {
      assertRule(
        value >= lower && value < upper,
        `${label}叶页「${name}」的键超出所在区间`,
      );
    }
    if (index > 0) {
      assertRule(
        values[0] === separators[index - 1],
        `${label}分隔键必须是右侧叶页的最小键`,
      );
    }

    return { label: name, values };
  });
}

/** 返回目标键应进入的叶页下标；等于分隔键时返回右侧叶页。 */
export function branchIndex(key, separators) {
  assertKey(key, '目标键');
  assertRule(Array.isArray(separators) && separators.length >= 1, '分隔键不能为空');
  for (let index = 0; index < separators.length; index += 1) {
    assertKey(separators[index], '分隔键');
    if (key < separators[index]) return index;
  }
  return separators.length;
}

/** 校验并归一化 2–3 轮 B+ 树点查练习。 */
export function normalizeBranchRounds(rounds) {
  assertRule(
    Array.isArray(rounds) && rounds.length >= 2 && rounds.length <= 3,
    'B+ 树练习需要 2–3 轮',
  );

  const seenKeys = new Set();
  let hasSeparatorBoundary = false;

  const normalized = rounds.map((round, roundIndex) => {
    const label = `第 ${roundIndex + 1} 轮`;
    assertRule(round && typeof round === 'object' && !Array.isArray(round), `${label}必须是对象`);

    assertKey(round.key, `${label}目标键`);
    assertRule(!seenKeys.has(round.key), `${label}目标键与其他轮重复`);
    seenKeys.add(round.key);

    const separators = normalizeSeparators(round.separators, label);
    const branches = normalizeBranches(round.branches, separators, label);
    const correctIndex = branchIndex(round.key, separators);

    assertRule(
      branches[correctIndex].values.includes(round.key),
      `${label}目标键不在正确叶页中`,
    );
    const holders = branches
      .map((branch, index) => (branch.values.includes(round.key) ? index : -1))
      .filter((index) => index >= 0);
    assertRule(holders.length === 1, `${label}目标键只能出现在一个叶页`);

    if (separators.includes(round.key)) hasSeparatorBoundary = true;

    return { key: round.key, separators, branches };
  });

  assertRule(hasSeparatorBoundary, '至少有一轮目标键要等于分隔键');
  return normalized;
}
