import { ChangeDetectionStrategy, Component, OnInit, signal } from '@angular/core';
import { JsonPipe } from '@angular/common';
import { FormRendererComponent } from '@mosaicoo/form-angular';
import { FormDesignerComponent, type CatalogGroup } from '@mosaicoo/form-angular/designer';
import { generateKey } from '@mosaicoo/form-core';
import type {
  FieldOption,
  FormSchema,
  MessageResolver,
  OptionsProviderRegistry,
  SubmitResult,
} from '@mosaicoo/form-core';

/**
 * Definition in the components-tree dialect, converted at render time by the
 * `legacy` importer. Exercises the most common field types.
 */
const EXAMPLE_FORM = {
  display: 'form',
  components: [
    {
      type: 'columns',
      key: 'cols',
      columns: [
        {
          width: 6,
          components: [
            { type: 'textfield', key: 'name', label: 'Name', input: true, validate: { required: true, minLength: 3 } },
          ],
        },
        {
          width: 6,
          components: [
            { type: 'email', key: 'email', label: 'Email', input: true, validate: { required: true } },
          ],
        },
      ],
    },
    {
      type: 'select',
      key: 'plan',
      label: 'Plan',
      input: true,
      data: { values: [{ label: 'Basic', value: 'basic' }, { label: 'Pro', value: 'pro' }] },
    },
    {
      type: 'textfield',
      key: 'proCode',
      label: 'Pro code',
      input: true,
      validate: { required: true },
      conditional: { show: true, when: 'plan', eq: 'pro' },
    },
    {
      type: 'datagrid',
      key: 'phones',
      label: 'Phones',
      input: true,
      components: [
        { type: 'textfield', key: 'label', label: 'Label', input: true },
        { type: 'phoneNumber', key: 'number', label: 'Number', input: true, validate: { required: true } },
      ],
    },
    { type: 'tags', key: 'interests', label: 'Interests (custom host component)', input: true },
    { type: 'checkbox', key: 'terms', label: 'I accept the terms', input: true, validate: { required: true } },
    { type: 'button', key: 'submit', label: 'Submit', action: 'submit', input: true },
  ],
};

/** Wizard mode: three steps, each validated before moving on. */
const EXAMPLE_WIZARD = {
  display: 'wizard',
  components: [
    {
      type: 'panel',
      key: 'identification',
      title: 'Identification',
      components: [
        { type: 'textfield', key: 'fullName', label: 'Full name', input: true, validate: { required: true, minLength: 3 } },
        { type: 'email', key: 'email', label: 'Email', input: true, validate: { required: true } },
      ],
    },
    {
      type: 'panel',
      key: 'address',
      title: 'Address',
      components: [
        { type: 'textfield', key: 'city', label: 'City', input: true, validate: { required: true } },
        { type: 'textfield', key: 'state', label: 'State', input: true, validate: { required: true, maxLength: 2 } },
      ],
    },
    {
      type: 'panel',
      key: 'confirmation',
      title: 'Confirmation',
      components: [
        { type: 'textarea', key: 'notes', label: 'Notes', input: true },
        { type: 'checkbox', key: 'confirmed', label: 'I confirm the information above', input: true, validate: { required: true } },
      ],
    },
  ],
};

/**
 * Native schema (no importer involved) showing input masks, a reference field
 * with autocomplete, calculations inside a data grid, an expression-based
 * condition and asynchronous validation.
 */
