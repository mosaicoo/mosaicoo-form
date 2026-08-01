import type { FormSchema } from '../schema/types.js';

/**
 * Importers convert form definitions from other ecosystems into the
 * Mosaicoo Form schema. They are pluggable: the engine only depends on this
 * contract, and each source format ships as its own importer.
 */

export interface ImportWarning {
  /** Machine-readable code, e.g. `unknown-type`, `unsupported-feature`. */
  code: string;
  /** Human-readable explanation. */
  message: string;
  /** Source-side locator (key/path of the offending definition), if any. */
  source?: string;
}

export interface ImportResult {
  schema: FormSchema;
  /** Non-fatal degradations applied during conversion. */
  warnings: ImportWarning[];
}

export interface FormImporter {
  /** Unique importer id, e.g. `legacy`. */
  readonly id: string;
  /** Cheap structural sniff — used to auto-select an importer. */
  canImport(input: unknown): boolean;
  /** Converts the input. Throws `ImportError` only on unusable input. */
  import(input: unknown): ImportResult;
}

export class ImportError extends Error {
  constructor(
    message: string,
    readonly importerId?: string,
  ) {
    super(message);
    this.name = 'ImportError';
  }
}

/**
 * Runs the first importer whose `canImport` accepts the input.
 * Inputs that already look like a Mosaicoo Form schema pass through as-is —
 * including their JSON-string form, since hosts usually persist strings.
 */
export function importForm(
  input: unknown,
  importers: FormImporter[],
): ImportResult {
  if (isFormSchema(input)) {
    return { schema: input, warnings: [] };
  }
  if (typeof input === 'string') {
    try {
      const parsed: unknown = JSON.parse(input);
      if (isFormSchema(parsed)) {
        return { schema: parsed, warnings: [] };
      }
    } catch {
      /* not JSON — importers may still recognize it */
    }
  }
  for (const importer of importers) {
    if (importer.canImport(input)) return importer.import(input);
  }
  throw new ImportError('No importer recognized the given form definition.');
}

export function isFormSchema(input: unknown): input is FormSchema {
  return (
    typeof input === 'object' &&
    input !== null &&
    (input as FormSchema).version === 1 &&
    Array.isArray((input as FormSchema).fields)
  );
}
