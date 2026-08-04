import { ChangeDetectionStrategy, Component, Directive, computed, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ErrorStateMatcher, MatOption } from '@angular/material/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatRadioModule } from '@angular/material/radio';
import { maskValue } from '@mosaicoo/form-core';
import type { FieldOption, FormEngine, InputField } from '@mosaicoo/form-core';

/**
 * Material Design 3 field components.
 *
 * Every component implements the renderer's `MformFieldComponent` contract
 * (signal inputs `field`/`engine`/`path`/`tick`/`mode`) and talks to the form
 * exclusively through the engine — validation, conditionals, calculations and
 * events keep working unchanged. The HOST's Material theme (M3 tokens) styles
 * everything; this entry adds no theming of its own.
 */

@Directive()
abstract class MaterialFieldBase {
  readonly field = input.required<InputField>();
  readonly engine = input.required<FormEngine>();
  readonly path = input.required<string>();
  readonly tick = input<number>(0);
  readonly mode = input<'edit' | 'readonly' | 'disabled'>('edit');

  /** Error state driven by the ENGINE, not by template validators. */
  readonly errorMatcher: ErrorStateMatcher = {
    isErrorState: () => this.errors().length > 0,
  };

  value(): unknown {
    this.tick();
    return this.engine().getValue(this.path());
  }

  errors() {
    this.tick();
    return this.engine().getFieldErrors(this.path());
  }

  firstError(): string | null {
    return this.errors()[0]?.message ?? null;
  }

  required(): boolean {
    return this.field().validators?.some((v) => v.type === 'required') ?? false;
  }

  disabled(): boolean {
    return (
      this.mode() !== 'edit' ||
      this.field().disabled === true ||
      this.field().calculate !== undefined
    );
  }

  label(): string {
    return this.field().label ?? this.field().key;
  }

  setValue(value: unknown): void {
    this.engine().setValue(this.path(), value);
  }

  touch(): void {
    this.engine().markTouched(this.path());
    void this.engine().validateFieldAsync(this.path());
  }
}

@Component({
  selector: 'mform-mat-text',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatFormFieldModule, MatInputModule],
  // display/width via host binding + inline style, NOT a component
  // stylesheet: a 4th inline stylesheet in this entry trips a worker-pool
  // finalization bug in the unit-test builder (the vitest process never
  // exits after a green run — reproduced deterministically at 4, fine at 3).
  host: { style: 'display: block' },
  template: `
    <mat-form-field appearance="outline" class="mform-mat-field" style="display: block; width: 100%">
      <mat-label>{{ label() }}</mat-label>
      @if (isTextarea()) {
        <textarea
          matInput
          [rows]="3"
          [ngModel]="stringValue()"
          [errorStateMatcher]="errorMatcher"
          [placeholder]="field().placeholder ?? ''"
          [required]="required()"
          [disabled]="disabled()"
          (ngModelChange)="write($event)"
          (blur)="touch()"
        ></textarea>
      } @else {
        <input
          matInput
          [type]="inputType()"
          [ngModel]="stringValue()"
          [errorStateMatcher]="errorMatcher"
          [placeholder]="field().placeholder ?? ''"
          [required]="required()"
          [disabled]="disabled()"
          (ngModelChange)="write($event)"
          (blur)="touch()"
        />
      }
      @if (prefixText(); as p) {
        <span matTextPrefix>{{ p }}&nbsp;</span>
      }
      @if (suffixText(); as s) {
        <span matTextSuffix>{{ s }}</span>
      }
      @if (field().description; as hint) {
        <mat-hint>{{ hint }}</mat-hint>
      }
      @if (firstError(); as error) {
        <mat-error>{{ error }}</mat-error>
      }
    </mat-form-field>
  `,
})
export class MatTextFieldComponent extends MaterialFieldBase {
  isTextarea(): boolean {
    return this.field().type === 'textarea';
  }

  stringValue(): string {
    const value = this.value();
    if (value === undefined || value === null) return '';
    const mask = this.field().format?.mask;
    if (mask && typeof value === 'string') return maskValue(value, mask).masked;
    return String(value);
  }