const EXAMPLE_PROPOSAL = {
  version: 1,
  settings: { clearOnHide: true },
  fields: [
    {
      kind: 'container', key: 'proposal', type: 'panel', dataScope: 'inherit', label: 'Proposal',
      children: [
        {
          kind: 'container', key: 'cols', type: 'columns', dataScope: 'inherit',
          children: [
            {
              kind: 'input', key: 'customer', type: 'text', label: 'Customer', dataType: 'string',
              validators: [{ type: 'required' }],
            },
            {
              kind: 'input', key: 'taxId', type: 'text', label: 'Tax ID', dataType: 'string',
              format: { mask: '000-00-0000' },
              validators: [{ type: 'required' }, { type: 'minLength', value: 9 }],
            },
          ],
          columns: [
            { width: 7, children: [0] },
            { width: 5, children: [1] },
          ],
        },
        {
          kind: 'input', key: 'code', type: 'text', label: 'Proposal code', dataType: 'string',
          description: 'Validated asynchronously: "PROP-1" is already taken',
          validators: [{ type: 'required' }, { type: 'custom', name: 'codeAvailable' }],
        },
        {
          kind: 'input', key: 'property', type: 'reference', label: 'Property', dataType: 'string',
          placeholder: 'Search by name…',
          optionsSource: { type: 'provider', name: 'properties' },
          validators: [{ type: 'required' }],
        },
      ],
    },
    {
      kind: 'container', key: 'items', type: 'datagrid', dataScope: 'array', label: 'Items',
      children: [
        { kind: 'input', key: 'description', type: 'text', label: 'Description', dataType: 'string' },
        { kind: 'input', key: 'qty', type: 'number', label: 'Qty', dataType: 'number', defaultValue: 1 },
        { kind: 'input', key: 'price', type: 'currency', label: 'Price', dataType: 'number' },
        {
          kind: 'input', key: 'subtotal', type: 'currency', label: 'Subtotal', dataType: 'number',
          calculate: 'qty * price',
        },
      ],
    },
    {
      kind: 'input', key: 'total', type: 'currency', label: 'Total', dataType: 'number',
      calculate: 'sum(items.*.subtotal)',
      props: { prefix: '$' },
    },
    {
      kind: 'input', key: 'discountReason', type: 'textarea', label: 'Discount justification',
      dataType: 'string',
      description: 'Shown when the total exceeds 10,000 (expression condition)',
      conditional: { show: true, expression: 'total > 10000' },
      validators: [{ type: 'required' }],
    },
    { kind: 'static', key: 'send', type: 'button', label: 'Send proposal', props: { action: 'submit' } },
  ],
} as const;

/**
 * Extensions: a host component (a kanban board) used as a field, multi-value
 * select, an image gallery, locale-aware numbers and a condition resolved per
 * ROW inside a data grid.
 */
const EXAMPLE_EXTENSIONS = {
  version: 1,
  fields: [
    {
      kind: 'input', key: 'board', type: 'kanban', label: 'Planning (host component)',
      dataType: 'object',
      description: 'Registered by the application; the library does not know this type',
      props: { columns: ['Backlog', 'In progress', 'Done'] },
    },
    {
      kind: 'input', key: 'channels', type: 'select', label: 'Contact channels', dataType: 'array',
      multiple: true,
      description: 'Hold Ctrl/Cmd to pick several',
      options: [
        { label: 'Email', value: 'email' },
        { label: 'Phone', value: 'phone' },
        { label: 'Chat', value: 'chat' },
        { label: 'In person', value: 'in-person' },
      ],
      validators: [{ type: 'minLength', value: 1 }],
    },
    {
      kind: 'input', key: 'gallery', type: 'image', label: 'Gallery (thumbnails)',
      dataType: 'array',
      files: { accept: 'image/*', maxSize: 2 * 1024 * 1024 },
      description: 'Thumbnails with removal; up to 2 MB per file',
      validators: [{ type: 'maxLength', value: 4 }],
    },
    {
      kind: 'container', key: 'finance', type: 'accordion', dataScope: 'inherit',
      children: [
        {
          kind: 'container', key: 'sec-amounts', type: 'panel', dataScope: 'inherit',
          label: 'Amounts (locale-aware)',
          children: [
            {
              kind: 'input', key: 'budget', type: 'currency', label: 'Budget (pt-BR, BRL)', dataType: 'number',
              format: { number: { locale: 'pt-BR', style: 'currency', currency: 'BRL' } },
              description: 'Formatted when the field loses focus; the stored value is a plain number',
              defaultValue: 1234.5,
            },
            {
              kind: 'input', key: 'discount', type: 'number', label: 'Discount', dataType: 'number',
              format: { number: { locale: 'en-US', style: 'percent' } },
              defaultValue: 0.15,
            },
          ],
        },
        {
          kind: 'container', key: 'sec-notes', type: 'panel', dataScope: 'inherit',
          label: 'Notes',
          children: [
            { kind: 'input', key: 'notes', type: 'textarea', label: 'Notes', dataType: 'string' },
          ],
        },
      ],
    },
    {
      kind: 'container', key: 'tasks', type: 'datagrid', dataScope: 'array', label: 'Tasks',
      children: [
        { kind: 'input', key: 'title', type: 'text', label: 'Title', dataType: 'string' },
        {
          kind: 'input', key: 'priority', type: 'select', label: 'Priority', dataType: 'string',
          options: [
            { label: 'Normal', value: 'normal' },
            { label: 'Urgent', value: 'urgent' },
          ],
          defaultValue: 'normal',
        },
        {
          kind: 'input', key: 'reason', type: 'text', label: 'Why is it urgent?',
          dataType: 'string',
          conditional: { show: true, expression: "priority == 'urgent'" },
          validators: [{ type: 'required' }],
        },
      ],
    },
    { kind: 'static', key: 'send', type: 'button', label: 'Submit', props: { action: 'submit' } },
  ],
} as const;

