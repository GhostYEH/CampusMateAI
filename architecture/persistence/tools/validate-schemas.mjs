#!/usr/bin/env node
/**
 * 轻量 JSON Schema 子集校验器（零依赖）。
 * 目的：在没有 ajv/jsonschema 依赖的现有后端环境中，校验三份持久化合同与示例。
 * 支持本项目 schema 实际使用的关键字：
 *   $ref(仅本地 #/$defs/...), type(含类型数组), required, properties,
 *   additionalProperties(false | schema), items, minItems, maxItems, uniqueItems,
 *   minLength, maxLength, pattern, minimum, maximum, enum, const,
 *   maxProperties, propertyNames
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

const cases = [
  ['world-identity-schema.json', 'samples/world-identity.example.json'],
  ['world-state-schema.json', 'samples/world-state.example.json'],
  ['learning-progress-schema.json', 'samples/learning-progress.example.json'],
];

let failed = 0;

for (const [schemaFile, sampleFile] of cases) {
  const schema = JSON.parse(fs.readFileSync(path.join(root, schemaFile), 'utf8'));
  const sample = JSON.parse(fs.readFileSync(path.join(root, sampleFile), 'utf8'));
  const errors = [];
  validate(schema, sample, '$', schema, errors);
  if (errors.length) {
    failed += 1;
    console.error(`FAIL ${schemaFile} <- ${sampleFile}`);
    for (const error of errors) console.error(`  - ${error}`);
  } else {
    console.log(`OK   ${schemaFile} <- ${sampleFile}`);
  }
}

if (failed) process.exitCode = 1;

function resolveRef(ref, rootSchema) {
  if (!ref.startsWith('#/')) throw new Error(`Only local refs are supported: ${ref}`);
  return ref
    .slice(2)
    .split('/')
    .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'))
    .reduce((node, part) => node?.[part], rootSchema);
}

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (Number.isInteger(value)) return 'integer';
  return typeof value;
}

function matchesType(value, expected) {
  const actual = typeOf(value);
  if (expected === 'number') return actual === 'number' || actual === 'integer';
  if (expected === 'integer') return actual === 'integer';
  return actual === expected;
}

function deepEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function validate(schema, value, pointer, rootSchema, errors) {
  if (!schema || typeof schema !== 'object') return;
  if (schema.$ref) {
    validate(resolveRef(schema.$ref, rootSchema), value, pointer, rootSchema, errors);
    return;
  }

  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((type) => matchesType(value, type))) {
      errors.push(`${pointer}: expected type ${types.join('|')}, got ${typeOf(value)}`);
      return;
    }
  }

  if (schema.const !== undefined && !deepEqual(schema.const, value)) {
    errors.push(`${pointer}: expected const ${JSON.stringify(schema.const)}, got ${JSON.stringify(value)}`);
  }

  if (schema.enum !== undefined && !schema.enum.some((item) => deepEqual(item, value))) {
    errors.push(`${pointer}: value ${JSON.stringify(value)} not in enum`);
  }

  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      errors.push(`${pointer}: string shorter than ${schema.minLength}`);
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      errors.push(`${pointer}: string longer than ${schema.maxLength}`);
    }
    if (schema.pattern !== undefined) {
      const re = new RegExp(schema.pattern);
      if (!re.test(value)) errors.push(`${pointer}: string does not match ${schema.pattern}`);
    }
  }

  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) {
      errors.push(`${pointer}: number ${value} < minimum ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      errors.push(`${pointer}: number ${value} > maximum ${schema.maximum}`);
    }
  }

  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push(`${pointer}: array shorter than ${schema.minItems}`);
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      errors.push(`${pointer}: array longer than ${schema.maxItems}`);
    }
    if (schema.uniqueItems === true) {
      for (let i = 0; i < value.length; i += 1) {
        for (let j = i + 1; j < value.length; j += 1) {
          if (deepEqual(value[i], value[j])) {
            errors.push(`${pointer}[${i}] and [${j}] are duplicates`);
          }
        }
      }
    }
    if (schema.items !== undefined) {
      value.forEach((item, index) => validate(schema.items, item, `${pointer}[${index}]`, rootSchema, errors));
    }
  }

  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const keys = Object.keys(value);
    if (schema.maxProperties !== undefined && keys.length > schema.maxProperties) {
      errors.push(`${pointer}: object has ${keys.length} properties > ${schema.maxProperties}`);
    }
    if (Array.isArray(schema.required)) {
      for (const key of schema.required) {
        if (!(key in value)) errors.push(`${pointer}.${key}: required property missing`);
      }
    }
    const properties = schema.properties || {};
    for (const [key, child] of Object.entries(value)) {
      if (properties[key] !== undefined) {
        validate(properties[key], child, `${pointer}.${key}`, rootSchema, errors);
        continue;
      }
      if (schema.additionalProperties === false) {
        errors.push(`${pointer}.${key}: additional property not allowed`);
        continue;
      }
      if (schema.propertyNames !== undefined) {
        validate(schema.propertyNames, key, `${pointer}.${key} (propertyName)`, rootSchema, errors);
      }
      if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        validate(schema.additionalProperties, child, `${pointer}.${key}`, rootSchema, errors);
      }
    }
  }
}
