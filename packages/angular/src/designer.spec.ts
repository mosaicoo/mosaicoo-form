import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContainerField, FormSchema, InputField } from '@mosaicoo/form-core';
import { FormDesignerComponent } from '../designer/src/designer.component.js';
import { DEFAULT_CATALOG } from '../designer/src/field-catalog.js';

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve, 0));
  fixture.detectChanges();
}

function entry(type: string) {
  const found = DEFAULT_CATALOG.flatMap((g) => g.entries).find((e) => e.type === type);
  if (!found) throw new Error(`catalog entry ${type} missing`);
  return found;
}

describe('FormDesignerComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
  });

  async function create(schema?: FormSchema): Promise<ComponentFixture<FormDesignerComponent>> {
    const fixture = TestBed.createComponent(FormDesignerComponent);
    if (schema) fixture.componentRef.setInput('schema', schema);
    fixture.detectChanges();
    await settle(fixture);
    return fixture;
  }

  it('adds palette fields, selects them and emits schemaChanged', async () => {
    const fixture = await create();
    const designer = fixture.componentInstance;
    const emitted = vi.fn();
    designer.schemaChanged.subscribe(emitted);

    designer.add(entry('text'));
    designer.add(entry('select'));
    await settle(fixture);

    expect(designer.draft().fields.map((f) => f.type)).toEqual(['text', 'select']);
    expect((designer.draft().fields[1] as InputField).options).toHaveLength(2);
    expect(emitted).toHaveBeenCalledTimes(2);
    // selection followed the inserts; canvas shows both frames
    expect(fixture.nativeElement.querySelectorAll('.dz-node').length).toBe(2);
  });

  it('nests new fields inside a selected container', async () => {
    const fixture = await create();
    const designer = fixture.componentInstance;
    designer.add(entry('panel'));
    designer.select([0]);
    designer.add(entry('text'));
    await settle(fixture);

    const panel = designer.draft().fields[0] as ContainerField;
    expect(panel.children).toHaveLength(1);
    expect(panel.children[0]!.type).toBe('text');
  });

  it('supports undo/redo with immutable history', async () => {
    const fixture = await create();
    const designer = fixture.componentInstance;
    designer.add(entry('text'));
    designer.add(entry('number'));
    expect(designer.draft().fields).toHaveLength(2);

    designer.undo();
    expect(designer.draft().fields).toHaveLength(1);
    designer.undo();
    expect(designer.draft().fields).toHaveLength(0);
    designer.redo();
    expect(designer.draft().fields).toHaveLength(1);
    expect(designer.draft().fields[0]!.type).toBe('text');
  });

  it('applies inspector patches and surfaces schema diagnostics', async () => {
    const fixture = await create();
    const designer = fixture.componentInstance;
    designer.add(entry('text'));
    designer.select([0]);
    designer.applyPatch({ patch: { label: 'Nome', validators: [{ type: 'required' }] } });
    await settle(fixture);

    expect(designer.draft().fields[0]).toMatchObject({ label: 'Nome' });
    expect(designer.diagnostics()).toEqual([]);

    // a broken patch (duplicate key) must surface as a diagnostic
    designer.add(entry('text'));
    designer.select([1]);
    designer.applyPatch({ patch: { key: designer.draft().fields[0]!.key } });
    await settle(fixture);
    expect(designer.diagnostics().map((d) => d.code)).toContain('duplicate-key');
  });

  it('imports a legacy definition and re-exports the edited schema', async () => {
    const fixture = await create();
    const designer = fixture.componentInstance;
    designer.doImport(JSON.stringify({
      components: [
        { type: 'textfield', key: 'name', label: 'Nome', input: true },
      ],
    }));
    await settle(fixture);

    expect(designer.draft().fields[0]).toMatchObject({ kind: 'input', type: 'text', key: 'name' });
    expect(JSON.parse(designer.exportedJson())).toMatchObject({ version: 1 });
  });
});
