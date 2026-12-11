import { NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ViewEncapsulation,
  computed,
  effect,
  inject,
  input,
  reflectComponentType,
  signal,
  untracked,
  type Type,
} from '@angular/core';
import { formatNumber, maskValue, parseNumber } from '@mosaicoo/form-core';
import type {
  ContainerField,
  FieldNode,
  FieldOption,
  FormEngine,
  InputField,
  OptionsProviderRegistry,
  StaticField,
} from '@mosaicoo/form-core';
import { MFORM_FIELD_COMPONENTS, MFORM_REMOTE_FETCHER, MFORM_UPLOAD } from './providers.js';

/** Rendering mode: `readonly` hides actions, `disabled` grays everything. */
export type FormMode = 'edit' | 'readonly' | 'disabled';

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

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
  imports: [NgComponentOutlet, NgTemplateOutlet],
  // The field/container theme travels with the NODE so anything that renders
  // nodes — including the Designer canvas — looks exactly like the runtime.
  styleUrls: ['./form-theme.css'],
  template: `
    @let n = node();
    @if (visible()) {
      @switch (n.kind) {
        @case ('static') {
          @if (n.type === 'button') {
            @if (interactive()) {
              <button
                class="mform-btn"
                [type]="buttonAction() === 'submit' ? 'submit' : 'button'"
              >
                {{ n.label || 'Submit' }}
              </button>
            }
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
                      <mform-node [node]="child" [engine]="engine()" [tick]="tick()" [providers]="providers()" [mode]="mode()" [notify]="notify()" [scope]="childScope()" />
                    }
                  </div>
                }
              </div>
            }
            @case ('accordion') {
              <div class="mform-accordion">
                @for (section of container().children; track section.key; let i = $index) {
                  <section class="mform-acc-item" [class.is-open]="isSectionOpen(i)">
                    <h3 class="mform-acc-head">
                      <button
                        type="button"
                        class="mform-acc-toggle"
                        [attr.aria-expanded]="isSectionOpen(i)"
                        [attr.aria-controls]="controlId() + '-sec-' + i"
                        (click)="toggleSection(i)"
                      >
                        <span class="mform-acc-caret" aria-hidden="true">
                          {{ isSectionOpen(i) ? '▾' : '▸' }}
                        </span>
                        {{ section.label || 'Section ' + (i + 1) }}
                      </button>
                    </h3>
                    @if (isSectionOpen(i)) {
                      <div class="mform-acc-body" [id]="controlId() + '-sec-' + i" role="region">
                        <mform-node
                          [node]="section"
                          [engine]="engine()"
                          [tick]="tick()"
                          [providers]="providers()"
                          [mode]="mode()"
                          [notify]="notify()"
                          [scope]="childScope()"
                          [bare]="true"
                        />
                      </div>
                    }
                  </section>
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
                      <mform-node [node]="tab" [engine]="engine()" [tick]="tick()" [providers]="providers()" [mode]="mode()" [notify]="notify()" [scope]="childScope()" [bare]="true" />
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
                          <mform-node [node]="child" [engine]="engine()" [tick]="tick()" [providers]="providers()" [mode]="mode()" [notify]="notify()" [scope]="rowScope(i)" />
                        }
                      </div>
                      @if (interactive()) {
                        <button
                          type="button"
                          class="mform-row-remove"
                          (click)="removeRow(i)"
                          [attr.aria-label]="'Remove row ' + (i + 1)"
                        >
                          ✕
                        </button>
                      }
                    </div>
                  }
                  @if (interactive()) {
                    <button type="button" class="mform-row-add" (click)="addRow()">+ Add</button>
                  }
                </div>
              </section>
            }
            @default {
              @if (container().label && !bare()) {
                <section class="mform-panel">
                  <header class="mform-panel-head">{{ container().label }}</header>
                  <div class="mform-panel-body">
                    @for (child of container().children; track child.key) {
                      <mform-node [node]="child" [engine]="engine()" [tick]="tick()" [providers]="providers()" [mode]="mode()" [notify]="notify()" [scope]="childScope()" />
                    }
                  </div>
                </section>
              } @else {
                <div class="mform-group">
                  @for (child of container().children; track child.key) {
                    <mform-node [node]="child" [engine]="engine()" [tick]="tick()" [providers]="providers()" [mode]="mode()" [notify]="notify()" [scope]="childScope()" />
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
            <div class="mform-field" [class.has-error]="errors().length > 0" [class.is-pending]="pending()">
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
                    [disabled]="controlDisabled()"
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
                    [disabled]="controlDisabled()"
                    [multiple]="field().multiple === true"
                    [attr.size]="field().multiple ? 5 : null"
                    [attr.aria-required]="required() || null"
                    [attr.aria-invalid]="errors().length > 0 || null"
                    [attr.aria-describedby]="describedBy()"
                    (change)="setSelect($event)"
                    (blur)="touch()"
                  >
                    @if (!field().multiple) {
                      <option value="" [selected]="stringValue() === ''"></option>
                    }
                    @for (option of options(); track option.value) {
                      <option
                        [value]="option.value"
                        [selected]="isSelected(option.value)"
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
                          [disabled]="controlDisabled()"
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
                      [disabled]="controlDisabled()"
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
                          [disabled]="controlDisabled()"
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
                      [disabled]="controlDisabled()"
                      [attr.aria-describedby]="describedBy()"
                      (keydown.enter)="addTag($event)"
                      (blur)="touch()"
                    />
                  </div>
                }
                @case ('file') {
                  <ng-container *ngTemplateOutlet="fileControl" />
                }
                @case ('image') {
                  <ng-container *ngTemplateOutlet="fileControl" />
                }
                @case ('reference') {
                  <div class="mform-reference">
                    <input
                      class="mform-control"
                      type="text"
                      role="combobox"
                      [id]="controlId()"
                      [value]="refDisplay()"
                      [placeholder]="field().placeholder || ''"
                      [disabled]="controlDisabled()"
                      aria-autocomplete="list"
                      [attr.aria-controls]="controlId() + '-listbox'"
                      [attr.aria-expanded]="refOpen()"
                      [attr.aria-invalid]="errors().length > 0 || null"
                      [attr.aria-describedby]="describedBy()"
                      (input)="refSearch($event)"
                      (blur)="refBlur()"
                    />
                    @if (refOpen() && refOptions().length > 0) {
                      <ul class="mform-ref-list" role="listbox" [id]="controlId() + '-listbox'">
                        @for (option of refOptions(); track option.value) {
                          <li role="option" [attr.aria-selected]="option.value === value()">
                            <button type="button" (click)="refPick(option)">{{ option.label }}</button>
                          </li>
                        }
                      </ul>
                    }
                  </div>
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
                      [type]="numericFormatted() ? 'text' : inputType()"
                      [id]="controlId()"
                      [value]="stringValue()"
                      [placeholder]="field().placeholder || ''"
                      [disabled]="controlDisabled()"
                      [attr.step]="field().type === 'currency' && !numericFormatted() ? '0.01' : null"
                      [attr.inputmode]="field().type === 'currency' || numericFormatted() ? 'decimal' : null"
                      [attr.aria-required]="required() || null"
                      [attr.aria-invalid]="errors().length > 0 || null"
                      [attr.aria-describedby]="describedBy()"
                      (input)="setString($event)"
                      (focus)="onFocus()"
                      (blur)="onBlur()"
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

    <!-- File/image control: same markup for both types, thumbnails when the
         stored reference points at an image. -->
    <ng-template #fileControl>
      <input
        class="mform-control"
        type="file"
        [id]="controlId()"
        [multiple]="field().multiple !== false"
        [attr.accept]="acceptAttr()"
        [disabled]="controlDisabled() || uploading()"
        [attr.aria-busy]="uploading() || null"
        [attr.aria-describedby]="describedBy()"
        (change)="setFiles($event)"
        (blur)="touch()"
      />
      @if (uploading()) {
        <div class="mform-desc" role="status">Uploading…</div>
      }
      @if (fileRejection(); as rejection) {
        <div class="mform-error" role="alert">{{ rejection }}</div>
      }
      @if (fileEntries().length > 0) {
        <ul class="mform-files" [class.is-gallery]="showThumbnails()">
          @for (entry of fileEntries(); track $index; let i = $index) {
            <li class="mform-file">
              @if (showThumbnails() && entry.url) {
                <img class="mform-thumb" [src]="entry.url" [alt]="entry.name" loading="lazy" />
              } @else {
                <span class="mform-file-icon" aria-hidden="true">📎</span>
              }
              <span class="mform-file-name" [title]="entry.name">{{ entry.name }}</span>
              @if (interactive()) {
                <button
                  type="button"
                  class="mform-file-remove"
                  (click)="removeFile(i)"
                  [attr.aria-label]="'Remove ' + entry.name"
                >✕</button>
              }
            </li>
          }
        </ul>
      }
    </ng-template>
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
  /** Rendering mode inherited from the renderer. */
  readonly mode = input<FormMode>('edit');
  /** Renderer-supplied refresh hook for async completions (zoneless-safe). */
  readonly notify = input<() => void>(() => {});

  readonly activeTab = signal(0);

  /** DI-registered custom field components (maps merge; later wins). */
  private readonly componentMaps = inject(MFORM_FIELD_COMPONENTS, { optional: true });
  /** Host transport for remote options; plain fetch when absent. */
  private readonly remoteFetcher = inject(MFORM_REMOTE_FETCHER, { optional: true });
  /** Host-owned upload for `file` fields. */
  private readonly uploader = inject(MFORM_UPLOAD, { optional: true });
  /**
   * Async resolutions (debounce timers, provider promises) finish outside
   * any template event — explicitly schedule the refresh for zoneless apps.
   */
  private readonly changeDetector = inject(ChangeDetectorRef);

  readonly uploading = signal(false);

  /** Effective disabled state: mode, schema flag or calculated field. */
  controlDisabled(): boolean {
    return (
      this.mode() !== 'edit' ||
      this.field().disabled === true ||
      this.field().calculate !== undefined
    );
  }

  interactive(): boolean {
    return this.mode() === 'edit';
  }

  pending(): boolean {
    this.tick();
    return this.engine().isPending(this.path());
  }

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

  /**
   * Inputs handed to a custom component (MformFieldComponent contract).
   * Only inputs the component actually declares are passed, so optional
   * contract members (`mode`) never break third-party components.
   */
  customInputs(): Record<string, unknown> {
    const component = this.customComponent();
    const declared = new Set(
      component ? (reflectComponentType(component)?.inputs ?? []).map((i) => i.propName) : [],
    );
    const all: Record<string, unknown> = {
      field: this.field(),
      engine: this.engine(),
      path: this.path(),
      tick: this.tick(),
      mode: this.mode(),
    };
    return Object.fromEntries(Object.entries(all).filter(([key]) => declared.has(key)));
  }

  /** Options resolved from a dynamic source (provider or remote URL). */
  private readonly resolvedOptions = signal<FieldOption[] | null>(null);
  /** Snapshot of the observed refresh source at the last resolution. */
  private lastRefreshKey: string | null = null;
  /** Discards resolutions that arrive after a newer request started. */
  private optionsRequestSeq = 0;

  constructor() {
    // Autocomplete fields refresh their cached results on observed changes.
    effect(() => this.watchReferenceRefresh());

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
          .then((options) => { apply(options); this.changeDetector.markForCheck();
        this.notify()(); })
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
          .then(() => this.changeDetector.markForCheck())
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

  containerLayout(): 'columns' | 'tabs' | 'accordion' | 'array' | 'block' {
    const node = this.container();
    if (node.dataScope === 'array') return 'array';
    if (node.type === 'tabs') return 'tabs';
    if (node.type === 'accordion') return 'accordion';
    if (node.type === 'columns' && node.columns?.length) return 'columns';
    return 'block';
  }

  /** Open accordion sections; the first one starts expanded. */
  private readonly openSections = signal<Set<number> | null>(null);

  isSectionOpen(index: number): boolean {
    const open = this.openSections();
    return open === null ? index === 0 : open.has(index);
  }

  toggleSection(index: number): void {
    this.openSections.update((current) => {
      const next = new Set(current ?? [0]);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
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
    if (value === undefined || value === null) return '';
    const format = this.field().format;
    if (format?.mask && typeof value === 'string') return maskValue(value, format.mask).masked;
    // Numbers show formatted while idle and raw while being edited, so the
    // caret never fights the thousands separators.
    if (format?.number && !this.focused()) return formatNumber(value, format.number);
    return String(value);
  }

  /** Tracks focus so numeric formatting steps aside during typing. */
  readonly focused = signal(false);

  onFocus(): void {
    if (this.field().format?.number) this.focused.set(true);
  }

  onBlur(): void {
    this.focused.set(false);
    this.touch();
  }

  /** Numeric inputs stay `text` when formatted (a number input rejects `R$`). */
  numericFormatted(): boolean {
    return this.field().format?.number !== undefined;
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
    const target = event.target as HTMLInputElement | HTMLTextAreaElement;
    const raw = target.value;
    const format = this.field().format;
    if (format?.mask) {
      const { masked, raw: stripped } = maskValue(raw, format.mask);
      target.value = masked; // the control always shows the masked shape
      this.setValue(format.keepMask ? masked : stripped);
      return;
    }
    if (format?.number) {
      // Locale-aware parse: `1.234,56` and `R$ 1.234,56` both land as a number.
      this.setValue(parseNumber(raw, format.number));
      return;
    }
    if (this.field().dataType === 'number') {
      const parsed = raw === '' ? undefined : Number(raw);
      this.setValue(parsed !== undefined && Number.isFinite(parsed) ? parsed : undefined);
    } else {
      this.setValue(raw);
    }
  }

  setSelect(event: Event): void {
    const select = event.target as HTMLSelectElement;
    if (this.field().multiple) {
      this.setValue(Array.from(select.selectedOptions, (option) => option.value));
      return;
    }
    this.setValue(select.value);
  }

  /** Selection state for single and multi-value choice fields. */
  isSelected(optionValue: string | number | boolean): boolean {
    const value = this.value();
    if (Array.isArray(value)) return value.some((item) => `${item}` === `${optionValue}`);
    return this.stringValue() === `${optionValue}`;
  }

  setChecked(event: Event): void {
    this.setValue((event.target as HTMLInputElement).checked);
  }

  toggleMap(option: string, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.setValue({ ...this.mapValue(), [option]: checked });
  }

  /** Client-side rejection message (size/type), cleared on the next pick. */
  readonly fileRejection = signal<string | null>(null);

  acceptAttr(): string | null {
    const accept = this.field().files?.accept;
    if (accept) return accept;
    return this.field().type === 'image' ? 'image/*' : null;
  }

  setFiles(event: Event): void {
    const input = event.target as HTMLInputElement;
    const picked = input.files ? Array.from(input.files) : [];
    this.fileRejection.set(null);
    if (picked.length === 0) return;

    // Client-side guards give immediate feedback; the back end stays the
    // authoritative check (file COUNT is a real rule via maxLength).
    const maxSize = this.field().files?.maxSize;
    const tooBig = maxSize ? picked.filter((file) => file.size > maxSize) : [];
    const list = maxSize ? picked.filter((file) => file.size <= maxSize) : picked;
    if (tooBig.length > 0) {
      this.fileRejection.set(
        `${tooBig.map((f) => f.name).join(', ')} — above ${formatBytes(maxSize!)}`,
      );
    }
    if (list.length === 0) {
      input.value = '';
      return;
    }

    const previous = this.fileEntries();
    const append = this.field().multiple !== false;
    if (!this.uploader) {
      // no host uploader: only file names are stored
      const names = list.map((f) => f.name);
      this.setValue(append ? [...previous.map((e) => e.name), ...names] : names);
      return;
    }
    const field = this.field();
    const path = this.path();
    this.uploading.set(true);
    Promise.all(list.map((file) => this.uploader!(file, { field, path })))
      .then((refs) => {
        const current = append ? (this.value() as unknown[] | undefined) ?? [] : [];
        this.setValue([...current, ...refs]);
      })
      .catch(() => {}) // host upload failure keeps the previous value
      .finally(() => { this.uploading.set(false); this.changeDetector.markForCheck();
        this.notify()(); });
  }

  /** Normalized view of the stored value: name + optional preview url. */
  fileEntries(): Array<{ name: string; url: string | null }> {
    const value = this.value();
    if (!Array.isArray(value)) return [];
    return value.map((item) => {
      if (typeof item === 'object' && item !== null) {
        const ref = item as { name?: unknown; url?: unknown };
        return {
          name: String(ref.name ?? ''),
          url: typeof ref.url === 'string' ? ref.url : null,
        };
      }
      const name = String(item);
      // A bare string that already looks like a URL doubles as the preview.
      return { name, url: /^(https?:|data:image\/|blob:)/.test(name) ? name : null };
    });
  }

  showThumbnails(): boolean {
    const field = this.field();
    if (field.files?.preview === false) return false;
    return field.type === 'image' || field.files?.preview === true;
  }

  removeFile(index: number): void {
    const value = this.value();
    if (!Array.isArray(value)) return;
    const next = [...value];
    next.splice(index, 1);
    this.setValue(next);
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
    // Async-aware: resolves immediately for sync-only fields; pending events
    // drive the busy indicator otherwise.
    void this.engine().validateFieldAsync(this.path());
  }

  // -- reference (autocomplete) ---------------------------------------------

  readonly refOptions = signal<FieldOption[]>([]);
  readonly refOpen = signal(false);
  private refTimer: ReturnType<typeof setTimeout> | null = null;
  /** Label of the chosen option (falls back to the raw value). */
  readonly refLabel = signal<string | null>(null);
  /** Last query typed, replayed when `refreshOn` invalidates the results. */
  private refQuery = '';
  private refRefreshKey: string | null = null;

  /**
   * `refreshOn` for autocomplete: when the observed data changes, cached
   * results are dropped so the next search runs against the new context
   * (e.g. properties filtered by the selected client).
   */
  private watchReferenceRefresh(): void {
    const field = this.field();
    const source = field.optionsSource;
    if (field.type !== 'reference' || source?.type !== 'provider' || !source.refreshOn) return;
    this.tick();
    const engine = untracked(() => this.engine());
    const key =
      source.refreshOn === 'data'
        ? JSON.stringify(engine.getData())
        : JSON.stringify(engine.getValue(source.refreshOn) ?? null);
    if (this.refRefreshKey === null) {
      this.refRefreshKey = key;
      return;
    }
    if (key === this.refRefreshKey) return;
    this.refRefreshKey = key;
    this.refOptions.set([]);
    if (this.refOpen()) this.refResolve(this.refQuery);
  }

  refDisplay(): string {
    return this.refLabel() ?? this.stringValue();
  }

  refSearch(event: Event): void {
    const query = (event.target as HTMLInputElement).value;
    this.refQuery = query;
    this.refLabel.set(null);
    if (this.refTimer) clearTimeout(this.refTimer);
    this.refTimer = setTimeout(() => this.refResolve(query), 250);
  }

  private refResolve(query: string): void {
    const source = this.field().optionsSource;
    if (!source || source.type !== 'provider') {
      // static options filter locally
      const filter = query.toLowerCase();
      this.refOptions.set(
        (this.field().options ?? []).filter((o) => o.label.toLowerCase().includes(filter)),
      );
      this.refOpen.set(true);
      this.changeDetector.markForCheck();
        this.notify()();
      return;
    }
    const provider = this.providers()[source.name];
    if (!provider) return;
    Promise.resolve(
      provider({
        field: this.field(),
        path: this.path(),
        data: this.engine().getData(),
        args: source.args,
        query,
      }),
    )
      .then((options) => {
        this.refOptions.set(options);
        this.refOpen.set(true);
        this.changeDetector.markForCheck();
        this.notify()();
      })
      .catch(() => {});
  }

  refPick(option: FieldOption): void {
    this.setValue(option.value);
    this.refLabel.set(option.label);
    this.refOpen.set(false);
    this.touch();
  }

  refBlur(): void {
    // let a click on an option land before closing
    setTimeout(() => { this.refOpen.set(false); this.changeDetector.markForCheck();
        this.notify()(); }, 150);
    this.touch();
  }

  addRow(): void {
    this.engine().addRow(this.path());
  }

  removeRow(index: number): void {
    this.engine().removeRow(this.path(), index);
  }
}
