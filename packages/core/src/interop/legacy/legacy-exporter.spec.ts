import { describe, expect, it } from 'vitest';
import type { InputField } from '../../schema/types.js';
import { createLegacyImporter } from './legacy-importer.js';
import { exportLegacyForm, exportLegacyFormJson } from './legacy-exporter.js';

const importer = createLegacyImporter();

/** Fixture exercising every family the exporter must round-trip. */
const FIXTURE = {
  display: 'wizard',
  components: [
    {
      type: 'panel',
      key: 'step1',
      title: 'Identificação',
      components: [
        {
          type: 'textfield',
          key: 'name',
          label: 'Nome',
          placeholder: 'Seu nome',
          prefix: '@',
          validate: { required: true, minLength: 3 },
          input: true,
        },
        {
          type: 'select',
          key: 'color',
          label: 'Cor',
          data: { values: [{ label: 'Red', value: 'red' }] },
          input: true,
        },
        {
          type: 'select',
          key: 'catalog',
          label: 'Catálogo',
          dataSrc: 'custom',
          refreshOn: 'data',
          data: { custom: 'values = loadCatalog();' },
          input: true,
        },
      ],
    },
    {
      type: 'panel',
      key: 'step2',
      title: 'Detalhes',
      components: [
        {
          type: 'columns',
          key: 'cols',
          columns: [
            { width: 4, components: [{ type: 'number', key: 'age', label: 'Idade', input: true }] },
            { width: 8, components: [{ type: 'checkbox', key: 'ok', label: 'Ok', input: true }] },
          ],
        },
        {
          type: 'datagrid',
          key: 'items',
          label: 'Itens',
          defaultValue: [{ sku: 'A' }],
          components: [{ type: 'textfield', key: 'sku', label: 'SKU', input: true }],
          input: true,
        },
        {
          type: 'container',
          key: 'address',
          label: 'Endereço',
          components: [{ type: 'textfield', key: 'city', label: 'Cidade', input: true }],
        },
        {
          type: 'textfield',
          key: 'extra',
          label: 'Extra',
          conditional: { show: true, when: 'ok', eq: true },
          input: true,
        },
        {
          type: 'textfield',
          key: '_id',
          hidden: true,
          customDefaultValue: "value = data._id ? data._id.$oid : '';",
          input: true,
        },
      ],
    },
    { type: 'htmlelement', key: 'note', html: '<p>nota</p>' },
    { type: 'button', key: 'submit', label: 'Enviar', action: 'submit', input: true },
  ],
};

