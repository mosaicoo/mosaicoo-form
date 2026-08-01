import { describe, expect, it } from 'vitest';
import type { ContainerField, InputField, StaticField } from '../../schema/types.js';
import { importForm } from '../importer.js';
import { createFormEngine } from '../../state/engine.js';
import { createLegacyImporter } from './legacy-importer.js';

/** Representative legacy definition covering the common component families. */
const LEGACY_FIXTURE = {
  display: 'form',
  components: [
    {
      type: 'textfield',
      key: 'firstName',
      label: 'First Name',
      placeholder: 'Your first name',
      prefix: '@',
      validate: { required: true, minLength: 2, maxLength: 50 },
      input: true,
    },
    {
      type: 'email',
      key: 'email',
      label: 'Email',
      validate: { required: true },
      input: true,
    },
    {
      type: 'select',
      key: 'favoriteColor',
      label: 'Favorite Color',
      data: {
        values: [
          { label: 'Red', value: 'red' },
          { label: 'Blue', value: 'blue' },
        ],
      },
      input: true,
    },
    {
      type: 'radio',
      key: 'plan',
      label: 'Plan',
      values: [
        { label: 'Basic', value: 'basic' },
        { label: 'Pro', value: 'pro' },
      ],
      input: true,
    },
    {
      type: 'checkbox',
      key: 'newsletter',
      label: 'Subscribe',
      defaultValue: true,
      input: true,
    },
    {
      type: 'textfield',
      key: 'proCode',
      label: 'Pro code',
      conditional: { show: true, when: 'plan', eq: 'pro' },
      validate: { required: true },
      input: true,
    },
    {
      type: 'panel',
      key: 'addressPanel',
      title: 'Address',
      components: [
        {
          type: 'columns',
          key: 'addressColumns',
          columns: [
            { width: 6, components: [{ type: 'textfield', key: 'city', label: 'City', input: true }] },
            { width: 6, components: [{ type: 'textfield', key: 'zip', label: 'Zip', input: true }] },
          ],
        },
      ],
    },
    {
      type: 'container',
      key: 'employer',
      label: 'Employer',
      components: [{ type: 'textfield', key: 'company', label: 'Company', input: true }],
    },
    { type: 'htmlelement', key: 'note', html: '<p>All data is confidential.</p>' },
    { type: 'signature', key: 'sig', label: 'Signature', input: true },
    { type: 'button', key: 'submit', label: 'Submit', action: 'submit', input: true },
  ],
};