/** Host-defined validation messages, plugged in through the MessageResolver contract. */
const CUSTOM_MESSAGES: Record<string, string> = {
  required: 'Please fill in {{label}}',
  minLength: '{{label}} needs at least {{value}} characters',
  maxLength: '{{label}} accepts at most {{value}} characters',
  pattern: '{{label}} does not match the expected format',
  min: '{{label}} must be {{value}} or more',
  max: '{{label}} must be {{value}} or less',
  email: '{{label}} must be a valid email address',
  custom: '{{label}} is not valid',
};

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormRendererComponent, FormDesignerComponent, JsonPipe],
  styleUrl: './app.component.scss',
  template: `
    <div class="shell">
      <aside class="sidebar">
        <h1>Mosaicoo Form</h1>
        <p class="tagline">Renderer and designer playground</p>

        <button type="button" class="example" (click)="selectExample()">Basic form</button>
        <button type="button" class="example" (click)="selectWizardExample()">Wizard</button>
        <button type="button" class="example" (click)="selectProposalExample()">Proposal (advanced)</button>
        <button type="button" class="example" (click)="selectExtensionsExample()">Extensions</button>
        <label class="theme-toggle">
          <input type="checkbox" [checked]="hostTheme()" (change)="hostTheme.set(!hostTheme())" />
          Host theme (token override)
        </label>
      </aside>

      <main class="stage" [class.host-theme]="hostTheme()">
        @if (source() !== null) {
          <div class="card">
            <div class="card-head">
              <h2>{{ title() }}</h2>
              <button type="button" class="mode-toggle" (click)="toggleDesign()">
                {{ designing() ? '▶ Render' : '✏ Design' }}
              </button>
            </div>
            @if (designing()) {
              <mform-designer
                [schema]="editedSchema()"
                [source]="editedSchema() ? null : source()"
                [extraCatalog]="hostPalette"
                (schemaChanged)="editedSchema.set($event)"
              />
            } @else {
              <mform-renderer
                [schema]="editedSchema()"
                [source]="editedSchema() ? null : source()"
                [optionsProviders]="optionsProviders"
                [validators]="hostValidators"
                [messages]="customMessages"
                (submitted)="onSubmitted($event)"
                (valueChanged)="lastData.set($event)"
              />
            }
          </div>
          @if (!designing()) {
            <div class="card output">
              <h3>Data</h3>
              <pre>{{ lastData() | json }}</pre>
              @if (lastResult(); as result) {
                <h3>Last submit</h3>
                <p [class.ok]="result.ok" [class.error]="!result.ok">
                  {{ result.ok ? 'valid ✓' : result.errors.length + ' error(s)' }}
                </p>
              }
            </div>
          }
        } @else {
          <p class="hint">Pick an example on the left.</p>
        }
      </main>
    </div>
  `,
})
export class AppComponent implements OnInit {
  readonly title = signal('Basic form');
  readonly source = signal<unknown>(null);
  readonly lastData = signal<Record<string, unknown>>({});
  readonly lastResult = signal<SubmitResult | null>(null);
  readonly hostTheme = signal(false);
  readonly designing = signal(false);
  /** Schema produced in the designer; when set, it is rendered instead of the source. */
  readonly editedSchema = signal<FormSchema | null>(null);

