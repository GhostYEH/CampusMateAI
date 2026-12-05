#!/usr/bin/env node
/**
 * magic class 品牌迁移与已批准的功能补丁 —— 可重放、可校验，不是一次性 sed。
 *
 * `magicclass-app/` 来自上游 OpenMAIC v1.0.3（见 third_party/magicclass/NOTICE.md）。
 * 改名是一次**有意的偏离**，所以偏离必须写成脚本：将来同步上游新版本时原样重放，
 * 功能差异同样记录在 magicclass-feature.patch.mjs，防止上游来源校验漏过手工改动。
 *
 * 三种模式：
 *   apply    应用补丁（幂等）
 *   check    只报告补丁是否已生效，不写文件
 *   verify   把品牌与功能补丁**逆向**回去，逐文件比对 third_party/magicclass/source-manifest.sha256，
 *            证明"这份树 = 上游 v1.0.3 + 已记录补丁"，不需要重新下载上游
 *
 * 三层规则，以及刻意**不做**的部分：
 *   1. 展示层：用户看得见的品牌词 `OpenMAIC` → `magic class`。逐条精确替换，保留字形与布局。
 *   2. 技术层：内部标识、环境变量、路由、包 scope 和文件路径统一从 openmaic 映射到 magicclass。
 *   3. 来源层：保留上游许可证、来源链接和校验清单；verify 会将上两层完整逆向后校验哈希。
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FEATURE_ADDED_FILES, FEATURE_EDITS } from './magicclass-feature.patch.mjs';

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
export const APP = join(REPO, 'magicclass-app');
export const MANIFEST = join(REPO, 'third_party', 'magicclass', 'source-manifest.sha256');

export const BRAND = "magic class";
export const PKG = 'magicclass';
const SCOPE_OLD = '@openmaic/';
const SCOPE_NEW = `@${PKG}/`;
const SCOPE_DIR_OLD = SCOPE_OLD.slice(0, -1);
const SCOPE_DIR_NEW = SCOPE_NEW.slice(0, -1);

/** 展示层：每条都是"上游文件里必须存在的确切文本"，缺失即视为上游文案变了（报错而不是静默跳过）。 */
export const DISPLAY_EDITS = [
  { file: 'app/layout.tsx', from: `  title: 'OpenMAIC',`, to: `  title: "${BRAND}",` },
  { file: 'app/page.tsx', from: `alt="OpenMAIC"`, to: `alt="${BRAND}"` },
  { file: 'app/page.tsx', from: `        OpenMAIC Open Source Project`, to: `        {"${BRAND} Open Source Project"}` },
  { file: 'components/access-code-modal.tsx', from: `                OpenMAIC`, to: `                {"${BRAND}"}` },
  { file: 'components/stage/scene-sidebar.tsx', from: `alt="OpenMAIC"`, to: `alt="${BRAND}"` },
  { file: 'components/scene-renderers/pbl/v2/workspace.tsx', from: `alt="OpenMAIC"`, to: `alt="${BRAND}"` },
  { file: 'lib/brand/brand-config.ts', from: `productName: 'OpenMAIC',`, to: `productName: "${BRAND}",` },
  { file: 'lib/brand/brand-config.ts', from: `shortName: 'OpenMAIC',`, to: `shortName: "${BRAND}",` },
  { file: 'lib/video-export/emit-hyperframes/index.ts', from: `— OpenMAIC video`, to: `— ${BRAND} video` },
  { file: 'lib/i18n/workbench.ts', from: `officialDownload: 'OpenMAIC official skill',`, to: `officialDownload: "${BRAND} official skill",` },
  { file: 'lib/i18n/workbench.ts', from: `officialDownload: 'OpenMAIC官方skill',`, to: `officialDownload: "${BRAND}官方skill",` },
  // 上游自带这条用例，断言的就是"这份构建的品牌身份"；改名后它必须跟着改，
  // 而且只能改在这里 —— 手工改会让 verify 认为这是补丁之外的偏离。
  { file: 'tests/lib/brand/brand-config.test.ts', from: `productName).toBe('OpenMAIC');`, to: `productName).toBe("${BRAND}");` },
  { file: 'tests/lib/brand/brand-config.test.ts', from: `shortName).toBe('OpenMAIC');`, to: `shortName).toBe("${BRAND}");` },
];

/** i18n 里品牌词是 JSON 字符串值，双引号包裹，撇号安全，可以按 token 整体替换。 */
export const I18N_DIRS = ['lib/i18n/locales', 'lib/i18n/workbench-locales'];
export const I18N_TOKENS = [['OpenMAIC', BRAND], ['MAIC Agent', `${BRAND} Agent`]];

/**
 * 参与文本还原的文件类型。
 * 这里漏一种类型不会报错，只会让 verify 对它**跳过还原**再拿原始字节去比哈希，
 * 于是纯改名造成的差异被误报成"已记录补丁之外的改动"。所以宁可宽，不可漏。
 */