describe('LegacyImporter', () => {
  const importer = createLegacyImporter();

  it('recognizes legacy definitions, raw or JSON-encoded', () => {
    expect(importer.canImport(LEGACY_FIXTURE)).toBe(true);
    expect(importer.canImport(JSON.stringify(LEGACY_FIXTURE))).toBe(true);
    expect(importer.canImport({ anything: true })).toBe(false);
  });

  it('passes native schemas through importForm untouched', () => {
    const native = { version: 1 as const, fields: [] };
    expect(importForm(native, [importer]).schema).toBe(native);
  });

  it('recognizes native schemas serialized as JSON strings', () => {
    // hosts persist strings — the passthrough must unwrap them too
    const serialized = JSON.stringify({
      version: 1,
      fields: [{ kind: 'input', key: 'a', type: 'text', dataType: 'string' }],
    });
    const result = importForm(serialized, [importer]);
    expect(result.warnings).toEqual([]);
    expect(result.schema.fields[0]).toMatchObject({ key: 'a', type: 'text' });
  });

  it('maps input types, validators and options', () => {
    const { schema } = importer.import(LEGACY_FIXTURE);

    const firstName = schema.fields[0] as InputField;
    expect(firstName).toMatchObject({
      kind: 'input',
      type: 'text',
      key: 'firstName',
      dataType: 'string',
      placeholder: 'Your first name',
      props: { prefix: '@' },
    });
    expect(firstName.validators).toEqual([
      { type: 'required' },
      { type: 'minLength', value: 2 },
      { type: 'maxLength', value: 50 },
    ]);

    const email = schema.fields[1] as InputField;
    expect(email.validators).toEqual([{ type: 'required' }, { type: 'email' }]);

    const color = schema.fields[2] as InputField;
    expect(color.type).toBe('select');
    expect(color.options).toEqual([
      { label: 'Red', value: 'red' },
      { label: 'Blue', value: 'blue' },
    ]);

    const plan = schema.fields[3] as InputField;
    expect(plan.type).toBe('radio');
    expect(plan.options).toHaveLength(2);
  });

  it('converts conditionals into schema conditions', () => {
    const { schema } = importer.import(LEGACY_FIXTURE);
    const proCode = schema.fields[5] as InputField;
    expect(proCode.conditional).toEqual({
      show: true,
      op: 'eq',
      field: 'plan',
      value: 'pro',
    });
  });

  it('converts layout containers, columns and nested data groups', () => {
    const { schema } = importer.import(LEGACY_FIXTURE);

    const panel = schema.fields[6] as ContainerField;
    expect(panel).toMatchObject({
      kind: 'container',
      type: 'panel',
      dataScope: 'inherit',
      label: 'Address',
    });

    const columns = panel.children[0] as ContainerField;
    expect(columns.type).toBe('columns');
    expect(columns.children.map((c) => c.key)).toEqual(['city', 'zip']);
    expect(columns.columns).toEqual([
      { width: 6, children: [0] },
      { width: 6, children: [1] },
    ]);

    const employer = schema.fields[7] as ContainerField;
    expect(employer.dataScope).toBe('nested');
    expect(employer.type).toBe('group');
  });

  it('imports static content and buttons', () => {
    const { schema } = importer.import(LEGACY_FIXTURE);
    const note = schema.fields[8] as StaticField;
    expect(note).toMatchObject({ kind: 'static', type: 'content' });
    expect(note.content).toContain('confidential');

    const button = schema.fields[10] as StaticField;
    expect(button).toMatchObject({
      kind: 'static',
      type: 'button',
      label: 'Submit',
      props: { action: 'submit' },
    });
  });

  it('degrades unknown types with a structured warning', () => {
    const { schema, warnings } = importer.import(LEGACY_FIXTURE);
    const sig = schema.fields[9] as InputField;
    expect(sig).toMatchObject({ kind: 'input', type: 'unsupported' });
    expect(sig.props).toMatchObject({ sourceType: 'signature' });
    expect(warnings).toContainEqual(
      expect.objectContaining({ code: 'unknown-type', source: 'sig' }),
    );
  });

  it('renames duplicate keys and warns', () => {
    const { schema, warnings } = importer.import({
      components: [
        { type: 'textfield', key: 'name', input: true },
        { type: 'textfield', key: 'name', input: true },
      ],
    });
    expect(schema.fields.map((f) => f.key)).toEqual(['name', 'name-2']);
    expect(warnings).toContainEqual(
      expect.objectContaining({ code: 'duplicate-key' }),
    );
  });

  it('imports wizard display and default clearOnHide', () => {
    const { schema } = importer.import({ display: 'wizard', components: [] });
    expect(schema.settings).toEqual({ display: 'wizard', clearOnHide: true });
  });

  it('imports datagrid/editgrid as array containers', () => {
    const { schema } = importer.import({
      components: [
        {
          type: 'datagrid',
          key: 'phones',
          label: 'Phones',
          defaultValue: [{ number: '123' }],
          components: [
            { type: 'textfield', key: 'number', label: 'Number', input: true, validate: { required: true } },
          ],
          input: true,
        },
        {
          type: 'editgrid',
          key: 'addresses',
          components: [{ type: 'textfield', key: 'street', input: true }],
          input: true,
        },
      ],
    });
    const grid = schema.fields[0] as ContainerField;
    expect(grid).toMatchObject({
      kind: 'container',
      type: 'datagrid',
      dataScope: 'array',
      defaultRows: [{ number: '123' }],
    });
    expect(grid.children[0]).toMatchObject({ kind: 'input', key: 'number' });
    expect((schema.fields[1] as ContainerField).dataScope).toBe('array');

    // engine round-trip: default row + row validation
    const engine = createFormEngine(schema);
    expect(engine.getValue('phones')).toEqual([{ number: '123' }]);
    engine.addRow('phones');
    const errors = engine.validate();
    expect(errors).toContainEqual(
      expect.objectContaining({ path: 'phones.1.number', rule: 'required' }),
    );
  });

  it('imports tabs as layout containers with one panel per tab', () => {
    const { schema } = importer.import({
      components: [
        {
          type: 'tabs',
          key: 'sections',
          components: [
            { label: 'General', key: 'general', components: [{ type: 'textfield', key: 'a', input: true }] },
            { label: 'Details', key: 'details', components: [{ type: 'textfield', key: 'b', input: true }] },
          ],
          input: false,
        },
      ],
    });
    const tabs = schema.fields[0] as ContainerField;
    expect(tabs).toMatchObject({ kind: 'container', type: 'tabs', dataScope: 'inherit' });
    expect(tabs.children.map((t) => t.label)).toEqual(['General', 'Details']);
    const general = tabs.children[0] as ContainerField;
    expect(general.children[0]).toMatchObject({ kind: 'input', key: 'a' });
  });

  it('imports file uploads as array-valued inputs', () => {
    const { schema, warnings } = importer.import({
      components: [{ type: 'file', key: 'docs', label: 'Documents', input: true }],
    });
    expect(schema.fields[0]).toMatchObject({
      kind: 'input',
      type: 'file',
      dataType: 'array',
    });
    expect(warnings).toEqual([]);
  });

  it('maps script-driven options to a host-provider contract without executing code', () => {
    const { schema, warnings } = importer.import({
      components: [
        {
          type: 'select',
          key: 'featureGroup',
          label: 'Group',
          input: true,
          dataSrc: 'custom',
          refreshOn: 'data',
          data: { custom: 'values = fetchSomething();' },
        },
      ],
    });
    const select = schema.fields[0] as InputField;
    expect(select.optionsSource).toEqual({
      type: 'provider',
      name: 'featureGroup',
      refreshOn: 'data',
    });
    expect(select.props?.['optionsScript']).toContain('fetchSomething');
    expect(warnings).toContainEqual(
      expect.objectContaining({ code: 'dynamic-options', source: 'featureGroup' }),
    );
  });

  it('maps url and json option sources declaratively', () => {
    const { schema } = importer.import({
      components: [
        {
          type: 'select',
          key: 'city',
          input: true,
          dataSrc: 'url',
          data: { url: 'https://api.example.com/cities' },
          valueProperty: 'id',
        },
        {
          type: 'select',
          key: 'size',
          input: true,
          dataSrc: 'json',
          data: { json: [{ label: 'Small', value: 's' }, { label: 'Large', value: 'l' }] },
        },
      ],
    });
    expect((schema.fields[0] as InputField).optionsSource).toEqual({
      type: 'remote',
      url: 'https://api.example.com/cities',
      valueKey: 'id',
    });
    expect((schema.fields[1] as InputField).options).toEqual([
      { label: 'Small', value: 's' },
      { label: 'Large', value: 'l' },
    ]);
  });

  it('flags scripted default values and preserves the script for migration', () => {
    const { schema, warnings } = importer.import({
      components: [
        {
          type: 'textfield',
          key: '_id',
          input: true,
          hidden: true,
          customDefaultValue: "value = data._id ? data._id.$oid : '';",
        },
      ],
    });
    const field = schema.fields[0] as InputField;
    expect(field.props?.['valueScript']).toContain('$oid');
    expect(warnings).toContainEqual(
      expect.objectContaining({ code: 'unsupported-value-script', source: '_id' }),
    );
  });

  it('produces a schema the engine can run end-to-end', () => {
    const { schema } = importer.import(LEGACY_FIXTURE);
    const engine = createFormEngine(schema);

    // conditional field hidden until plan === 'pro'
    expect(engine.isVisible('proCode')).toBe(false);
    engine.setValue('plan', 'pro');
    expect(engine.isVisible('proCode')).toBe(true);

    engine.setValue('firstName', 'Ada');
    engine.setValue('email', 'ada@lovelace.dev');
    engine.setValue('proCode', 'X1');
    engine.setValue('employer.company', 'Analytical Engines');

    const result = engine.submit();
    expect(result.ok).toBe(true);
    expect(result.data).toMatchObject({
      firstName: 'Ada',
      newsletter: true,
      employer: { company: 'Analytical Engines' },
    });
  });
});
