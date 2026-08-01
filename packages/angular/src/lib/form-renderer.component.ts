import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  collectInputs,
  createFormEngine,
  createLegacyImporter,
  importForm,
  type ContainerField,
  type FieldError,
  type FormEngine,
  type FormSchema,
  type ImportWarning,
  type MessageResolver,
  type OptionsProviderRegistry,
  type SubmitResult,
  type ValidatorRegistry,
} from '@mosaicoo/form-core';
import { FormNodeComponent, type FormMode } from './form-node.component.js';

/**
 * `<mform-renderer>` — renders a form at runtime from a `FormSchema` (or any
 * definition a registered importer understands) and manages its lifecycle:
 * values, validation, conditional visibility and submission. Wizard schemas
 * (`settings.display: 'wizard'`) render as steps with per-step validation.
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
  styleUrls: ['./form-shell.css'],
  template: `
    @if (engine(); as engine) {
      <form class="mform-root" novalidate (submit)="onSubmit($event)">
        @if (errorSummary().length > 0) {
          <div class="mform-summary" role="alert" tabindex="-1">
            <strong>{{ summaryTitle() }}</strong>
            <ul>
              @for (error of errorSummary(); track error.path + error.rule) {
                <li>{{ error.message }}</li>
              }
            </ul>
          </div>
        }
        @if (isWizard()) {
          <ol class="mform-steps">
            @for (step of steps(); track step.key; let i = $index) {
              <li
                class="mform-step"
                [class.is-active]="currentStep() === i"
                [class.is-done]="i < currentStep()"
                [attr.aria-current]="currentStep() === i ? 'step' : null"
              >
                <span class="mform-step-index">{{ i + 1 }}</span>
                <span class="mform-step-label">{{ step.label || 'Step ' + (i + 1) }}</span>
              </li>
            }
          </ol>
          @if (steps()[currentStep()]; as step) {
            <mform-node
              [node]="step"
              [engine]="engine"
              [tick]="tick()"
              [providers]="optionsProviders()"
              [mode]="mode()" [notify]="bumpTick"
              [bare]="true"
            />
          }
          <div class="mform-wizard-nav">
            @if (currentStep() > 0) {
              <button type="button" class="mform-btn mform-btn-secondary" (click)="previousStep()">
                {{ labels().previous }}
              </button>
            }
            @if (currentStep() < steps().length - 1) {
              <button type="button" class="mform-btn" [disabled]="submitting()" (click)="nextStep()">
                {{ submitting() ? '…' : labels().next }}
              </button>
            } @else if (mode() === 'edit') {
              <button type="submit" class="mform-btn" [disabled]="submitting()">
                {{ submitting() ? '…' : labels().submit }}
              </button>
            }
          </div>
        } @else {
          @for (node of engine.schema.fields; track node.key) {
            <mform-node [node]="node" [engine]="engine" [tick]="tick()" [providers]="optionsProviders()" [mode]="mode()" [notify]="bumpTick" />
          }
        }
        @if (submitError(); as error) {
          <div class="mform-summary" role="alert">{{ error }}</div>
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
  /** Host-supplied message resolver (localization of validation messages). */
  readonly messages = input<MessageResolver | null>(null);
  /** Named custom validators (sync or async — Promises get pending states). */
  readonly validators = input<ValidatorRegistry | null>(null);
  /** `edit` (default), `readonly` (no actions) or `disabled`. */
  readonly mode = input<FormMode>('edit');
  /**
   * Optional host submission: called after a VALID submit with the result;
   * rejections surface as the submission error state. Persistence transport
   * stays entirely on the host side.
   */
  readonly submitHandler = input<((result: SubmitResult) => Promise<void>) | null>(null);

  /** True while async validation or the submit handler is running. */
  readonly submitting = signal(false);
  /** Message when the host submission rejected. */
  readonly submitError = signal<string | null>(null);
  /** Fixed renderer texts (override to localize). `{{count}}` in `summary`. */
  readonly labels = input(
    {
      previous: 'Previous',
      next: 'Next',
      submit: 'Submit',
      summary: '{{count}} field(s) need attention:',
    },
    {
      transform: (value: Partial<{ previous: string; next: string; submit: string; summary: string }>) => ({
        previous: 'Previous',
        next: 'Next',
        submit: 'Submit',
        summary: '{{count}} field(s) need attention:',
        ...value,
      }),
    },
  );

  summaryTitle(): string {
    return this.labels().summary.replace(/\{\{\s*count\s*\}\}/g, String(this.errorSummary().length));
  }

  /** Fired on submit; `ok` is false when validation failed. */
  readonly submitted = output<SubmitResult>();
  /** Fired on every value change with the full data snapshot. */
  readonly valueChanged = output<Record<string, unknown>>();

  /** Bumped on every engine event; nodes read it to refresh. */
  readonly tick = signal(0);

  /** Handed to nodes so async completions re-render (zoneless-safe). */
  readonly bumpTick = (): void => this.tick.update((v) => v + 1);
  /** Active wizard step index. */
  readonly currentStep = signal(0);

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
      ? createFormEngine(schema, {
          initialData: this.initialData() ?? undefined,
          messages: this.messages() ?? undefined,
          validators: this.validators() ?? undefined,
        })
      : null;
  });

  readonly isWizard = computed(
    () => this.resolved().schema?.settings?.display === 'wizard' && this.steps().length > 0,
  );

  /** Wizard pages: the top-level containers of the schema. */
  readonly steps = computed<ContainerField[]>(() =>
    (this.resolved().schema?.fields ?? []).filter(
      (node): node is ContainerField => node.kind === 'container',
    ),
  );

  readonly errorSummary = signal<FieldError[]>([]);

  constructor() {
    effect((onCleanup) => {
      const engine = this.engine();
      this.errorSummary.set([]);
      this.tick.set(0);
      this.currentStep.set(0);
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

  // -- wizard navigation ----------------------------------------------------

  previousStep(): void {
    this.errorSummary.set([]);
    this.currentStep.update((step) => Math.max(0, step - 1));
  }

  /**
   * Advances only when the step is valid INCLUDING async rules, so a
   * server-side check can still block the transition.
   */
  async nextStep(): Promise<void> {
    const engine = this.engine();
    const step = this.steps()[this.currentStep()];
    if (!engine || !step || this.submitting()) return;
    this.submitting.set(true);
    try {
      const errors = await engine.validateContainerAsync(step.key);
      if (errors.length > 0) {
        this.errorSummary.set(errors);
        this.focusFirstError(errors);
        return;
      }
      this.errorSummary.set([]);
      this.currentStep.update((index) => Math.min(this.steps().length - 1, index + 1));
    } finally {
      this.submitting.set(false);
    }
  }

  // -- submission -----------------------------------------------------------

  async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    const engine = this.engine();
    if (!engine || this.submitting() || this.mode() !== 'edit') return;
    this.submitting.set(true);
    this.submitError.set(null);
    try {
      const result = await engine.submitAsync();
      this.errorSummary.set(result.errors);
      if (!result.ok) {
        if (this.isWizard()) {
          const stepIndex = this.stepIndexForPath(result.errors[0]?.path ?? '');
          if (stepIndex >= 0) this.currentStep.set(stepIndex);
        }
        this.focusFirstError(result.errors);
      } else if (this.submitHandler()) {
        try {
          await this.submitHandler()!(result);
        } catch (error) {
          this.submitError.set(String(error instanceof Error ? error.message : error));
        }
      }
      this.submitted.emit(result);
    } finally {
      this.submitting.set(false);
    }
  }

  /** Finds the wizard step that owns a (possibly row-indexed) data path. */
  private stepIndexForPath(path: string): number {
    const pattern = path
      .split('.')
      .map((part) => (/^\d+$/.test(part) ? '*' : part))
      .join('.');
    return this.steps().findIndex((step) =>
      collectInputs({ version: 1, fields: step.children }).some(
        (entry) => entry.path === pattern,
      ),
    );
  }

  private readonly documentRef = inject(DOCUMENT);

  private focusFirstError(errors: FieldError[]): void {
    const first = errors[0];
    if (!first) return;
    const id = `mform-${first.path.replace(/\./g, '-')}`;
    // Focus after the view updated with the error states.
    queueMicrotask(() => this.documentRef.getElementById(id)?.focus());
  }
}
