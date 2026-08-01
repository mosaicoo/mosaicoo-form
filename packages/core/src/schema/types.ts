/**
 * Mosaicoo Form — schema model.
 *
 * A `FormSchema` is a plain, serializable description of a form: an ordered
 * tree of field nodes plus form-level settings. It carries no behavior — the
 * engine (`state/`) and the validators (`validation/`) interpret it.
 */

/** Discriminates the three structural families of nodes. */
export type FieldKind = 'input' | 'container' | 'static';

/** Primitive shape of the value an input field produces. */
export type FieldDataType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'date'
  | 'object'
  | 'array';

/** Option entry for choice-based fields (select, radio, checkbox group…). */
export interface FieldOption {
  label: string;
  value: string | number | boolean;
}

/**
 * Dynamic source for a choice field's options — the declarative replacement
 * for script-populated lists. `remote` fetches a URL returning an array;
 * `provider` calls a named function the HOST registers (authenticated APIs,
 * caching, tenant-aware catalogs). The engine never evaluates stored code.
 */
export type OptionsSource =
  | {
      type: 'remote';
      url: string;
      labelKey?: string;
      valueKey?: string;
      /** Re-resolve when this data path changes (`data` = any change). */
      refreshOn?: string;
    }
  | {
      type: 'provider';
      name: string;
      args?: Record<string, unknown>;
      /** Re-resolve when this data path changes (`data` = any change). */
      refreshOn?: string;
    };

/** Request handed to a host-registered options provider. */
export interface OptionsRequest {
  field: InputField;
  path: string;
  /** Snapshot of the form data at resolution time. */
  data: Record<string, unknown>;
  args?: Record<string, unknown>;
}

export type OptionsProviderFn = (
  request: OptionsRequest,
) => Promise<FieldOption[]> | FieldOption[];

/** Named providers the host supplies to resolve `provider` options sources. */
export type OptionsProviderRegistry = Record<string, OptionsProviderFn>;

/**
 * Host-supplied transport for `remote` options sources. Lets the host apply
 * its own authentication, base URLs, caching and error policy — the library
 * never owns HTTP concerns. Must resolve to the raw response body (JSON).
 */
export type RemoteOptionsFetcher = (url: string) => Promise<unknown>;

/** Declarative validation rule attached to an input field. */
export type ValidatorSpec =
  | { type: 'required'; message?: string }
  | { type: 'minLength'; value: number; message?: string }
  | { type: 'maxLength'; value: number; message?: string }
  | { type: 'pattern'; value: string; message?: string }
  | { type: 'min'; value: number; message?: string }
  | { type: 'max'; value: number; message?: string }
  | { type: 'email'; message?: string }
  | { type: 'custom'; name: string; args?: Record<string, unknown>; message?: string };

/**
 * Conditional visibility rule.
 *
 * `show: true` means "show when the condition matches" (hide otherwise);
 * `show: false` inverts it. `field` is the data path of the field the
 * condition observes.
 */
export interface Condition {
  show: boolean;
  op: 'eq' | 'neq';
  field: string;
  value: unknown;
}

/** Members shared by every node in the tree. */
export interface BaseField {
  /**
   * Node identifier. For input fields this is also the data key the value is
   * written to (dot-joined with ancestor group keys to form the data path).
   */
  key: string;
  /** Field type id, e.g. `text`, `select`, `panel`. Drives rendering. */
  type: string;
  label?: string;
  description?: string;
  tooltip?: string;
  /** Statically hidden (never rendered, never validated). */
  hidden?: boolean;
  disabled?: boolean;
  /** Conditional visibility evaluated against the current form data. */
  conditional?: Condition;
  /**
   * Open bag for type-specific presentation props (rows, prefix, currency…)
   * and for importers to preserve source details that have no first-class
   * member yet. Never interpreted by the engine itself.
   */
  props?: Record<string, unknown>;
}

/** A value-producing field. */
export interface InputField extends BaseField {
  kind: 'input';
  dataType: FieldDataType;
  placeholder?: string;
  defaultValue?: unknown;
  /** Choice list for select/radio/checkbox-group style fields. */
  options?: FieldOption[];
  /** Dynamic options source; when resolved, takes precedence over `options`. */
  optionsSource?: OptionsSource;
  /** Accepts multiple values (renders/collects an array). */
  multiple?: boolean;
  validators?: ValidatorSpec[];
}

/**
 * A grouping node.
 *
 * Layout containers (`panel`, `fieldset`, `columns`…) do not affect the data
 * shape: children write to the same data scope as the container itself.
 * Setting `dataScope: 'nested'` (type `group`) nests children values under
 * this node's `key`; `dataScope: 'array'` (type `datagrid`) collects an
 * array of rows, `children` acting as the row template.
 */
export interface ContainerField extends BaseField {
  kind: 'container';
  dataScope: 'inherit' | 'nested' | 'array';
  children: FieldNode[];
  /** Initial rows for `array` containers (defaults to one empty row). */
  defaultRows?: Array<Record<string, unknown>>;
  /**
   * Optional column layout: indexes into `children` per column with a
   * relative width (out of 12). When present, renderers lay children out in
   * columns; the flat `children` order remains the source of truth.
   */
  columns?: Array<{ width: number; children: number[] }>;
}

/** A non-input node: static content, headings, rich text. */
export interface StaticField extends BaseField {
  kind: 'static';
  /** Sanitized-at-render HTML or plain text content. */
  content?: string;
}

export type FieldNode = InputField | ContainerField | StaticField;

/** Form-level settings. */
export interface FormSettings {
  /** Presentation mode. `wizard` renders top-level containers as steps. */
  display?: 'form' | 'wizard';
  /** Clear the value of a field from the data when it becomes hidden. */
  clearOnHide?: boolean;
}

/** Root document. */
export interface FormSchema {
  /** Schema model version, for forward migrations. */
  version: 1;
  id?: string;
  name?: string;
  title?: string;
  settings?: FormSettings;
  fields: FieldNode[];
}
