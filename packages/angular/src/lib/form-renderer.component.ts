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
import {
  createFormEngine,
  createLegacyImporter,
  importForm,
  type FieldError,
  type FormEngine,
  type FormSchema,
  type ImportWarning,
  type OptionsProviderRegistry,
  type SubmitResult,
} from '@mosaicoo/form-core';
import { FormNodeComponent } from './form-node.component.js';

/**
 * `<mform-renderer>` — renders a form at runtime from a `FormSchema` (or any
 * definition a registered importer understands) and manages its lifecycle:
 * values, validation, conditional visibility and submission.
 *
 * Theming: every visual primitive reads a `--mform-*` CSS custom property
 * with a self-contained fallback, so the component looks finished on its own
 * and adopts the host design system when the host overrides the tokens.
 */
@Component({
  selector: 'mform-renderer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  imports: [FormNodeComponent],
  styleUrls: ['./form-theme.css'],
  template: `
    @if (engine(); as engine) {
      <form class="mform-root" novalidate (submit)="onSubmit($event)">
        @if (errorSummary().length > 0) {
          <div class="mform-summary" role="alert" tabindex="-1">
            <strong>{{ errorSummary().length }} field(s) need attention:</strong>
            <ul>
              @for (error of errorSummary(); track error.path + error.rule) {
                <li>{{ error.message }}</li>
              }
            </ul>
          </div>
        }
        @for (node of engine.schema.fields; track node.key) {
          <mform-node [node]="node" [engine]="engine" [tick]="tick()" [providers]="optionsProviders()" />
        }
      </form>
    }
  `,
})
export class FormRendererComponent {
  /** Native schema input. Takes precedence over `source`. */
  readonly schema = input<FormSchema | null>(null);
  /** Foreign definition (object or JSON string) resolved via importers. */
  readonly source = input<unknown>(null);
  /** Initial data merged over schema defaults. */
  readonly initialData = input<Record<string, unknown> | null>(null);
  /** Named providers resolving `optionsSource: provider` fields. */
  readonly optionsProviders = input<OptionsProviderRegistry>({});

  /** Fired on submit; `ok` is false when validation failed. */
  readonly submitted = output<SubmitResult>();
  /** Fired on every value change with the full data snapshot. */
  readonly valueChanged = output<Record<string, unknown>>();

  /** Bumped on every engine event; nodes read it to refresh. */
  readonly tick = signal(0);

  private readonly resolved = computed<{
    schema: FormSchema | null;
    warnings: ImportWarning[];
  }>(() => {
    const native = this.schema();
    if (native) return { schema: native, warnings: [] };
    const source = this.source();
    if (source === null || source === undefined) return { schema: null, warnings: [] };
    try {
      const result = importForm(source, [createLegacyImporter()]);
      return { schema: result.schema, warnings: result.warnings };
    } catch {
      return {
        schema: null,
        warnings: [
          { code: 'unreadable-source', message: 'The form definition could not be read.' },
        ],
      };
    }
  });

  /** Import degradations for the current `source`, if any. */
  readonly importWarnings = computed(() => this.resolved().warnings);

  readonly engine = computed<FormEngine | null>(() => {
    const schema = this.resolved().schema;
    return schema
      ? createFormEngine(schema, { initialData: this.initialData() ?? undefined })
      : null;
  });

  readonly errorSummary = signal<FieldError[]>([]);

  constructor() {
    effect((onCleanup) => {
      const engine = this.engine();
      this.errorSummary.set([]);
      this.tick.set(0);
      if (!engine) return;
      const unsubscribe = engine.subscribe((event) => {
        this.tick.update((v) => v + 1);
        if (event.type === 'value-change') {
          this.valueChanged.emit(engine.getData());
        }
        if (event.type === 'validation') {
          // Keep the banner in sync as the user fixes fields after a submit.
          if (this.errorSummary().length > 0) {
            this.errorSummary.set(event.errors);
          }
        }
      });
      onCleanup(unsubscribe);
    });
  }

  onSubmit(event: Event): void {
    event.preventDefault();
    const engine = this.engine();
    if (!engine) return;
    const result = engine.submit();
    this.errorSummary.set(result.errors);
    if (!result.ok) {
      this.focusFirstError(result.errors);
    }
    this.submitted.emit(result);
  }

  private focusFirstError(errors: FieldError[]): void {
    const first = errors[0];
    if (!first) return;
    const id = `mform-${first.path.replace(/\./g, '-')}`;
    // Focus after the view updated with the error states.
    queueMicrotask(() => document.getElementById(id)?.focus());
  }
}
