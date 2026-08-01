import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { FormRendererComponent } from '@mosaicoo/form-angular';
import { FormDesignerComponent } from '@mosaicoo/form-angular/designer';
import type {
  FieldOption,
  FormSchema,
  MessageResolver,
  OptionsProviderRegistry,
  SubmitResult,
  ValidatorRegistry,
} from '@mosaicoo/form-core';
import { ENTIDADES, type CrmEntity } from './crm-schemas';
import { CrmStore, type CrmRecord } from './crm-store';

type View = 'lista' | 'form' | 'designer';

const MENSAGENS: Record<string, string> = {
  required: '{{label}} é obrigatório',
  minLength: '{{label}} deve ter pelo menos {{value}} caracteres',
  maxLength: '{{label}} deve ter no máximo {{value}} caracteres',
  pattern: '{{label}} não está no formato esperado',
  min: '{{label}} deve ser {{value}} ou maior',
  max: '{{label}} deve ser {{value}} ou menor',
  email: '{{label}} deve ser um e-mail válido',
  custom: '{{label}} é inválido',
};

/**
 * CRM Imobiliário — CASE DE VALIDAÇÃO do Mosaicoo Form.
 *
 * A aplicação consome exclusivamente a API pública da biblioteca: schemas
 * nativos autorados no host, engine/renderer/designer intocados, persistência
 * e relacionamentos por conta do host (localStorage aqui). Nenhuma linha do
 * núcleo conhece "imóvel", "lead" ou "proposta".
 */
@Component({
  selector: 'crm-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormRendererComponent, FormDesignerComponent],
  styleUrl: './app.component.scss',
  template: `
    <header class="topo">
      <h1>CRM Imobiliário <span class="sub">case de validação · Mosaicoo Form</span></h1>
      <nav>
        @for (entidade of entidades; track entidade.id) {
          <button
            type="button"
            [class.ativa]="ativa().id === entidade.id"
            (click)="abrirEntidade(entidade)"
          >
            {{ entidade.titulo }}
            <span class="badge">{{ store.records(entidade.id).length }}</span>
          </button>
        }
      </nav>
    </header>

    <main>
      @switch (view()) {
        @case ('lista') {
          <div class="barra">
            <h2>{{ ativa().titulo }}</h2>
            <div class="acoes">
              @if (store.hasDraft(ativa().id)) {
                <button type="button" class="sec" (click)="retomarRascunho()">Retomar rascunho</button>
              }
              <button type="button" class="sec" (click)="abrirDesigner()">✏ Formulário</button>
              <button type="button" class="pri" (click)="novo()">+ Novo</button>
            </div>
          </div>
          <table>
            <thead>
              <tr>
                @for (coluna of ativa().colunas; track coluna.path) {
                  <th>{{ coluna.label }}</th>
                }
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (registro of store.records(ativa().id); track registro.id) {
                <tr>
                  @for (coluna of ativa().colunas; track coluna.path) {
                    <td>{{ celula(registro, coluna.path) }}</td>
                  }
                  <td class="linha-acoes">
                    <button type="button" (click)="ver(registro)">👁</button>
                    <button type="button" (click)="editar(registro)">✏</button>
                    <button type="button" (click)="excluir(registro)">🗑</button>
                  </td>
                </tr>
              } @empty {
                <tr><td [attr.colspan]="ativa().colunas.length + 1" class="vazio">
                  Nenhum registro — clique em “+ Novo”.
                </td></tr>
              }
            </tbody>
          </table>
        }
        @case ('form') {
          <div class="barra">
            <h2>
              {{ modo() === 'readonly' ? 'Visualizar' : registroAtual() ? 'Editar' : 'Novo' }}
              · {{ ativa().schema.title }}
            </h2>
            <div class="acoes">
              @if (modo() === 'edit') {
                <button type="button" class="sec" (click)="salvarRascunho()">Salvar rascunho</button>
              }
              @if (modo() === 'readonly') {
                <button type="button" class="sec" (click)="modo.set('edit')">Editar</button>
              }
              <button type="button" class="sec" (click)="voltar()">← Voltar</button>
            </div>
          </div>
          @if (avisoRascunho()) {
            <p class="aviso">Rascunho salvo ✓</p>
          }
          <div class="cartao">
            <mform-renderer
              #renderer
              [schema]="schemaAtivo()"
              [initialData]="dadosIniciais()"
              [mode]="modo()"
              [optionsProviders]="referencias"
              [validators]="validadores"
              [messages]="mensagens"
              [labels]="{ previous: 'Anterior', next: 'Próximo', submit: 'Salvar', summary: '{{count}} campo(s) precisam de atenção:' }"
              [submitHandler]="persistir"
            />
          </div>
        }
        @case ('designer') {
          <div class="barra">
            <h2>Formulário · {{ ativa().titulo }}</h2>
            <div class="acoes">
              <button type="button" class="sec" (click)="restaurarSchema()">Restaurar padrão</button>
              <button type="button" class="sec" (click)="voltar()">← Voltar</button>
            </div>
          </div>
          <div class="cartao designer">
            <mform-designer
              [schema]="schemaAtivo()"
              (schemaChanged)="salvarSchema($event)"
            />
          </div>
        }
      }
    </main>
  `,
})
export class AppComponent {
  readonly store = inject(CrmStore);
  readonly entidades = ENTIDADES;

