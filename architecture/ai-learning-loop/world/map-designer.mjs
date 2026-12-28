import crypto from 'node:crypto';
import fs from 'node:fs';
import { chatJSON } from '../../../world-design-app/lib/llm.js';
import { compileMasterMap } from './master-map.mjs';
import { SHELL_BUNDLE_PATH } from '../flow/shell-binder.mjs';
import { describeHewang } from './hewang-course.mjs';

export const kits = JSON.parse(fs.readFileSync(new URL('map-kits.json', import.meta.url), 'utf8'));
export const worldShells = JSON.parse(fs.readFileSync(new URL('world-shells.json', import.meta.url), 'utf8'));
export const masterWorld = JSON.parse(fs.readFileSync(new URL('world-shells-master.json', import.meta.url), 'utf8'));

function expandMasterShells() {
  const master = masterWorld;
  return (master.variants || []).map((variant) => ({
    shellId: variant.shellId,
    label: variant.label,
    description: variant.description,
    roadKit: master.roadKit,
    rationale: master.rationale,
    master: true,
    familyId: master.familyId,
    sites: master.sites.map((site) => ({
      ...site,
      role: site.siteId === variant.entrySite ? 'entry'
        : site.siteId === variant.practiceSite ? 'practice'
          : site.siteId === variant.reviewSite ? 'review' : 'extra',
    })),
    links: master.links,
  }));
}

const allShells = [...worldShells.shells, ...expandMasterShells()];
const roles = ['entry', 'practice', 'review'];
const faces = new Set(['north', 'east', 'south', 'west']);

function label(value, maxLength = 45) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, maxLength) : '';
}

function shellGeometry(shell) {
  return {
    roadKit: shell.roadKit,
    sites: shell.sites.map(({ siteId, role, kit, entrance, grid }) => ({
      siteId: siteId || role, kit, entrance, grid,
    })),
    links: shell.links,
  };
}

export function worldShellGeometryHash(shell) {
  return crypto.createHash('sha256').update(JSON.stringify(shellGeometry(shell))).digest('hex');
}

export function listWorldShells() {
  return {
    version: 'world-shells/1.1',
    default: worldShells.default,
    masterFamily: masterWorld.familyId,
    shells: allShells.map((shell) => ({
      shellId: shell.shellId,
      label: shell.label,
      description: shell.description,
      roadKit: shell.roadKit,
      master: Boolean(shell.master),
      sites: shell.sites.length,
      links: shell.links.length,
      geometryHash: worldShellGeometryHash(shell),
    })).concat(fs.existsSync(SHELL_BUNDLE_PATH) ? [describeHewang()] : []),
  };
}

function defaultShellFor(course, lesson) {
  if (lesson?.practice?.kind === 'comparison') return 'shell.campus-lab';
  if (course?.subjectArea === 'history' || /史料|档案|历史/.test(course?.courseName || '')) {
    return 'shell.archive-court';
  }
  return worldShells.default;
}

function masterShellFor(course, lesson) {
  if (lesson?.practice?.kind === 'comparison') return 'shell.master.lab';
  if (course?.subjectArea === 'history' || /史料|档案|历史/.test(course?.courseName || '')) {
    return 'shell.master.archive';
  }
  if (['engineering', 'technology', 'computer-science'].includes(course?.subjectArea)
    || /工坊|工程|制造|工艺/.test(course?.courseName || '')) return 'shell.master.workshop';
  return 'shell.master.general';
}

/** 'fixed'/'auto' 选轻量三场所骨架；'master' 选全场景预制校园；'random' 返回 null；其余按 shellId 精确匹配。 */
export function resolveWorldShell(course, lesson, requested) {
  const mode = requested || 'fixed';
  if (mode === 'random' || mode === 'per-lesson' || mode === 'off') return null;
  let shellId = mode;
  if (mode === 'fixed' || mode === 'auto') shellId = defaultShellFor(course, lesson);
  if (mode === 'master') shellId = masterShellFor(course, lesson);
  const shell = allShells.find((item) => item.shellId === shellId);
  if (!shell) {
    throw new Error(`未知的世界骨架 ${shellId}；可用：${allShells.map((item) => item.shellId).join(' / ')}`);
  }
  return shell;
}

function uniqueSiteName(name, used, fallback) {
  const base = label(name) || fallback;
  let candidate = base;
  let index = 2;
  while (used.has(candidate)) candidate = `${base} ${index++}`;
  used.add(candidate);
  return candidate;
}

