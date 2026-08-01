// Schema model
export type {
  BaseField,
  Condition,
  ContainerField,
  FieldDataType,
  FieldKind,
  FieldNode,
  FieldOption,
  FileConstraints,
  FormatSpec,
  FormSchema,
  FormSettings,
  InputField,
  NumberFormatSpec,
  OptionsProviderFn,
  OptionsProviderRegistry,
  OptionsRequest,
  OptionsSource,
  RemoteOptionsFetcher,
  SchemaStore,
  StaticField,
  SubmissionContext,
  SubmissionHandlerFn,
  ValidatorSpec,
} from './schema/types.js';
export { collectInputs, findByPath, walkSchema, type WalkEntry } from './schema/walk.js';
export {
  isValidSchema,
  validateSchema,
  type SchemaDiagnostic,
} from './schema/validate-schema.js';
export {
  CURRENT_SCHEMA_VERSION,
  migrateSchema,
  SchemaVersionError,
  type MigrationResult,
} from './schema/migrate.js';
export {
  duplicateNode,
  generateKey,
  getNodeAt,
  insertNode,
  moveNode,
  parentOf,
  removeNode,
  updateNode,
  type NodePath,
} from './schema/edit.js';

// Engine
export {
  createFormEngine,
  evaluateCondition,
  evaluateConditionWith,
  FormEngine,
  type EngineEvent,
  type EngineOptions,
  type SubmitResult,
} from './state/engine.js';

// Expressions (safe — never eval)
export {
  checkExpression,
  compileExpression,
  evaluateExpression,
  ExpressionError,
  makeDataResolver,
  type CompiledExpression,
  type PathResolver,
} from './expression/expression.js';

// Formatting
export { applyMask, maskValue, stripMask } from './util/mask.js';
export { formatNumber, parseNumber } from './util/number-format.js';

// Validation
export {
  defaultMessageResolver,
  isEmptyValue,
  validateFieldValue,
  type CustomValidatorFn,
  type FieldError,
  type MessageResolver,
  type ValidatorRegistry,
} from './validation/validate.js';

// Interop
export {
  ImportError,
  importForm,
  isFormSchema,
  type FormImporter,
  type ImportResult,
  type ImportWarning,
} from './interop/importer.js';
export { createLegacyImporter, LegacyImporter } from './interop/legacy/legacy-importer.js';
export { exportLegacyForm, exportLegacyFormJson } from './interop/legacy/legacy-exporter.js';
