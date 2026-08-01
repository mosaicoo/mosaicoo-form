/**
 * Interop entry point (`@mosaicoo/form-core/interop`).
 *
 * Importers/exporters live behind their own subpath so runtimes that only
 * execute native schemas don't need to carry conversion code. The root entry
 * still re-exports everything for convenience.
 */
export {
  ImportError,
  importForm,
  isFormSchema,
  type FormImporter,
  type ImportResult,
  type ImportWarning,
} from './importer.js';
export { createLegacyImporter, LegacyImporter } from './legacy/legacy-importer.js';
export { exportLegacyForm, exportLegacyFormJson } from './legacy/legacy-exporter.js';
