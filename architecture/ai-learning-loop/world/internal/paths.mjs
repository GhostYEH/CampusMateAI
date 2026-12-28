/**
 * paths.mjs — Agent B 世界生成模块的共享路径（只读引用既有模块，不复制其代码）。
 */
import path from 'node:path';
import { repoRoot } from '../../../world-generation/tools/lib/util.mjs';

export const ROOT = repoRoot();
export const BASE_WORLDS_DIR = path.join(ROOT, 'architecture', 'world-templates', 'base-worlds');
export const WORLD_LOOP_DIR = path.join(ROOT, 'architecture', 'ai-learning-loop', 'world');
export const TOOLS_DIR = path.join(ROOT, 'architecture', 'world-generation', 'tools');
export const SCHEMA_DIR = path.join(ROOT, 'architecture', 'schema');
export const GD_LIB_DIR = path.join(ROOT, 'world-design-app', 'lib');
export const ASSET_INDEX = path.join(ROOT, 'architecture', 'asset-database', 'asset-index.json');
