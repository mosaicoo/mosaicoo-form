import { describe, expect, it } from 'vitest';
import type { InputField } from '../schema/types.js';
import { isEmptyValue, validateFieldValue } from './validate.js';

function field(partial: Partial<InputField>): InputField {
  return {
    kind: 'input',
    key: 'f',
    type: 'text',
    label: 'Field',
    dataType: 'string',
    ...partial,
  };
}

describe('isEmptyValue', () => {
  it('detects empty primitives, arrays and choice maps', () => {
    expect(isEmptyValue(undefined)).toBe(true);
    expect(isEmptyValue(null)).toBe(true);
    expect(isEmptyValue('  ')).toBe(true);
    expect(isEmptyValue([])).toBe(true);
    expect(isEmptyValue({ a: false, b: null })).toBe(true);
    expect(isEmptyValue(0)).toBe(false);
    expect(isEmptyValue(false)).toBe(false);
    expect(isEmptyValue({ a: true })).toBe(false);
    expect(isEmptyValue(['x'])).toBe(false);
  });
});

describe('validateFieldValue', () => {
  it('applies required only to empty values', () => {
    const f = field({ validators: [{ type: 'required' }, { type: 'minLength', value: 3 }] });
    expect(validateFieldValue(f, 'f', '', {})).toMatchObject([{ rule: 'required' }]);
    expect(validateFieldValue(f, 'f', 'ab', {})).toMatchObject([{ rule: 'minLength' }]);
    expect(validateFieldValue(f, 'f', 'abc', {})).toEqual([]);
  });

  it('keeps optional fields optional', () => {
    const f = field({ validators: [{ type: 'email' }] });
    expect(validateFieldValue(f, 'f', '', {})).toEqual([]);
    expect(validateFieldValue(f, 'f', 'not-an-email', {})).toMatchObject([{ rule: 'email' }]);
  });

  it('validates numeric bounds', () => {
    const f = field({
      dataType: 'number',
      validators: [{ type: 'min', value: 1 }, { type: 'max', value: 10 }],
    });
    expect(validateFieldValue(f, 'f', 0, {})).toMatchObject([{ rule: 'min' }]);
    expect(validateFieldValue(f, 'f', 11, {})).toMatchObject([{ rule: 'max' }]);
    expect(validateFieldValue(f, 'f', 5, {})).toEqual([]);
  });

  it('uses custom messages when provided', () => {
    const f = field({
      validators: [{ type: 'pattern', value: '^[a-z]+$', message: 'Lowercase only' }],
    });
    expect(validateFieldValue(f, 'f', 'ABC', {})[0]?.message).toBe('Lowercase only');
  });

  it('ignores invalid regex patterns instead of throwing', () => {
    const f = field({ validators: [{ type: 'pattern', value: '([' }] });
    expect(validateFieldValue(f, 'f', 'anything', {})).toEqual([]);
  });

  it('runs registered custom validators and accepts string results as messages', () => {
    const f = field({ validators: [{ type: 'custom', name: 'even' }] });
    const registry = {
      even: (value: unknown) =>
        typeof value === 'number' && value % 2 === 0 ? true : 'Must be even',
    };
    expect(validateFieldValue(f, 'f', 3, {}, { registry })).toMatchObject([
      { rule: 'custom:even', message: 'Must be even' },
    ]);
    expect(validateFieldValue(f, 'f', 4, {}, { registry })).toEqual([]);
  });

  it('skips unknown custom validators silently', () => {
    const f = field({ validators: [{ type: 'custom', name: 'missing' }] });
    expect(validateFieldValue(f, 'f', 'x', {})).toEqual([]);
  });
});