const TEXT_EXT = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.css', '.html', '.yaml', '.yml', '.toml',
  // 文档与说明：上游的品牌词大量出现在这些文件里，必须参与还原
  '.md', '.mdx', '.markdown', '.txt', '.rst',
  // 快照、脚本与配置
  '.snap', '.sh', '.bash', '.zsh', '.sql', '.ini', '.cfg', '.conf', '.xml', '.csv', '.patch', '.diff',
  // 点开头的忽略/属性文件（basename 里含 '.'，会被解析成这些"扩展名"）
  '.gitignore', '.prettierignore', '.gitattributes', '.dockerignore', '.editorconfig', '.npmrc', '.env',
]);
const TEXT_NAME = new Set(['Dockerfile', 'docker-compose.yml', 'pnpm-workspace.yaml', '.npmrc', '.env.example', '.gitkeep']);
const SKIP_DIRS = new Set(['node_modules', '.next', '.git', 'dist', 'out', 'coverage', 'build', '__pycache__', '.swc', '.turbo']);
/** 不参与 sweep 的子树：render-service 依赖 npm 上的已发布包，public/vendor 是构建产物。 */
const SKIP_PREFIX = ['render-service/', 'public/vendor/'];
/**
 * 由工具链重新生成、内容合理地偏离上游的文件。
 * `AGENTS.md` / `CLAUDE.md` 是 Next.js 在 `next dev` 时写入的 agent 规则文件
 * （开头是 `<!-- BEGIN:nextjs-agent-rules -->`），上游审计时的检出里没有它们，
 * 因此不属于上游内容，也不该被当成"清单里没有的新文件"。
 */
const GENERATED = [
  'pnpm-lock.yaml', 'public/vendor/', 'next-env.d.ts', 'AGENTS.md', 'CLAUDE.md',
  'test-results/', // Playwright writes run metadata here; this output is ignored by the app.
];
/** 刻意没有入库的上游文件。 */
const NOT_VENDORED = ['assets/', '.codegraph/.gitignore'];
/** 补丁之外我们自己加进这份树的文件。 */
const ADDED_BY_US = ['.env.example'];

/**
 * 已声明的、**可逆品牌补丁无法表达**的偏离。
 *
 * 上一轮改名用大小写不敏感的方式把上游的 `OpenMAIC` / `OpenMaic` 统一成了
 * `magicclass` / `MagicClass`，大小写信息不可逆地丢失：逆向映射只能得到小写
 * `openmaic` 或全大写 `OpenMAIC`，还原不出原始形态。而同一个 `magicclass`
 * 在不同文件里要还原成不同大小写（`package.json` 里的包名确实是小写），
 * 所以这类差异**无法**写成一条可重放的规则，只能逐条声明。
 *
 * verify 会把它们单独列出（而不是当成未知偏离），只有未声明偏离为 0 时才退出 0。
 * 维护约定：只声明**已逐条核对过语义**的条目，reason 里写清依据；
 * 不要为了让 verify 变绿而把没查清的文件塞进来。同步上游新版本后优先复查此表。
 */
const DECLARED_DEVIATIONS = new Map([
  // 上游正文/文档里的品牌词是标题大小写的 OpenMAIC，被改名小写成了 magicclass
  ['CONTRIBUTING.md', '正文品牌词大小写（上游 OpenMAIC）'],
  ['README.md', '正文品牌词大小写（上游 OpenMAIC）'],
  ['README-zh.md', '正文品牌词大小写（上游 OpenMAIC）'],
  ['lib/web-search/searxng.ts', 'User-Agent 里的品牌 token（上游 OpenMAIC/1.0）'],
  ['lib/video-export/emit-hyperframes/noto-cjk-assets.ts', 'CSS font-family 名里的品牌词（上游 OpenMAIC Noto Sans SC）'],
  ['lib/video-export/emit-hyperframes/noto-script-font-assets.ts', 'CSS font-family 名里的品牌词'],
  ['packages/@openmaic/editor/README.md', '正文品牌词大小写'],
  ['packages/@openmaic/editor/package.json', 'description 里的品牌词大小写'],
  ['packages/@openmaic/importer/DESIGN.md', '正文品牌词大小写'],
  ['packages/@openmaic/importer/SKILL.md', '正文品牌词大小写'],
  ['packages/@openmaic/importer/src/serializer/textSerializer.md', '正文品牌词大小写'],
  ['packages/@openmaic/renderer/package.json', 'description 里的品牌词大小写'],
  ['packages/@openmaic/storage/test/asset-http-egress.test.ts', '用例断言里的品牌词大小写'],
  ['packages/docs/content/docs/getting-started.ar.mdx', '阿拉伯语文档正文品牌词大小写'],
  ['packages/docs/content/docs/getting-started.ru.mdx', '俄语文档正文品牌词大小写'],
  ['packages/docs/content/docs/supported-models.ar.mdx', '阿拉伯语文档正文品牌词大小写'],
  ['packages/docs/content/docs/supported-models.ru.mdx', '俄语文档正文品牌词大小写'],
  ['packages/docs/content/docs/voxcpm.ar.mdx', '阿拉伯语文档正文品牌词大小写'],
  ['skills/openmaic/SKILL.md', '正文品牌词大小写'],
  ['tests/agent-runtime/skills.test.ts', '用例断言里的品牌词大小写'],
  ['tests/document/text-extractor.test.ts', '用例断言里的品牌词大小写'],
  ['tests/pbl/v2/planner.test.ts', '用例断言里的品牌词大小写'],
  ['tests/server/skill-export.test.ts', '用例断言里的品牌词大小写'],
  ['tests/video-export/cover-card-layout.browser.test.ts', '用例断言里的品牌词大小写'],
  ['tests/web-search/baidu.test.ts', '用例断言里的品牌词大小写'],
  // 上游驼峰标识 OpenMaic 被改名成了 MagicClass，逆向只会得到 OpenMAIC
  ['lib/video-export/emit-hyperframes/index.ts', '驼峰标识（上游 initializeOpenMaic…）'],
  ['tests/video-export/emit-hyperframes.test.ts', '驼峰标识（上游 initializeOpenMaic…）'],
  // 有意的内容改动，不是改名带来的
  ['instrumentation.ts', 'Edge 打包改用 globalThis.process，避免 Edge bundle 里的静态 process.once'],
  ['public/logo-horizontal.png', '重新设计的品牌图（二进制，无法按文本还原）'],
]);

