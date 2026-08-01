import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { FormEngine, InputField } from '@mosaicoo/form-core';

/**
 * COMPONENTE EXTERNO DE EXEMPLO — vive na aplicação, não na biblioteca.
 *
 * Demonstra que um componente rico e independente (aqui um quadro estilo
 * kanban, o mesmo papel que o @mosaicoo/kanban cumpriria) entra no Mosaicoo
 * Form apenas registrando-se: implementa o contrato `MformFieldComponent`
 * (inputs `field`/`engine`/`path`/`tick`/`mode`) e persiste seu estado como
 * valor do campo através do engine. Validação, condicionais, cálculos,
 * rascunho e submissão funcionam sem nenhuma alteração no núcleo.
 *
 * A configuração do quadro (colunas) vem de `field.props`, editável no
 * Inspector do Designer pela aba “Type settings (props)”.
 */

interface KanbanCard {
  id: string;
  title: string;
  column: string;
}

interface KanbanValue {
  cards: KanbanCard[];
}

@Component({
  selector: 'app-kanban-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .kb { display: flex; flex-direction: column; gap: 6px; }
    .kb-label { font-size: 13px; font-weight: 600; }
    .kb-board { display: grid; gap: 10px; }
    .kb-col {
      border: 1px solid var(--mform-border, #d9d5e6);
      border-radius: var(--mform-radius, 10px);
      background: var(--mform-bg, #f6f5fa);
      padding: 8px;
      min-height: 110px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .kb-col-head {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--mform-muted, #6b6580);
      display: flex;
      justify-content: space-between;
    }
    .kb-card {
      background: var(--mform-surface, #fff);
      border: 1px solid var(--mform-border, #d9d5e6);
      border-radius: 8px;
      padding: 6px 8px;
      font-size: 13px;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .kb-card span { flex: 1; }
    .kb-card button, .kb-add {
      border: none; background: none; cursor: pointer;
      color: var(--mform-muted, #6b6580); font-size: 12px; padding: 0 2px;
    }
    .kb-add {
      border: 1px dashed var(--mform-primary, #6d4bd0);
      color: var(--mform-primary, #6d4bd0);
      border-radius: 8px; padding: 4px; font-size: 12px;
    }
  `,
  template: `
    <div class="kb">
      <span class="kb-label">{{ field().label || field().key }}</span>
      <div class="kb-board" [style.grid-template-columns]="'repeat(' + columns().length + ', 1fr)'">
        @for (column of columns(); track column) {
          <div class="kb-col">
            <div class="kb-col-head">
              <span>{{ column }}</span>
              <span>{{ cardsOf(column).length }}</span>
            </div>
            @for (card of cardsOf(column); track card.id) {
              <div class="kb-card">
                <span>{{ card.title }}</span>
                @if (editable()) {
                  <button type="button" (click)="move(card, -1)" title="Mover para a esquerda">‹</button>
                  <button type="button" (click)="move(card, 1)" title="Mover para a direita">›</button>
                  <button type="button" (click)="remove(card)" title="Remover">✕</button>
                }
              </div>
            }
            @if (editable()) {
              <button type="button" class="kb-add" (click)="add(column)">+ cartão</button>
            }
          </div>
        }
      </div>
    </div>
  `,
})
export class KanbanFieldComponent {
  readonly field = input.required<InputField>();
  readonly engine = input.required<FormEngine>();
  readonly path = input.required<string>();
  readonly tick = input<number>(0);
  readonly mode = input<'edit' | 'readonly' | 'disabled'>('edit');

  /** Colunas configuráveis via props (padrão quando ausente). */
  readonly columns = computed<string[]>(() => {
    const configured = this.field().props?.['columns'];
    return Array.isArray(configured) && configured.length > 0
      ? configured.map(String)
      : ['A fazer', 'Fazendo', 'Feito'];
  });

  editable(): boolean {
    return this.mode() === 'edit' && this.field().disabled !== true;
  }

  private board(): KanbanValue {
    this.tick();
    const value = this.engine().getValue(this.path());
    return value && typeof value === 'object' && Array.isArray((value as KanbanValue).cards)
      ? (value as KanbanValue)
      : { cards: [] };
  }

  cardsOf(column: string): KanbanCard[] {
    return this.board().cards.filter((card) => card.column === column);
  }

  private write(cards: KanbanCard[]): void {
    this.engine().setValue(this.path(), { cards });
    this.engine().markTouched(this.path());
  }

  add(column: string): void {
    const cards = this.board().cards;
    const title = `Cartão ${cards.length + 1}`;
    this.write([...cards, { id: `c${cards.length + 1}-${column}`, title, column }]);
  }

  move(card: KanbanCard, delta: -1 | 1): void {
    const columns = this.columns();
    const index = columns.indexOf(card.column) + delta;
    if (index < 0 || index >= columns.length) return;
    this.write(
      this.board().cards.map((item) =>
        item.id === card.id ? { ...item, column: columns[index]! } : item,
      ),
    );
  }

  remove(card: KanbanCard): void {
    this.write(this.board().cards.filter((item) => item.id !== card.id));
  }
}
