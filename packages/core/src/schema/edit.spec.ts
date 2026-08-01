import { describe, expect, it } from 'vitest';
import type { ContainerField, FormSchema, InputField } from './types.js';
import {
  duplicateNode,
  generateKey,
  getNodeAt,
  insertNode,
  moveNode,
  removeNode,
  updateNode,
} from './edit.js';

const base: FormSchema = {
  version: 1,
  fields: [
    { kind: 'input', key: 'name', type: 'text', dataType: 'string' },
    {
      kind: 'container',
      key: 'panel',
      type: 'panel',
      dataScope: 'inherit',
      children: [
        { kind: 'input', key: 'a', type: 'text', dataType: 'string' },
        { kind: 'input', key: 'b', type: 'text', dataType: 'string' },
      ],
    },
  ],
};

describe('schema edit operations', () => {
  it('reads nodes by path', () => {
    expect(getNodeAt(base, [0])?.key).toBe('name');
    expect(getNodeAt(base, [1, 1])?.key).toBe('b');
    expect(getNodeAt(base, [9])).toBeUndefined();
  });

  it('inserts immutably, sharing untouched branches', () => {
    const node: InputField = { kind: 'input', key: 'x', type: 'text', dataType: 'string' };
    const next = insertNode(base, [1, 1], node);
    expect((next.fields[1] as ContainerField).children.map((c) => c.key)).toEqual(['a', 'x', 'b']);
    // original untouched; unrelated branch shared by reference
    expect((base.fields[1] as ContainerField).children).toHaveLength(2);
    expect(next.fields[0]).toBe(base.fields[0]);
  });

  it('removes and updates by path', () => {
    const removed = removeNode(base, [1, 0]);
    expect((removed.fields[1] as ContainerField).children.map((c) => c.key)).toEqual(['b']);

    const updated = updateNode(base, [0], { label: 'Nome', placeholder: undefined });
    expect(updated.fields[0]).toMatchObject({ key: 'name', label: 'Nome' });
    expect(base.fields[0]).not.toHaveProperty('label');
  });

  it('never lets a patch change the node kind', () => {
    const próx = updateNode(base, [0], { kind: 'container' } as never);
    expect(próx.fields[0]!.kind).toBe('input');
  });

  it('moves nodes across parents (post-removal addressing)', () => {
    const next = moveNode(base, [1, 0], [0]);
    expect(next.fields.map((f) => f.key)).toEqual(['a', 'name', 'panel']);
    expect((next.fields[2] as ContainerField).children.map((c) => c.key)).toEqual(['b']);
  });

  it('duplicates with regenerated unique keys, deep', () => {
    const next = duplicateNode(base, [1]);
    expect(next.fields.map((f) => f.key)).toEqual(['name', 'panel', 'panel-2']);
    const copy = next.fields[2] as ContainerField;
    expect(copy.children.map((c) => c.key)).toEqual(['a-2', 'b-2']);
    // fonte intacta
    expect((next.fields[1] as ContainerField).children.map((c) => c.key)).toEqual(['a', 'b']);
  });

  it('generates unique keys from a base name', () => {
    expect(generateKey(base, 'email')).toBe('email');
    expect(generateKey(base, 'name')).toBe('name-2');
  });
});
