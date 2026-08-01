import type { FieldNode, FormSchema, InputField } from './types.js';

/**
 * A node paired with its data path (dot notation, group scopes applied).
 * Inside `array` containers, paths carry a `*` segment per array level
 * (`grid.*.name`) — a *pattern* to be expanded against the runtime data.
 */
export interface WalkEntry {
  node: FieldNode;
  /** Data path of the node. For layout containers, the path of their scope. */
  path: string;
  parents: FieldNode[];
}

function joinPath(scope: string, key: string): string {
  return scope ? `${scope}.${key}` : key;
}

/**
 * Depth-first traversal of a schema, yielding every node with its resolved
 * data path. Layout containers pass their scope through; `nested` containers
 * push their key onto the scope.
 */
export function* walkSchema(schema: FormSchema): Generator<WalkEntry> {
  yield* walkNodes(schema.fields, '', []);
}

function* walkNodes(
  nodes: FieldNode[],
  scope: string,
  parents: FieldNode[],
): Generator<WalkEntry> {
  for (const node of nodes) {
    if (node.kind === 'input') {
      yield { node, path: joinPath(scope, node.key), parents };
    } else if (node.kind === 'container') {
      const ownPath = joinPath(scope, node.key);
      const childScope =
        node.dataScope === 'nested'
          ? ownPath
          : node.dataScope === 'array'
            ? `${ownPath}.*`
            : scope;
      yield {
        node,
        path: node.dataScope === 'inherit' ? scope : ownPath,
        parents,
      };
      yield* walkNodes(node.children, childScope, [...parents, node]);
    } else {
      yield { node, path: scope, parents };
    }
  }
}

/** Every input field of the schema with its data path. */
export function collectInputs(
  schema: FormSchema,
): Array<{ node: InputField; path: string; parents: FieldNode[] }> {
  const out: Array<{ node: InputField; path: string; parents: FieldNode[] }> = [];
  for (const entry of walkSchema(schema)) {
    if (entry.node.kind === 'input') {
      out.push({ node: entry.node, path: entry.path, parents: entry.parents });
    }
  }
  return out;
}

/** Find a node by its data path (inputs) or key (containers/static). */
export function findByPath(
  schema: FormSchema,
  path: string,
): WalkEntry | undefined {
  for (const entry of walkSchema(schema)) {
    if (entry.node.kind === 'input' && entry.path === path) return entry;
    if (entry.node.kind !== 'input' && entry.node.key === path) return entry;
  }
  return undefined;
}
