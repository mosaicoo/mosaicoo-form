import { describe, expect, it } from 'vitest';
import type { FormSchema } from '../schema/types.js';
import { createFormEngine } from './engine.js';

const schema: FormSchema = {
  version: 1,
  name: 'contact',
  settings: { clearOnHide: true },
  fields: [
    {
      kind: 'input',
      key: 'firstName',
      type: 'text',
      label: 'First name',
      dataType: 'string',
      defaultValue: 'Ada',
      validators: [{ type: 'required' }, { type: 'minLength', value: 2 }],
    },
    {
      kind: 'input',
      key: 'email',
      type: 'email',
      label: 'Email',
      dataType: 'string',
      validators: [{ type: 'required' }, { type: 'email' }],
    },
    {
      kind: 'input',
      key: 'contactByPhone',
      type: 'checkbox',
      label: 'Contact me by phone',
      dataType: 'boolean',
      defaultValue: false,
    },
    {
      kind: 'input',
      key: 'phone',
      type: 'text',
      label: 'Phone',
      dataType: 'string',
      conditional: { show: true, op: 'eq', field: 'contactByPhone', value: true },
      validators: [{ type: 'required' }],
    },
    {
      kind: 'container',
      key: 'address',
      type: 'group',
      dataScope: 'nested',
      children: [
        {
          kind: 'input',
          key: 'city',
          type: 'text',
          label: 'City',
          dataType: 'string',
        },
      ],
    },
  ],
};

