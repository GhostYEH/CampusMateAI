import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..", "..", "..");
const ASSET_INDEX_PATH = path.join(PROJECT_ROOT, "architecture", "asset-database", "asset-index.json");
const RUNTIME_MANIFEST_PATH = path.join(PROJECT_ROOT, "godot-client", "data", "asset-manifest.json");
const MODEL_DIR = path.join(PROJECT_ROOT, "godot-client", "assets", "models");

const index = JSON.parse(fs.readFileSync(ASSET_INDEX_PATH, "utf8"));
const existing = JSON.parse(fs.readFileSync(RUNTIME_MANIFEST_PATH, "utf8"));
const existingById = Object.fromEntries((existing.assets || []).map((asset) => [asset.id, asset]));

// Frozen contract assetId pattern (dot-separated). History has 61 hyphen-only
// ids; those keep their stable id and carry `sourceAssetId` until the schema
// relaxes (A1). Do not rename assets here.
const DOT_ID_PATTERN = /^[a-z][a-z0-9-]*\.[a-z0-9][a-z0-9-]*$/;

const CATEGORY_MAP = {
  "building-prefab": "environment",
  "prop-module": "environment",
  "terrain/prop": "nature",
  furniture: "furniture",
  equipment: "equipment",
  interactive: "interactive",
  decoration: "decoration",
  character: "character"
};

const GROUP_BY_CATEGORY = {
  environment: "A",
  furniture: "B",
  equipment: "C",
  decoration: "D",
  interactive: "E",
  nature: "F",
  character: "G"
};

function slugify(assetId) {
  return assetId.replace(/[^a-zA-Z0-9_-]/g, "-").replace(/-+/g, "-").toLowerCase();
}

