import { NgComponentOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  type Type,
} from '@angular/core';
import type {
  ContainerField,
  FieldNode,
  FieldOption,
  FormEngine,
  InputField,
  OptionsProviderRegistry,
  StaticField,
} from '@mosaicoo/form-core';
import { MFORM_FIELD_COMPONENTS, MFORM_REMOTE_FETCHER } from './providers.js';

/**
 * Renders one schema node (input, container or static) and recurses into
 * children. State lives in the headless engine — this component only projects
 * it and forwards user interaction. `tick` changes whenever the engine emits,
 * invalidating the OnPush view.
 */
@Component({
  selector: 'mform-node',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: { class: 'mform-node' },
  imports: [NgComponentOutlet],
  template: `
    @let n = node();
    @if (visible()) {
      @switch (n.kind) {
        @case ('static') {
          @if (n.type === 'button') {
            <button
              class="mform-btn"
              [type]="buttonAction() === 'submit' ? 'submit' : 'button'"
            >
              {{ n.label || 'Submit' }}
            </button>
          } @else if (n.type === 'content') {
            <div class="mform-content" [innerHTML]="content()"></div>
          } @else {
            <div class="mform-unsupported" role="note">
              {{ n.label || n.key }} — unsupported content
            </div>
          }
        }
        @case ('container') {
          @switch (containerLayout()) {
            @case ('columns') {
              <div class="mform-columns" [style.grid-template-columns]="columnsTemplate()">
                @for (column of columns(); track $index) {
                  <div class="mform-column">
                    @for (child of column; track child.key) {
                      <mform-node [node]="child" [engine]="engine()" [tick]="tick()" [providers]="providers()" [scope]="childScope()" />
                    }
                  </div>
                }
              </div>
            }
            @case ('tabs') {
              <div class="mform-tabs">
                <div class="mform-tabbar" role="tablist">
                  @for (tab of container().children; track tab.key; let i = $index) {
                    <button
                      type="button"
                      class="mform-tab"
                      role="tab"
                      [class.is-active]="activeTab() === i"
                      [attr.aria-selected]="activeTab() === i"
                      (click)="activeTab.set(i)"
                    >
                      {{ tab.label || 'Tab ' + (i + 1) }}
                    </button>
                  }
                </div>
                @for (tab of container().children; track tab.key; let i = $index) {
                  @if (activeTab() === i) {
                    <div class="mform-tabpanel" role="tabpanel">
                      <mform-node [node]="tab" [engine]="engine()" [tick]="tick()" [providers]="providers()" [scope]="childScope()" [bare]="true" />
                    </div>
                  }
                }
              </div>
            }
            @case ('array') {
              <section class="mform-panel mform-grid">
                @if (container().label) {
                  <header class="mform-panel-head">{{ container().label }}</header>
                }
                <div class="mform-panel-body">
                  @for (row of rows(); track $index; let i = $index) {
                    <div class="mform-grid-row" role="group" [attr.aria-label]="(container().label || container().key) + ' ' + (i + 1)">
                      <div class="mform-grid-fields">
                        @for (child of container().children; track child.key) {
                          <mform-node [node]="child" [engine]="engine()" [tick]="tick()" [providers]="providers()" [scope]="rowScope(i)" />
                        }
                      </div>
                      <button
                        type="button"
                        class="mform-row-remove"
                        (click)="removeRow(i)"
                        [attr.aria-label]="'Remove row ' + (i + 1)"
                      >
                        ✕
                      </button>
                    </div>
                  }
                  <button type="button" class="mform-row-add" (click)="addRow()">+ Add</button>
                </div>
              </section>
            }
            @default {
              @if (container().label && !bare()) {
                <section class="mform-panel">
                  <header class="mform-panel-head">{{ container().label }}</header>
                  <div class="mform-panel-body">
                    @for (child of container().children; track child.key) {
                      <mform-node [node]="child" [engine]="engine()" [tick]="tick()" [providers]="providers()" [scope]="childScope()" />
                    }
                  </div>
                </section>
              } @else {
                <div class="mform-group">
                  @for (child of container().children; track child.key) {
                    <mform-node [node]="child" [engine]="engine()" [tick]="tick()" [providers]="providers()" [scope]="childScope()" />
                  }
                </div>
              }
            }
          }
        }
        @case ('input') {
          @if (customComponent(); as custom) {
            <ng-container
              [ngComponentOutlet]="custom"
              [ngComponentOutletInputs]="customInputs()"
            />
          } @else if (field().type !== 'hidden') {
            <div class="mform-field" [class.has-error]="errors().length > 0">
              @if (field().type !== 'checkbox') {
                <label class="mform-label" [attr.for]="controlId()">
                  {{ field().label || field().key }}
                  @if (required()) {
                    <span class="mform-req" aria-hidden="true">*</span>
                  }
                </label>
              }
              @switch (field().type) {
                @case ('textarea') {
                  <textarea
                    class="mform-control"
                    [id]="controlId()"
                    [value]="stringValue()"
                    [placeholder]="field().placeholder || ''"
                    [disabled]="field().disabled === true"
                    [attr.rows]="rowsProp()"
                    [attr.aria-required]="required() || null"
                    [attr.aria-invalid]="errors().length > 0 || null"
                    [attr.aria-describedby]="describedBy()"
                    (input)="setString($event)"
                    (blur)="touch()"
                  ></textarea>
                }
                @case ('select') {
                  <select
                    class="mform-control"
                    [id]="controlId()"
                    [disabled]="field().disabled === true"
                    [attr.aria-required]="required() || null"
                    [attr.aria-invalid]="errors().length > 0 || null"
                    [attr.aria-describedby]="describedBy()"
                    (change)="setSelect($event)"
                    (blur)="touch()"
                  >
                    <option value="" [selected]="stringValue() === ''"></option>
                    @for (option of options(); track option.value) {
                      <option
                        [value]="option.value"
                        [selected]="stringValue() === '' + option.value"
                      >
                        {{ option.label }}
                      </option>
                    }
                  </select>
                }
                @case ('radio') {
                  <div class="mform-choices" role="radiogroup" [attr.aria-label]="field().label || field().key">
                    @for (option of options(); track option.value) {
                      <label class="mform-check">
                        <input
                          type="radio"
                          [name]="controlId()"
                          [checked]="stringValue() === '' + option.value"
                          [disabled]="field().disabled === true"
                          (change)="setValue(option.value)"
                          (blur)="touch()"
                        />
                        <span>{{ option.label }}</span>
                      </label>
                    }
                  </div>
                }
                @case ('checkbox') {
                  <label class="mform-check">
                    <input
                      type="checkbox"
                      [id]="controlId()"
                      [checked]="value() === true"
                      [disabled]="field().disabled === true"
                      [attr.aria-invalid]="errors().length > 0 || null"
                      [attr.aria-describedby]="describedBy()"
                      (change)="setChecked($event)"
                      (blur)="touch()"
                    />
                    <span>
                      {{ field().label || field().key }}
                      @if (required()) {
                        <span class="mform-req" aria-hidden="true">*</span>
                      }
                    </span>
                  </label>
                }
                @case ('checkbox-group') {
                  <div class="mform-choices" role="group" [attr.aria-label]="field().label || field().key">
                    @for (option of options(); track option.value) {
                      <label class="mform-check">
                        <input
                          type="checkbox"
                          [checked]="mapValue()['' + option.value] === true"
                          [disabled]="field().disabled === true"
                          (change)="toggleMap('' + option.value, $event)"
                          (blur)="touch()"
                        />
                        <span>{{ option.label }}</span>
                      </label>
                    }
                  </div>
                }
                @case ('tags') {
                  <div class="mform-tags">
                    @for (tag of tagValues(); track $index; let i = $index) {
                      <span class="mform-tag">
                        {{ tag }}
                        <button
                          type="button"
                          (click)="removeTag(i)"
                          [attr.aria-label]="'Remove ' + tag"
                        >✕</button>
                      </span>
                    }
                    <input
                      class="mform-control mform-tag-input"
                      type="text"
                      [id]="controlId()"
                      [placeholder]="field().placeholder || ''"
                      [disabled]="field().disabled === true"
                      [attr.aria-describedby]="describedBy()"
                      (keydown.enter)="addTag($event)"
                      (blur)="touch()"
                    />
                  </div>
                }
                @case ('file') {
                  <input
                    class="mform-control"
                    type="file"
                    multiple
                    [id]="controlId()"
                    [disabled]="field().disabled === true"
                    [attr.aria-describedby]="describedBy()"
                    (change)="setFiles($event)"
                    (blur)="touch()"
                  />
                }
                @case ('unsupported') {
                  <input
                    class="mform-control"
                    type="text"
                    disabled
                    [id]="controlId()"
                    [value]="'Unsupported field (' + (sourceType() || 'unknown') + ')'"
                  />
                }
                @default {
                  <div class="mform-affix" [class.has-affix]="prefix() || suffix()">
                    @if (prefix(); as p) {
                      <span class="mform-prefix" aria-hidden="true">{{ p }}</span>
                    }
                    <input
                      class="mform-control"
                      [type]="inputType()"
                      [id]="controlId()"
                      [value]="stringValue()"
                      [placeholder]="field().placeholder || ''"
                      [disabled]="field().disabled === true"
                      [attr.step]="field().type === 'currency' ? '0.01' : null"
                      [attr.inputmode]="field().type === 'currency' ? 'decimal' : null"
                      [attr.aria-required]="required() || null"
                      [attr.aria-invalid]="errors().length > 0 || null"
                      [attr.aria-describedby]="describedBy()"
                      (input)="setString($event)"
                      (blur)="touch()"
                    />
                    @if (suffix(); as s) {
                      <span class="mform-suffix" aria-hidden="true">{{ s }}</span>
                    }
                  </div>
                }
              }
              @if (field().description) {
                <div class="mform-desc" [id]="controlId() + '-desc'">{{ field().description }}</div>
              }
              @for (error of errors(); track error.rule) {
                <div class="mform-error" [id]="controlId() + '-err'" role="alert">{{ error.message }}</div>
              }
            </div>
          }
        }
      }
    }
  `,
})
export class FormNodeComponent {
  readonly node = input.required<FieldNode>();
  readonly engine = input.required<FormEngine>();
  /** Monotonic counter bumped on every engine event — invalidates the view. */
  readonly tick = input.required<number>();
  /** Data-path prefix (set by array rows and nested groups above this node). */
  readonly scope = input<string>('');
  /** Suppresses the panel chrome (used when a tab already framed the child). */
  readonly bare = input<boolean>(false);
  /** Host-registered providers for `optionsSource: provider` fields. */
  readonly providers = input<OptionsProviderRegistry>({});

