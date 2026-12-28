import { existsSync } from 'node:fs';
import catalog from '../content/asset-catalog.json' with { type: 'json' };

const fileTypes = {
  audio: /\.ogg$/,
  image: /\.(png|webp|jpg|jpeg)$/,
  model: /\.glb$/,
};
const assetsById = new Map();

for (const asset of catalog) {
  if (
    !/^[a-z]+\.[a-z][a-z0-9-]*$/u.test(asset.id) ||
    assetsById.has(asset.id) ||
    !/^\/game\/assets\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.[a-z0-9]+$/u.test(asset.src) ||
    !fileTypes[asset.kind]?.test(asset.src) ||
    !asset.label || !asset.purpose || !asset.author || !asset.license || !asset.source ||
    !Array.isArray(asset.tags) || !asset.tags.every((tag) => typeof tag === 'string' && tag.length)
  ) {
    throw new Error(`无效的素材目录条目：${asset.id}`);
  }
  // Three.js 播放器已移除；素材目录只作为内容生成的元数据，
  // 不再要求 /game/assets 下的文件存在。预览图存在时才下发，避免前端破图。
  const previewSrc = asset.previewSrc
    && /^\/game\/assets\/images\/[a-z0-9-]+\.(?:webp|png)$/u.test(asset.previewSrc)
    && existsSync(new URL(`../public${asset.previewSrc}`, import.meta.url))
    ? asset.previewSrc
    : undefined;
  assetsById.set(asset.id, Object.freeze({
    ...asset,
    ...(previewSrc ? { previewSrc } : { previewSrc: undefined }),
    tags: Object.freeze(asset.tags),
  }));
}

const genericAssets = new Set(['audio.select', 'audio.success', 'audio.retry', 'image.checkmark', 'image.retry']);
const maxCandidates = 32;
const maxTopicCandidates = 8;

export function publicAssets() {
  return Array.from(assetsById.values());
}

export function kitAssets(grammar) {
  if (!grammar) return [];
  return Array.from(assetsById.values()).filter((asset) => asset.tags.includes(`kit.${grammar}`));
}

export function allKitAssets() {
  return Array.from(assetsById.values()).filter((asset) => asset.tags.some((tag) => tag.startsWith('kit.')));
}

function matchCount(asset, context) {
  return asset.tags.reduce(
    (score, tag) => score + Number(context.includes(tag)),
    0,
  );
}

export function assetCandidates({ island, world } = {}) {
  const entities = Array.isArray(world?.entities) ? world.entities.slice(0, 12) : [];
  const context = [
    island?.id, island?.title, island?.grammar, island?.biome, island?.oneLine,
    world?.title, world?.oneLine,
    ...entities.flatMap((entity) => [entity?.id, entity?.label, entity?.description]),
  ].filter((value) => typeof value === 'string').join(' ').normalize('NFKC').toLowerCase();
  const candidates = publicAssets();
  const generic = candidates.filter((asset) => genericAssets.has(asset.id));
  const kit = kitAssets(island?.grammar);
  const kitIds = new Set(kit.map((asset) => asset.id));
  const topicAssets = candidates
    .filter((asset) => !genericAssets.has(asset.id) && !kitIds.has(asset.id)
      && !asset.tags.some((tag) => tag.startsWith('kit.')))
    .map((asset) => ({ asset, score: matchCount(asset, context) }))
    .filter(({ score }) => score > 0)
    .sort((first, second) => second.score - first.score)
    .slice(0, maxTopicCandidates)
    .map(({ asset }) => asset);

  return [...kit, ...topicAssets, ...generic].slice(0, maxCandidates);
}

export function promptAssets(candidates = [], { limit = maxCandidates, compact = false } = {}) {
  const candidateIds = new Set(candidates.map((entry) => entry?.id));
  return [...candidateIds]
    .map((id) => assetsById.get(id))
    .filter(Boolean)
    .slice(0, limit)
    .map(({ id, kind, label, purpose, tags }) => (compact
      ? { id, kind, label, tags: tags.filter((tag) => tag.startsWith('kit.')) }
      : { id, kind, label, purpose, tags }));
}