describe('FormEngine', () => {
  it('seeds defaults and reads/writes nested paths', () => {
    const engine = createFormEngine(schema);
    expect(engine.getValue('firstName')).toBe('Ada');
    engine.setValue('address.city', 'Lisbon');
    expect(engine.getValue('address.city')).toBe('Lisbon');
    expect(engine.getData()).toMatchObject({
      firstName: 'Ada',
      address: { city: 'Lisbon' },
    });
  });

  it('merges initial data over defaults', () => {
    const engine = createFormEngine(schema, {
      initialData: { firstName: 'Grace', address: { city: 'Porto' } },
    });
    expect(engine.getValue('firstName')).toBe('Grace');
    expect(engine.getValue('address.city')).toBe('Porto');
    expect(engine.getValue('contactByPhone')).toBe(false);
  });

  it('tracks touched and dirty state', () => {
    const engine = createFormEngine(schema);
    expect(engine.isDirty()).toBe(false);
    engine.setValue('email', 'a@b.co');
    engine.markTouched('email');
    expect(engine.isDirty('email')).toBe(true);
    expect(engine.isTouched('email')).toBe(true);
    expect(engine.isTouched('firstName')).toBe(false);
  });

  it('evaluates conditional visibility from data', () => {
    const engine = createFormEngine(schema);
    expect(engine.isVisible('phone')).toBe(false);
    engine.setValue('contactByPhone', true);
    expect(engine.isVisible('phone')).toBe(true);
  });

  it('skips validation of hidden fields', () => {
    const engine = createFormEngine(schema, {
      initialData: { email: 'a@b.co' },
    });
    // phone is required but hidden — must not produce an error
    expect(engine.validate()).toEqual([]);
    engine.setValue('contactByPhone', true);
    const errors = engine.validate();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ path: 'phone', rule: 'required' });
  });

  it('clears an error once the user fixes the value', () => {
    const engine = createFormEngine(schema);
    engine.validate();
    expect(engine.getFieldErrors('email')).toHaveLength(1);
    engine.setValue('email', 'ada@lovelace.dev');
    expect(engine.getFieldErrors('email')).toEqual([]);
  });

  it('submit strips hidden values when clearOnHide is set', () => {
    const engine = createFormEngine(schema, {
      initialData: { email: 'a@b.co', phone: '999' },
    });
    const result = engine.submit();
    expect(result.ok).toBe(true);
    expect(result.data).not.toHaveProperty('phone');
  });

  it('emits events on change, touch, validation and reset', () => {
    const engine = createFormEngine(schema);
    const events: string[] = [];
    engine.subscribe((e) => events.push(e.type));
    engine.setValue('firstName', 'Lin');
    engine.markTouched('firstName');
    engine.validate();
    engine.reset();
    expect(events).toEqual(['value-change', 'touched', 'validation', 'reset']);
    expect(engine.getValue('firstName')).toBe('Ada');
    expect(engine.isDirty()).toBe(false);
  });

  it('handles array containers: rows, defaults, validation and removal', () => {
    const gridSchema: FormSchema = {
      version: 1,
      fields: [
        {
          kind: 'container',
          key: 'contacts',
          type: 'datagrid',
          dataScope: 'array',
          children: [
            {
              kind: 'input',
              key: 'name',
              type: 'text',
              label: 'Name',
              dataType: 'string',
              defaultValue: 'N/A',
              validators: [{ type: 'required' }, { type: 'minLength', value: 3 }],
            },
          ],
        },
      ],
    };
    const engine = createFormEngine(gridSchema);

    // starts with one empty row; template default is applied on addRow
    expect(engine.getValue('contacts')).toEqual([{}]);
    engine.addRow('contacts');
    expect(engine.getValue('contacts.1.name')).toBe('N/A');

    engine.setValue('contacts.0.name', 'Jo');
    const errors = engine.validate();
    expect(errors.map((e) => `${e.path}:${e.rule}`)).toEqual(['contacts.0.name:minLength']);

    // fixing via concrete-path validation clears the row error
    engine.setValue('contacts.0.name', 'John');
    expect(engine.getFieldErrors('contacts.0.name')).toEqual([]);

    engine.removeRow('contacts', 1);
    expect(engine.getValue('contacts')).toEqual([{ name: 'John' }]);
    expect(engine.validate()).toEqual([]);
  });

  it('seeds defaultRows for array containers', () => {
    const gridSchema: FormSchema = {
      version: 1,
      fields: [
        {
          kind: 'container',
          key: 'items',
          type: 'datagrid',
          dataScope: 'array',
          defaultRows: [{ sku: 'A-1' }, { sku: 'B-2' }],
          children: [
            { kind: 'input', key: 'sku', type: 'text', dataType: 'string' },
          ],
        },
      ],
    };
    const engine = createFormEngine(gridSchema);
    expect(engine.getValue('items')).toEqual([{ sku: 'A-1' }, { sku: 'B-2' }]);
  });

  it('validateContainer validates only the fields inside one container', () => {
    const wizardSchema: FormSchema = {
      version: 1,
      settings: { display: 'wizard' },
      fields: [
        {
          kind: 'container',
          key: 'step1',
          type: 'panel',
          dataScope: 'inherit',
          label: 'Passo 1',
          children: [
            {
              kind: 'input',
              key: 'a',
              type: 'text',
              label: 'A',
              dataType: 'string',
              validators: [{ type: 'required' }],
            },
          ],
        },
        {
          kind: 'container',
          key: 'step2',
          type: 'panel',
          dataScope: 'inherit',
          label: 'Passo 2',
          children: [
            {
              kind: 'input',
              key: 'b',
              type: 'text',
              label: 'B',
              dataType: 'string',
              validators: [{ type: 'required' }],
            },
          ],
        },
      ],
    };
    const engine = createFormEngine(wizardSchema);

    // step 1 invalid; step 2 untouched (no error registered for b)
    const step1Errors = engine.validateContainer('step1');
    expect(step1Errors.map((e) => e.path)).toEqual(['a']);
    expect(engine.getFieldErrors('b')).toEqual([]);

    engine.setValue('a', 'ok');
    expect(engine.validateContainer('step1')).toEqual([]);
    expect(engine.validateContainer('step2').map((e) => e.path)).toEqual(['b']);
  });

  it('recomputes calculated fields, row-scoped inside datagrids', () => {
    const calcSchema: FormSchema = {
      version: 1,
      fields: [
        {
          kind: 'container',
          key: 'items',
          type: 'datagrid',
          dataScope: 'array',
          children: [
            { kind: 'input', key: 'qty', type: 'number', dataType: 'number' },
            { kind: 'input', key: 'price', type: 'number', dataType: 'number' },
            {
              kind: 'input', key: 'total', type: 'currency', dataType: 'number',
              calculate: 'qty * price',
            },
          ],
        },
        {
          kind: 'input', key: 'grandTotal', type: 'currency', dataType: 'number',
          calculate: 'sum(items.*.total)',
        },
      ],
    };
    const engine = createFormEngine(calcSchema);
    engine.setValue('items.0.qty', 2);
    engine.setValue('items.0.price', 50);
    expect(engine.getValue('items.0.total')).toBe(100);
    expect(engine.getValue('grandTotal')).toBe(100);

    engine.addRow('items', { qty: 1, price: 30 });
    expect(engine.getValue('items.1.total')).toBe(30);
    expect(engine.getValue('grandTotal')).toBe(130);

    engine.removeRow('items', 0);
    expect(engine.getValue('grandTotal')).toBe(30);
  });

  it('resolves conditions inside rows against the ROW, not the root', () => {
    const rowSchema: FormSchema = {
      version: 1,
      fields: [
        { kind: 'input', key: 'category', type: 'text', dataType: 'string', defaultValue: 'root' },
        {
          kind: 'container', key: 'items', type: 'datagrid', dataScope: 'array',
          children: [
            { kind: 'input', key: 'category', type: 'text', dataType: 'string' },
            {
              kind: 'input', key: 'detail', type: 'text', dataType: 'string',
              conditional: { show: true, op: 'eq', field: 'category', value: 'special' },
              validators: [{ type: 'required' }],
            },
            {
              kind: 'input', key: 'note', type: 'text', dataType: 'string',
              conditional: { show: true, expression: "category == 'special'" },
            },
          ],
        },
      ],
    };
    const engine = createFormEngine(rowSchema);
    engine.addRow('items');
    engine.setValue('items.0.category', 'special');
    engine.setValue('items.1.category', 'regular');

    // simple and expression conditions both read the row's own `category`
    expect(engine.isVisible('items.0.detail')).toBe(true);
    expect(engine.isVisible('items.1.detail')).toBe(false);
    expect(engine.isVisible('items.0.note')).toBe(true);
    expect(engine.isVisible('items.1.note')).toBe(false);

    // required only applies to the row where the field is visible
    const errors = engine.validate();
    expect(errors.map((e) => e.path)).toEqual(['items.0.detail']);
  });

  it('applies length rules to arrays (files, tags, multi-select)', () => {
    const arraySchema: FormSchema = {
      version: 1,
      fields: [{
        kind: 'input', key: 'fotos', type: 'file', label: 'Fotos', dataType: 'array',
        validators: [{ type: 'maxLength', value: 2 }],
      }],
    };
    const engine = createFormEngine(arraySchema, { initialData: { fotos: ['a', 'b', 'c'] } });
    expect(engine.validate().map((e) => e.rule)).toEqual(['maxLength']);
    engine.setValue('fotos', ['a']);
    expect(engine.validate()).toEqual([]);
  });

  it('evaluates expression conditions for visibility', () => {
    const exprSchema: FormSchema = {
      version: 1,
      fields: [
        { kind: 'input', key: 'qty', type: 'number', dataType: 'number', defaultValue: 0 },
        {
          kind: 'input', key: 'bulk', type: 'text', dataType: 'string',
          conditional: { show: true, expression: 'qty >= 10' },
        },
      ],
    };
    const engine = createFormEngine(exprSchema);
    expect(engine.isVisible('bulk')).toBe(false);
    engine.setValue('qty', 12);
    expect(engine.isVisible('bulk')).toBe(true);
  });

  it('runs async custom validators with pending events and stale discard', async () => {
    const asyncSchema: FormSchema = {
      version: 1,
      fields: [
        {
          kind: 'input', key: 'code', type: 'text', dataType: 'string',
          validators: [{ type: 'custom', name: 'unique' }],
        },
      ],
    };
    let resolveCheck!: (ok: boolean) => void;
    const engine = createFormEngine(asyncSchema, {
      validators: {
        unique: () => new Promise<boolean>((resolve) => { resolveCheck = resolve; }),
      },
    });
    const events: string[] = [];
    engine.subscribe((e) => { if (e.type === 'pending') events.push(`${e.path}:${e.pending}`); });

    engine.setValue('code', 'X1');
    const pending = engine.validateFieldAsync('code');
    expect(engine.isPending('code')).toBe(true);
    resolveCheck(false);
    const errors = await pending;
    expect(errors).toContainEqual(expect.objectContaining({ rule: 'custom:unique' }));
    expect(engine.isPending('code')).toBe(false);
    expect(events).toEqual(['code:true', 'code:false']);
  });

  it('submitAsync settles async validators before resolving', async () => {
    const asyncSchema: FormSchema = {
      version: 1,
      fields: [
        {
          kind: 'input', key: 'code', type: 'text', dataType: 'string',
          validators: [{ type: 'required' }, { type: 'custom', name: 'unique' }],
        },
      ],
    };
    const engine = createFormEngine(asyncSchema, {
      validators: { unique: async (value) => value === 'free' || 'Code already used' },
      initialData: { code: 'taken' },
    });
    const bad = await engine.submitAsync();
    expect(bad.ok).toBe(false);
    expect(bad.errors[0]?.message).toBe('Code already used');

    engine.setValue('code', 'free');
    const good = await engine.submitAsync();
    expect(good.ok).toBe(true);
  });

  it('validateContainerAsync settles async rules of one step only', async () => {
    const wizardSchema: FormSchema = {
      version: 1,
      settings: { display: 'wizard' },
      fields: [
        {
          kind: 'container', key: 'passo1', type: 'panel', dataScope: 'inherit',
          children: [{
            kind: 'input', key: 'code', type: 'text', label: 'Code', dataType: 'string',
            validators: [{ type: 'custom', name: 'unique' }],
          }],
        },
        {
          kind: 'container', key: 'passo2', type: 'panel', dataScope: 'inherit',
          children: [{
            kind: 'input', key: 'outro', type: 'text', label: 'Outro', dataType: 'string',
            validators: [{ type: 'required' }],
          }],
        },
      ],
    };
    const engine = createFormEngine(wizardSchema, {
      validators: { unique: async (value) => value !== 'taken' || 'Code in use' },
      initialData: { code: 'taken' },
    });

    const step1 = await engine.validateContainerAsync('passo1');
    expect(step1.map((e) => e.message)).toEqual(['Code in use']);
    // the other step's required field was NOT validated
    expect(engine.getFieldErrors('outro')).toEqual([]);

    engine.setValue('code', 'free');
    expect(await engine.validateContainerAsync('passo1')).toEqual([]);
  });

  it('snapshot/restore provide draft semantics', () => {
    const engine = createFormEngine(schema);
    engine.setValue('firstName', 'Grace');
    const draft = engine.snapshot();
    engine.setValue('firstName', 'Outra');
    engine.restore(draft);
    expect(engine.getValue('firstName')).toBe('Grace');
    expect(engine.isDirty()).toBe(false);
  });

  it('resolves default messages with label placeholders', () => {
    const engine = createFormEngine(schema);
    const errors = engine.validate();
    const email = errors.find((e) => e.path === 'email');
    expect(email?.message).toBe('Email is required');
  });
});
