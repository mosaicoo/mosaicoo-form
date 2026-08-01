import type { FieldNode } from '@mosaicoo/form-core';

/**
 * Reusable blocks: a named node subtree (an address group, a payment panel,
 * a compliance section) that can be dropped into any form. Blocks are plain
 * schema fragments — serializable, portable and free of runtime state.
 *
 * The designer keeps them locally by default; hosts that want blocks shared
 * across users bind `[blocks]` and persist `(blocksChanged)` themselves.
 */

export interface FormBlock {
  id: string;
  label: string;
  /** Schema subtree; keys are regenerated on insert to stay unique. */
  node: FieldNode;
}

const STORAGE_KEY = 'mform-designer-blocks';

export function loadBlocks(storage: Storage | null): FormBlock[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as FormBlock[]) : [];
  } catch {
    return [];
  }
}

export function saveBlocks(storage: Storage | null, blocks: FormBlock[]): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(blocks));
  } catch {
    /* storage unavailable — blocks stay in memory for this session */
  }
}
