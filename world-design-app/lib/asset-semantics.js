import { publicAssets } from './asset-catalog.js';

/**
 * Kit / asset semantic index.
 *
 * The asset catalog is intentionally factual (file, license, tags).  Scene
 * Design needs a stricter query surface: which grammar may use an asset, what
 * interaction it can support, and what kind of scene role it can carry.  This
 * module derives that surface without rewriting the catalog or inventing
 * remote GLBs.
 */

export const KIT_GRAMMARS = Object.freeze([
  'archipelago',
  'district',
  'museum',
  'workshop',
  'laboratory',
  'training-ground',
  'job-site',
  'archive',
  'debate-hall',
  'studio',
  'observatory',
  'memory-palace',
  'spiral-tower',
  'bazaar',
  'theater',
]);

const GRAMMAR_BIOMES = Object.freeze({
  archipelago: ['nature', 'underwater'],
  district: ['urban', 'industrial'],
  museum: ['historical', 'interior'],
  workshop: ['industrial', 'interior'],
  laboratory: ['industrial', 'abstract', 'interior'],
  'training-ground': ['nature', 'urban'],
  'job-site': ['industrial', 'urban'],
  archive: ['historical', 'interior'],
  'debate-hall': ['interior', 'historical'],
  studio: ['interior', 'abstract'],
  observatory: ['space', 'nature'],
  'memory-palace': ['interior', 'historical'],
  'spiral-tower': ['abstract', 'historical'],
  bazaar: ['urban', 'historical'],
  theater: ['interior', 'historical'],
});

export const ASSET_SEMANTIC_CLASSES = Object.freeze({
  environment: { label: 'Environment', zh: '环境资产' },
  educational: { label: 'Educational Objects', zh: '教学对象' },
  interactive: { label: 'Interactive Objects', zh: '交互对象' },
  feedback: { label: 'Feedback Objects', zh: '反馈对象' },
  decoration: { label: 'Decoration', zh: '装饰资产' },
});

const VISUAL_STYLE_TAGS = new Set([
  'historical', 'industrial', 'nature', 'space', 'abstract', 'interior',
  'underwater', 'urban', 'kenney', 'low-poly', 'lowpoly', 'concept', 'stylized',
]);

const INTERACTION_HINTS = [
  [/board|display|screen|backdrop|wall|poster|chart|diagram/i, ['observe', 'inspect', 'compare']],
  [/console|terminal|computer|control|desk|workbench|machine/i, ['inspect', 'set-parameter', 'run', 'adjust']],
  [/container|specimen|sample|vessel|reactor|cylinder|tank/i, ['inspect', 'measure', 'experiment', 'compare']],
  [/book|document|paper|archive|file|record|table/i, ['inspect', 'compare', 'annotate']],
  [/statue|bust|character|figure|head/i, ['inspect', 'dialogue-choice']],
  [/statue|monument|obelisk|landmark|tower/i, ['observe', 'inspect', 'navigate']],
  [/conveyor|belt|robot|arm|machine|crane/i, ['inspect', 'run', 'assemble', 'repair']],
  [/door|gate|portal|stairs|bridge|path/i, ['navigate', 'explore']],
  [/lantern|lamp|light|beacon/i, ['observe', 'highlight']],
  [/marker|arrow|sign|label/i, ['observe', 'highlight']],
];

const ROLE_RULES = [
  [/backdrop|background|terrain|rock|tree|palm|grass|sky|floor|wall/i, 'environment'],
  [/statue|bust|character|figure|head/i, 'character'],
  [/container|specimen|sample|vessel|reactor|tank|cylinder/i, 'target'],
  [/console|terminal|computer|control|desk|workbench|machine|robot|arm|tool/i, 'tool'],
  [/book|document|paper|archive|file|record|display|screen|board/i, 'evidence'],
  [/marker|arrow|sign|label|beacon|lantern/i, 'marker'],
  [/block|barrel|box|crate|cart|bench|chair/i, 'prop'],
];

