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

/**
 * Canvas node: draws the selection frame and structure chrome, delegating
 * leaf rendering to the RUNTIME `<mform-node>` so what you see is what the
 * renderer will produce. Canvas controls are non-interactive — testing
 * happens in Preview mode.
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
                  (selectNode)="selectNode.emit($event)"
                />
              </div>
            }
          }
        } @else if (n.type === 'columns' && container().columns?.length) {
          <div class="dz-columns" [style.grid-template-columns]="columnsTemplate()">
            @for (column of container().columns; track $index) {
              <div class="dz-column">
                @for (childIndex of column.children; track childIndex) {
                  <mform-designer-node
                    [node]="container().children[childIndex]!"
                    [path]="childPath(childIndex)"
                    [engine]="engine()"
                    [selected]="selected()"
                    (selectNode)="selectNode.emit($event)"
                  />
                }
                @if (column.children.length === 0) {
                  <div class="dz-empty">empty column</div>
                }
              </div>
            }
          </div>
        } @else {
          <div class="dz-children">
            @for (child of container().children; track child.key; let i = $index) {
              <mform-designer-node
                [node]="child"
                [path]="childPath(i)"
                [engine]="engine()"
                [selected]="selected()"
                (selectNode)="selectNode.emit($event)"
              />
            } @empty {
              <div class="dz-empty">empty — select and add fields</div>
            }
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
  readonly selectNode = output<NodePath>();

  readonly activeTab = signal(0);

  container(): ContainerField {
    return this.node() as ContainerField;
  }

  chip(): string {
    const node = this.node();
    const label = node.kind === 'container' || node.kind === 'static'
      ? node.label ?? node.key
      : node.label ?? node.key;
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
}
