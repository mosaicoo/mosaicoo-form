import type {
  Condition,
  ContainerField,
  FieldNode,
  FieldOption,
  FormSchema,
  InputField,
  StaticField,
  ValidatorSpec,
} from '../../schema/types.js';
import type { FormImporter, ImportResult, ImportWarning } from '../importer.js';
import { ImportError } from '../importer.js';

/**
 * Importer for the "legacy" JSON form definitions currently stored by the
 * platform (a components-tree dialect). Converts them into the Mosaicoo Form
 * schema, degrading gracefully: anything it cannot express becomes a
 * structured warning, never a hard failure.
 */

interface LegacyComponent {
  type?: string;
  key?: string;
  label?: string;
  title?: string;
  legend?: string;
  description?: string;
  tooltip?: string;
  placeholder?: string;
  defaultValue?: unknown;
  hidden?: boolean;
  disabled?: boolean;
  multiple?: boolean;
  input?: boolean;
  html?: string;
  content?: string;
  rows?: number;
  prefix?: string;
  suffix?: string;
  validate?: {
    required?: boolean;
    minLength?: number;
    maxLength?: number;
    pattern?: string;
    min?: number;
    max?: number;
    custom?: string;
    customMessage?: string;
    json?: unknown;
  };
  errorLabel?: string;
  properties?: Record<string, unknown>;
  /** Presentation hints used by host listings (showInTable, card fields…). */
  attributes?: Record<string, unknown>;
  conditional?: { show?: boolean | string | null; when?: string | null; eq?: unknown };
  customConditional?: string;
  customDefaultValue?: string;
  calculateValue?: string;
  dataSrc?: string;
  valueProperty?: string;
  refreshOn?: string;
  data?: {
    values?: Array<{ label?: string; value?: unknown }>;
    url?: string;
    custom?: string;
    json?: unknown;
  };
  values?: Array<{ label?: string; value?: unknown }>;
  components?: LegacyComponent[];
  columns?: Array<{ width?: number; components?: LegacyComponent[] }>;
  action?: string;
  [extra: string]: unknown;
}

interface LegacyForm {
  display?: string;
  title?: string;
  name?: string;
  components?: LegacyComponent[];
}

/** Maps legacy input types to Mosaicoo Form field types + data types. */
const INPUT_TYPE_MAP: Record<string, { type: string; dataType: InputField['dataType'] }> = {
  textfield: { type: 'text', dataType: 'string' },
  textarea: { type: 'textarea', dataType: 'string' },
  number: { type: 'number', dataType: 'number' },
  password: { type: 'password', dataType: 'string' },
  email: { type: 'email', dataType: 'string' },
  phoneNumber: { type: 'phone', dataType: 'string' },
  url: { type: 'url', dataType: 'string' },
  currency: { type: 'currency', dataType: 'number' },
  checkbox: { type: 'checkbox', dataType: 'boolean' },
  selectboxes: { type: 'checkbox-group', dataType: 'object' },
  select: { type: 'select', dataType: 'string' },
  radio: { type: 'radio', dataType: 'string' },
  datetime: { type: 'datetime', dataType: 'date' },
  day: { type: 'day', dataType: 'string' },
  time: { type: 'time', dataType: 'string' },
  hidden: { type: 'hidden', dataType: 'string' },
  tags: { type: 'tags', dataType: 'array' },
  file: { type: 'file', dataType: 'array' },
};

const LAYOUT_CONTAINERS = new Set(['panel', 'fieldset', 'well']);

export class LegacyImporter implements FormImporter {
  readonly id = 'legacy';

  canImport(input: unknown): boolean {
    const candidate = this.unwrap(input);
    return (
      typeof candidate === 'object' &&
      candidate !== null &&
      Array.isArray((candidate as LegacyForm).components)
    );
  }

  import(input: unknown): ImportResult {
    const source = this.unwrap(input);
    if (!this.canImport(source)) {
      throw new ImportError('Input is not a recognizable legacy form definition.', this.id);
    }
    const legacy = source as LegacyForm;
    const warnings: ImportWarning[] = [];
    const seenKeys = new Set<string>();
    const fields = this.convertList(legacy.components ?? [], warnings, seenKeys);

    const schema: FormSchema = {
      version: 1,
      ...(legacy.name ? { name: legacy.name } : {}),
      ...(legacy.title ? { title: legacy.title } : {}),
      settings: {
        display: legacy.display === 'wizard' ? 'wizard' : 'form',
        // The legacy dialect clears hidden values by default.
        clearOnHide: true,
      },
      fields,
    };
    return { schema, warnings };
  }

