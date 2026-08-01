import { describe, expect, it } from 'vitest';
import type { FormSchema } from './types.js';
import { isValidSchema, validateSchema } from './validate-schema.js';
import { CURRENT_SCHEMA_VERSION, migrateSchema, SchemaVersionError } from './migrate.js';

const valid: FormSchema = {
  version: 1,
  fields: [
    {
      kind: 'input',
      key: 'name',
      type: 'text',
      dataType: 'string',
      validators: [{ type: 'required' }, { type: 'minLength', value: 3 }],
    },
    {
      kind: 'container',
      key: 'grid',
      type: 'datagrid',
      dataScope: 'array',
      children: [{ kind: 'input', key: 'qty', type: 'number', dataType: 'number' }],
    },
    {
      kind: 'input',
      key: 'extra',
      type: 'text',
      dataType: 'string',
      conditional: { show: true, op: 'eq', field: 'name', value: 'x' },
    },
  ],
};

describe('validateSchema', () => {
  it('accepts a well-formed schema', () => {
    expect(validateSchema(valid)).toEqual([]);
    expect(isValidSchema(valid)).toBe(true);
  });

  it('rejects non-object roots and missing fields', () => {
    expect(validateSchema(null)[0]).toMatchObject({ code: 'invalid-root' });
    expect(validateSchema({ version: 1 })).toContainEqual(
      expect.objectContaining({ code: 'invalid-fields' }),
    );
  });

  it('flags wrong version, kind, key, dataType and dataScope', () => {
    const diags = validateSchema({
      version: 99,
      fields: [
        { kind: 'weird', key: 'a', type: 't' },
        { kind: 'input', key: '', type: 'text', dataType: 'string' },
        { kind: 'input', key: 'b', type: 'text', dataType: 'nope' },
        { kind: 'container', key: 'c', type: 'panel', dataScope: 'nope', children: [] },
      ],
    });
    const codes = diags.map((d) => d.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        'unsupported-version', 'invalid-kind', 'missing-key', 'invalid-data-type', 'invalid-data-scope',
      ]),
    );
  });

  it('detects duplicate keys per data scope, allowing reuse across scopes', () => {
    const diags = validateSchema({
      version: 1,
      fields: [
        { kind: 'input', key: 'name', type: 'text', dataType: 'string' },
        { kind: 'input', key: 'name', type: 'text', dataType: 'string' },
        {
          kind: 'container', key: 'grid', type: 'datagrid', dataScope: 'array',
          children: [{ kind: 'input', key: 'name', type: 'text', dataType: 'string' }],
        },
      ],
    });
    expect(diags.filter((d) => d.code === 'duplicate-key')).toHaveLength(1);
  });

  it('flags out-of-range column indices and bad validators', () => {
    const diags = validateSchema({
      version: 1,
      fields: [
        {
          kind: 'container', key: 'cols', type: 'columns', dataScope: 'inherit',
          children: [{ kind: 'input', key: 'a', type: 'text', dataType: 'string' }],
          columns: [{ width: 6, children: [0, 5] }],
        },
        {
          kind: 'input', key: 'b', type: 'text', dataType: 'string',
          validators: [{ type: 'minLength' }, { type: 'made-up' }],
        },
      ],
    });
    const codes = diags.map((d) => d.code);
    expect(codes).toContain('invalid-column-index');
    expect(codes).toContain('invalid-validator-value');
    expect(codes).toContain('unknown-validator');
  });

  it('warns when a condition observes an unknown field', () => {
    const diags = validateSchema({
      version: 1,
      fields: [
        {
          kind: 'input', key: 'a', type: 'text', dataType: 'string',
          conditional: { show: true, op: 'eq', field: 'ghost', value: 1 },
        },
      ],
    });
    expect(diags).toContainEqual(
      expect.objectContaining({ code: 'unknown-condition-field', severity: 'warning' }),
    );
    expect(isValidSchema({ version: 1, fields: [] })).toBe(true);
  });
});

describe('migrateSchema', () => {
  it('passes current documents through untouched', () => {
    const result = migrateSchema(valid);
    expect(result.schema).toBe(valid);
    expect(result.applied).toEqual([]);
  });

  it('rejects newer and unversioned documents explicitly', () => {
    expect(() => migrateSchema({ version: CURRENT_SCHEMA_VERSION + 1, fields: [] }))
      .toThrow(SchemaVersionError);
    expect(() => migrateSchema({ fields: [] })).toThrow(SchemaVersionError);
    expect(() => migrateSchema('nope')).toThrow(SchemaVersionError);
  });
});
