import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import type { FormSchema } from '@mosaicoo/form-core';
import { FormRendererComponent } from './lib/form-renderer.component.js';
import { provideMaterialForms, MATERIAL_FIELD_COMPONENTS } from '../material/src/public-api.js';

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve, 0));
  fixture.detectChanges();
}

const schema: FormSchema = {
  version: 1,
  fields: [
    {
      kind: 'input', key: 'nome', type: 'text', label: 'Nome', dataType: 'string',
      validators: [{ type: 'required' }],
      description: 'Como consta no documento',
    },
    {
      kind: 'input', key: 'cpf', type: 'text', label: 'CPF', dataType: 'string',
      format: { mask: '000.000.000-00' },
    },
    {
      kind: 'input', key: 'total', type: 'currency', label: 'Total', dataType: 'number',
      calculate: '10 * 3',
    },
    {
      kind: 'input', key: 'tipo', type: 'select', label: 'Tipo', dataType: 'string',
      options: [{ label: 'Casa', value: 'casa' }, { label: 'Apto', value: 'apto' }],
    },
    { kind: 'input', key: 'ativo', type: 'checkbox', label: 'Ativo', dataType: 'boolean' },
    // no Material component registered for `tags` — must keep the built-in
    { kind: 'input', key: 'tags', type: 'tags', label: 'Tags', dataType: 'array' },
  ],
};

describe('Material adapter', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideMaterialForms()],
    });
  });

  async function create(input: FormSchema = schema) {
    const fixture = TestBed.createComponent(FormRendererComponent);
    fixture.componentRef.setInput('schema', input);
    fixture.detectChanges();
    await settle(fixture);
    return fixture;
  }

  it('maps the documented field types', () => {
    expect(Object.keys(MATERIAL_FIELD_COMPONENTS)).toEqual(
      expect.arrayContaining(['text', 'textarea', 'number', 'currency', 'select', 'checkbox', 'radio']),
    );
    expect(MATERIAL_FIELD_COMPONENTS['tags']).toBeUndefined();
  });

  it('renders Material controls and leaves unmapped types to the built-ins', async () => {
    const fixture = await create();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelectorAll('mat-form-field').length).toBeGreaterThanOrEqual(4);
    expect(element.querySelector('mat-select')).toBeTruthy();
    expect(element.querySelector('mat-checkbox')).toBeTruthy();
    // `tags` has no Material mapping: the accessible built-in renders instead
    expect(element.querySelector('.mform-tags')).toBeTruthy();
  });

  it('surfaces engine errors through mat-error after validation', async () => {
    const fixture = await create();
    (fixture.nativeElement.querySelector('form') as HTMLFormElement).dispatchEvent(
      new Event('submit', { cancelable: true }),
    );
    await settle(fixture);
    await settle(fixture);
    const error = fixture.nativeElement.querySelector('mat-error');
    expect(error?.textContent).toContain('Nome is required');
  });

  it('keeps masks and calculated values working inside Material fields', async () => {
    const fixture = await create();
    const engine = fixture.componentInstance.engine()!;
    // calculated field resolved through the engine, not the component
    expect(engine.getValue('total')).toBe(30);

    const inputs = [...fixture.nativeElement.querySelectorAll('input')] as HTMLInputElement[];
    const cpf = inputs.find((i) => i.closest('mat-form-field')?.textContent?.includes('CPF'))!;
    cpf.value = '12345678901';
    cpf.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(fixture);
    expect(engine.getValue('cpf')).toBe('12345678901'); // raw stored
  });

  it('disables every control in readonly mode', async () => {
    const fixture = TestBed.createComponent(FormRendererComponent);
    fixture.componentRef.setInput('schema', schema);
    fixture.componentRef.setInput('mode', 'readonly');
    fixture.detectChanges();
    await settle(fixture);
    const inputs = [...fixture.nativeElement.querySelectorAll('mat-form-field input')] as HTMLInputElement[];
    expect(inputs.length).toBeGreaterThan(0);
    expect(inputs.every((input) => input.disabled)).toBe(true);
  });
});
