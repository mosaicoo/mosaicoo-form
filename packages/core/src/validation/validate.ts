import type { InputField, ValidatorSpec } from '../schema/types.js';

/** A single validation failure for a field. */
export interface FieldError {
  /** Data path of the failing field. */
  path: string;
  /** Validator type that failed (`required`, `pattern`, `custom:<name>`…). */
  rule: string;
  /** Human-readable message (already resolved). */
  message: string;
}

/**
 * Signature of a registered custom validator. Returning a Promise makes the
 * rule ASYNC: it is skipped by the synchronous pass and resolved through
 * `FormEngine.validateFieldAsync`/`submitAsync` (with pending-state events).
 */
export type CustomValidatorFn = (
  value: unknown,
  args: Record<string, unknown>,
  context: { field: InputField; path: string; data: Record<string, unknown> },
) => boolean | string | Promise<boolean | string>;

/** Registry of custom validators referenced by `{ type: 'custom', name }`. */
export type ValidatorRegistry = Record<string, CustomValidatorFn>;

/**
 * Resolves the message for a failed rule. Hosts replace this to localize;
 * the `{{...}}` placeholders keep defaults readable and overridable.
 */
export type MessageResolver = (
  rule: string,
  field: InputField,
  spec: ValidatorSpec | undefined,
) => string;

const DEFAULT_MESSAGES: Record<string, string> = {
  required: '{{label}} is required',
  minLength: '{{label}} must have at least {{value}} characters',
  maxLength: '{{label}} must have at most {{value}} characters',
  pattern: '{{label}} does not match the expected format',
  min: '{{label}} must be {{value}} or more',
  max: '{{label}} must be {{value}} or less',
  email: '{{label}} must be a valid email address',
  custom: '{{label}} is invalid',
};

export const defaultMessageResolver: MessageResolver = (rule, field, spec) => {
  const explicit = spec && 'message' in spec ? spec.message : undefined;
  const template =
    explicit ?? DEFAULT_MESSAGES[rule.split(':')[0] ?? ''] ?? '{{label}} is invalid';
  const value =
    spec && 'value' in spec ? String((spec as { value: unknown }).value) : '';
  return template
    .replace(/\{\{\s*label\s*\}\}/g, field.label ?? field.key)
    .replace(/\{\{\s*value\s*\}\}/g, value);
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'object') {
    // A choice-map value ({ red: true, blue: false }) is empty when nothing
    // is selected; an all-null object (e.g. untouched composite) is empty.
    const values = Object.values(value as Record<string, unknown>);
    return values.every((v) => v === false || v === null || v === undefined || v === '');
  }
  return false;
}

/**
 * Validates a single input field value against its declared validators.
 * Empty values only fail `required` — the remaining rules apply to provided
 * values, so optional fields stay optional.
 */
export function validateFieldValue(
  field: InputField,
  path: string,
  value: unknown,
  data: Record<string, unknown>,
  options?: {
    registry?: ValidatorRegistry;
    messages?: MessageResolver;
    /** Receives async custom-validator promises (excluded from the sync result). */
    onAsync?: (
      spec: Extract<ValidatorSpec, { type: 'custom' }>,
      result: Promise<boolean | string>,
    ) => void;
  },
): FieldError[] {
  const specs = field.validators ?? [];
  const resolve = options?.messages ?? defaultMessageResolver;
  const errors: FieldError[] = [];
  const empty = isEmptyValue(value);

  for (const spec of specs) {
    if (spec.type === 'required') {
      if (empty) errors.push({ path, rule: 'required', message: resolve('required', field, spec) });
      continue;
    }
    if (empty) continue;

    switch (spec.type) {
      // Length rules apply to strings AND arrays (tags, files, multi-select).
      case 'minLength':
        if (measurable(value) && length(value) < spec.value) {
          errors.push({ path, rule: 'minLength', message: resolve('minLength', field, spec) });
        }
        break;
      case 'maxLength':
        if (measurable(value) && length(value) > spec.value) {
          errors.push({ path, rule: 'maxLength', message: resolve('maxLength', field, spec) });
        }
        break;
      case 'pattern': {
        const re = safeRegExp(spec.value);
        if (re && typeof value === 'string' && !re.test(value)) {
          errors.push({ path, rule: 'pattern', message: resolve('pattern', field, spec) });
        }
        break;
      }
      case 'min':
        if (typeof value === 'number' && value < spec.value) {
          errors.push({ path, rule: 'min', message: resolve('min', field, spec) });
        }
        break;
      case 'max':
        if (typeof value === 'number' && value > spec.value) {
          errors.push({ path, rule: 'max', message: resolve('max', field, spec) });
        }
        break;
      case 'email':
        if (typeof value === 'string' && !EMAIL_RE.test(value)) {
          errors.push({ path, rule: 'email', message: resolve('email', field, spec) });
        }
        break;
      case 'custom': {
        const fn = options?.registry?.[spec.name];
        if (!fn) break; // unknown custom validators never block the user
        const result = fn(value, spec.args ?? {}, { field, path, data });
        if (
          result !== null &&
          typeof result === 'object' &&
          typeof (result as Promise<unknown>).then === 'function'
        ) {
          options?.onAsync?.(spec, result as Promise<boolean | string>);
          break; // async rules resolve through the engine, not here
        }
        if (result !== true) {
          const message =
            typeof result === 'string' ? result : resolve(`custom:${spec.name}`, field, spec);
          errors.push({ path, rule: `custom:${spec.name}`, message });
        }
        break;
      }
    }
  }
  return errors;
}

function measurable(value: unknown): value is string | unknown[] {
  return typeof value === 'string' || Array.isArray(value);
}

function length(value: string | unknown[]): number {
  return value.length;
}

const regexpCache = new Map<string, RegExp | null>();

function safeRegExp(source: string): RegExp | null {
  if (!regexpCache.has(source)) {
    try {
      regexpCache.set(source, new RegExp(source));
    } catch {
      regexpCache.set(source, null); // invalid pattern in schema — never throw at runtime
    }
  }
  return regexpCache.get(source) ?? null;
}
