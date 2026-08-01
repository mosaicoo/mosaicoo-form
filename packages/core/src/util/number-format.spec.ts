import { describe, expect, it } from 'vitest';
import { formatNumber, parseNumber } from './number-format.js';

const brl = { locale: 'pt-BR', style: 'currency', currency: 'BRL' } as const;
const percent = { locale: 'pt-BR', style: 'percent' } as const;

describe('number formatting', () => {
  it('formats currency for a locale', () => {
    // non-breaking spaces vary by ICU build — compare the meaningful parts
    const text = formatNumber(1234.5, brl);
    expect(text).toContain('R$');
    expect(text).toContain('1.234,50');
  });

  it('formats decimals and percentages', () => {
    expect(formatNumber(0.25, percent)).toContain('25');
    expect(formatNumber(1234.567, { locale: 'pt-BR', maximumFractionDigits: 2 })).toBe('1.234,57');
    expect(formatNumber(1234.5, { locale: 'en-US', style: 'decimal' })).toBe('1,234.5');
  });

  it('passes through empty and non-numeric values', () => {
    expect(formatNumber(null, brl)).toBe('');
    expect(formatNumber('', brl)).toBe('');
    expect(formatNumber('abc', brl)).toBe('abc');
  });

  it('degrades to the raw number on an invalid spec', () => {
    expect(formatNumber(10, { style: 'currency' })).toBe('10');
  });

  it('parses input using the locale separators', () => {
    expect(parseNumber('1.234,56', brl)).toBe(1234.56);
    expect(parseNumber('R$ 1.234,56', brl)).toBe(1234.56);
    expect(parseNumber('1,234.56', { locale: 'en-US' })).toBe(1234.56);
    expect(parseNumber('42')).toBe(42);
    expect(parseNumber('-7,5', brl)).toBe(-7.5);
  });

  it('returns undefined for blank input', () => {
    expect(parseNumber('', brl)).toBeUndefined();
    expect(parseNumber('   ')).toBeUndefined();
  });
});
