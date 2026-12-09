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

/** Exemplo local para uso sem API (exercita os principais tipos de campo). */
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
            { type: 'textfield', key: 'name', label: 'Nome', input: true, validate: { required: true, minLength: 3 } },
          ],
        },
        {
          width: 6,
          components: [
            { type: 'email', key: 'email', label: 'E-mail', input: true, validate: { required: true } },
          ],
        },
      ],
    },
    {
      type: 'select',
      key: 'plan',
      label: 'Plano',
      input: true,
      data: { values: [{ label: 'Básico', value: 'basic' }, { label: 'Pro', value: 'pro' }] },
    },
    {
      type: 'textfield',
      key: 'proCode',
      label: 'Código Pro',
      input: true,
      validate: { required: true },
      conditional: { show: true, when: 'plan', eq: 'pro' },
    },
    {
      type: 'datagrid',
      key: 'phones',
      label: 'Telefones',
      input: true,
      components: [
        { type: 'textfield', key: 'label', label: 'Identificação', input: true },
        { type: 'phoneNumber', key: 'number', label: 'Número', input: true, validate: { required: true } },
      ],
    },
    { type: 'tags', key: 'interesses', label: 'Interesses (componente custom do host)', input: true },
    { type: 'checkbox', key: 'terms', label: 'Aceito os termos', input: true, validate: { required: true } },
    { type: 'button', key: 'submit', label: 'Enviar', action: 'submit', input: true },
  ],
};

/** Exemplo em modo wizard: 3 passos com validação por passo. */
const EXAMPLE_WIZARD = {
  display: 'wizard',
  components: [
    {
      type: 'panel',
      key: 'identificacao',
      title: 'Identificação',
      components: [
        { type: 'textfield', key: 'nome', label: 'Nome completo', input: true, validate: { required: true, minLength: 3 } },
        { type: 'email', key: 'email', label: 'E-mail', input: true, validate: { required: true } },
      ],
    },
    {
      type: 'panel',
      key: 'endereco',
      title: 'Endereço',
      components: [
        { type: 'textfield', key: 'cidade', label: 'Cidade', input: true, validate: { required: true } },
        { type: 'textfield', key: 'uf', label: 'UF', input: true, validate: { required: true, maxLength: 2 } },
      ],
    },
    {
      type: 'panel',
      key: 'confirmacao',
      title: 'Confirmação',
      components: [
        { type: 'textarea', key: 'observacoes', label: 'Observações', input: true },
        { type: 'checkbox', key: 'confirmo', label: 'Confirmo os dados', input: true, validate: { required: true } },
      ],
    },
  ],
};

/**
 * Exemplo "CRM": prova dos recursos profissionais — máscara, referência com
 * autocomplete, cálculos em datagrid, condição por expressão e validação
 * assíncrona. Schema NATIVO (não passa pelo importador).
 */
