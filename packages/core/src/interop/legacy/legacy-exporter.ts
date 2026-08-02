import type {
  Condition,
  ContainerField,
  FieldNode,
  FormSchema,
  InputField,
  StaticField,
  ValidatorSpec,
} from '../../schema/types.js';

/**
 * Exports a Mosaicoo Form schema back to the legacy components-tree dialect,
 * so definitions edited here remain consumable by the previous rendering
 * stack during the transition. The export covers everything the schema
 * models; source details outside the schema (kept only in importer warnings)
 * are not resurrected.
 */

type LegacyObject = Record<string, unknown>;

/** Inverse of the importer's input type map. */
const TYPE_MAP: Record<string, string> = {
  text: 'textfield',
  textarea: 'textarea',
  number: 'number',
  password: 'password',
  email: 'email',
  phone: 'phoneNumber',
  url: 'url',
  currency: 'currency',
  checkbox: 'checkbox',
  'checkbox-group': 'selectboxes',
  select: 'select',
  radio: 'radio',
  datetime: 'datetime',
  day: 'day',
  time: 'time',
  hidden: 'hidden',
  tags: 'tags',
  file: 'file',
};

export function exportLegacyForm(schema: FormSchema): LegacyObject {
  return {
    display: schema.settings?.display ?? 'form',
    ...(schema.name ? { name: schema.name } : {}),
    ...(schema.title ? { title: schema.title } : {}),
    components: schema.fields.map(exportNode),
  };
}

/** Convenience: JSON string form, ready to persist. */
export function exportLegacyFormJson(schema: FormSchema): string {
  return JSON.stringify(exportLegacyForm(schema));
}

function exportNode(node: FieldNode): LegacyObject {
  if (node.kind === 'static') return exportStatic(node);
  if (node.kind === 'container') return exportContainer(node);
  return exportInput(node);
}

function common(node: FieldNode): LegacyObject {
  const condition = node.conditional ? exportCondition(node.conditional) : null;
  // Native-only features round-trip through the dialect's `properties` bag,
  // invisible to the previous stack but preserved on re-import.
  const properties: LegacyObject = {};
  if (node.conditional && 'expression' in node.conditional) {
    properties['mformShowExpression'] = node.conditional.expression;
    properties['mformShowFlag'] = node.conditional.show;
  }
  if (node.kind === 'input') {
    if (node.calculate) properties['mformCalculate'] = node.calculate;
    if (node.format?.mask) properties['mformMask'] = node.format.mask;
    if (node.format?.keepMask) properties['mformKeepMask'] = true;
  }
  const attributes = node.props?.['attributes'];
  return {
    key: node.key,
    ...(node.label ? { label: node.label } : {}),
    ...(node.description ? { description: node.description } : {}),
    ...(node.tooltip ? { tooltip: node.tooltip } : {}),
    ...(node.hidden ? { hidden: true } : {}),
    ...(node.disabled ? { disabled: true } : {}),
    ...(condition ? { conditional: condition } : {}),
    ...(attributes && typeof attributes === 'object' ? { attributes } : {}),
    ...(Object.keys(properties).length > 0 ? { properties } : {}),
  };
}

function exportCondition(condition: Condition): LegacyObject | null {
  // Expression conditions have no legacy equivalent — they travel through
  // the `properties` bag instead (see `common`).
  if ('expression' in condition) return null;
  // The legacy dialect only expresses `eq`; `neq` inverts through `show`.
  return {
    show: condition.op === 'neq' ? !condition.show : condition.show,
    when: condition.field,
    eq: condition.value,
  };
}

function exportStatic(node: StaticField): LegacyObject {
  if (node.type === 'button') {
    return {
      type: 'button',
      ...common(node),
      action: String(node.props?.['action'] ?? 'submit'),
      input: true,
    };
  }
  return {
    type: 'htmlelement',
    ...common(node),
    html: node.content ?? '',
    input: false,
  };
}

