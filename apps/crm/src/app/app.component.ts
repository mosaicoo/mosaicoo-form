import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { FormRendererComponent } from '@mosaicoo/form-angular';
import { FormDesignerComponent } from '@mosaicoo/form-angular/designer';
import type {
  FieldOption,
  FormSchema,
  OptionsProviderRegistry,
  SubmitResult,
  ValidatorRegistry,
} from '@mosaicoo/form-core';
import { ENTITIES, type CrmEntity } from './crm-schemas';
import { CrmStore, type CrmRecord } from './crm-store';

type View = 'list' | 'form' | 'designer';

/**
 * CRM example built only on the public API of the library: schemas are
 * authored in the application, while persistence, drafts and relationships
 * between records belong to the host (localStorage here).
 */
@Component({
  selector: 'crm-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormRendererComponent, FormDesignerComponent],
  styleUrl: './app.component.scss',
  template: `
    <header class="topbar">
      <h1>CRM <span class="sub">Mosaicoo Form example</span></h1>
      <nav>
        @for (entity of entities; track entity.id) {
          <button
            type="button"
            [class.active]="active().id === entity.id"
            (click)="openEntity(entity)"
          >
            {{ entity.title }}
            <span class="badge">{{ store.records(entity.id).length }}</span>
          </button>
        }
      </nav>
    </header>

    <main>
      @switch (view()) {
        @case ('list') {
          <div class="toolbar">
            <h2>{{ active().title }}</h2>
            <div class="actions">
              @if (store.hasDraft(active().id)) {
                <button type="button" class="secondary" (click)="resumeDraft()">Resume draft</button>
              }
              <button type="button" class="secondary" (click)="openDesigner()">✏ Form</button>
              <button type="button" class="primary" (click)="create()">+ New</button>
            </div>
          </div>
          <table>
            <thead>
              <tr>
                @for (column of active().columns; track column.path) {
                  <th>{{ column.label }}</th>
                }
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (record of store.records(active().id); track record.id) {
                <tr>
                  @for (column of active().columns; track column.path) {
                    <td>{{ cell(record, column.path) }}</td>
                  }
                  <td class="row-actions">
                    <button type="button" (click)="show(record)" aria-label="View">👁</button>
                    <button type="button" (click)="edit(record)" aria-label="Edit">✏</button>
                    <button type="button" (click)="remove(record)" aria-label="Delete">🗑</button>
                  </td>
                </tr>
              } @empty {
                <tr><td [attr.colspan]="active().columns.length + 1" class="empty">
                  No records yet. Click “+ New”.
                </td></tr>
              }
            </tbody>
          </table>
        }
        @case ('form') {
          <div class="toolbar">
            <h2>
              {{ mode() === 'readonly' ? 'View' : currentRecord() ? 'Edit' : 'New' }}
              · {{ active().schema.title }}
            </h2>
            <div class="actions">
              @if (mode() === 'edit') {
                <button type="button" class="secondary" (click)="saveDraft()">Save draft</button>
              }
              @if (mode() === 'readonly') {
                <button type="button" class="secondary" (click)="mode.set('edit')">Edit</button>
              }
              <button type="button" class="secondary" (click)="back()">← Back</button>
            </div>
          </div>
          @if (draftSaved()) {
            <p class="notice">Draft saved ✓</p>
          }
          <div class="card">
            <mform-renderer
              #renderer
              [schema]="activeSchema()"
              [initialData]="initialData()"
              [mode]="mode()"
              [optionsProviders]="references"
              [validators]="validators"
              [labels]="{ submit: 'Save' }"
              [submitHandler]="persist"
            />
          </div>
        }
        @case ('designer') {
          <div class="toolbar">
            <h2>Form · {{ active().title }}</h2>
            <div class="actions">
              <button type="button" class="secondary" (click)="restoreSchema()">Restore default</button>
              <button type="button" class="secondary" (click)="back()">← Back</button>
            </div>
          </div>
          <div class="card designer">
            <mform-designer
              [schema]="activeSchema()"
              (schemaChanged)="saveSchema($event)"
            />
          </div>
        }
      }
    </main>
  `,
})
export class AppComponent {
  readonly store = inject(CrmStore);
  readonly entities = ENTITIES;