  inputType(): string {
    switch (this.field().type) {
      case 'number':
      case 'currency':
        return 'number';
      case 'email': return 'email';
      case 'password': return 'password';
      case 'phone': return 'tel';
      case 'url': return 'url';
      case 'time': return 'time';
      case 'datetime': return 'datetime-local';
      case 'day': return 'date';
      default: return 'text';
    }
  }

  prefixText(): string | null {
    const value = this.field().props?.['prefix'];
    return typeof value === 'string' && value ? value : null;
  }

  suffixText(): string | null {
    const value = this.field().props?.['suffix'];
    return typeof value === 'string' && value ? value : null;
  }

  write(raw: string): void {
    const mask = this.field().format?.mask;
    if (mask) {
      const { masked, raw: stripped } = maskValue(raw, mask);
      this.setValue(this.field().format?.keepMask ? masked : stripped);
      return;
    }
    if (this.field().dataType === 'number') {
      const parsed = raw === '' ? undefined : Number(raw);
      this.setValue(parsed !== undefined && Number.isFinite(parsed) ? parsed : undefined);
      return;
    }
    this.setValue(raw);
  }
}

@Component({
  selector: 'mform-mat-select',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatFormFieldModule, MatSelectModule, MatOption],
  // See MatTextFieldComponent: no component stylesheet on purpose.
  host: { style: 'display: block' },
  template: `
    <mat-form-field appearance="outline" class="mform-mat-field" style="display: block; width: 100%">
      <mat-label>{{ label() }}</mat-label>
      <mat-select
        [ngModel]="value()"
        [errorStateMatcher]="errorMatcher"
        [multiple]="field().multiple === true"
        [required]="required()"
        [disabled]="disabled()"
        (ngModelChange)="setValue($event)"
        (closed)="touch()"
      >
        @for (option of options(); track option.value) {
          <mat-option [value]="option.value">{{ option.label }}</mat-option>
        }
      </mat-select>
      @if (field().description; as hint) {
        <mat-hint>{{ hint }}</mat-hint>
      }
      @if (firstError(); as error) {
        <mat-error>{{ error }}</mat-error>
      }
    </mat-form-field>
  `,
})
export class MatSelectFieldComponent extends MaterialFieldBase {
  readonly options = computed<FieldOption[]>(() => this.field().options ?? []);
}

@Component({
  selector: 'mform-mat-checkbox',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatCheckboxModule],
  host: { style: 'display: block' },
  template: `
    <div class="mform-mat-checkbox">
      <mat-checkbox
        [ngModel]="value() === true"
        [required]="required()"
        [disabled]="disabled()"
        (ngModelChange)="setValue($event)"
        (blur)="touch()"
      >
        {{ label() }}
      </mat-checkbox>
      @if (firstError(); as error) {
        <div class="mform-mat-error">{{ error }}</div>
      }
    </div>
  `,
  styles: `
    .mform-mat-error { color: var(--mat-sys-error, #ba1a1a); font-size: 12px; padding-left: 12px; }
  `,
})
export class MatCheckboxFieldComponent extends MaterialFieldBase {}

@Component({
  selector: 'mform-mat-radio',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatRadioModule],
  host: { style: 'display: block' },
  template: `
    <div class="mform-mat-radio">
      <span class="mform-mat-radio-label">{{ label() }}</span>
      <mat-radio-group
        [ngModel]="value()"
        [disabled]="disabled()"
        (ngModelChange)="setValue($event)"
      >
        @for (option of options(); track option.value) {
          <mat-radio-button [value]="option.value">{{ option.label }}</mat-radio-button>
        }
      </mat-radio-group>
      @if (firstError(); as error) {
        <div class="mform-mat-error">{{ error }}</div>
      }
    </div>
  `,
  styles: `
    .mform-mat-radio { display: flex; flex-direction: column; gap: 4px; }
    .mform-mat-radio-label { font-size: 13px; font-weight: 500; }
    .mform-mat-radio mat-radio-group { display: flex; flex-direction: column; }
    .mform-mat-error { color: var(--mat-sys-error, #ba1a1a); font-size: 12px; }
  `,
})
export class MatRadioFieldComponent extends MaterialFieldBase {
  readonly options = computed<FieldOption[]>(() => this.field().options ?? []);
}
