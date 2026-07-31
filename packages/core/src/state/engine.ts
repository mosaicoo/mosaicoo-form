import type { Condition, FieldNode, FormSchema, InputField } from '../schema/types';
import { collectInputs, walkSchema } from '../schema/walk';
import { cloneDeep } from '../util/clone';
import {
  defaultMessageResolver,
  validateFieldValue,
  type FieldError,
  type MessageResolver,
  type ValidatorRegistry,
} from '../validation/validate';

/** Events emitted by the engine to keep rendering layers in sync. */
export type EngineEvent =
  | { type: 'value-change'; path: string; value: unknown }
  | { type: 'touched'; path: string }
  | { type: 'validation'; errors: FieldError[] }
  | { type: 'reset' };

export interface EngineOptions {
  initialData?: Record<string, unknown>;
  validators?: ValidatorRegistry;
  messages?: MessageResolver;
}

export interface SubmitResult {
  ok: boolean;
  /** Data snapshot with hidden-field values stripped when `clearOnHide`. */
  data: Record<string, unknown>;
  errors: FieldError[];
}

/**
 * Headless form engine.
 *
 * Holds the data model for one schema instance: values, touched/dirty flags,
 * conditional visibility and validation state. Rendering layers subscribe to
 * events and project the state -- they never own it.
 */
export class FormEngine {
  readonly schema: FormSchema;

  private data: Record<string, unknown>;
  private readonly initialData: Record<string, unknown>;
  private readonly touchedPaths = new Set<string>();
  private readonly dirtyPaths = new Set<string>();
  private errors: FieldError[] = [];
  private readonly listeners = new Set<(event: EngineEvent) => void>();
  private readonly options: EngineOptions;

  constructor(schema: FormSchema, options: EngineOptions = {}) {
    this.schema = schema;
    this.options = options;
    this.data = this.buildInitialData(options.initialData);
    this.initialData = cloneDeep(this.data);
  }

  // -- data -----------------------------------------------------------------

  /** Deep snapshot of the current data. */
  getData(): Record<string, unknown> {
    return cloneDeep(this.data);
  }

  getValue(path: string): unknown {
    return readPath(this.data, path);
  }

  setValue(path: string, value: unknown): void {
    writePath(this.data, path, value);
    this.dirtyPaths.add(path);
    this.emit({ type: 'value-change', path, value });
    // Re-validate only what already has errors so messages clear as the
    // user fixes them, without prematurely flagging untouched fields.
    if (this.errors.some((e) => e.path === path)) {
      this.validateField(path);
    }
  }

  reset(data?: Record<string, unknown>): void {
    this.data = data ? this.buildInitialData(data) : cloneDeep(this.initialData);
    this.touchedPaths.clear();
    this.dirtyPaths.clear();
    this.errors = [];
    this.emit({ type: 'reset' });
  }

  // -- interaction state ----------------------------------------------------

  markTouched(path: string): void {
    if (!this.touchedPaths.has(path)) {
      this.touchedPaths.add(path);
      this.emit({ type: 'touched', path });
    }
  }

  isTouched(path: string): boolean {
    return this.touchedPaths.has(path);
  }

  isDirty(path?: string): boolean {
    return path ? this.dirtyPaths.has(path) : this.dirtyPaths.size > 0;
  }

  // -- visibility -----------------------------------------------------------

  /**
   * Whether a node is currently visible: not statically hidden, its own
   * condition matches, and every ancestor container is visible too.
   */
  isVisible(nodeKeyOrPath: string): boolean {
    for (const entry of walkSchema(this.schema)) {
      const matches =
        entry.node.kind === 'input'
          ? entry.path === nodeKeyOrPath
          : entry.node.key === nodeKeyOrPath;
      if (!matches) continue;
      return (
        this.isNodeVisible(entry.node) &&
        entry.parents.every((parent) => this.isNodeVisible(parent))
      );
    }
    return false;
  }

  private isNodeVisible(node: FieldNode): boolean {
    if (node.hidden) return false;
    if (!node.conditional) return true;
    return evaluateCondition(node.conditional, this.data);
  }

  // -- validation -----------------------------------------------------------

  getErrors(): FieldError[] {
    return [...this.errors];
  }

  getFieldErrors(path: string): FieldError[] {
    return this.errors.filter((e) => e.path === path);
  }

  /** Validates every visible input field. Returns the full error list. */
  validate(): FieldError[] {
    const next: FieldError[] = [];
    for (const { node, path, parents } of collectInputs(this.schema)) {
      if (!this.isInputVisible(node, parents)) continue;
      next.push(...this.runFieldValidators(node, path));
    }
    this.errors = next;
    this.emit({ type: 'validation', errors: [...next] });
    return [...next];
  }

