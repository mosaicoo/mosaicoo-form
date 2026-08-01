import type { Condition, FieldNode, FormSchema, InputField } from '../schema/types.js';
import { collectInputs, walkSchema, type WalkEntry } from '../schema/walk.js';
import { cloneDeep } from '../util/clone.js';
import {
  compileExpression,
  evaluateExpression,
  makeDataResolver,
  type CompiledExpression,
} from '../expression/expression.js';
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
  | { type: 'pending'; path: string; pending: boolean }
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

  /** Calculated fields: pattern path + compiled expression (bad ones skip). */
  private readonly calculated: Array<{ path: string; expr: CompiledExpression }> = [];
  /** Fields whose async validation is in flight. */
  private readonly pendingPaths = new Set<string>();
  private readonly asyncSeq = new Map<string, number>();

  constructor(schema: FormSchema, options: EngineOptions = {}) {
    this.schema = schema;
    this.options = options;
    this.entries = [...walkSchema(schema)];
    this.inputEntries = this.entries
      .filter((e): e is WalkEntry & { node: InputField } => e.node.kind === 'input')
      .map((e) => ({ node: e.node, path: e.path, parents: e.parents }));
    this.inputByPattern = new Map(this.inputEntries.map((e) => [e.path, e]));
    for (const entry of this.inputEntries) {
      if (!entry.node.calculate) continue;
      try {
        this.calculated.push({ path: entry.path, expr: compileExpression(entry.node.calculate) });
      } catch {
        /* invalid expressions are reported by validateSchema, not at runtime */
      }
    }
    this.data = this.buildInitialData(options.initialData);
    this.recalculate();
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
    this.recalculate();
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
    this.recalculate();
    this.emit({ type: 'value-change', path, value: readPath(this.data, path) });
  }

  removeRow(path: string, index: number): void {
    const current = readPath(this.data, path);
    if (!Array.isArray(current) || index < 0 || index >= current.length) return;
    current.splice(index, 1);
    this.dirtyPaths.add(path);
    // Drop errors bound to the removed row; a full validate() re-indexes.
    this.errors = this.errors.filter((e) => !e.path.startsWith(`${path}.`));
    this.recalculate();
    this.emit({ type: 'value-change', path, value: readPath(this.data, path) });
  }

  reset(data?: Record<string, unknown>): void {
    this.data = data ? this.buildInitialData(data) : cloneDeep(this.initialData);
    this.recalculate();
    this.touchedPaths.clear();
    this.dirtyPaths.clear();
    this.errors = [];
    this.emit({ type: 'reset' });
  }

  /**
   * Draft support: `snapshot()` captures the current data; `restore()` loads
   * it back as a clean baseline (touched/dirty/errors cleared). Where drafts
   * live — localStorage, API, database — is the host's decision.
   */
  snapshot(): Record<string, unknown> {
    return this.getData();
  }

  restore(snapshot: Record<string, unknown>): void {
    this.reset(snapshot);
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
      // Concrete row paths make the condition resolve row-local values first.
      return this.isInputVisible(input.node, input.parents, nodeKeyOrPath);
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

  /**
   * Visibility of a single node. When `concretePath` addresses a row
   * (`items.0.qty`), the condition resolves paths from the innermost row
   * outwards — `qty` means THIS row's value, exactly like `calculate`.
   */
  private isNodeVisible(node: FieldNode, concretePath?: string): boolean {
    if (node.hidden) return false;
    if (!node.conditional) return true;
    const resolve =
      concretePath && /\.\d+(\.|$)/.test(concretePath)
        ? this.scopedResolver(concretePath)
        : makeDataResolver(this.data);
    return evaluateConditionWith(node.conditional, resolve);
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
      // Visibility is evaluated PER ROW: a field may be required in one row
      // and hidden in another.
      for (const concrete of this.expandPattern(path)) {
        if (!this.isInputVisible(node, parents, concrete)) continue;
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
    const fieldErrors = this.isInputVisible(entry.node, entry.parents, path)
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
      for (const concrete of this.expandPattern(path)) {
        stepPaths.add(concrete);
        if (!this.isInputVisible(node, parents, concrete)) continue;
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
   * `validateContainer` including ASYNC validators — resolves once every rule
   * of the step has settled. Wizards use it so "Next" never advances past a
   * server-side check that is still running (or about to fail).
   */
  async validateContainerAsync(containerKeyOrPath: string): Promise<FieldError[]> {
    const paths = this.containerPaths(containerKeyOrPath);
    await Promise.all(paths.map((path) => this.validateFieldAsync(path)));
    return this.errors.filter((error) => paths.includes(error.path));
  }

  /** Concrete, currently visible input paths inside a container. */
  private containerPaths(containerKeyOrPath: string): string[] {
    const container = this.entries.find(
      (entry) =>
        entry.node.kind === 'container' &&
        (entry.path === containerKeyOrPath || entry.node.key === containerKeyOrPath),
    );
    const target = container?.node;
    if (!target) return [];
    const paths: string[] = [];
    for (const { node, path, parents } of this.inputEntries) {
      if (!parents.includes(target)) continue;
      for (const concrete of this.expandPattern(path)) {
        if (this.isInputVisible(node, parents, concrete)) paths.push(concrete);
      }
    }
    return paths;
  }

  /** Whether async validation is in flight (for a path, or anywhere). */
  isPending(path?: string): boolean {
    return path ? this.pendingPaths.has(path) : this.pendingPaths.size > 0;
  }

  /**
   * Validates one field including ASYNC custom validators. Sync errors apply
   * immediately; async results patch in when they resolve (stale responses
   * are discarded). Emits `pending` events around the async window.
   */
  validateFieldAsync(path: string): Promise<FieldError[]> {
    const entry = this.inputByPattern.get(toPattern(path));
    if (!entry) return Promise.resolve([]);
    if (!this.isInputVisible(entry.node, entry.parents, path)) {
      this.errors = this.errors.filter((e) => e.path !== path);
      this.emit({ type: 'validation', errors: this.getErrors() });
      return Promise.resolve([]);
    }
    const resolve = this.options.messages ?? defaultMessageResolver;
    const asyncChecks: Array<Promise<FieldError | null>> = [];
    const sync = validateFieldValue(entry.node, path, readPath(this.data, path), this.data, {
      registry: this.options.validators,
      messages: resolve,
      onAsync: (spec, result) => {
        asyncChecks.push(
          result
            .then((outcome) =>
              outcome === true
                ? null
                : {
                    path,
                    rule: `custom:${spec.name}`,
                    message:
                      typeof outcome === 'string'
                        ? outcome
                        : resolve(`custom:${spec.name}`, entry.node, spec),
                  },
            )
            .catch(() => null), // a failing service never blocks the user
        );
      },
    });
    this.errors = [...this.errors.filter((e) => e.path !== path), ...sync];
    this.emit({ type: 'validation', errors: this.getErrors() });
    if (asyncChecks.length === 0) return Promise.resolve(sync);

    const seq = (this.asyncSeq.get(path) ?? 0) + 1;
    this.asyncSeq.set(path, seq);
    this.pendingPaths.add(path);
    this.emit({ type: 'pending', path, pending: true });
    return Promise.all(asyncChecks).then((results) => {
      if (this.asyncSeq.get(path) !== seq) return this.getFieldErrors(path);
      this.pendingPaths.delete(path);
      this.emit({ type: 'pending', path, pending: false });
      const asyncErrors = results.filter((error): error is FieldError => error !== null);
      this.errors = [...this.errors.filter((e) => e.path !== path), ...sync, ...asyncErrors];
      this.emit({ type: 'validation', errors: this.getErrors() });
      return [...sync, ...asyncErrors];
    });
  }

  /** `submit()` including async validators — resolves when everything settled. */
  async submitAsync(): Promise<SubmitResult> {
    this.errors = [];
    const paths: string[] = [];
    for (const { node, path, parents } of this.inputEntries) {
      for (const concrete of this.expandPattern(path)) {
        if (this.isInputVisible(node, parents, concrete)) paths.push(concrete);
      }
    }
    await Promise.all(paths.map((path) => this.validateFieldAsync(path)));
    const errors = this.getErrors();
    const data = this.getData();
    if (this.schema.settings?.clearOnHide) {
      for (const { node, path, parents } of this.inputEntries) {
        for (const concrete of this.expandPattern(path)) {
          if (!this.isInputVisible(node, parents, concrete)) deletePath(data, concrete);
        }
      }
    }
    return { ok: errors.length === 0, data, errors };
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
        for (const concrete of this.expandPattern(path)) {
          if (!this.isInputVisible(node, parents, concrete)) deletePath(data, concrete);
        }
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

  private isInputVisible(
    node: InputField,
    parents: FieldNode[],
    concretePath?: string,
  ): boolean {
    return (
      this.isNodeVisible(node, concretePath) &&
      parents.every((p) => this.isNodeVisible(p, concretePath))
    );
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

  /**
   * Recomputes calculated fields (row-local paths resolve first inside
   * array rows). Chained calculations settle within a few passes.
   */
  private recalculate(): void {
    if (this.calculated.length === 0) return;
    for (let pass = 0; pass < 3; pass++) {
      let changed = false;
      for (const calc of this.calculated) {
        for (const concrete of this.expandPattern(calc.path)) {
          const next = calc.expr(this.scopedResolver(concrete));
          const current = readPath(this.data, concrete);
          if (!Object.is(current, next)) {
            writePath(this.data, concrete, next);
            changed = true;
            this.emit({ type: 'value-change', path: concrete, value: next });
          }
        }
      }
      if (!changed) break;
    }
  }

  /** Resolver for expressions at `concretePath`: innermost row wins, then root. */
  private scopedResolver(concretePath: string): (path: string) => unknown {
    const segments = concretePath.split('.');
    const scopes: Array<Record<string, unknown>> = [];
    for (let i = segments.length - 1; i > 0; i--) {
      if (!/^\d+$/.test(segments[i]!)) continue;
      const row = readPath(this.data, segments.slice(0, i + 1).join('.'));
      if (row !== null && typeof row === 'object' && !Array.isArray(row)) {
        scopes.push(row as Record<string, unknown>);
      }
    }
    scopes.push(this.data);
    const resolvers = scopes.map((scope) => makeDataResolver(scope));
    return (path) => {
      for (const resolve of resolvers) {
        const value = resolve(path);
        if (value !== null) return value;
      }
      return null;
    };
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
  return evaluateConditionWith(condition, makeDataResolver(data));
}

/**
 * Condition evaluation against a custom path resolver — used by the engine to
 * make conditions inside repeatable rows resolve row-local paths first
 * (`qty` means THIS row's qty), falling back to the form root.
 */
export function evaluateConditionWith(
  condition: Condition,
  resolve: (path: string) => unknown,
): boolean {
  if ('expression' in condition) {
    let matches: boolean;
    try {
      matches = Boolean(compileExpression(condition.expression)(resolve));
    } catch {
      matches = true; // a broken expression must never hide data silently
    }
    return condition.show ? matches : !matches;
  }
  const observed = resolve(condition.field);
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
