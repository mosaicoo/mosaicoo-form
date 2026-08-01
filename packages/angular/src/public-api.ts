/*
 * Runtime entry point of @mosaicoo/form-angular.
 *
 * Architectural note: this primary entry stays runtime-only. Authoring
 * tooling (the visual designer) will ship as a SECONDARY entry point
 * (`@mosaicoo/form-angular/designer`) so applications that only render
 * forms never load authoring code — a requirement for federated hosts.
 */
export { FormRendererComponent } from './lib/form-renderer.component.js';
export { FormNodeComponent, type FormMode } from './lib/form-node.component.js';
export {
  MFORM_FIELD_COMPONENTS,
  MFORM_REMOTE_FETCHER,
  MFORM_UPLOAD,
  provideMosaicooForm,
  type FieldComponentMap,
  type FileUploadFn,
  type MformFieldComponent,
  type MosaicooFormConfig,
  type UploadedFileRef,
} from './lib/providers.js';