  readonly activeTab = signal(0);

  /** DI-registered custom field components (maps merge; later wins). */
  private readonly componentMaps = inject(MFORM_FIELD_COMPONENTS, { optional: true });
  /** Host transport for remote options; plain fetch when absent. */
  private readonly remoteFetcher = inject(MFORM_REMOTE_FETCHER, { optional: true });

  /** Custom component registered for this field type, if any. */
  customComponent(): Type<unknown> | null {
    const node = this.node();
    if (node.kind !== 'input' || !this.componentMaps) return null;
    for (let i = this.componentMaps.length - 1; i >= 0; i--) {
      const match = this.componentMaps[i]?.[node.type];
      if (match) return match;
    }
    return null;
  }

  /** Inputs handed to a custom component (MformFieldComponent contract). */
  customInputs(): Record<string, unknown> {
    return {
      field: this.field(),
      engine: this.engine(),
      path: this.path(),
      tick: this.tick(),
    };
  }

  /** Options resolved from a dynamic source (provider or remote URL). */
  private readonly resolvedOptions = signal<FieldOption[] | null>(null);
  /** Snapshot of the observed refresh source at the last resolution. */
  private lastRefreshKey: string | null = null;
  /** Discards resolutions that arrive after a newer request started. */
  private optionsRequestSeq = 0;