  /** Accepts either the raw definition object or its JSON string. */
  private unwrap(input: unknown): unknown {
    if (typeof input !== 'string') return input;
    try {
      return JSON.parse(input);
    } catch {
      return input;
    }
  }

  private convertList(
    components: LegacyComponent[],
    warnings: ImportWarning[],
    seenKeys: Set<string>,
  ): FieldNode[] {
    const out: FieldNode[] = [];
    for (const component of components) {
      const node = this.convert(component, warnings, seenKeys);
      if (node) out.push(node);
    }
    return out;
  }

  private convert(
    component: LegacyComponent,
    warnings: ImportWarning[],
    seenKeys: Set<string>,
  ): FieldNode | undefined {
    const type = component.type ?? '';
    const key = this.resolveKey(component, warnings, seenKeys);

    // -- static nodes -------------------------------------------------------
    if (type === 'button') {
      return this.withCommon<StaticField>(component, warnings, {
        kind: 'static',
        key,
        type: 'button',
        props: { action: component.action ?? 'submit' },
      });
    }
    if (type === 'content' || type === 'htmlelement') {
      return this.withCommon<StaticField>(component, warnings, {
        kind: 'static',
        key,
        type: 'content',
        content: String(component.html ?? component.content ?? ''),
      });
    }

    // -- containers ---------------------------------------------------------
    if (LAYOUT_CONTAINERS.has(type)) {
      return this.withCommon<ContainerField>(component, warnings, {
        kind: 'container',
        key,
        type: type === 'well' ? 'panel' : type,
        dataScope: 'inherit',
        children: this.convertList(component.components ?? [], warnings, seenKeys),
        ...(component.title || component.legend
          ? { label: String(component.title ?? component.legend) }
          : {}),
      });
    }
    if (type === 'columns') {
      const children: FieldNode[] = [];
      const columns: NonNullable<ContainerField['columns']> = [];
      for (const column of component.columns ?? []) {
        const converted = this.convertList(column.components ?? [], warnings, seenKeys);
        const indices = converted.map((_, i) => children.length + i);
        children.push(...converted);
        columns.push({ width: column.width ?? 6, children: indices });
      }
      return this.withCommon<ContainerField>(component, warnings, {
        kind: 'container',
        key,
        type: 'columns',
        dataScope: 'inherit',
        children,
        columns,
      });
    }
    if (type === 'table') {
      // No table layout in the schema yet: flatten cells row by row.
      warnings.push({
        code: 'degraded-layout',
        message: 'Table layout flattened to a sequential container.',
        source: key,
      });
      const tableRows =
        (component as unknown as { rows?: Array<Array<{ components?: LegacyComponent[] }>> })
          .rows ?? [];
      const children = this.convertList(
        tableRows.flat().flatMap((cell) => cell?.components ?? []),
        warnings,
        seenKeys,
      );
      return this.withCommon<ContainerField>(component, warnings, {
        kind: 'container',
        key,
        type: 'panel',
        dataScope: 'inherit',
        children,
      });
    }
    if (type === 'container') {
      return this.withCommon<ContainerField>(component, warnings, {
        kind: 'container',
        key,
        type: 'group',
        dataScope: 'nested',
        children: this.convertList(component.components ?? [], warnings, seenKeys),
      });
    }
    if (type === 'datagrid' || type === 'editgrid') {
      // Row template keys live in their own scope — dedupe locally.
      const rowKeys = new Set<string>();
      const node = this.withCommon<ContainerField>(component, warnings, {
        kind: 'container',
        key,
        type: 'datagrid',
        dataScope: 'array',
        children: this.convertList(component.components ?? [], warnings, rowKeys),
      });
      if (Array.isArray(component.defaultValue) && component.defaultValue.length > 0) {
        node.defaultRows = component.defaultValue as Array<Record<string, unknown>>;
      }
      return node;
    }
    if (type === 'tabs') {
      const tabs =
        (component as unknown as { components?: Array<LegacyComponent & { components?: LegacyComponent[] }> })
          .components ?? [];
      return this.withCommon<ContainerField>(component, warnings, {
        kind: 'container',
        key,
        type: 'tabs',
        dataScope: 'inherit',
        children: tabs.map((tab, i) => ({
          kind: 'container' as const,
          key: tab.key || `${key}-tab-${i + 1}`,
          type: 'panel',
          dataScope: 'inherit' as const,
          ...(tab.label ? { label: tab.label } : {}),
          children: this.convertList(tab.components ?? [], warnings, seenKeys),
        })),
      });
    }

    // -- inputs -------------------------------------------------------------
    const mapped = INPUT_TYPE_MAP[type];
    if (mapped) {
      const validators = this.convertValidators(component, warnings, key);
      const input = this.withCommon<InputField>(component, warnings, {
        kind: 'input',
        key,
        type: mapped.type,
        dataType: component.multiple ? 'array' : mapped.dataType,
        ...(validators.length > 0 ? { validators } : {}),
        ...(component.placeholder ? { placeholder: component.placeholder } : {}),
        ...(component.defaultValue !== undefined && component.defaultValue !== ''
          ? { defaultValue: component.defaultValue }
          : {}),
        ...(component.multiple ? { multiple: true } : {}),
      });
      const options = this.convertOptions(component);
      if (options) input.options = options;
      this.applyOptionsSource(component, input, warnings);
      // Native features preserved by the exporter in the properties bag.
      const props = component.properties ?? {};
      if (typeof props['mformCalculate'] === 'string') {
        input.calculate = props['mformCalculate'];
      }
      if (typeof props['mformMask'] === 'string') {
        input.format = {
          mask: props['mformMask'],
          ...(props['mformKeepMask'] === true ? { keepMask: true } : {}),
        };
      }
      if (component.customDefaultValue || component.calculateValue) {
        warnings.push({
          code: 'unsupported-value-script',
          message:
            'Scripted default/calculated value was not imported; supply it via initial data.',
          source: key,
        });
        input.props = {
          ...(input.props ?? {}),
          valueScript: component.customDefaultValue ?? component.calculateValue,
        };
      }
      if (type === 'email' && !input.validators?.some((v) => v.type === 'email')) {
        input.validators = [...(input.validators ?? []), { type: 'email' }];
      }
      if (type === 'hidden') input.hidden = true;
      return input;
    }

    // -- unknown ------------------------------------------------------------
    warnings.push({
      code: 'unknown-type',
      message: `Field type "${type}" is not supported yet; rendered as a read-only placeholder.`,
      source: key,
    });
    if (component.input) {
      return this.withCommon<InputField>(component, warnings, {
        kind: 'input',
        key,
        type: 'unsupported',
        dataType: 'string',
        props: { sourceType: type },
      });
    }
    return this.withCommon<StaticField>(component, warnings, {
      kind: 'static',
      key,
      type: 'unsupported',
      props: { sourceType: type },
    });
  }