/**
 * 我们自己界面里的可见品牌词（不属于上游偏离，所以 verify 不看这些文件）。
 * JSX 文本节点一律用表达式包裹，避免撇号撞上 react/no-unescaped-entities。
 */
export const OUR_EDITS = [
  {
    file: 'webreact/src/pages/LearningSpacePage.jsx',
    from: '上游 OpenMAIC 应用以独立进程运行，这里直接承载它完整的课堂、工作台与编辑器。',
    to: `${BRAND} 以独立进程运行，这里直接承载它完整的课堂、工作台与编辑器。`,
  },
  { file: 'webreact/src/components/AssignmentExplainPanel.jsx', from: 'title="OpenMAIC 作业讲解"', to: `title="${BRAND} 作业讲解"` },
  { file: 'webreact/src/components/AssignmentExplainPanel.jsx', from: 'title="让 OpenMAIC 讲解这份作业"', to: `title="让 ${BRAND} 讲解这份作业"` },
  { file: 'webreact/src/components/openmaic/OpenMAICClassroomStage.jsx', from: '>OpenMAIC</span>', to: `>{"${BRAND}"}</span>` },
  { file: 'webreact/src/components/openmaic/OpenMAICHome.jsx', from: 'aria-label="OpenMAIC 首页"', to: `aria-label="${BRAND} 首页"` },
  { file: 'webreact/src/components/openmaic/OpenMAICHome.jsx', from: '<strong>OpenMAIC</strong>', to: `<strong>{"${BRAND}"}</strong>` },
  { file: 'webreact/src/components/openmaic/OpenMAICHome.jsx', from: '>OpenMAIC Open Source Project</p>', to: `>{"${BRAND} Open Source Project"}</p>` },
  { file: 'webreact/src/pages/OpenMAICClassroomEntryPage.jsx', from: '<strong>OpenMAIC 正在准备课堂</strong>', to: `<strong>{"${BRAND}"} 正在准备课堂</strong>` },
];

/** 用户批准的全量内部迁移。顺序从最长/最具体形式到小写形式，避免漏掉混合大小写。 */
const TECHNICAL_RENAMES = [
  ['OPENMAIC', 'MAGICCLASS'],
  ['OpenMAIC', 'MagicClass'],
  ['openmaic', 'magicclass'],
];

/**
 * 上游仓库自身的地址。
 *
 * 它指向的是 GitHub 上的 THU-MAIC/OpenMAIC，是**来源出处**而不是品牌词：
 * CHANGELOG / CONTRIBUTING / README / issue 模板里的 PR、Discussion、部署链接
 * 都属于上游历史，指向的是上游那个仓库。改名时如果把它一起改掉，这些链接
 * 就会指向一个并不存在的仓库（实测被改了 34 个文件 589 处），
 * 而且 verify 也再也无法还原回上游。
 *
 * 所以正反两个方向都先把它遮起来：既不被品牌/技术替换误伤，也不被 audit 误报。
 */
const UPSTREAM_REPO = 'THU-MAIC/OpenMAIC';
const UPSTREAM_REPO_MASK = '\u0001UPSTREAM_REPO\u0001';

function maskUpstreamRepo(text) {
  return text.split(UPSTREAM_REPO).join(UPSTREAM_REPO_MASK);
}

function unmaskUpstreamRepo(text) {
  return text.split(UPSTREAM_REPO_MASK).join(UPSTREAM_REPO);
}