  readonly ativa = signal<CrmEntity>(ENTIDADES[0]!);
  readonly view = signal<View>('lista');
  readonly modo = signal<'edit' | 'readonly'>('edit');
  readonly registroAtual = signal<CrmRecord | null>(null);
  readonly dadosIniciais = signal<Record<string, unknown> | null>(null);
  readonly avisoRascunho = signal(false);
  readonly schemaAtivo = signal<FormSchema>(ENTIDADES[0]!.schema);

  private readonly renderer = viewChild<FormRendererComponent>('renderer');

  // -- navegação ------------------------------------------------------------

  abrirEntidade(entidade: CrmEntity): void {
    this.ativa.set(entidade);
    this.recarregarSchema();
    this.view.set('lista');
  }

  novo(): void {
    this.registroAtual.set(null);
    this.dadosIniciais.set(null);
    this.modo.set('edit');
    this.avisoRascunho.set(false);
    this.view.set('form');
  }

  editar(registro: CrmRecord): void {
    this.registroAtual.set(registro);
    this.dadosIniciais.set(registro);
    this.modo.set('edit');
    this.view.set('form');
  }

  ver(registro: CrmRecord): void {
    this.registroAtual.set(registro);
    this.dadosIniciais.set(registro);
    this.modo.set('readonly');
    this.view.set('form');
  }

  excluir(registro: CrmRecord): void {
    this.store.remove(this.ativa().id, registro.id);
  }

  voltar(): void {
    this.view.set('lista');
  }

  celula(registro: CrmRecord, path: string): string {
    const valor = registro[path];
    return valor === undefined || valor === null ? '—' : String(valor);
  }

  // -- persistência (contrato submitHandler) --------------------------------

  readonly persistir = async (result: SubmitResult): Promise<void> => {
    const id = this.registroAtual()?.id ?? `${this.ativa().id}-${this.store.records(this.ativa().id).length + 1}-${result.data['codigo'] ?? ''}`;
    this.store.upsert(this.ativa().id, { ...result.data, id });
    this.store.clearDraft(this.ativa().id);
    this.view.set('lista');
  };

  // -- rascunho -------------------------------------------------------------

  salvarRascunho(): void {
    const engine = this.renderer()?.engine();
    if (!engine) return;
    this.store.saveDraft(this.ativa().id, engine.snapshot());
    this.avisoRascunho.set(true);
    setTimeout(() => this.avisoRascunho.set(false), 2000);
  }

  retomarRascunho(): void {
    const draft = this.store.loadDraft(this.ativa().id);
    if (!draft) return;
    this.registroAtual.set(null);
    this.dadosIniciais.set(draft);
    this.modo.set('edit');
    this.view.set('form');
  }

  // -- designer (contrato SchemaStore) --------------------------------------

  abrirDesigner(): void {
    this.view.set('designer');
  }

  salvarSchema(schema: FormSchema): void {
    void this.store.save(this.ativa().id, schema);
    this.schemaAtivo.set(schema);
  }

  restaurarSchema(): void {
    this.store.resetSchema(this.ativa().id);
    this.recarregarSchema();
  }

  private recarregarSchema(): void {
    this.schemaAtivo.set(this.store.customSchema(this.ativa().id) ?? this.ativa().schema);
  }

  // -- integrações do host --------------------------------------------------

  /** Relacionamentos: referências resolvidas contra os cadastros do CRM. */
  readonly referencias: OptionsProviderRegistry = {
    imoveis: ({ query }) => this.buscar('imoveis', 'titulo', query),
    leads: ({ query }) => this.buscar('leads', 'nome', query),
  };

  private buscar(entidade: string, rotulo: string, query?: string): FieldOption[] {
    const filtro = (query ?? '').toLowerCase();
    return this.store
      .records(entidade)
      .filter((r) => String(r[rotulo] ?? '').toLowerCase().includes(filtro))
      .map((r) => ({ label: String(r[rotulo] ?? r.id), value: r.id }));
  }

  /** Unicidade real contra o cadastro (assíncrono). */
  readonly validadores: ValidatorRegistry = {
    codigoUnico: async (value) => {
      await new Promise((resolve) => setTimeout(resolve, 250)); // simula rede
      const duplicado = this.store
        .records(this.ativa().id)
        .some((r) => r['codigo'] === value && r.id !== this.registroAtual()?.id);
      return !duplicado || 'Este código já está cadastrado';
    },
  };

  readonly mensagens: MessageResolver = (rule, field, spec) => {
    const explicit = spec && 'message' in spec ? spec.message : undefined;
    const template = explicit ?? MENSAGENS[rule.split(':')[0] ?? ''] ?? '{{label}} é inválido';
    const value = spec && 'value' in spec ? String((spec as { value: unknown }).value) : '';
    return template
      .replace(/\{\{\s*label\s*\}\}/g, field.label ?? field.key)
      .replace(/\{\{\s*value\s*\}\}/g, value);
  };
}