  constructor() {
    effect(() => {
      const node = this.node();
      const registry = this.providers();
      if (node.kind !== 'input' || !node.optionsSource) {
        this.resolvedOptions.set(null);
        return;
      }
      const source = node.optionsSource;
      // With refreshOn, engine events re-run this effect; the refresh key
      // then decides whether the observed data actually changed.
      if (source.refreshOn) this.tick();
      const engine = untracked(() => this.engine());
      const path = untracked(() => this.path());
      const refreshKey = !source.refreshOn
        ? 'static'
        : source.refreshOn === 'data'
          ? JSON.stringify(engine.getData())
          : JSON.stringify(engine.getValue(source.refreshOn) ?? null);
      if (refreshKey === this.lastRefreshKey) return;
      this.lastRefreshKey = refreshKey;
      // Stale-response guard: only the latest request may write options.
      const requestId = ++this.optionsRequestSeq;
      const apply = (options: FieldOption[]) => {
        if (requestId === this.optionsRequestSeq) this.resolvedOptions.set(options);
      };
      if (source.type === 'provider') {
        const provider = registry[source.name];
        if (!provider) return; // no provider: static options/fallback stand
        Promise.resolve(
          provider({ field: node, path, data: engine.getData(), args: source.args }),
        )
          .then(apply)
          .catch(() => {}); // provider failure keeps the static fallback
      } else {
        // The host's transport (auth, base URL, caching) when registered via
        // provideMosaicooForm; plain fetch as the zero-config default.
        const request = this.remoteFetcher
          ? this.remoteFetcher(source.url)
          : fetch(source.url).then((response) => (response.ok ? response.json() : []));
        request
          .then((list) =>
            apply(
              (Array.isArray(list) ? (list as Array<Record<string, unknown>>) : []).map((item) => ({
                label: String(item[source.labelKey ?? 'label'] ?? item[source.valueKey ?? 'value'] ?? ''),
                value: (item[source.valueKey ?? 'value'] ?? '') as FieldOption['value'],
              })),
            ),
          )
          .catch(() => {});
      }
    });
  }