  /** Shared members: label, description, hidden/disabled, condition, props. */
  private withCommon<T extends FieldNode>(
    component: LegacyComponent,
    warnings: ImportWarning[],
    node: T,
  ): T {
    if (component.label && !node.label) {
      node.label = component.label;
    }
    if (component.description) node.description = component.description;
    if (component.tooltip) node.tooltip = component.tooltip;
    if (component.hidden) node.hidden = true;
    if (component.disabled) node.disabled = true;

    const condition = this.convertCondition(component, warnings, node.key);
    if (condition) node.conditional = condition;

    const props: Record<string, unknown> = { ...(node.props ?? {}) };
    if (component.prefix) props['prefix'] = component.prefix;
    if (component.suffix) props['suffix'] = component.suffix;
    if (typeof component.rows === 'number') props['rows'] = component.rows;
    // Presentation hints consumed by host listings (table columns, card
    // title/subtitle) — preserved verbatim so migrated screens keep their
    // list configuration.
    if (
      component.attributes &&
      typeof component.attributes === 'object' &&
      Object.keys(component.attributes).length > 0
    ) {
      props['attributes'] = component.attributes;
    }
    if (Object.keys(props).length > 0) node.props = props;
    return node;
  }

  private convertCondition(
    component: LegacyComponent,
    warnings: ImportWarning[],
    key: string,
  ): Condition | undefined {
    if (component.customConditional) {
      warnings.push({
        code: 'unsupported-condition',
        message: 'Scripted conditional logic is not imported; field stays visible.',
        source: key,
      });
    }
    // Native expression conditions round-trip through the properties bag.
    const expression = component.properties?.['mformShowExpression'];
    if (typeof expression === 'string' && expression !== '') {
      return { show: component.properties?.['mformShowFlag'] !== false, expression };
    }
    const legacy = component.conditional;
    if (!legacy || !legacy.when) return undefined;
    const show =
      legacy.show === true || legacy.show === 'true' || legacy.show === undefined;
    return { show, op: 'eq', field: legacy.when, value: legacy.eq };
  }

