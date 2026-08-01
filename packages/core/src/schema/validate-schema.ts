import type {
  ContainerField,
  FieldNode,
  FormSchema,
  InputField,
  ValidatorSpec,
} from './types.js';
import { CURRENT_SCHEMA_VERSION } from './migrate.js';
import { collectInputs } from './walk.js';
import { checkExpression } from '../expression/expression.js';

/**
 * Structural validation of a form schema.
 *
 * The Designer produces schemas and hosts persist them — this is the gate
 * that keeps invalid definitions from reaching the engine silently. Errors
 * mean the engine may misbehave; warnings flag suspicious-but-renderable
 * definitions.
 */

export interface SchemaDiagnostic {
  severity: 'error' | 'warning';
  /** Machine-readable code, e.g. `duplicate-key`, `invalid-column-index`. */
  code: string;
  message: string;
  /** Location in the tree, e.g. `fields[2].children[0]`. */
  path: string;
}

const DATA_TYPES = new Set(['string', 'number', 'boolean', 'date', 'object', 'array']);
const DATA_SCOPES = new Set(['inherit', 'nested', 'array']);
const CONDITION_OPS = new Set(['eq', 'neq']);
const VALIDATORS_WITH_NUMBER = new Set(['minLength', 'maxLength', 'min', 'max']);
const KNOWN_VALIDATORS = new Set([
  'required', 'minLength', 'maxLength', 'pattern', 'min', 'max', 'email', 'custom',
]);