function tagText(asset) {
  return [asset.id, asset.label, asset.purpose, ...(asset.tags || [])].join(' ').normalize('NFKC');
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

export function grammarFromAsset(asset) {
  const tags = Array.isArray(asset?.tags) ? asset.tags : [];
  const explicit = tags.find((tag) => tag.startsWith('kit.') && KIT_GRAMMARS.includes(tag.slice(4)));
  if (explicit) return explicit.slice(4);
  const bare = tags.find((tag) => KIT_GRAMMARS.includes(tag));
  return bare || null;
}

export function compatibleBiomesForGrammar(grammar) {
  return [...(GRAMMAR_BIOMES[grammar] || [])];
}

function inferScale(asset) {
  if (asset.kind === 'image') return /backdrop|background/i.test(tagText(asset)) ? 1.8 : 1;
  if (/statue|monument|obelisk|tower|tree|palm/i.test(tagText(asset))) return 1.8;
  if (/screen|display|wall/i.test(tagText(asset))) return 1.35;
  if (/marker|arrow|sign|label/i.test(tagText(asset))) return 0.55;
  if (/bench|chair|desk|table/i.test(tagText(asset))) return 0.9;
  return 1;
}

function inferAssetType(asset) {
  if (asset.kind === 'image') return 'image';
  if (asset.kind === 'model') return 'model';
  return asset.kind || 'model';
}

function inferSemanticRole(asset) {
  const text = tagText(asset);
  for (const [pattern, role] of ROLE_RULES) if (pattern.test(text)) return role;
  return asset.kind === 'image' ? 'environment' : 'prop';
}

function inferInteractions(asset) {
  const text = tagText(asset);
  const actions = new Set(asset.kind === 'model' ? ['inspect'] : ['observe', 'inspect']);
  for (const [pattern, values] of INTERACTION_HINTS) {
    if (pattern.test(text)) values.forEach((value) => actions.add(value));
  }
  if (asset.kind === 'image') actions.delete('set-parameter');
  return [...actions];
}

function semanticClassForRole(role) {
  if (role === 'environment') return 'environment';
  if (role === 'marker') return 'feedback';
  if (role === 'tool' || role === 'target') return 'interactive';
  if (role === 'evidence' || role === 'representation' || role === 'character') return 'educational';
  return 'decoration';
}

function inferVisualStyle(asset) {
  const styles = (asset.tags || []).filter((tag) => VISUAL_STYLE_TAGS.has(tag));
  if (styles.length) return styles.join(' + ');
  return asset.kind === 'image' ? 'concept backdrop' : 'stylized low-poly';
}

export function semanticForAsset(asset) {
  const grammar = grammarFromAsset(asset);
  return {
    assetId: asset.id,
    assetType: inferAssetType(asset),
    semanticRole: inferSemanticRole(asset),
    assetClass: semanticClassForRole(inferSemanticRole(asset)),
    semanticClassLabel: ASSET_SEMANTIC_CLASSES[semanticClassForRole(inferSemanticRole(asset))],
    compatibleGrammar: grammar ? [grammar] : ['*'],
    compatibleBiome: grammar ? compatibleBiomesForGrammar(grammar) : [],
    supportedInteractions: inferInteractions(asset),
    visualStyle: inferVisualStyle(asset),
    scale: inferScale(asset),
    kit: grammar ? `kit.${grammar}` : '',
    label: asset.label,
    purpose: asset.purpose,
    kind: asset.kind,
  };
}

let cachedSemantics = null;

export function allAssetSemantics() {
  if (!cachedSemantics) {
    cachedSemantics = publicAssets()
      .filter((asset) => asset.kind !== 'audio')
      .map(semanticForAsset);
  }
  return cachedSemantics;
}

export function assetSemanticsById() {
  return new Map(allAssetSemantics().map((asset) => [asset.assetId, asset]));
}

export function assetsForGrammar(grammar) {
  return allAssetSemantics()
    .filter((asset) => asset.compatibleGrammar.includes('*') || asset.compatibleGrammar.includes(grammar))
    .sort((left, right) => {
      const leftKit = left.compatibleGrammar.includes(grammar) ? 1 : 0;
      const rightKit = right.compatibleGrammar.includes(grammar) ? 1 : 0;
      if (leftKit !== rightKit) return rightKit - leftKit;
      return left.assetId.localeCompare(right.assetId);
    });
}

export function isAssetCompatible(assetId, grammar) {
  const asset = assetSemanticsById().get(assetId);
  return Boolean(asset && (asset.compatibleGrammar.includes('*') || asset.compatibleGrammar.includes(grammar)));
}

export function assetsForSceneCategory(grammar, assetClass) {
  return assetsForGrammar(grammar).filter((asset) => asset.assetClass === assetClass);
}

export function grammarBiome(grammar, requestedBiome) {
  const allowed = compatibleBiomesForGrammar(grammar);
  if (requestedBiome && (allowed.includes(requestedBiome) || !allowed.length)) return requestedBiome;
  return allowed[0] || 'abstract';
}

export const ASSET_GRAMMAR_BIOMES = GRAMMAR_BIOMES;
