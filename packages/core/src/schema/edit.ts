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

/** Inserts `node` so it ends up at `path`. */
export function insertNode(schema: FormSchema, path: NodePath, node: FieldNode): FormSchema {
  const { parent, index } = parentOf(path);
  return rewrite(schema, parent, (nodes) => {
    const next = [...nodes];
    next.splice(Math.max(0, Math.min(index, next.length)), 0, node);
    return next;
  });
}

export function removeNode(schema: FormSchema, path: NodePath): FormSchema {
  const { parent, index } = parentOf(path);
  return rewrite(schema, parent, (nodes) => nodes.filter((_, i) => i !== index));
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
export function moveNode(schema: FormSchema, from: NodePath, to: NodePath): FormSchema {
  const node = getNodeAt(schema, from);
  if (!node) return schema;
  return insertNode(removeNode(schema, from), to, node);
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