/** Validates a schema (or anything claiming to be one). */
export function validateSchema(input: unknown): SchemaDiagnostic[] {
  const out: SchemaDiagnostic[] = [];
  const error = (code: string, message: string, path: string) =>
    out.push({ severity: 'error', code, message, path });
  const warning = (code: string, message: string, path: string) =>
    out.push({ severity: 'warning', code, message, path });

  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    error('invalid-root', 'Schema must be an object.', '');
    return out;
  }
  const schema = input as Partial<FormSchema>;

  if (schema.version !== CURRENT_SCHEMA_VERSION) {
    if (typeof schema.version === 'number' && schema.version > CURRENT_SCHEMA_VERSION) {
      error(
        'unsupported-version',
        `Schema version ${schema.version} is newer than the supported ${CURRENT_SCHEMA_VERSION}.`,
        'version',
      );
    } else {
      error(
        'invalid-version',
        `Schema version must be ${CURRENT_SCHEMA_VERSION} (run migrateSchema for older documents).`,
        'version',
      );
    }
  }
  if (!Array.isArray(schema.fields)) {
    error('invalid-fields', '`fields` must be an array of nodes.', 'fields');
    return out;
  }
  const display = schema.settings?.display;
  if (display !== undefined && display !== 'form' && display !== 'wizard') {
    error('invalid-display', `Unknown display mode "${String(display)}".`, 'settings.display');
  }

  // node-level checks, tracking duplicate keys per data scope
  const keysByScope = new Map<string, Set<string>>();
  walk(schema.fields, 'fields', '');

  // condition targets must resolve to a known input path (pattern-normalized)
  if (out.every((d) => d.code !== 'invalid-fields')) {
    const inputPaths = new Set(
      collectInputs({ version: 1, fields: schema.fields as FieldNode[] }).map((e) => e.path),
    );
    forEachNode(schema.fields as FieldNode[], 'fields', (node, path) => {
      const condition = node.conditional;
      const field = condition && 'field' in condition ? condition.field : undefined;
      if (field && !inputPaths.has(normalizePattern(field))) {
        warning(
          'unknown-condition-field',
          `Condition observes "${field}", which is not an input of this schema.`,
          `${path}.conditional.field`,
        );
      }
    });
  }
  return out;

  function walk(nodes: unknown[], basePath: string, scope: string): void {
    for (let i = 0; i < nodes.length; i++) {
      const path = `${basePath}[${i}]`;
      const node = nodes[i] as Partial<FieldNode> | null;
      if (typeof node !== 'object' || node === null) {
        error('invalid-node', 'Node must be an object.', path);
        continue;
      }
      if (node.kind !== 'input' && node.kind !== 'container' && node.kind !== 'static') {
        error('invalid-kind', `Unknown node kind "${String(node.kind)}".`, `${path}.kind`);
        continue;
      }
      if (typeof node.key !== 'string' || node.key.trim() === '') {
        error('missing-key', 'Every node needs a non-empty string `key`.', `${path}.key`);
        continue;
      }
      if (typeof node.type !== 'string' || node.type.trim() === '') {
        error('missing-type', 'Every node needs a non-empty string `type`.', `${path}.type`);
      }
      if (node.conditional) {
        const c = node.conditional;
        if (typeof c.show !== 'boolean') {
          error('invalid-condition', 'Condition needs a boolean `show`.', `${path}.conditional`);
        } else if ('expression' in c) {
          if (typeof c.expression !== 'string' || c.expression === '') {
            error('invalid-condition', 'Expression condition needs a non-empty string.', `${path}.conditional`);
          } else {
            const syntax = checkExpression(c.expression);
            if (syntax) {
              error('invalid-expression', `Condition expression: ${syntax.message}`, `${path}.conditional.expression`);
            }
          }
        } else if (!CONDITION_OPS.has(c.op) || typeof c.field !== 'string' || c.field === '') {
          error('invalid-condition', 'Condition needs op eq|neq and a `field` (or an `expression`).', `${path}.conditional`);
        }
      }

      if (node.kind === 'input') {
        const field = node as Partial<InputField>;
        registerKey(scope, node.key, path);
        if (!DATA_TYPES.has(field.dataType as string)) {
          error('invalid-data-type', `Unknown dataType "${String(field.dataType)}".`, `${path}.dataType`);
        }
        checkValidators(field.validators, path);
        if (field.calculate !== undefined) {
          if (typeof field.calculate !== 'string' || field.calculate === '') {
            error('invalid-calculate', '`calculate` must be a non-empty expression string.', `${path}.calculate`);
          } else {
            const syntax = checkExpression(field.calculate);
            if (syntax) {
              error('invalid-expression', `Calculate expression: ${syntax.message}`, `${path}.calculate`);
            }
          }
        }
        if (field.format !== undefined) {
          if (typeof field.format !== 'object' || field.format === null) {
            error('invalid-format', '`format` must be an object.', `${path}.format`);
          } else if (field.format.mask !== undefined && typeof field.format.mask !== 'string') {
            error('invalid-format', '`format.mask` must be a string.', `${path}.format.mask`);
          }
        }
        const source = field.optionsSource;
        if (source) {
          if (source.type === 'remote' && (typeof source.url !== 'string' || source.url === '')) {
            error('invalid-options-source', 'Remote options source needs a `url`.', `${path}.optionsSource`);
          }
          if (source.type === 'provider' && (typeof source.name !== 'string' || source.name === '')) {
            error('invalid-options-source', 'Provider options source needs a `name`.', `${path}.optionsSource`);
          }
          if (source.type !== 'remote' && source.type !== 'provider') {
            error('invalid-options-source', `Unknown options source type "${String((source as { type?: unknown }).type)}".`, `${path}.optionsSource`);
          }
        }
        continue;
      }

      if (node.kind === 'container') {
        const container = node as Partial<ContainerField>;
        if (!DATA_SCOPES.has(container.dataScope as string)) {
          error('invalid-data-scope', `Unknown dataScope "${String(container.dataScope)}".`, `${path}.dataScope`);
          continue;
        }
        if (!Array.isArray(container.children)) {
          error('invalid-children', 'Container `children` must be an array.', `${path}.children`);
          continue;
        }
        if (container.dataScope !== 'inherit') registerKey(scope, node.key, path);
        if (container.columns) {
          for (let c = 0; c < container.columns.length; c++) {
            const column = container.columns[c]!;
            for (const index of column.children ?? []) {
              if (!Number.isInteger(index) || index < 0 || index >= container.children.length) {
                error(
                  'invalid-column-index',
                  `Column ${c} references child index ${index}, out of range.`,
                  `${path}.columns[${c}]`,
                );
              }
            }
          }
        }
        const childScope =
          container.dataScope === 'nested'
            ? joinScope(scope, node.key)
            : container.dataScope === 'array'
              ? `${joinScope(scope, node.key)}.*`
              : scope;
        walk(container.children, `${path}.children`, childScope);
      }
    }
  }

  function registerKey(scope: string, key: string, path: string): void {
    let keys = keysByScope.get(scope);
    if (!keys) keysByScope.set(scope, (keys = new Set()));
    if (keys.has(key)) {
      error('duplicate-key', `Key "${key}" appears more than once in the same data scope.`, `${path}.key`);
    }
    keys.add(key);
  }

  function checkValidators(specs: ValidatorSpec[] | undefined, path: string): void {
    if (specs === undefined) return;
    if (!Array.isArray(specs)) {
      error('invalid-validators', '`validators` must be an array.', `${path}.validators`);
      return;
    }
    for (let i = 0; i < specs.length; i++) {
      const spec = specs[i] as Partial<ValidatorSpec>;
      const vPath = `${path}.validators[${i}]`;
      if (!spec || !KNOWN_VALIDATORS.has(spec.type as string)) {
        warning('unknown-validator', `Unknown validator "${String(spec?.type)}".`, vPath);
        continue;
      }
      if (VALIDATORS_WITH_NUMBER.has(spec.type as string) &&
          typeof (spec as { value?: unknown }).value !== 'number') {
        error('invalid-validator-value', `Validator "${spec.type}" needs a numeric value.`, vPath);
      }
      if (spec.type === 'pattern' && typeof (spec as { value?: unknown }).value !== 'string') {
        error('invalid-validator-value', 'Validator "pattern" needs a string value.', vPath);
      }
      if (spec.type === 'custom' && typeof (spec as { name?: unknown }).name !== 'string') {
        error('invalid-validator-value', 'Validator "custom" needs a `name`.', vPath);
      }
    }
  }
}

/** True when the schema has no error-level diagnostics. */
export function isValidSchema(input: unknown): boolean {
  return validateSchema(input).every((d) => d.severity !== 'error');
}

function forEachNode(
  nodes: FieldNode[],
  basePath: string,
  visit: (node: FieldNode, path: string) => void,
): void {
  nodes.forEach((node, i) => {
    const path = `${basePath}[${i}]`;
    visit(node, path);
    if (node.kind === 'container') forEachNode(node.children, `${path}.children`, visit);
  });
}

function joinScope(scope: string, key: string): string {
  return scope ? `${scope}.${key}` : key;
}

function normalizePattern(path: string): string {
  return path
    .split('.')
    .map((part) => (/^\d+$/.test(part) ? '*' : part))
    .join('.');
}