const EXAMPLE_CRM = {
  version: 1,
  settings: { clearOnHide: true },
  fields: [
    {
      kind: 'container', key: 'proposta', type: 'panel', dataScope: 'inherit', label: 'Proposta',
      children: [
        {
          kind: 'container', key: 'cols', type: 'columns', dataScope: 'inherit',
          children: [
            {
              kind: 'input', key: 'cliente', type: 'text', label: 'Cliente', dataType: 'string',
              validators: [{ type: 'required' }],
            },
            {
              kind: 'input', key: 'cpf', type: 'text', label: 'CPF', dataType: 'string',
              format: { mask: '000.000.000-00' },
              validators: [{ type: 'required' }, { type: 'minLength', value: 11 }],
            },
          ],
          columns: [
            { width: 7, children: [0] },
            { width: 5, children: [1] },
          ],
        },
        {
          kind: 'input', key: 'codigo', type: 'text', label: 'Código da proposta', dataType: 'string',
          description: 'Validado no servidor (assíncrono) — "PROP-1" já existe',
          validators: [{ type: 'required' }, { type: 'custom', name: 'codigoDisponivel' }],
        },
        {
          kind: 'input', key: 'imovel', type: 'reference', label: 'Imóvel', dataType: 'string',
          placeholder: 'Busque pelo nome…',
          optionsSource: { type: 'provider', name: 'imoveis' },
          validators: [{ type: 'required' }],
        },
      ],
    },
    {
      kind: 'container', key: 'itens', type: 'datagrid', dataScope: 'array', label: 'Itens',
      children: [
        { kind: 'input', key: 'descricao', type: 'text', label: 'Descrição', dataType: 'string' },
        { kind: 'input', key: 'qtd', type: 'number', label: 'Qtd', dataType: 'number', defaultValue: 1 },
        { kind: 'input', key: 'valor', type: 'currency', label: 'Valor', dataType: 'number' },
        {
          kind: 'input', key: 'subtotal', type: 'currency', label: 'Subtotal', dataType: 'number',
          calculate: 'qtd * valor',
        },
      ],
    },
    {
      kind: 'input', key: 'total', type: 'currency', label: 'Total', dataType: 'number',
      calculate: 'sum(itens.*.subtotal)',
      props: { prefix: 'R$' },
    },
    {
      kind: 'input', key: 'justificativa', type: 'textarea', label: 'Justificativa de desconto',
      dataType: 'string',
      description: 'Aparece quando o total passa de 10.000 (condição por expressão)',
      conditional: { show: true, expression: 'total > 10000' },
      validators: [{ type: 'required' }],
    },
    { kind: 'static', key: 'enviar', type: 'button', label: 'Enviar proposta', props: { action: 'submit' } },
  ],
} as const;

/**
 * Exemplo “Extensões”: componente externo (kanban) como campo, multi-seleção,
 * galeria de imagens e condicional resolvida por LINHA dentro do datagrid.
 */
const EXAMPLE_EXTENSOES = {
  version: 1,
  fields: [
    {
      kind: 'input', key: 'quadro', type: 'kanban', label: 'Planejamento (componente do host)',
      dataType: 'object',
      description: 'Componente externo registrado pela aplicação — a lib não o conhece',
      props: { columns: ['Backlog', 'Em curso', 'Concluído'] },
    },
    {
      kind: 'input', key: 'canais', type: 'select', label: 'Canais de contato', dataType: 'array',
      multiple: true,
      description: 'Segure Ctrl/Cmd para escolher vários',
      options: [
        { label: 'E-mail', value: 'email' },
        { label: 'Telefone', value: 'telefone' },
        { label: 'WhatsApp', value: 'whatsapp' },
        { label: 'Presencial', value: 'presencial' },
      ],
      validators: [{ type: 'minLength', value: 1 }],
    },
    {
      kind: 'input', key: 'galeria', type: 'image', label: 'Galeria (thumbnails)',
      dataType: 'array',
      files: { accept: 'image/*', maxSize: 2 * 1024 * 1024 },
      description: 'Miniaturas com remoção; até 2 MB por arquivo',
      validators: [{ type: 'maxLength', value: 4 }],
    },
    {
      kind: 'container', key: 'financeiro', type: 'accordion', dataScope: 'inherit',
      children: [
        {
          kind: 'container', key: 'sec-valores', type: 'panel', dataScope: 'inherit',
          label: 'Valores (moeda por locale)',
          children: [
            {
              kind: 'input', key: 'orcamento', type: 'currency', label: 'Orçamento', dataType: 'number',
              format: { number: { locale: 'pt-BR', style: 'currency', currency: 'BRL' } },
              description: 'Formata ao sair do campo; o dado salvo é o número puro',
              defaultValue: 1234.5,
            },
            {
              kind: 'input', key: 'desconto', type: 'number', label: 'Desconto', dataType: 'number',
              format: { number: { locale: 'pt-BR', style: 'percent' } },
              defaultValue: 0.15,
            },
          ],
        },
        {
          kind: 'container', key: 'sec-obs', type: 'panel', dataScope: 'inherit',
          label: 'Observações',
          children: [
            { kind: 'input', key: 'obs', type: 'textarea', label: 'Notas', dataType: 'string' },
          ],
        },
      ],
    },
    {
      kind: 'container', key: 'tarefas', type: 'datagrid', dataScope: 'array', label: 'Tarefas',
      children: [
        { kind: 'input', key: 'titulo', type: 'text', label: 'Título', dataType: 'string' },
        {
          kind: 'input', key: 'prioridade', type: 'select', label: 'Prioridade', dataType: 'string',
          options: [
            { label: 'Normal', value: 'normal' },
            { label: 'Urgente', value: 'urgente' },
          ],
          defaultValue: 'normal',
        },
        {
          kind: 'input', key: 'justificativa', type: 'text', label: 'Por que é urgente?',
          dataType: 'string',
          conditional: { show: true, expression: "prioridade == 'urgente'" },
          validators: [{ type: 'required' }],
        },
      ],
    },
    { kind: 'static', key: 'enviar', type: 'button', label: 'Enviar', props: { action: 'submit' } },
  ],
} as const;

