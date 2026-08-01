import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import { JsonPipe } from '@angular/common';
import {
  createFormEngine,
  duplicateNode,
  getNodeAt,
  insertNode,
  moveNode,
  parentOf,
  removeNode,
  updateNode,
  validateSchema,
  type FieldNode,
  type FormEngine,
  type FormSchema,
  type NodePath,
  type SchemaDiagnostic,
} from '@mosaicoo/form-core';
import { createLegacyImporter, importForm } from '@mosaicoo/form-core/interop';
import { FormRendererComponent } from '@mosaicoo/form-angular';
import { DesignerNodeComponent } from './designer-node.component.js';
import { InspectorComponent, type InspectorPatch } from './inspector.component.js';
import { DEFAULT_CATALOG, type CatalogEntry, type CatalogGroup } from './field-catalog.js';

const EMPTY_SCHEMA: FormSchema = { version: 1, fields: [] };
const HISTORY_LIMIT = 50;

/**
 * `<mform-designer>` — visual authoring of form schemas.
 *
 * The designer edits a DOCUMENT (the schema): every change goes through the
 * core's immutable edit operations, feeding undo/redo and `schemaChanged`.
 * Persistence, publishing and permissions belong to the host.
 */
@Component({
  selector: 'mform-designer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  imports: [DesignerNodeComponent, InspectorComponent, FormRendererComponent, JsonPipe],
  styleUrls: ['./designer-theme.css'],
  template: `
    <div class="dz-shell" (keydown)="onKeydown($event)">
      <header class="dz-toolbar">
        <div class="dz-tools">
          <button type="button" (click)="undo()" [disabled]="past().length === 0" title="Undo (Ctrl+Z)">↶</button>
          <button type="button" (click)="redo()" [disabled]="future().length === 0" title="Redo (Ctrl+Y)">↷</button>
          <span class="dz-sep"></span>
          <button type="button" (click)="moveSelected(-1)" [disabled]="!selected()" title="Move up">↑</button>
          <button type="button" (click)="moveSelected(1)" [disabled]="!selected()" title="Move down">↓</button>
          <button type="button" (click)="duplicateSelected()" [disabled]="!selected()" title="Duplicate (Ctrl+D)">⧉</button>
          <button type="button" (click)="removeSelected()" [disabled]="!selected()" title="Delete (Del)">🗑</button>
        </div>
        <div class="dz-tools">
          @if (diagnostics().length > 0) {
            <button type="button" class="dz-diag-badge" (click)="showDiagnostics.set(!showDiagnostics())">
              ⚠ {{ diagnostics().length }}
            </button>
          }
          <button type="button" (click)="dialog.set(dialog() === 'import' ? null : 'import')">Import</button>
          <button type="button" (click)="openExport()">Export</button>
          <button type="button" class="dz-primary" (click)="preview.set(!preview())">
            {{ preview() ? 'Design' : 'Preview' }}
          </button>
        </div>
      </header>

      @if (showDiagnostics() && diagnostics().length > 0) {
        <div class="dz-diagnostics" role="alert">
          @for (diag of diagnostics(); track $index) {
            <div class="dz-diag" [class.is-warning]="diag.severity === 'warning'">
              <code>{{ diag.code }}</code> {{ diag.message }} <em>{{ diag.path }}</em>
            </div>
          }
        </div>
      }

      @if (dialog() === 'export') {
        <div class="dz-dialog">
          <h4>Schema JSON</h4>
          <textarea readonly rows="12">{{ exportedJson() }}</textarea>
          <div class="dz-dialog-actions">
            <button type="button" (click)="dialog.set(null)">Close</button>
          </div>
        </div>
      }
      @if (dialog() === 'import') {
        <div class="dz-dialog">
          <h4>Import definition (native schema or supported formats)</h4>
          <textarea rows="12" #importArea placeholder='{"version":1,"fields":[…]} or a legacy definition'></textarea>
          @if (importError()) {
            <p class="dz-import-error" role="alert">{{ importError() }}</p>
          }
          <div class="dz-dialog-actions">
            <button type="button" (click)="dialog.set(null)">Cancel</button>
            <button type="button" class="dz-primary" (click)="doImport(importArea.value)">Import</button>
          </div>
        </div>
      }

      @if (preview()) {
        <div class="dz-preview">
          <mform-renderer [schema]="draft()" (valueChanged)="previewData.set($event)" />
          <details class="dz-preview-data">
            <summary>Test data</summary>
            <pre>{{ previewData() | json }}</pre>
          </details>
        </div>
      } @else {
        <div class="dz-body">
          <aside class="dz-palette">
            <h4>Fields</h4>
            @for (group of catalog(); track group.label) {
              <div class="dz-group">
                <span class="dz-group-label">{{ group.label }}</span>
                <div class="dz-group-entries">
                  @for (entry of group.entries; track entry.type) {
                    <button type="button" class="dz-palette-item" (click)="add(entry)"
                      [title]="'Add ' + entry.label">
                      <span class="dz-icon">{{ entry.icon }}</span>{{ entry.label }}
                    </button>
                  }
                </div>
              </div>
            }
            <h4>Structure</h4>
            <div class="dz-tree" role="tree">
              @for (item of tree(); track item.id) {
                <button
                  type="button"
                  role="treeitem"
                  class="dz-tree-item"
                  [class.is-selected]="isSelectedPath(item.path)"
                  [style.padding-left.px]="8 + item.depth * 14"
                  (click)="select(item.path)"
                >
                  {{ item.label }}
                </button>
              } @empty {
                <span class="dz-empty">no fields yet</span>
              }
            </div>
          </aside>

          <main class="dz-canvas" (click)="select(null)">
            @for (node of draft().fields; track node.key; let i = $index) {
              <mform-designer-node
                [node]="node"
                [path]="[i]"
                [engine]="canvasEngine()"
                [selected]="selected()"
                (selectNode)="select($event)"
              />
            } @empty {
              <div class="dz-canvas-empty">
                Click a field in the palette to start building.
              </div>
            }
          </main>

          <aside class="dz-props">
            @if (selectedNode(); as node) {
              <mform-inspector
                [node]="node"
                [schema]="draft()"
                (nodePatch)="applyPatch($event)"
              />
            } @else {
              <div class="dz-empty dz-props-empty">Select a field to edit its properties.</div>
            }
          </aside>
        </div>
      }
    </div>
  `,
})
export class FormDesignerComponent {
  /** Initial native schema to edit. */
  readonly schema = input<FormSchema | null>(null);
  /** Initial foreign definition (converted through importers). */
  readonly source = input<unknown>(null);
  /** Extra palette groups contributed by the host. */
  readonly extraCatalog = input<CatalogGroup[]>([]);

