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
  template: `<button type="button" class="custom-tags" (click)="write()">{{ current() }}</button>`,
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

  it('applies masks on input and stores the raw value', async () => {
    const masked: FormSchema = {
      version: 1,
      fields: [{
        kind: 'input', key: 'cpf', type: 'text', label: 'CPF', dataType: 'string',
        format: { mask: '000.000.000-00' },
      }],
    };
    const fixture = create(masked);
    await settle(fixture);
    const control = fixture.nativeElement.querySelector('input#mform-cpf') as HTMLInputElement;
    control.value = '12345678901';
    control.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(fixture);
    expect(control.value).toBe('123.456.789-01');
    expect(fixture.componentInstance.engine()?.getValue('cpf')).toBe('12345678901');
  });

  it('renders calculated fields disabled and live-updating', async () => {
    const calc: FormSchema = {
      version: 1,
      fields: [
        { kind: 'input', key: 'qty', type: 'number', label: 'Qty', dataType: 'number' },
        {
          kind: 'input', key: 'total', type: 'number', label: 'Total', dataType: 'number',
          calculate: 'qty * 10',
        },
      ],
    };
    const fixture = create(calc);
    await settle(fixture);
    const total = fixture.nativeElement.querySelector('input#mform-total') as HTMLInputElement;
    expect(total.disabled).toBe(true);
    const qty = fixture.nativeElement.querySelector('input#mform-qty') as HTMLInputElement;
    qty.value = '4';
    qty.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(fixture);
    expect(fixture.componentInstance.engine()?.getValue('total')).toBe(40);
    expect(total.value).toBe('40');
  });

  it('readonly mode disables controls and hides actions', async () => {
    const fixture = TestBed.createComponent(FormRendererComponent);
    fixture.componentRef.setInput('schema', schema);
    fixture.componentRef.setInput('mode', 'readonly');
    fixture.detectChanges();
    await settle(fixture);
    const control = fixture.nativeElement.querySelector('input#mform-name') as HTMLInputElement;
    expect(control.disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('button[type="submit"]')).toBeNull();
  });

  it('runs async validators on submit and calls the host submitHandler when valid', async () => {
    const asyncSchema: FormSchema = {
      version: 1,
      fields: [{
        kind: 'input', key: 'code', type: 'text', label: 'Code', dataType: 'string',
        validators: [{ type: 'custom', name: 'unique' }],
      }],
    };
    const handler = vi.fn(async () => {});
    const fixture = TestBed.createComponent(FormRendererComponent);
    fixture.componentRef.setInput('schema', asyncSchema);
    fixture.componentRef.setInput('validators', {
      unique: async (value: unknown) => value !== 'taken' || 'Já em uso',
    });
    fixture.componentRef.setInput('submitHandler', handler);
    fixture.detectChanges();
    await settle(fixture);

    const engine = fixture.componentInstance.engine()!;
    engine.setValue('code', 'taken');
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    await settle(fixture);
    await settle(fixture);
    expect(fixture.nativeElement.querySelector('.mform-summary')?.textContent).toContain('Já em uso');
    expect(handler).not.toHaveBeenCalled();

    engine.setValue('code', 'livre');
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    await settle(fixture);
    await settle(fixture);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('renders a multi-value select and stores an array', async () => {
    const multi: FormSchema = {
      version: 1,
      fields: [{
        kind: 'input', key: 'canais', type: 'select', label: 'Canais', dataType: 'array',
        multiple: true,
        options: [
          { label: 'E-mail', value: 'email' },
          { label: 'Telefone', value: 'tel' },
          { label: 'WhatsApp', value: 'zap' },
        ],
      }],
    };
    const fixture = create(multi);
    await settle(fixture);
    const select = fixture.nativeElement.querySelector('select') as HTMLSelectElement;
    expect(select.multiple).toBe(true);
    // no blank placeholder option in multi mode
    expect(select.options.length).toBe(3);

    select.options[0]!.selected = true;
    select.options[2]!.selected = true;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await settle(fixture);
    expect(fixture.componentInstance.engine()?.getValue('canais')).toEqual(['email', 'zap']);
  });

  it('renders image thumbnails and removes entries', async () => {
    const gallery: FormSchema = {
      version: 1,
      fields: [{
        kind: 'input', key: 'fotos', type: 'image', label: 'Fotos', dataType: 'array',
        files: { accept: 'image/*' },
      }],
    };
    const fixture = TestBed.createComponent(FormRendererComponent);
    fixture.componentRef.setInput('schema', gallery);
    fixture.componentRef.setInput('initialData', {
      fotos: [
        { name: 'casa.jpg', url: 'https://cdn.test/casa.jpg' },
        { name: 'planta.pdf' },
      ],
    });
    fixture.detectChanges();
    await settle(fixture);

    const input = fixture.nativeElement.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.getAttribute('accept')).toBe('image/*');
    const thumbs = fixture.nativeElement.querySelectorAll('img.mform-thumb');
    expect(thumbs.length).toBe(1); // only the entry with a url previews
    expect((thumbs[0] as HTMLImageElement).getAttribute('src')).toBe('https://cdn.test/casa.jpg');
    expect(fixture.nativeElement.querySelectorAll('.mform-file').length).toBe(2);

    (fixture.nativeElement.querySelector('.mform-file-remove') as HTMLButtonElement).click();
    await settle(fixture);
    expect((fixture.componentInstance.engine()?.getValue('fotos') as unknown[]).length).toBe(1);
  });

  it('formats numbers by locale while idle and stores the raw number', async () => {
    const money: FormSchema = {
      version: 1,
      fields: [{
        kind: 'input', key: 'valor', type: 'currency', label: 'Valor', dataType: 'number',
        format: { number: { locale: 'pt-BR', style: 'currency', currency: 'BRL' } },
        defaultValue: 1234.5,
      }],
    };
    const fixture = create(money);
    await settle(fixture);
    const input = fixture.nativeElement.querySelector('input#mform-valor') as HTMLInputElement;
    expect(input.type).toBe('text'); // a number input would reject "R$"
    expect(input.value).toContain('1.234,50');

    input.dispatchEvent(new Event('focus'));
    await settle(fixture);
    expect(input.value).toBe('1234.5'); // raw while editing

    input.value = '9.876,54';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(fixture);
    expect(fixture.componentInstance.engine()?.getValue('valor')).toBe(9876.54);

    input.dispatchEvent(new Event('blur'));
    await settle(fixture);
    expect(input.value).toContain('9.876,54');
  });

  it('renders an accordion with one open section at a time toggling', async () => {
    const acc: FormSchema = {
      version: 1,
      fields: [{
        kind: 'container', key: 'acc', type: 'accordion', dataScope: 'inherit',
        children: [
          {
            kind: 'container', key: 's1', type: 'panel', dataScope: 'inherit', label: 'Um',
            children: [{ kind: 'input', key: 'a', type: 'text', label: 'A', dataType: 'string' }],
          },
          {
            kind: 'container', key: 's2', type: 'panel', dataScope: 'inherit', label: 'Dois',
            children: [{ kind: 'input', key: 'b', type: 'text', label: 'B', dataType: 'string' }],
          },
        ],
      }],
    };
    const fixture = create(acc);
    await settle(fixture);
    const toggles = fixture.nativeElement.querySelectorAll('.mform-acc-toggle');
    expect(toggles.length).toBe(2);
    expect(toggles[0].getAttribute('aria-expanded')).toBe('true');
    expect(fixture.nativeElement.querySelector('input#mform-a')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('input#mform-b')).toBeNull();

    (toggles[1] as HTMLButtonElement).click();
    await settle(fixture);
    expect(fixture.nativeElement.querySelector('input#mform-b')).toBeTruthy();
  });

  it('holds the wizard on the step while an async rule rejects', async () => {
    const wizard: FormSchema = {
      version: 1,
      settings: { display: 'wizard' },
      fields: [
        {
          kind: 'container', key: 'p1', type: 'panel', dataScope: 'inherit', label: 'Um',
          children: [{
            kind: 'input', key: 'codigo', type: 'text', label: 'Código', dataType: 'string',
            validators: [{ type: 'custom', name: 'unico' }],
          }],
        },
        {
          kind: 'container', key: 'p2', type: 'panel', dataScope: 'inherit', label: 'Dois',
          children: [{ kind: 'input', key: 'b', type: 'text', label: 'B', dataType: 'string' }],
        },
      ],
    };
    const fixture = TestBed.createComponent(FormRendererComponent);
    fixture.componentRef.setInput('schema', wizard);
    fixture.componentRef.setInput('validators', {
      unico: async (value: unknown) => value !== 'ocupado' || 'Código em uso',
    });
    fixture.detectChanges();
    await settle(fixture);

    const engine = fixture.componentInstance.engine()!;
    engine.setValue('codigo', 'ocupado');
    await fixture.componentInstance.nextStep();
    await settle(fixture);
    expect(fixture.componentInstance.currentStep()).toBe(0);
    expect(fixture.nativeElement.querySelector('.mform-summary')?.textContent).toContain('Código em uso');

    engine.setValue('codigo', 'livre');
    await fixture.componentInstance.nextStep();
    await settle(fixture);
    expect(fixture.componentInstance.currentStep()).toBe(1);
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
