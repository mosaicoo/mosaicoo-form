import type { Condition, FieldNode, FormSchema, InputField } from '../schema/types.js';
import { collectInputs, walkSchema, type WalkEntry } from '../schema/walk.js';
import { cloneDeep } from '../util/clone.js';
import {
  defaultMessageResolver,
  validateFieldValue,
  type FieldError,
  type MessageResolver,
  type ValidatorRegistry,
} from '../validation/validate.js';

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

  // The schema is immutable within an engine instance, so the traversal is
  // computed once — lookups stay O(1)/O(n) instead of re-walking per query.
  private readonly entries: WalkEntry[];
  private readonly inputEntries: Array<{ node: InputField; path: string; parents: FieldNode[] }>;
  private readonly inputByPattern: Map<
    string,
    { node: InputField; path: string; parents: FieldNode[] }
  >;

  constructor(schema: FormSchema, options: EngineOptions = {}) {
    this.schema = schema;
    this.options = options;
    this.entries = [...walkSchema(schema)];
    this.inputEntries = this.entries
      .filter((e): e is WalkEntry & { node: InputField } => e.node.kind === 'input')
      .map((e) => ({ node: e.node, path: e.path, parents: e.parents }));
    this.inputByPattern = new Map(this.inputEntries.map((e) => [e.path, e]));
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

  /**
   * Appends a row to an `array` container. Without a seed, the row is built
   * from the template children's default values.
   */
  addRow(path: string, seed?: Record<string, unknown>): void {
    const row = seed ? cloneDeep(seed) : this.buildRowDefaults(path);
    const current = readPath(this.data, path);
    if (Array.isArray(current)) {
      current.push(row);
    } else {
      writePath(this.data, path, [row]);
    }
    this.dirtyPaths.add(path);
    this.emit({ type: 'value-change', path, value: readPath(this.data, path) });
  }

  removeRow(path: string, index: number): void {
    const current = readPath(this.data, path);
    if (!Array.isArray(current) || index < 0 || index >= current.length) return;
    current.splice(index, 1);
    this.dirtyPaths.add(path);
    // Drop errors bound to the removed row; a full validate() re-indexes.
    this.errors = this.errors.filter((e) => !e.path.startsWith(`${path}.`));
    this.emit({ type: 'value-change', path, value: readPath(this.data, path) });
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
    const input =
      this.inputByPattern.get(nodeKeyOrPath) ??
      this.inputByPattern.get(toPattern(nodeKeyOrPath));
    if (input) {
      return (
        this.isNodeVisible(input.node) &&
        input.parents.every((parent) => this.isNodeVisible(parent))
      );
    }
    for (const entry of this.entries) {
      if (entry.node.kind === 'input' || entry.node.key !== nodeKeyOrPath) continue;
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

  /** Validates every visible input field (array rows included). */
  validate(): FieldError[] {
    const next: FieldError[] = [];
    for (const { node, path, parents } of this.inputEntries) {
      if (!this.isInputVisible(node, parents)) continue;
      for (const concrete of this.expandPattern(path)) {
        next.push(...this.runFieldValidators(node, concrete));
      }
    }
    this.errors = next;
    this.emit({ type: 'validation', errors: [...next] });
    return [...next];
  }

  /** Re-validates one field (concrete row paths accepted), patching in place. */
  validateField(path: string): FieldError[] {
    const entry = this.inputByPattern.get(toPattern(path));
    if (!entry) return [];
    const fieldErrors = this.isInputVisible(entry.node, entry.parents)
      ? this.runFieldValidators(entry.node, path)
      : [];
    this.errors = [...this.errors.filter((e) => e.path !== path), ...fieldErrors];
    this.emit({ type: 'validation', errors: this.getErrors() });
    return fieldErrors;
  }

  /**
   * Validates only the visible inputs inside one container, patching the
   * error list in place. Used for per-step validation in wizard forms.
   * Accepts the container's data path; falls back to key matching so layout
   * containers (which have no own path) remain addressable.
   */
  validateContainer(containerKeyOrPath: string): FieldError[] {
    const container = this.entries.find(
      (entry) =>
        entry.node.kind === 'container' &&
        (entry.path === containerKeyOrPath || entry.node.key === containerKeyOrPath) &&
        // Prefer an exact path match; key match only when paths don't collide.
        (entry.path === containerKeyOrPath ||
          !this.entries.some(
            (other) => other !== entry && other.node.kind === 'container' &&
              other.path === containerKeyOrPath,
          )),
    );
    const target = container?.node;
    const inside: Array<{ node: InputField; path: string; parents: FieldNode[] }> = [];
    for (const entry of this.inputEntries) {
      if (target && entry.parents.includes(target)) {
        inside.push(entry);
      }
    }
    const stepErrors: FieldError[] = [];
    const stepPaths = new Set<string>();
    for (const { node, path, parents } of inside) {
      for (const concrete of this.expandPattern(path)) stepPaths.add(concrete);
      if (!this.isInputVisible(node, parents)) continue;
      for (const concrete of this.expandPattern(path)) {
        stepErrors.push(...this.runFieldValidators(node, concrete));
      }
    }
    this.errors = [
      ...this.errors.filter((e) => !stepPaths.has(e.path)),
      ...stepErrors,
    ];
    this.emit({ type: 'validation', errors: this.getErrors() });
    return stepErrors;
  }

  /**
   * Validates and, when valid, returns the data ready for submission.
   * Values of hidden fields are stripped when `settings.clearOnHide`.
   */
  submit(): SubmitResult {
    const errors = this.validate();
    const data = this.getData();
    if (this.schema.settings?.clearOnHide) {
      for (const { node, path, parents } of this.inputEntries) {
        if (this.isInputVisible(node, parents)) continue;
        for (const concrete of this.expandPattern(path)) deletePath(data, concrete);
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
    for (const entry of this.entries) {
      if (entry.path.includes('*')) continue; // row defaults are applied per row
      if (entry.node.kind === 'input' && entry.node.defaultValue !== undefined) {
        writePath(data, entry.path, cloneDeep(entry.node.defaultValue));
      } else if (entry.node.kind === 'container' && entry.node.dataScope === 'array') {
        writePath(data, entry.path, cloneDeep(entry.node.defaultRows ?? [{}]));
      }
    }
    if (seed) mergeDeep(data, cloneDeep(seed));
    return data;
  }

  /** Default row for an `array` container, from its template children. */
  private buildRowDefaults(path: string): Record<string, unknown> {
    const row: Record<string, unknown> = {};
    for (const entry of this.entries) {
      if (
        entry.node.kind !== 'container' ||
        entry.node.dataScope !== 'array' ||
        entry.path !== toPattern(path)
      ) {
        continue;
      }
      const template: FormSchema = { version: 1, fields: entry.node.children };
      for (const child of collectInputs(template)) {
        if (child.path.includes('*')) continue;
        if (child.node.defaultValue !== undefined) {
          writePath(row, child.path, cloneDeep(child.node.defaultValue));
        }
      }
      break;
    }
    return row;
  }

  /** Expands `*` segments of a path pattern against the current data. */
  private expandPattern(pattern: string): string[] {
    if (!pattern.includes('*')) return [pattern];
    let paths: string[] = [''];
    for (const part of pattern.split('.')) {
      if (part === '*') {
        const next: string[] = [];
        for (const prefix of paths) {
          const value = readPath(this.data, prefix);
          const length = Array.isArray(value) ? value.length : 0;
          for (let i = 0; i < length; i++) {
            next.push(prefix ? `${prefix}.${i}` : String(i));
          }
        }
        paths = next;
      } else {
        paths = paths.map((prefix) => (prefix ? `${prefix}.${part}` : part));
      }
    }
    return paths;
  }
}

/** Replaces numeric path segments with `*` to match template patterns. */
function toPattern(path: string): string {
  return path
    .split('.')
    .map((part) => (/^\d+$/.test(part) ? '*' : part))
    .join('.');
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
  let cursor: Record<string, unknown> = data;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i]!;
    const next = cursor[part];
    if (next === null || typeof next !== 'object') {
      // Create an array when the next segment is a row index.
      cursor[part] = /^\d+$/.test(parts[i + 1]!) ? [] : {};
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