  /** Emitted after every committed edit (undo/redo included). */
  readonly schemaChanged = output<FormSchema>();

  readonly draft = signal<FormSchema>(EMPTY_SCHEMA);
  readonly past = signal<FormSchema[]>([]);
  readonly future = signal<FormSchema[]>([]);
  readonly selected = signal<NodePath | null>(null);
  readonly preview = signal(false);
  readonly previewData = signal<Record<string, unknown>>({});
  readonly dialog = signal<'import' | 'export' | null>(null);
  readonly importError = signal('');
  readonly showDiagnostics = signal(false);

  readonly catalog = computed<CatalogGroup[]>(() => [...DEFAULT_CATALOG, ...this.extraCatalog()]);
  readonly diagnostics = computed<SchemaDiagnostic[]>(() => validateSchema(this.draft()));
  readonly exportedJson = computed(() => JSON.stringify(this.draft(), null, 2));

  /** Disposable engine driving the canvas leaves (defaults visible). */
  readonly canvasEngine = computed<FormEngine>(() => createFormEngine(this.draft()));

  readonly selectedNode = computed<FieldNode | null>(() => {
    const path = this.selected();
    return path ? (getNodeAt(this.draft(), path) ?? null) : null;
  });

  /** Flat structure tree for navigation. */
  readonly tree = computed(() => {
    const items: Array<{ id: string; label: string; depth: number; path: NodePath }> = [];
    const visit = (nodes: FieldNode[], depth: number, prefix: NodePath) => {
      nodes.forEach((node, i) => {
        const path = [...prefix, i];
        items.push({
          id: path.join('.'),
          label: `${node.label ?? node.key} · ${node.type}`,
          depth,
          path,
        });
        if (node.kind === 'container') visit(node.children, depth + 1, path);
      });
    };
    visit(this.draft().fields, 0, []);
    return items;
  });

