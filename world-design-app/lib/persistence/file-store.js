import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const WORLD_ID_RE = /^[a-z][a-z0-9]*(?:[.-][a-z0-9][a-z0-9-]*)*$/;
const SAVE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{2,119}$/;

export class SaveNotFoundError extends Error {
  constructor(worldId, saveId) {
    super(`存档不存在：${worldId}/${saveId}`);
    this.name = 'SaveNotFoundError';
    this.code = 'state_not_found';
    this.worldId = worldId;
    this.saveId = saveId;
  }
}

export class CorruptSaveError extends Error {
  constructor(worldId, saveId, detail) {
    super(`存档校验失败：${worldId}/${saveId}（${detail}）`);
    this.name = 'CorruptSaveError';
    this.code = 'state_corrupt';
    this.worldId = worldId;
    this.saveId = saveId;
    this.detail = detail;
  }
}

export class InvalidIdentityError extends Error {
  constructor(message) {
    super(message);
    this.name = 'InvalidIdentityError';
    this.code = 'invalid_identity';
  }
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, sortKeys(value[k])]));
  }
  return value;
}

export function canonicalJson(value) {
  return JSON.stringify(sortKeys(value));
}

export function sha256Hex(value) {
  return crypto.createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex');
}

/**
 * 文件存档存储。
 * 路径：<rootDir>/<worldId>/<saveId>.json
 * - 原子写：先写临时文件，再 rename 覆盖目标；
 * - 按 worldId 目录隔离；
 * - 落盘信封带 SHA-256 checksum，读取时重新计算并校验；
 * - 不提供删除接口（本期安全边界）。
 */
export class FileStore {
  constructor({ rootDir }) {
    if (!rootDir) throw new InvalidIdentityError('FileStore 需要 rootDir');
    this.rootDir = path.resolve(rootDir);
    fs.mkdirSync(this.rootDir, { recursive: true });
  }

  _validateWorldId(worldId) {
    if (typeof worldId !== 'string' || !WORLD_ID_RE.test(worldId)) {
      throw new InvalidIdentityError(`worldId 非法：${String(worldId)}`);
    }
  }

  _validateSaveId(saveId) {
    if (typeof saveId !== 'string' || !SAVE_ID_RE.test(saveId)) {
      throw new InvalidIdentityError(`saveId 非法：${String(saveId)}`);
    }
  }

  _worldDir(worldId) {
    this._validateWorldId(worldId);
    const dir = path.join(this.rootDir, worldId);
    const resolved = path.resolve(dir);
    if (resolved !== this.rootDir && !resolved.startsWith(`${this.rootDir}${path.sep}`)) {
      throw new InvalidIdentityError('worldId 路径越界');
    }
    return dir;
  }

  _filePath(worldId, saveId) {
    this._validateSaveId(saveId);
    const dir = this._worldDir(worldId);
    const file = path.join(dir, `${saveId}.json`);
    const resolved = path.resolve(file);
    if (!resolved.startsWith(`${dir}${path.sep}`)) {
      throw new InvalidIdentityError('saveId 路径越界');
    }
    return file;
  }

  exists(worldId, saveId) {
    try {
      return fs.existsSync(this._filePath(worldId, saveId));
    } catch {
      return false;
    }
  }

  /**
   * 写入存档。doc: { state, projection, createdAt, updatedAt, runtime? }
   * 返回 { worldId, saveId, checksum, createdAt, updatedAt, file }
   */
  save(worldId, saveId, doc) {
    const file = this._filePath(worldId, saveId);
    const createdAt = doc.createdAt || new Date().toISOString();
    const updatedAt = doc.updatedAt || new Date().toISOString();
    const envelopeBase = {
      contract: 'save-envelope',
      saveId,
      worldId,
      createdAt,
      updatedAt,
      runtime: doc.runtime || `node/${process.version}`,
      storeVersion: '1.0',
    };
    const checksum = sha256Hex({ envelope: envelopeBase, state: doc.state, projection: doc.projection || null });
    const envelope = { ...envelopeBase, checksum: `sha256:${checksum}` };
    const stored = { envelope, state: doc.state, projection: doc.projection || null };

    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = path.join(
      path.dirname(file),
      `.${saveId}.${process.pid}.${crypto.randomUUID()}.tmp`,
    );
    fs.writeFileSync(tmp, JSON.stringify(stored, null, 2), { encoding: 'utf8' });
    fs.renameSync(tmp, file);

    return { worldId, saveId, checksum: envelope.checksum, createdAt, updatedAt, file };
  }

