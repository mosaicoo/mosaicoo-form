import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  input,
  output,
  signal,
} from '@angular/core';
import type { ContainerField, FieldNode, FormEngine, NodePath } from '@mosaicoo/form-core';
import { FormNodeComponent } from '@mosaicoo/form-angular';
import { dropId, type DropTarget } from './drag-drop.js';

/**
 * Canvas node: draws the selection frame and structure chrome, delegating
 * leaf rendering to the RUNTIME `<mform-node>` so what you see is what the
 * renderer will produce. Canvas controls are non-interactive — testing
 * happens in Preview mode.
 *
 * Drop zones sit between children (and inside each column), so fields can be
 * dragged INTO containers, not just reordered at the root.
 */
@Component({
  selector: 'mform-designer-node',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  imports: [FormNodeComponent],
  template: `
    @let n = node();
    <div
      class="dz-node"
      [class.is-selected]="isSelected()"
      [class.is-container]="n.kind === 'container'"
      (click)="onSelect($event)"
      role="button"
      tabindex="0"
      (keydown.enter)="onSelect($event)"
      [attr.aria-label]="chip() + (isSelected() ? ' (selected)' : '')"
    >
      <span class="dz-chip">{{ chip() }}</span>

      @if (n.kind === 'container') {
        @if (n.type === 'tabs') {
          <div class="dz-tabbar">
            @for (tab of container().children; track tab.key; let i = $index) {
              <button
                type="button"
                class="dz-tab"
                [class.is-active]="activeTab() === i"
                (click)="setTab(i, $event)"
              >
                {{ tab.label || 'Tab ' + (i + 1) }}
              </button>
            }
          </div>
          @for (tab of container().children; track tab.key; let i = $index) {
            @if (activeTab() === i) {
              <div class="dz-children">
                <mform-designer-node
                  [node]="tab"
                  [path]="childPath(i)"
                  [engine]="engine()"
                  [selected]="selected()"
                  [dragging]="dragging()"
                  [activeDrop]="activeDrop()"
                  (selectNode)="selectNode.emit($event)"
                  (nodeDragStart)="nodeDragStart.emit($event)"
                  (dragOverTarget)="dragOverTarget.emit($event)"
                  (dropOnTarget)="dropOnTarget.emit($event)"
                  (dragFinished)="dragFinished.emit()"
                />
              </div>
            }
          }
        } @else if (n.type === 'columns' && container().columns?.length) {
          <div class="dz-columns" [style.grid-template-columns]="columnsTemplate()">
            @for (column of container().columns; track $index; let c = $index) {
              <div class="dz-column">
                @for (childIndex of column.children; track childIndex) {
                  <div
                    class="dz-dropzone"
                    [class.is-over]="isOver(childPath(childIndex), c)"
                    (dragover)="onDragOver(childPath(childIndex), c, $event)"
                    (drop)="onDrop(childPath(childIndex), c, $event)"
                  ></div>
                  <mform-designer-node
                    [node]="container().children[childIndex]!"
                    [path]="childPath(childIndex)"
                    [engine]="engine()"
                    [selected]="selected()"
                    [dragging]="dragging()"
                    [activeDrop]="activeDrop()"
                    draggable="true"
                    (dragstart)="onDragStart(childPath(childIndex), $event)"
                    (dragend)="dragFinished.emit()"
                    (selectNode)="selectNode.emit($event)"
                    (nodeDragStart)="nodeDragStart.emit($event)"
                    (dragOverTarget)="dragOverTarget.emit($event)"
                    (dropOnTarget)="dropOnTarget.emit($event)"
                    (dragFinished)="dragFinished.emit()"
                  />
                }
                <div
                  class="dz-dropzone is-last"
                  [class.is-over]="isOver(childPath(container().children.length), c)"
                  (dragover)="onDragOver(childPath(container().children.length), c, $event)"
                  (drop)="onDrop(childPath(container().children.length), c, $event)"
                ></div>
                @if (column.children.length === 0) {
                  <div class="dz-empty">empty column</div>
                }
              </div>
            }
          </div>
        } @else {
          <div class="dz-children">
            @for (child of container().children; track child.key; let i = $index) {
              <div
                class="dz-dropzone"
                [class.is-over]="isOver(childPath(i))"
                (dragover)="onDragOver(childPath(i), undefined, $event)"
                (drop)="onDrop(childPath(i), undefined, $event)"
              ></div>
              <mform-designer-node
                [node]="child"
                [path]="childPath(i)"
                [engine]="engine()"
                [selected]="selected()"
                [dragging]="dragging()"
                [activeDrop]="activeDrop()"
                draggable="true"
                (dragstart)="onDragStart(childPath(i), $event)"
                (dragend)="dragFinished.emit()"
                (selectNode)="selectNode.emit($event)"
                (nodeDragStart)="nodeDragStart.emit($event)"
                (dragOverTarget)="dragOverTarget.emit($event)"
                (dropOnTarget)="dropOnTarget.emit($event)"
                (dragFinished)="dragFinished.emit()"
              />
            } @empty {
              <div class="dz-empty">empty — drop fields here</div>
            }
            <div
              class="dz-dropzone is-last"
              [class.is-over]="isOver(childPath(container().children.length))"
              (dragover)="onDragOver(childPath(container().children.length), undefined, $event)"
              (drop)="onDrop(childPath(container().children.length), undefined, $event)"
            ></div>
          </div>
        }
      } @else {
        <div class="dz-leaf" inert>
          <mform-node [node]="n" [engine]="engine()" [tick]="0" />
        </div>
      }
    </div>
  `,
})
export class DesignerNodeComponent {
  readonly node = input.required<FieldNode>();
  readonly path = input.required<NodePath>();
  readonly engine = input.required<FormEngine>();
  readonly selected = input<NodePath | null>(null);
  /** True while something is being dragged (reveals the drop zones). */
  readonly dragging = input<boolean>(false);
  /** Id of the drop zone currently hovered. */
  readonly activeDrop = input<string | null>(null);