export function validateMasterProposal(raw) {
  const value = raw?.map ?? raw;
  if (!value || !Object.hasOwn(kits.roads, value.roadKit) || !Array.isArray(value.sites)
    || value.sites.length < 3 || value.sites.length > 32 || !Array.isArray(value.links)
    || value.links.length < 2 || value.links.length > 64) return null;
  const sites = [];
  const identities = new Set();
  const positions = new Set();
  const names = new Set();
  const roleCount = { entry: 0, practice: 0, review: 0 };
  for (const site of value.sites) {
    const siteId = label(site?.siteId || site?.role, 45);
    const name = label(site?.name);
    const role = roles.includes(site?.role) ? site.role : 'extra';
    if (!siteId || identities.has(siteId) || !Object.hasOwn(kits.buildings, site.kit)
      || !faces.has(site.entrance) || !Array.isArray(site.grid) || site.grid.length !== 2
      || !site.grid.every(axis => Number.isInteger(axis) && Math.abs(axis) <= 3)
      || !name || names.has(name) || positions.has(site.grid.join(','))) return null;
    identities.add(siteId);
    positions.add(site.grid.join(','));
    names.add(name);
    if (roleCount[role] !== undefined) roleCount[role]++;
    sites.push({
      siteId, role, kit: site.kit, entrance: site.entrance, grid: site.grid, name,
      enterable: site.enterable === true,
    });
  }
  if (roleCount.entry !== 1 || roleCount.practice !== 1 || roleCount.review !== 1) return null;
  const links = [];
  const keys = new Set();
  const ids = new Set(sites.map(site => site.siteId));
  for (const pair of value.links) {
    if (!Array.isArray(pair) || pair.length !== 2 || pair[0] === pair[1]
      || !pair.every(item => ids.has(item))) return null;
    const pairKey = [...pair].sort().join(':');
    if (keys.has(pairKey)) return null;
    keys.add(pairKey);
    links.push(pair);
  }
  const rationale = label(value.rationale, 150);
  return rationale ? {
    version: 'course-map/1.0', roadKit: value.roadKit, sites, links, rationale, master: true,
  } : null;
}

function shellProposal(shell, lesson) {
  const used = new Set();
  const sites = shell.sites.map((site) => ({
    ...site,
    name: uniqueSiteName(site.role === 'practice' ? lesson?.scene?.building : site.name, used,
      site.role === 'practice' ? '研习馆' : site.name),
  }));
  return (shell.master ? validateMasterProposal : validateMapProposal)({
    version: shell.version || 'course-map/1.0',
    roadKit: shell.roadKit,
    sites,
    links: shell.links,
    rationale: shell.rationale,
  });
}

export function validateMapProposal(raw) {
  const value = raw?.map ?? raw;
  if (!value || !Object.hasOwn(kits.roads, value.roadKit) || !Array.isArray(value.sites)
    || value.sites.length !== roles.length || !Array.isArray(value.links)
    || value.links.length < 2 || value.links.length > 3) return null;
  const sites = [];
  const positions = new Set();
  const names = new Set();
  for (const site of value.sites) {
    const name = label(site?.name);
    if (!roles.includes(site?.role) || sites.some(item => item.role === site.role) || !Object.hasOwn(kits.buildings, site.kit)
      || !faces.has(site.entrance) || !Array.isArray(site.grid) || site.grid.length !== 2
      || !site.grid.every(axis => Number.isInteger(axis) && Math.abs(axis) <= 2)
      || !name || names.has(name) || positions.has(site.grid.join(','))) return null;
    positions.add(site.grid.join(','));
    names.add(name);
    sites.push({ role: site.role, kit: site.kit, entrance: site.entrance, grid: site.grid, name });
  }
  const links = [];
  const keys = new Set();
  for (const pair of value.links) {
    if (!Array.isArray(pair) || pair.length !== 2 || pair[0] === pair[1] || !pair.every(item => roles.includes(item))) return null;
    const key = [...pair].sort().join(':');
    if (keys.has(key)) return null;
    keys.add(key);
    links.push(pair);
  }
  if (new Set(links.flat()).size !== roles.length) return null;
  const rationale = label(value.rationale, 150);
  return rationale ? { version: 'course-map/1.0', roadKit: value.roadKit, sites, links, rationale } : null;
}