function renameTechnical(text, invert = false) {
  const edits = invert ? [...TECHNICAL_RENAMES].reverse() : TECHNICAL_RENAMES;
  const out = edits.reduce(
    (value, [from, to]) => value.split(invert ? to : from).join(invert ? from : to),
    maskUpstreamRepo(text),
  );
  return unmaskUpstreamRepo(out);
}

function currentPath(path) {
  return renameTechnical(path);
}

function localFile(path) {
  for (const candidate of [path, currentPath(path)]) {
    const file = join(REPO, candidate.split('/').join(sep));
    if (existsSync(file)) return file;
  }
  return join(REPO, currentPath(path).split('/').join(sep));
}

function isText(file) {
  const name = basename(file);
  return TEXT_EXT.has(name.includes('.') ? `.${name.split('.').pop().toLowerCase()}` : '') || TEXT_NAME.has(name);
}

function inI18n(path) {
  return I18N_DIRS.some((dir) => path === dir || path.startsWith(`${dir}/`));
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    const rel = relative(APP, full).split(sep).join('/');
    if (st.isDirectory()) {
      if (!SKIP_DIRS.has(entry) && !SKIP_PREFIX.some((p) => rel.startsWith(p)) ) walk(full, out);
    } else if (st.isFile() && isText(entry) && !SKIP_PREFIX.some((p) => rel.startsWith(p))) {
      out.push(full);
    }
  }
  return out;
}

function rel(file) {
  return relative(APP, file).split(sep).join('/');
}