/** Mensagens de validação em PT-BR — demonstração do MessageResolver do host. */
const MENSAGENS_PT_BR: Record<string, string> = {
  required: '{{label}} é obrigatório',
  minLength: '{{label}} deve ter pelo menos {{value}} caracteres',
  maxLength: '{{label}} deve ter no máximo {{value}} caracteres',
  pattern: '{{label}} não está no formato esperado',
  min: '{{label}} deve ser {{value}} ou maior',
  max: '{{label}} deve ser {{value}} ou menor',
  email: '{{label}} deve ser um e-mail válido',
  custom: '{{label}} é inválido',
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
        <p class="tagline">Playground do renderer</p>

        <button type="button" class="example" (click)="selectExample()">Form de exemplo</button>
        <button type="button" class="example" (click)="selectWizardExample()">Exemplo wizard</button>
        <button type="button" class="example" (click)="selectCrmExample()">Exemplo CRM (avançado)</button>
        <button type="button" class="example" (click)="selectExtensoesExample()">Exemplo extensões</button>
        <label class="theme-toggle">
          <input type="checkbox" [checked]="hostTheme()" (change)="hostTheme.set(!hostTheme())" />
          Tema do host (ponte de DS)
        </label>
      </aside>

      <main class="stage" [class.host-theme]="hostTheme()">
        @if (source() !== null) {
          <div class="card">
            <div class="card-head">
              <h2>{{ title() }}</h2>
              <button type="button" class="mode-toggle" (click)="toggleDesign()">
                {{ designing() ? '▶ Renderizar' : '✏ Design' }}
              </button>
            </div>
            @if (designing()) {
              <mform-designer
                [schema]="editedSchema()"
                [source]="editedSchema() ? null : source()"
                [extraCatalog]="paletteDoHost"
                (schemaChanged)="editedSchema.set($event)"
              />
            } @else {
              <mform-renderer
                [schema]="editedSchema()"
                [source]="editedSchema() ? null : source()"
                [optionsProviders]="optionsProviders"
                [validators]="validadores"
                [messages]="mensagensPtBr"
                [labels]="{ previous: 'Anterior', next: 'Próximo', submit: 'Enviar', summary: '{{count}} campo(s) precisam de atenção:' }"
                (submitted)="onSubmitted($event)"
                (valueChanged)="lastData.set($event)"
              />
            }
          </div>
          @if (!designing()) {
            <div class="card output">
              <h3>Dados</h3>
              <pre>{{ lastData() | json }}</pre>
              @if (lastResult(); as result) {
                <h3>Último submit</h3>
                <p [class.ok]="result.ok" [class.error]="!result.ok">
                  {{ result.ok ? 'válido ✓' : result.errors.length + ' erro(s)' }}
                </p>
              }
            </div>
          }
        } @else {
          <p class="hint">Selecione um formulário ao lado.</p>
        }
      </main>
    </div>
  `,
})
export class AppComponent implements OnInit {
  readonly title = signal('Form de exemplo');
  readonly source = signal<unknown>(null);
  readonly lastData = signal<Record<string, unknown>>({});
  readonly lastResult = signal<SubmitResult | null>(null);
  readonly hostTheme = signal(false);
  readonly designing = signal(false);
  /** Schema produzido no Designer; ao renderizar, prevalece sobre a origem. */
  readonly editedSchema = signal<FormSchema | null>(null);

  toggleDesign(): void {
    this.designing.set(!this.designing());
  }

  ngOnInit(): void {
    this.selectExample();
  }

  selectExample(): void {
    this.title.set('Form de exemplo');
    this.resetView();
    this.source.set(EXAMPLE_FORM);
  }

  selectWizardExample(): void {
    this.title.set('Exemplo wizard');
    this.resetView();
    this.source.set(EXAMPLE_WIZARD);
  }

  selectCrmExample(): void {
    this.title.set('Exemplo CRM');
    this.resetView();
    this.source.set(EXAMPLE_CRM);
  }

  selectExtensoesExample(): void {
    this.title.set('Exemplo extensões');
    this.resetView();
    this.source.set(EXAMPLE_EXTENSOES);
  }

  /**
   * Palette do HOST: os tipos custom registrados por DI também podem ser
   * oferecidos no Designer via `extraCatalog` — a lib não os conhece.
   */
  readonly paletteDoHost: CatalogGroup[] = [
    {
      label: 'Componentes do host',
      entries: [
        {
          type: 'kanban',
          label: 'Quadro kanban',
          icon: '▤',
          create: (schema) => ({
            kind: 'input',
            key: generateKey(schema, 'quadro'),
            type: 'kanban',
            label: 'Quadro',
            dataType: 'object',
            props: { columns: ['A fazer', 'Fazendo', 'Feito'] },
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

  /** Validadores do host — o assíncrono simula checagem no servidor. */
  readonly validadores = {
    codigoDisponivel: async (value: unknown): Promise<boolean | string> => {
      await new Promise((resolve) => setTimeout(resolve, 400));
      return String(value).toUpperCase() !== 'PROP-1' || 'Este código já está em uso';
    },
  };

  private resetView(): void {
    this.lastResult.set(null);
    this.lastData.set({});
    this.editedSchema.set(null);
    this.designing.set(false);
  }

  /** Localização das mensagens de validação (contrato MessageResolver). */
  readonly mensagensPtBr: MessageResolver = (rule, field, spec) => {
    const explicit = spec && 'message' in spec ? spec.message : undefined;
    const template = explicit ?? MENSAGENS_PT_BR[rule.split(':')[0] ?? ''] ?? '{{label}} é inválido';
    const value = spec && 'value' in spec ? String((spec as { value: unknown }).value) : '';
    return template
      .replace(/\{\{\s*label\s*\}\}/g, field.label ?? field.key)
      .replace(/\{\{\s*value\s*\}\}/g, value);
  };

  onSubmitted(result: SubmitResult): void {
    this.lastResult.set(result);
    if (result.ok) this.lastData.set(result.data);
  }

  // -- options providers ----------------------------------------------------
  // O host resolve as listas dinâmicas (aqui, um catálogo local filtrado
  // pelo texto digitado; numa aplicação real, uma chamada autenticada).

  readonly optionsProviders: OptionsProviderRegistry = {
    // Autocomplete do campo `reference` do exemplo CRM (catálogo local).
    imoveis: async ({ query }) => {
      const catalogo: FieldOption[] = [
        { label: 'Apto 301 — Ed. Aurora, Boa Viagem', value: 'IMV-001' },
        { label: 'Casa 12 — Cond. Alphaville', value: 'IMV-002' },
        { label: 'Sala 1204 — Empresarial Moura', value: 'IMV-003' },
        { label: 'Galpão 7 — Distrito Industrial', value: 'IMV-004' },
      ];
      const filtro = (query ?? '').toLowerCase();
      return catalogo.filter((item) => item.label.toLowerCase().includes(filtro));
    },
  };

}