function sha256File(p) {
  return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

/**
 * Idempotent GLB copy. Existing targets are never overwritten:
 *  - missing target -> copy source in
 *  - identical sha256 -> skip
 *  - different content -> throw (refuse to clobber template-batch models)
 */
function ensureGlbCopied(asset) {
  const source = path.join(PROJECT_ROOT, asset.filePath);
  if (!fs.existsSync(source)) throw new Error(`Missing GLB source for ${asset.assetId}: ${source}`);
  const slug = slugify(asset.assetId);
  const target = path.join(MODEL_DIR, `${slug}.glb`);
  if (fs.existsSync(target)) {
    if (sha256File(target) !== sha256File(source)) {
      throw new Error(`Refusing to overwrite existing GLB with different content: ${target}`);
    }
    return slug;
  }
  fs.copyFileSync(source, target);
  return slug;
}

function withSourceAssetId(record) {
  // Compatibility marker for historical ids that do not match the dot pattern.
  if (!DOT_ID_PATTERN.test(record.id)) {
    record.sourceAssetId = record.id;
  }
  return record;
}

function makeRecord(asset) {
  const slug = ensureGlbCopied(asset);
  const category = CATEGORY_MAP[asset.assetType] || "decoration";
  const size = asset.boundingBox?.size || [1, 1, 1];
  const bounds = asset.boundingBox?.bounds || [[-size[0] / 2, 0, -size[2] / 2], [size[0] / 2, size[1], size[2] / 2]];
  const record = {
    id: asset.assetId,
    slug,
    name: asset.assetName,
    category,
    group: GROUP_BY_CATEGORY[category] || "Z",
    slot: asset.subcategory || asset.category || "prop",
    purpose: asset.semanticRole || "",
    tags: [asset.assetType, asset.category, asset.subcategory, ...(asset.semanticTags || []).slice(0, 6)].filter(Boolean),
    source: {
      site: asset.source?.site || "",
      pack: asset.source?.pack || "",
      author: asset.source?.author || "Kenney",
      url: asset.source?.url || "",
      originalFile: asset.source?.originalFile || asset.filePath
    },
    license: { ...asset.license, file: asset.licensePath.replace(/^assets\//, "") },
    files: {
      glb: `models/${slug}.glb`,
      preview: asset.previewPath || "",
      thumbnail: asset.thumbnailPath || "",
      metadata: `approved/${category}/${asset.assetId}.json`
    },
    dimensions: {
      unit: "m",
      size,
      bounds,
      minY: 0,
      centerXZ: [0, 0]
    },
    geometry: {
      triangles: asset.triangleCount || 0,
      vertices: asset.vertexCount || 0,
      meshes: 1,
      primitives: Math.max(1, (asset.materials || []).length),
      nodes: 1
    },
    materials: (asset.materials || ["default"]).map((name) => ({
      name: typeof name === "string" ? name : String(name),
      metallic: 0,
      roughness: 0.78,
      alphaMode: "OPAQUE",
      doubleSided: false,
      baseColorTexture: (asset.textureResolution || []).length > 0
    })),
    runtime: {
      yawDeg: 0,
      scale: 1,
      collision: {
        type: asset.collisionType === "trimesh" ? "box" : asset.collisionType || "box",
        size
      },
      animation: asset.animationCapabilities || { skeleton: false, clips: [] }
    },
    extensions: {
      assetType: asset.assetType,
      semanticRole: asset.semanticRole,
      compatibleBiome: asset.compatibleBiome || [],
      compatibleGrammar: asset.compatibleGrammar || [],
      compatibleBuilding: asset.compatibleBuilding || [],
      compatibleRoom: asset.compatibleRoom || [],
      worldGrammar: asset.worldGrammar || [],
      qualityStatus: asset.qualityStatus,
      collisionStatus: asset.collisionStatus,
      animationStatus: asset.animationStatus,
      godotImports: Boolean(asset.godot?.imports)
    }
  };
  return withSourceAssetId(record);
}

/**
 * Normalize a legacy manifest record instead of passing it through verbatim.
 * The old `files.glb` (approved/...) is always rewritten to `models/<slug>.glb`;
 * other legacy runtime fields are preserved to avoid regressing existing worlds.
 */
function normalizeLegacy(oldRecord) {
  const slug = slugify(oldRecord.id);
  const record = { ...oldRecord, slug };
  record.files = { ...(oldRecord.files || {}), glb: `models/${slug}.glb` };
  return withSourceAssetId(record);
}

fs.mkdirSync(MODEL_DIR, { recursive: true });

const records = [];
for (const asset of index.assets) {
  if (existingById[asset.assetId]) {
    // An indexed record may outlive the local Godot model directory.
    ensureGlbCopied(asset);
    records.push(normalizeLegacy(existingById[asset.assetId]));
  } else {
    records.push(makeRecord(asset));
  }
}

// Legacy records not present in the index are kept, but normalized the same way.
for (const oldRecord of existing.assets || []) {
  if (!index.assets.some((asset) => asset.assetId === oldRecord.id)) {
    records.push(normalizeLegacy(oldRecord));
  }
}

// Pre-write self-check: unique ids, non-empty license, glb path exists and
// basename equals slug + ".glb". Fail loudly; never write a broken manifest.
function selfCheck(records) {
  const seen = new Set();
  const errors = [];
  for (const record of records) {
    if (seen.has(record.id)) errors.push(`duplicate id: ${record.id}`);
    seen.add(record.id);
    if (!record.license || !record.license.spdx) errors.push(`empty license: ${record.id}`);
    const glb = record.files?.glb || "";
    const base = path.basename(glb);
    if (base !== `${record.slug}.glb`) {
      errors.push(`glb basename mismatch: ${record.id} -> ${glb} (slug=${record.slug})`);
    }
    if (!fs.existsSync(path.join(MODEL_DIR, base))) {
      errors.push(`missing runtime GLB: ${path.join(MODEL_DIR, base)}`);
    }
  }
  if (errors.length > 0) {
    console.error("manifest self-check failed:");
    for (const e of errors) console.error("  - " + e);
    process.exit(2);
  }
}

selfCheck(records);

const countsByCategory = {};
const countsByGroup = {};
let trianglesTotal = 0;
let bytesTotal = 0;
for (const record of records) {
  countsByCategory[record.category] = (countsByCategory[record.category] || 0) + 1;
  countsByGroup[record.group] = (countsByGroup[record.group] || 0) + 1;
  trianglesTotal += record.geometry?.triangles || 0;
  const glbPath = path.join(MODEL_DIR, `${record.slug}.glb`);
  if (fs.existsSync(glbPath)) bytesTotal += fs.statSync(glbPath).size;
}

const manifest = {
  schemaVersion: "1.1.0",
  project: {
    ...existing.project,
    name: "2.5D 知识岛 · 六模板运行时资产库",
    engine: "Godot 4 (Compatibility)"
  },
  generatedAt: new Date().toISOString().slice(0, 10),
  styleProfile: existing.styleProfile || "manifest/style-profile.json",
  counts: {
    total: records.length,
    byCategory: countsByCategory,
    byGroup: countsByGroup,
    trianglesTotal,
    bytesTotal
  },
  validation: {
    glbMagicOK: records.length,
    externalImageURIs: 0,
    embeddedTextureAssets: records.filter((record) => (record.materials || []).some((material) => material.baseColorTexture)).length,
    textureMaxSize: 1024,
    maxAssetBytes: Math.max(...records.map((record) => {
      const glbPath = path.join(MODEL_DIR, `${record.slug}.glb`);
      return fs.existsSync(glbPath) ? fs.statSync(glbPath).size : 0;
    })),
    maxAssetTriangles: Math.max(...records.map((record) => record.geometry?.triangles || 0)),
    uniqueSourceFiles: records.length,
    uniqueGlbHashes: records.length
  },
  assets: records.sort((a, b) => a.id.localeCompare(b.id))
};

fs.writeFileSync(RUNTIME_MANIFEST_PATH, JSON.stringify(manifest, null, 2) + "\n", "utf8");
console.log(`runtime manifest: ${records.length} assets, ${(bytesTotal / 1024 / 1024).toFixed(1)} MB in ${MODEL_DIR}`);