  /** Effective options: dynamically resolved first, static as fallback. */
  options(): FieldOption[] {
    return this.resolvedOptions() ?? this.field().options ?? [];
  }

  // -- typed views of the node ---------------------------------------------

  field(): InputField {
    return this.node() as InputField;
  }

  container(): ContainerField {
    return this.node() as ContainerField;
  }

  content(): string {
    return (this.node() as StaticField).content ?? '';
  }

  buttonAction(): string {
    return String(this.node().props?.['action'] ?? 'submit');
  }

  sourceType(): string {
    return String(this.node().props?.['sourceType'] ?? '');
  }

  rowsProp(): number | null {
    const rows = this.node().props?.['rows'];
    return typeof rows === 'number' ? rows : null;
  }

  // -- paths and visibility -------------------------------------------------

  /** Data path of this node (inputs) or of its scope (containers). */
  readonly path = computed(() => {
    const scope = this.scope();
    const node = this.node();
    if (node.kind === 'input') return scope ? `${scope}.${node.key}` : node.key;
    if (node.kind === 'container' && node.dataScope !== 'inherit') {
      return scope ? `${scope}.${node.key}` : node.key;
    }
    return scope;
  });

  /** Scope handed to children (nested/array containers extend it). */
  readonly childScope = computed(() => {
    const node = this.node();
    if (node.kind === 'container' && node.dataScope === 'nested') return this.path();
    return this.scope();
  });

  rowScope(index: number): string {
    return `${this.path()}.${index}`;
  }

  visible(): boolean {
    this.tick();
    const node = this.node();
    const key = node.kind === 'input' ? this.path() : node.key;
    return this.engine().isVisible(key);
  }

  containerLayout(): 'columns' | 'tabs' | 'array' | 'block' {
    const node = this.container();
    if (node.dataScope === 'array') return 'array';
    if (node.type === 'tabs') return 'tabs';
    if (node.type === 'columns' && node.columns?.length) return 'columns';
    return 'block';
  }

