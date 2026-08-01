import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  input,
  output,
} from '@angular/core';
import type {
  Condition,
  ContainerField,
  FieldNode,
  FieldOption,
  FormSchema,
  InputField,
  StaticField,
  ValidatorSpec,
} from '@mosaicoo/form-core';
import { collectInputs } from '@mosaicoo/form-core';

/** Patch emitted towards the shell (applied via core `updateNode`). */
export interface InspectorPatch {
  patch: Partial<FieldNode>;
}

/**
 * Property panel of the selected node. Emits immutable patches — the shell
 * owns the document, history and validation.
 */
@Component({
  selector: 'mform-inspector',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    @let n = node();
    <div class="dz-inspector">
      <h3>{{ n.type }} <code>{{ n.key }}</code></h3>

      <label class="dz-prop">
        <span>Key</span>
        <input type="text" [value]="n.key" (change)="patchText('key', $event)" />
      </label>
      <label class="dz-prop">
        <span>Label</span>
        <input type="text" [value]="n.label ?? ''" (change)="patchText('label', $event)" />
      </label>
      <label class="dz-prop">
        <span>Description</span>
        <input type="text" [value]="n.description ?? ''" (change)="patchText('description', $event)" />
      </label>

      @if (n.kind === 'input') {
        <label class="dz-prop">
          <span>Placeholder</span>
          <input type="text" [value]="field().placeholder ?? ''" (change)="patchText('placeholder', $event)" />
        </label>
        <label class="dz-prop">
          <span>Default value</span>
          <input type="text" [value]="defaultValueText()" (change)="patchDefault($event)" />
        </label>
        <label class="dz-check">
          <input type="checkbox" [checked]="isRequired()" (change)="toggleRequired($event)" />
          <span>Required</span>
        </label>

        <details class="dz-section" open>
          <summary>Validation</summary>
          <label class="dz-prop"><span>Min length</span>
            <input type="number" [value]="validatorValue('minLength')" (change)="patchValidator('minLength', $event)" /></label>
          <label class="dz-prop"><span>Max length</span>
            <input type="number" [value]="validatorValue('maxLength')" (change)="patchValidator('maxLength', $event)" /></label>
          <label class="dz-prop"><span>Min</span>
            <input type="number" [value]="validatorValue('min')" (change)="patchValidator('min', $event)" /></label>
          <label class="dz-prop"><span>Max</span>
            <input type="number" [value]="validatorValue('max')" (change)="patchValidator('max', $event)" /></label>
          <label class="dz-prop"><span>Pattern (regex)</span>
            <input type="text" [value]="patternValue()" (change)="patchPattern($event)" /></label>
        </details>

        @if (hasOptions()) {
          <details class="dz-section" open>
            <summary>Options</summary>
            @for (option of field().options ?? []; track $index; let i = $index) {
              <div class="dz-option-row">
                <input type="text" placeholder="Label" [value]="option.label"
                  (change)="patchOption(i, 'label', $event)" />
                <input type="text" placeholder="Value" [value]="option.value"
                  (change)="patchOption(i, 'value', $event)" />
                <button type="button" (click)="removeOption(i)" aria-label="Remove option">✕</button>
              </div>
            }
            <button type="button" class="dz-add" (click)="addOption()">+ Option</button>
          </details>
        }
      }

      @if (n.kind === 'static' && n.type === 'content') {
        <label class="dz-prop">
          <span>Content (HTML)</span>
          <textarea rows="5" [value]="static_().content ?? ''" (change)="patchText('content', $event)"></textarea>
        </label>
      }

      @if (n.kind === 'container' && n.type === 'columns') {
        <label class="dz-prop">
          <span>Column widths (of 12, comma-separated)</span>
          <input type="text" [value]="columnWidths()" (change)="patchColumnWidths($event)" />
        </label>
      }

      <details class="dz-section">
        <summary>Visibility</summary>
        <label class="dz-check">
          <input type="checkbox" [checked]="n.hidden === true" (change)="patchFlag('hidden', $event)" />
          <span>Hidden</span>
        </label>
        <label class="dz-check">
          <input type="checkbox" [checked]="n.disabled === true" (change)="patchFlag('disabled', $event)" />
          <span>Disabled</span>
        </label>
        <label class="dz-prop">
          <span>Show when field…</span>
          <select [value]="simpleCondition()?.field ?? ''" (change)="patchConditionField($event)">
            <option value="">(always visible)</option>
            @for (path of otherInputPaths(); track path) {
              <option [value]="path" [selected]="simpleCondition()?.field === path">{{ path }}</option>
            }
          </select>
        </label>
        @if (simpleCondition()) {
          <label class="dz-prop">
            <span>…equals value</span>
            <input type="text" [value]="conditionValueText()" (change)="patchConditionValue($event)" />
          </label>
        }
        <label class="dz-prop">
          <span>Show when expression (advanced)</span>
          <input
            type="text"
            placeholder="ex.: total > 1000 && status == 'ok'"
            [value]="conditionExpression()"
            (change)="patchConditionExpression($event)"
          />
        </label>
      </details>

      @if (n.kind === 'input') {
        <details class="dz-section">
          <summary>Advanced</summary>
          <label class="dz-prop">
            <span>Calculated value (expression)</span>
            <input
              type="text"
              placeholder="ex.: qty * price"
              [value]="field().calculate ?? ''"
              (change)="patchCalculate($event)"
            />
          </label>
          <label class="dz-prop">
            <span>Input mask (0=digit A=letter S=any)</span>
            <input
              type="text"
              placeholder="ex.: 000.000.000-00"
              [value]="field().format?.mask ?? ''"
              (change)="patchMask($event)"
            />
          </label>
        </details>
      }
    </div>
  `,
})
export class InspectorComponent {
  readonly node = input.required<FieldNode>();
  readonly schema = input.required<FormSchema>();
  readonly nodePatch = output<InspectorPatch>();

  field(): InputField {
    return this.node() as InputField;
  }

  static_(): StaticField {
    return this.node() as StaticField;
  }

  hasOptions(): boolean {
    return ['select', 'radio', 'checkbox-group'].includes(this.node().type);
  }

  readonly otherInputPaths = computed(() =>
    collectInputs(this.schema())
      .map((entry) => entry.path)
      .filter((path) => !path.includes('*')),
  );

  private emitPatch(patch: Partial<FieldNode>): void {
    this.nodePatch.emit({ patch });
  }

  private inputValue(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value;
  }

  patchText(member: 'key' | 'label' | 'description' | 'placeholder' | 'content', event: Event): void {
    const value = this.inputValue(event).trim();
    if (member === 'key' && value === '') return; // key can never be emptied
    this.emitPatch({ [member]: value === '' ? undefined : value } as Partial<FieldNode>);
  }

  patchFlag(member: 'hidden' | 'disabled', event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.emitPatch({ [member]: checked ? true : undefined } as Partial<FieldNode>);
  }

  defaultValueText(): string {
    const value = this.field().defaultValue;
    return value === undefined || value === null ? '' : String(value);
  }

  patchDefault(event: Event): void {
    const raw = this.inputValue(event);
    if (raw === '') {
      this.emitPatch({ defaultValue: undefined } as Partial<FieldNode>);
      return;
    }
    const field = this.field();
    let value: unknown = raw;
    if (field.dataType === 'number') value = Number(raw);
    if (field.dataType === 'boolean') value = raw === 'true';
    this.emitPatch({ defaultValue: value } as Partial<FieldNode>);
  }

  // -- validators -----------------------------------------------------------

  private validators(): ValidatorSpec[] {
    return this.field().validators ?? [];
  }

  isRequired(): boolean {
    return this.validators().some((v) => v.type === 'required');
  }

  toggleRequired(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    const rest = this.validators().filter((v) => v.type !== 'required');
    this.emitValidators(checked ? [{ type: 'required' }, ...rest] : rest);
  }

  validatorValue(type: 'minLength' | 'maxLength' | 'min' | 'max'): string {
    const spec = this.validators().find((v) => v.type === type);
    return spec && 'value' in spec ? String(spec.value) : '';
  }

  patchValidator(type: 'minLength' | 'maxLength' | 'min' | 'max', event: Event): void {
    const raw = this.inputValue(event);
    const rest = this.validators().filter((v) => v.type !== type);
    this.emitValidators(raw === '' ? rest : [...rest, { type, value: Number(raw) }]);
  }

  patternValue(): string {
    const spec = this.validators().find((v) => v.type === 'pattern');
    return spec && 'value' in spec ? String(spec.value) : '';
  }

  patchPattern(event: Event): void {
    const raw = this.inputValue(event);
    const rest = this.validators().filter((v) => v.type !== 'pattern');
    this.emitValidators(raw === '' ? rest : [...rest, { type: 'pattern', value: raw }]);
  }

  private emitValidators(validators: ValidatorSpec[]): void {
    this.emitPatch({ validators: validators.length ? validators : undefined } as Partial<FieldNode>);
  }

  // -- options --------------------------------------------------------------

  patchOption(index: number, member: 'label' | 'value', event: Event): void {
    const options = [...(this.field().options ?? [])];
    options[index] = { ...options[index]!, [member]: this.inputValue(event) };
    this.emitPatch({ options } as Partial<FieldNode>);
  }

  addOption(): void {
    const options = [...(this.field().options ?? [])];
    options.push({ label: `Option ${options.length + 1}`, value: `option${options.length + 1}` });
    this.emitPatch({ options } as Partial<FieldNode>);
  }

  removeOption(index: number): void {
    const options = (this.field().options ?? []).filter((_, i) => i !== index);
    this.emitPatch({ options: options.length ? options : undefined } as Partial<FieldNode>);
  }

  // -- columns --------------------------------------------------------------

  columnWidths(): string {
    return ((this.node() as ContainerField).columns ?? []).map((c) => c.width).join(', ');
  }

  patchColumnWidths(event: Event): void {
    const container = this.node() as ContainerField;
    const widths = this.inputValue(event)
      .split(',')
      .map((part) => Number(part.trim()))
      .filter((width) => Number.isFinite(width) && width > 0);
    if (widths.length === 0) return;
    const existing = container.columns ?? [];
    const columns = widths.map((width, i) => ({
      width,
      children: existing[i]?.children ?? [],
    }));
    // children in dropped columns are re-attached to the last remaining one
    for (let i = widths.length; i < existing.length; i++) {
      columns[columns.length - 1]!.children.push(...existing[i]!.children);
    }
    this.emitPatch({ columns } as Partial<FieldNode>);
  }

  // -- conditional ----------------------------------------------------------

  simpleCondition(): Extract<Condition, { field: string }> | null {
    const condition = this.node().conditional;
    return condition && 'field' in condition ? condition : null;
  }

  conditionExpression(): string {
    const condition = this.node().conditional;
    return condition && 'expression' in condition ? condition.expression : '';
  }

  conditionValueText(): string {
    const value = this.simpleCondition()?.value;
    return value === undefined || value === null ? '' : String(value);
  }

  patchConditionField(event: Event): void {
    const field = this.inputValue(event);
    if (field === '') {
      this.emitPatch({ conditional: undefined });
      return;
    }
    const current = this.simpleCondition();
    const conditional: Condition = {
      show: current?.show ?? true,
      op: current?.op ?? 'eq',
      field,
      value: current?.value ?? '',
    };
    this.emitPatch({ conditional });
  }

  patchConditionValue(event: Event): void {
    const current = this.simpleCondition();
    if (!current) return;
    const raw = this.inputValue(event);
    const value: unknown = raw === 'true' ? true : raw === 'false' ? false : raw;
    this.emitPatch({ conditional: { ...current, value } });
  }

  patchConditionExpression(event: Event): void {
    const expression = this.inputValue(event).trim();
    if (expression === '') {
      // clearing the expression keeps a simple condition, if one existed
      this.emitPatch({ conditional: this.simpleCondition() ?? undefined });
      return;
    }
    this.emitPatch({ conditional: { show: true, expression } });
  }

  // -- advanced (calculate / mask) ------------------------------------------

  patchCalculate(event: Event): void {
    const expression = this.inputValue(event).trim();
    this.emitPatch({ calculate: expression === '' ? undefined : expression } as Partial<FieldNode>);
  }

  patchMask(event: Event): void {
    const mask = this.inputValue(event).trim();
    this.emitPatch({ format: mask === '' ? undefined : { mask } } as Partial<FieldNode>);
  }
}

/** Re-export so the shell can type option edits without a deep import. */
export type { FieldOption };