  readonly selectNode = output<NodePath>();
  readonly nodeDragStart = output<NodePath>();
  readonly dragOverTarget = output<DropTarget>();
  readonly dropOnTarget = output<DropTarget>();
  readonly dragFinished = output<void>();

  readonly activeTab = signal(0);

  container(): ContainerField {
    return this.node() as ContainerField;
  }

  chip(): string {
    const node = this.node();
    const label = node.label ?? node.key;
    return `${label} · ${node.type}`;
  }

  isSelected(): boolean {
    const selected = this.selected();
    return selected !== null && selected.join('.') === this.path().join('.');
  }

  childPath(index: number): NodePath {
    return [...this.path(), index];
  }

  columnsTemplate(): string {
    const columns = this.container().columns ?? [];
    const total = columns.reduce((sum, c) => sum + c.width, 0) || 12;
    return columns.map((c) => `${((c.width / total) * 100).toFixed(3)}fr`).join(' ');
  }

  onSelect(event: Event): void {
    event.stopPropagation();
    this.selectNode.emit(this.path());
  }

  setTab(index: number, event: Event): void {
    event.stopPropagation();
    this.activeTab.set(index);
  }

  // -- drag and drop --------------------------------------------------------

  isOver(path: NodePath, column?: number): boolean {
    return this.activeDrop() === dropId({ path, column });
  }

  onDragStart(path: NodePath, event: Event): void {
    event.stopPropagation();
    this.nodeDragStart.emit(path);
  }

  onDragOver(path: NodePath, column: number | undefined, event: DragEvent): void {
    if (!this.dragging()) return;
    event.preventDefault();
    event.stopPropagation();
    this.dragOverTarget.emit({ path, column });
  }

  onDrop(path: NodePath, column: number | undefined, event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.dropOnTarget.emit({ path, column });
  }
}