  columns(): FieldNode[][] {
    const node = this.container();
    return (node.columns ?? []).map((column) =>
      column.children
        .map((index) => node.children[index])
        .filter((child): child is FieldNode => child !== undefined),
    );
  }

  columnsTemplate(): string {
    const cols = this.container().columns ?? [];
    const total = cols.reduce((sum, c) => sum + c.width, 0) || 12;
    return cols.map((c) => `${((c.width / total) * 100).toFixed(3)}fr`).join(' ');
  }

  // -- values ---------------------------------------------------------------

  value(): unknown {
    this.tick();
    return this.engine().getValue(this.path());
  }

  stringValue(): string {
    const value = this.value();
    return value === undefined || value === null ? '' : String(value);
  }

  mapValue(): Record<string, unknown> {
    const value = this.value();
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  }

  rows(): unknown[] {
    const value = this.value();
    return Array.isArray(value) ? value : [];
  }

  required(): boolean {
    return this.field().validators?.some((v) => v.type === 'required') ?? false;
  }

  errors() {
    this.tick();
    return this.engine().getFieldErrors(this.path());
  }

  controlId(): string {
    return `mform-${this.path().replace(/\./g, '-')}`;
  }

  describedBy(): string | null {
    const parts: string[] = [];
    if (this.field().description) parts.push(`${this.controlId()}-desc`);
    if (this.errors().length > 0) parts.push(`${this.controlId()}-err`);
    return parts.length ? parts.join(' ') : null;
  }

  inputType(): string {
    switch (this.field().type) {
      case 'number':
      case 'currency':
        return 'number';
      case 'email':
        return 'email';
      case 'password':
        return 'password';
      case 'phone':
        return 'tel';
      case 'url':
        return 'url';
      case 'time':
        return 'time';
      case 'datetime':
        return 'datetime-local';
      case 'day':
        return 'date';
      default:
        return 'text';
    }
  }

  // -- interaction ----------------------------------------------------------

  setValue(value: unknown): void {
    this.engine().setValue(this.path(), value);
  }

  setString(event: Event): void {
    const raw = (event.target as HTMLInputElement | HTMLTextAreaElement).value;
    if (this.field().dataType === 'number') {
      const parsed = raw === '' ? undefined : Number(raw);
      this.setValue(parsed !== undefined && Number.isFinite(parsed) ? parsed : undefined);
    } else {
      this.setValue(raw);
    }
  }

  setSelect(event: Event): void {
    this.setValue((event.target as HTMLSelectElement).value);
  }

  setChecked(event: Event): void {
    this.setValue((event.target as HTMLInputElement).checked);
  }

  toggleMap(option: string, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.setValue({ ...this.mapValue(), [option]: checked });
  }

  setFiles(event: Event): void {
    const files = (event.target as HTMLInputElement).files;
    this.setValue(files ? Array.from(files).map((f) => f.name) : []);
  }

  prefix(): string | null {
    const value = this.node().props?.['prefix'];
    return typeof value === 'string' && value ? value : null;
  }

  suffix(): string | null {
    const value = this.node().props?.['suffix'];
    return typeof value === 'string' && value ? value : null;
  }

  tagValues(): string[] {
    const value = this.value();
    return Array.isArray(value) ? value.map(String) : [];
  }

  addTag(event: Event): void {
    event.preventDefault();
    const input = event.target as HTMLInputElement;
    const tag = input.value.trim();
    if (!tag) return;
    this.setValue([...this.tagValues(), tag]);
    input.value = '';
  }

  removeTag(index: number): void {
    const next = [...this.tagValues()];
    next.splice(index, 1);
    this.setValue(next);
  }

  touch(): void {
    this.engine().markTouched(this.path());
    this.engine().validateField(this.path());
  }

  addRow(): void {
    this.engine().addRow(this.path());
  }

  removeRow(index: number): void {
    this.engine().removeRow(this.path(), index);
  }
}