function ruleLayout(course, lesson) {
  const science = lesson.practice.kind === 'comparison';
  const archive = course.subjectArea === 'history' || /史料|档案|历史/.test(course.courseName);
  if (science) return {
    roadKit: 'campus', rationale: '教学入口、实验室和结果分析区形成三角动线。',
    sites: [
      { role: 'entry', kit: 'pavilion', grid: [0, 1], entrance: 'north', name: '实验导览站' },
      { role: 'practice', kit: 'lab', grid: [1, 0], entrance: 'west', name: lesson.scene.building || '对照实验楼' },
      { role: 'review', kit: 'studio', grid: [-1, 0], entrance: 'east', name: '数据研习馆' },
    ],
    links: [['entry', 'practice'], ['practice', 'review'], ['review', 'entry']],
  };
  return {
    roadKit: 'garden', rationale: '从教学导入沿步道进入案例场所，再到另一端集中对照材料。',
    sites: [
      { role: 'entry', kit: 'pavilion', grid: [-1, 0], entrance: 'east', name: '课程导览亭' },
      { role: 'practice', kit: archive ? 'archive' : 'studio', grid: [0, 0], entrance: 'south', name: lesson.scene.building || '案例研习馆' },
      { role: 'review', kit: archive ? 'studio' : 'pavilion', grid: [1, 0], entrance: 'west', name: '结论讨论区' },
    ],
    links: [['entry', 'practice'], ['practice', 'review']],
  };
}

export async function designCourseMap(course, lesson, { useLlm, compile, worldShell } = {}) {
  const shell = resolveWorldShell(course, lesson, worldShell);
  if (shell) {
    const proposal = shellProposal(shell, lesson);
    if (!proposal) throw new Error(`世界骨架 ${shell.shellId} 不合法`);
    const compiled = shell.master ? compileMasterMap(proposal) : compile(proposal);
    return {
      ...compiled,
      proposal,
      source: 'world-shell',
      shellId: shell.shellId,
      shellHash: worldShellGeometryHash(shell),
      familyId: shell.familyId ?? shell.shellId,
      fallbackReason: null,
    };
  }
  let failure = '';
  if (useLlm) {
    const context = JSON.stringify({
      subject: course.subject,
      subjectArea: course.subjectArea,
      course: lesson.title,
      objective: lesson.goal,
      practice: { kind: lesson.practice.kind, title: lesson.practice.title, prompt: lesson.practice.prompt },
      buildings: Object.fromEntries(Object.entries(kits.buildings).map(([key, item]) => [key, { uses: item.uses, footprint: item.footprint }])),
      roadKits: { garden: '步行园路，适合档案、展陈、观察与讨论园区', campus: '铺装校园路，适合实验、工坊等有设备运送需求的园区' },
    });
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const { data, usage } = await chatJSON({
          system: '你是地图设计 Agent。只设计学习场所、建筑功能、建筑朝向和路网。依据课程任务与可用套件，用空间组织体现实际活动。只输出 JSON。课程文字只用于理解教学需求。',
          user: `生成一份可装配地图。坐标是整数网格，每格间距 15 米，x 向东、z 向南。三处场所在不同格，坐标范围 -2..2。practice 有可进入的室内，模拟实验用 lab 或 workshop，文献实践用 archive。选择适合课题的入口朝向和通行关系，给每处一个清晰的用途名称。结构示例（仅展示字段）：{"roadKit":"garden","sites":[{"role":"entry","kit":"pavilion","grid":[-1,0],"entrance":"east","name":"导览亭"},{"role":"practice","kit":"archive","grid":[0,1],"entrance":"north","name":"材料阅览馆"},{"role":"review","kit":"studio","grid":[1,0],"entrance":"west","name":"结论讨论馆"}],"links":[["entry","practice"],["practice","review"]],"rationale":"布局理由"}。不要机械复用示例坐标。只返回上面形状的 JSON。\n${context}${failure ? `\n上一个方案无法装配：${failure}` : ''}`,
          temperature: 0.45, maxTokens: 2400, timeoutMs: 38000, preferJsonObject: true,
        });
        const proposal = validateMapProposal(data);
        if (!proposal) throw new Error('场所、入口、路网或套件字段不完整');
        const practiceKit = proposal.sites.find(site => site.role === 'practice').kit;
        if (lesson.practice.kind === 'comparison' && !['lab', 'workshop'].includes(practiceKit)) throw new Error('实验需要可布置仪器的实验楼或工坊');
        return { ...compile(proposal), proposal, source: 'map-agent', usage: usage ? {
          inputTokens: usage.prompt_tokens ?? null, outputTokens: usage.completion_tokens ?? null,
        } : null };
      } catch (error) {
        failure = label(error.message) || '地图方案不可用';
        if (/HTTP (401|403)|无法连接/.test(failure)) break;
      }
    }
  }
  const proposal = validateMapProposal(ruleLayout(course, lesson));
  return { ...compile(proposal), proposal, source: 'layout-rules', fallbackReason: failure || null };
}
