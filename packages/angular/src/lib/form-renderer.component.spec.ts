import { Component, input, provideZonelessChangeDetection } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { FormEngine, FormSchema, InputField } from '@mosaicoo/form-core';
import { FormRendererComponent } from './form-renderer.component.js';
import { provideMosaicooForm } from './providers.js';

const schema: FormSchema = {
  version: 1,
  fields: [
    {
      kind: 'input',
      key: 'name',
      type: 'text',
      label: 'Nome',
      dataType: 'string',
      validators: [{ type: 'required' }],
    },
    {
      kind: 'input',
      key: 'color',
      type: 'select',
      label: 'Cor',
      dataType: 'string',
      optionsSource: { type: 'remote', url: 'https://example.test/colors' },
    },
    { kind: 'static', key: 'send', type: 'button', label: 'Enviar', props: { action: 'submit' } },
  ],
};

/** Custom field implementing the MformFieldComponent input contract. */
@Component({
  selector: 'test-tags-field',
  template: `<div class="custom-tags" (click)="write()">{{ current() }}</div>`,
})
class TagsFieldComponent {
  readonly field = input.required<InputField>();
  readonly engine = input.required<FormEngine>();
  readonly path = input.required<string>();
  readonly tick = input<number>(0);

  current(): string {
    this.tick();
    const value = this.engine().getValue(this.path());
    return Array.isArray(value) ? value.join('|') : 'empty';
  }

  write(): void {
    this.engine().setValue(this.path(), ['a', 'b']);
  }
}

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve, 0));
  fixture.detectChanges();
}

describe('FormRendererComponent', () => {
  const remoteFetcher = vi.fn(async (url: string) => {
    expect(url).toBe('https://example.test/colors');
    return [{ label: 'Verde', value: 'green' }];
  });

  beforeEach(() => {
    remoteFetcher.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideMosaicooForm({
          components: { tags: TagsFieldComponent },
          remoteFetcher,
        }),
      ],
    });
  });

  function create(input: FormSchema): ComponentFixture<FormRendererComponent> {
    const fixture = TestBed.createComponent(FormRendererComponent);
    fixture.componentRef.setInput('schema', input);
    fixture.detectChanges();
    return fixture;
  }

  it('renders fields with linked labels from a native schema', async () => {
    const fixture = create(schema);
    await settle(fixture);
    const element: HTMLElement = fixture.nativeElement;
    const label = element.querySelector('label[for="mform-name"]');
    expect(label?.textContent).toContain('Nome');
    expect(element.querySelector('input#mform-name')).toBeTruthy();
    expect(element.querySelector('button[type="submit"]')?.textContent).toContain('Enviar');
  });

  it('resolves remote options through the host fetcher, not global fetch', async () => {
    const fixture = create(schema);
    await settle(fixture);
    expect(remoteFetcher).toHaveBeenCalledTimes(1);
    const options = [...fixture.nativeElement.querySelectorAll('select option')]
      .map((o: HTMLOptionElement) => o.textContent?.trim());
    expect(options).toContain('Verde');
  });

  it('shows an error summary and per-field alert on invalid submit', async () => {
    const fixture = create(schema);
    await settle(fixture);
    (fixture.nativeElement.querySelector('form') as HTMLFormElement).dispatchEvent(
      new Event('submit', { cancelable: true }),
    );
    await settle(fixture);
    const summary = fixture.nativeElement.querySelector('.mform-summary[role="alert"]');
    expect(summary?.textContent).toContain('Nome is required');
    const fieldError = fixture.nativeElement.querySelector('#mform-name-err');
    expect(fieldError?.textContent).toContain('Nome is required');
    const control = fixture.nativeElement.querySelector('input#mform-name');
    expect(control?.getAttribute('aria-invalid')).toBe('true');
  });

  it('renders a registered custom component and lets it drive the engine', async () => {
    const custom: FormSchema = {
      version: 1,
      fields: [{ kind: 'input', key: 'labels', type: 'tags', dataType: 'array' }],
    };
    const fixture = create(custom);
    await settle(fixture);
    const chip = fixture.nativeElement.querySelector('.custom-tags') as HTMLElement;
    expect(chip.textContent).toBe('empty');
    chip.click();
    await settle(fixture);
    expect(chip.textContent).toBe('a|b');
    expect(fixture.componentInstance.engine()?.getValue('labels')).toEqual(['a', 'b']);
  });

  it('blocks wizard advance until the current step validates', async () => {
    const wizard: FormSchema = {
      version: 1,
      settings: { display: 'wizard' },
      fields: [
        {
          kind: 'container', key: 'step1', type: 'panel', dataScope: 'inherit', label: 'Um',
          children: [{
            kind: 'input', key: 'a', type: 'text', label: 'A', dataType: 'string',
            validators: [{ type: 'required' }],
          }],
        },
        {
          kind: 'container', key: 'step2', type: 'panel', dataScope: 'inherit', label: 'Dois',
          children: [{ kind: 'input', key: 'b', type: 'text', label: 'B', dataType: 'string' }],
        },
      ],
    };
    const fixture = create(wizard);
    await settle(fixture);
    const next = [...fixture.nativeElement.querySelectorAll('button')]
      .find((b: HTMLButtonElement) => b.textContent?.includes('Next')) as HTMLButtonElement;

    next.click();
    await settle(fixture);
    expect(fixture.componentInstance.currentStep()).toBe(0);
    expect(fixture.nativeElement.querySelector('.mform-summary')).toBeTruthy();

    fixture.componentInstance.engine()!.setValue('a', 'ok');
    next.click();
    await settle(fixture);
    expect(fixture.componentInstance.currentStep()).toBe(1);
  });
});
