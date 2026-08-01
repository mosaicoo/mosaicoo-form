import { describe, expect, it } from 'vitest';
import { applyMask, maskValue, stripMask } from './mask.js';

describe('input masks', () => {
  it('formats digits through a CPF-style mask', () => {
    expect(applyMask('12345678901', '000.000.000-00')).toBe('123.456.789-01');
    expect(applyMask('123', '000.000.000-00')).toBe('123');
    expect(applyMask('1234', '000.000.000-00')).toBe('123.4');
  });

  it('handles phone masks with literals up front', () => {
    expect(applyMask('21999990001', '(00) 00000-0000')).toBe('(21) 99999-0001');
  });

  it('supports letters and alphanumerics', () => {
    expect(applyMask('abc1234', 'AAA-0000')).toBe('abc-1234');
    expect(applyMask('a1b2', 'SS.SS')).toBe('a1.b2');
  });

  it('ignores characters the slot rejects', () => {
    expect(applyMask('12a34b567', '000-000')).toBe('123-456');
  });

  it('strips masks back to raw characters', () => {
    expect(stripMask('123.456.789-01', '000.000.000-00')).toBe('12345678901');
    expect(stripMask('(21) 99999-0001', '(00) 00000-0000')).toBe('21999990001');
  });

  it('maskValue normalizes both raw and masked input', () => {
    expect(maskValue('12345678901', '000.000.000-00')).toEqual({
      masked: '123.456.789-01',
      raw: '12345678901',
    });
    expect(maskValue('123.456', '000.000.000-00')).toEqual({
      masked: '123.456',
      raw: '123456',
    });
  });
});
