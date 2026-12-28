import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const libDir = path.dirname(fileURLToPath(import.meta.url));
export const rootDir = path.resolve(libDir, '..');
export const publicDir = path.join(rootDir, 'public');
export const dataDir = path.join(rootDir, 'data');

const envPath = path.join(rootDir, '.env');
if (fs.existsSync(envPath)) {
  try {
    process.loadEnvFile(envPath);
  } catch (error) {
    console.warn(`[config] 无法读取 .env：${error.message}`);
  }
}

function numberFromEnv(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? value : fallback;
}

export const config = {
  host: (process.env.HOST || '127.0.0.1').trim(),
  port: numberFromEnv('PORT', 8787),
  baseUrl: (process.env.LLM_BASE_URL || 'http://127.0.0.1:3010/v1').replace(/\/+$/, ''),
  apiKey: (process.env.LLM_API_KEY || '').trim(),
  model: (process.env.LLM_MODEL || 'hy4flash').trim(),
  uiModel: (process.env.LLM_UI_MODEL || '').trim(),
  timeoutMs: numberFromEnv('LLM_TIMEOUT_MS', 180000),
  maxTokens: numberFromEnv('LLM_MAX_TOKENS', 32000),
};

export const publicConfig = {
  model: config.model,
  baseUrl: config.baseUrl,
  hasApiKey: Boolean(config.apiKey),
};
