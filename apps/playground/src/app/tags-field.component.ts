import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { FormEngine, InputField } from '@mosaicoo/form-core';

/**
 * Custom host field (MformFieldComponent contract). The library has no
 * built-in renderer for the `tags` type; the application provides this one
 * through `provideMosaicooForm`.
 */
@Component({
  selector: 'app-tags-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .tags { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .chip {
      background: var(--mform-primary, #6d4bd0);
      color: var(--mform-primary-contrast, #fff);
      border-radius: 999px;
      padding: 3px 10px;
      font-size: 12px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .chip button {
      border: none; background: none; color: inherit; cursor: pointer;
      font-size: 12px; padding: 0; line-height: 1;
    }
    input {
      font: inherit; padding: 6px 10px; border: 1px solid var(--mform-border, #d9d5e6);
      border-radius: 8px; flex: 1; min-width: 140px;
    }
  `,
  template: `
    <div class="mform-field">
      <label class="mform-label" [attr.for]="id()">{{ field().label || field().key }}</label>
      <div class="tags">
        @for (tag of tags(); track tag; let i = $index) {
          <span class="chip">
            {{ tag }}
            <button type="button" (click)="remove(i)" [attr.aria-label]="'Remove ' + tag">✕</button>
          </span>
        }
        <input
          [id]="id()"
          type="text"
          placeholder="Type and press Enter…"
          (keydown.enter)="add($event)"
          (blur)="touch()"
        />
      </div>
    </div>
  `,
})
export class TagsFieldComponent {
  readonly field = input.required<InputField>();
  readonly engine = input.required<FormEngine>();
  readonly path = input.required<string>();
  readonly tick = input<number>(0);

  id(): string {
    return `mform-${this.path().replace(/\./g, '-')}`;
  }

  tags(): string[] {
    this.tick();
    const value = this.engine().getValue(this.path());
    return Array.isArray(value) ? (value as string[]) : [];
  }

  add(event: Event): void {
    event.preventDefault();
    const input = event.target as HTMLInputElement;
    const value = input.value.trim();
    if (!value) return;
    this.engine().setValue(this.path(), [...this.tags(), value]);
    input.value = '';
  }

  remove(index: number): void {
    const next = [...this.tags()];
    next.splice(index, 1);
    this.engine().setValue(this.path(), next);
  }

  touch(): void {
    this.engine().markTouched(this.path());
  }
}