  /**
   * 读取并校验存档。返回完整落盘文档 { envelope, state, projection }。
   * checksum 不一致或身份字段与路径不符时抛 CorruptSaveError。
   */
  load(worldId, saveId) {
    const file = this._filePath(worldId, saveId);
    let raw;
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') throw new SaveNotFoundError(worldId, saveId);
      throw new CorruptSaveError(worldId, saveId, `读取失败：${error.message}`);
    }

    let doc;
    try {
      doc = JSON.parse(raw);
    } catch (error) {
      throw new CorruptSaveError(worldId, saveId, `JSON 解析失败：${error.message}`);
    }

    const envelope = doc?.envelope;
    if (!envelope || typeof envelope !== 'object') {
      throw new CorruptSaveError(worldId, saveId, '缺少 envelope');
    }
    if (envelope.worldId !== worldId || envelope.saveId !== saveId) {
      throw new CorruptSaveError(worldId, saveId, '信封身份与路径不一致');
    }

    const storedChecksum = typeof envelope.checksum === 'string' ? envelope.checksum : '';
    const expectedBase = {
      contract: envelope.contract,
      saveId: envelope.saveId,
      worldId: envelope.worldId,
      createdAt: envelope.createdAt,
      updatedAt: envelope.updatedAt,
      runtime: envelope.runtime,
      storeVersion: envelope.storeVersion,
    };
    const recomputed = `sha256:${sha256Hex({ envelope: expectedBase, state: doc.state, projection: doc.projection || null })}`;
    if (storedChecksum !== recomputed) {
      throw new CorruptSaveError(worldId, saveId, `checksum 不一致（stored=${storedChecksum.slice(0, 20)}…, recomputed=${recomputed.slice(0, 20)}…）`);
    }

    return doc;
  }

  /** 列出某世界下全部存档摘要（不含完整状态）。 */
  listByWorld(worldId) {
    const dir = this._worldDir(worldId);
    let names = [];
    try {
      names = fs.readdirSync(dir, { withFileTypes: true });
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
    const summaries = [];
    for (const entry of names) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const saveId = entry.name.slice(0, -'.json'.length);
      try {
        const doc = this.load(worldId, saveId);
        summaries.push({
          saveId,
          worldId,
          updatedAt: doc.envelope.updatedAt,
          createdAt: doc.envelope.createdAt,
          worldRevision: doc.state?.worldRevision ?? null,
          stateVersion: doc.state?.stateVersion ?? null,
          checksum: doc.envelope.checksum,
        });
      } catch (error) {
        summaries.push({ saveId, worldId, corrupt: true, error: error.code || error.name });
      }
    }
    summaries.sort((a, b) => String(a.updatedAt).localeCompare(String(b.updatedAt)));
    return summaries;
  }

  /** 列出全部世界及其存档摘要。 */
  listAll() {
    const worlds = {};
    let dirs = [];
    try {
      dirs = fs.readdirSync(this.rootDir, { withFileTypes: true });
    } catch {
      return worlds;
    }
    for (const entry of dirs) {
      if (!entry.isDirectory() || entry.name === 'backups') continue;
      worlds[entry.name] = this.listByWorld(entry.name);
    }
    return worlds;
  }

  /**
   * 迁移前非破坏性备份：复制原文件到 <worldId>/backups/<saveId>.<timestamp>.json。
   * 返回相对 rootDir 的备份路径。
   */
  backup(worldId, saveId, reason = 'pre-migration') {
    const file = this._filePath(worldId, saveId);
    const backupDir = path.join(this._worldDir(worldId), 'backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFile = path.join(backupDir, `${saveId}.${stamp}.json`);
    fs.copyFileSync(file, backupFile);
    return path.relative(this.rootDir, backupFile).replace(/\\/g, '/');
  }
}