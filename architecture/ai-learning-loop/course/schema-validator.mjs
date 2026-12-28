/**
 * 最小 JSON Schema 子集校验器。
 *
 * 仅实现本项目 CourseSpec 1.0 实际用到的关键字：type（含 union）、enum、const、
 * required、properties、additionalProperties、items、minItems、maxItems、
 * minLength、maxLength、minimum、maximum、pattern、$ref（#/$defs/...）。
 * 不引入 ajv 等外部依赖；报错信息带路径，便于定位缺字段/多余字段。
 */

function resolveRef(schema, ref) {
  const prefix = '#/$defs/';
  if (!ref.startsWith(prefix)) throw new Error(`不支持的 $ref：${ref}`);
  const name = ref.slice(prefix.length);
  const def = schema.$defs?.[name];
  if (!def) throw new Error(`$ref 未定义：${ref}`);
  return def;
}

function typeMatches(value, type) {
  if (type === 'null') return value === null;
  if (type === 'boolean') return typeof value === 'boolean';
  if (type === 'string') return typeof value === 'string';
  if (type === 'integer') return Number.isInteger(value);
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (type === 'array') return Array.isArray(value);
  if (type === 'object') return typeof value === 'object' && value !== null && !Array.isArray(value);
  return true;
}

export function validateJsonSchema(value, schema, root = schema, path = '$', errors = []) {
  if (schema.$ref) schema = resolveRef(root, schema.$ref);

  if (schema.const !== undefined && value !== schema.const) {
    errors.push(`${path} 与 const 不一致：${JSON.stringify(value)}`);
  }
  if (schema.enum && !schema.enum.includes(value)) {
    errors.push(`${path} 不在枚举中：${JSON.stringify(value)}`);
  }

  const types = Array.isArray(schema.type) ? schema.type : schema.type ? [schema.type] : null;
  if (types && !types.some((type) => typeMatches(value, type))) {
    errors.push(`${path} 类型不符：期望 ${types.join('|')}，实际为 ${Array.isArray(value) ? 'array' : typeof value}`);
    return errors;
  }

  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.trim().length < schema.minLength) {
      errors.push(`${path} 文本过短（minLength=${schema.minLength}）`);
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      errors.push(`${path} 文本过长（maxLength=${schema.maxLength}）`);
    }
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) {
      errors.push(`${path} 不匹配模式：${schema.pattern}`);
    }
  }

  if (typeof value === 'number' && !Number.isNaN(value)) {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path} 小于最小值 ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path} 大于最大值 ${schema.maximum}`);
  }

  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push(`${path} 元素过少（minItems=${schema.minItems}）`);
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      errors.push(`${path} 元素过多（maxItems=${schema.maxItems}）`);
    }
    if (schema.items) {
      value.forEach((item, index) => validateJsonSchema(item, schema.items, root, `${path}[${index}]`, errors));
    }
  }

  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const properties = schema.properties || {};
    for (const key of schema.required || []) {
      if (!Object.hasOwn(value, key)) errors.push(`${path} 缺少必填字段 ${key}`);
    }
    for (const key of Object.keys(value)) {
      if (!Object.hasOwn(properties, key) && schema.additionalProperties === false) {
        errors.push(`${path} 包含未知字段 ${key}`);
      }
    }
    for (const [key, propertySchema] of Object.entries(properties)) {
      if (Object.hasOwn(value, key)) {
        validateJsonSchema(value[key], propertySchema, root, `${path}.${key}`, errors);
      }
    }
  }

  return errors;
}

export function validateCourseSpec(courseSpec, schema) {
  const errors = validateJsonSchema(courseSpec, schema, schema, '$', []);
  return { ok: errors.length === 0, errors };
}
