import type { FormSchema } from './types.js';

/**
 * Schema versioning.
 *
 * Persisted definitions outlive library releases. When the schema model
 * evolves, a migration step is registered here and `migrateSchema` upgrades
 * older documents on load — hosts never rewrite stored forms by hand.
 */

export const CURRENT_SCHEMA_VERSION = 1;

export class SchemaVersionError extends Error {
  constructor(
    message: string,
    readonly version: unknown,
  ) {
    super(message);
    this.name = 'SchemaVersionError';
  }
}

/** One upgrade step: transforms a document from `from` to `from + 1`. */
interface Migration {
  from: number;
  migrate(schema: Record<string, unknown>): Record<string, unknown>;
}

/**
 * Registered upgrade steps, oldest first. Empty while version 1 is current;
 * when version 2 lands, a `{ from: 1, migrate }` entry preserves every
 * document already stored by hosts.
 */
const MIGRATIONS: Migration[] = [];

export interface MigrationResult {
  schema: FormSchema;
  /** Versions the document passed through, e.g. `[1, 2]` (empty if current). */
  applied: number[];
}

/**
 * Brings a schema document to `CURRENT_SCHEMA_VERSION`.
 *
 * - already current → returned as-is;
 * - older → upgraded through the registered migration chain;
 * - newer or unversioned → `SchemaVersionError` (never guess semantics).
 */
export function migrateSchema(input: unknown): MigrationResult {
  if (typeof input !== 'object' || input === null) {
    throw new SchemaVersionError('Schema document must be an object.', undefined);
  }
  const version = (input as { version?: unknown }).version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new SchemaVersionError(`Schema has no valid integer version (got ${String(version)}).`, version);
  }
  if (version > CURRENT_SCHEMA_VERSION) {
    throw new SchemaVersionError(
      `Schema version ${version} is newer than the supported ${CURRENT_SCHEMA_VERSION} — upgrade the library.`,
      version,
    );
  }
  if (version === CURRENT_SCHEMA_VERSION) {
    return { schema: input as FormSchema, applied: [] };
  }

  let document = input as Record<string, unknown>;
  const applied: number[] = [];
  for (let v = version; v < CURRENT_SCHEMA_VERSION; v++) {
    const step = MIGRATIONS.find((m) => m.from === v);
    if (!step) {
      throw new SchemaVersionError(
        `No migration registered from schema version ${v}.`,
        version,
      );
    }
    document = { ...step.migrate(document), version: v + 1 };
    applied.push(v + 1);
  }
  return { schema: document as unknown as FormSchema, applied };
}
