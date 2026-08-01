import { ChangeDetectionStrategy, Component, OnInit, signal } from '@angular/core';
import { JsonPipe } from '@angular/common';
import { FormRendererComponent } from '@mosaicoo/form-angular';
import { FormDesignerComponent } from '@mosaicoo/form-angular/designer';
import type {
  FieldOption,
  FormSchema,
  MessageResolver,
  OptionsProviderRegistry,
  SubmitResult,
} from '@mosaicoo/form-core';

interface PlaygroundConfig {
  apiUrl: string;
  apiKey: string;
}

interface FormEntry {
  id?: string;
  formName: string;
  view: string;
  form: string;
}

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

        @if (!config()) {
          <p class="hint">
            Sem <code>config.local.json</code> — modo offline com o form de exemplo.
          </p>
        } @else if (!token()) {
          <form class="login" (submit)="login($event)">
            <input name="email" type="email" placeholder="E-mail" required [value]="email()" (input)="email.set(asValue($event))" />
            <input name="password" type="password" placeholder="Senha" required [value]="password()" (input)="password.set(asValue($event))" />
            <button type="submit" [disabled]="busy()">Entrar</button>
            @if (loginError()) {
              <p class="error">{{ loginError() }}</p>
            }
          </form>
        } @else {
          <nav class="form-list">
            @for (entry of forms(); track entry.formName) {
              <button
                type="button"
                [class.is-active]="selected()?.formName === entry.formName"
                (click)="select(entry)"
              >
                {{ entry.formName }}
              </button>
            } @empty {
              <p class="hint">Nenhum form com view=FORM na API.</p>
            }
          </nav>
        }

        <button type="button" class="example" (click)="selectExample()">Form de exemplo</button>
        <button type="button" class="example" (click)="selectWizardExample()">Exemplo wizard</button>
        <label class="theme-toggle">
          <input type="checkbox" [checked]="hostTheme()" (change)="hostTheme.set(!hostTheme())" />
          Tema do host (ponte de DS)
        </label>
      </aside>

      <main class="stage" [class.host-theme]="hostTheme()">
        @if (source() !== null) {
          <div class="card">
            <div class="card-head">
              <h2>{{ selected()?.formName || 'exemplo' }}</h2>
              <button type="button" class="mode-toggle" (click)="toggleDesign()">
                {{ designing() ? '▶ Renderizar' : '✏ Design' }}
              </button>
            </div>
            @if (designing()) {
              <mform-designer
                [schema]="editedSchema()"
                [source]="editedSchema() ? null : source()"
                (schemaChanged)="editedSchema.set($event)"
              />
            } @else {
              <mform-renderer
                [schema]="editedSchema()"
                [source]="editedSchema() ? null : source()"
                [optionsProviders]="optionsProviders"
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
  readonly config = signal<PlaygroundConfig | null>(null);
  readonly token = signal<string | null>(sessionStorage.getItem('mform-token'));
  readonly email = signal('');
  readonly password = signal('');
  readonly busy = signal(false);
  readonly loginError = signal('');
  readonly forms = signal<FormEntry[]>([]);
  readonly selected = signal<FormEntry | null>(null);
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

  async ngOnInit(): Promise<void> {
    try {
      const response = await fetch('config.local.json');
      if (response.ok) {
        this.config.set((await response.json()) as PlaygroundConfig);
        if (this.token()) await this.loadForms();
      }
    } catch {
      /* modo offline */
    }
    if (this.source() === null) this.selectExample();
  }

  asValue(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  async login(event: Event): Promise<void> {
    event.preventDefault();
    const config = this.config();
    if (!config) return;
    this.busy.set(true);
    this.loginError.set('');
    try {
      const response = await fetch(`${config.apiUrl}/User/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Api-Key': config.apiKey },
        body: JSON.stringify({ email: this.email(), password: this.password() }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = (await response.json()) as { token: string };
      this.token.set(body.token);
      sessionStorage.setItem('mform-token', body.token);
      await this.loadForms();
    } catch (error) {
      this.loginError.set('Falha no login: ' + String(error));
    } finally {
      this.busy.set(false);
    }
  }

  private async loadForms(): Promise<void> {
    const config = this.config();
    const token = this.token();
    if (!config || !token) return;
    const response = await fetch(`${config.apiUrl}/CustomForm`, {
      headers: { 'X-Api-Key': config.apiKey, Authorization: `Bearer ${token}` },
    });
    if (response.status === 401) {
      this.token.set(null);
      sessionStorage.removeItem('mform-token');
      return;
    }
    const all = (await response.json()) as FormEntry[];
    this.forms.set(all.filter((f) => f.view === 'FORM'));
  }

  select(entry: FormEntry): void {
    this.selected.set(entry);
    this.resetView();
    this.source.set(entry.form);
  }

  selectExample(): void {
    this.selected.set(null);
    this.resetView();
    this.source.set(EXAMPLE_FORM);
  }

  selectWizardExample(): void {
    this.selected.set(null);
    this.resetView();
    this.source.set(EXAMPLE_WIZARD);
  }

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
  // Substituem os scripts embutidos do acervo: o host resolve as listas
  // dinâmicas com chamada autenticada própria (aqui, o catálogo /Feature).

  private featureCatalog: Array<Record<string, unknown>> | null = null;

  readonly optionsProviders: OptionsProviderRegistry = {
    featureGroup: async () => {
      const catalog = await this.loadFeatureCatalog();
      const groups = new Set<string>();
      for (const feature of catalog) {
        const group = String(feature['featureGroup'] ?? feature['FeatureGroup'] ?? '');
        if (group) groups.add(group);
      }
      return [...groups].map((group) => ({ label: group, value: group }));
    },
    name: async (): Promise<FieldOption[]> => {
      const catalog = await this.loadFeatureCatalog();
      return catalog.map((feature) => {
        const group = String(feature['featureGroup'] ?? feature['FeatureGroup'] ?? '');
        const name = String(feature['name'] ?? feature['Name'] ?? '');
        const display = String(feature['displayName'] ?? feature['DisplayName'] ?? name);
        return { label: `${group} · ${display}`, value: name };
      });
    },
  };

  private async loadFeatureCatalog(): Promise<Array<Record<string, unknown>>> {
    if (this.featureCatalog) return this.featureCatalog;
    const config = this.config();
    const token = this.token();
    if (!config || !token) return [];
    try {
      const response = await fetch(`${config.apiUrl}/Feature`, {
        headers: { 'X-Api-Key': config.apiKey, Authorization: `Bearer ${token}` },
      });
      if (!response.ok) return [];
      this.featureCatalog = (await response.json()) as Array<Record<string, unknown>>;
      return this.featureCatalog;
    } catch {
      return [];
    }
  }
}