function exportContainer(node: ContainerField): LegacyObject {
  const base = common(node);
  delete base['label'];

  if (node.type === 'columns' && node.columns?.length) {
    return {
      type: 'columns',
      ...base,
      columns: node.columns.map((column) => ({
        width: column.width,
        components: column.children
          .map((index) => node.children[index])
          .filter((child): child is FieldNode => child !== undefined)
          .map(exportNode),
      })),
      input: false,
    };
  }
  if (node.type === 'tabs') {
    return {
      type: 'tabs',
      ...base,
      components: node.children.map((tab) => ({
        key: tab.key,
        ...(tab.label ? { label: tab.label } : {}),
        components: tab.kind === 'container' ? tab.children.map(exportNode) : [exportNode(tab)],
      })),
      input: false,
    };
  }
  if (node.dataScope === 'array') {
    return {
      type: 'datagrid',
      ...base,
      ...(node.label ? { label: node.label } : {}),
      ...(node.defaultRows ? { defaultValue: node.defaultRows } : {}),
      components: node.children.map(exportNode),
      input: true,
    };
  }
  if (node.dataScope === 'nested') {
    return {
      type: 'container',
      ...base,
      ...(node.label ? { label: node.label } : {}),
      components: node.children.map(exportNode),
      input: true,
    };
  }
  // Layout containers: panel keeps its label as `title`, fieldset as `legend`.
  return {
    type: node.type === 'fieldset' ? 'fieldset' : 'panel',
    ...base,
    ...(node.label
      ? node.type === 'fieldset'
        ? { legend: node.label }
        : { title: node.label }
      : {}),
    components: node.children.map(exportNode),
    input: false,
  };
}

function exportInput(node: InputField): LegacyObject {
  const out: LegacyObject = {
    type: TYPE_MAP[node.type] ?? String(node.props?.['sourceType'] ?? 'textfield'),
    ...common(node),
    input: true,
  };
  if (node.placeholder) out['placeholder'] = node.placeholder;
  if (node.defaultValue !== undefined) out['defaultValue'] = node.defaultValue;
  if (node.multiple) out['multiple'] = true;

  const validate = exportValidators(node.validators ?? [], node.type);
  if (Object.keys(validate).length > 0) out['validate'] = validate;

  const props = node.props ?? {};
  if (props['prefix']) out['prefix'] = props['prefix'];
  if (props['suffix']) out['suffix'] = props['suffix'];
  if (typeof props['rows'] === 'number') out['rows'] = props['rows'];
  if (typeof props['valueScript'] === 'string') {
    out['customDefaultValue'] = props['valueScript'];
  }

  exportOptions(node, out);
  return out;
}

function exportValidators(specs: ValidatorSpec[], fieldType: string): LegacyObject {
  const validate: LegacyObject = {};
  for (const spec of specs) {
    switch (spec.type) {
      case 'required': validate['required'] = true; break;
      case 'minLength': validate['minLength'] = spec.value; break;
      case 'maxLength': validate['maxLength'] = spec.value; break;
      case 'pattern': validate['pattern'] = spec.value; break;
      case 'min': validate['min'] = spec.value; break;
      case 'max': validate['max'] = spec.value; break;
      case 'email':
        // Implicit in the legacy `email` type; nothing to emit there.
        if (fieldType !== 'email') validate['pattern'] = '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$';
        break;
      case 'custom':
        break; // host-registered validators have no legacy equivalent
    }
    if ('message' in spec && spec.message) validate['customMessage'] = spec.message;
  }
  return validate;
}

function exportOptions(node: InputField, out: LegacyObject): void {
  const source = node.optionsSource;
  if (source?.type === 'provider') {
    out['dataSrc'] = 'custom';
    const script = node.props?.['optionsScript'];
    out['data'] = {
      custom:
        typeof script === 'string'
          ? script
          : `/* options served by host provider "${source.name}" */ values = [];`,
    };
    if (source.refreshOn) out['refreshOn'] = source.refreshOn;
    return;
  }
  if (source?.type === 'remote') {
    out['dataSrc'] = 'url';
    out['data'] = { url: source.url };
    if (source.valueKey) out['valueProperty'] = source.valueKey;
    if (source.refreshOn) out['refreshOn'] = source.refreshOn;
    return;
  }
  if (!node.options || node.options.length === 0) return;
  const values = node.options.map((option) => ({ label: option.label, value: option.value }));
  if (node.type === 'select') {
    out['dataSrc'] = 'values';
    out['data'] = { values };
  } else {
    out['values'] = values;
  }
}