  readonly active = signal<CrmEntity>(ENTITIES[0]!);
  readonly view = signal<View>('list');
  readonly mode = signal<'edit' | 'readonly'>('edit');
  readonly currentRecord = signal<CrmRecord | null>(null);
  readonly initialData = signal<Record<string, unknown> | null>(null);
  readonly draftSaved = signal(false);
  readonly activeSchema = signal<FormSchema>(ENTITIES[0]!.schema);

  private readonly renderer = viewChild<FormRendererComponent>('renderer');

  // -- navigation -----------------------------------------------------------

  openEntity(entity: CrmEntity): void {
    this.active.set(entity);
    this.reloadSchema();
    this.view.set('list');
  }

  create(): void {
    this.currentRecord.set(null);
    this.initialData.set(null);
    this.mode.set('edit');
    this.draftSaved.set(false);
    this.view.set('form');
  }

  edit(record: CrmRecord): void {
    this.open(record, 'edit');
  }

  show(record: CrmRecord): void {
    this.open(record, 'readonly');
  }

  remove(record: CrmRecord): void {
    this.store.remove(this.active().id, record.id);
  }

  back(): void {
    this.view.set('list');
  }

  cell(record: CrmRecord, path: string): string {
    const value = record[path];
    return value === undefined || value === null ? '—' : String(value);
  }

  private open(record: CrmRecord, mode: 'edit' | 'readonly'): void {
    this.currentRecord.set(record);
    this.initialData.set(record);
    this.mode.set(mode);
    this.view.set('form');
  }

  // -- persistence (submitHandler contract) ---------------------------------

  readonly persist = async (result: SubmitResult): Promise<void> => {
    const entity = this.active().id;
    const id =
      this.currentRecord()?.id ??
      `${entity}-${this.store.records(entity).length + 1}-${result.data['code'] ?? ''}`;
    this.store.upsert(entity, { ...result.data, id });
    this.store.clearDraft(entity);
    this.view.set('list');
  };

  // -- drafts ---------------------------------------------------------------

  saveDraft(): void {
    const engine = this.renderer()?.engine();
    if (!engine) return;
    this.store.saveDraft(this.active().id, engine.snapshot());
    this.draftSaved.set(true);
    setTimeout(() => this.draftSaved.set(false), 2000);
  }

  resumeDraft(): void {
    const draft = this.store.loadDraft(this.active().id);
    if (!draft) return;
    this.currentRecord.set(null);
    this.initialData.set(draft);
    this.mode.set('edit');
    this.view.set('form');
  }

  // -- designer (SchemaStore contract) --------------------------------------

  openDesigner(): void {
    this.view.set('designer');
  }

  saveSchema(schema: FormSchema): void {
    void this.store.save(this.active().id, schema);
    this.activeSchema.set(schema);
  }

  restoreSchema(): void {
    this.store.resetSchema(this.active().id);
    this.reloadSchema();
  }

  private reloadSchema(): void {
    this.activeSchema.set(this.store.customSchema(this.active().id) ?? this.active().schema);
  }

  // -- host integrations ----------------------------------------------------

  /** Reference fields resolve against the records stored by the CRM. */
  readonly references: OptionsProviderRegistry = {
    properties: ({ query }) => this.search('properties', query),
    leads: ({ query }) => this.search('leads', query),
  };

  private search(entityId: string, query?: string): FieldOption[] {
    const labelPath = ENTITIES.find((entity) => entity.id === entityId)?.labelPath ?? 'id';
    const filter = (query ?? '').toLowerCase();
    return this.store
      .records(entityId)
      .filter((r) => String(r[labelPath] ?? '').toLowerCase().includes(filter))
      .map((r) => ({ label: String(r[labelPath] ?? r.id), value: r.id }));
  }

  /** Asynchronous uniqueness check against the stored records. */
  readonly validators: ValidatorRegistry = {
    uniqueCode: async (value) => {
      await new Promise((resolve) => setTimeout(resolve, 250)); // simulated network latency
      const duplicate = this.store
        .records(this.active().id)
        .some((r) => r['code'] === value && r.id !== this.currentRecord()?.id);
      return !duplicate || 'This code is already registered';
    },
  };
}
