import { describe, expect, it } from 'vitest';
import { checkExpression, compileExpression, evaluateExpression } from './expression.js';

const data = {
  price: 100,
  qty: 3,
  status: 'ok',
  active: true,
  customer: { name: 'Ada', vip: false },
  items: [
    { qty: 2, value: 10 },
    { qty: 1, value: 5 },
  ],
  tags: ['a', 'b'],
};

const ev = (source: string) => evaluateExpression(source, data);

describe('expression language', () => {
  it('evaluates arithmetic with precedence and parentheses', () => {
    expect(ev('price * qty')).toBe(300);
    expect(ev('2 + 3 * 4')).toBe(14);
    expect(ev('(2 + 3) * 4')).toBe(20);
    expect(ev('10 % 3')).toBe(1);
    expect(ev('-price + 1')).toBe(-99);
  });

  it('evaluates comparisons and logic', () => {
    expect(ev("status == 'ok' && qty > 2")).toBe(true);
    expect(ev("status != 'ok' || customer.vip")).toBe(false);
    expect(ev('!customer.vip')).toBe(true);
    expect(ev('qty >= 3')).toBe(true);
  });

  it('resolves nested paths and treats missing paths as null', () => {
    expect(ev("customer.name == 'Ada'")).toBe(true);
    expect(ev('missing.path == null')).toBe(true);
    expect(ev('missing.path + 5')).toBe(5); // null coerces to 0 in arithmetic
  });

  it('fans out over arrays with * and aggregates', () => {
    expect(ev('sum(items.*.qty)')).toBe(3);
    expect(ev('sum(items.*.value)')).toBe(15);
    expect(ev('avg(items.*.value)')).toBe(7.5);
    expect(ev('len(items.*.qty)')).toBe(2);
    expect(ev('min(items.*.value)')).toBe(5);
  });

  it('supports the function whitelist', () => {
    expect(ev("if(qty > 1, 'many', 'one')")).toBe('many');
    expect(ev('round(10 / 3, 2)')).toBe(3.33);
    expect(ev("concat(customer.name, ' - ', status)")).toBe('Ada - ok');
    expect(ev("contains(tags, 'a')")).toBe(true);
    expect(ev('empty(missing.path)')).toBe(true);
    expect(ev("number('12') + 1")).toBe(13);
    expect(ev('string(qty)')).toBe('3');
  });

  it('concatenates when either side is a string', () => {
    expect(ev("'total: ' + price")).toBe('total: 100');
  });

  it('degrades division by zero to null instead of Infinity', () => {
    expect(ev('price / 0')).toBe(null);
  });

  it('rejects unknown functions, bad syntax and prototype access', () => {
    expect(checkExpression('hack()')?.message).toContain('Unknown function');
    expect(checkExpression('1 +')).not.toBeNull();
    expect(checkExpression('(1 + 2')).not.toBeNull();
    expect(checkExpression('a b')).not.toBeNull();
    expect(ev('constructor.constructor')).toBe(null);
    expect(ev('customer.__proto__')).toBe(null);
  });

  it('enforces size limits', () => {
    expect(checkExpression('1 + '.repeat(400) + '1')).not.toBeNull();
    expect(() => compileExpression('x'.repeat(2000))).toThrow();
  });

  it('caches compilation and resolves through a custom resolver', () => {
    const compiled = compileExpression('a + b');
    expect(compiled((path) => (path === 'a' ? 1 : 2))).toBe(3);
    expect(compileExpression('a + b')).toBe(compiled);
  });
});