  /** Re-validates one field, patching the error list in place. */
  validateField(path: string): FieldError[] {
    const entry = collectInputs(this.schema).find((e) => e.path === path);
    if (!entry) return [];
    const fieldErrors = this.isInputVisible(entry.node, entry.parents)
      ? this.runFieldValidators(entry.node, path)
      : [];
    this.errors = [...this.errors.filter((e) => e.path !== path), ...fieldErrors];
    this.emit({ type: 'validation', errors: this.getErrors() });
    return fieldErrors;
  }

  /**
   * Validates and, when valid, returns the data ready for submission.
   * Values of hidden fields are stripped when `settings.clearOnHide`.
   */
  submit(): SubmitResult {
    const errors = this.validate();
    const data = this.getData();
    if (this.schema.settings?.clearOnHide) {
      for (const { node, path, parents } of collectInputs(this.schema)) {
        if (!this.isInputVisible(node, parents)) deletePath(data, path);
      }
    }
    return { ok: errors.length === 0, data, errors };
  }

  // -- events ---------------------------------------------------------------

  subscribe(listener: (event: EngineEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // -- internals ------------------------------------------------------------

  private emit(event: EngineEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  private isInputVisible(node: InputField, parents: FieldNode[]): boolean {
    return this.isNodeVisible(node) && parents.every((p) => this.isNodeVisible(p));
  }

  private runFieldValidators(node: InputField, path: string): FieldError[] {
    return validateFieldValue(node, path, readPath(this.data, path), this.data, {
      registry: this.options.validators,
      messages: this.options.messages ?? defaultMessageResolver,
    });
  }

  private buildInitialData(seed?: Record<string, unknown>): Record<string, unknown> {
    const data: Record<string, unknown> = {};
    for (const { node, path } of collectInputs(this.schema)) {
      if (node.defaultValue !== undefined) {
        writePath(data, path, cloneDeep(node.defaultValue));
      }
    }
    if (seed) mergeDeep(data, cloneDeep(seed));
    return data;
  }
}

export function createFormEngine(
  schema: FormSchema,
  options?: EngineOptions,
): FormEngine {
  return new FormEngine(schema, options);
}

// -- condition evaluation ---------------------------------------------------

export function evaluateCondition(
  condition: Condition,
  data: Record<string, unknown>,
): boolean {
  const observed = readPath(data, condition.field);
  let matches: boolean;
  if (
    observed !== null &&
    typeof observed === 'object' &&
    !Array.isArray(observed) &&
    typeof condition.value === 'string'
  ) {
    // Choice-map values ({ red: true }) match when the named option is set.
    matches = Boolean((observed as Record<string, unknown>)[condition.value]);
  } else {
    matches = looseEquals(observed, condition.value);
  }
  if (condition.op === 'neq') matches = !matches;
  return condition.show ? matches : !matches;
}

function looseEquals(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  // Schema conditions are authored as strings; tolerate number/boolean data.
  return a !== undefined && a !== null && b !== undefined && b !== null &&
    String(a) === String(b);
}

// -- path helpers -----------------------------------------------------------

function readPath(data: Record<string, unknown>, path: string): unknown {
  let cursor: unknown = data;
  for (const part of path.split('.')) {
    if (cursor === null || typeof cursor !== 'object') return undefined;
    cursor = (cursor as Record<string, unknown>)[part];
  }
  return cursor;
}

function writePath(data: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split('.');
  let cursor = data;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i]!;
    const next = cursor[part];
    if (next === null || typeof next !== 'object' || Array.isArray(next)) {
      cursor[part] = {};
    }
    cursor = cursor[part] as Record<string, unknown>;
  }
  cursor[parts[parts.length - 1]!] = value;
}

function deletePath(data: Record<string, unknown>, path: string): void {
  const parts = path.split('.');
  let cursor: unknown = data;
  for (let i = 0; i < parts.length - 1; i++) {
    if (cursor === null || typeof cursor !== 'object') return;
    cursor = (cursor as Record<string, unknown>)[parts[i]!];
  }
  if (cursor !== null && typeof cursor === 'object') {
    delete (cursor as Record<string, unknown>)[parts[parts.length - 1]!];
  }
}

function mergeDeep(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
): void {
  for (const [key, value] of Object.entries(source)) {
    const existing = target[key];
    if (
      value !== null && typeof value === 'object' && !Array.isArray(value) &&
      existing !== null && typeof existing === 'object' && !Array.isArray(existing)
    ) {
      mergeDeep(existing as Record<string, unknown>, value as Record<string, unknown>);
    } else {
      target[key] = value;
    }
  }
}