describe('exportLegacyForm', () => {
  it('round-trips: import -> export -> import yields the same schema', () => {
    const first = importer.import(FIXTURE).schema;
    const exported = exportLegacyForm(first);
    const second = importer.import(exported).schema;
    expect(second).toEqual(first);
  });

  it('emits the legacy dialect shapes the previous stack expects', () => {
    const { schema } = importer.import(FIXTURE);
    const legacy = exportLegacyForm(schema) as {
      display: string;
      components: Array<Record<string, unknown>>;
    };

    expect(legacy.display).toBe('wizard');

    const step1 = legacy.components[0]!;
    expect(step1).toMatchObject({ type: 'panel', title: 'Identificação' });

    const [name, color, catalog] = (step1['components'] as Array<Record<string, unknown>>);
    expect(name).toMatchObject({
      type: 'textfield',
      label: 'Nome',
      prefix: '@',
      validate: { required: true, minLength: 3 },
      input: true,
    });
    expect(color).toMatchObject({
      type: 'select',
      dataSrc: 'values',
      data: { values: [{ label: 'Red', value: 'red' }] },
    });
    expect(catalog).toMatchObject({
      type: 'select',
      dataSrc: 'custom',
      refreshOn: 'data',
      data: { custom: 'values = loadCatalog();' },
    });

    const step2 = legacy.components[1]!;
    const [cols, grid, container, extra, id] =
      (step2['components'] as Array<Record<string, unknown>>);
    expect(cols).toMatchObject({ type: 'columns' });
    expect((cols['columns'] as unknown[]).length).toBe(2);
    expect(grid).toMatchObject({
      type: 'datagrid',
      defaultValue: [{ sku: 'A' }],
    });
    expect(container).toMatchObject({ type: 'container', key: 'address' });
    expect(extra).toMatchObject({ conditional: { show: true, when: 'ok', eq: true } });
    expect(id).toMatchObject({
      type: 'textfield',
      hidden: true,
      customDefaultValue: "value = data._id ? data._id.$oid : '';",
    });

    expect(legacy.components[2]).toMatchObject({ type: 'htmlelement', html: '<p>nota</p>' });
    expect(legacy.components[3]).toMatchObject({ type: 'button', action: 'submit' });
  });

  it('round-trips listing attributes (showInTable, card fields) untouched', () => {
    const legacy = {
      display: 'form',
      components: [
        {
          type: 'textfield',
          key: 'nome',
          label: 'Nome',
          input: true,
          attributes: { showInTable: 'true', showInCardTitle: 'true' },
        },
        {
          type: 'number',
          key: 'idade',
          label: 'Idade',
          input: true,
          attributes: { showInTable: 'true', showInCardSubtitle: 'true' },
        },
      ],
    };
    const first = importer.import(legacy).schema;
    expect((first.fields[0] as InputField).props?.['attributes']).toEqual({
      showInTable: 'true',
      showInCardTitle: 'true',
    });

    const exported = exportLegacyForm(first) as { components: Array<Record<string, unknown>> };
    expect(exported.components[0]!['attributes']).toEqual({
      showInTable: 'true',
      showInCardTitle: 'true',
    });
    expect(exported.components[1]!['attributes']).toEqual({
      showInTable: 'true',
      showInCardSubtitle: 'true',
    });

    const second = importer.import(exported).schema;
    expect(second).toEqual(first);
  });

  it('serializes to JSON ready to persist', () => {
    const { schema } = importer.import(FIXTURE);
    const parsed = JSON.parse(exportLegacyFormJson(schema));
    expect(parsed.components).toHaveLength(4);
  });

  it('round-trips native features (calculate, mask, expression condition) via properties', () => {
    const native = {
      version: 1 as const,
      fields: [
        {
          kind: 'input' as const, key: 'cpf', type: 'text', dataType: 'string' as const,
          format: { mask: '000.000.000-00' },
        },
        {
          kind: 'input' as const, key: 'total', type: 'currency', dataType: 'number' as const,
          calculate: 'qty * price',
        },
        {
          kind: 'input' as const, key: 'warn', type: 'text', dataType: 'string' as const,
          conditional: { show: true, expression: 'total > 1000' },
        },
      ],
    };
    const legacy = exportLegacyForm(native) as { components: Array<Record<string, unknown>> };
    expect(legacy.components[0]!['properties']).toMatchObject({ mformMask: '000.000.000-00' });
    expect(legacy.components[1]!['properties']).toMatchObject({ mformCalculate: 'qty * price' });
    expect(legacy.components[2]!['properties']).toMatchObject({ mformShowExpression: 'total > 1000' });
    expect(legacy.components[2]).not.toHaveProperty('conditional');

    const roundTripped = importer.import(legacy).schema;
    expect(roundTripped.fields).toEqual(native.fields);
  });

  it('round-trips a neq condition through show inversion', () => {
    const { schema } = importer.import({
      components: [
        {
          type: 'textfield',
          key: 'a',
          conditional: { show: false, when: 'b', eq: 'x' },
          input: true,
        },
      ],
    });
    const roundTripped = importer.import(exportLegacyForm(schema)).schema;
    expect((roundTripped.fields[0] as InputField).conditional)
      .toEqual((schema.fields[0] as InputField).conditional);
  });
});