  private convertValidators(
    component: LegacyComponent,
    warnings: ImportWarning[],
    key: string,
  ): ValidatorSpec[] {
    const legacy = component.validate ?? {};
    const specs: ValidatorSpec[] = [];
    const message = component.errorLabel ?? legacy.customMessage;
    const withMessage = (spec: ValidatorSpec): ValidatorSpec =>
      message ? { ...spec, message } : spec;

    if (legacy.required) specs.push(withMessage({ type: 'required' }));
    if (typeof legacy.minLength === 'number') {
      specs.push(withMessage({ type: 'minLength', value: legacy.minLength }));
    }
    if (typeof legacy.maxLength === 'number') {
      specs.push(withMessage({ type: 'maxLength', value: legacy.maxLength }));
    }
    if (legacy.pattern) specs.push(withMessage({ type: 'pattern', value: legacy.pattern }));
    if (typeof legacy.min === 'number') specs.push(withMessage({ type: 'min', value: legacy.min }));
    if (typeof legacy.max === 'number') specs.push(withMessage({ type: 'max', value: legacy.max }));
    if (legacy.custom || legacy.json) {
      warnings.push({
        code: 'unsupported-validation',
        message: 'Scripted validation rule was not imported.',
        source: key,
      });
    }
    return specs;
  }

  private convertOptions(component: LegacyComponent): FieldOption[] | undefined {
    const values = component.data?.values ?? component.values;
    if (!values || values.length === 0) return undefined;
    return values.map((v) => ({
      label: String(v.label ?? v.value ?? ''),
      value: (v.value ?? '') as FieldOption['value'],
    }));
  }

  /**
   * Maps dynamic option sources. Stored scripts are never executed: they
   * become a named provider contract the host fulfills, with the original
   * script preserved (props.optionsScript) for reference during migration.
   */
  private applyOptionsSource(
    component: LegacyComponent,
    input: InputField,
    warnings: ImportWarning[],
  ): void {
    const dataSrc = component.dataSrc;
    if (!dataSrc || dataSrc === 'values') return;

    if (dataSrc === 'json' && Array.isArray(component.data?.json)) {
      input.options = (component.data.json as Array<Record<string, unknown>>).map((item) => ({
        label: String(item['label'] ?? item['value'] ?? ''),
        value: (item['value'] ?? '') as FieldOption['value'],
      }));
      return;
    }
    const refreshOn = component.refreshOn ? { refreshOn: component.refreshOn } : {};
    if (dataSrc === 'url' && component.data?.url) {
      input.optionsSource = {
        type: 'remote',
        url: component.data.url,
        ...(component.valueProperty ? { valueKey: component.valueProperty } : {}),
        ...refreshOn,
      };
      return;
    }
    // 'custom', 'resource' and anything else script/backend-specific become a
    // host-provider contract keyed by the field key.
    input.optionsSource = { type: 'provider', name: input.key, ...refreshOn };
    if (component.data?.custom) {
      input.props = { ...(input.props ?? {}), optionsScript: component.data.custom };
    }
    warnings.push({
      code: 'dynamic-options',
      message: `Options of "${input.key}" are ${dataSrc}-driven in the source; register an options provider named "${input.key}" on the renderer.`,
      source: input.key,
    });
  }

  private keyCounter = 0;

  private resolveKey(
    component: LegacyComponent,
    warnings: ImportWarning[],
    seenKeys: Set<string>,
  ): string {
    let key = component.key || `${component.type ?? 'field'}-${++this.keyCounter}`;
    if (seenKeys.has(key)) {
      const base = key;
      let n = 2;
      while (seenKeys.has(`${base}-${n}`)) n++;
      key = `${base}-${n}`;
      warnings.push({
        code: 'duplicate-key',
        message: `Duplicate key "${base}" renamed to "${key}".`,
        source: base,
      });
    }
    seenKeys.add(key);
    return key;
  }
}

export function createLegacyImporter(): FormImporter {
  return new LegacyImporter();
}
