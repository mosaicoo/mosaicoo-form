import { describe, expect, it } from 'vitest';
import type { FormSchema } from './types.js';
import { collectInputs, findByPath } from './walk.js';

const schema: FormSchema = {
  version: 1,
  fields: [
    { kind: 'input', key: 'name', type: 'text', dataType: 'string' },
    {
      kind: 'container',
      key: 'main',
      type: 'panel',
      dataScope: 'inherit',
      children: [
        { kind: 'input', key: 'age', type: 'number', dataType: 'number' },
        {
          kind: 'container',
          key: 'address',
          type: 'group',
          dataScope: 'nested',
          children: [
            { kind: 'input', key: 'city', type: 'text', dataType: 'string' },
            {
              kind: 'container',
              key: 'geo',
              type: 'group',
              dataScope: 'nested',
              children: [
                { kind: 'input', key: 'lat', type: 'number', dataType: 'number' },
              ],
            },
          ],
        },
      ],
    },
    { kind: 'static', key: 'note', type: 'content', content: '<p>hi</p>' },
  ],
};

describe('collectInputs', () => {
  it('resolves data paths through layout and nested containers', () => {
    const paths = collectInputs(schema).map((e) => e.path);
    expect(paths).toEqual(['name', 'age', 'address.city', 'address.geo.lat']);
  });

  it('records parents for visibility chaining', () => {
    const lat = collectInputs(schema).find((e) => e.path === 'address.geo.lat')!;
    expect(lat.parents.map((p) => p.key)).toEqual(['main', 'address', 'geo']);
  });
});

describe('findByPath', () => {
  it('finds inputs by data path and containers by key', () => {
    expect(findByPath(schema, 'address.city')?.node.key).toBe('city');
    expect(findByPath(schema, 'main')?.node.type).toBe('panel');
    expect(findByPath(schema, 'nope')).toBeUndefined();
  });
});
