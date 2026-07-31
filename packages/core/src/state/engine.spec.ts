import { describe, expect, it } from 'vitest';
import type { FormSchema } from '../schema/types';
import { createFormEngine } from './engine';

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

  it('resolves default messages with label placeholders', () => {
    const engine = createFormEngine(schema);
    const errors = engine.validate();
    const email = errors.find((e) => e.path === 'email');
    expect(email?.message).toBe('Email is required');
  });
});