  constructor() {
    // (Re)load the document whenever the host hands a new definition in.
    effect(() => {
      const native = this.schema();
      const source = this.source();
      // Hosts often feed `schemaChanged` back into [schema] (controlled
      // usage) — the echo of our own draft must not reset history/selection.
      if (native && native === this.draft()) return;
      let initial = EMPTY_SCHEMA;
      if (native) {
        initial = native;
      } else if (source !== null && source !== undefined) {
        try {
          initial = importForm(source, [createLegacyImporter()]).schema;
        } catch {
          initial = EMPTY_SCHEMA;
        }
      }
      this.draft.set(initial);
      this.past.set([]);
      this.future.set([]);
      this.selected.set(null);
    });
  }

  // -- document mutation ----------------------------------------------------

  private commit(next: FormSchema): void {
    this.past.update((stack) => [...stack.slice(-(HISTORY_LIMIT - 1)), this.draft()]);
    this.future.set([]);
    this.draft.set(next);
    this.schemaChanged.emit(next);
  }

  undo(): void {
    const past = this.past();
    if (past.length === 0) return;
    this.future.update((stack) => [this.draft(), ...stack]);
    this.past.set(past.slice(0, -1));
    this.draft.set(past[past.length - 1]!);
    this.selected.set(null);
    this.schemaChanged.emit(this.draft());
  }

  redo(): void {
    const future = this.future();
    if (future.length === 0) return;
    this.past.update((stack) => [...stack, this.draft()]);
    this.future.set(future.slice(1));
    this.draft.set(future[0]!);
    this.selected.set(null);
    this.schemaChanged.emit(this.draft());
  }

  add(entry: CatalogEntry): void {
    const node = entry.create(this.draft());
    const target = this.insertionPath();
    this.commit(insertNode(this.draft(), target, node));
    this.select(target);
  }

  /** New nodes land inside a selected container, after a selected leaf, or at the end. */
  private insertionPath(): NodePath {
    const selected = this.selected();
    if (!selected) return [this.draft().fields.length];
    const node = getNodeAt(this.draft(), selected);
    if (node?.kind === 'container' && node.type !== 'columns') {
      return [...selected, node.children.length];
    }
    const { parent, index } = parentOf(selected);
    return [...parent, index + 1];
  }

  removeSelected(): void {
    const selected = this.selected();
    if (!selected) return;
    this.commit(removeNode(this.draft(), selected));
    this.selected.set(null);
  }

  duplicateSelected(): void {
    const selected = this.selected();
    if (!selected) return;
    this.commit(duplicateNode(this.draft(), selected));
  }

  moveSelected(delta: -1 | 1): void {
    const selected = this.selected();
    if (!selected) return;
    const { parent, index } = parentOf(selected);
    const siblings =
      parent.length === 0
        ? this.draft().fields
        : (getNodeAt(this.draft(), parent) as { children?: FieldNode[] })?.children ?? [];
    const target = index + delta;
    if (target < 0 || target >= siblings.length) return;
    this.commit(moveNode(this.draft(), selected, [...parent, target]));
    this.select([...parent, target]);
  }

  applyPatch(event: InspectorPatch): void {
    const selected = this.selected();
    if (!selected) return;
    this.commit(updateNode(this.draft(), selected, event.patch));
  }

  // -- selection ------------------------------------------------------------

  select(path: NodePath | null): void {
    this.selected.set(path);
  }

  isSelectedPath(path: NodePath): boolean {
    return this.selected()?.join('.') === path.join('.');
  }

  // -- import / export ------------------------------------------------------

  openExport(): void {
    this.dialog.set(this.dialog() === 'export' ? null : 'export');
  }

  doImport(raw: string): void {
    try {
      const parsed: unknown = JSON.parse(raw);
      const { schema } = importForm(parsed, [createLegacyImporter()]);
      this.commit(schema);
      this.selected.set(null);
      this.dialog.set(null);
      this.importError.set('');
    } catch (error) {
      this.importError.set('Could not import: ' + String(error));
    }
  }

  // -- keyboard -------------------------------------------------------------

  onKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
    const key = event.key.toLowerCase();
    if (event.ctrlKey && key === 'z' && !event.shiftKey) {
      event.preventDefault();
      this.undo();
    } else if ((event.ctrlKey && key === 'y') || (event.ctrlKey && event.shiftKey && key === 'z')) {
      event.preventDefault();
      this.redo();
    } else if (event.ctrlKey && key === 'd') {
      event.preventDefault();
      this.duplicateSelected();
    } else if (key === 'delete') {
      event.preventDefault();
      this.removeSelected();
    }
  }
}
