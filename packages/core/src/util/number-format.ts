import type { NumberFormatSpec } from '../schema/types.js';

/**
 * Locale-aware number presentation. Formatting is a DISPLAY concern: the
 * value stored in the form data is always the plain number, so submissions
 * stay locale-independent.
 */

const cache = new Map<string, Intl.NumberFormat>();

function formatter(spec: NumberFormatSpec): Intl.NumberFormat | null {
  const key = JSON.stringify(spec);
  const cached = cache.get(key);
  if (cached) return cached;
  try {
    const { locale, ...options } = spec;
    const created = new Intl.NumberFormat(locale, options as Intl.NumberFormatOptions);
    cache.set(key, created);
    return created;
  } catch {
    return null; // invalid locale/currency degrades to the raw number
  }
}

/** Formats a numeric value for display; non-numbers pass through as text. */
export function formatNumber(value: unknown, spec: NumberFormatSpec): string {
  if (value === null || value === undefined || value === '') return '';
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return String(value);
  return formatter(spec)?.format(numeric) ?? String(numeric);
}

/**
 * Parses user input back to a number, tolerating the separators of the
 * configured locale (e.g. `1.234,56` in pt-BR) plus currency symbols.
 */
export function parseNumber(input: string, spec?: NumberFormatSpec): number | undefined {
  const trimmed = input.trim();
  if (trimmed === '') return undefined;

  let decimalSeparator = '.';
  if (spec) {
    const sample = formatter(spec)?.format(1.1) ?? '1.1';
    const match = /1(\D)1/.exec(sample);
    if (match?.[1]) decimalSeparator = match[1];
  }
  const groupSeparator = decimalSeparator === ',' ? '.' : ',';
  const normalized = trimmed
    .replace(/[^\d,.\-]/g, '')
    .split(groupSeparator)
    .join('')
    .replace(decimalSeparator, '.');
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : undefined;
}
