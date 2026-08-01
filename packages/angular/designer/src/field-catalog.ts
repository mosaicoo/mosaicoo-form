import type { FieldNode, FormSchema } from '@mosaicoo/form-core';
import { generateKey } from '@mosaicoo/form-core';

/**
 * Palette catalog: the node factories the Designer offers. Hosts can extend
 * the palette via the `extraCatalog` input of `<mform-designer>` — entries
 * here stay generic (no domain assumptions).
 */

export interface CatalogEntry {
  /** Field `type` produced (also used to key custom renderers). */
  type: string;
  label: string;
  /** Short glyph shown in the palette. */
  icon: string;
  create(schema: FormSchema): FieldNode;
}

export interface CatalogGroup {
  label: string;
  entries: CatalogEntry[];
}

function input(
  type: string,
  dataType: 'string' | 'number' | 'boolean' | 'date' | 'object' | 'array',
  label: string,
  extra?: Partial<Extract<FieldNode, { kind: 'input' }>>,
): (schema: FormSchema) => FieldNode {
  return (schema) => ({
    kind: 'input',
    key: generateKey(schema, type),
    type,
    label,
    dataType,
    ...extra,
  });
}

export const DEFAULT_CATALOG: CatalogGroup[] = [
  {
    label: 'Basic',
    entries: [
      { type: 'text', label: 'Text', icon: 'Aa', create: input('text', 'string', 'Text') },
      { type: 'textarea', label: 'Text area', icon: '¶', create: input('textarea', 'string', 'Text area') },
      { type: 'number', label: 'Number', icon: '#', create: input('number', 'number', 'Number') },
      { type: 'currency', label: 'Currency', icon: '$', create: input('currency', 'number', 'Currency') },
      { type: 'checkbox', label: 'Checkbox', icon: '☑', create: input('checkbox', 'boolean', 'Checkbox') },
      { type: 'email', label: 'Email', icon: '@', create: input('email', 'string', 'Email', { validators: [{ type: 'email' }] }) },
      { type: 'phone', label: 'Phone', icon: '☎', create: input('phone', 'string', 'Phone') },
      { type: 'password', label: 'Password', icon: '••', create: input('password', 'string', 'Password') },
    ],
  },
  {
    label: 'Choices',
    entries: [
      {
        type: 'select', label: 'Select', icon: '▾',
        create: (s) => ({ ...input('select', 'string', 'Select')(s), options: [
          { label: 'Option 1', value: 'option1' }, { label: 'Option 2', value: 'option2' },
        ] } as FieldNode),
      },
      {
        type: 'radio', label: 'Radio', icon: '◉',
        create: (s) => ({ ...input('radio', 'string', 'Radio')(s), options: [
          { label: 'Option 1', value: 'option1' }, { label: 'Option 2', value: 'option2' },
        ] } as FieldNode),
      },
      {
        type: 'checkbox-group', label: 'Checkbox group', icon: '☷',
        create: (s) => ({ ...input('checkbox-group', 'object', 'Checkbox group')(s), options: [
          { label: 'Option 1', value: 'option1' }, { label: 'Option 2', value: 'option2' },
        ] } as FieldNode),
      },
      { type: 'tags', label: 'Tags', icon: '⌗', create: input('tags', 'array', 'Tags') },
      {
        type: 'reference', label: 'Reference', icon: '⌕',
        create: (s) => ({
          ...input('reference', 'string', 'Reference')(s),
          optionsSource: { type: 'provider', name: 'reference' },
        } as FieldNode),
      },
    ],
  },
  {
    label: 'Date & files',
    entries: [
      { type: 'datetime', label: 'Date & time', icon: '📅', create: input('datetime', 'date', 'Date & time') },
      { type: 'day', label: 'Date', icon: '▦', create: input('day', 'string', 'Date') },
      { type: 'time', label: 'Time', icon: '◷', create: input('time', 'string', 'Time') },
      { type: 'file', label: 'File', icon: '📎', create: input('file', 'array', 'File') },
    ],
  },
  {
    label: 'Layout',
    entries: [
      {
        type: 'panel', label: 'Panel', icon: '▭',
        create: (s) => ({ kind: 'container', key: generateKey(s, 'panel'), type: 'panel',
          dataScope: 'inherit', label: 'Panel', children: [] }),
      },
      {
        type: 'columns', label: 'Columns', icon: '▥',
        create: (s) => ({ kind: 'container', key: generateKey(s, 'columns'), type: 'columns',
          dataScope: 'inherit', children: [], columns: [
            { width: 6, children: [] }, { width: 6, children: [] },
          ] }),
      },
      {
        type: 'tabs', label: 'Tabs', icon: '⧉',
        create: (s) => {
          const key = generateKey(s, 'tabs');
          return { kind: 'container', key, type: 'tabs', dataScope: 'inherit', children: [
            { kind: 'container', key: `${key}-tab-1`, type: 'panel', dataScope: 'inherit', label: 'Tab 1', children: [] },
            { kind: 'container', key: `${key}-tab-2`, type: 'panel', dataScope: 'inherit', label: 'Tab 2', children: [] },
          ] };
        },
      },
      {
        type: 'accordion', label: 'Accordion', icon: '☰',
        create: (s) => {
          const key = generateKey(s, 'accordion');
          return { kind: 'container', key, type: 'accordion', dataScope: 'inherit', children: [
            { kind: 'container', key: `${key}-section-1`, type: 'panel', dataScope: 'inherit', label: 'Section 1', children: [] },
            { kind: 'container', key: `${key}-section-2`, type: 'panel', dataScope: 'inherit', label: 'Section 2', children: [] },
          ] };
        },
      },
      {
        type: 'group', label: 'Data group', icon: '⧈',
        create: (s) => ({ kind: 'container', key: generateKey(s, 'group'), type: 'group',
          dataScope: 'nested', label: 'Group', children: [] }),
      },
      {
        type: 'datagrid', label: 'Data grid', icon: '☰',
        create: (s) => ({ kind: 'container', key: generateKey(s, 'datagrid'), type: 'datagrid',
          dataScope: 'array', label: 'Data grid', children: [] }),
      },
    ],
  },
  {
    label: 'Static',
    entries: [
      {
        type: 'content', label: 'Content', icon: '¶¶',
        create: (s) => ({ kind: 'static', key: generateKey(s, 'content'), type: 'content',
          content: '<p>Content</p>' }),
      },
      {
        type: 'button', label: 'Submit button', icon: '⏎',
        create: (s) => ({ kind: 'static', key: generateKey(s, 'button'), type: 'button',
          label: 'Submit', props: { action: 'submit' } }),
      },
    ],
  },
];
