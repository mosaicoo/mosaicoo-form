/**
 * Deep clone for form data values (JSON-like structures plus Date).
 * Kept dependency- and host-global-free so the core runs anywhere.
 */
export function cloneDeep<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return new Date(value.getTime()) as T;
  if (Array.isArray(value)) return value.map((item) => cloneDeep(item)) as T;
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    out[key] = cloneDeep(entry);
  }
  return out as T;
}