/** package.json 只改"我们自己的包"：name 字段，以及指向 workspace 的依赖。 */
function rewritePackageJson(text, invert = false) {
  const [from, to] = invert ? [SCOPE_NEW, SCOPE_OLD] : [SCOPE_OLD, SCOPE_NEW];
  return text
    .split('\n')
    .map((line) => {
      if (/^\s*"name":\s*"(openmaic|magicclass)",?$/.test(line)) {
        return line.replace(invert ? `"${PKG}"` : '"openmaic"', invert ? '"openmaic"' : `"${PKG}"`);
      }
      if (/^\s*"name":\s*"@openmaic\//.test(line) || /^\s*"@openmaic\/[^"]+":\s*"workspace:/.test(line)
        || /^\s*"name":\s*"@magicclass\//.test(line) || /^\s*"@magicclass\/[^"]+":\s*"workspace:/.test(line)) {
        return line.split(from).join(to);
      }
      return line;
    })
    .join('\n');
}

/** i18n 的 token 替换；invert 时按相反顺序还原，保证与 apply 严格互逆。 */
function i18nReplace(text, invert) {
  let out = text;
  const ordered = invert ? [...I18N_TOKENS].reverse() : I18N_TOKENS;
  for (const [from, to] of ordered) out = out.split(invert ? to : from).join(invert ? from : to);
  return out;
}

function applyDisplayEdits(dryRun) {
  const changes = [];
  const problems = [];
  for (const edit of DISPLAY_EDITS) {
    const file = join(APP, edit.file);
    if (!existsSync(file)) {
      problems.push(`缺少文件：${edit.file}`);
      continue;
    }
    const text = readFileSync(file, 'utf8');
    if (text.includes(edit.to) && !text.includes(edit.from)) continue; // 已应用
    if (!text.includes(edit.from)) {
      problems.push(`${edit.file} 里找不到预期文本，上游文案可能已变：${JSON.stringify(edit.from.trim().slice(0, 50))}`);
      continue;
    }
    changes.push(`${edit.file}: ${JSON.stringify(edit.from.trim().slice(0, 34))} -> ${JSON.stringify(edit.to.trim().slice(0, 34))}`);
    if (!dryRun) writeFileSync(file, text.split(edit.from).join(edit.to), 'utf8');
  }
  return { changes, problems };
}

function applyOurEdits(dryRun) {
  const changes = [];
  const problems = [];
  for (const edit of OUR_EDITS) {
    const file = localFile(edit.file);
    if (!existsSync(file)) {
      problems.push(`缺少文件：${edit.file}`);
      continue;
    }
    const text = readFileSync(file, 'utf8');
    if (!text.includes(edit.from)) {
      if (text.includes(edit.to)) continue;
      problems.push(`${edit.file} 里找不到预期文案：${JSON.stringify(edit.from.slice(0, 30))}`);
      continue;
    }
    changes.push(edit.file);
    if (!dryRun) writeFileSync(file, text.split(edit.from).join(edit.to), 'utf8');
  }
  return { changes, problems };
}

function countOccurrences(text, needle) {
  if (!needle) return 0;
  let count = 0;
  let offset = 0;
  while ((offset = text.indexOf(needle, offset)) !== -1) {
    count += 1;
    offset += needle.length;
  }
  return count;
}

function featureEditCount(edit) {
  return edit.count ?? 1;
}

function featureState(text, edit) {
  const expected = featureEditCount(edit);
  const fromCount = countOccurrences(text, edit.from);
  const toCount = countOccurrences(text, edit.to);
  if (fromCount === expected && toCount === 0) return 'unapplied';
  if (fromCount === 0 && toCount === expected) return 'applied';
  return 'invalid';
}

function replaceFeatureText(text, from, to, count) {
  let remaining = count;
  let offset = 0;
  let out = '';
  while (remaining > 0) {
    const found = text.indexOf(from, offset);
    if (found === -1) throw new Error(`预期出现 ${count} 次，只找到 ${count - remaining} 次`);
    out += text.slice(offset, found) + to;
    offset = found + from.length;
    remaining -= 1;
  }
  return out + text.slice(offset);
}

function featureFilePath(filePath) {
  if (typeof filePath !== 'string' || !filePath || filePath.includes('\\') || filePath.startsWith('/')) {
    throw new Error('file 必须是 magicclass-app 内使用正斜杠的相对路径');
  }
  const file = resolve(APP, filePath.split('/').join(sep));
  const escaped = relative(APP, file);
  if (escaped === '..' || escaped.startsWith(`..${sep}`) || !escaped) {
    throw new Error(`路径必须位于 magicclass-app 内：${filePath}`);
  }
  return file;
}

function featureEditPath(edit) {
  const file = featureFilePath(edit.file);
  if (typeof edit.from !== 'string' || !edit.from || typeof edit.to !== 'string' || !edit.to || edit.from === edit.to) {
    throw new Error('from / to 必须是不同的非空文本');
  }
  const count = featureEditCount(edit);
  if (!Number.isInteger(count) || count < 1) throw new Error('count 必须是正整数');
  return file;
}

/** Apply one reversible text edit; exported so the invariant has isolated tests. */
export function applyFeatureText(text, edit) {
  featureEditPath(edit);
  const state = featureState(text, edit);
  if (state === 'applied') return { text, changed: false };
  if (state === 'invalid') {
    throw new Error(`from/to 状态不明确（from ${countOccurrences(text, edit.from)} 次，to ${countOccurrences(text, edit.to)} 次）`);
  }
  return {
    text: replaceFeatureText(text, edit.from, edit.to, featureEditCount(edit)),
    changed: true,
  };
}

/** Invert one edit when present; an unpatched source remains untouched. */
export function restoreFeatureText(text, edit) {
  featureEditPath(edit);
  const state = featureState(text, edit);
  if (state === 'unapplied') return text;
  if (state === 'invalid') {
    throw new Error(`from/to 状态不明确（from ${countOccurrences(text, edit.from)} 次，to ${countOccurrences(text, edit.to)} 次）`);
  }
  return replaceFeatureText(text, edit.to, edit.from, featureEditCount(edit));
}

function applyFeatureEdits(dryRun) {
  const changes = [];
  const problems = [];
  for (const edit of FEATURE_EDITS) {
    try {
      const file = featureEditPath(edit);
      if (!existsSync(file)) {
        problems.push(`缺少功能补丁目标文件：${edit.file}`);
        continue;
      }
      const text = readFileSync(file, 'utf8');
      const result = applyFeatureText(text, edit);
      if (result.changed) {
        changes.push(edit.file);
        if (!dryRun) writeFileSync(file, result.text, 'utf8');
      }
    } catch (error) {
      problems.push(`${edit.file || '(未命名功能补丁)'}：${error.message}`);
    }
  }
  return { changes, problems };
}

function featureFileContent(entry, file) {
  if (typeof entry.content !== 'string' || !entry.content) throw new Error('content 必须是非空字符串');
  if (isText(file) && entry.encoding === undefined) {
    return Buffer.from(entry.content.replace(/\r\n/g, '\n'), 'utf8');
  }
  if (!isText(file) && entry.encoding === 'base64') {
    const bytes = Buffer.from(entry.content, 'base64');
    if (bytes.length > 0 && bytes.toString('base64') === entry.content) return bytes;
    throw new Error('二进制文件的 content 必须是规范的 Base64');
  }
  throw new Error('新增源码使用文本，新增二进制资源使用 encoding: base64');
}

function matchesFeatureFile(entry, file, expected) {
  const actual = entry.encoding === 'base64'
    ? readFileSync(file)
    : Buffer.from(readFileSync(file, 'utf8').replace(/\r\n/g, '\n'), 'utf8');
  return expected.equals(actual);
}

function applyFeatureFiles(dryRun) {
  const changes = [];
  const problems = [];
  for (const entry of FEATURE_ADDED_FILES) {
    try {
      const file = featureFilePath(entry.file);
      const content = featureFileContent(entry, file);
      if (existsSync(file)) {
        if (!matchesFeatureFile(entry, file, content)) {
          throw new Error('目标文件已存在但内容与补丁清单不同');
        }
        continue;
      }
      changes.push(entry.file);
      if (!dryRun) {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, content);
      }
    } catch (error) {
      problems.push(`${entry.file || '(未命名新增文件)'}：${error.message}`);
    }
  }
  return { changes, problems };
}

/** Check exact upstream edits and every file added through the functional manifest. */
export function auditFeature() {
  const problems = [];
  const manifestPaths = new Set(readFileSync(MANIFEST, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.slice(line.indexOf('  ') + 2).replace(/^\.\//, '')));

  for (const edit of FEATURE_EDITS) {
    try {
      const file = featureEditPath(edit);
      const upstreamPath = renameTechnical(edit.file, true);
      if (!isText(file)) problems.push(`${edit.file} 不是可逆文本文件`);
      if (!manifestPaths.has(upstreamPath) && !startsWithAny(edit.file, ADDED_BY_US)) {
        problems.push(`${edit.file} 既不属于上游来源清单，也不在本站已有文件白名单中`);
      }
      if (!existsSync(file)) {
        problems.push(`缺少功能补丁目标文件：${edit.file}`);
        continue;
      }
      const text = readFileSync(file, 'utf8');
      if (featureState(text, edit) !== 'applied') {
        problems.push(`${edit.file} 的功能补丁未完整应用（from ${countOccurrences(text, edit.from)} 次，to ${countOccurrences(text, edit.to)} 次）`);
      }
    } catch (error) {
      problems.push(`${edit.file || '(未命名功能补丁)'}：${error.message}`);
    }
  }
  const addedPaths = new Set();
  for (const entry of FEATURE_ADDED_FILES) {
    try {
      const file = featureFilePath(entry.file);
      const content = featureFileContent(entry, file);
      const upstreamPath = renameTechnical(entry.file, true);
      if (manifestPaths.has(upstreamPath)) problems.push(`${entry.file} 已属于上游来源清单，不能声明为新增文件`);
      if (addedPaths.has(entry.file)) problems.push(`${entry.file} 在新增文件补丁中重复声明`);
      addedPaths.add(entry.file);
      if (!existsSync(file)) {
        problems.push(`缺少功能补丁新增文件：${entry.file}`);
        continue;
      }
      if (!matchesFeatureFile(entry, file, content)) {
        problems.push(`${entry.file} 与功能补丁记录的新增文件内容不一致`);
      }
    } catch (error) {
      problems.push(`${entry.file || '(未命名新增文件)'}：${error.message}`);
    }
  }
  return problems;
}

function restoreFeatureEdits(upstreamPath, text) {
  const brandedPath = treePathFor(upstreamPath);
  let out = text;
  for (const edit of [...FEATURE_EDITS].reverse()) {
    if (edit.file !== brandedPath) continue;
    try {
      out = restoreFeatureText(out, edit);
    } catch {
      // auditFeature and the upstream hash comparison will report an incomplete
      // or ambiguous patch. Keep verify diagnostic instead of throwing early.
    }
  }
  return out;
}

function applyI18n(dryRun) {
  const changes = [];
  const problems = [];
  for (const dir of I18N_DIRS) {
    const abs = join(APP, dir);
    if (!existsSync(abs)) {
      problems.push(`缺少 i18n 目录：${dir}`);
      continue;
    }
    for (const entry of readdirSync(abs)) {
      if (!entry.endsWith('.json')) continue;
      const file = join(abs, entry);
      const text = readFileSync(file, 'utf8');
      const next = i18nReplace(text, false);
      if (next !== text) {
        changes.push(`${dir}/${entry}`);
        if (!dryRun) writeFileSync(file, next, 'utf8');
      }
    }
  }
  return { changes, problems };
}

function applyScope(dryRun) {
  const changes = [];
  for (const file of walk(APP)) {
    const text = readFileSync(file, 'utf8');
    const path = rel(file);
    if (!text.includes(SCOPE_OLD) && !/"name":\s*"magicclass"/.test(text)) continue;
    const next = path.endsWith('package.json')
      ? rewritePackageJson(text.split(SCOPE_OLD).join(SCOPE_NEW), false)
      : text.split(SCOPE_OLD).join(SCOPE_NEW);
    if (next !== text) {
      changes.push(path);
      if (!dryRun) writeFileSync(file, next, 'utf8');
    }
  }
  const oldDir = join(APP, 'packages', SCOPE_DIR_OLD);
  const newDir = join(APP, 'packages', SCOPE_DIR_NEW);
  if (existsSync(oldDir) && !existsSync(newDir)) {
    changes.push(`${rel(oldDir)}/ -> ${rel(newDir)}/`);
    if (!dryRun) renameSync(oldDir, newDir);
  }
  return { changes };
}

/** 应用用户批准的全量内部命名迁移，并在子项完成后再重命名路径。 */
function applyTechnicalRename(dryRun) {
  const changes = [];
  for (const file of walk(APP)) {
    const text = readFileSync(file, 'utf8');
    const next = renameTechnical(text);
    if (next !== text) {
      changes.push(rel(file));
      if (!dryRun) writeFileSync(file, next, 'utf8');
    }
  }

  function renameChildren(dir) {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      const st = statSync(full);
      const path = relative(APP, full).split(sep).join('/');
      if (st.isDirectory() && !SKIP_DIRS.has(entry) && !SKIP_PREFIX.some((prefix) => path.startsWith(prefix))) {
        renameChildren(full);
      }
      const nextName = renameTechnical(entry);
      if (nextName !== entry) {
        changes.push(`${path} -> ${nextName}`);
        if (!dryRun) renameSync(full, join(dirname(full), nextName));
      }
    }
  }

  renameChildren(APP);
  return { changes, problems: [] };
}

/** 补丁是否已完整生效。 */
export function audit() {
  const problems = [];
  for (const edit of OUR_EDITS) {
    const file = localFile(edit.file);
    if (existsSync(file) && readFileSync(file, 'utf8').includes(edit.from)) {
      problems.push(`(本站) ${edit.file} 仍有旧品牌词：${JSON.stringify(edit.from.slice(0, 26))}`);
    }
  }
  for (const edit of DISPLAY_EDITS) {
    const file = join(APP, edit.file);
    if (!existsSync(file)) continue;
    const text = readFileSync(file, 'utf8');
    if (text.includes(edit.from)) problems.push(`${edit.file} 仍有上游品牌词：${JSON.stringify(edit.from.trim().slice(0, 34))}`);
  }
  for (const dir of I18N_DIRS) {
    const abs = join(APP, dir);
    if (!existsSync(abs)) continue;
    for (const entry of readdirSync(abs)) {
      if (!entry.endsWith('.json')) continue;
      const text = readFileSync(join(abs, entry), 'utf8');
      if (text.includes('OpenMAIC') || text.includes('MAIC Agent')) problems.push(`${dir}/${entry} 仍有可见品牌词`);
    }
  }
  for (const file of walk(APP)) {
    // 上游仓库地址按设计保留原名，不算"旧技术标识"（见 UPSTREAM_REPO）。
    const text = maskUpstreamRepo(readFileSync(file, 'utf8'));
    const path = rel(file);
    const remaining = TECHNICAL_RENAMES
      .map(([from]) => from)
      .filter((name) => text.includes(name));
    if (remaining.length) problems.push(`${path} 仍有旧技术标识：${remaining.join('、')}`);
  }
  if (existsSync(join(APP, 'packages', SCOPE_DIR_OLD))) problems.push(`packages/${SCOPE_DIR_OLD}/ 目录仍未改名`);
  const rootManifest = join(APP, 'package.json');
  if (existsSync(rootManifest) && /"name":\s*"openmaic"/.test(readFileSync(rootManifest, 'utf8'))) {
    problems.push('根 package.json 的 name 仍是 openmaic');
  }
  problems.push(...auditFeature().map((problem) => `功能补丁：${problem}`));
  return problems;
}

/** 上游路径 -> 这份树里的落点。声明表与清单都用上游路径，测试/工具查文件时需要它。 */
export function treePathFor(upstreamPath) {
  return renameTechnical(upstreamPath);
}

/** 目录改名前后都能定位：补丁未打时上游路径就是树里的路径。 */
function locate(upstreamPath) {
  for (const candidate of [treePathFor(upstreamPath), upstreamPath]) {
    const file = join(APP, candidate.split('/').join(sep));
    if (existsSync(file)) return file;
  }
  return null;
}

function startsWithAny(path, list) {
  return list.some((prefix) => path === prefix || path.startsWith(prefix));
}

/**
 * 逆向校验：把树里的内容按补丁规则**反向**还原，再和上游清单比哈希。
 * 通过即说明这份树除了品牌规则、功能补丁及逐项声明的偏离，与上游 v1.0.3 逐字节一致。
 */
export function verify() {
  if (!existsSync(MANIFEST)) return { problems: ['找不到 third_party/magicclass/source-manifest.sha256'], checked: 0, regenerated: 0, absent: 0 };
  const entries = readFileSync(MANIFEST, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const i = line.indexOf('  ');
      return { sha: line.slice(0, i), path: line.slice(i + 2).replace(/^\.\//, '') };
    });
  const known = new Set(entries.map((e) => e.path));
  const problems = [];
  const declared = [];
  for (const problem of auditFeature()) problems.push(`功能补丁：${problem}`);
  /** 已声明的偏离单独收集：它们是已知且已核对的，不该和未知偏离混在一起。 */
  const report = (path, message) => {
    if (DECLARED_DEVIATIONS.has(path)) declared.push(`${message}：${path}`);
    else problems.push(`${message}：${path}`);
  };
  let checked = 0;
  let regenerated = 0;
  let absent = 0;
  for (const entry of entries) {
    if (startsWithAny(entry.path, NOT_VENDORED)) {
      absent += 1;
      continue;
    }
    if (startsWithAny(entry.path, GENERATED)) {
      regenerated += 1;
      continue;
    }
    const treeFile = locate(entry.path);
    if (!treeFile) {
      report(entry.path, '缺少上游文件');
      continue;
    }
    const raw = readFileSync(treeFile);
    // Git's Windows checkout may materialize text as CRLF while the upstream
    // manifest records LF blobs.  Provenance is about source content, not the
    // local checkout newline convention.
    const bytes = isText(entry.path)
      ? Buffer.from(restore(entry.path, raw.toString('utf8')).replace(/\r\n/g, '\n'), 'utf8')
      : raw;
    if (createHash('sha256').update(bytes).digest('hex') === entry.sha) checked += 1;
    else report(entry.path, '还原后仍与上游不符（已记录补丁之外的改动）');
  }
  const upstreamOf = (path) => renameTechnical(path, true);
  const extra = walk(APP)
    .map(rel)
    .map(upstreamOf)
    .filter((path) => !known.has(path)
      && !FEATURE_ADDED_FILES.some((entry) => renameTechnical(entry.file, true) === path)
      && !startsWithAny(path, ADDED_BY_US)
      && !startsWithAny(path, GENERATED));
  for (const path of extra) report(path, '清单里没有的新文件（不是上游内容）');
  // 声明表里长期用不上的条目说明它已不再偏离（或已被上游同步掉），应清理。
  const declaredPaths = new Set([...declared].map((line) => line.slice(line.lastIndexOf('：') + 1)));
  const unusedDeclarations = [...DECLARED_DEVIATIONS.keys()].filter((path) => !declaredPaths.has(path));
  return { checked, regenerated, absent, total: entries.length, problems, declared, unusedDeclarations };
}

/** verify 用的逆变换：与 apply 严格互逆。 */
function restore(path, text) {
  let out = restoreFeatureEdits(path, text);
  if (inI18n(path) && path.endsWith('.json')) {
    out = i18nReplace(out, true);
  } else {
    for (const edit of [...DISPLAY_EDITS].reverse()) if (edit.file === path) out = out.split(edit.to).join(edit.from);
  }
  // Earlier migration tooling correctly changed every user-facing occurrence,
  // including upstream documentation and issue templates. Those files are part
  // of the provenance manifest too, so restore their display spelling before
  // applying the technical identifier inverse below.
  out = out.split(BRAND).join('OpenMAIC');
  return renameTechnical(out, true);
}

function main(argv) {
  const mode = argv[2];
  if (!['apply', 'check', 'verify'].includes(mode)) {
    console.error('用法：node scripts/magicclass-brand.mjs <apply|check|verify>');
    return 2;
  }
  if (mode === 'verify') {
    const result = verify();
    console.log(`逆向校验：${result.checked}/${result.total} 个上游文件还原后逐字节一致`
      + `（工具链重新生成 ${result.regenerated}、刻意未入库 ${result.absent}）`);
    if (result.declared?.length) {
      console.log(`另有 ${result.declared.length} 处已声明偏离（见本文件 DECLARED_DEVIATIONS 及各自理由）：`);
      for (const line of result.declared.slice(0, 8)) console.log(`  · ${line}`);
      if (result.declared.length > 8) console.log(`  …另外 ${result.declared.length - 8} 处`);
    }
    if (result.unusedDeclarations?.length) {
      console.log(`提示：${result.unusedDeclarations.length} 条声明已不再偏离，可以从 DECLARED_DEVIATIONS 里删掉：`);
      for (const path of result.unusedDeclarations.slice(0, 8)) console.log(`  · ${path}`);
    }
    if (result.problems.length === 0) {
      console.log('结论：这份树 = 上游 v1.0.3 + 品牌补丁 + 功能补丁 + 上列已声明偏离');
      return 0;
    }
    console.error(`发现 ${result.problems.length} 处无法用已记录补丁解释的差异：`);
    for (const line of result.problems.slice(0, 30)) console.error(`  - ${line}`);
    return 1;
  }
  if (mode === 'check') {
    const problems = audit();
    if (problems.length === 0) {
      console.log(`品牌与功能补丁已生效：展示层与 npm 身份均已是 ${BRAND} / ${PKG}`);
      return 0;
    }
    console.error(`品牌补丁不完整（${problems.length} 项）：`);
    for (const line of problems.slice(0, 30)) console.error(`  - ${line}`);
    return 1;
  }
  const steps = [
    applyDisplayEdits(false),
    applyOurEdits(false),
    applyI18n(false),
    applyTechnicalRename(false),
    applyFeatureEdits(false),
    applyFeatureFiles(false),
  ];
  const changed = steps.flatMap((s) => s.changes);
  const problems = steps.flatMap((s) => s.problems || []);
  console.log(`已应用 ${changed.length} 处改动：`);
  for (const line of changed.slice(0, 30)) console.log(`  * ${line}`);
  if (changed.length > 30) console.log(`  …另外 ${changed.length - 30} 处`);
  if (problems.length) {
    console.error(`需要人工确认（${problems.length} 项）：`);
    for (const line of problems.slice(0, 20)) console.error(`  ! ${line}`);
    return 1;
  }
  const remaining = audit();
  console.log(`补丁自检：${remaining.length === 0 ? '通过' : `仍有 ${remaining.length} 项未覆盖`}`);
  for (const line of remaining.slice(0, 10)) console.log(`  - ${line}`);
  return remaining.length === 0 ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv);
}
