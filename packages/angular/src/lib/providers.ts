import {
  InjectionToken,
  makeEnvironmentProviders,
  type EnvironmentProviders,
  type Provider,
  type Type,
} from '@angular/core';
import type { FormEngine, InputField, RemoteOptionsFetcher } from '@mosaicoo/form-core';

/**
 * Extension surface of the renderer.
 *
 * Hosts extend or replace field rendering by registering components per field
 * `type` — new types (signature, rating, references…) plug in, and built-in
 * types can be overridden (e.g. a design-system adapter swapping the native
 * select for its own). The registry is DI-scoped: different areas of an app
 * can provide different catalogs.
 */

/**
 * Contract of a registered field component. Implementations receive these
 * values as signal inputs with the SAME names (`field`, `engine`, `path`,
 * `tick`) and interact with the form exclusively through the engine —
 * `engine.getValue(path)` / `engine.setValue(path, value)` /
 * `engine.markTouched(path)` — so validation, conditionals and events keep
 * working with no extra wiring.
 */
export interface MformFieldComponent {
  field: () => InputField;
  engine: () => FormEngine;
  path: () => string;
  /** Bumped on every engine event; read it to stay in sync. */
  tick: () => number;
  /** Rendering mode of the surrounding form (optional input). */
  mode?: () => 'edit' | 'readonly' | 'disabled';
}

/** Map of field `type` → component implementing {@link MformFieldComponent}. */
export type FieldComponentMap = Record<string, Type<unknown>>;

/** Multi-provider token: maps merge, later providers win on conflicts. */
export const MFORM_FIELD_COMPONENTS = new InjectionToken<FieldComponentMap[]>(
  'MFORM_FIELD_COMPONENTS',
);

/**
 * Transport used for `optionsSource: { type: 'remote' }` fields. Register it
 * to route those requests through the host's HTTP stack (authentication,
 * base URLs, caching). Without it, a plain `fetch` is used.
 */
export const MFORM_REMOTE_FETCHER = new InjectionToken<RemoteOptionsFetcher>(
  'MFORM_REMOTE_FETCHER',
);

/** Reference the host returns after uploading one file. */
export interface UploadedFileRef {
  name: string;
  id?: string;
  url?: string;
  size?: number;
  [extra: string]: unknown;
}

/**
 * Host-owned file upload: receives each selected file, delivers it wherever
 * the host decides (API, bucket, queue) and returns the reference stored in
 * the form data. Without it, `file` fields keep only file names.
 */
export type FileUploadFn = (
  file: File,
  context: { field: InputField; path: string },
) => Promise<UploadedFileRef>;

export const MFORM_UPLOAD = new InjectionToken<FileUploadFn>('MFORM_UPLOAD');

export interface MosaicooFormConfig {
  /** Custom/override field components, keyed by field `type`. */
  components?: FieldComponentMap;
  /** Host transport for remote options sources. */
  remoteFetcher?: RemoteOptionsFetcher;
  /** Host-owned file upload for `file` fields. */
  uploadFiles?: FileUploadFn;
}

/**
 * Registers renderer extensions at any injector level:
 *
 * ```ts
 * bootstrapApplication(App, {
 *   providers: [
 *     provideMosaicooForm({
 *       components: { signature: SignatureFieldComponent },
 *       remoteFetcher: (url) => authenticatedGet(url),
 *     }),
 *   ],
 * });
 * ```
 */
export function provideMosaicooForm(config: MosaicooFormConfig): EnvironmentProviders {
  const providers: Provider[] = [];
  if (config.components) {
    providers.push({ provide: MFORM_FIELD_COMPONENTS, useValue: config.components, multi: true });
  }
  if (config.remoteFetcher) {
    providers.push({ provide: MFORM_REMOTE_FETCHER, useValue: config.remoteFetcher });
  }
  if (config.uploadFiles) {
    providers.push({ provide: MFORM_UPLOAD, useValue: config.uploadFiles });
  }
  return makeEnvironmentProviders(providers);
}
