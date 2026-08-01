import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  effect,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { JsonPipe, NgTemplateOutlet } from '@angular/common';
import {
  createFormEngine,
  duplicateNode,
  generateKey,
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
import { loadBlocks, saveBlocks, type FormBlock } from './blocks.js';
import {
  DEFAULT_LAYOUT,
  PANEL_LABELS,
  WORKSPACE_PRESETS,
  loadLayout,
  saveLayout,
  type DockSide,
  type PanelId,
  type WorkspaceLayout,
} from './workspace.js';

const EMPTY_SCHEMA: FormSchema = { version: 1, fields: [] };
const HISTORY_LIMIT = 50;

/** True when `target` is `from` itself or somewhere inside it. */
function isSameOrInside(from: NodePath, target: NodePath): boolean {
  return from.every((segment, index) => target[index] === segment);
}

/**
 * A move removes before it inserts: when the source sits before the target
 * under the same parent, every index after it shifts down by one.
 */
function adjustAfterRemoval(from: NodePath, target: NodePath): NodePath {
  const parentDepth = from.length - 1;
  const sameParent = from.slice(0, parentDepth).every((s, i) => target[i] === s);
  if (!sameParent || target.length < from.length) return target;
  const adjusted = [...target];
  const fromIndex = from[parentDepth]!;
  const targetIndex = adjusted[parentDepth]!;
  if (targetIndex > fromIndex) adjusted[parentDepth] = targetIndex - 1;
  return adjusted;
}

/** Deep copy of a block with fresh keys, so it can be inserted repeatedly. */
function rekeyBlock(node: FieldNode, schema: FormSchema): FieldNode {
  const copy = JSON.parse(JSON.stringify(node)) as FieldNode;
  const assign = (target: FieldNode) => {
    target.key = generateKey(schema, target.key);
    if (target.kind === 'container') target.children.forEach(assign);
  };
  assign(copy);
  return copy;
}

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
  imports: [
    DesignerNodeComponent,
    InspectorComponent,
    FormRendererComponent,
    JsonPipe,
    NgTemplateOutlet,
  ],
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
          <button type="button" (click)="saveAsBlock()" [disabled]="!selected()" title="Save as reusable block">⊞</button>
        </div>
        <div class="dz-tools">
          @if (diagnostics().length > 0) {
            <button type="button" class="dz-diag-badge" (click)="showDiagnostics.set(!showDiagnostics())">
              ⚠ {{ diagnostics().length }}
            </button>
          }
          <div class="dz-menu">
            <button type="button" (click)="workspaceMenu.set(!workspaceMenu())" title="Workspace layout">
              ▦ Workspace
            </button>
            @if (workspaceMenu()) {
              <div class="dz-menu-panel" role="menu">
                <span class="dz-menu-title">Panels</span>
                @for (panel of panelIds; track panel) {
                  <div class="dz-menu-row">
                    <span>{{ panelLabel(panel) }}</span>
                    <span class="dz-seg">
                      @for (side of dockSides; track side) {
                        <button
                          type="button"
                          [class.is-on]="layout()[panel] === side"
                          (click)="dock(panel, side)"
                        >{{ sideLabels[side] }}</button>
                      }
                    </span>
                  </div>
                }
                <span class="dz-menu-title">Presets</span>
                @for (preset of presets; track preset.id) {
                  <button type="button" class="dz-menu-item" (click)="applyPreset(preset.id)">
                    {{ preset.label }}
                  </button>
                }
                <button type="button" class="dz-menu-item" (click)="resetLayout()">Reset layout</button>
              </div>
            }
          </div>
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
        <div class="dz-body" [style.grid-template-columns]="bodyColumns()">
          @if (dockedPanels('left').length > 0) {
            <aside class="dz-dock dz-dock-left">
              @for (panel of dockedPanels('left'); track panel) {
                <ng-container *ngTemplateOutlet="panelTemplate; context: { $implicit: panel }" />
              }
            </aside>
          }

          <main class="dz-canvas" [class.is-dragging]="isDragging()" (click)="select(null)">
            @for (node of draft().fields; track node.key; let i = $index) {
              <div
                class="dz-dropzone"
                [class.is-over]="isDropTarget([i])"
                (dragover)="allowDrop([i], $event)"
                (drop)="drop([i], $event)"
              ></div>
              <mform-designer-node
                [node]="node"
                [path]="[i]"
                [engine]="canvasEngine()"
                [selected]="selected()"
                (selectNode)="select($event)"
                draggable="true"
                (dragstart)="startNodeDrag([i], $event)"
                (dragend)="endDrag()"
              />
            } @empty {
              <div class="dz-canvas-empty">
                Click a field in the palette — or drag it here — to start building.
              </div>
            }
            <div
              class="dz-dropzone is-last"
              [class.is-over]="isDropTarget([draft().fields.length])"
              (dragover)="allowDrop([draft().fields.length], $event)"
              (drop)="drop([draft().fields.length], $event)"
            ></div>
          </main>

          @if (dockedPanels('right').length > 0) {
            <aside class="dz-dock dz-dock-right">
              @for (panel of dockedPanels('right'); track panel) {
                <ng-container *ngTemplateOutlet="panelTemplate; context: { $implicit: panel }" />
              }
            </aside>
          }
        </div>
      }
    </div>

    <!-- One template per panel, rendered into whichever dock holds it. -->
    <ng-template #panelTemplate let-panel>
      <section class="dz-panel" [attr.data-panel]="panel">
        <header class="dz-panel-head">
          <span>{{ panelLabel(panel) }}</span>
          <span class="dz-panel-actions">
            <button
              type="button"
              [title]="panelSide(panel) === 'left' ? 'Move right' : 'Move left'"
              (click)="dock(panel, panelSide(panel) === 'left' ? 'right' : 'left')"
            >{{ panelSide(panel) === 'left' ? '⇥' : '⇤' }}</button>
            <button type="button" title="Hide panel" (click)="dock(panel, 'hidden')">✕</button>
          </span>
        </header>
        <div class="dz-panel-body">
          @switch (panel) {
            @case ('palette') {
              @for (group of catalog(); track group.label) {
                <div class="dz-group">
                  <button
                    type="button"
                    class="dz-group-toggle"
                    [class.is-open]="isGroupOpen(group.label)"
                    [attr.aria-expanded]="isGroupOpen(group.label)"
                    (click)="toggleGroup(group.label)"
                  >
                    <span class="dz-caret" aria-hidden="true">{{ isGroupOpen(group.label) ? '▾' : '▸' }}</span>
                    {{ group.label }}
                    <span class="dz-group-count">{{ group.entries.length }}</span>
                  </button>
                  @if (isGroupOpen(group.label)) {
                    <div class="dz-group-entries">
                      @for (entry of group.entries; track entry.type) {
                        <div class="dz-palette-row">
                          <button
                            type="button"
                            class="dz-palette-item"
                            draggable="true"
                            (dragstart)="startEntryDrag(entry, $event)"
                            (dragend)="endDrag()"
                            (click)="add(entry)"
                            [title]="'Add ' + entry.label + ' (or drag onto the canvas)'"
                          >
                            <span class="dz-icon">{{ entry.icon }}</span>{{ entry.label }}
                          </button>
                          @if (isBlockEntry(entry)) {
                            <button
                              type="button"
                              class="dz-block-remove"
                              (click)="removeBlock(blockIdOf(entry))"
                              [attr.aria-label]="'Remove block ' + entry.label"
                            >✕</button>
                          }
                        </div>
                      }
                    </div>
                  }
                </div>
              }
            }
            @case ('structure') {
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
            }
            @case ('properties') {
              @if (selectedNode(); as node) {
                <mform-inspector
                  [node]="node"
                  [schema]="draft()"
                  (nodePatch)="applyPatch($event)"
                />
              } @else {
                <div class="dz-empty dz-props-empty">Select a field to edit its properties.</div>
              }
            }
          }
        </div>
      </section>
    </ng-template>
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

  // -- workspace ------------------------------------------------------------

  /** Panel arrangement; persisted locally unless the host controls it. */
  readonly layout = signal<WorkspaceLayout>(DEFAULT_LAYOUT);
  readonly workspaceMenu = signal(false);
  readonly panelIds: PanelId[] = ['palette', 'structure', 'properties'];
  readonly dockSides: DockSide[] = ['left', 'right', 'hidden'];
  readonly panelLabels = PANEL_LABELS;
  readonly sideLabels: Record<DockSide, string> = { left: '⇤', right: '⇥', hidden: '✕' };
  readonly presets = WORKSPACE_PRESETS;
  /** Collapsed palette groups (only the first stays open by default). */
  readonly openGroups = signal<Set<string>>(new Set());

  private readonly storage = (() => {
    try {
      return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
      return null;
    }
  })();

  panelLabel(panel: PanelId): string {
    return PANEL_LABELS[panel];
  }

  panelSide(panel: PanelId): DockSide {
    return this.layout()[panel];
  }

  dockedPanels(side: 'left' | 'right'): PanelId[] {
    const layout = this.layout();
    return this.panelIds.filter((panel) => layout[panel] === side);
  }

  bodyColumns(): string {
    const layout = this.layout();
    const left = this.dockedPanels('left').length > 0 ? `${layout.leftWidth}px ` : '';
    const right = this.dockedPanels('right').length > 0 ? ` ${layout.rightWidth}px` : '';
    return `${left}1fr${right}`;
  }

  dock(panel: PanelId, side: DockSide): void {
    this.layout.update((current) => ({ ...current, [panel]: side }));
    saveLayout(this.storage, this.layout());
  }

  applyPreset(id: string): void {
    const preset = WORKSPACE_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    this.layout.set({ ...preset.layout });
    saveLayout(this.storage, this.layout());
    this.workspaceMenu.set(false);
  }

  resetLayout(): void {
    this.layout.set({ ...DEFAULT_LAYOUT });
    saveLayout(this.storage, this.layout());
    this.workspaceMenu.set(false);
  }

  isGroupOpen(label: string): boolean {
    return this.openGroups().has(label);
  }

  toggleGroup(label: string): void {
    this.openGroups.update((open) => {
      const next = new Set(open);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  }

  /** Saved blocks (host-controlled when `[blocks]` is bound). */
  readonly blocks = input<FormBlock[] | null>(null);
  readonly blocksChanged = output<FormBlock[]>();
  private readonly localBlocks = signal<FormBlock[]>([]);
  readonly effectiveBlocks = computed<FormBlock[]>(() => this.blocks() ?? this.localBlocks());

  /** Palette = built-ins + host extras + saved blocks as a group. */
  readonly catalog = computed<CatalogGroup[]>(() => {
    const groups = [...DEFAULT_CATALOG, ...this.extraCatalog()];
    const blocks = this.effectiveBlocks();
    if (blocks.length > 0) {
      groups.push({
        label: 'Blocks',
        entries: blocks.map((block) => ({
          type: `block:${block.id}`,
          label: block.label,
          icon: '⊞',
          create: (schema: FormSchema) => rekeyBlock(block.node, schema),
        })),
      });
    }
    return groups;
  });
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
    this.layout.set(loadLayout(this.storage));
    this.localBlocks.set(loadBlocks(this.storage));
    // First palette group starts expanded; the rest opens on demand.
    const first = this.catalog()[0]?.label;
    if (first) this.openGroups.set(new Set([first]));

    // (Re)load the document whenever the host hands a new definition in.
    effect(() => {
      const native = this.schema();
      const source = this.source();
      // Hosts often feed `schemaChanged` back into [schema] (controlled
      // usage) — the echo of our own draft must not reset history/selection.
      // `untracked` is essential: reading the draft as a dependency would make
      // every edit re-run this effect and revert the document.
      if (native && native === untracked(() => this.draft())) return;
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

  // -- reusable blocks ------------------------------------------------------

  /** Saves the selected node (with its subtree) as a reusable block. */
  saveAsBlock(): void {
    const selected = this.selected();
    const node = selected ? getNodeAt(this.draft(), selected) : null;
    if (!node) return;
    const label = node.label ?? node.key;
    const block: FormBlock = {
      id: `${node.key}-${this.effectiveBlocks().length + 1}`,
      label,
      node: JSON.parse(JSON.stringify(node)) as FieldNode,
    };
    const next = [...this.effectiveBlocks(), block];
    if (this.blocks() === null) {
      this.localBlocks.set(next);
      saveBlocks(this.storage, next);
    }
    this.blocksChanged.emit(next);
  }

  removeBlock(id: string): void {
    const next = this.effectiveBlocks().filter((block) => block.id !== id);
    if (this.blocks() === null) {
      this.localBlocks.set(next);
      saveBlocks(this.storage, next);
    }
    this.blocksChanged.emit(next);
  }

  isBlockEntry(entry: CatalogEntry): boolean {
    return entry.type.startsWith('block:');
  }

  blockIdOf(entry: CatalogEntry): string {
    return entry.type.slice('block:'.length);
  }

  // -- drag and drop --------------------------------------------------------

  /** What is being dragged: a palette entry or an existing node. */
  private readonly dragging = signal<
    { kind: 'entry'; entry: CatalogEntry } | { kind: 'node'; path: NodePath } | null
  >(null);
  /** Drop target highlighted while hovering. */
  readonly dropTarget = signal<string | null>(null);

  startEntryDrag(entry: CatalogEntry, event: DragEvent): void {
    this.dragging.set({ kind: 'entry', entry });
    event.dataTransfer?.setData('text/plain', entry.type);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy';
  }

  startNodeDrag(path: NodePath, event: DragEvent): void {
    this.dragging.set({ kind: 'node', path });
    event.dataTransfer?.setData('text/plain', path.join('.'));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  endDrag(): void {
    this.dragging.set(null);
    this.dropTarget.set(null);
  }

  allowDrop(target: NodePath, event: DragEvent): void {
    if (!this.dragging()) return;
    event.preventDefault();
    event.stopPropagation();
    this.dropTarget.set(target.join('.'));
  }

  /** Drops onto `target`, the position the node should occupy. */
  drop(target: NodePath, event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const dragging = this.dragging();
    this.endDrag();
    if (!dragging) return;

    if (dragging.kind === 'entry') {
      const node = dragging.entry.create(this.draft());
      this.commit(insertNode(this.draft(), target, node));
      this.select(target);
      return;
    }
    const from = dragging.path;
    if (isSameOrInside(from, target)) return; // never drop a node into itself
    const adjusted = adjustAfterRemoval(from, target);
    this.commit(moveNode(this.draft(), from, adjusted));
    this.select(adjusted);
  }

  isDropTarget(path: NodePath): boolean {
    return this.dropTarget() === path.join('.');
  }

  isDragging(): boolean {
    return this.dragging() !== null;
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