  toggleDesign(): void {
    this.designing.set(!this.designing());
  }

  ngOnInit(): void {
    this.selectExample();
  }

  selectExample(): void {
    this.show('Basic form', EXAMPLE_FORM);
  }

  selectWizardExample(): void {
    this.show('Wizard', EXAMPLE_WIZARD);
  }

  selectProposalExample(): void {
    this.show('Proposal', EXAMPLE_PROPOSAL);
  }

  selectExtensionsExample(): void {
    this.show('Extensions', EXAMPLE_EXTENSIONS);
  }

  /**
   * Host palette: custom types registered through dependency injection can
   * also be offered in the designer through `extraCatalog`.
   */
  readonly hostPalette: CatalogGroup[] = [
    {
      label: 'Host components',
      entries: [
        {
          type: 'kanban',
          label: 'Kanban board',
          icon: '▤',
          create: (schema) => ({
            kind: 'input',
            key: generateKey(schema, 'board'),
            type: 'kanban',
            label: 'Board',
            dataType: 'object',
            props: { columns: ['To do', 'Doing', 'Done'] },
          }),
        },
        {
          type: 'tags',
          label: 'Tags (host)',
          icon: '⌗',
          create: (schema) => ({
            kind: 'input',
            key: generateKey(schema, 'tags'),
            type: 'tags',
            label: 'Tags',
            dataType: 'array',
          }),
        },
      ],
    },
  ];

  /** Host validators; the asynchronous one simulates a server-side check. */
  readonly hostValidators = {
    codeAvailable: async (value: unknown): Promise<boolean | string> => {
      await new Promise((resolve) => setTimeout(resolve, 400));
      return String(value).toUpperCase() !== 'PROP-1' || 'This code is already in use';
    },
  };

  readonly customMessages: MessageResolver = (rule, field, spec) => {
    const explicit = spec && 'message' in spec ? spec.message : undefined;
    const template = explicit ?? CUSTOM_MESSAGES[rule.split(':')[0] ?? ''] ?? '{{label}} is not valid';
    const value = spec && 'value' in spec ? String((spec as { value: unknown }).value) : '';
    return template
      .replace(/\{\{\s*label\s*\}\}/g, field.label ?? field.key)
      .replace(/\{\{\s*value\s*\}\}/g, value);
  };

  /**
   * The host resolves dynamic option lists. Here a local catalog is filtered
   * by the typed text; a real application would call an authenticated API.
   */
  readonly optionsProviders: OptionsProviderRegistry = {
    properties: async ({ query }) => {
      const catalog: FieldOption[] = [
        { label: 'Apartment 301, Aurora Building', value: 'P-001' },
        { label: 'House 12, Lakeside Estate', value: 'P-002' },
        { label: 'Office 1204, Harbor Tower', value: 'P-003' },
        { label: 'Warehouse 7, Industrial Park', value: 'P-004' },
      ];
      const filter = (query ?? '').toLowerCase();
      return catalog.filter((item) => item.label.toLowerCase().includes(filter));
    },
  };

  onSubmitted(result: SubmitResult): void {
    this.lastResult.set(result);
    if (result.ok) this.lastData.set(result.data);
  }

  private show(title: string, source: unknown): void {
    this.title.set(title);
    this.lastResult.set(null);
    this.lastData.set({});
    this.editedSchema.set(null);
    this.designing.set(false);
    this.source.set(source);
  }
}
