import type { ContainerField, FieldNode, FormSchema } from './types.js';
import { cloneDeep } from '../util/clone.js';

/**
 * Pure, immutable editing operations over a schema tree.
 *
 * Every operation returns a NEW schema sharing untouched branches — the
 * building blocks for designers, programmatic form generation and undo/redo
 * (a history of schema snapshots stays cheap because structure is shared).
 */

/** Position of a node in the tree: indices through `fields`/`children`. */
export type NodePath = number[];

export function getNodeAt(schema: FormSchema, path: NodePath): FieldNode | undefined {
  let nodes: FieldNode[] = schema.fields;
  let node: FieldNode | undefined;
  for (const index of path) {
    node = nodes[index];
    if (!node) return undefined;
    nodes = node.kind === 'container' ? node.children : [];
  }
  return node;
}

/** Parent path + index helpers. */
export function parentOf(path: NodePath): { parent: NodePath; index: number } {
  return { parent: path.slice(0, -1), index: path[path.length - 1] ?? 0 };
}

/** Options accepted by insert/move operations. */
export interface InsertOptions {
  /**
   * Target column when the parent is a `columns` container. Defaults to the
   * column that already holds that position (or the last one).
   */
  column?: number;
}

/** Inserts `node` so it ends up at `path`. */
export function insertNode(
  schema: FormSchema,
  path: NodePath,
  node: FieldNode,
  options?: InsertOptions,
): FormSchema {
  const { parent, index } = parentOf(path);
  const withNode = rewrite(schema, parent, (nodes) => {
    const next = [...nodes];
    next.splice(Math.max(0, Math.min(index, next.length)), 0, node);
    return next;
  });
  // A columns container also maps positions to columns — keep it in sync so
  // the schema never ends up with dangling indices.
  return remapColumns(withNode, parent, (columns) =>
    columnsAfterInsert(columns, index, options?.column),
  );
}

export function removeNode(schema: FormSchema, path: NodePath): FormSchema {
  const { parent, index } = parentOf(path);
  const withoutNode = rewrite(schema, parent, (nodes) => nodes.filter((_, i) => i !== index));
  return remapColumns(withoutNode, parent, (columns) => columnsAfterRemove(columns, index));
}

/**
 * Replaces members of the node at `path` (shallow merge; `kind` never
 * changes). Passing `undefined` for a member removes it.
 */
export function updateNode(
  schema: FormSchema,
  path: NodePath,
  patch: Partial<FieldNode>,
): FormSchema {
  const { parent, index } = parentOf(path);
  return rewrite(schema, parent, (nodes) =>
    nodes.map((node, i) => {
      if (i !== index) return node;
      const merged = { ...node, ...patch, kind: node.kind } as Record<string, unknown>;
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined) delete merged[key];
      }
      return merged as unknown as FieldNode;
    }),
  );
}

/**
 * Moves a node. `to` addresses the tree AFTER the removal — for a move
 * within the same parent, pass the desired final index.
 */
export function moveNode(
  schema: FormSchema,
  from: NodePath,
  to: NodePath,
  options?: InsertOptions,
): FormSchema {
  const node = getNodeAt(schema, from);
  if (!node) return schema;
  return insertNode(removeNode(schema, from), to, node, options);
}

/** Deep-copies the node at `path` right after itself, regenerating keys. */
export function duplicateNode(schema: FormSchema, path: NodePath): FormSchema {
  const node = getNodeAt(schema, path);
  if (!node) return schema;
  const taken = collectKeys(schema);
  const copy = cloneDeep(node);
  rekey(copy, taken);
  const { parent, index } = parentOf(path);
  return insertNode(schema, [...parent, index + 1], copy);
}

/** Unique key from a base name (`text`, `text-2`, `text-3`, …). */
export function generateKey(schema: FormSchema, base: string): string {
  const taken = collectKeys(schema);
  return uniqueKey(base, taken);
}

// ── internals ─────────────────────────────────────────────────────────────

/** Rebuilds the sibling list at `parentPath` through `change`, cloning the
 *  container chain along the way (untouched branches are shared). */
function rewrite(
  schema: FormSchema,
  parentPath: NodePath,
  change: (nodes: FieldNode[]) => FieldNode[],
): FormSchema {
  function rebuild(nodes: FieldNode[], depth: number): FieldNode[] {
    if (depth === parentPath.length) return change(nodes);
    const index = parentPath[depth]!;
    return nodes.map((node, i) => {
      if (i !== index || node.kind !== 'container') return node;
      return { ...node, children: rebuild(node.children, depth + 1) } as ContainerField;
    });
  }
  return { ...schema, fields: rebuild(schema.fields, 0) };
}

type ColumnMap = NonNullable<ContainerField['columns']>;

/** Applies `change` to the `columns` map of the container at `path`. */
function remapColumns(
  schema: FormSchema,
  path: NodePath,
  change: (columns: ColumnMap) => ColumnMap,
): FormSchema {
  if (path.length === 0) return schema;
  const container = getNodeAt(schema, path);
  if (!container || container.kind !== 'container' || !container.columns) return schema;
  const { parent, index } = parentOf(path);
  return rewrite(schema, parent, (nodes) =>
    nodes.map((node, i) =>
      i === index && node.kind === 'container' && node.columns
        ? ({ ...node, columns: change(node.columns) } as ContainerField)
        : node,
    ),
  );
}

/** Shifts positions after an insert and registers the new one in a column. */
function columnsAfterInsert(
  columns: ColumnMap,
  index: number,
  targetColumn?: number,
): ColumnMap {
  // The column that already owned this position keeps it (the new node lands
  // exactly where the user dropped it); otherwise the last column takes it.
  const owner =
    targetColumn ??
    columns.findIndex((column) => column.children.includes(index));
  const resolved = owner >= 0 && owner < columns.length ? owner : columns.length - 1;
  return columns.map((column, columnIndex) => {
    const shifted = column.children.map((child) => (child >= index ? child + 1 : child));
    if (columnIndex !== resolved) return { ...column, children: shifted };
    return { ...column, children: [...shifted, index].sort((a, b) => a - b) };
  });
}

/** Drops the removed position and pulls the following ones back. */
function columnsAfterRemove(columns: ColumnMap, index: number): ColumnMap {
  return columns.map((column) => ({
    ...column,
    children: column.children
      .filter((child) => child !== index)
      .map((child) => (child > index ? child - 1 : child)),
  }));
}

function collectKeys(schema: FormSchema): Set<string> {
  const keys = new Set<string>();
  const visit = (nodes: FieldNode[]) => {
    for (const node of nodes) {
      keys.add(node.key);
      if (node.kind === 'container') visit(node.children);
    }
  };
  visit(schema.fields);
  return keys;
}

function uniqueKey(base: string, taken: Set<string>): string {
  const stem = base.replace(/-\d+$/, '') || 'field';
  let candidate = taken.has(stem) ? '' : stem;
  for (let n = 2; !candidate; n++) {
    if (!taken.has(`${stem}-${n}`)) candidate = `${stem}-${n}`;
  }
  taken.add(candidate);
  return candidate;
}

function rekey(node: FieldNode, taken: Set<string>): void {
  node.key = uniqueKey(node.key, taken);
  if (node.kind === 'container') {
    for (const child of node.children) rekey(child, taken);
  }
}
