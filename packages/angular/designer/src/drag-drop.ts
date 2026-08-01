import type { NodePath } from '@mosaicoo/form-core';

/**
 * Drop-target identity shared by the canvas and the node components.
 * A target is a position in a parent's children list, optionally bound to a
 * column of a `columns` container.
 */
export interface DropTarget {
  path: NodePath;
  /** Column index when the parent lays children out in columns. */
  column?: number;
}

export function dropId(target: DropTarget): string {
  return target.column === undefined
    ? target.path.join('.')
    : `${target.path.join('.')}@${target.column}`;
}
